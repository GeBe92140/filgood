// Garde l'appli en cache pour qu'elle s'ouvre vite, même sans réseau.
var CACHE = 'filgood-v2';
var SHELL = ['./', 'index.html', 'manifest.json', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL); })); self.skipWaiting(); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); })); })); self.clients.claim(); });
self.addEventListener('fetch', function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  // Les news : toujours essayer le réseau d'abord ; le reste : réseau puis cache.
  e.respondWith(fetch(new Request(e.request.url, { cache: 'no-cache' })).then(function (r) {
    var copy = r.clone(); caches.open(CACHE).then(function (c) { c.put(url.pathname.endsWith('news.json') ? 'news.json' : e.request, copy); }); return r;
  }).catch(function () { return caches.match(url.pathname.endsWith('news.json') ? 'news.json' : e.request); }));
});
