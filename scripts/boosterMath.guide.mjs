import { usePlayer } from './boosterMath.testProfile.mjs';
import assert from 'node:assert/strict';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/');
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
  try {
    const page = await browser.newPage({
      viewport:{width:390, height:844}, hasTouch:true, isMobile:true, serviceWorkers:'block',
    });
    await usePlayer(page);
    page.setDefaultTimeout(13000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    const requests = [];
    page.on('request', req => {
      if (/\/guide(?:\.|\/)/.test(req.url())) requests.push(req.url());
    });
    await page.goto(url.href);
    for (const returning of [false, true]) {
      if (returning) {
        await page.evaluate(() => localStorage.setItem('booster-math:fresh-start:guide', '{"step":4}'));
        await page.reload();
      }
      await page.locator('.desk-controls').waitFor();
      assert.equal(await page.locator('#guide, .guide-invite, [data-act=guide]').count(), 0);
      await page.locator('.desk-controls [data-act=settings]').tap();
      await page.locator('#shell[data-page=settings]').waitFor();
      assert.doesNotMatch(await page.locator('#main').innerText(), /how to play|practice tour/i);
      await page.locator('#nav [data-act=home]').tap();
      await page.locator('.desk-controls').waitFor();
    }
    await page.locator('[data-piece=play]').tap();
    await page.locator('#shell[data-page=jobs] .job-offer').first().waitFor();
    assert.equal(await page.locator('[data-subject=math], .guide-invite').count(),0);
    assert.deepEqual(requests, []);
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'fresh and returning desks, Settings and Jobs without the tutorial passed');
  } finally {
    await browser.close();
  }
}
