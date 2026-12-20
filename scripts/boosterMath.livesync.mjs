import { usePlayer } from './boosterMath.testProfile.mjs';
// Mocked-API browser test for the in-game incremental TCGdex update path:
// retries, new cards/sets, overlay persistence, duplicate prevention and
// offline fallback.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { saveKey } from '../public/Games/BoosterMath/save-slot.mjs';
import { makePng } from './boosterMath.fixtures.mjs';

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
      path: path.join(out, name + '.jpg'),
      type: 'jpeg',
      quality: 86,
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
const IMAGE = makePng(600, 825, [40, 100, 200]);
const IMAGE_LOW = makePng(245, 337, [40, 100, 200]);

const mock = {
  offline: false,
  calls: new Map(),
  failFirst: new Set(['base1-999']),
};
const setsBrief = {
  en: [
    {
      id: 'base1',
      name: 'Base Set',
      cardCount: { total: 102, official: 102 },
      logo: 'https://assets.tcgdex.net/en/base/base1/logo',
    },
    {
      id: 'xnew',
      name: 'Mock New Set',
      cardCount: { total: 2, official: 2 },
    },
  ],
  ja: [
    {
      id: 'S12a',
      name: 'VSTARユニバース',
      cardCount: { total: 258, official: 172 },
    },
  ],
};
const cardsBrief = {
  en: [
    {
      id: 'base1-999',
      localId: '999',
      name: 'Overlay Pikachu',
      image: 'https://assets.tcgdex.net/en/base/base1/999',
    },
    {
      id: 'xnew-001',
      localId: '1',
      name: 'Mockmon',
      image: 'https://assets.tcgdex.net/en/mock/xnew/1',
    },
    { id: 'xnew-002', localId: '2', name: 'Mocktwo' },
  ],
  ja: [],
};
const detail = (id, localId, name, extra = {}) => ({
  id,
  localId,
  name,
  category: 'Pokemon',
  rarity: 'Common',
  hp: 60,
  types: ['Grass'],
  illustrator: 'Mock Artist',
  stage: 'Basic',
  variants: {
    normal: true,
    reverse: true,
    holo: false,
    firstEdition: false,
    wPromo: false,
  },
  variants_detailed: [
    { type: 'normal', size: 'standard' },
    { type: 'reverse', size: 'standard', foil: 'pokeball' },
  ],
  legal: { standard: true, expanded: true },
  updated: '2026-12-14T00:00:00Z',
  set: { id: id.slice(0, id.lastIndexOf('-')) },
  ...extra,
});
const details = {
  'base1-999': detail('base1-999', '999', 'Overlay Pikachu', {
    rarity: 'Illustration Rare',
    hp: 70,
    types: ['Lightning'],
    image: 'https://assets.tcgdex.net/en/base/base1/999',
  }),
  'xnew-001': detail('xnew-001', '1', 'Mockmon', {
    hp: 60,
    types: ['Grass'],
    image: 'https://assets.tcgdex.net/en/mock/xnew/1',
  }),
  'xnew-002': detail('xnew-002', '2', 'Mocktwo', {
    rarity: 'Rare',
    hp: 90,
    types: ['Fire'],
  }),
};
const setDetails = {
  xnew: {
    id: 'xnew',
    name: 'Mock New Set',
    releaseDate: '2026-12-01',
    serie: { id: 'sv', name: 'Mock Series' },
    cardCount: { total: 2, official: 2 },
    logo: 'https://assets.tcgdex.net/en/mock/xnew/logo',
    tcgOnline: 'MOCK',
  },
};

const browser = await chromium.launch({ chromiumSandbox: true });
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    reducedMotion: 'reduce',
    serviceWorkers: 'block',
  });
  const p = await ctx.newPage();
  await usePlayer(p);
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on('pageerror', (error) => errors.push(error.message));
  await p.route('https://assets.tcgdex.net/**', async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    const body = /low\.webp$/.test(pathname) ? IMAGE_LOW.slice() : IMAGE.slice();
    await route.fulfill({
      status: 200,
      contentType: 'image/png',
      headers: { 'access-control-allow-origin': '*' },
      body,
    });
  });
  await p.route('https://api.tcgdex.net/**', async (route) => {
    const endpoint = new URL(route.request().url()).pathname.replace('/v2', '');
    mock.calls.set(endpoint, (mock.calls.get(endpoint) || 0) + 1);
    const respond = (status, data) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        headers: { 'access-control-allow-origin': '*' },
        body: JSON.stringify(data),
      });
    if (mock.offline) return route.abort('failed');
    if (endpoint === '/en/series/tcgp') return respond(200, { sets: [] });
    if (endpoint === '/en/sets') return respond(200, setsBrief.en);
    if (endpoint === '/ja/sets') return respond(200, setsBrief.ja);
    if (endpoint === '/en/cards') return respond(200, cardsBrief.en);
    if (endpoint === '/ja/cards') return respond(200, cardsBrief.ja);
    let match = endpoint.match(/^\/en\/sets\/(.+)$/);
    if (match) {
      const set = setDetails[decodeURIComponent(match[1])];
      return set ? respond(200, set) : respond(404, { error: 'not found' });
    }
    match = endpoint.match(/^\/en\/cards\/(.+)$/);
    if (match) {
      const id = decodeURIComponent(match[1]);
      if (mock.failFirst.has(id)) {
        mock.failFirst.delete(id);
        return respond(503, { error: 'temporary' });
      }
      return details[id]
        ? respond(200, details[id])
        : respond(404, { error: 'not found' });
    }
    return respond(404, { error: 'unknown ' + endpoint });
  });
  await p.goto(url);
  await pageIs(p, 'home');
  await click(p, 'collection');
  await pageIs(p, 'collection');
  await p.locator('.album-options summary').click();
  assert.match(
    await p.locator('[data-tcgdex-status]').first().innerText(),
    /34,800 cards synced · 23,820 official images/,
  );
  await shot(p, 'livesync-before');

  await p.locator('[data-act="tcgdex-sync"]').first().click();
  await p.waitForFunction(
    () =>
      /TCGdex updated|TCGdex catalog is up to date|TCGdex unavailable/.test(
        document.querySelector('#notice')?.textContent || '',
      ),
    null,
    { timeout: 20000 },
  );
  const notice = await p.locator('#notice').innerText();
  assert.equal(notice, 'TCGdex updated · 3 new cards · 1 new set');
  assert.equal(mock.calls.get('/en/cards/base1-999'), 2, 'expected one retry');
  assert.match(
    await p.locator('[data-tcgdex-status]').first().innerText(),
    /34,803 cards synced · 23,822 official images/,
  );
  const overlay = await p.evaluate(
    key => JSON.parse(localStorage.getItem(key) || 'null'), saveKey('catalog'),
  );
  assert.equal(overlay.addedCards.length, 1);
  assert.equal(overlay.addedSets.length, 1);
  assert.equal(Object.keys(overlay.meta.en.cards).length, 3);
  assert.equal(overlay.meta.en.sets.xnew.releaseDate, '2026-12-01');
  assert.equal(overlay.meta.en.sets.xnew.booster.code, 'MOCK');

  await p.locator('[data-field=selected]').selectOption('xnew');
  await p.waitForFunction(
    () => document.querySelector('[data-field=selected]')?.value === 'xnew',
  );
  await p.locator('.album-card').nth(1).waitFor();
  assert.equal(await p.locator('.album-card').count(), 2);
  await p.locator('.album-tools [data-size-choice="large"]').click();
  assert.match(await p.locator('.album-card').first().getAttribute('aria-label'), /Mockmon/);
  assert.match(await p.locator('.album-card').nth(1).getAttribute('aria-label'), /Mocktwo/);
  assert.equal(
    await p.locator('.album-card').first().locator('.card-face').getAttribute('data-art'),
    'tcgdex',
  );
  assert.equal(
    await p.locator('.album-card').nth(1).locator('.card-face').getAttribute('data-art'),
    'missing',
  );
  assert.match(
    await p.locator('.album-card').first().getAttribute('aria-label'),
    /missing · Common/i,
  );
  assert.match(
    await p.locator('.album-card').nth(1).getAttribute('aria-label'),
    /missing · Rare/i,
  );
  await p.locator('.album-options summary').click();
  assert.match(await p.locator('.set-meta').first().innerText(), /2026-12-01/);
  assert.match(await p.locator('.set-meta').first().innerText(), /Booster code MOCK/);
  assert.match(
    await p.locator('.set-coverage').first().innerText(),
    /1 \/ 2 official card images/,
  );
  await p.waitForFunction(
    () =>
      document.querySelector('.album-card catalog-photo img')?.naturalWidth ===
      245,
  );
  await shot(p, 'livesync-new-set');

  await p.locator('[data-field=selected]').selectOption('base1');
  await p.waitForFunction(
    () => document.querySelector('[data-field=selected]')?.value === 'base1',
  );
  await p.locator('[data-field=search]').fill('999');
  await p.locator('[data-act="card/base1-999"]').waitFor();
  assert.match(
    await p.locator('[data-act="card/base1-999"]').getAttribute('aria-label'),
    /Overlay Pikachu/,
  );
  assert.equal(
    await p
      .locator('[data-act="card/base1-999"] .card-face')
      .getAttribute('data-art'),
    'tcgdex',
  );
  assert.match(
    await p.locator('[data-act="card/base1-999"]').getAttribute('aria-label'),
    /missing · Illustration Rare/i,
  );
  await p.locator('[data-field=search]').fill('');
  await shot(p, 'livesync-existing-set');

  await p.reload();
  await pageIs(p, 'home');
  await click(p, 'collection');
  await pageIs(p, 'collection');
  await p.locator('.album-options summary').click();
  assert.match(
    await p.locator('[data-tcgdex-status]').first().innerText(),
    /34,803 cards synced · 23,822 official images/,
  );
  await p.locator('[data-field=selected]').selectOption('xnew');
  await p.waitForFunction(
    () => document.querySelector('[data-field=selected]')?.value === 'xnew',
  );
  assert.equal(await p.locator('.album-card').count(), 2);
  await p.locator('[data-field=selected]').selectOption('base1');
  await p.locator('[data-field=search]').fill('999');
  await p.locator('[data-act="card/base1-999"]').waitFor();
  await p.locator('[data-field=search]').fill('');

  const before = JSON.stringify([...mock.calls.entries()]);
  await p.locator('.album-options summary').click();
  await p.locator('[data-act="tcgdex-sync"]').first().click();
  await p.waitForFunction(
    () =>
      /TCGdex catalog is up to date|TCGdex updated|TCGdex unavailable/.test(
        document.querySelector('#notice')?.textContent || '',
      ),
    null,
    { timeout: 20000 },
  );
  assert.equal(
    await p.locator('#notice').innerText(),
    'TCGdex catalog is up to date.',
  );
  assert.equal(mock.calls.get('/en/cards/base1-999'), 2);
  assert.notEqual(JSON.stringify([...mock.calls.entries()]), before);

  mock.offline = true;
  await p.locator('[data-act="tcgdex-sync"]').first().click();
  await p.waitForFunction(
    () =>
      /TCGdex unavailable|TCGdex catalog is up to date|TCGdex updated/.test(
        document.querySelector('#notice')?.textContent || '',
      ),
    null,
    { timeout: 20000 },
  );
  assert.equal(
    await p.locator('#notice').innerText(),
    'TCGdex unavailable. Using the cached catalog.',
  );
  assert.match(
    await p.locator('[data-tcgdex-status]').first().innerText(),
    /34,803 cards synced · 23,822 official images/,
  );
  await p.locator('[data-field=selected]').selectOption('xnew');
  await p.waitForFunction(
    () => document.querySelector('[data-field=selected]')?.value === 'xnew',
  );
  assert.equal(await p.locator('.album-card').count(), 2);
  assert.deepEqual(errors, []);
  console.log(
    'live incremental update passed: retry, 3 new cards, new set, overlay persistence, no duplicates and offline fallback.',
  );
} finally {
  await browser.close();
}
