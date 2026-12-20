// Verifies genuine TCGdex catalog images/metadata, neutral placeholders for
// cards without images, supplied bundled assets, variants, thumbnails,
// recovery, full-screen inspection, offline SW caching and responsive layouts.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fresh } from '../public/Games/BoosterMath/progress.mjs';
import { saveKey } from '../public/Games/BoosterMath/save-slot.mjs';
import { makePng } from './boosterMath.fixtures.mjs';

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || 'playwright'
);
const base = process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/';
const url = new URL('Games/BoosterMath/index.html', base).href;
const out = process.env.BOOSTER_QA;
if (out) await mkdir(out, { recursive: true });
const CDN_HIGH = makePng(300, 420, [30, 80, 180]);
const CDN_LOW = makePng(245, 337, [30, 80, 180]);

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function roundSetup(p) {
  for (const id of ['jobs', 'challenges', 'challenge/ten', 'mode/add', 'depth/0'])
    await click(p, id);
}
async function click(p, id) {
  if (id === 'collection' && !await p.locator('[data-act="collection"]:visible').count()) await click(p, 'my-binder');
  await p.locator('[data-act="' + id + '"]').first().click();
  await p.waitForFunction(
    () => document.querySelector('#shell').getAttribute('aria-busy') !== 'true',
  );
}
const pageIs = (p, name) =>
  p.locator('#shell[data-page="' + name + '"]').waitFor();
async function fit(p, name) {
  const dims = await p.evaluate(() => {
    const main = document.querySelector('main');
    return {
      doc: document.documentElement.scrollWidth - innerWidth,
      main: main.scrollWidth - main.clientWidth,
    };
  });
  assert.ok(dims.doc <= 1 && dims.main <= 1, name + JSON.stringify(dims));
  if (out)
    await p.screenshot({
      path: path.join(out, name + '.jpg'),
      type: 'jpeg',
      quality: 86,
      animations: 'disabled',
    });
}
const css = (p, selector, property) =>
  p
    .locator(selector)
    .first()
    .evaluate((el, property) => getComputedStyle(el)[property], property);
const shot = async (p, name) => {
  if (out)
    await p.screenshot({
      path: path.join(out, name + '.jpg'),
      type: 'jpeg',
      quality: 88,
      animations: 'disabled',
    });
};
async function routeTcgdex(p) {
  // Price text is tested in the gallery suite. Keep this visual fixture offline.
  await p.addInitScript(() => {
    const request = window.fetch.bind(window);
    window.fetch = (url, init) => {
      if (!/^https:\/\/api\.tcgdex\.net\/v2\/(en|ja)\/cards\/[^/?#]+$/.test(url))
        return request(url, init);
      const id = decodeURIComponent(new URL(url).pathname.split('/').pop());
      return Promise.resolve(Response.json({ id, pricing: null }));
    };
  });
  await p.route('https://assets.tcgdex.net/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const body = /low\.webp$/.test(pathname) ? CDN_LOW.slice() : CDN_HIGH.slice();
    await route.fulfill({ status: 200, contentType: 'image/png', body,
      headers: { 'Access-Control-Allow-Origin': '*' } });
  });
}

async function catalogJourney() {
  const browser = await chromium.launch({ chromiumSandbox: true });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(15000);
    const errors = [];
    const cdn = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push('console: ' + m.text());
    });
    p.on('request', (r) => {
      const target = r.url();
      if (target.includes('art/original'))
        errors.push('obsolete artwork requested: ' + target);
      if (target.startsWith('https://assets.tcgdex.net/')) cdn.push(target);
      else if (
        !target.startsWith(base) &&
        !target.startsWith('blob:') &&
        !target.startsWith('data:')
      )
        errors.push('external request: ' + target);
    });
    await routeTcgdex(p);
    await p.goto(url);
    await pageIs(p, 'home');
    await p.locator('[data-piece="shop"]').click();
    await p.locator('[data-shop="props"]').click();
    await p.locator('[data-desk="showcase"]').click();
    await p.waitForFunction(() => {
      const images = [
        ...document.querySelectorAll('.showcase .card-face catalog-photo img'),
      ];
      return (
        images.length === 3 && images.every((img) => img.naturalWidth === 300)
      );
    });
    assert.equal(await p.locator('.showcase .card-face[data-art="tcgdex"]').count(), 3);
    assert.equal(await p.locator('.showcase .card-face.missing-art').count(), 0);
    assert.equal(await p.locator('.showcase .rarity-chip').count(), 3);
    assert.match(
      await p.locator('.showcase .card-face').first().getAttribute('data-rarity'),
      /Rare/,
    );
    assert.equal(
      await p.locator('img[src*="art/original"], [style*="art/original"]').count(),
      0,
    );
    await shot(p, 'catalog-home');
    await p.locator('[data-window="showcase"] [data-desk="close"]').click();
    await fit(p, 'art-home-390');

    await roundSetup(p);
    await pageIs(p, 'round-setup');
    assert.equal(await p.locator('.carousel > .pack').count(), 1);
    assert.equal(await p.locator('.pack.has-photo').count(), 0);
    assert.equal(await p.locator('[data-act^="variant/"]').count(), 0);
    assert.match(await p.locator('.set-pct').first().innerText(), /^\d+%$/);
    assert.match(await p.locator('.set-meta').first().innerText(), /1999-01-09/);
    assert.match(await p.locator('.set-meta').first().innerText(), /Base/);
    assert.match(await p.locator('.set-meta').first().innerText(), /Booster code BS/);
    assert.match(
      await p.locator('.set-coverage').first().innerText(),
      /102 \/ 102 official card images|official card images/,
    );
    await shot(p, 'catalog-booster-selection');
    await fit(p, 'art-packs-390');

    await click(p, 'products');
    await pageIs(p, 'products');
    assert.equal(await p.locator('.product-tile').count(), 11);
    assert.equal(
      await p
        .locator('.product-tile .pack-count')
        .count(),
      11,
    );
    assert.equal(await p.locator('.product-tile img').count(), 0);
    const previews = p.locator('.product-tile .desk-package');
    assert.equal(await previews.count(), 11);
    assert.equal(await previews.evaluateAll(nodes =>
      new Set(nodes.map(node => node.dataset.shape)).size), 11);
    assert.ok(await previews.evaluateAll(nodes =>
      nodes.every(node => node.getBBox().width > 0 && node.getBBox().height > 0)));
    await click(p, 'product/ultra');
    await pageIs(p, 'product');
    assert.match(
      await p.locator('.art-source').innerText(),
      /Desk preview/,
    );
    assert.equal(await p.locator('.product-stage img').count(), 0);
    await click(p, 'inspect-product');
    await p.locator('#dialog .package-viewer [data-shape="ultra"]').waitFor();
    assert.ok(await p.locator('#dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await p.locator('#dialog button[value=close]').click();
    await click(p, 'extra/0');
    assert.match(
      await p.locator('#dialog .extra-source').innerText(),
      /Desk preview/,
    );
    await p.locator('#dialog button[value=close]').click();
    await click(p, 'products');
    await click(p, 'product/tin');
    assert.equal(await p.locator('.product-stage img').count(), 0);

    await click(p, 'collection');
    await pageIs(p, 'collection');
    await p.waitForFunction(
      () =>
        [...document.querySelectorAll('.album-card catalog-photo img')].filter(
          (img) => img.naturalWidth === 245,
        ).length >= 8,
    );
    await p.locator('.album-options summary').click();
    assert.match(
      await p.locator('[data-tcgdex-status]').first().innerText(),
      /34,800 cards synced/,
    );
    assert.match(
      await p.locator('[data-tcgdex-status]').first().innerText(),
      /23,820 official images/,
    );
    await p.locator('.album-options summary').click();
    assert.equal(
      await p.locator('.album-card .card-face[data-art="tcgdex"]').count(),
      9,
    );
    assert.equal(await p.locator('.album-card .card-face.missing-art').count(), 0);
    await p.locator('.album-tools [data-size-choice="large"]').click();
    const missingRare = p.locator('[data-act="card/base1-4"]');
    assert.equal(await missingRare.locator(':scope > small').innerText(), 'Missing');
    assert.equal(await missingRare.locator('.card-rank').innerText(), 'Rare');
    assert.ok(await p.locator('.album-options .set-pct').isHidden());
    assert.equal(await p.locator('.album-set strong').innerText(), '0/102');
    await p.locator('.album-options summary').click();
    assert.equal(await p.locator('.set-pct').first().innerText(), '0%');
    await p.locator('[data-field=missingOnly]').check();
    assert.equal(await p.locator('.album-card').count(), 9);
    await p.locator('[data-field=ownedOnly]').check();
    await p.locator('#grid').getByText('No matching cards.').waitFor();
    await p.locator('[data-field=ownedOnly]').uncheck();
    await p.locator('[data-field=missingOnly]').uncheck();
    await p.locator('[data-field=search]').fill('charizard');
    await p.locator('.album-card').first().waitFor();
    await p.locator('[data-field=search]').fill('zzzz');
    await p.locator('#grid').getByText('No matching cards.').waitFor();
    await p.locator('[data-field=search]').fill('');
    await shot(p, 'catalog-collection');

    await click(p, 'card/base1-4');
    await pageIs(p, 'detail');
    await p.waitForFunction(
      () => document.querySelector('.detail-art img')?.naturalWidth === 300,
    );
    await click(p, 'card-info');
    const facts = p.locator('.card-facts .panel:visible');
    const info = await facts.innerText();
    await p.getByRole('radio', { name: 'Set & prints' }).check();
    const panel = info + '\n' + await facts.innerText();
    await p.locator('#dialog button[value=close]').click();
    assert.match(panel, /Official TCGdex card image · 600 × 825 WebP · full resolution/);
    assert.match(panel, /Rarity[\s\S]*Rare/);
    assert.match(panel, /Pokemon/);
    assert.match(panel, /HP[\s\S]*120/);
    assert.match(panel, /Type[\s\S]*Fire/);
    assert.match(panel, /Illustrator[\s\S]*Mitsuhiro Arita/);
    assert.match(panel, /Print variants[\s\S]*First Edition · Holo/);
    assert.match(panel, /Release date[\s\S]*1999-01-09/);
    assert.match(panel, /Set total[\s\S]*102 official · 102 listed/);
    assert.match(panel, /Booster code[\s\S]*BS/);
    assert.match(panel, /Language[\s\S]*English/);
    assert.equal(
      await p.locator('.detail-art .card-face').getAttribute('data-art'),
      'tcgdex',
    );
    assert.ok(
      (await p.locator('.detail-art catalog-photo img').getAttribute('src')).endsWith(
        'high.webp',
      ),
    );
    assert.match(await p.locator('.detail-art .rarity-chip').innerText(), /Rare/);
    await click(p, 'inspect-card');
    await p.locator('#dialog .card-lightbox .card-face').waitFor();
    await p.waitForFunction(
      () => document.querySelector('#dialog img')?.naturalWidth === 300,
    );
    const inspectText = await p.locator('#dialog').innerText();
    assert.match(inspectText, /Official TCGdex card image · 600 × 825 WebP · full resolution/);
    assert.match(inspectText, /Rare · 120 HP · Fire · Mitsuhiro Arita/);
    await shot(p, 'catalog-full-inspection');
    await p.locator('#dialog button[value=close]').click();
    await click(p, 'zoom');
    assert.equal(await p.locator('.detail-art.zoom').count(), 1);
    await click(p, 'zoom');
    await fit(p, 'art-detail-390');
    await click(p, 'collection');

    await p.locator('[data-field=selected]').selectOption('30th-c');
    await p.waitForFunction(
      () => document.querySelector('[data-field=selected]')?.value === '30th-c',
    );
    await p.locator('[data-field=search]').fill('001');
    await p.locator('.album-card .card-face[data-art="missing"]').waitFor();
    const missingCard = p.locator('[data-act="card/30th-c-001"]');
    assert.equal(await missingCard.locator('catalog-photo').count(), 0);
    assert.ok((await missingCard.locator('.offline-name').innerText()).trim());
    assert.doesNotMatch(await missingCard.innerText(), /image missing/i);
    assert.equal(await missingCard.locator('.card-rank').innerText(), 'Unrated');
    await click(p, 'card/30th-c-001');
    await pageIs(p, 'detail');
    await click(p, 'card-info');
    const missingPanel = await facts.innerText();
    await p.locator('#dialog button[value=close]').click();
    assert.match(missingPanel, /Card details only/);
    assert.match(missingPanel, /Rarity[\s\S]*Unspecified/);
    assert.equal(await p.locator('.detail-art img').count(), 0);
    assert.equal(await p.locator('.detail-art .rarity-chip').count(), 0);
    await click(p, 'inspect-card');
    assert.match(
      await p.locator('#dialog').innerText(),
      /Card details only/,
    );
    await shot(p, 'catalog-missing-inspection');
    await p.locator('#dialog button[value=close]').click();
    await click(p, 'collection');
    await p.locator('[data-field=search]').fill('');

    await p.locator('[data-field=language]').selectOption('ja');
    await p.waitForFunction(
      () => document.querySelector('[data-field=selected]').value === 'ja_S12a',
    );
    await p.waitForFunction(() =>
      [...document.querySelectorAll('.album-card catalog-photo img')].some(
        (img) => img.naturalWidth === 245,
      ),
    );
    assert.match(await p.locator('.album-card').first().getAttribute('aria-label'), /パラス/);
    assert.ok(
      (
        await p
          .locator('.album-card catalog-photo img')
          .first()
          .getAttribute('src')
      ).includes('assets.tcgdex.net/ja/S/S12a/001/low.webp'),
    );
    assert.equal(
      await p.locator('.album-card .card-face[data-art="missing"]').count(),
      0,
    );
    await shot(p, 'catalog-collection-ja');

    for (const [width, height] of [
      [390, 844],
      [844, 390],
      [768, 1024],
      [1440, 900],
      [360, 800],
      [1024, 1366],
    ]) {
      await p.setViewportSize({ width, height });
      await click(p, 'home');
      await pageIs(p, 'home');
      await sleep(80);
      await fit(p, 'art-home-' + width + 'x' + height);
      await roundSetup(p);
      await pageIs(p, 'round-setup');
      await fit(p, 'art-packs-' + width + 'x' + height);
      await click(p, 'collection');
      await pageIs(p, 'collection');
      await fit(p, 'art-collection-' + width + 'x' + height);
    }
    assert.deepEqual(errors, []);
    assert.ok(cdn.length > 0, 'expected official TCGdex asset requests');
    console.log(
      'genuine TCGdex images, rarity, metadata, missing sleeves, filters, Japanese set and six viewports passed.',
    );
  } finally {
    await browser.close();
  }
}

const CARD_FULL = makePng(300, 420, [30, 80, 180]);
const CARD_THUMB = makePng(120, 168, [30, 80, 180]);
const CARD_HOLO = makePng(300, 420, [180, 60, 30]);
const PACK_A = makePng(286, 474, [90, 60, 180]);
const PACK_B = makePng(286, 474, [180, 90, 60]);
const PRODUCT_PHOTO = makePng(400, 300, [60, 140, 90]);
const EXTRA_PHOTO = makePng(120, 120, [200, 120, 40]);
const SLEEVE_PHOTO = makePng(300, 420, [60, 80, 140]);

async function bundledJourney() {
  const browser = await chromium.launch({ chromiumSandbox: true });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('response', (r) => {
      const pathname = new URL(r.url()).pathname;
      if (
        r.url().startsWith(base) &&
        r.status() >= 400 &&
        !pathname.endsWith('/5.png')
      )
        errors.push(r.status() + ' ' + r.url());
    });
    const lib = (rel) => new URL(rel, url).pathname;
    const images = new Map([
      [lib('assets/library/cards/en/base1/4.png'), CARD_FULL],
      [lib('assets/library/cards/en/base1/4.thumb.png'), CARD_THUMB],
      [lib('assets/library/cards/en/base1/4--holo.png'), CARD_HOLO],
      [lib('assets/library/packaging/pack/base1.png'), PACK_A],
      [lib('assets/library/packaging/pack/base1--2.png'), PACK_B],
      [lib('assets/library/packaging/product/trainer/base1.png'), PRODUCT_PHOTO],
      [lib('assets/library/packaging/extra/dice.png'), EXTRA_PHOTO],
      [lib('assets/library/packaging/sleeve/base1.png'), SLEEVE_PHOTO],
    ]);
    await p.route('**/assets/library/**', async (route) => {
      const path = new URL(route.request().url()).pathname;
      // The navigation icon uses three real local pack thumbnails outside this fixture.
      if (/\/packaging\/pack\/sv0[358]\.thumb\.webp$/.test(path)) return route.continue();
      const body = images.get(path);
      if (!body) return route.fulfill({ status: 404, body: '' });
      await route.fulfill({ status: 200, contentType: 'image/png', body });
    });
    await p.route('**/asset-library.json', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          version: 2,
          assets: [
            {
              id: 'base1-4',
              kind: 'card',
              file: 'assets/library/cards/en/base1/4.png',
              thumb: 'assets/library/cards/en/base1/4.thumb.png',
            },
            {
              id: 'base1-4',
              kind: 'card',
              variant: 'holo',
              file: 'assets/library/cards/en/base1/4--holo.png',
            },
            {
              id: 'base1-5',
              kind: 'card',
              file: 'assets/library/cards/en/base1/5.png',
            },
            {
              id: 'pack:base1',
              kind: 'pack',
              file: 'assets/library/packaging/pack/base1.png',
            },
            {
              id: 'pack:base1',
              kind: 'pack',
              variant: '2',
              file: 'assets/library/packaging/pack/base1--2.png',
            },
            {
              id: 'product:trainer:base1',
              kind: 'product',
              file: 'assets/library/packaging/product/trainer/base1.png',
            },
            {
              id: 'extra:dice',
              kind: 'extra',
              file: 'assets/library/packaging/extra/dice.png',
            },
            {
              id: 'sleeve:base1',
              kind: 'sleeve',
              file: 'assets/library/packaging/sleeve/base1.png',
            },
          ],
        }),
      }),
    );
    await routeTcgdex(p);
    await p.goto(url);
    await pageIs(p, 'home');
    await p.locator('[data-piece="shop"]').click();
    await p.locator('[data-shop="props"]').click();
    await p.locator('[data-desk="showcase"]').click();
    await p.locator('.showcase .pack local-photo img').waitFor();
    await shot(p, 'supplied-home');
    await p.locator('[data-window="showcase"] [data-desk="close"]').click();

    await click(p, 'collection');
    const thumb = p.locator('[data-act="card/base1-4"] local-photo img');
    await thumb.waitFor();
    await p.waitForFunction(
      () =>
        document.querySelector('[data-act="card/base1-4"] local-photo img')
          ?.naturalWidth === 120,
    );
    assert.equal(
      await css(p, '[data-act="card/base1-4"] local-photo img', 'objectFit'),
      'contain',
    );
    // Missing bundled image recovers to the genuine TCGdex image when available.
    await p
      .locator('[data-act="card/base1-5"] .card-face[data-art="tcgdex"]')
      .waitFor();
    assert.equal(
      await p.locator('[data-act="card/base1-5"] local-photo').count(),
      0,
    );
    await p.waitForFunction(
      () =>
        document.querySelector('[data-act="card/base1-5"] catalog-photo img')
          ?.naturalWidth === 245,
    );
    await shot(p, 'supplied-collection');
    await click(p, 'card/base1-4');
    await pageIs(p, 'detail');
    await p.waitForFunction(
      () =>
        document.querySelector('.detail-art local-photo img')?.naturalWidth ===
        300,
    );
    assert.equal(
      await p.locator('.detail-art local-photo').getAttribute('data-size'),
      'full',
    );
    await click(p, 'card-info');
    assert.match(await p.locator('.card-facts .panel:visible').innerText(), /Supplied card image/);
    await p.getByRole('radio', { name: 'Set & prints' }).check();
    assert.match(await p.locator('.card-facts .panel:visible').innerText(), /First Edition · Holo/);
    await p.locator('#dialog button[value=close]').click();
    await click(p, 'inspect-card');
    await p.waitForFunction(
      () =>
        document.querySelector('#dialog .card-lightbox local-photo img')
          ?.naturalWidth === 300,
    );
    assert.match(
      await p.locator('#dialog').innerText(),
      /Supplied card image · full resolution/,
    );
    await shot(p, 'supplied-full-inspection');
    await p.locator('#dialog button[value=close]').click();
    await click(p, 'photo');
    await p.locator('.print-detail local-photo img').waitFor();
    await p.waitForFunction(
      () =>
        document.querySelector('.print-detail local-photo img')?.naturalWidth ===
        300,
    );
    assert.match(
      await p.locator('.print-detail').innerText(),
      /From the bundled asset library \(2 supplied designs\)/,
    );
    assert.equal(await p.locator('.print-detail [data-photo]').count(), 1);
    await p.locator('.print-detail [data-close]').click();
    await p.locator('.print-detail').waitFor({ state: 'detached' });
    await click(p, 'collection');
    await roundSetup(p);
    await p.locator('.carousel > .pack .wrapper local-photo img').waitFor();
    await p.waitForFunction(
      () =>
        document
          .querySelector('.carousel > .pack .wrapper local-photo img')
          ?.getAttribute('src')
          .endsWith('base1.png'),
    );
    assert.match(
      await p.locator('[data-act="variant/pack:base1"]').innerText(),
      /Pack design 1 \/ 2/,
    );
    await shot(p, 'supplied-booster-selection');
    await click(p, 'variant/pack:base1');
    await p.waitForFunction(
      () =>
        document
          .querySelector('.carousel > .pack .wrapper local-photo img')
          ?.getAttribute('src')
          .endsWith('base1--2.png'),
    );
    assert.match(
      await p.locator('[data-act="variant/pack:base1"]').innerText(),
      /Pack design 2 \/ 2/,
    );
    await p.reload();
    await pageIs(p, 'home');
    // Reload recreates the bundle index. Resolve the fixture's broken image
    // before drawing the first card so it can't randomly replace the good scan.
    await click(p, 'collection');
    await p.locator('[data-act="card/base1-5"] catalog-photo img').waitFor();
    await roundSetup(p);
    await p.waitForFunction(
      () =>
        document
          .querySelector('.carousel > .pack .wrapper local-photo img')
          ?.getAttribute('src')
          .endsWith('base1--2.png'),
    );

    await click(p, 'products');
    await pageIs(p, 'products');
    await p.locator('[data-act="product/trainer"] local-photo img').waitFor();
    await shot(p, 'supplied-product-shelf');
    await click(p, 'product/trainer');
    await p.waitForFunction(
      () =>
        document.querySelector('.product-stage local-photo img')?.naturalWidth ===
        400,
    );
    assert.match(
      await p.locator('.art-source').innerText(),
      /Your supplied packaging image/,
    );
    await click(p, 'inspect-product');
    await p.locator('.package-viewer local-photo img').waitFor();
    assert.ok(await p.locator('#dialog').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    assert.equal(await p.locator('.package-viewer .desk-package').isVisible(), false);
    await p.locator('#dialog button[value=close]').click();
    assert.equal(
      await p.locator('[data-act^="variant/product:trainer"]').count(),
      0,
    );
    await click(p, 'products');
    await click(p, 'product/ultra');
    await click(p, 'extra/2');
    await p.waitForFunction(
      () =>
        document.querySelector('#dialog .inspect-extra local-photo img')
          ?.naturalWidth === 120,
    );
    assert.match(
      await p.locator('#dialog .extra-source').innerText(),
      /Your supplied photo/,
    );
    await p.locator('#dialog button[value=close]').click();

    const fixture = fresh();
    fixture.packs.push({ id: 'base1', xp: 50 });
    await click(p, 'home');
    await click(p, 'settings');
    await p.locator('#import').setInputFiles({
      name: 'player.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(fixture)),
    });
    await click(p, 'confirm');
    await click(p, 'my-binder');
    await click(p, 'binder-tab/packs');
    await p.locator('.pack-stream local-photo img').first().waitFor();
    await p.locator('[data-act^="open-earned/"]').first().click();
    await click(p, 'confirm');
    await pageIs(p, 'reveal');
    await p.locator('.opening .pack .wrapper local-photo img').waitFor();
    await shot(p, 'supplied-pack-opening');
    await click(p, 'tear');
    await p.locator('.card-back').waitFor();
    await p.waitForFunction(
      () =>
        document.querySelector('.card-back local-photo img')?.naturalWidth ===
        300,
    );
    // The supplied rare scan belongs in the last slot of this five-card pack.
    for (let i = 0; i < 4; i++) {
      await click(p, 'flip');
      await click(p, 'next-card');
    }
    await click(p, 'flip');
    await p.locator('.display-card local-photo[data-id="base1-4"] img').waitFor();
    await p.waitForFunction(
      () =>
        document.querySelector('.display-card local-photo img')?.naturalWidth ===
        300,
    );
    assert.equal(
      await p.locator('.display-card local-photo').getAttribute('data-size'),
      'full',
    );
    assert.equal(
      await css(p, '.display-card local-photo img', 'objectFit'),
      'contain',
    );
    await shot(p, 'supplied-card-reveal');
    await click(p, 'next-card');
    assert.equal(await p.locator('.results .card-face').count(), 5);
    await p.locator('.results local-photo[data-id="base1-4"] img').waitFor();
    assert.equal(await p.locator('.results local-photo img').count(), 1);
    await p.reload();
    await pageIs(p, 'reveal');
    assert.equal(await p.locator('.results .card-face').count(), 5);
    await click(p, 'results-album');
    await pageIs(p, 'my-binder');
    await click(p, 'collection');
    await pageIs(p, 'collection');
    assert.ok((await p.locator('.album-card:not(.unowned)').count()) >= 1);
    assert.deepEqual(errors, []);
    console.log(
      'supplied card/packaging images, TCGdex fallback recovery, variants, full-screen inspection, reveal and save refresh passed.',
    );
  } finally {
    await browser.close();
  }
}

async function thumbnailJourney() {
  const browser = await chromium.launch({ chromiumSandbox: true });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(15000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await routeTcgdex(p);
    await p.goto(url);
    await pageIs(p, 'home');
    await click(p, 'collection');
    await click(p, 'card/base1-4');
    await click(p, 'photo');
    const sample = makePng(480, 640, [220, 120, 40]);
    await p.locator('.print-detail input[type=file]').setInputFiles({
      name: 'card.png',
      mimeType: 'image/png',
      buffer: sample,
    });
    await p.locator('.print-detail local-photo img').waitFor();
    await p.waitForFunction(
      () =>
        document.querySelector('.print-detail local-photo img')?.naturalWidth ===
        480,
    );
    await p.locator('.print-detail [data-close]').click();
    await p.locator('.print-detail').waitFor({ state: 'detached' });
    await click(p, 'collection');
    await p.locator('[data-act="card/base1-4"] local-photo img').waitFor();
    await p.waitForFunction(
      () =>
        document.querySelector('[data-act="card/base1-4"] local-photo img')
          ?.naturalWidth === 270 &&
        document.querySelector('[data-act="card/base1-4"] local-photo img')
          ?.naturalHeight === 360,
    );
    const stored = await p.evaluate(
      key =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open(key, 1);
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const tx = request.result.transaction('photos', 'readonly');
            const get = tx.objectStore('photos').get('base1-4');
            get.onsuccess = () =>
              resolve({
                hasThumb: !!get.result?.thumbBytes,
                full: get.result?.bytes?.byteLength || 0,
                thumb: get.result?.thumbBytes?.byteLength || 0,
              });
            get.onerror = () => reject(get.error);
          };
        }),
      saveKey('photos'),
    );
    assert.equal(stored.hasThumb, true);
    assert.ok(stored.thumb > 0 && stored.thumb < stored.full);
    await click(p, 'card/base1-4');
    await pageIs(p, 'detail');
    await p.waitForFunction(
      () =>
        document.querySelector('.detail-art local-photo img')?.naturalWidth ===
        480,
    );
    await p.reload();
    await pageIs(p, 'home');
    await click(p, 'collection');
    await p.waitForFunction(
      () =>
        document.querySelector('[data-act="card/base1-4"] local-photo img')
          ?.naturalWidth === 270,
    );
    await click(p, 'card/base1-4');
    await pageIs(p, 'detail');
    await p.waitForFunction(
      () =>
        document.querySelector('.detail-art local-photo img')?.naturalWidth ===
        480,
    );
    assert.deepEqual(errors, []);
    console.log(
      '270x360 thumbnail, on-demand 480px full view and refresh persistence passed.',
    );
  } finally {
    await browser.close();
  }
}

async function serviceWorkerJourney() {
  const browser = await chromium.launch({ chromiumSandbox: true });
  try {
    const scope = new URL('./', url).href;
    const prefix = 'booster-math:' + scope + ':';
    const oldKey = prefix + '11';
    const worker = await (await fetch(new URL('sw.js', scope))).text();
    const currentKey = prefix + worker.match(/const cacheName = prefix \+ '(\d+)'/)[1];
    const obsolete = new URL('art/original/ember-0.webp', url).href;
    const metaUrl = new URL('tcgdex-meta-en.json', scope).href;
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
    });
    await ctx.addInitScript(
      ({ oldKey: key, obsolete: url }) => {
        try {
          if (localStorage.getItem('booster-sw-old-seeded')) return;
          localStorage.setItem('booster-sw-old-seeded', '1');
          caches
            .open(key)
            .then((cache) =>
              cache.put(url, new Response('obsolete', { status: 200 })),
            );
        } catch {
          // Cache storage may be unavailable in unusual contexts.
        }
      },
      { oldKey, obsolete },
    );
    const p = await ctx.newPage();
    p.setDefaultTimeout(30000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(url);
    await pageIs(p, 'home');
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    // Reload under service-worker control so shell, metadata and images cache.
    await p.reload();
    await pageIs(p, 'home');
    await p.locator('[data-piece="shop"]').click();
    await p.locator('[data-shop="props"]').click();
    await p.locator('[data-desk="showcase"]').click();
    await p.waitForFunction(() => {
      const images = [...document.querySelectorAll('.showcase catalog-photo img')];
      return images.length === 3 && images.every((img) => img.naturalWidth > 0);
    });
    await sleep(400);
    const state = await p.evaluate(
      async ({ obsolete, metaUrl }) => {
        const keys = await caches.keys();
        let obsoleteCached = false;
        let metaCached = false;
        let assetCached = 0;
        for (const key of keys) {
          const cache = await caches.open(key);
          if (await cache.match(obsolete)) obsoleteCached = true;
          if (await cache.match(metaUrl)) metaCached = true;
          for (const request of await cache.keys())
            if (request.url.startsWith('https://assets.tcgdex.net/'))
              assetCached++;
        }
        return { keys, obsoleteCached, metaCached, assetCached };
      },
      { obsolete, metaUrl },
    );
    assert.equal(state.keys.includes(oldKey), false);
    assert.equal(state.keys.includes(currentKey), true);
    assert.equal(state.obsoleteCached, false);
    assert.equal(state.metaCached, true);
    assert.ok(state.assetCached >= 1, 'expected cached official TCGdex image');

    await ctx.setOffline(true);
    await p.reload();
    await pageIs(p, 'home');
    await click(p, 'shop');
    await click(p, 'products');
    await pageIs(p, 'products');
    assert.equal(await p.locator('.pack-option').count(), 16);
    await click(p, 'show-shelf');
    assert.equal(await p.locator('.product-tile .desk-package:visible').count(), 11);
    await click(p, 'home');
    await p.locator('[data-piece="shop"]').click();
    await p.locator('[data-shop="props"]').click();
    await p.locator('[data-desk="showcase"]').click();
    await p.waitForFunction(() => {
      const images = [...document.querySelectorAll('.showcase catalog-photo img')];
      return images.length === 3 && images.every((img) => img.naturalWidth > 0);
    });
    assert.equal(
      await p.locator('.showcase .card-face[data-art="tcgdex"]').count(),
      3,
    );
    await ctx.setOffline(false);
    assert.deepEqual(errors, []);
    console.log(
      'stale service-worker cache removed; metadata and genuine TCGdex images served offline from cache.',
    );
  } finally {
    await browser.close();
  }
}

async function interruptedAlbum() {
  const browser = await chromium.launch({ chromiumSandbox: true });
  try {
    const p = await browser.newPage({ viewport: {width: 360, height: 800}, serviceWorkers: 'block' });
    p.setDefaultTimeout(10000);
    let offline = true;
    await p.route('https://assets.tcgdex.net/**', route => {
      if (offline || route.request().url().endsWith('/low.webp')) return route.abort();
      return route.fulfill({contentType: 'image/png', body: CDN_HIGH,
        headers: {'Access-Control-Allow-Origin': '*'}});
    });
    await p.goto(url);
    await pageIs(p, 'home');
    await p.evaluate(async () => {
      const {setById} = await import('./library.mjs');
      const {transaction} = await import('./store.mjs');
      await transaction(s => {
        s.selected = 'sm12';
        for (const c of setById.base1.cards.slice(0, 90))
          s.owned[c.id] = {count: 1, date: '2026-12-16'};
      });
    });
    await p.reload();
    await click(p, 'collection');
    const pictures = status => p.locator('.album catalog-photo[data-' + status + ']').nth(8)
      .waitFor({ state: 'attached' });
    await pictures('unavailable');
    assert.equal(await p.locator('[data-field=selected]').inputValue(), 'base1');
    assert.equal(await p.locator('.album-card.unowned').count(), 0);
    assert.equal(await p.locator('.album .offline-name').count(), 9);
    const stored = await p.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
    assert.equal(stored.selected, 'sm12');
    assert.equal(Object.keys(stored.owned).length, 90);
    await fit(p, 'album without connection');
    offline = false;
    await click(p, 'retry-images');
    await pictures('loaded');
    assert.equal(await p.locator('.retry-images').isVisible(), false);
    offline = true;
    await p.selectOption('[data-field=selected]', 'sm12');
    await pictures('unavailable');
    offline = false;
    await p.evaluate(() => window.dispatchEvent(new Event('online')));
    await pictures('loaded');
    assert.equal(await p.locator('.album-card.unowned').count(), 9);
    assert.equal(await p.locator('[data-field=selected]').inputValue(), 'sm12');
    console.log('90-card profile, alternate image size, manual retry and automatic reconnect passed.');
  } finally {
    await browser.close();
  }
}

await interruptedAlbum();
await catalogJourney();
await bundledJourney();
await thumbnailJourney();
await serviceWorkerJourney();
