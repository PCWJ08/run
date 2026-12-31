/* 阳光乐跑 · 离线缓存策略
   - 页面导航：网络优先，断网回退缓存
   - 脚本与样式：网络优先并写入缓存，更新即时可见，断网时回退缓存
   - 图标 / 截图 / 清单：缓存优先
   - /api/ 接口：直连不缓存，避免读到过期榜单 */
const CACHE = 'sunny-run-v2';
const PRECACHE = ['./', 'styles.css', 'js/three.js', 'js/loaders.js', 'js/controls.js', 'js/game.js', 'manifest.json'];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE)
      .then(cache => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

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
  if (path.startsWith('/api/')) return;

  const cacheCopy = res => { if (res.ok) caches.open(CACHE).then(c => c.put(req, res.clone())).catch(() => {}); return res; };

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(cacheCopy)
        .catch(() => caches.match(req).then(hit => hit || caches.match('./index.html')))
    );
    return;
  }
  if (/\.(css|js)$/.test(path)) {
    event.respondWith(
      fetch(req)
        .then(cacheCopy)
        .catch(() => caches.match(req).then(hit => hit || Response.error()))
    );
    return;
  }
  if (/\.(png|jpe?g|webp|json)$/.test(path)) {
    event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(cacheCopy)));
  }
});
