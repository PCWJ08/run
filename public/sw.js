/* 正午田径场 · 页面导航走网络优先（更新即时可见），图标 / 截图缓存优先；排行榜接口直连不缓存 */
const CACHE = 'noon-track-v1';

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  const path = new URL(req.url).pathname;
  if (path.startsWith('/api/')) return; // 接口直连，避免命中过期榜单

  const cacheCopy = res => { if (res.ok) caches.open(CACHE).then(c => c.put(req, res.clone())).catch(() => {}); return res; };

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(cacheCopy)
        .catch(() => caches.match(req).then(hit => hit || caches.match('./index.html')))
    );
    return;
  }
  if (/\.(png|jpe?g|webp|json)$/.test(path)) {
    event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(cacheCopy)));
  }
});
