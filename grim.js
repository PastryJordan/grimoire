/* The Grimoire — offline storage + GitHub sync.
   Stands in for the four services the app was built on (db, assets, downloads, user):
   everything saves to this device first (IndexedDB), then syncs to a private GitHub
   repository the owner chooses. Nothing personal lives in this file. */
(()=>{
'use strict';
if(window.claude&&window.claude.use)return; // running inside Claude: use its own services
const IDBN='grimoire',CFGK='grim-cfg',API='https://api.github.com';
const enc=new TextEncoder();
const rid=p=>p+Date.now().toString(36)+Math.random().toString(36).slice(2,8);

/* ---------- IndexedDB ---------- */
let _db;
function idb(){return _db||(_db=new Promise((res,rej)=>{const r=indexedDB.open(IDBN,1);
 r.onupgradeneeded=()=>{const d=r.result;for(const s of ['docs','photos','kv'])if(!d.objectStoreNames.contains(s))d.createObjectStore(s,{keyPath:'id'})};
 r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}))}
async function tx(store,mode,fn){const d=await idb();return new Promise((res,rej)=>{const t=d.transaction(store,mode),s=t.objectStore(store);let out;
 const r=fn(s);if(r&&'onsuccess' in r)r.onsuccess=()=>{out=r.result};t.oncomplete=()=>res(out);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)})}
const get=(st,id)=>tx(st,'readonly',s=>s.get(id));
const all=st=>tx(st,'readonly',s=>s.getAll());
const put=(st,v)=>tx(st,'readwrite',s=>s.put(v));
const del=(st,id)=>tx(st,'readwrite',s=>s.delete(id));
async function putMany(st,vs){if(!vs.length)return;const d=await idb();return new Promise((res,rej)=>{const t=d.transaction(st,'readwrite'),s=t.objectStore(st);for(const v of vs)s.put(v);t.oncomplete=res;t.onerror=()=>rej(t.error)})}
async function delMany(st,ids){if(!ids.length)return;const d=await idb();return new Promise((res,rej)=>{const t=d.transaction(st,'readwrite'),s=t.objectStore(st);for(const i of ids)s.delete(i);t.oncomplete=res;t.onerror=()=>rej(t.error)})}
const kv={get:async k=>(await get('kv',k))?.v,set:(k,v)=>put('kv',{id:k,v})};

/* ---------- settings ---------- */
const cfg=()=>{try{return JSON.parse(localStorage.getItem(CFGK))||null}catch{return null}};
async function setCfg(c){if(c){localStorage.setItem(CFGK,JSON.stringify(c));await kv.set('cfg',c)}else{localStorage.removeItem(CFGK);await kv.set('cfg',null)}}

/* ---------- status ---------- */
const ST={state:cfg()?'idle':'local',last:+localStorage.getItem('grim-last')||0,pending:0,msg:'',prog:null};
const stL=new Set();
const stEmit=()=>{for(const f of stL)try{f({...ST})}catch{}};
const stSet=p=>{Object.assign(ST,p);stEmit()};

/* ---------- docs + snapshot listeners ---------- */
const MEM=new Map();let loaded=null;const snapL=new Set();let synced=!!localStorage.getItem('grim-synced');
const clean=d=>{if(!d)return d;const {_t,...r}=d;return r};
function load(){return loaded||(loaded=(async()=>{for(const r of await all('docs'))MEM.set(r.id,r);countPending()})())}
function countPending(){let n=0;for(const r of MEM.values())if(r.dirty)n++;ST.pending=n}
let emitT=0;
function emit(){clearTimeout(emitT);emitT=setTimeout(()=>{const docs=[...MEM.values()].filter(r=>r.d).map(r=>{const d=clean(r.d);return {id:r.id,data:()=>d}});
 const s={docs,metadata:{fromCache:!!cfg()&&!synced}};for(const f of snapL)try{f.next(s)}catch(e){console.error(e)}},30)}
async function setDoc(id,data){await load();const d=JSON.parse(JSON.stringify(data));const o=MEM.get(id),r={id,d,t:Date.now(),dirty:true,sha:o?.sha||null};
 MEM.set(id,r);await put('docs',r);countPending();stEmit();emit();soon()}
async function delDoc(id){await load();const o=MEM.get(id);if(!o)return;
 if(!o.sha){MEM.delete(id);await del('docs',id)}else{const r={id,d:null,t:Date.now(),dirty:true,sha:o.sha};MEM.set(id,r);await put('docs',r)}
 countPending();stEmit();emit();soon()}

const dbSvc={
 collection:()=>({onSnapshot(next,err){const l={next,err};snapL.add(l);load().then(emit,e=>err&&err(e));return ()=>snapL.delete(l)}}),
 doc:p=>{const id=String(p).split('/').pop();return {set:d=>setDoc(id,d),delete:()=>delDoc(id),get:async()=>{await load();const r=MEM.get(id);return {exists:!!r?.d,data:()=>clean(r?.d)}}}}
};

/* ---------- photos ---------- */
const urls=new Map();
const assetsSvc={
 async upload(blob,o={}){const id=rid('ph');await put('photos',{id,blob,type:o.type||blob.type||'image/jpeg',dirty:true});const url=URL.createObjectURL(blob);urls.set(id,url);soon();return {id,url}},
 async delete(id){const p=await get('photos',id);if(!p)return;if(p.remote)await put('photos',{id,gone:true,dirty:true,remote:true});else await del('photos',id);soon()}
};
async function photoBlob(id){const p=await get('photos',id);if(p?.blob)return p.blob;const c=cfg();if(!c||!navigator.onLine)return null;
 try{const r=await gh(`/repos/${c.repo}/contents/photos/${encodeURIComponent(id)}.jpg?ref=${c.branch||'main'}`,{raw:true});if(!r.ok)return null;const b=await r.blob();
  await put('photos',{id,blob:b,type:b.type||'image/jpeg',remote:true});return b}catch{return null}}

/* ---------- downloads ---------- */
const MIME={pdf:'application/pdf',json:'application/json',csv:'text/csv',txt:'text/plain',png:'image/png',jpg:'image/jpeg'};
function saveSheet(file){return new Promise(res=>{const w=document.createElement('div');w.className='grimsave';
 w.innerHTML=`<div class="grimsave-c"><p class="grimsave-t">Your file is ready</p><p class="grimsave-n"></p><div class="grimsave-r"><button class="pri" data-go>Save</button><button class="ghost" data-x>Cancel</button></div></div>`;
 w.querySelector('.grimsave-n').textContent=file.name;document.body.append(w);
 const done=v=>{w.remove();res(v)};
 w.querySelector('[data-x]').onclick=()=>done(false);
 w.querySelector('[data-go]').onclick=async()=>{
  if(navigator.canShare&&navigator.canShare({files:[file]})&&/iP(hone|ad|od)|Android/.test(navigator.userAgent)){try{await navigator.share({files:[file],title:file.name});return done(true)}catch(e){if(e.name==='AbortError')return done(false)}}
  const u=URL.createObjectURL(file),a=document.createElement('a');a.href=u;a.download=file.name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),60000);done(true)}})}
const dlSvc={async save({filename,data}){const ext=(filename.split('.').pop()||'').toLowerCase(),type=MIME[ext]||'application/octet-stream';
 const blob=data instanceof Blob?data:new Blob([data],{type});const file=new File([blob],filename,{type});await saveSheet(file)}};

const userSvc={id:async()=>'me'};

/* ---------- GitHub ---------- */
async function gh(path,o={}){const c=cfg();const h={Authorization:'Bearer '+c.token,'X-GitHub-Api-Version':'2022-11-28',Accept:o.raw?'application/vnd.github.raw':'application/vnd.github+json'};
 if(o.body)h['Content-Type']='application/json';
 const r=await fetch(API+path,{method:o.method||'GET',headers:h,body:o.body?JSON.stringify(o.body):undefined,cache:'no-store'});
 if(o.raw)return r;
 if(!r.ok){const e=new Error('GitHub '+r.status);e.status=r.status;try{e.detail=(await r.json()).message}catch{}
  /* GitHub's anti-spam limits (too many uploads in a minute or an hour) come back as 403 or 429 */
  const ra=+r.headers.get('retry-after')||0,rem=r.headers.get('x-ratelimit-remaining'),rs=+r.headers.get('x-ratelimit-reset')||0;
  if((r.status===403||r.status===429)&&(ra||rem==='0'||/rate limit|abuse/i.test(e.detail||''))){e.rate=true;e.wait=ra||(rem==='0'&&rs?Math.max(5,rs-Date.now()/1000):60)}
  throw e}
 return r.status===204?null:r.json()}
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function blobSha(bytes){const head=enc.encode('blob '+bytes.length+'\0'),all=new Uint8Array(head.length+bytes.length);all.set(head);all.set(bytes,head.length);return hex(await crypto.subtle.digest('SHA-1',all))}
const b64=async blob=>{const b=new Uint8Array(await blob.arrayBuffer());let s='';for(let i=0;i<b.length;i+=0x8000)s+=String.fromCharCode.apply(null,b.subarray(i,i+0x8000));return btoa(s)};
const fromB64=s=>{const bin=atob(s.replace(/\n/g,'')),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return new TextDecoder().decode(u)};
const ser=(d,t)=>JSON.stringify({...d,_t:t},null,1)+'\n';
async function pool(items,n,fn){let k=0;await Promise.all(Array.from({length:Math.min(n,items.length)},async()=>{while(k<items.length){const i=k++;await fn(items[i],i)}}))}
const device=()=>{const u=navigator.userAgent;return /iPhone/.test(u)?'iPhone':/iPad/.test(u)?'iPad':/Android/.test(u)?'Android':/Mac/.test(u)?'Mac':/Windows/.test(u)?'Windows':'a browser'};

let running=null,again=false,soonT=0;
function soon(ms=4000){if(!cfg())return;clearTimeout(soonT);soonT=setTimeout(()=>sync().catch(()=>{}),ms)}
function sync(){if(!cfg())return Promise.resolve();if(running){again=true;return running}
 running=(async()=>{try{for(let i=0;i<4;i++){again=false;const r=await syncOnce();if(r!=='retry'&&!again)break}}finally{running=null}})();return running}

async function syncOnce(){const c=cfg();if(!c)return;if(!navigator.onLine){stSet({state:'offline'});return}
 await load();stSet({state:'syncing',msg:'Checking for changes…',prog:null});
 const br=c.branch||'main';
 try{
  const ref=await gh(`/repos/${c.repo}/git/ref/heads/${br}`),head=ref.object.sha,cm=await gh(`/repos/${c.repo}/git/commits/${head}`);
  const tree=await gh(`/repos/${c.repo}/git/trees/${cm.tree.sha}?recursive=1`);
  const rDocs=new Map(),rPh=new Map();
  for(const e of tree.tree){let m;if(e.type!=='blob')continue;if((m=/^docs\/(.+)\.json$/.exec(e.path)))rDocs.set(decodeURIComponent(m[1]),e.sha);else if((m=/^photos\/(.+)\.jpg$/.exec(e.path)))rPh.set(decodeURIComponent(m[1]),e.sha)}
  const first=!synced,lastHead=await kv.get('head');
  /* pull */
  if(head!==lastHead||first){
   const need=[];for(const [id,sha] of rDocs){const L=MEM.get(id);if(!L||L.sha!==sha)need.push([id,sha])}
   const upd=[],gone=[];let n=0;
   await pool(need,8,async([id,sha])=>{const b=await gh(`/repos/${c.repo}/git/blobs/${sha}`);let d;try{d=JSON.parse(fromB64(b.content))}catch{return}
    const rt=+d._t||0,L=MEM.get(id);
    if(!L||!L.dirty||first||rt>=L.t){const r={id,d,t:rt,dirty:false,sha};MEM.set(id,r);upd.push(r)}else{L.sha=sha;upd.push(L)}
    if(++n%20===0||n===need.length)stSet({msg:`Bringing in changes… ${n} of ${need.length}`,prog:n/need.length})});
   for(const [id,L] of MEM)if(L.sha&&!rDocs.has(id)){if(L.dirty&&L.d){L.sha=null;upd.push(L)}else{MEM.delete(id);gone.push(id)}}
   await putMany('docs',upd);await delMany('docs',gone);
   const ph=await all('photos');for(const p of ph)if(p.remote&&!p.dirty&&!rPh.has(p.id))await del('photos',p.id);
   if(upd.length||gone.length)emit()}
  /* push */
  const dirty=[...MEM.values()].filter(r=>r.dirty),phD=(await all('photos')).filter(p=>p.dirty);
  if(dirty.length||phD.length){
   stSet({msg:`Saving ${dirty.length+phD.length} change${dirty.length+phD.length===1?'':'s'} to GitHub…`});
   /* photos go up in rounds of 40, each saved as its own commit, at a pace GitHub's limits allow;
      if GitHub still says "slow down", what's uploaded so far is saved and the rest resumes later */
   const entries=[],donePh=[],batch=phD.slice(0,40);let n=0,limited=0,lastT=0;
   await pool(batch,2,async p=>{if(limited)return;const path='photos/'+encodeURIComponent(p.id)+'.jpg';
    if(p.gone){if(rPh.has(p.id))entries.push({path,mode:'100644',type:'blob',sha:null});donePh.push(p);return}
    const gap=lastT+800-Date.now();lastT=Math.max(Date.now(),lastT+800);if(gap>0)await new Promise(r=>setTimeout(r,gap));
    try{const b=await gh(`/repos/${c.repo}/git/blobs`,{method:'POST',body:{content:await b64(p.blob),encoding:'base64'}});entries.push({path,mode:'100644',type:'blob',sha:b.sha});donePh.push(p)}
    catch(e){if(e.rate){limited=Math.max(limited,e.wait||60);return}throw e}
    stSet({msg:`Uploading photos… ${phD.length- ++n} to go`})});
   const morePh=donePh.length<phD.length,sent=[];
   for(const r of (morePh?[]:dirty)){const path='docs/'+encodeURIComponent(r.id)+'.json';
    if(!r.d){if(rDocs.has(r.id))entries.push({path,mode:'100644',type:'blob',sha:null});sent.push({r,t:r.t,sha:null});continue}
    const s=ser(r.d,r.t);entries.push({path,mode:'100644',type:'blob',content:s});sent.push({r,t:r.t,sha:await blobSha(enc.encode(s))})}
   if(entries.length){
    const nt=await gh(`/repos/${c.repo}/git/trees`,{method:'POST',body:{base_tree:cm.tree.sha,tree:entries}});
    const nc=await gh(`/repos/${c.repo}/git/commits`,{method:'POST',body:{message:`Sync from ${device()}: ${sent.length} entr${sent.length===1?'y':'ies'}${donePh.length?`, ${donePh.length} photo${donePh.length===1?'':'s'}`:''}`,tree:nt.sha,parents:[head]}});
    try{await gh(`/repos/${c.repo}/git/refs/heads/${br}`,{method:'PATCH',body:{sha:nc.sha,force:false}})}
    catch(e){if(e.status===422||e.status===409){await kv.set('head',null);return 'retry'}throw e}
    await kv.set('head',nc.sha)}else await kv.set('head',head);
   const up=[],rm=[];
   for(const {r,t,sha} of sent){const cur=MEM.get(r.id);if(!cur||cur.t!==t)continue;if(sha){cur.sha=sha;cur.dirty=false;up.push(cur)}else{MEM.delete(r.id);rm.push(r.id)}}
   await putMany('docs',up);await delMany('docs',rm);
   for(const p of donePh){const cur=await get('photos',p.id);if(!cur)continue;if(cur.gone)await del('photos',p.id);else await put('photos',{...cur,dirty:false,remote:true})}
   if(limited){countPending();stSet({state:'syncing',msg:`GitHub asked for a breather. ${phD.length-donePh.length} photos left; carrying on in ${limited<90?Math.ceil(limited)+' seconds':Math.ceil(limited/60)+' minutes'}.`,prog:null});soon(limited*1000+3000);return}
   if(morePh){countPending();soon(1500);return 'retry'}
  }else await kv.set('head',head);
  if(!synced){synced=true;localStorage.setItem('grim-synced','1');emit()}
  countPending();const now=Date.now();localStorage.setItem('grim-last',now);stSet({state:'ok',last:now,msg:'',prog:null});
  prefetch(rPh);
 }catch(e){console.error(e);
  if(e.rate){const w=e.wait||60;stSet({state:'syncing',msg:`GitHub asked for a breather. Carrying on in ${w<90?Math.ceil(w)+' seconds':Math.ceil(w/60)+' minutes'}.`,prog:null});soon(w*1000+3000);return}
  const bad=e.status===401||e.status===403||e.status===404;
  stSet({state:bad?'auth':'error',msg:bad?'GitHub refused the key. It may have expired: tap to renew it.':'Couldn’t reach GitHub. Your changes are safe on this device.',prog:null})}}

/* keep photos on the device so they work offline */
let pf=false;
async function prefetch(rPh){if(pf)return;pf=true;try{const have=new Set((await all('photos')).map(p=>p.id));const want=[...rPh.keys()].filter(id=>!have.has(id));
 await pool(want,3,async id=>{if(navigator.onLine)await photoBlob(id)})}finally{pf=false}}

/* library files (kept in the private repo) */
const LIB=/(?:^|\/)data\/(cunningham-[a-z]+\.json)$/;
const _fetch=window.fetch.bind(window);
window.fetch=async(u,o)=>{const s=typeof u==='string'?u:u?.url||'';const pb=/(?:^|\/)_blob\/([^/?#]+)$/.exec(s.split('?')[0]);
 if(pb){const b=await photoBlob(decodeURIComponent(pb[1]));return b?new Response(b,{headers:{'Content-Type':b.type||'image/jpeg'}}):new Response('',{status:404})}
 const m=LIB.exec(s.split('?')[0]);if(!m)return _fetch(u,o);
 const k='lib:'+m[1],c=cfg();
 if(c&&navigator.onLine){try{const r=await gh(`/repos/${c.repo}/contents/library/${m[1]}?ref=${c.branch||'main'}`,{raw:true});if(r.ok){const t=await r.text();await kv.set(k,t);return new Response(t,{headers:{'Content-Type':'application/json'}})}}catch{}}
 const t=await kv.get(k);return t?new Response(t,{headers:{'Content-Type':'application/json'}}):new Response('not found',{status:404})};

/* ---------- connect / check ---------- */
async function connect({repo,token,branch='main'}){repo=repo.trim().replace(/^https?:\/\/github\.com\//,'').replace(/\.git$/,'').replace(/\/+$/,'');token=token.trim();
 const r=await _fetch(`${API}/repos/${repo}`,{headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json'},cache:'no-store'});
 if(r.status===401)throw new Error('That key wasn’t accepted. Double-check you copied all of it.');
 if(r.status===404)throw new Error('Couldn’t find that repository with this key. Check the name, and that the key has access to it.');
 if(!r.ok)throw new Error('GitHub said '+r.status+'. Try again in a minute.');
 const j=await r.json();if(!j.private)throw new Error('That repository is public. Your journal should only sync to a private one.');
 if(j.permissions&&!j.permissions.push)throw new Error('This key can read but not write. Give it Contents: Read and write.');
 await setCfg({repo:j.full_name,token,branch:branch||j.default_branch||'main'});synced=false;localStorage.removeItem('grim-synced');await kv.set('head',null);
 stSet({state:'idle'});await sync()}
async function disconnect(wipe){await setCfg(null);synced=false;localStorage.removeItem('grim-synced');localStorage.removeItem('grim-last');await kv.set('head',null);
 if(wipe){await tx('docs','readwrite',s=>s.clear());await tx('photos','readwrite',s=>s.clear());MEM.clear()}
 else{for(const r of MEM.values()){r.sha=null;r.dirty=true}await putMany('docs',[...MEM.values()])}
 countPending();stSet({state:'local',last:0});emit()}

/* ---------- wire up ---------- */
const SV={db:dbSvc,assets:assetsSvc,downloads:dlSvc,user:userSvc};
window.claude={use:async k=>{if(!SV[k])throw new Error('unavailable: '+k);return SV[k]}};
window.GRIM={status:()=>({...ST,connected:!!cfg(),repo:cfg()?.repo||''}),onStatus:f=>{stL.add(f);return ()=>stL.delete(f)},sync,connect,disconnect,photoBlob,cfg:()=>{const c=cfg();return c&&{repo:c.repo,branch:c.branch}}};
/* "Send to widget": today's pull goes to a tiny public repo as ONE file, replaced each time (no history) */
window.GRIM.sendWidget=async data=>{const c=cfg();if(!c)throw new Error('Set up sync first (Sync & settings).');
 const P=`/repos/${c.repo.split('/')[0]}/grimoire-widget`,readme='# grimoire-widget\n\nToday’s pull for my Grimoire widget. Replaced each time it’s sent; no history is kept.\n';
 try{const tree=await gh(P+'/git/trees',{method:'POST',body:{tree:[{path:'today.json',mode:'100644',type:'blob',content:JSON.stringify(data)},{path:'README.md',mode:'100644',type:'blob',content:readme}]}});
  const cm=await gh(P+'/git/commits',{method:'POST',body:{message:'Today’s pull',tree:tree.sha,parents:[]}});
  await gh(P+'/git/refs/heads/main',{method:'PATCH',body:{sha:cm.sha,force:true}})}
 catch(e){if(e.status===404||e.status===403)throw new Error('GitHub said no. Check that the grimoire-widget repo exists and your token includes it.');if(e.status===409)throw new Error('The grimoire-widget repo is empty. Add a README on GitHub first.');throw e}
 return true};
/* ---------- ebooks ----------
   Book files live in a separate private repo (owner/grimoire-books), kept as ONE snapshot with no
   history: removing a book really frees the space. Each device keeps the books it has opened in
   its own IndexedDB ('grimoire-books'), so they read offline. Journal sync never touches them. */
let _bdb;
function bdb(){return _bdb||(_bdb=new Promise((res,rej)=>{const r=indexedDB.open('grimoire-books',1);
 r.onupgradeneeded=()=>{const d=r.result;if(!d.objectStoreNames.contains('files'))d.createObjectStore('files',{keyPath:'id'})};
 r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)}))}
async function btx(mode,fn){const d=await bdb();return new Promise((res,rej)=>{const t=d.transaction('files',mode),s=t.objectStore('files');let out;
 const r=fn(s);if(r&&'onsuccess' in r)r.onsuccess=()=>{out=r.result};t.oncomplete=()=>res(out);t.onerror=()=>rej(t.error);t.onabort=()=>rej(t.error)})}
const bGet=id=>btx('readonly',s=>s.get(id)),bPut=v=>btx('readwrite',s=>s.put(v)),bDel=id=>btx('readwrite',s=>s.delete(id));
const bKeys=()=>btx('readonly',s=>s.getAllKeys());
const booksRepo=()=>{const c=cfg();return c?(c.books||c.repo.split('/')[0]+'/grimoire-books'):null};
const bookErr=e=>{if(e.status===404||e.status===403)return new Error('GitHub said no. Check that the grimoire-books repo exists and your token includes it.');
 if(e.status===409)return new Error('The grimoire-books repo is empty. Add a README on GitHub first.');if(e.status===422)return new Error('GitHub refused that file (books must be under 100 MB).');if(e.status===401)return new Error('GitHub turned the book upload away (401). It stays on this device and will try again.');return e};
/* big books go up in pieces: GitHub's API balks at very large single uploads */
const PART=16*1024*1024,partPaths=rec=>(rec.parts||[]).map((_,i)=>rec.path+'.p'+i),shelfPaths=rec=>rec.parts?partPaths(rec):[rec.path];
const dataURL=blob=>new Promise((res,rej)=>{const f=new FileReader();f.onload=()=>res(String(f.result));f.onerror=()=>rej(f.error);f.readAsDataURL(blob)});
let shelfQ=Promise.resolve();
/* rewrite the shelf as one parentless commit: keep every file but `drop`, add `add` ({path,sha}) */
function reshelf(add,drop){const run=async()=>{const R='/repos/'+booksRepo();
 const ref=await gh(R+'/git/ref/heads/main'),cm=await gh(R+'/git/commits/'+ref.object.sha),tr=await gh(R+'/git/trees/'+cm.tree.sha+'?recursive=1');
 const keep=tr.tree.filter(e=>e.type==='blob'&&!(drop||[]).includes(e.path)&&!(add||[]).some(a=>a.path===e.path)).map(e=>({path:e.path,mode:e.mode,type:'blob',sha:e.sha}));
 const list=[...keep,...(add||[]).map(a=>({path:a.path,mode:'100644',type:'blob',sha:a.sha}))];
 if(!list.length)list.push({path:'README.md',mode:'100644',type:'blob',content:'# grimoire-books\n\nMy Grimoire’s ebook shelf. Private. One snapshot, no history.\n'});
 const t=await gh(R+'/git/trees',{method:'POST',body:{tree:list}});
 const n=await gh(R+'/git/commits',{method:'POST',body:{message:'Bookshelf',tree:t.sha,parents:[]}});
 await gh(R+'/git/refs/heads/main',{method:'PATCH',body:{sha:n.sha,force:true}})};
 return shelfQ=shelfQ.catch(()=>{}).then(run)}
const books={
 available:()=>true,
 connected:()=>!!cfg(),
 repo:booksRepo,
 /* keep a file on this device; returns its record (no upload yet) */
 async keep(file,id){const name=file.name||'book',ext=(name.split('.').pop()||'').toLowerCase(),kind=ext==='pdf'||file.type==='application/pdf'?'pdf':'epub';
  id=id||rid('bk');const rec={id,name,kind,size:file.size,path:'books/'+id+'.'+kind,local:true};
  await bPut({id,blob:file,name,kind,size:file.size,at:Date.now()});return rec},
 /* upload a kept file to grimoire-books; returns the blob sha */
 async upload(rec,onProg){const c=cfg();if(!c)throw new Error('Set up sync first to keep books on GitHub.');if(!navigator.onLine)throw new Error('You’re offline.');
  const f=await bGet(rec.id);if(!f)throw new Error('This book isn’t on this device anymore.');
  const n=Math.max(1,Math.ceil(f.blob.size/PART)),shas=[],put1=async b=>{const u=await dataURL(b);return (await gh('/repos/'+booksRepo()+'/git/blobs',{method:'POST',body:{content:u.slice(u.indexOf(',')+1),encoding:'base64'}})).sha};
  try{for(let i=0;i<n;i++){onProg&&onProg(n>1?`Uploading ${Math.round(i/n*100)}%…`:'Uploading…');shas.push(await put1(n>1?f.blob.slice(i*PART,(i+1)*PART):f.blob))}
   onProg&&onProg('Shelving…');
   if(n>1){const r={...rec,parts:shas};await reshelf(partPaths(r).map((path,i)=>({path,sha:shas[i]})),[rec.path]);return {sha:shas[0],parts:shas}}
   await reshelf([{path:rec.path,sha:shas[0]}]);return shas[0]}catch(e){throw bookErr(e)}},
 /* the file, from this device or else downloaded (and kept) */
 async file(rec,onProg){const f=await bGet(rec.id);if(f)return f.blob;
  if(!rec.sha)throw new Error('This book was added on another device and hasn’t finished uploading yet.');
  if(!cfg())throw new Error('Set up sync to download your books.');if(!navigator.onLine)throw new Error('You’re offline, and this book isn’t downloaded on this device yet.');
  const total=rec.size||0,bits=[];let got=0;
  for(const sh of rec.parts||[rec.sha]){const r=await gh('/repos/'+booksRepo()+'/git/blobs/'+sh,{raw:true});if(!r.ok)throw bookErr({status:r.status});
   const tot=total||+r.headers.get('content-length')||0;
   if(r.body&&onProg&&tot){const rd=r.body.getReader();for(;;){const {done,value}=await rd.read();if(done)break;bits.push(value);got+=value.length;onProg(Math.min(1,got/tot))}}
   else{const b=await r.blob();bits.push(b);got+=b.size}}
  let blob=new Blob(bits);
  blob=new Blob([blob],{type:rec.kind==='pdf'?'application/pdf':'application/epub+zip'});
  await bPut({id:rec.id,blob,name:rec.name,kind:rec.kind,size:blob.size,at:Date.now()});return blob},
 has:async id=>!!(await bGet(id)),
 downloaded:async()=>new Set(await bKeys()),
 forget:id=>bDel(id),
 /* take a book off the shelf for good: from GitHub and this device */
 async remove(rec){await bDel(rec.id).catch(()=>{});if(rec.sha&&cfg())try{await reshelf([],shelfPaths(rec))}catch(e){throw bookErr(e)}},
 async usage(){let n=0,bytes=0;await btx('readonly',s=>{const q=s.openCursor();q.onsuccess=()=>{const c=q.result;if(c){n++;bytes+=c.value.size||0;c.continue()}};return null});return {n,bytes}}
};
window.GRIM.books=books;
navigator.storage?.persist?.().catch(()=>{});
addEventListener('online',()=>{stSet({state:cfg()?'idle':'local'});soon(500)});
addEventListener('offline',()=>cfg()&&stSet({state:'offline'}));
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')soon(800)});
setInterval(()=>{if(document.visibilityState==='visible')soon(100)},5*60000);
if(cfg())kv.get('cfg').then(v=>{if(!v)kv.set('cfg',cfg())});
soon(1200);

/* service worker: offline app + photos */
if('serviceWorker' in navigator&&location.protocol!=='file:'){
 const had=!!navigator.serviceWorker.controller;
 navigator.serviceWorker.register('sw.js').then(reg=>{
  reg.addEventListener('updatefound',()=>{const w=reg.installing;w&&w.addEventListener('statechange',()=>{if(w.state==='installed'&&navigator.serviceWorker.controller)stSet({update:true})})});
  setInterval(()=>reg.update().catch(()=>{}),30*60000)}).catch(()=>{});
 let reloaded=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(reloaded)return;if(!had){reloaded=true;document.querySelectorAll('img[src*="_blob/"]').forEach(i=>{const s=i.src;i.src='';i.src=s})}else if(ST.applyUpdate){reloaded=true;location.reload()}});
 window.GRIM.version=()=>new Promise(res=>{const c=navigator.serviceWorker.controller;if(!c)return res('');const ch=new MessageChannel();ch.port1.onmessage=e=>res(e.data);c.postMessage('ver',[ch.port2]);setTimeout(()=>res(''),1500)});
 window.GRIM.checkUpdate=async()=>{const r=await navigator.serviceWorker.getRegistration();if(!r)return 'none';await r.update();const w=r.installing||r.waiting;if(!w)return 'current';
  await new Promise(res=>{if(w.state==='activated')return res();w.addEventListener('statechange',()=>{if(w.state==='activated'||w.state==='redundant')res()});if(w.state==='installed')w.postMessage('skip')});ST.applyUpdate=true;location.reload();return 'updated'};
 window.GRIM.update=()=>navigator.serviceWorker.getRegistration().then(r=>{ST.applyUpdate=true;if(r?.waiting)r.waiting.postMessage('skip');else location.reload()});
}
})();
