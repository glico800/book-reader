// ネットがなくても開けるようにする。同じドメインのほかのアプリのキャッシュにはさわらない
const PRE = 'book-reader-', APP = PRE + 'app-1', FONT = PRE + 'font-1';
const SHELL = ['./', 'app.css', 'app.js', 'reader.js', 'parse.js', 'zip.js', 'store.js', 'fonts/fonts.css', 'manifest.webmanifest', 'icons/icon-192.png'];
addEventListener('install', e => { e.waitUntil(caches.open(APP).then(c => c.addAll(SHELL))); skipWaiting(); });
addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith(PRE) && k !== APP && k !== FONT) await caches.delete(k);
  await clients.claim();
})()));
addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith((async () => {
    const font = u.pathname.endsWith('.woff2'), c = await caches.open(font ? FONT : APP);
    if (font) { const hit = await c.match(e.request); if (hit) return hit; }
    try {
      const r = await fetch(e.request);
      if (r.ok) e.waitUntil(c.put(e.request, r.clone()));
      return r;
    } catch (err) {
      const hit = await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('./'));
      if (hit) return hit;
      throw err;
    }
  })());
});
