import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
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
  name: 'test.webp',
  mimeType: 'image/webp',
  buffer: await readFile(
    new URL('../public/Games/BoosterMath/art/ember-0.webp', import.meta.url),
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
    s.packs.push({ id: 'ember', xp: 50 });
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
        { ...sample, name: 'base1-4.webp' },
        { ...sample, name: 'me06-001.webp' },
      ]);
    await p.getByText(/1 added · 2 skipped/).waitFor();
    await click('[data-filter="photos"]');
    assert.equal(await p.locator('[data-entry]').count(), 2);
    await p.locator('.photo-grid img').first().waitFor();
    await check('photos');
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
    await act('bank-open');
    await act('all');
    await click('photo-bonus button');
    await p.locator('photo-bonus img').first().waitFor();
    assert.equal(await p.locator('photo-bonus img').count(), 2);
    assert.equal(await p.locator('.results .card-face').count(), 5);
    await check('bonus');
    await act('results-album');
    await act('prints');
    await click('[data-entry="base1-4"]');
    await click('[data-remove]');
    await click('[data-remove]');
    await p.locator('[data-photo]').waitFor();
    await click('[data-close]');
    await click('[data-filter="photos"]');
    assert.equal(await p.locator('[data-entry]').count(), 1);
    assert.deepEqual(errors, []);
    console.log(
      engine.name(),
      'search, filter, local photos, failed import, reload, bonus and removal passed.',
    );
  } finally {
    await browser.close();
  }
}
