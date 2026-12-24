// gilnavi service worker: the app page is network-first (always fresh when online). If the whole
// page does not arrive within WAIT ms (weak signal), the saved copy opens at once and the late answer
// is only saved for the next time (v7.0). Icons and manifest are cache-first. Map tiles, search and routing requests are not touched.
// Only files directly in this folder belong to the app. Sub-folders hold other apps on the
// same site (e.g. ppt/ = PPT editor) and are never touched or cached here (v2.2).
const CACHE = 'gilnavi-v__VER__';
const WAIT = 3000;
const SHELL = ['./', './manifest.json', './icon-192.png', './icon-512.png', './cameras.json', './fuel.json'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.indexOf('gilnavi-') === 0 && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || url.pathname.indexOf(scope.pathname) !== 0) return;
  const rest = url.pathname.slice(scope.pathname.length);
  if (rest.indexOf('/') >= 0) return;
  const isPage = rest === '' || rest === 'index.html';
  if (!isPage && req.mode === 'navigate') return;
  if (isPage) {
    const saved = () => caches.match('./');
    // Read the whole body first: with a weak signal the headers come quickly and the rest does not.
    const net = fetch(req).then(res => (res.ok ? res.arrayBuffer().then(buf => ({ buf, type: res.headers.get('content-type') || 'text/html; charset=utf-8' })) : Promise.reject(res)));
    const page = x => new Response(x.buf, { headers: { 'content-type': x.type } });
    e.waitUntil(net.then(x => caches.open(CACHE).then(c => c.put('./', page(x)))).catch(() => {}));
    const late = new Promise(r => setTimeout(r, WAIT)).then(saved).then(hit => hit || net.then(page));
    e.respondWith(Promise.race([net.then(page), late]).catch(x => saved().then(hit => hit || (x instanceof Response ? x : Response.error()))));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req)));
});
