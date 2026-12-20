import { usePlayer } from './boosterMath.testProfile.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';

const { chromium, webkit, firefox } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/').href;
const out = process.env.BOOSTER_QA;
for (const engine of [chromium, webkit, firefox]) {
  const browser = await engine.launch(engine === chromium ? { chromiumSandbox: true, executablePath: process.env.QA_CHROME } : {});
  try {
    const page = await browser.newPage({ hasTouch: true, viewport: {width:384, height:824} });
    await usePlayer(page);
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(url);
    const trophy = page.locator('.desk-trophy');
    await trophy.waitFor();
    await trophy.tap();
    await page.getByText('Trophy case', {exact:true}).waitFor();
    await page.locator('#dialog [value=close]').tap();
    const expected = await page.evaluate(async () => {
      const { transaction } = await import('./store.mjs');
      const { loadMarket, cashText } = await import('./card-market.mjs');
      const { cardCents } = await import('./progress.mjs');
      await transaction(s => {
        for (const id of ['sv03-210','sv08-238','pl2-95']) s.owned[id] = {count: 2, date:'2026-12-15'};
      });
      return cashText(cardCents(await loadMarket(), 'sv03-210'));
    });
    await page.reload();
    await trophy.tap();
    const choose = id => page.locator('.case-choices [data-card="' + id + '"]').tap();
    await choose('sv03-210');
    await trophy.locator('.case-value').waitFor();
    await page.reload();
    await trophy.getByText(expected, { exact:true }).waitFor();
    const sizes = [[384,824],[320,568],[844,390],[768,1024],[1440,900]];
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const screen = async name => {
        if (out && engine === chromium) await page.screenshot({path: join(out, 'trophy-' + name + '-' + width + '.png')});
      };
      assert.equal(await trophy.locator('.case-plaque').innerText(), 'Eiscue ex');
      await screen('home');
      await trophy.tap();
      const dialog = page.locator('#dialog[open]');
      const card = dialog.locator('.card-lightbox .card-face');
      await card.waitFor();
      assert.equal(await dialog.locator('h2').innerText(), 'Eiscue ex');
      assert.equal(await dialog.locator('[data-trophy-value]').innerText(), expected);
      await screen('view');
      const bounds = await card.boundingBox();
      assert.ok(bounds.height >= Math.min(height * .68, width * 1.2), JSON.stringify({width,height,bounds}));
      assert.ok(await dialog.evaluate(d => d.scrollHeight <= d.clientHeight + 1 && d.scrollWidth <= d.clientWidth + 1), 'fit ' + width);
      await dialog.getByRole('button', { name:'Close' }).tap();
    }
    await trophy.tap();
    await page.getByRole('button', { name:'Change card' }).tap();
    await choose('pl2-95');
    await trophy.locator('.case-plaque').filter({hasText:/Technical Machine/}).waitFor();
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const plaque = await trophy.locator('.case-plaque').boundingBox();
      const play = await page.locator('[data-piece=play]').boundingBox();
      assert.ok(plaque.y + plaque.height <= play.y, JSON.stringify({width, height, plaque, play}));
    }
    await trophy.tap();
    assert.match(await page.locator('.trophy-view h2').innerText(), /Technical Machine/);
    await page.getByRole('button', { name:'Change card' }).tap();
    await page.getByRole('button', { name:'Clear display' }).tap();
    await trophy.locator('[data-trophy-value]').waitFor({ state:'detached' });
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'empty, choose, single-copy price, reload, expand, change and clear passed');
  } finally {
    await browser.close();
  }
}
