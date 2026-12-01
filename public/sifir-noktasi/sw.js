// Sıfır Noktası: her zaman önce internetten en yeni sürümü al (güncellemeler otomatik gelsin),
// internet yoksa son indirilen kopyayla aç.
const C = 'sn-v1';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.startsWith('/socket.io')) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok && r.type === 'basic') { const c = r.clone(); caches.open(C).then(x => x.put(e.request, c)).catch(() => { }); }
    return r;
  }).catch(() => caches.match(e.request).then(r => r || Response.error())));
});
