import { usePlayer } from './boosterMath.testProfile.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fresh } from '../public/Games/BoosterMath/progress.mjs';
import { ballInventory } from '../public/Games/BoosterMath/vault.mjs';
import { energyStatus } from '../public/Games/BoosterMath/energy.mjs';
import { boosterSets, products } from '../public/Games/BoosterMath/catalog.mjs';
import { setById } from '../public/Games/BoosterMath/library.mjs';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/';
const url = new URL('Games/BoosterMath/index.html', base).href;
const out = process.env.BOOSTER_QA;
if (out) await mkdir(out, { recursive: true });
const copies = count => ({ count, date: '2026-12-15' });
const data = fresh();
data.owned = {
  'ja_S12a-001': copies(1), 'base1-1': copies(2), 'base1-4': copies(1),
  'base1-23': copies(2), 'base1-43': copies(4), 'base1-44': copies(2),
};
data.favorites = ['base1-44'];
data.settings.photosOnly = true;
data.journey.points = 799;
data.packs.push({ id: 'base1', xp: 50 }, { id: 'base1', xp: 0 }, { id: 'sv03.5', xp: 0 });
data.summons = products.map((p, i) => ({
  product: p.id, pack: i % 2 === 0 ? 'ja_S12a' : 'sv03.5', left: p.count,
}));
data.opened = 1;
data.badges = ['pack', 'rare'];
data.journey.packLog = [{ pack: 'base1', product: 'trainer', count: 1 }];

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? { chromiumSandbox: true } : {});
  try {
    const ctx = await browser.newContext({
      hasTouch: true, isMobile: true, reducedMotion: 'reduce',
      viewport: { width: 390, height: 844 }, serviceWorkers: 'block',
    });
    const page = await ctx.newPage();
    await usePlayer(page);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    page.setDefaultTimeout(8500);
    const sel = action => page.locator('[data-act="' + action + '"]:visible').first();
    const tap = async action => {
      await sel(action).tap();
      await page.waitForSelector('#shell[aria-busy=false]');
    };
    const progress = () => page.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
    const checkBack = async selector => {
      const background = await page.locator(selector).evaluate(el => getComputedStyle(el, '::after').backgroundImage);
      assert.match(background, /\/art\/card-back\.png/);
    };
    const check = async label => {
      for (const [width, height] of [[390,844],[320,568],[393,852],[568,320],[844,390],[1024,1366],[1366,1024],[1440,900]]) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => new Promise(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
        const overflow = await page.evaluate(() =>
          [document.documentElement, ...document.querySelectorAll('main,dialog[open],.pack-stream,.album-top,.binder-heading,.binder-tabs,.pocket,.dex-heading,.print-tools,.dex-packs')]
            .filter(el => el.clientWidth && el.scrollWidth > el.clientWidth + 1)
            .map(el => [el.className || el.nodeName, el.scrollWidth, el.clientWidth]));
        if (out && engine === chromium && [390,320,844,1440].includes(width))
          await page.screenshot({ path: join(out, label + '-' + width + '.jpg'), quality: 87 });
        assert.deepEqual(overflow, [], label + ' ' + width + ' ' + JSON.stringify(overflow));
        if (label === 'card-back') {
          const fits = await page.locator('main').evaluate(main => {
            const box = main.getBoundingClientRect();
            return ['.card-back', '[data-act=flip]', '[data-act=all]'].every(selector => {
              const item = main.querySelector(selector).getBoundingClientRect();
              return item.height > 0 && item.top >= box.top - 1 && item.bottom <= box.bottom + 1;
            });
          });
          assert.ok(fits, 'card back and controls fit at ' + width + '×' + height);
        }
      }
      await page.setViewportSize({ width: 390, height: 844 });
    };
    const packsTab = async () => { await tap('my-binder'); await tap('binder-tab/packs'); };
    const rewards = page.locator('.pack-stream');
    const closeRewards = () => tap('home');
    const emptyRewards = async () => {
      assert.equal(await rewards.locator('.pack-option').count(), 0);
      assert.match(await rewards.innerText(), /No unopened packs/);
    };
    // Cover both pre-reset installs and the save slot used through Play build 39.
    await page.route(url, route => route.fulfill({contentType: 'text/html', body: '<main></main>'}), {times: 1});
    await page.goto(url);
    await page.evaluate(async old => {
      localStorage.setItem('hub-test', 'unchanged');
      localStorage.setItem('booster-math-guide-v1', JSON.stringify({dismissed:true}));
      localStorage.setItem('booster-math:fresh-start:guide', JSON.stringify({dismissed:true}));
      localStorage.setItem('booster-math:fresh-start-2:layout', JSON.stringify({wall:'lagoon'}));
      const { journey, ...save } = old;
      save.settings.journey = { ...journey, cashCents: 499, energy: { bolts: 0, since: Date.now() } };
      for (const key of ['booster-math', 'booster-math:fresh-start:progress', 'booster-math:fresh-start-2:progress']) {
        await new Promise((resolve, reject) => {
          const request = indexedDB.open(key, 1);
          request.onupgradeneeded = () => request.result.createObjectStore('progress');
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction('progress', 'readwrite');
            tx.objectStore('progress').put(save, 'player');
            tx.onabort = () => reject(tx.error);
            tx.oncomplete = () => { db.close(); resolve(); };
          };
        });
      }
    }, data);
    await page.reload();
    await page.waitForSelector('.desk-energy');
    const starter = await progress();
    assert.deepEqual(starter.owned, {});
    assert.deepEqual(starter.packs, []);
    assert.deepEqual(starter.summons, []);
    assert.deepEqual(starter.favorites, []);
    assert.deepEqual(starter.journey.gymWins, []);
    assert.equal(starter.journey.points, 0);
    assert.equal(starter.journey.cashCents, 10000);
    assert.equal(energyStatus(starter.journey).bolts, 10);
    assert.deepEqual(ballInventory(starter.journey), {red:1, blue:1, yellow:0, purple:0});
    assert.deepEqual(Object.keys(starter.journey.charms.items), ['figure']);
    assert.equal(await page.locator('.guide-invite, #guide').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('hub-test')), 'unchanged');
    await page.evaluate(async () => {
      const { transaction } = await import('./store.mjs');
      await transaction(s => { s.owned['base1-1'] = {count:1, date:'2026-12-16'}; });
    });
    await page.reload();
    await page.waitForSelector('.desk-energy');
    assert.equal((await progress()).owned['base1-1'].count, 1);
    assert.equal((await progress()).journey.charms.seed, starter.journey.charms.seed);
    assert.equal(await page.locator('.guide-invite').count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem('hub-test')), 'unchanged');
    await packsTab();
    await emptyRewards();
    await closeRewards();
    await page.evaluate(async s => {
      await (await import('./store.mjs')).transaction(current => Object.assign(current, s));
    }, data);
    await page.reload();
    await packsTab();
    await check('rewards');
    assert.equal(await rewards.locator('.pack-option').count(), 4);
    assert.match(await rewards.locator('.set-box').innerText(), /1999 1st Edition Booster Box/);
    assert.match(await sel('open-earned/base1').innerText(), /×2/);
    assert.doesNotMatch(await rewards.innerText(), /Opened|points|My balls|Card display/i);
    assert.equal(await sel('open-earned/sv03.5').count(), 1);
    const art = rewards.locator('.product-art .desk-package');
    assert.deepEqual(await art.evaluateAll(nodes => nodes.map(n => [n.dataset.shape, n.dataset.packSet])),
      ['ja_S12a','sv03.5','base1','sv03.5'].map(id => ['booster',id]));
    const total = data.summons.filter(p => p.pack === 'ja_S12a').reduce((sum, p) => sum + p.left, 0);
    assert.equal(await sel('open-summon/0').locator('.pack-quantity').innerText(), '×' + total);
    await tap('open-summon/0');
    await check('pack-confirm');
    await page.locator('#dialog [value=close]').tap();
    assert.deepEqual((await progress()).summons, data.summons);
    await tap('open-summon/0');
    await tap('confirm');
    const foil = page.locator('.opening .desk-package');
    assert.equal(await foil.getAttribute('data-pack-set'), 'ja_S12a');
    assert.equal(await foil.getAttribute('data-shape'), 'booster');
    await checkBack('.rising-back');
    await tap('tear');
    await checkBack('.display-card .card-back');
    await page.evaluate(async () => {
      const image = new Image();
      image.src = 'art/card-back.png';
      await image.decode();
    });
    await check('card-back');
    await tap('flip');
    await page.locator('.display-card .card-face').waitFor();
    await tap('next-card');
    await checkBack('.display-card .card-back');
    await page.reload();
    await checkBack('.display-card .card-back');
    await tap('all');
    await tap('results-home');
    await packsTab();
    assert.equal(await art.count(), 4);
    const stack = rewards.locator('.pack-option').filter({has:page.locator('[data-pack-set="ja_S12a"]')});
    assert.equal(await stack.locator('.pack-quantity').innerText(), '×' + (total - 1));
    assert.equal((await progress()).opened, 2);
    await closeRewards();
    await tap('my-binder');
    assert.equal(await page.locator('.album-card').count(), 0);
    assert.equal(await page.locator('.empty-slot').count(), 9);
    await tap('collection');
    await check('album-new');
    await tap('my-binder');
    await check('binder');
    await tap('binder-tab/extras');
    await check('extras');
    await tap('review-extras');
    await page.locator('#dialog button[value=close]').tap();
    assert.equal((await progress()).journey.points, 799);
    await tap('card/base1-43');
    await tap('favorite');
    await tap('binder-return');
    assert.equal(await sel('review-extras').count(), 0);
    await tap('binder-tab/stars');
    await tap('card/base1-43');
    await tap('favorite');
    await tap('binder-return');
    await tap('binder-tab/extras');
    await tap('review-extras');
    await tap('confirm');
    const after = await progress();
    assert.equal(after.journey.points, 802);
    assert.equal(after.owned['base1-43'].count, 1);
    assert.equal(after.owned['base1-44'].count, 2);
    await tap('auto-sell');
    await page.locator('[data-sell-tier=common]').uncheck();
    assert.ok(await sel('confirm').isDisabled());
    await page.locator('[data-sell-tier=rare]').check();
    await check('sell-settings');
    await tap('confirm');
    await tap('binder-tab/all');
    assert.equal(await page.locator('.book-window, .album-pages').count(), 0);
    await sel('card/base1-1').scrollIntoViewIfNeeded();
    await tap('card/base1-1');
    await tap('turn-card');
    await checkBack('.detail-art .card-face[data-back]');
    await check('binder-back');
    await tap('inspect-card');
    await checkBack('.inspection .card-face[data-back]');
    await page.locator('#dialog button[value=close]').tap();
    await tap('turn-card');
    assert.equal(await page.locator('.detail-art [data-back]').count(), 0);
    await tap('toss-one');
    if (engine === chromium) {
      // Another tab trades the only extra while this confirmation is still open.
      const other = await ctx.newPage();
      await usePlayer(other);
      await other.goto(url);
      for (const action of ['my-binder', 'collection', 'card/base1-1', 'toss-one', 'confirm']) {
        await other.locator('[data-act="' + action + '"]:visible').first().click();
        await other.waitForSelector('#shell[aria-busy=false]');
      }
      await other.close();
      await page.locator('[data-act=toss-one]').waitFor({ state: 'detached' });
    }
    await tap('confirm');
    assert.equal((await progress()).journey.points, 803);
    assert.equal(await sel('toss-one').count(), 0);
    await tap('binder-return');
    await page.reload();
    assert.deepEqual((await progress()).settings.autoSellTiers, ['rare']);
    await tap('my-binder');
    await tap('auto-sell');
    await tap('stop-selling');
    assert.deepEqual((await progress()).settings.autoSellTiers, []);
    await tap('auto-sell');
    await tap('confirm');
    assert.deepEqual((await progress()).settings.autoSellTiers, ['common']);
    await tap('home');
    await tap('prints');
    const packs = page.locator('.dex-packs .pack-option');
    assert.deepEqual(await packs.evaluateAll(els => els.map(el => el.dataset.act)),
      boosterSets.map(id => 'browse-pack/' + id));
    await check('dex-packs');
    await tap('browse-pack/sv03.5');
    const shown = page.locator('[data-entry]');
    await shown.first().waitFor();
    const ids = () => shown.evaluateAll(els => els.map(el => el.dataset.entry));
    const expected = setById['sv03.5'].cards.map(c => c.id);
    assert.deepEqual(await ids(), expected.slice(0, 24));
    await check('dex-pack');
    await page.locator('.print-tools [data-step="1"]').tap();
    assert.deepEqual(await ids(), expected.slice(24, 48));
    await page.locator('[data-options]').tap();
    await page.locator('[data-filter=owned]').tap();
    await page.locator('[data-reset]').tap();
    assert.deepEqual(await ids(), expected.slice(0, 24));
    await tap('back-to-packs');
    await tap('browse-pack/all');
    await page.locator('[data-entry]').first().waitFor();
    await page.locator('[data-options]').tap();
    await page.locator('print-binder select').selectOption('base1');
    await page.locator('[data-options]').tap();
    const brightness = id => page.locator('[data-entry="' + id + '"] .card-face').evaluate(el => getComputedStyle(el).filter);
    assert.equal(await brightness('base1-4'), 'none');
    assert.match(await brightness('base1-2'), /brightness\(0\.39/);
    await check('dex');
    await page.locator('[data-entry="base1-2"]').tap();
    await tap('turn-card');
    await checkBack('.viewer-art .card-face[data-back]');
    await check('dex-back');
    await tap('turn-card');
    assert.match(await page.locator('.viewer-art .card-face').evaluate(el => getComputedStyle(el).filter), /brightness\(0\.39/);
    await page.locator('[data-own]').tap();
    await page.locator('[data-own][aria-pressed=true]').waitFor();
    assert.equal(await page.locator('.viewer-art').getAttribute('data-collected'), 'false');
    await page.locator('[data-close]').tap();
    await page.locator('[data-options]').tap();
    await page.locator('[data-filter=owned]').tap();
    assert.equal(await page.locator('[data-entry]').count(), 5);
    await tap('home');
    await packsTab();
    await page.evaluate(async () => {
      // A single local test image makes the photos-only pack deterministic.
      const { uploadPhoto } = await import('./print-binder.mjs');
      const canvas = document.createElement('canvas');
      canvas.getContext('2d').fillRect(0, 0, 20, 30);
      const blob = await new Promise(resolve => canvas.toBlob(resolve));
      await uploadPhoto('base1-43', new File([blob], '43.png', { type: 'image/png' }));
    });
    await tap('open-earned/base1');
    await tap('confirm');
    await tap('all');
    assert.equal(await page.locator('.results small').filter({ hasText: 'Sold +1' }).count(), 5);
    await page.reload();
    await page.locator('.results').waitFor();
    const saved = await progress();
    assert.equal(saved.journey.points, 808);
    assert.equal(saved.owned['base1-43'].count, 1);
    await tap('results-home');
    await tap('jobs');
    await page.locator('.job-offer').first().waitFor();
    assert.equal(await page.locator('.campus, .gym').count(), 0);
    const resumed = await progress();
    assert.equal(resumed.reveal, null);
    assert.deepEqual(resumed.owned, saved.owned);
    assert.deepEqual(resumed.summons, saved.summons);
    assert.deepEqual(resumed.packs, saved.packs);
    assert.equal(resumed.journey.points, saved.journey.points);
    await tap('home');
    await packsTab();
    assert.equal((await progress()).opened, 3);
    assert.equal(await sel('open-earned/base1').locator('.pack-quantity').count(), 0);
    await closeRewards();

    // An older save has past openings, one earned pack and one summoned pack.
    await page.evaluate(async () => {
      await (await import('./store.mjs')).transaction(s => {
        s.opened += 10;
        s.packs = [{ id: 'base1', xp: 0 }];
        s.summons = [{ pack: 'base1', product: 'booster', left: 1 }];
      });
    });
    await page.reload();
    await packsTab();
    await tap('open-summon/0');
    await tap('confirm');
    await tap('home');
    await tap('jobs');
    assert.equal(await rewards.count(), 0, 'resume the current reveal before opening a second reward');
    await tap('resume');
    assert.equal((await progress()).packs.length, 1, 'finish the first reveal before spending another pack');
    await tap('all');
    await tap('results-home');
    await packsTab();
    await check('reward-one');
    await tap('open-earned/base1');
    await tap('confirm');
    await tap('all');
    await tap('results-home');
    await packsTab();
    await emptyRewards();
    await check('reward-empty');
    await page.reload();
    await packsTab();
    await emptyRewards();
    assert.equal((await progress()).opened, 15, 'past draws are saved but stay out of the bag');
    // A partially claimed shelf from an old save must never become inventory.
    await page.evaluate(async () => {
      await (await import('./store.mjs')).transaction(s => {
        s.solved = 500;
        s.productOpens.blister = 2;
      });
    });
    await page.reload();
    await packsTab();
    await emptyRewards();
    await closeRewards();
    await tap('shop');
    await tap('products');
    assert.equal(await page.locator('.pack-option').count(), boosterSets.length);
    assert.doesNotMatch(await page.locator('main').innerText(), /Collector Shelf|rewards unlocked/i);
    const before = await progress();
    // Even stale controls from the previous build must not grant anything.
    for (const action of ['show-shelf','product/blister','open-product/blister','open-product/case']) {
      await page.evaluate(action => {
        const b = document.createElement('button');
        b.dataset.act = action;
        document.body.append(b);
        b.click();
        b.remove();
      }, action);
      await page.locator('#shell[data-page=products]:not([aria-busy=true])').waitFor();
    }
    assert.deepEqual(await progress(), before);
    await page.reload();
    await packsTab();
    await emptyRewards();
    assert.equal((await progress()).productOpens.blister, 2);
    // First-copy sales have no ownership entry. Restore the reveal without paying twice.
    await page.evaluate(async () => {
      const { transaction } = await import('./store.mjs');
      const { openPack } = await import('./progress.mjs');
      await transaction(s => {
        s.packs.push({ id: 'base1', xp: 0 });
        s.settings.autoSellTiers = ['common'];
        s.settings.photosOnly = true;
        openPack(s, 'base1', () => 0, new Set(['base1-45', 'base1-4']));
        s.reveal.phase = 'results';
      });
    });
    const first = await progress();
    assert.equal(first.owned['base1-45'], undefined);
    assert.ok(first.reveal.items.some(i => i.id === 'base1-45' && i.tossed));
    await page.reload();
    await page.locator('.results').waitFor();
    assert.deepEqual((await progress()).reveal, first.reveal);
    assert.equal((await progress()).journey.points, first.journey.points);
    await tap('results-album');
    assert.equal(await sel('move-card/base1-45').count(), 0);
    assert.equal(await page.locator('.album-card').first().getAttribute('data-act'), 'card/base1-4');
    await tap('move-card/base1-4');
    await page.locator('.add-slot').first().tap();
    await page.locator('#shell[aria-busy=false]').waitFor();
    await tap('card/base1-4');
    await tap('keep/base1-4');
    assert.deepEqual((await progress()).owned, first.owned);
    await page.reload();
    await tap('prints');
    await tap('browse-pack/all');
    await page.locator('[data-entry]').first().waitFor();
    await page.locator('[data-options]').tap();
    await page.locator('print-binder select').selectOption('base1');
    await page.locator('[data-filter=owned]').tap();
    const sold = page.locator('[data-entry="base1-45"]');
    assert.equal(await sold.getAttribute('data-collected'),'true');
    assert.equal(await brightness('base1-45'),'none');
    await sold.tap();
    assert.match(await page.locator('.viewer-stats').innerText(),/Unlocked · Not owned/);
    assert.equal((await progress()).owned['base1-45'],undefined);
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'earned rewards, card backs, binder, first-copy sales, reload and Pokédex passed');
  } finally {
    await browser.close();
  }
}
