import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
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
      hasTouch: true,
      isMobile: true,
      reducedMotion: 'reduce',
      viewport: { width: 390, height: 844 },
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(8500);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('request', (r) => {
      if (!r.url().startsWith(base) && !r.url().startsWith('blob:'))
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
    const act = (id) => click('[data-act="' + id + '"]');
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
    await act('prints');
    await p.locator('[data-entry]').first().waitFor();
    for (const [width, height] of [
      [1440, 900],
      [393, 852],
      [320, 568],
      [568, 320],
      [1024, 1366],
      [1366, 1024],
      [390, 844],
    ]) {
      await p.setViewportSize({ width, height });
      await check('list' + width);
    }
    assert.equal(await p.locator('[data-entry]').count(), 24);
    await click('[data-step="1"]');
    await click('[data-step="-1"]');
    const search = p.locator('print-binder input[type=search]');
    await search.fill('not a valid listing');
    assert.equal(await p.locator('[data-entry]').count(), 0);
    await search.fill('charizard #4');
    await p.locator('print-binder select').selectOption('base1');
    assert.equal(await p.locator('[data-entry]').count(), 1);
    await click('[data-entry="base1-4"]');
    await click('[data-own]');
    await p.locator('[data-own][aria-pressed=true]').waitFor();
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
    await click('.print-help summary');
    await p
      .locator('.print-help input')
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
    await click('[data-filter="owned"]');
    assert.equal(await p.locator('[data-entry]').count(), 1);
    await act('packs');
    await act('cover/pack:base1');
    await p.locator('#cover-file').setInputFiles(sample);
    await p.locator('.carousel > .pack local-photo img').waitFor();
    await act('products');
    await act('product/booster');
    await act('cover/product:booster');
    await p.locator('#cover-file').setInputFiles(sample);
    await p.locator('.product-stage local-photo img').waitFor();
    await act('cover/product:booster');
    await act('remove-cover/product:booster');
    await act('confirm');
    await p.locator('.product-stage svg.product-art').waitFor();
    await act('packs');
    await p.locator('[data-field=photosOnly]').check();
    await p.locator('[data-field=photosOnly][checked]').waitFor();
    await act('bank-open');
    await p.locator('.opening local-photo img').waitFor();
    await act('tear');
    await act('flip');
    await p.locator('.display-card [data-id="base1-4"] img').waitFor();
    await act('all');
    await p.locator('.results local-photo img').first().waitFor();
    await p.locator('.results local-photo img').nth(4).waitFor();
    assert.equal(await p.locator('.results local-photo img').count(), 5);
    assert.equal(await p.locator('.results .card-face').count(), 5);
    await check('photo-reward');
    await act('results-album');
    await p.locator('.album-card [data-id="base1-4"] img').waitFor();
    await act('prints');
    await click('[data-entry="base1-4"]');
    await click('[data-remove]');
    await click('[data-remove]');
    await p.locator('[data-photo]').waitFor();
    await click('[data-close]');
    await click('[data-filter="photos"]');
    assert.equal(await p.locator('[data-entry]').count(), 1);
    await act('collection');
    await click('[data-act="card/base1-4"]');
    await p.getByText('5', { exact: true }).waitFor();
    assert.equal(await p.locator('.detail-art img').count(), 0);
    await act('photo');
    await p.locator('.print-detail [data-photo]').waitFor();
    await click('[data-close]');
    await act('packs');
    await act('cover/pack:base1');
    await act('remove-cover/pack:base1');
    await act('confirm');
    assert.equal(await p.locator('.carousel .wrapper img').count(), 0);
    assert.deepEqual(errors, []);
    console.log(
      engine.name(),
      'search, filter, local photos, failed import, reload, scanned rewards and removal passed.',
    );
  } finally {
    await browser.close();
  }
}
