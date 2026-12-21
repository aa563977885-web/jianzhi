var CACHE='fatloss-v5-2-daily-1';
var ASSETS=['./','./index.html','./progress-core.js','./progress-ui.js','./meal-plan.js','./daily-core.js','./daily-ui.js','./daily.css','./manifest.json','./manifest.webmanifest','./icons/icon-192.png','./icons/icon-512.png'];
self.addEventListener('install',function(e){
 e.waitUntil(caches.open(CACHE).then(function(c){return c.addAll(ASSETS);}));
 self.skipWaiting();
});
self.addEventListener('activate',function(e){
 e.waitUntil(caches.keys().then(function(ks){
  return Promise.all(ks.filter(function(k){return (k.indexOf('fatloss-')===0||k.indexOf('jianzhi-')===0)&&k!==CACHE;}).map(function(k){return caches.delete(k);}));
 }));
 self.clients.claim();
});
self.addEventListener('fetch',function(e){
 if(e.request.method!=='GET')return;
 var u=new URL(e.request.url);
 if(u.origin!==self.location.origin)return;
 // Keep the independent daily journal outside the fitness app cache.
 if(u.pathname.indexOf(new URL('./richang/',self.location.href).pathname)===0)return;
 // 网络优先：有网就拿最新文件并顺手刷新缓存，断网才回退缓存。
 // 旧版对 JS 是缓存优先，发新版后手机上会一直停留在旧文件；改后下次打开即为新版。
 var isNav=e.request.mode==='navigate';
 e.respondWith(
  fetch(e.request).then(function(res){
   if(res&&res.ok&&res.type==='basic'){
    var cp=res.clone();caches.open(CACHE).then(function(c){c.put(isNav?'./index.html':e.request,cp);});
   }
   return res;
  }).catch(function(){
   return caches.match(isNav?'./index.html':e.request).then(function(r){return r||(isNav?caches.match('./index.html'):Response.error());});
  })
 );
});
