import { usePlayer } from './boosterMath.testProfile.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/');
const sizes = [
  [320,568], [384,824], [393,852], [390,844], [568,320], [844,390],
  [768,1024], [1024,1366], [1366,1024], [1440,900],
];

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
  try {
    const p = await browser.newPage({
      hasTouch:true, viewport:{width:384, height:824}, reducedMotion:'reduce', serviceWorkers:'block',
    });
    await usePlayer(p);
    const errors = [];
    p.on('pageerror', error => errors.push(error.message));
    p.setDefaultTimeout(9000);
    const counts = () => p.locator('.ball-count b').allTextContents();
    const clocks = () => p.locator('.ball-clock').allTextContents();
    const home = () => p.locator('.ball-clock').first().waitFor();
    const state = () => p.evaluate(async () => (await (await import('./store.mjs')).transaction()).state.journey);
    const tap = action => p.locator('[data-act="' + action + '"]:visible').first().tap();
    await p.clock.install();
    await p.goto(url.href);
    await home();
    assert.deepEqual(await counts(), ['×1','×1','×0','×0']);
    assert.deepEqual((await clocks()).slice(0,2), ['Ready','Ready']);
    await p.evaluate(async () => (await import('./store.mjs')).transaction(s => {
      const now = Date.now();
      s.journey.points = 4000;
      s.journey.energy = {bolts:9, since:now};
      s.journey.ballCooldowns = {red:now, blue:now, yellow:now, purple:now};
    }));
    await p.reload();
    await home();
    const since = (await state()).ballCooldowns.red;
    for (const [width, height] of sizes) {
      await p.setViewportSize({width, height});
      // Wait for real layout, since the simulated clock also drives animation frames.
      await p.evaluate(() => new Promise(done => {
        const observer = new ResizeObserver(() => { observer.disconnect(); done(); });
        observer.observe(document.querySelector('.desk-plane'));
      }));
      const issues = await p.evaluate(() => {
        const clocks = [...document.querySelectorAll('.ball-clock')];
        const buttons = [...document.querySelectorAll('.counter,.desk-energy,.luck-readout')];
        const problems = [];
        for (const clock of clocks) {
          const r = clock.getBoundingClientRect();
          const parent = clock.parentElement.getBoundingClientRect();
          if (r.right > innerWidth || r.left < 0 || r.top < parent.bottom - 2 ||
              Math.abs(r.left + r.width / 2 - parent.left - parent.width / 2) > 1)
            problems.push('Misaligned ' + clock.textContent);
          for (const b of buttons) {
            if (b === clock.parentElement) continue;
            const t = b.getBoundingClientRect();
            if (t.left < r.right && t.right > r.left && t.top < r.bottom && t.bottom > r.top)
              problems.push(clock.textContent + ' overlaps ' + b.className);
          }
        }
        return problems;
      });
      assert.deepEqual(issues, [], engine.name() + ' ' + width + 'x' + height + ': ' + issues.join(', '));
      if (process.env.BOOSTER_QA && [320,384,568,844,1440].includes(width))
        await p.screenshot({path:join(process.env.BOOSTER_QA, engine.name() + '-' + width + '.png')});
    }
    await p.setViewportSize({width:390, height:844});
    const jumpTo = async ms => p.clock.fastForward(since + ms - await p.evaluate(() => Date.now()));
    await jumpTo(12 * 60000);
    await p.reload();
    await home();
    assert.equal((await state()).ballCooldowns.red, since);
    await p.locator('[data-piece=bank] .ball-clock').tap();
    await p.locator('#dialog [data-act=confirm]').waitFor();
    await jumpTo(15 * 60000 + 5);
    await p.locator('#dialog [data-act=confirm]').waitFor({state:'detached'});
    assert.match(await p.locator('#dialog').innerText(), /Ready on your desk/);
    assert.equal((await state()).points, 4000);
    await p.locator('#dialog [value=close]').tap();
    assert.deepEqual(await counts(), ['×1','×0','×0','×0']);
    for (const [hours, expected] of [[1,2],[6,3],[24,4],[72,4]]) {
      await jumpTo(hours * 3600000 + 10);
      assert.equal((await clocks()).filter(t => t === 'Ready').length, expected);
      assert.deepEqual(await counts(), Array.from({length:4}, (_,i) => i < expected ? '×1' : '×0'));
    }
    await tap('summon/red');
    await p.locator('.summon.revealed [value=keep]').tap();
    await p.locator('.summon').waitFor({state:'detached'});
    assert.deepEqual(await counts(), ['×0','×1','×1','×1']);
    assert.match((await clocks())[0], /^(15:00|14:5[0-9])$/);
    await tap('summon/red');
    await tap('confirm');
    await p.locator('[data-piece=bank]:not([data-empty])').waitFor();
    assert.equal((await state()).points, 3880);
    assert.deepEqual((await state()).ballCooldowns, {});
    assert.deepEqual(errors, []);
    console.log(engine.name(), 'desk layout, reload, four refills, checkout expiration and purchase passed');
  } finally {
    await browser.close();
  }
}
