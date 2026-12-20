import { usePlayer } from './boosterMath.testProfile.mjs';
// Independent verification of the running game with the live TCGdex CDN.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || 'playwright'
);
const base = process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/';
const url = new URL('Games/BoosterMath/index.html', base).href;
const out = process.env.BOOSTER_QA || '';
if (out) await mkdir(out, { recursive: true });
const shot = async (p, name) => {
  if (out)
    await p.screenshot({
      path: path.join(out, name + '.png'),
      animations: 'disabled',
    });
};
const click = async (p, id) => {
  if (id === 'collection' && !await p.locator('[data-act="collection"]:visible').count()) await click(p, 'my-binder');
  await p.locator('[data-act="' + id + '"]').first().click();
  await p.waitForFunction(
    () => document.querySelector('#shell')?.getAttribute('aria-busy') !== 'true',
  );
};
const pageIs = (p, name) =>
  p.locator('#shell[data-page="' + name + '"]').waitFor();

const browser = await chromium.launch({ chromiumSandbox: true });
try {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  });
  const p = await ctx.newPage();
  await usePlayer(p);
  p.setDefaultTimeout(20000);
  const errors = [];
  const external = [];
  p.on('pageerror', (error) => errors.push(error.message));
  p.on('console', (message) => {
    if (message.type() === 'error') errors.push('console: ' + message.text());
  });
  p.on('request', (request) => {
    const target = request.url();
    if (target.includes('art/original')) errors.push('obsolete art: ' + target);
    if (target.startsWith('https://assets.tcgdex.net/'))
      external.push(target);
  });
  await p.goto(url);
  await pageIs(p, 'home');
  await p.locator('[data-piece="shop"]').click();
  await p.locator('[data-shop="props"]').click();
  await p.locator('[data-desk="showcase"]').click();
  await p.waitForFunction(
    () => {
      const images = [
        ...document.querySelectorAll('.showcase .card-face catalog-photo img'),
      ];
      return (
        images.length > 0 && images.every((img) => img.naturalWidth > 0)
      );
    },
    null,
    { timeout: 20000 },
  );
  const home = await p.evaluate(() => ({
    faces: [...document.querySelectorAll('.showcase .card-face')].map(
      (face) => ({
        art: face.dataset.art,
        rarity: face.dataset.rarity || '',
        chip: face.querySelector('.rarity-chip')?.innerText || '',
        image: (() => {
          const img = face.querySelector('img');
          return img
            ? {
                width: img.naturalWidth,
                height: img.naturalHeight,
                src: img.currentSrc || img.src,
              }
            : null;
        })(),
      }),
    ),
  }));
  assert.ok(home.faces.some((face) => face.art === 'tcgdex'));
  await shot(p, 'home-genuine');
  await p.locator('[data-window="showcase"] [data-desk="close"]').click();
  console.log('HOME', JSON.stringify(home.faces));

  await click(p, 'collection');
  await pageIs(p, 'collection');
  await p.waitForTimeout(2500);
  const collection = await p.evaluate(() => ({
    status: document.querySelector('[data-tcgdex-status]')?.textContent || '',
    setMeta: document.querySelector('.set-meta')?.textContent || '',
    coverage: document.querySelector('.set-coverage')?.textContent || '',
    cards: [...document.querySelectorAll('.album-card')]
      .slice(0, 8)
      .map((button) => ({
        label: button.getAttribute('aria-label'),
        art: button.querySelector('.card-face')?.dataset.art,
        rarity: button.querySelector('.card-face')?.dataset.rarity || '',
        caption: button.querySelector('small')?.textContent || '',
        loaded:
          button.querySelector('catalog-photo')?.dataset.loaded === 'true',
        image: (() => {
          const img = button.querySelector('img');
          return img
            ? {
                width: img.naturalWidth,
                height: img.naturalHeight,
                src: img.currentSrc || img.src,
              }
            : null;
        })(),
      })),
  }));
  assert.match(collection.status, /catalog/i);
  assert.ok(collection.cards.some((card) => card.art === 'tcgdex'));
  assert.ok(collection.cards.some((card) => card.rarity));
  assert.match(collection.setMeta, /\d{4}-\d{2}-\d{2}/);
  await shot(p, 'collection-genuine');

  await click(p, 'card/base1-4');
  await pageIs(p, 'detail');
  await p.waitForFunction(
    () => document.querySelector('.detail-art img')?.naturalWidth > 0,
    null,
    { timeout: 20000 },
  );
  await click(p, 'card-info');
  const detail = await p.evaluate(() => ({
    panel: document.querySelector('.card-facts')?.textContent || '',
    art: document.querySelector('.detail-art .card-face')?.dataset.art,
    image: (() => {
      const img = document.querySelector('.detail-art img');
      return {
        width: img.naturalWidth,
        height: img.naturalHeight,
        src: img.currentSrc || img.src,
      };
    })(),
  }));
  assert.match(detail.panel, /Official TCGdex card image/);
  assert.match(detail.panel, /Rare/);
  assert.match(detail.panel, /Mitsuhiro Arita/);
  assert.match(detail.panel, /120/);
  assert.match(detail.panel, /Fire/);
  assert.match(detail.panel, /First Edition/);
  assert.equal(detail.image.width, 600);
  assert.equal(detail.image.height, 825);
  assert.ok(detail.image.src.endsWith('/high.webp'));
  await p.locator('#dialog button[value=close]').click();
  await shot(p, 'detail-genuine');

  await click(p, 'inspect-card');
  await p.locator('#dialog .card-lightbox .card-face').waitFor();
  await p.waitForFunction(
    () => document.querySelector('#dialog img')?.naturalWidth > 0,
    null,
    { timeout: 20000 },
  );
  const inspection = await p.evaluate(() => ({
    text: document.querySelector('#dialog')?.innerText || '',
    image: (() => {
      const img = document.querySelector('#dialog img');
      return { width: img.naturalWidth, height: img.naturalHeight, src: img.src };
    })(),
  }));
  assert.match(inspection.text, /Official TCGdex card image · 600 × 825 WebP/);
  assert.equal(inspection.image.width, 600);
  await shot(p, 'inspection-genuine');
  await p.locator('#dialog button[value=close]').click();

  await click(p, 'collection');
  await pageIs(p, 'collection');
  await p.locator('[data-field=selected]').selectOption('30th-c');
  await p.waitForFunction(
    () => document.querySelector('[data-field=selected]')?.value === '30th-c',
  );
  await p.locator('[data-field=search]').fill('001');
  await p.waitForTimeout(150);
  await p.locator('.album-card').first().waitFor();
  await p.locator('.album-card .missing-art .offline-name').first().waitFor();
  const missing = await p.evaluate(() => ({
    art: document.querySelector('.album-card .card-face')?.dataset.art,
    label: document.querySelector('.album-card')?.getAttribute('aria-label'),
  }));
  assert.equal(missing.art, 'missing');
  await p.locator('[data-field=search]').fill('');

  // Live update check against the real TCGdex API (incremental, up to date).
  await p.locator('.album-options summary').click();
  await p.locator('[data-act="tcgdex-sync"]').first().click();
  await p.waitForFunction(
    () =>
      /TCGdex catalog is up to date|TCGdex updated|TCGdex unavailable/.test(
        document.querySelector('#notice')?.textContent || '',
      ),
    null,
    { timeout: 30000 },
  );
  const notice = await p.locator('#notice').innerText();
  assert.match(notice, /TCGdex catalog is up to date|TCGdex updated/);
  console.log('LIVE_SYNC_NOTICE', notice);

  // Print binder detail shows genuine TCGdex image and factual metadata.
  await click(p, 'prints');
  await pageIs(p, 'prints');
  await p.locator('.print-sync').waitFor();
  const printStatus = await p.locator('.print-sync').innerText();
  await p.locator('.print-tools input[type=search]').fill('base1-4');
  await p.waitForTimeout(150);
  await p.locator('[data-entry="base1-4"]').click();
  await p.locator('.print-detail catalog-photo').waitFor();
  await p.waitForFunction(
    () =>
      (document.querySelector('.print-detail catalog-photo img')?.naturalWidth ||
        0) > 0,
    null,
    { timeout: 20000 },
  );
  const printDetail = await p.evaluate(() => ({
    facts: document.querySelector('.print-detail .print-facts')?.textContent || '',
    image: (() => {
      const img = document.querySelector('.print-detail catalog-photo img');
      return { width: img.naturalWidth, height: img.naturalHeight };
    })(),
  }));
  assert.match(printDetail.facts, /Rare/);
  assert.match(printDetail.facts, /Mitsuhiro Arita/);
  assert.equal(printDetail.image.width, 600);
  await shot(p, 'print-detail-genuine');
  await p.locator('.print-detail [data-close]').click();

  assert.deepEqual(errors, []);
  assert.ok(external.length > 0, 'expected genuine TCGdex asset requests');
  const summary = {
    checkedAt: new Date().toISOString(),
    url,
    home,
    collection,
    detail,
    inspection,
    missing,
    printStatus,
    printDetail,
    liveSyncNotice: notice,
    tcgdexAssetRequests: external.length,
    errors,
  };
  if (out)
    await writeFile(
      path.join(out, 'live-game-verification.json'),
      JSON.stringify(summary, null, 2) + '\n',
    );
  console.log(
    'Live game verification passed:',
    external.length,
    'official TCGdex asset requests, 0 errors.',
  );
} finally {
  await browser.close();
}
