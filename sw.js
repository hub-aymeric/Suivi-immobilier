/* V2.0 — only app assets are cached, never user data or map tiles. */
const CACHE='suivi-immo-v2.0.0';
const FILES=['./index.html','./manifest.webmanifest','./styles.css?v=2.0.0','./model.js?v=2.0.0','./app.js?v=2.0.0','./vendor/leaflet.js','./vendor/leaflet.css','./icons/icon-192.png','./icons/icon-512.png','./icons/maskable-512.png'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil((async()=>{for(const name of await caches.keys())if((name==='suivi-immo-v1'||name.startsWith('suivi-immo-v2.'))&&name!==CACHE)await caches.delete(name);await self.clients.claim()})()));
self.addEventListener('fetch',event=>{let req=event.request,u=new URL(req.url);if(req.method!=='GET'||u.origin!==self.location.origin)return;
 if(req.mode==='navigate'){event.respondWith((async()=>{try{let r=await fetch(req,{cache:'no-store'});if(r.ok)return r;throw Error('Navigation impossible')}catch{return (await caches.match(new URL('./index.html',self.location).href))||Response.error()}})());return}
 // Match only known, versioned static assets; never cache other sites or API responses.
 event.respondWith(caches.open(CACHE).then(c=>c.match(req)).then(r=>r||fetch(req)));
});
