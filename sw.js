/* Service worker: aset statis cache-dulu + segarkan di latar. API GAS TIDAK pernah di-cache. Naikkan VERSI tiap rilis. */
var VERSI = 'mas-1.0.0';
var ASET = ['./', 'index.html', 'css/style.css?v=1.0.0', 'js/config.js?v=1.0.0', 'js/ikon.js?v=1.0.0', 'js/inti.js?v=1.0.0', 'js/ai-setup.js?v=1.0.0', 'js/app.js?v=1.0.0', 'ikon.svg', 'manifest.json'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(VERSI).then(function (c) { return c.addAll(ASET); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== VERSI; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;              // GAS, Drive, font: langsung ke jaringan
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).catch(function () { return caches.match('index.html'); })); return; }
  e.respondWith(caches.open(VERSI).then(function (c) { return c.match(e.request).then(function (hit) {
    var net = fetch(e.request).then(function (r) { if (r.ok) c.put(e.request, r.clone()); return r; }).catch(function () { return hit; });
    return hit || net;
  }); }));
});
