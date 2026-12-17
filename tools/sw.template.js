/* The Grimoire service worker: keeps the app working offline and serves photos from the device. */
const VERSION='__VERSION__';
const CACHE='grimoire-'+VERSION;
const SHELL=__SHELL__;
/* the e-reader: big and rarely changed, so it has its own cache that survives app updates */
const LIBVER='__LIBVER__',LIBCACHE='grimoire-lib-'+LIBVER;
const LIB=__LIB__;
async function cacheLib(){const c=await caches.open(LIBCACHE);for(const u of LIB){if(!(await c.match(u)))try{await c.add(new Request(u,{cache:'reload'}))}catch{}}}

self.addEventListener('install',e=>{e.waitUntil(Promise.all([caches.open(CACHE).then(c=>c.addAll(SHELL.map(u=>new Request(u,{cache:'reload'})))),cacheLib()]).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('grimoire-')&&k!==CACHE&&k!==LIBCACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('message',e=>{if(e.data==='lib')e.waitUntil(cacheLib())});
self.addEventListener('message',e=>{if(e.data==='skip')self.skipWaiting();if(e.data==='ver'&&e.ports[0])e.ports[0].postMessage(VERSION)});

function idb(){return new Promise((res,rej)=>{const r=indexedDB.open('grimoire',1);
 r.onupgradeneeded=()=>{const d=r.result;for(const s of ['docs','photos','kv'])if(!d.objectStoreNames.contains(s))d.createObjectStore(s,{keyPath:'id'})};
 r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function get(st,id){const d=await idb();return new Promise((res,rej)=>{const q=d.transaction(st).objectStore(st).get(id);q.onsuccess=()=>res(q.result);q.onerror=()=>rej(q.error)})}
async function put(st,v){const d=await idb();return new Promise((res,rej)=>{const t=d.transaction(st,'readwrite');t.objectStore(st).put(v);t.oncomplete=res;t.onerror=()=>rej(t.error)})}

async function photo(id){
 try{const p=await get('photos',id);if(p&&p.blob)return new Response(p.blob,{headers:{'Content-Type':p.type||'image/jpeg','Cache-Control':'no-store'}});
  const c=(await get('kv','cfg'))?.v;if(!c)return new Response('',{status:404});
  const r=await fetch(`https://api.github.com/repos/${c.repo}/contents/photos/${encodeURIComponent(id)}.jpg?ref=${c.branch||'main'}`,{headers:{Authorization:'Bearer '+c.token,Accept:'application/vnd.github.raw','X-GitHub-Api-Version':'2022-11-28'}});
  if(!r.ok)return new Response('',{status:404});
  const b=await r.blob();await put('photos',{id,blob:b,type:'image/jpeg',remote:true});
  return new Response(b,{headers:{'Content-Type':'image/jpeg'}})}
 catch{return new Response('',{status:404})}}

self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET')return;
 if(u.origin===location.origin){
  const m=/\/_blob\/([^/?#]+)$/.exec(u.pathname);if(m){e.respondWith(photo(decodeURIComponent(m[1])));return}
  if(e.request.mode==='navigate'){e.respondWith(caches.match('./index.html').then(r=>r||fetch(e.request)).catch(()=>fetch(e.request)));return}
  e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(r=>r||fetch(e.request).then(res=>{if(res.ok&&!u.pathname.endsWith('sw.js')){const cp=res.clone();caches.open(u.pathname.includes('/vendor/foliate/')?LIBCACHE:CACHE).then(c=>c.put(e.request,cp))}return res})));
 }
});
