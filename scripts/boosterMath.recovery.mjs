import { usePlayer } from './boosterMath.testProfile.mjs';
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  fresh,
  start,
  answer,
  advance,
  openPack,
} from '../public/Games/BoosterMath/progress.mjs';
import { currentQuestion } from '../public/Games/BoosterMath/math.mjs';
const { chromium } = await import(
  process.env.PLAYWRIGHT_MODULE || 'playwright'
);
const browser = await chromium.launch({ chromiumSandbox: true });
const root = new URL(
  process.env.BOOSTER_ROOT || 'http://127.0.0.1:43179/homeschool-app/',
);
const url = new URL('Games/BoosterMath/index.html', root).href;
const out = process.env.BOOSTER_QA;
async function click(p, id) {
  await p
    .locator('[data-act="' + id + '"]')
    .first()
    .click();
  await p.waitForFunction(
    () => document.querySelector('#shell').getAttribute('aria-busy') !== 'true',
  );
}
async function drag(p, locator, top) {
  const box = await locator.boundingBox();
  const y = box.y + (top ? 10 : box.height * 0.5);
  await p.mouse.move(box.x + box.width * 0.15, y);
  await p.mouse.down();
  await p.mouse.move(box.x + box.width * 0.8, y, { steps: 8 });
  await p.mouse.up();
}
try {
  const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
    }),
    p = await ctx.newPage(),
    peer = await ctx.newPage();
  await Promise.all([usePlayer(p),usePlayer(peer)]);
  const fixture = fresh();
  // Keep the final earned pack sealed for a concurrent open.
  for (let i = 0; i < 6; i++) {
    start(fixture, { mode: 'add', depth: 0, pack: 'base1' });
    for (let j = 0; j < 5; j++) {
      const q = currentQuestion(fixture.session);
      answer(fixture, q.seed, q.answer);
      advance(fixture);
    }
    if (i < 5) {
      openPack(fixture, 'base1', () => 0);
      fixture.reveal = null;
    }
  }
  await p.goto(url);
  await click(p, 'settings');
  await p.locator('#import').setInputFiles({
    name: 'fixture.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(fixture)),
  });
  await click(p, 'confirm');
  await peer.goto(url);
  for (const action of ['jobs', 'challenges', 'challenge/ten', 'mode/add', 'depth/0'])
    await Promise.all([click(p, action), click(peer, action)]);
  await drag(p, p.locator('.carousel'), false);
  await p.waitForFunction(
    () => document.querySelector('[data-field=selected]').value !== 'base1',
  );
  await click(p, 'next-pack');
  for (const action of ['my-binder', 'binder-tab/packs', 'open-earned/base1'])
    await Promise.all([click(p, action), click(peer, action)]);
  const race = await Promise.allSettled([
    click(p, 'confirm'),
    click(peer, 'confirm'),
  ]);
  assert.ok(race.some((r) => r.status === 'fulfilled'));
  await p.reload();
  await p.locator('.opening').waitFor();
  await drag(p, p.locator('.tearable'), true);
  await p.locator('.card-back').waitFor();
  await click(p, 'flip');
  await p.locator('.discovery .big').waitFor();
  await p.reload();
  await p.locator('.discovery .big').waitFor();
  if (out)
    for (const [width, height] of [
      [360, 800],
      [390, 844],
      [412, 915],
      [768, 1024],
      [1440, 900],
    ]) {
      await p.setViewportSize({ width, height });
      const dir = path.join(out, width + 'x' + height);
      await mkdir(dir, { recursive: true });
      await p.screenshot({
        path: path.join(dir, '24-discovery.jpg'),
        animations: 'disabled',
        quality: 84,
        type: 'jpeg',
      });
    }
  await drag(p, p.locator('.display-card'), false);
  await p.locator('.card-back').waitFor();
  await click(p, 'all');
  await click(p, 'results-album');
  await click(p, 'home');
  await click(p, 'settings');
  const pending = p.waitForEvent('download');
  await click(p, 'export');
  const { readFile } = await import('node:fs/promises');
  const saved = JSON.parse(
    await readFile(await (await pending).path(), 'utf8'),
  );
  assert.equal(saved.opened, 6);
  assert.equal(
    Object.values(saved.owned).reduce((n, c) => n + c.count, 0),
    30,
  );
  assert.equal(saved.packs.length, 0);
  await p.locator('#import').setInputFiles({
    name: 'invalid.json',
    mimeType: 'application/json',
    buffer: Buffer.from('{"version":500}'),
  });
  await p
    .getByRole('status')
    .filter({ hasText: 'valid Booster Math' })
    .waitFor();
  await click(p, 'reset');
  await p.getByRole('button', { name: 'Close', exact: true }).click();
  await click(p, 'my-binder/packs');
  await p.locator('.pack-stream').waitFor();
  await click(p, 'jobs');
  await p.locator('.job-offer').first().click();
  await click(p, 'confirm');
  await p.locator('.answer').first().waitFor();
  await click(p, 'home');
  await click(p, 'jobs');
  await click(p, 'challenges');
  await p.locator('[data-field=pace]').selectOption('60');
  await click(p, 'challenge/timed');
  await click(p, 'confirm');
  await click(p, 'mode/add');
  await click(p, 'depth/0');
  await click(p, 'start');
  assert.match(await p.locator('.round-head small').innerText(), /Pace goal/i);
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 125,
    downloadThroughput: 196608,
    uploadThroughput: 98304,
  });
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const began = Date.now();
  await p.reload();
  await p.locator('.answer').first().waitFor();
  const elapsed = Date.now() - began;
  console.log(
    'Recovered concurrent pack, seam swipe, discovery flip and next swipe; invalid import, reset cancellation, packs, timed goal passed. Warm slow-network 4x CPU reload to answers: ' +
      elapsed +
      ' ms.',
  );
  if (out)
    await writeFile(
      path.join(out, 'recovery.json'),
      JSON.stringify({
        elapsedMs: elapsed,
        drawn: 30,
        opened: 6,
        cpu: 4,
        latencyMs: 125,
        cache: 'warm',
      }),
    );
} finally {
  await browser.close();
}
