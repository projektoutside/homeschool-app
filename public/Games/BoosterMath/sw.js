// Scope this offline library to the mini-game, including under a Pages base path.
const prefix = 'booster-math:' + self.registration.scope + ':';
const cacheName = prefix + '168';
const oldArt = 'booster-card-art:' + self.registration.scope;
const cardArt = 'booster-fresh-art:' + self.registration.scope;
const root = new URL('./', self.location);
const homeSong = 'audio/tilt-it-to-the-light.mp3';
const files = [
  'index.html',
  'counting-hands.mjs',
  'counting-hands.css',
  'visual-guide.mjs',
  'visual-guide.css',
  'counting-apple.svg',
  'hand-art.mjs',
  'run-rules.mjs',
  'energy.mjs',
  'ball-cooldowns.mjs',
  'sprint.mjs',
  'vault.mjs',
  'season.mjs',
  'adventure-controller.mjs',
  'adventure-view.mjs',
  'adventure.css',
  'game.css',
  'desk.css',
  'room-theme.css',
  'desk-art.mjs',
  'desk.mjs',
  'trophy-case.mjs',
  'trophy-case.css',
  'art/trophy-case.svg',
  'counter-balls.mjs',
  'play-button.mjs',
  'summon.mjs',
  'summon-scene.mjs',
  'summon-effects.mjs',
  'summon-reveals.mjs',
  'pack-opening.mjs',
  'pack-opening.css',
  'jobs.css',
  'job-chain.mjs',
  'job-chain.css',
  'jobs.mjs',
  'job-view.mjs',
  'card-reveal.mjs',
  'summon.css',
  'desk-shop.mjs',
  'desk-shop.css',
  'luck.mjs',
  'luck.css',
  'prop-art.mjs',
  'assets/pikachu-portrait.png',
  'zapdos.mjs',
  'starter-moves.mjs',
  'pose-sheet.mjs',
  'assets/squirtle.webp',
  'assets/squirtle-poses.webp',
  'assets/squirtle-poses.json',
  'assets/bulbasaur.webp',
  'assets/bulbasaur-poses.webp',
  'assets/bulbasaur-poses.json',
  'assets/zapdos.webp',
  'assets/zapdos-flight.webp',
  'assets/zapdos-flight.json',
  'companion.mjs',
  'electric-scene.mjs',
  'art/collector-room.png',
  'art/jobs.png',
  'art/home.svg',
  'art/job-fire.svg',
  'art/edit-desk.svg',
  'art/settings.svg',
  'art/card-back.png',
  'art/campus-portrait.webp',
  'art/campus-wide.webp',
  'art/campus-masters.webp',
  'campus.css',
  'math-gym.css',
  'art/math-gym.webp',
  'art/math-gym-wide.webp',
  'art/frost-peak.webp',
  'art/frost-peak-wide.webp',
  'art/master-skye.webp',
  'art/ember-isle.webp',
  'art/ember-isle-wide.webp',
  'art/master-kai.webp',
  'art/starfall.webp',
  'art/starfall-wide.webp',
  'art/master-nova.webp',
  'collectibles.css',
  'products.css',
  'print-binder.mjs',
  'photo-library.mjs',
  'print-binder.css',
  'album.css',
  'book.css',
  'book.mjs',
  'card-views.mjs',
  'tcg-en.json',
  'tcg-ja.json',
  'tcgdex-meta-en.json',
  'tcgdex-meta-ja.json',
  'tcgdex.mjs',
  'card-market.mjs',
  'market-prices.json',
  'tcgdex-live.mjs',
  'library.mjs',
  'base-first.mjs',
  'first-reset.mjs',
  'base-first-prices.mjs',
  'tcgdex-license.txt',
  'products.mjs',
  'fast-open.mjs',
  'packaging.mjs',
  'collectibles.mjs',
  'asset-library.json',
  'fonts/fredoka.ttf',
  'fonts/nunitosans.ttf',
  'game.mjs',
  'catalog.mjs',
  'math.mjs',
  'progress.mjs',
  'pack-odds.mjs',
  'pack-roll.mjs',
  'save-slot.mjs',
  'league-connection.mjs',
  'league-rules.mjs',
  'trade-rules.mjs',
  'pack-trades.mjs',
  'trade-glow.mjs',
  'trades.mjs',
  'trades.css',
  'standings.mjs',
  'league-player.mjs',
  'nudges.mjs',
  'league.mjs',
  'league.css',
  'art/cup.svg',
  'art/league.svg',
  'store.mjs',
  'ui.mjs',
  'audio.mjs',
  homeSong,
  ...[
    'fly',
    'land',
    'latch',
    'servo',
    'chain-link',
    'chain-unlock',
    'chain-fall',
    'charge',
    'puff',
    'prize',
    'tap',
    'foil',
    'card',
  ].map((id) => 'audio/studio/' + id + '.mp3'),
  ...[
    'correct',
    'retry',
    'rare',
    'badge',
    'arena',
  ].map((id) => 'audio/' + id + '.mp3'),
  'manifest.webmanifest',
  'art/badge.svg',
  'art/box-1999-sealed.png',
  'art/box-1999-side.png',
  'art/box-1999-lid.png',
  'art/box-1999-case.png',
];
self.addEventListener('install', (e) =>
  e.waitUntil(
    (async () => {
      const cache = await caches.open(cacheName);
      await cache.addAll(files.map((f) => new Request(new URL(f, root), { cache: 'reload' })));
      // Always have the summon wrappers, even for a first draw offline.
      const manifest = await cache.match(new URL('asset-library.json', root).href);
      const { assets } = await manifest.json();
      const packs = assets.filter(asset => asset.kind === 'pack')
        .flatMap(asset => [asset.file, asset.thumb])
        .filter(path => path?.startsWith('assets/library/packaging/pack/'));
      await cache.addAll([...new Set(packs)].map(path => new URL(path, root).href));
      await self.skipWaiting();
    })(),
  ),
);
self.addEventListener('activate', (e) =>
  e.waitUntil(
    (async () => {
      const keys = await caches.keys();
      // Old seasons can be stuck at sign-in because the league no longer accepts their saves.
      // Only replace obsolete sessions. Current players can finish their pack or trade first.
      const previous = keys.filter(key => key.startsWith(prefix) && key !== cacheName);
      const expired = previous.length > 0 && previous.every(key => Number(key.slice(prefix.length)) < 167);
      const openGames = expired ? await self.clients.matchAll({ type: 'window', includeUncontrolled: true }) : [];
      for (const key of keys)
        if (key === oldArt || (key.startsWith(prefix) && key !== cacheName))
          await caches.delete(key);
      await self.clients.claim();
      for (const client of openGames) {
        const page = new URL(client.url);
        if (page.origin === root.origin && [root.pathname, root.pathname + 'index.html'].includes(page.pathname))
          client.navigate(client.url).catch(() => {});
      }
    })(),
  ),
);
// A streaming player may ask for only part of the cached song, even offline.
async function songRange(response, range) {
  const match = /^bytes=(\d+)-(\d*)$/i.exec(range);
  if (!match) return response;
  const audio = await response.blob();
  const start = Number(match[1]);
  const last = Math.min(Number(match[2] || Infinity), audio.size - 1);
  if (start > last)
    return new Response(null, {
      status: 416,
      headers: { 'Content-Range': 'bytes */' + audio.size },
    });
  return new Response(audio.slice(start, last + 1, 'audio/mpeg'), {
    status: 206,
    headers: {
      'Accept-Ranges': 'bytes',
      'Content-Range': `bytes ${start}-${last}/${audio.size}`,
      'Content-Length': String(last - start + 1),
    },
  });
}

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  // Keep verified card responses across game updates. Never cache an opaque
  // error page as a card image.
  if (e.request.url.startsWith('https://assets.tcgdex.net/')) {
    e.respondWith(
      caches.open(cardArt).then(async (c) => {
        const hit = await c.match(e.request);
        if (hit) return hit;
        try {
          const response = await fetch(e.request);
          if (response.ok && response.headers.get('Content-Type')?.startsWith('image/'))
            await c.put(e.request, response.clone()).catch(() => {});
          return response;
        } catch {
          return Response.error();
        }
      }),
    );
    return;
  }
  // TCGdex API for on-demand live refresh: network first, cached fallback offline.
  if (e.request.url.startsWith('https://api.tcgdex.net/')) {
    e.respondWith(
      caches.open(cacheName).then(async (c) => {
        try {
          const response = await fetch(e.request);
          if (response.ok) c.put(e.request, response.clone());
          return response;
        } catch (error) {
          const hit = await c.match(e.request);
          if (hit) return hit;
          throw error;
        }
      }),
    );
    return;
  }
  if (!e.request.url.startsWith(root.href)) return;
  const path =
    new URL(e.request.url).pathname.slice(root.pathname.length) || 'index.html';
  // Synced metadata refreshes from the local server but falls back to cache.
  if (path === 'tcgdex-meta-en.json' || path === 'tcgdex-meta-ja.json') {
    e.respondWith(
      caches.open(cacheName).then(async (c) => {
        const url = new URL(path, root).href;
        try {
          const response = await fetch(e.request);
          if (response.ok) c.put(url, response.clone());
          return response;
        } catch (error) {
          const hit = await c.match(url);
          if (hit) return hit;
          throw error;
        }
      }),
    );
    return;
  }
  if (files.includes(path)) {
    e.respondWith(
      caches.open(cacheName).then(async (c) => {
        const hit = await c.match(new URL(path, root).href);
        if (!hit) return fetch(e.request);
        // Pages redirects index.html to the directory. A navigation with manual
        // redirects cannot replay a cached response whose redirect was followed.
        if (path === 'index.html' && hit.redirected) {
          return new Response(hit.body, {
            status: hit.status,
            statusText: hit.statusText,
            headers: hit.headers,
          });
        }
        const range = e.request.headers.get('Range');
        return range && path === homeSong
          ? songRange(hit, range) : hit;
      }),
    );
    return;
  }
  // Cache installed card and packaging images from the asset library on demand.
  if (path.startsWith('assets/library/')) {
    e.respondWith(
      caches.open(cacheName).then(async (c) => {
        const hit = await c.match(e.request);
        if (hit) return hit;
        const response = await fetch(e.request);
        if (response.ok) c.put(e.request, response.clone());
        return response;
      }),
    );
  }
});
