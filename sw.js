/* The Grimoire service worker: keeps the app working offline and serves photos from the device. */
const VERSION='39cac0e484';
const CACHE='grimoire-'+VERSION;
const SHELL=["./", "index.html", "grim.js", "manifest.webmanifest", "vendor/jspdf.umd.min.js", "vendor/fonts.css", "vendor/fonts/karla-400.woff2", "vendor/fonts/karla-600.woff2", "vendor/fonts/karla-700.woff2", "vendor/fonts/marcellus-400.woff2", "icons/apple-touch-icon.png", "icons/icon-192.png", "icons/icon-512.png", "cards/00-TheFool.jpg", "cards/01-TheMagician.jpg", "cards/02-TheHighPriestess.jpg", "cards/03-TheEmpress.jpg", "cards/04-TheEmperor.jpg", "cards/05-TheHierophant.jpg", "cards/06-TheLovers.jpg", "cards/07-TheChariot.jpg", "cards/08-Strength.jpg", "cards/09-TheHermit.jpg", "cards/10-WheelOfFortune.jpg", "cards/11-Justice.jpg", "cards/12-TheHangedMan.jpg", "cards/13-Death.jpg", "cards/14-Temperance.jpg", "cards/15-TheDevil.jpg", "cards/16-TheTower.jpg", "cards/17-TheStar.jpg", "cards/18-TheMoon.jpg", "cards/19-TheSun.jpg", "cards/20-Judgement.jpg", "cards/21-TheWorld.jpg", "cards/Cups01.jpg", "cards/Cups02.jpg", "cards/Cups03.jpg", "cards/Cups04.jpg", "cards/Cups05.jpg", "cards/Cups06.jpg", "cards/Cups07.jpg", "cards/Cups08.jpg", "cards/Cups09.jpg", "cards/Cups10.jpg", "cards/Cups11.jpg", "cards/Cups12.jpg", "cards/Cups13.jpg", "cards/Cups14.jpg", "cards/Pentacles01.jpg", "cards/Pentacles02.jpg", "cards/Pentacles03.jpg", "cards/Pentacles04.jpg", "cards/Pentacles05.jpg", "cards/Pentacles06.jpg", "cards/Pentacles07.jpg", "cards/Pentacles08.jpg", "cards/Pentacles09.jpg", "cards/Pentacles10.jpg", "cards/Pentacles11.jpg", "cards/Pentacles12.jpg", "cards/Pentacles13.jpg", "cards/Pentacles14.jpg", "cards/Swords01.jpg", "cards/Swords02.jpg", "cards/Swords03.jpg", "cards/Swords04.jpg", "cards/Swords05.jpg", "cards/Swords06.jpg", "cards/Swords07.jpg", "cards/Swords08.jpg", "cards/Swords09.jpg", "cards/Swords10.jpg", "cards/Swords11.jpg", "cards/Swords12.jpg", "cards/Swords13.jpg", "cards/Swords14.jpg", "cards/Wands01.jpg", "cards/Wands02.jpg", "cards/Wands03.jpg", "cards/Wands04.jpg", "cards/Wands05.jpg", "cards/Wands06.jpg", "cards/Wands07.jpg", "cards/Wands08.jpg", "cards/Wands09.jpg", "cards/Wands10.jpg", "cards/Wands11.jpg", "cards/Wands12.jpg", "cards/Wands13.jpg", "cards/Wands14.jpg"];
/* the e-reader: big and rarely changed, so it has its own cache that survives app updates */
const LIBVER='c1b46ab808',LIBCACHE='grimoire-lib-'+LIBVER;
const LIB=["vendor/foliate/LICENSE", "vendor/foliate/VERSION.txt", "vendor/foliate/comic-book.js", "vendor/foliate/epub.js", "vendor/foliate/epubcfi.js", "vendor/foliate/fb2.js", "vendor/foliate/fixed-layout.js", "vendor/foliate/footnotes.js", "vendor/foliate/mobi.js", "vendor/foliate/overlayer.js", "vendor/foliate/paginator.js", "vendor/foliate/pdf.js", "vendor/foliate/progress.js", "vendor/foliate/search.js", "vendor/foliate/text-walker.js", "vendor/foliate/tts.js", "vendor/foliate/view.js", "vendor/foliate/vendor/fflate.js", "vendor/foliate/vendor/zip.js", "vendor/foliate/vendor/pdfjs/annotation_layer_builder.css", "vendor/foliate/vendor/pdfjs/pdf.mjs", "vendor/foliate/vendor/pdfjs/pdf.worker.mjs", "vendor/foliate/vendor/pdfjs/text_layer_builder.css", "vendor/foliate/vendor/pdfjs/standard_fonts/FoxitDingbats.pfb", "vendor/foliate/vendor/pdfjs/standard_fonts/FoxitFixed.pfb", "vendor/foliate/vendor/pdfjs/standard_fonts/FoxitFixedBold.pfb", "vendor/foliate/vendor/pdfjs/standard_fonts/FoxitFixedBoldItalic.pfb", "vendor/foliate/vendor/pdfjs/standard_fonts/FoxitFixedItalic.pfb", "vendor/foliate/vendor/pdfjs/standard_fonts/FoxitSerif.pfb", "vendor/foliate/vendor/pdfjs/standard_fonts/FoxitSerifBold.pfb", "vendor/foliate/vendor/pdfjs/standard_fonts/FoxitSerifBoldItalic.pfb", "vendor/foliate/vendor/pdfjs/standard_fonts/FoxitSerifItalic.pfb", "vendor/foliate/vendor/pdfjs/standard_fonts/FoxitSymbol.pfb", "vendor/foliate/vendor/pdfjs/standard_fonts/LICENSE_FOXIT", "vendor/foliate/vendor/pdfjs/standard_fonts/LICENSE_LIBERATION", "vendor/foliate/vendor/pdfjs/standard_fonts/LiberationSans-Bold.ttf", "vendor/foliate/vendor/pdfjs/standard_fonts/LiberationSans-BoldItalic.ttf", "vendor/foliate/vendor/pdfjs/standard_fonts/LiberationSans-Italic.ttf", "vendor/foliate/vendor/pdfjs/standard_fonts/LiberationSans-Regular.ttf"];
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
