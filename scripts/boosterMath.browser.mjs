import { usePlayer } from './boosterMath.testProfile.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { enableTestGyms } from './boosterMath.fixtures.mjs';
const { chromium, webkit } = await import(
  process.env.PLAYWRIGHT_MODULE || 'playwright'
);
const root = new URL(
  process.env.BOOSTER_ROOT || 'http://127.0.0.1:43179/homeschool-app/',
);
const url = new URL('Games/BoosterMath/index.html', root).href;
const output = process.env.BOOSTER_QA;
const sizes = [
  [360, 800],
  [390, 844],
  [412, 915],
  [768, 1024],
  [1440, 900],
];
const metrics = [];
async function click(p, id) {
  if (id === 'collection' && !await p.locator('[data-act="collection"]:visible').count()) await click(p, 'my-binder');
  await p
    .locator('[data-act="' + id + '"]')
    .first()
    .click();
  await p.waitForFunction(
    () => document.getElementById('shell').getAttribute('aria-busy') !== 'true',
  );
}
const pageIs = (p, name) =>
  p.locator('#shell[data-page="' + name + '"]').waitFor();
const text = (p, sel) => p.locator(sel).innerText();
async function capture(p, name) {
  assert.equal(await p.locator('#hud, .player, .currency, .gear').count(), 0, name + ' should have no player bar');
  const current = p.viewportSize();
  if (output)
    await p.locator('#notice:not(:empty)').waitFor({ state: 'hidden' });
  for (const [width, height] of sizes) {
    await p.setViewportSize({ width, height });
    const m = await p.evaluate(() => {
      const main = document.querySelector('main');
      return {
        top: main.getBoundingClientRect().top,
        documentWidth: document.documentElement.scrollWidth,
        documentHeight: document.documentElement.scrollHeight,
        mainOverflow: main.scrollHeight - main.clientHeight,
        wide: main.scrollWidth - main.clientWidth,
      };
    });
    assert.ok(
      m.top <= 1 && m.documentWidth <= width + 1 &&
        m.documentHeight <= height + 1 &&
        m.wide <= 1,
      name + JSON.stringify(m),
    );
    metrics.push({ screen: name, width, height, ...m });
    if (output) {
      const dir = path.join(output, width + 'x' + height);
      await mkdir(dir, { recursive: true });
      await p.screenshot({
        path: path.join(dir, name + '.jpg'),
        type: 'jpeg',
        quality: 84,
        animations: 'disabled',
      });
    }
  }
  await p.setViewportSize(current);
}
async function correct(p) {
  await p.locator('.answers .answer').first().waitFor();
  const eq = await text(p, '.equation h1');
  const n = eq.match(/\d+/g).map(Number);
  const result = eq.includes('×')
    ? n[0] * n[1]
    : eq.includes('−')
      ? n[0] - n[1]
      : eq.includes('÷')
        ? n[0] / n[1]
        : n[0] + n[1];
  return p
    .locator('.answers')
    .getByRole('button', { name: String(result), exact: true });
}
async function solveRound(p, count) {
  for (let i = 0; i < count; i++) {
    await (await correct(p)).click();
    await p.locator('.success').waitFor();
    await p.locator('.success').waitFor({ state: 'hidden' });
  }
}
async function mainJourney() {
  const browser = await chromium.launch({ chromiumSandbox: true });
  try {
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    const p = await ctx.newPage();
    await usePlayer(p);
    await enableTestGyms(p);
    p.setDefaultTimeout(12000);
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('response', (r) => {
      if (r.url().startsWith(url.split('index.html')[0]) && r.status() >= 400)
        errors.push(r.status() + ' ' + r.url());
    });
    await p.goto(url);
    await pageIs(p, 'home');
    assert.equal(await text(p, '.desk-points b'), '0');
    await capture(p, '01-home');
    assert.equal(await p.locator('[data-act=profile], #nickname').count(), 0);
    await p.locator('[data-act="play"]').focus();
    await p.keyboard.press('Enter');
    await pageIs(p, 'campus');
    await p.keyboard.press('Tab');
    assert.equal(await p.locator(':focus').getAttribute('data-act'), 'subject/math');
    await p.keyboard.press('Enter');
    await pageIs(p, 'leaders');
    await click(p, 'choose');
    await pageIs(p, 'choose');
    await click(p, 'lessons');
    await capture(p, '03-modes');
    await click(p, 'mode/add');
    await capture(p, '04-difficulty');
    await click(p, 'depth/0');
    await capture(p, '05-boosters');
    await click(p, 'next-pack');
    assert.notEqual(
      await p.locator('[data-field=selected]').inputValue(),
      'base1',
    );
    await click(p, 'prev-pack');
    await click(p, 'start');
    await pageIs(p, 'round');
    await capture(p, '06-round');
    await click(p, 'model');
    await capture(p, '07-visual-model');
    assert.equal(await p.locator('.visual-guide .digit').count(), 10);
    const raised = p.locator('.digit[aria-pressed=true]');
    const initial = await raised.count();
    await p.locator('.digit:enabled').first().click();
    assert.equal(await raised.count(), initial + 1);
    await p.locator('.guide-reset').click();
    assert.equal(await raised.count(), initial);
    await click(p, 'model');
    const right = await correct(p),
      rightText = await right.innerText();
    const wrong = p
      .locator('.answer')
      .filter({ hasNotText: new RegExp('^' + rightText + '$') })
      .first();
    await click(p, await wrong.getAttribute('data-act'));
    assert.equal(await wrong.isDisabled(), true);
    await capture(p, '08-retry');
    await click(p, 'hint');
    await p.locator('#dialog h2').filter({hasText:'Hint'}).waitFor();
    assert.equal(await p.locator('#dialog summary').count(), 0);
    await p.locator('#dialog [value=close]').click();
    await click(p, 'home');
    await click(p, 'settings');
    assert.equal(await p.locator('[data-field=autoAdvance]').count(), 0);
    await click(p, 'home');
    await click(p, 'play');
    await click(p, 'subject/math');
    await click(p, 'gym-map/0');
    await click(p, 'gym-level/1');
    assert.match(await p.locator('.gym-invite').innerText(), /ends your saved round/);
    await p.getByRole('button', { name: 'Close' }).click();
    await click(p, 'resume');
    await right.click();
    await capture(p, '09-success');
    await p.reload();
    await pageIs(p, 'round');
    await p.locator('.answers').waitFor();
    assert.equal(await p.locator('[data-act^="advance/"]').count(), 0);
    await click(p, 'home');
    assert.ok(Number(await text(p, '.desk-points b')) > 0, 'correct answer adds points');
    await click(p, 'play');
    await click(p, 'subject/math');
    await click(p, 'resume');
    await solveRound(p, 4);
    await capture(p, '10-unlocked');
    assert.equal(await p.locator('.loot,[data-act=discover]').count(), 0);
    assert.doesNotMatch(await p.locator('main').innerText(), /mystery ball/i);
    await click(p, 'home');
    await p.reload();
    await click(p, 'my-binder');
    await click(p, 'binder-tab/packs');
    await p.locator('[data-act^="open-earned/"]').first().click();
    await click(p, 'confirm');
    await capture(p, '11-opening');
    await p.reload();
    await pageIs(p, 'reveal');
    await click(p, 'tear');
    await p.locator('[data-act="flip"]').first().waitFor();
    await capture(p, '12-card-back');
    await click(p, 'flip');
    await capture(p, '13-reveal');
    await click(p, 'next-card');
    await click(p, 'all');
    await capture(p, '14-results');
    assert.equal(await p.locator('.results .card-face').count(), 5);
    await click(p, 'results-album');
    await click(p, 'collection');
    await capture(p, '15-album');
    assert.equal(
      await p.locator('[data-field=selected]').inputValue(),
      'base1',
    );
    assert.equal(await p.locator('.album-card').count(), 9);
    await click(p, 'album-page/1');
    await click(p, 'album-page/0');
    await p.locator('summary').click();
    await p.locator('[data-field=ownedOnly]').check();
    assert.equal(await p.locator('.album-card:not(.unowned)').count(), 5);
    await p.locator('[data-field=ownedOnly]').uncheck();
    await p.locator('summary').click();
    await p.locator('.album-card:not(.unowned)').first().click();
    await click(p, 'favorite');
    await click(p, 'zoom');
    await click(p, 'zoom');
    await capture(p, '16-detail');
    const favorite = await text(p, '.detail-art .sleeve strong');
    await click(p, 'home');
    assert.equal(
      await text(p, '.showcase .card-face:nth-child(4) strong'),
      favorite,
    );
    await click(p, 'collection');
    if (!(await p.locator('[data-field=favs]').isVisible()))
      await p.locator('summary').click();
    await p.locator('[data-field=favs]').check();
    assert.equal(await p.locator('.album-card').count(), 1);
    await p.locator('[data-field=search]').fill('unmatchable');
    assert.match(await text(p, '#grid'), /No matching/);
    await click(p, 'my-binder/packs');
    await p.locator('.pack-stream').waitFor();
    await capture(p, '17-packs');
    await click(p, 'jobs');
    assert.ok(await p.locator('.job-offer').count() >= 2);
    await capture(p, '18-jobs');
    assert.equal(await p.locator('[data-act=achievements], [data-act=challenges]').count(), 0);
    await click(p, 'home');
    await click(p, 'settings');
    await click(p, 'dashboard');
    await capture(p, '20-dashboard');
    await click(p, 'home');
    await click(p, 'jobs');
    await click(p, 'lessons');
    await capture(p, '21-lessons');
    await click(p, 'home');
    await click(p, 'play');
    await click(p, 'subject/math');
    await click(p, 'choose');
    await click(p, 'lessons');
    await click(p, 'practice');
    await capture(p, '22-practice');
    await click(p, 'mode/sub');
    await click(p, 'depth/1');
    await solveRound(p, 5);
    assert.match(await text(p, 'h1'), /Practice complete/);
    await click(p, 'home');
    await click(p, 'settings');
    await p.locator('[data-field=motion]').selectOption('reduced');
    await p.locator('[data-field=difficulty]').selectOption('2');
    await capture(p, '23-settings');
    const download = p.waitForEvent('download');
    await click(p, 'export');
    const exported = JSON.parse(
      await readFile(await (await download).path(), 'utf8'),
    );
    assert.equal(exported.name, 'Player');
    assert.equal(exported.opened, 1);
    assert.equal(exported.solved, 10);
    assert.equal(exported.favorites.length, 1);
    exported.name = 'River'; // A save from before the profile screen was retired.
    exported.summons = [{pack:'sv03', product:'sleeved', left:1}];
    await click(p, 'reset');
    await click(p, 'confirm');
    await pageIs(p, 'home');
    assert.doesNotMatch(await text(p, '.desk-dock'), /Explorer|River/);
    assert.equal(await text(p, '.desk-points b'), '0');
    await click(p, 'settings');
    await p.locator('#import').setInputFiles({
      name: 'save.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(exported)),
    });
    await click(p, 'confirm');
    await p.reload();
    await pageIs(p, 'home');
    assert.doesNotMatch(await text(p, '.desk-dock'), /Explorer|River/);
    assert.equal(await text(p, '.desk-points b'), exported.journey.points.toLocaleString('en-US'));
    await click(p, 'settings');
    assert.equal(await p.locator('[data-field=difficulty]').inputValue(), '2');
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.waitForFunction(() => !!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    // Exercise the original route even if Pages redirected the first visit.
    await p.goto(url);
    await pageIs(p, 'home');
    await p.reload();
    await pageIs(p, 'home');
    await click(p, 'collection');
    assert.equal(await p.locator('.album-card').count(), 9);
    await p.locator('[data-field=language]').selectOption('ja');
    await p.waitForFunction(
      () => document.querySelector('[data-field=selected]').value === 'ja_S12a',
    );
    await click(p, 'home');
    await click(p, 'shop');
    await click(p, 'products');
    assert.equal(await p.locator('[data-act="show-shelf"], [data-act^="product/"]').count(), 0);
    await capture(p, '24-shop-packs');
    await click(p, 'home');
    await click(p, 'my-binder');
    await click(p, 'binder-tab/packs');
    await capture(p, '25-saved-pack');
    await click(p, 'open-summon/0');
    await click(p, 'confirm');
    await p.reload();
    await click(p, 'tear');
    for (let i = 0; i < 10; i++) {
      await click(p, 'flip');
      await click(p, 'next-card');
    }
    assert.equal(await p.locator('.results .card-face').count(), 10);
    await click(p, 'results-home');
    await pageIs(p, 'home');
    await click(p, 'play');
    await pageIs(p, 'campus');
    for (const asset of ['campus-portrait', 'campus-wide', 'campus-masters', 'math-gym', 'math-gym-wide',
      'frost-peak', 'frost-peak-wide', 'master-skye', 'ember-isle', 'ember-isle-wide', 'master-kai',
      'starfall', 'starfall-wide', 'master-nova'])
      assert.ok(await p.evaluate(async name => {
        const image = new Image();
        image.src = 'art/' + name + '.webp';
        await image.decode();
        return image.naturalWidth > 0;
      }, asset));
    await click(p, 'subject/math');
    await pageIs(p, 'leaders');
    await click(p, 'choose');
    await click(p, 'lessons');
    await click(p, 'mode/add');
    await click(p, 'depth/0');
    await click(p, 'start');
    await (await correct(p)).click();
    await ctx.setOffline(false);
    assert.deepEqual(errors, []);
    console.log(
      'Chromium full game, 25 screens × five sizes, export/import and offline round passed.',
    );
    if (output)
      await writeFile(
        path.join(output, 'layout.json'),
        JSON.stringify(metrics, null, 2),
      );
  } finally {
    await browser.close();
  }
}
async function mobileAndHost() {
  for (const engine of [webkit, chromium]) {
    const browser = await engine.launch(
      engine === chromium ? { chromiumSandbox: true } : {},
    );
    try {
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      });
      const p = await ctx.newPage();
      await usePlayer(p);
      await enableTestGyms(p);
      p.setDefaultTimeout(20000);
      await p.goto(url);
      await pageIs(p, 'home');
      await p.locator('[data-act=play]').tap();
      await p.locator('[data-act="subject/math"]').tap();
      await click(p, 'choose');
      await click(p, 'lessons');
      await click(p, 'mode/add');
      await click(p, 'depth/0');
      await click(p, 'start');
      await (await correct(p)).tap();
      await p.locator('.success').waitFor();
      await p.locator('.answers').waitFor();
      await p.setViewportSize({ width: 844, height: 390 });
      assert.equal(
        await p
          .locator('html')
          .evaluate((el) => el.scrollWidth <= innerWidth + 1),
        true,
      );
      await p.reload();
      await pageIs(p, 'round');
      await p.locator('.answer').first().waitFor();
      console.log(engine.name() + ' touch, rotation and resume passed.');
      if (engine === chromium) {
        const native = await browser.newPage();
        await usePlayer(native);
        try {
          await native.addInitScript(() => {
            window.Capacitor = { isNativePlatform: () => true };
            navigator.serviceWorker.register = () => {
              window.attemptedWebCache = true;
              return Promise.resolve();
            };
          });
          await native.goto(url);
          await pageIs(native, 'home');
          assert.equal(await native.evaluate(() => window.attemptedWebCache), undefined);
        } finally {
          await native.close();
        }
        await p.goto(new URL('auth', root).href);
        await p.getByRole('button', { name: 'Play as Guest' }).click();
        await p.waitForURL((u) => !u.pathname.endsWith('/auth'));
        await p.getByRole('button', { name: 'Games', exact: true }).click();
        const launch = p
          .getByRole('button', { name: 'Booster Math', exact: true })
          .first();
        await launch.click();
        if (
          !p.url().includes('/play/booster-math') &&
          (await launch.isVisible())
        )
          await launch.click();
        const frame = p.frameLocator('iframe[src*="BoosterMath"]');
        await frame.locator('.answer').first().waitFor({ timeout: 60000 });
        await frame.locator('#nav [data-act=home]').click();
        await frame.locator('.desk-dock [data-act=settings]').click();
        await frame.locator('[data-act=exit]').click();
        await p.waitForURL((u) => !u.pathname.includes('play/booster-math'));
        console.log('Guest host /play/booster-math iframe and exit passed.');
      }
    } finally {
      await browser.close();
    }
  }
}
await mainJourney();
await mobileAndHost();
