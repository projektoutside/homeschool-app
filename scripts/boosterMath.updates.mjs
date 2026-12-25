import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname } from 'node:path';
import { usePlayer } from './boosterMath.testProfile.mjs';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('../public/Games/BoosterMath/', import.meta.url);
const game = '/Games/BoosterMath/';
const types = {
  '.mjs': 'text/javascript', '.js': 'text/javascript', '.html': 'text/html',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2',
};
const worker = await readFile(new URL('sw.js', root), 'utf8');
const version = Number(worker.match(/const cacheName = prefix \+ '(\d+)'/)[1]);
let release, checks;
const server = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (path === '/host') {
    res.writeHead(200, { 'Content-Type': 'text/html' }).end(
      '<meta name="viewport" content="width=device-width"><iframe style="position:fixed;inset:0;width:100%;height:100%;border:0" src="' + game + '"></iframe>',
    );
    return;
  }
  const file = path.slice(game.length) || 'index.html';
  if (!path.startsWith(game) || file.includes('..')) return res.writeHead(404).end();
  try {
    const body = file === 'sw.js'
      ? worker.replace("prefix + '" + version + "'", "prefix + '" + release + "'")
      : await readFile(new URL('./' + file, root));
    if (file === 'sw.js') checks++;
    res.writeHead(200, { 'Cache-Control': 'no-store', 'Content-Type': types[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const origin = 'http://127.0.0.1:' + server.address().port;
const home = '[data-piece=jobs]';
async function cached(frame, n) {
  await frame.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
  await frame.evaluate(async target => {
    const timeout = Date.now() + 12000;
    do {
      const keys = (await caches.keys()).filter(k => k.startsWith('booster-math:'));
      if (keys.length === 1 && keys[0].endsWith(':' + target) &&
          navigator.serviceWorker.controller?.state === 'activated') return;
      await new Promise(resolve => setTimeout(resolve, 50));
    } while (Date.now() < timeout);
    throw Error('Game cache did not switch to ' + target);
  }, n);
}
async function checkBusyGame(page) {
  const state = () => page.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
  await page.evaluate(async () => {
    const { openSummon } = await import('./progress.mjs');
    await (await import('./store.mjs')).transaction(s => {
      s.summons = [{ product: 'booster', pack: 'sv03', left: 2 }];
      openSummon(s, 0, () => .99);
    });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.locator('[data-act=all]').first().waitFor();
  const before = await state();
  let reloads = 0;
  page.on('framenavigated', f => { if (f === page.mainFrame()) reloads++; });
  release++;
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await cached(page, release);
  await page.locator('[data-act=all]').first().click();
  await page.locator('[data-act=results-home]').waitFor();
  assert.equal(reloads, 0);
  await Promise.all([
    page.waitForEvent('framenavigated'),
    page.locator('[data-act=results-home]').click(),
  ]);
  await page.locator(home).first().waitFor();
  const after = await state();
  assert.equal(after.opened, before.opened);
  assert.deepEqual(after.summons, before.summons);
  assert.deepEqual(after.owned, before.owned);
  assert.equal(after.reveal, null);
  await page.evaluate(() => document.getElementById('league').showModal());
  await page.context().setOffline(true);
  release++;
  await page.context().setOffline(false);
  await cached(page, release);
  assert.equal(reloads, 1);
  assert(await page.locator('#league[open]').isVisible());
  await Promise.all([page.waitForEvent('framenavigated'), page.evaluate(() => document.getElementById('league').close())]);
  await page.locator(home).first().waitFor();
  assert.equal(reloads, 2);
  console.log('PASS reveal and league dialog deferred refresh, same cards and packs, reconnect');
}
async function run(engine, width, height, embedded = false) {
  const browser = await engine.launch(engine === chromium ? { chromiumSandbox: true } : {});
  try {
    release = version;
    checks = 0;
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: width < 1100, hasTouch: width < 1100,
      serviceWorkers: 'allow', reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await usePlayer(page);
    await page.routeWebSocket('ws://127.0.0.1:8796/live', () => {});
    await page.goto(origin + (embedded ? '/host' : game), { waitUntil: 'domcontentloaded' });
    const frame = embedded ? page.frames().find(f => f.parentFrame()) : page.mainFrame();
    await frame.locator(home).first().waitFor();
    await cached(frame, version);
    const profile = () => frame.evaluate(() => localStorage.getItem('booster-math:fresh-start-3:player-profile'));
    const guest = JSON.parse(await profile()).guest;
    const resume = () => embedded
      ? page.evaluate(() => document.querySelector('iframe').contentWindow.postMessage(
          { type: 'LAHS_HOST_LIFECYCLE', phase: 'resume' }, location.origin))
      : frame.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    const start = checks;
    release++;
    const nav = page.waitForEvent('framenavigated', { predicate: f => f === frame });
    await resume();
    await nav;
    await frame.locator(home).first().waitFor();
    await cached(frame, release);
    assert(checks > start);
    if (engine === chromium && !embedded) await checkBusyGame(page);
    assert(await frame.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (width === 1024) {
      await page.setViewportSize({ width: height, height: width });
      await frame.waitForFunction(() => innerWidth > innerHeight);
      assert(await frame.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    }
    if (process.env.BOOSTER_QA)
      await page.screenshot({ path: process.env.BOOSTER_QA + '/return-' + width + '.png' });
    assert.equal(JSON.parse(await profile()).guest, guest);
    assert.deepEqual(errors, []);
    console.log('PASS', engine.name(), width, height, embedded ? 'host resume' : 'page restore', 'new cache and same guest');
  } finally {
    await browser.close();
  }
}
async function expiredLogin(engine, width, height, embedded) {
  const browser = await engine.launch(engine === chromium ? { chromiumSandbox: true } : {});
  try {
    release = 166;
    checks = 0;
    const page = await browser.newPage({
      viewport: { width, height }, isMobile: width < 1100, hasTouch: width < 1100,
      serviceWorkers: 'allow', reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(25000);
    await page.routeWebSocket('ws://127.0.0.1:8796/live', () => {});
    await page.goto(origin + (embedded ? '/host' : game));
    const frame = embedded ? page.frames().find(f => f.parentFrame()) : page.mainFrame();
    await frame.locator('.league-nickname input').waitFor();
    await cached(frame, release);
    await frame.evaluate(() => localStorage.setItem('upgrade-probe', 'keep'));
    release = version;
    const next = page.waitForEvent('framenavigated', { predicate: f => f === frame });
    await frame.evaluate(() => dispatchEvent(new Event('focus')));
    await next;
    await frame.locator('.league-nickname input').waitFor();
    await cached(frame, version);
    assert.equal(await frame.evaluate(() => localStorage.getItem('upgrade-probe')), 'keep');
    assert.equal(await frame.evaluate(async () => (await import('./season.mjs')).season), 3);
    if (embedded) assert.equal(page.url(), origin + '/host');
    console.log('PASS',engine.name(),width,height,'expired login updated without user action');
  } finally {
    await browser.close();
  }
}
try {
  await expiredLogin(chromium, 393, 852, false);
  await expiredLogin(webkit, 1024, 1366, true);
  await run(chromium, 393, 852);
  await run(chromium, 1440, 900, true);
  await run(webkit, 390, 844);
  await run(webkit, 1024, 1366, true);
} finally {
  server.close();
}
