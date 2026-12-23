import { usePlayer } from './boosterMath.testProfile.mjs';
import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rmdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fresh } from '../public/Games/BoosterMath/progress.mjs';
const { chromium, webkit } = await import(
  process.env.PLAYWRIGHT_MODULE || 'playwright'
);
const base =
  process.env.BOOSTER_ROOT || 'http://127.0.0.1:43179/homeschool-app/';
const url = new URL('Games/BoosterMath/index.html', base).href;
const folder = process.env.BOOSTER_QA;
if (folder) await mkdir(folder, { recursive: true });
const sample = {
  name: 'test.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=',
    'base64',
  ),
};
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(
    engine === chromium ? { chromiumSandbox: true } : {},
  );
  try {
    const ctx = await browser.newContext({
      // Exercise real offline caching in Chromium. WebKit routes the image fixture directly.
      serviceWorkers: engine === chromium ? 'allow' : 'block',
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
      viewport: { width: 390, height: 844 },
    });
    const p = await ctx.newPage();
    await usePlayer(p);
    if (engine === webkit) await p.route('https://assets.tcgdex.net/**', route =>
      route.fulfill({ contentType: sample.mimeType, body: sample.buffer, headers: { 'Access-Control-Allow-Origin': '*' } }));
    p.setDefaultTimeout(8500);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    // WebKit's service worker can handle requests before Playwright routes.
    await p.addInitScript(() => {
      const original = window.fetch.bind(window);
      window.fetch = async (url, options) => {
        if (!/^https:\/\/api\.tcgdex\.net\/v2\/(en|ja)\/cards\/[^/?#]+$/.test(url))
          return original(url, options);
        if (options.credentials !== 'omit' || options.referrerPolicy !== 'no-referrer')
          throw Error('Price lookup must omit credentials and referrer');
        const id = decodeURIComponent(new URL(url).pathname.split('/').pop());
        const pricing = id === 'base1-2' ? null : {
          tcgplayer: {
            unit: 'USD', updated: '2026-12-15T11:00:00Z',
            normal: { marketPrice: 1.25 }, 'reverse-holofoil': { marketPrice: 2.5 },
          },
        };
        return new Response(JSON.stringify({ id, pricing }));
      };
    });
    p.on('request', (r) => {
      if (
        !r.url().startsWith(base) &&
        !r.url().startsWith('blob:') &&
        !r.url().startsWith('https://assets.tcgdex.net/')
      )
        errors.push(r.url());
    });
    const click = async (sel) => {
      await p.locator(sel).first().tap();
      await p.waitForFunction(
        () =>
          document.querySelector('#shell')?.getAttribute('aria-busy') !==
          'true',
      );
    };
    async function roundSetup() {
      for (const id of ['jobs', 'challenges', 'challenge/ten', 'mode/add', 'depth/0'])
        await act(id);
    }
    const act = async (id) => {
      if (id === 'collection' && !await p.locator('[data-act="collection"]:visible').count())
        await click('[data-act="my-binder"]');
      await click('[data-act="' + id + '"]');
      if (id === 'prints' && await p.locator('[data-act="browse-pack/all"]:visible').count())
        await click('[data-act="browse-pack/all"]');
    };
    const showFilters = async () => {
      if (!(await p.locator('[data-options][aria-expanded=true]').count()))
        await click('[data-options]');
    };
    const check = async (name) => {
      const dims = await p.evaluate(() => {
        const el = document.querySelector('main');
        return [
          el.scrollWidth - el.clientWidth,
          document.documentElement.scrollWidth - innerWidth,
        ];
      });
      assert.ok(
        dims.every((n) => n <= 1),
        name + JSON.stringify(dims),
      );
      if (folder)
        await p.screenshot({
          path: `${folder}/${engine.name()}-${name}.jpg`,
          quality: 90,
          animations: 'disabled',
        });
    };
    await p.goto(url);
    await act('settings');
    const s = fresh();
    s.packs.push({ id: 'base1', xp: 50 });
    await p.locator('#import').setInputFiles({
      name: 'player.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(s)),
    });
    await act('confirm');
    await act('collection');
    const albumIds = () => p.locator('.album-card').evaluateAll(
      cards => cards.map(card => card.dataset.act),
    );
    const originalAlbum = await albumIds();
    await p.locator('.album card-market[data-card="base1-1"][data-priced]').waitFor();
    assert.equal(await p.locator('[data-card="base1-1"] .card-rank').innerText(), 'Rare');
    assert.equal(await p.locator('[data-card="base1-1"] .quote').innerText(), '$1.25–$2.50');
    await p.locator('[data-card="base1-2"] .quote').filter({ hasText: 'No price' }).waitFor();
    await p.setViewportSize({width:344, height:805});
    assert.ok(await p.locator('#grid').evaluate(grid =>
      grid.getBoundingClientRect().top - document.querySelector('main').getBoundingClientRect().top <= 120));
    let previousWidth = Infinity;
    for (const size of ['large', 'medium', 'small']) {
      await click('[data-size-choice="' + size + '"]');
      assert.equal(await p.locator('.album').evaluate(grid =>
        getComputedStyle(grid).gridTemplateColumns.split(' ').length), 3);
      const width = (await p.locator('.album .card-face').first().boundingBox()).width;
      assert.ok(width > 0 && width < previousWidth);
      previousWidth = width;
      assert.deepEqual(await albumIds(), originalAlbum);
      await check('album-' + size);
    }
    await p.reload();
    await act('collection');
    await p.locator('.album-tools [data-size-choice="small"][aria-pressed=true]').waitFor();
    await act('prints');
    await p.locator('[data-size-choice="medium"][aria-pressed=true]').waitFor();
    await p.locator('[data-entry]').first().waitFor();
    assert.equal(await p.locator('[data-entry] .card-face').count(), 24);
    assert.equal(await p.locator('[data-entry] card-market').count(), 24);
    assert.equal(await p.locator('[data-options]').getAttribute('aria-expanded'), 'false');
    const viewports = [
      [1440, 900],
      [393, 852],
      [320, 568],
      [356, 775],
      [568, 320],
      [1024, 1366],
      [1366, 1024],
      [390, 844],
    ];
    for (const [width, height] of viewports) {
      await p.setViewportSize({ width, height });
      await check('list' + width);
      const row = await p.locator('.print-tools').evaluate((el) => ({
        height: el.offsetHeight,
        overflow: el.scrollWidth - el.clientWidth,
      }));
      assert.ok(row.height <= 48 && row.overflow <= 1, 'One row at ' + width);
      if (width === 356) {
        const ids = () => p.locator('[data-entry]').evaluateAll(
          (tiles) => tiles.map((tile) => tile.dataset.entry),
        );
        const original = await ids();
        for (const [size, columns] of [['large', 2], ['small', 4], ['medium', 3]]) {
          await click('[data-size-choice="' + size + '"]');
          const active = p.locator('[data-size-choice][aria-pressed=true]');
          assert.equal(await active.getAttribute('data-size-choice'), size);
          assert.equal(await p.locator('.print-list').evaluate(
            (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length,
          ), columns);
          assert.deepEqual(await ids(), original);
          await check(size + width);
        }
      }
    }
    await click('[data-entry]');
    await p.locator('.gallery-dialog[open]').waitFor();
    await p.locator('.gallery-dialog card-market[data-priced]').waitFor();
    assert.equal(await p.locator('.gallery-dialog .quote-row').count(), 2);
    for (const [width, height] of viewports) {
      await p.setViewportSize({ width, height });
      await check('modal' + width);
      const fits = await p.locator('.gallery-dialog').evaluate((dialog) => {
        const body = dialog.querySelector('.viewer-body');
        const art = body.querySelector('.card-face').getBoundingClientRect();
        const info = body.querySelector('.viewer-info').getBoundingClientRect();
        return body.scrollWidth <= body.clientWidth + 1 &&
          dialog.scrollWidth <= dialog.clientWidth + 1 &&
          (art.right <= info.left + 1 || art.bottom <= info.top + 1) &&
          dialog.querySelector('[data-close]').getBoundingClientRect().top >= 0 &&
          dialog.querySelector('[data-move="1"]').getBoundingClientRect().bottom <= innerHeight;
      });
      assert.ok(fits, 'Viewer layout at ' + width + '×' + height);
    }
    const name = p.locator('#gallery-name');
    const first = await name.innerText();
    await click('.viewer-art');
    assert.ok(await p.locator('.viewer-info').isHidden());
    await click('[data-move="1"]');
    assert.notEqual(await name.innerText(), first);
    assert.ok(await p.locator('.viewer-info').isVisible());
    await p.keyboard.press('ArrowLeft');
    assert.equal(await name.innerText(), first);
    await p.keyboard.press('Escape');
    await p.locator('.gallery-dialog').waitFor({ state: 'detached' });
    assert.equal(await p.locator('[data-entry]').count(), 24);
    await showFilters();
    const firstId = () => p.locator('[data-entry]').first().getAttribute('data-entry');
    const original = await firstId();
    await click('[data-step="1"]');
    await click('[data-order=high]');
    await p.locator('[data-order=high][aria-pressed=true]').waitFor();
    assert.equal(await p.locator('.print-tools [data-step="-1"]').isDisabled(), true);
    const highest = await firstId();
    const highPrice = await p.locator('[data-entry] .quote').first().textContent();
    assert.match(highPrice, /[$€]/);
    await check('price-high');
    await click('[data-step="1"]');
    await click('[data-step="-1"]');
    assert.equal(await firstId(), highest);
    await click('[data-entry]');
    assert.ok(await p.locator('.gallery-dialog .quote-row').count() > 0);
    await click('[data-close]');
    await p.locator('.gallery-dialog').waitFor({ state: 'detached' });
    await click('[data-order=low]');
    assert.notEqual(await firstId(), highest);
    await p.locator('print-binder select').selectOption('base1');
    assert.match(await firstId(), /^base1-/);
    const lowId = await firstId();
    await click('[data-order=high]');
    assert.notEqual(await firstId(), lowId);
    await click('button[data-lang=ja]');
    assert.match(await firstId(), /^ja_/);
    assert.equal(await p.locator('[data-order=high]').getAttribute('aria-pressed'), 'true');
    await click('button[data-lang=en]');
    await click('[data-order=default]');
    assert.equal(await firstId(), original);
    await click('[data-options]');
    await click('[data-step="1"]');
    await click('[data-step="-1"]');
    const search = p.locator('print-binder input[type=search]');
    await click('.search-toggle');
    await search.fill('not a valid listing');
    assert.equal(await p.locator('[data-entry]').count(), 0);
    await search.fill('charizard #4');
    await showFilters();
    await p.locator('print-binder select').selectOption('base1');
    assert.equal(await p.locator('[data-entry]').count(), 1);
    await click('[data-entry="base1-4"]');
    await click('[data-own]');
    await p.locator('[data-own][aria-pressed=true]').waitFor();
    await click('.viewer-extra summary');
    const file = p.locator('.print-detail input');
    await file.setInputFiles({ ...sample, buffer: Buffer.from('invalid') });
    await p.locator('.print-detail [role=status]').waitFor();
    await file.setInputFiles(sample);
    await p.locator('.print-detail img').waitFor();
    await check('detail');
    await click('[data-close]');
    await p.locator('.print-detail').waitFor({ state: 'detached' });
    await search.fill('');
    await p.locator('print-binder select').selectOption('');
    await showFilters();
    await click('.print-help summary');
    await p
      .locator('.print-help [data-file-input]')
      .setInputFiles([
        sample,
        { ...sample, name: 'base1-4.png' },
        { ...sample, name: 'me06-001.png' },
        { ...sample, name: 'ja_S12a-001.png' },
      ]);
    await p.getByText(/2 added · 2 skipped/).waitFor();
    await click('[data-filter="photos"]');
    assert.equal(await p.locator('[data-entry]').count(), 2);
    await p.locator('.photo-grid img').first().waitFor();
    await check('photos');
    await click('button[data-lang=ja]');
    await p.locator('[data-entry="ja_S12a-001"] img').waitFor();
    assert.equal(await p.locator('[data-entry]').count(), 1);
    await click('button[data-lang=en]');
    if (engine === chromium) {
      await p.evaluate(() => navigator.serviceWorker.ready);
      await p.waitForFunction(() => !!navigator.serviceWorker.controller);
      await ctx.setOffline(true);
    }
    await p.reload();
    await act('collection');
    await act('prints');
    await showFilters();
    await click('[data-filter="home"]');
    assert.equal(await p.locator('[data-entry]').count(), 1);
    await click('[data-order=low]');
    await p.locator('[data-order=low][aria-pressed=true]').waitFor();
    assert.equal(await firstId(), 'base1-4');
    await click('[data-order=default]');
    // Select one directory, verify in-session artwork, then persist and reopen it.
    if (engine === chromium) {
      const root = await mkdtemp(join(tmpdir(), 'booster-photos-'));
      const dir = join(root, 'base1');
      const paths = [
        'pack.png',
        'sleeve.png',
        'box.png',
        '4.png',
        '5.png',
        'readme.txt',
      ].map((name) => join(dir, name));
      await mkdir(dir);
      try {
        for (const path of paths) await writeFile(path, sample.buffer);
        const choose = async () => {
          await showFilters();
          if (!(await p.locator('.print-help[open]').count()))
            await click('.print-help summary');
          const picker = p.waitForEvent('filechooser');
          await click('[data-folder]');
          await (await picker).setFiles(root);
          // The supplied Base Set wrapper and the saved card are already present.
          await p.getByText('3 matched').waitFor();
          await p.getByText(/2 already added/).waitFor();
        };
        await choose();
        await check('folder');
        await click('[data-cancel]');
        await choose();
        await click('[data-use]');
        await roundSetup();
        await p.locator('.carousel > .pack local-photo img').waitFor();
        assert.ok(await p.evaluate(async () => (await import('./library.mjs')).photoIds.has('product:display:base1')));
        await p.reload();
        await roundSetup();
        assert.equal(await p.evaluate(async () => (await import('./library.mjs')).photoIds.has('product:display:base1')),false);
        await p.locator('.carousel > .pack local-photo img:not([src^="blob:"])').waitFor();
        await act('home');
        await act('prints');
        await choose();
        await click('[data-save]');
        await p.getByText(/3 added · 3 skipped/).waitFor();
        await click('[data-filter="photos"]');
        await click('[data-entry="base1-5"]');
        await click('.viewer-extra summary');
        await click('[data-remove]');
        await click('[data-remove]');
        await p.locator('[data-photo]').waitFor();
        await click('[data-close]');
        await p.reload();
        await roundSetup();
        await p.locator('.carousel > .pack local-photo img').waitFor();
        assert.ok(await p.evaluate(async () => (await import('./library.mjs')).photoIds.has('product:display:base1')));
      } finally {
        for (const path of paths) await unlink(path);
        await rmdir(dir);
        await rmdir(root);
      }
    }
    await roundSetup();
    await act('cover/pack:base1');
    await p.locator('#cover-file').setInputFiles(sample);
    await p.locator('.carousel > .pack local-photo img[src^="blob:"]').waitFor();
    assert.equal(await p.locator('[data-act=products]').count(), 0);
    await act('cover/pack:base1');
    await act('remove-cover/pack:base1');
    await act('confirm');
    await p.locator('.carousel > .pack local-photo img:not([src^="blob:"])').waitFor();
    await act('cover/pack:base1');
    await p.locator('#cover-file').setInputFiles(sample);
    await p.locator('.carousel > .pack local-photo img').waitFor();
    await p.locator('[data-field=photosOnly]').check();
    await p.locator('[data-field=photosOnly][checked]').waitFor();
    await act('my-binder');
    await act('binder-tab/packs');
    await act('open-earned/base1');
    await act('confirm');
    await p.locator('.opening .wrapper local-photo[data-id="pack:base1"] img').waitFor();
    await act('tear');
    if (engine === chromium)
      await p.locator('.card-back [data-id="sleeve:base1"] img').waitFor();
    await act('flip');
    await p.locator('.display-card [data-id="base1-4"] img').waitFor();
    await act('all');
    await p.locator('.results local-photo img').first().waitFor();
    await p.locator('.results local-photo img').nth(4).waitFor();
    assert.equal(await p.locator('.results local-photo img').count(), 5);
    assert.equal(await p.locator('.results .card-face').count(), 5);
    assert.equal(await p.locator('.results card-market').count(), 5);
    await check('photo-reward');
    await act('results-album');
    await act('collection');
    await p.locator('.album-card [data-id="base1-4"] img').waitFor();
    await act('prints');
    await showFilters();
    await click('[data-filter="owned"]');
    await click('[data-entry="base1-4"]');
    await click('.viewer-extra summary');
    await click('[data-remove]');
    await click('[data-remove]');
    await p.locator('[data-photo]').waitFor();
    await click('[data-close]');
    await click('[data-filter="photos"]');
    assert.equal(await p.locator('[data-entry]').count(), 1);
    if (engine === chromium) await ctx.setOffline(false);
    await act('collection');
    await click('[data-act="card/base1-4"]');
    await act('card-info');
    await p.getByText('5', { exact: true }).waitFor();
    await p.getByRole('radio', { name: 'Value' }).check();
    await p.locator('card-market[data-view="detail"][data-priced]').waitFor();
    await click('#dialog button[value=close]');
    // Removing the local scan reveals the genuine official TCGdex card image.
    assert.equal(
      await p.locator('.detail-art .card-face[data-art="tcgdex"]').count(),
      1,
    );
    assert.equal(await p.locator('.detail-art catalog-photo img').count(), 1);
    await act('photo');
    await p.locator('.print-detail [data-photo]').waitFor();
    await click('[data-close]');
    await roundSetup();
    await act('cover/pack:base1');
    await act('remove-cover/pack:base1');
    await act('confirm');
    await p.locator('.carousel > .pack local-photo img:not([src^="blob:"])').waitFor();
    assert.deepEqual(errors, []);
    await ctx.close();
    console.log(
      engine.name(),
      'search, filter, local photos, failed import, reload, scanned rewards and removal passed.',
    );
  } finally {
    await browser.close();
  }
}
