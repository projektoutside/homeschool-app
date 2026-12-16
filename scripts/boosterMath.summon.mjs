import assert from 'node:assert/strict';
import { fresh } from '../public/Games/BoosterMath/progress.mjs';
import { ballStyles, boosterTier } from '../public/Games/BoosterMath/catalog.mjs';
import { setById } from '../public/Games/BoosterMath/library.mjs';
import { sequences } from '../public/Games/BoosterMath/summon-effects.mjs';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/').href;

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
  try {
    const ctx = await browser.newContext({
      viewport:{width:390, height:844}, hasTouch:true, reducedMotion:'no-preference',
    });
    const p = await ctx.newPage();
    const errors = [];
    p.setDefaultTimeout(16000);
    p.on('pageerror', error => errors.push(error.message));
    p.on('console', msg => {
      if (msg.text().includes('Summon animation unavailable')) errors.push(msg.text());
    });
    const act = action => p.locator('[data-act="' + action + '"]:visible').first().tap();
    const stage = p.locator('dialog.summon');
    const award = stage.locator('.summon-award');
    const stash = p.locator('[data-window=stats][open]');
    const keep = async () => {
      await award.locator('[value=keep]').tap();
      await stage.waitFor({state:'detached'});
    };
    const checkAward = async ball => {
      await award.waitFor();
      const photo = stage.locator('local-photo');
      const id = (await photo.getAttribute('data-id')).split(':')[1];
      const tier = boosterTier(id);
      assert.ok(tier.odds[ball.id] > 0);
      assert.equal(await award.locator('h2').innerText(), setById[id].name);
      assert.equal(await award.locator('p').innerText(), tier.name + ' · 1 booster pack');
      await photo.locator('img.framed-pack').evaluate(img => img.decode());
      assert.ok(await photo.isVisible());
      assert.ok(await stage.locator('.desk-package').isHidden());
      assert.equal(await stage.locator('.prize-crown').isVisible(), ball.id === 'purple');
      assert.ok(await award.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
        el.querySelector('.gold').getBoundingClientRect().bottom <= innerHeight + 1));
      assert.equal(await p.locator('dialog[open]').count(),1);
    };
    await p.goto(url);
    const counters = () => p.locator('.ball-count b').allTextContents();
    await p.waitForSelector('.ball-count');
    assert.deepEqual(await counters(), ['×5','×1','×0','×0']);
    await act('summon/purple');
    assert.match(await p.locator('#notice').innerText(), /earn a mystery ball/);
    assert.equal(await stage.count(), 0);
    const profile = fresh();
    profile.journey.rounds = 6;
    profile.journey.draws = { blue: 2, yellow: 2, purple: 2 };
    await act('settings');
    await p.locator('#import').setInputFiles({
      name:'earned.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(profile)),
    });
    await act('confirm');
    await p.waitForSelector('.ball-count');
    assert.deepEqual(await counters(), ['×5','×3','×2','×2']);
    await act('summon/purple');
    await stage.locator('canvas').waitFor();
    // Use rendered pixels to confirm the mechanism, full bloom and smoke actually run.
    const phases = await stage.locator('canvas').evaluate(async canvas => {
      const c = canvas.getContext('2d');
      const seen = new Set();
      const pixel = (x,y) => c.getImageData(canvas.width*x,canvas.height*y,1,1).data;
      while (!canvas.hidden && canvas.isConnected) {
        await new Promise(requestAnimationFrame);
        const center = pixel(.5,.46);
        if (center[3] > 230 && center[2] > center[1]+30) seen.add('shell');
        // The galaxy is opaque too. Detect white light, then cool gray smoke.
        if (pixel(.1,.1).every(channel => channel > 228)) seen.add('bloom');
        if (seen.has('bloom') && center[3] > 165 && center[0] > 130 &&
            center[2] > center[0]+10 && center[2] < center[0]+56)
          seen.add('fog');
      }
      return [...seen];
    });
    assert.deepEqual(phases,['shell','bloom','fog']);
    await checkAward(ballStyles[3]);
    const title = await award.locator('h2').innerText();
    const slot = await stage.locator('local-photo').getAttribute('data-id');
    await keep();
    await p.reload();
    await act('stash');
    assert.deepEqual(await counters(), ['×5','×3','×2','×1']);
    assert.match(await stash.locator('.summon-list').innerText(),new RegExp(title));
    assert.equal(await stash.locator('.summon-list local-photo').getAttribute('data-id'), slot);
    await stash.locator('img.framed-pack').evaluate(img => img.decode());
    assert.equal(await stash.locator('.stash-art b').count(), 0);
    await act('open-summon/0');
    await p.locator('.opening').waitFor();
    assert.equal(await p.locator('.opening local-photo').getAttribute('data-id'), slot);
    await p.reload();
    await act('all');
    await p.locator('.results').waitFor();
    assert.equal(await p.locator('.results .card-face').count(),10);
    assert.equal(await p.locator('[data-act=next-summon]').count(), 0);
    await act('results-stash');
    assert.equal(await stash.locator('.summon-list button').count(), 0);
    await stash.locator('[data-desk=close]').tap();
    assert.deepEqual(await counters(), ['×5','×3','×2','×1']);

    await act('summon/blue');
    await stage.locator('canvas').waitFor();
    await p.setViewportSize({width:844,height:390});
    await stage.locator('.summon-skip').tap();
    await checkAward(ballStyles[1]);
    await keep();

    // Run each remaining effect through the reward in full motion.
    for (const ball of ballStyles.slice(0,3)) {
      const {hit,burst,tail} = sequences[ball.id];
      await act('summon/'+ball.id);
      await stage.locator('canvas').waitFor();
      // Inspect actual frames. A single wall-clock sample can miss the bounce on slower devices.
      await p.waitForTimeout(hit * 1000);
      await p.waitForFunction(color => {
        const canvas = document.querySelector('dialog.summon canvas');
        if (!canvas || canvas.hidden) return false;
        const c = canvas.getContext('2d');
        const w = canvas.width, h = canvas.height;
        const r = Math.min(w*.204,h*.138);
        const data = c.getImageData(w/2-2*r,h*.586-2.3*r,4*r,2.6*r).data;
        const palette = { red:0, blue:0, yellow:0 };
        for (let i=0; i<data.length; i+=4) {
          if (data[i+3]<130) continue;
          const red = data[i], green = data[i+1], blue = data[i+2];
          if (red>180 && green<100 && blue<100) palette.red++;
          if (blue>180 && red<90) palette.blue++;
          if (red>200 && green>150 && blue<100) palette.yellow++;
        }
        return palette[color] > 90;
      }, ball.id, { polling: 100, timeout: (burst + tail + 6) * 1000 });
      await award.waitFor({timeout:(burst+tail+6)*1000});
      await checkAward(ball);
      await keep();
    }
    await p.emulateMedia({reducedMotion:'reduce'});
    if (engine === chromium) {
      await p.evaluate(() => navigator.serviceWorker.ready);
      await ctx.setOffline(true);
      await p.reload();
    }
    const sizes = [[393,852],[1024,1366],[1440,900],[568,320]];
    for (const [i,ball] of ballStyles.entries()) {
      const [width,height] = sizes[i];
      await p.setViewportSize({width,height});
      await act('summon/'+ball.id);
      await checkAward(ball);
      assert.equal(await stage.locator('canvas').isVisible(),false);
      if (i === 3) {
        assert.deepEqual(await counters(), ['×3','×0','×0','×0']);
        await award.locator('[value=open]').tap();
        await p.locator('.opening').waitFor();
        await act('all');
        await act('results-album');
        await p.locator('.album-card').first().waitFor();
      } else await keep();
    }
    assert.deepEqual(errors,[]);
    console.log(engine.name(), 'animation, skip, rotation, reduced motion, stash, reopening and cards passed');
  } finally {
    await browser.close();
  }
}
