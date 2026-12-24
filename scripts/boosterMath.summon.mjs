import { usePlayer } from './boosterMath.testProfile.mjs';
import assert from 'node:assert/strict';
import { fresh } from '../public/Games/BoosterMath/progress.mjs';
import { ballStyles, boosterTier } from '../public/Games/BoosterMath/catalog.mjs';
import { setById } from '../public/Games/BoosterMath/library.mjs';
import { sequenceFor } from '../public/Games/BoosterMath/summon-effects.mjs';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/').href;

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
  try {
    const ctx = await browser.newContext({
      viewport:{width:390, height:844}, hasTouch:true, reducedMotion:'no-preference',
    });
    const p = await ctx.newPage();
    await usePlayer(p);
    const errors = [];
    p.setDefaultTimeout(16000);
    p.on('pageerror', error => errors.push(error.message));
    p.on('console', msg => {
      if (msg.text().includes('Summon animation unavailable')) errors.push(msg.text());
    });
    const act = action => p.locator('[data-act="' + action + '"]:visible').first().tap();
    const stage = p.locator('dialog.summon');
    const action = stage.locator('.summon-action');
    const award = stage.locator('.summon-award');
    const rewards = p.locator('.pack-stream');
    const keep = async () => {
      await award.locator('[value=keep]').tap();
      await stage.waitFor({state:'detached'});
    };
    const checkAward = async ball => {
      await award.waitFor();
      assert.deepEqual(await award.locator('button').allTextContents(), ['Open Pack', 'Send to Binder', 'Send as Gift', 'Trade it']);
      const [open,send,gift,trade]=await award.locator('button').evaluateAll(nodes => nodes.map(n=>n.getBoundingClientRect().toJSON()));
      assert.ok(open.right<=send.left && open.bottom<=gift.top && gift.right<=trade.left);
      assert.ok(trade.bottom<=await p.evaluate(()=>innerHeight+1));
      const photo = stage.locator('local-photo');
      const id = (await photo.getAttribute('data-id')).split(':')[1];
      assert.notEqual(id, 'base1st');
      const tier = boosterTier(id);
      assert.ok(tier.odds[ball.id] > 0);
      assert.equal(await award.locator('h2').innerText(), setById[id].name);
      assert.equal(await award.locator('p').innerText(), tier.name + (ball.id === 'purple' ? ' · $30+ card guaranteed' : ' · 1 booster pack'));
      await photo.locator('img.framed-pack').evaluate(img => img.decode());
      assert.ok(await photo.isVisible());
      assert.ok(await stage.locator('.desk-package').isHidden());
      assert.equal(await stage.getAttribute('data-tier'), tier.name);
      assert.equal(await stage.locator('.prize-crown').isVisible(), tier.name === 'Mythical');
      // Sample the actual seal. Each palette should occupy a visible area.
      const tinted = await stage.locator('.summon-seal').evaluate((canvas, name) => {
        const d = canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
        let matches = 0;
        for (let i=0; i<d.length; i+=64) {
          const r=d[i], g=d[i+1], b=d[i+2];
          if (d[i+3] < 80) continue;
          if (name === 'Common' && g>r+40 && g>b+20 ||
            name === 'Rare' && b>r+70 && b>g+10 ||
            name === 'Elite' && b>g+60 && r>g+35 ||
            name === 'Legendary' && r>b+80 && g>b+40 ||
            name === 'Mythical' && r>g+95 && r>b+80) matches++;
        }
        return matches*64/d.length;
      }, tier.name);
      assert.ok(tinted>.04, tier.name+' seal missing');
      assert.ok(await award.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
        el.querySelector('.gold').getBoundingClientRect().bottom <= innerHeight + 1));
      assert.equal(await p.locator('dialog[open]').count(),1);
    };
    await p.goto(url);
    const counters = () => p.locator('.ball-count b').allTextContents();
    await p.waitForSelector('.ball-count');
    assert.deepEqual(await counters(), ['×1','×1','×0','×0']);
    await act('summon/purple');
    assert.match(await p.locator('#dialog').innerText(), /Free refill in/);
    await p.locator('#dialog [value=close]').tap();
    assert.equal(await stage.count(), 0);
    const profile = fresh();
    delete profile.journey.ballCooldowns;
    profile.journey.boughtBalls = { red: 4 };
    profile.journey.rounds = 6;
    profile.journey.draws = { blue: 2, yellow: 2, purple: 2 };
    await act('settings');
    await p.locator('#import').setInputFiles({
      name:'earned.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(profile)),
    });
    await act('confirm');
    await p.waitForSelector('.ball-count');
    assert.deepEqual(await counters(), ['×1','×1','×1','×1']);
    await act('summon/purple');
    await action.waitFor();
    // Use rendered pixels to confirm the mechanism, full bloom and smoke actually run.
    const phases = await action.evaluate(async canvas => {
      const c = canvas.getContext('2d');
      const seen = new Set();
      const pixel = (x,y) => c.getImageData(canvas.width*x,canvas.height*y,1,1).data;
      while (!canvas.hidden && canvas.isConnected) {
        await new Promise(requestAnimationFrame);
        const center = pixel(.5,.46);
        if (center[3] > 230 && center[2] > center[1]+30) seen.add('shell');
        // The bloom is concentrated in the middle, keeping the corners dark.
        if (seen.has('shell') && pixel(.5,.53).every(channel => channel > 223)) seen.add('bloom');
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
    await p.locator('[data-piece=jobs]').waitFor();
    assert.deepEqual(await counters(), ['×1','×1','×1','×0']);
    await act('jobs');
    assert.equal(await p.locator('.job-rewards').count(), 0);
    await act('my-binder');
    await act('binder-tab/packs');
    assert.match(await rewards.innerText(),new RegExp(title));
    assert.equal(await rewards.locator('local-photo').getAttribute('data-id'), slot);
    await rewards.locator('img.framed-pack').evaluate(img => img.decode());
    assert.doesNotMatch(await rewards.innerText(), /left/);
    await act('open-summon/0');
    assert.match(await p.locator('#dialog h2').innerText(), new RegExp(title));
    assert.deepEqual(await p.locator('#dialog button').allTextContents(), ['Open Pack', 'Send as Gift', 'Trade it', 'Cancel']);
    await p.locator('#dialog [value=close]').tap();
    assert.equal(await rewards.locator('.pack-option').count(), 1);
    assert.match(await rewards.locator('.pack-option').innerText(), /Master Ball · \$30\+/);
    assert.equal(await rewards.locator('.set-box').count(), 1);
    await act('open-summon/0');
    await act('confirm');
    await p.locator('.opening').waitFor();
    assert.equal(await p.locator('.opening local-photo').getAttribute('data-id'), slot);
    await p.reload();
    await act('all');
    await p.locator('.results').waitFor();
    assert.equal(await p.locator('.results .card-face').count(),10);
    assert.equal(await p.locator('[data-act=next-summon]').count(), 0);
    // A random pack can contain several consecutive full-screen reveals.
    await p.locator('#shell[aria-busy=false]').waitFor({timeout:60000});
    await act('results-home');
    await act('my-binder');
    await act('binder-tab/packs');
    assert.equal(await rewards.locator('.pack-option').count(), 0);
    await act('home');
    assert.deepEqual(await counters(), ['×1','×1','×1','×0']);

    await act('summon/blue');
    await action.waitFor();
    await p.setViewportSize({width:844,height:390});
    await stage.locator('.summon-skip').tap();
    await checkAward(ballStyles[1]);
    await keep();

    await p.clock.install();
    // Pick known results in this isolated profile, including two different
    // effects from the same ball. Restore the RNG as soon as the roll is saved.
    for (const [index,roll,name] of [[0,.2,'Common'],[1,.14,'Rare'],[2,.22,'Elite'],[0,.98,'Legendary']]) {
      await p.clock.fastForward(86400000);
      const ball = ballStyles[index];
      const {hit,burst,tail} = sequenceFor(ball.id, name);
      await p.evaluate(n => { window.savedRandom = Math.random; Math.random = () => n; },roll);
      await act('summon/'+ball.id);
      await action.waitFor();
      await p.evaluate(() => { Math.random = window.savedRandom; delete window.savedRandom; });
      assert.equal(await stage.getAttribute('data-tier'),name);
      // Inspect actual frames. A single wall-clock sample can miss the bounce on slower devices.
      await p.waitForTimeout(hit * 1000);
      await p.waitForFunction(color => {
        const canvas = document.querySelector('.summon-action');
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
    await p.clock.fastForward(86400000);
    const sizes = [[393,852],[1024,1366],[1440,900],[568,320]];
    for (const [i,ball] of ballStyles.entries()) {
      const [width,height] = sizes[i];
      await p.setViewportSize({width,height});
      await act('summon/'+ball.id);
      await checkAward(ball);
      assert.equal(await action.isVisible(),false);
      if (i === 3) {
        assert.deepEqual(await counters(), ['×0','×0','×0','×0']);
        await award.locator('[value=open]').tap();
        await p.locator('.opening').waitFor();
        await act('all');
        await act('results-album');
        await p.locator('.pocket-action.move').first().tap();
        await p.locator('.add-slot').first().tap();
        await p.locator('.album-card.kept').first().waitFor();
      } else await keep();
    }
    assert.deepEqual(errors,[]);
    console.log(engine.name(), 'animation, skip, rotation, reduced motion, saved rewards, reopening and cards passed');
  } finally {
    await browser.close();
  }
}
