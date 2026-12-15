// Scope this offline library to the mini-game, including under a Pages base path.
const prefix = 'booster-math:' + self.registration.scope + ':';
const cacheName = prefix + '9';
const root = new URL('./', self.location);
const files = [
  'index.html',
  'game.css',
  'collectibles.css',
  'products.css',
  'print-binder.mjs',
  'photo-library.mjs',
  'print-binder.css',
  'tcg-en.json',
  'tcg-ja.json',
  'library.mjs',
  'tcgdex-license.txt',
  'products.mjs',
  'collectibles.mjs',
  'fonts/fredoka.ttf',
  'fonts/nunitosans.ttf',
  'game.mjs',
  'catalog.mjs',
  'math.mjs',
  'progress.mjs',
  'store.mjs',
  'ui.mjs',
  'audio.mjs',
  ...[
    'tap',
    'correct',
    'retry',
    'foil',
    'flip',
    'rare',
    'badge',
    'level',
    'arena',
  ].map((id) => 'audio/' + id + '.mp3'),
  'manifest.webmanifest',
  'art/stardust.svg',
  'art/badge.svg',
];
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(files.map((f) => new URL(f, root).href));
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== cacheName)
          await caches.delete(key);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(root.href))
    return;
  const path =
    new URL(e.request.url).pathname.slice(root.pathname.length) || 'index.html';
  if (!files.includes(path)) return;
  e.respondWith(
    caches
      .open(cacheName)
      .then(
        async (c) =>
          (await c.match(new URL(path, root).href)) || fetch(e.request),
      ),
  );
});
