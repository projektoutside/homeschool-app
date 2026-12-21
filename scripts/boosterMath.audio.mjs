import { usePlayer } from './boosterMath.testProfile.mjs';
import assert from 'node:assert/strict';

const { chromium, firefox } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/');
// Seed the isolated guest on the parent before Firefox loads its first game frame.
const wrapper = new URL('audio-host.html', url).href;
for (const engine of [chromium, firefox]) {
  const b = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
  try {
    const ctx = await b.newContext({viewport:{width:393,height:852},hasTouch:true,reducedMotion:'no-preference'});
    const p = await ctx.newPage();
    await usePlayer(p);
    const errors = [];
    p.setDefaultTimeout(12000);
    p.on('pageerror', e => errors.push(e.message));
    // Observe real Web Audio sources without replacing decoding or playback.
    await p.addInitScript(() => {
      const input = new WeakMap(), output = new WeakMap();
      const { arrayBuffer } = Response.prototype;
      Response.prototype.arrayBuffer = async function() {
        const bytes = await arrayBuffer.call(this);
        if (this.url.includes('/audio/')) input.set(bytes, this.url.split('/').pop());
        return bytes;
      };
      const { decodeAudioData } = AudioContext.prototype;
      AudioContext.prototype.decodeAudioData = async function(bytes) {
        const decoded = await decodeAudioData.call(this, bytes);
        if (input.has(bytes)) output.set(decoded, input.get(bytes));
        return decoded;
      };
      const { start, stop } = AudioBufferSourceNode.prototype;
      window.played = [];
      window.linkRates = [];
      window.stopped = [];
      AudioBufferSourceNode.prototype.start = function(...args) {
        if (output.get(this.buffer) === 'chain-link.mp3') window.linkRates.push(this.playbackRate.value);
        window.played.push(output.get(this.buffer) || 'other');
        return start.apply(this, args);
      };
      AudioBufferSourceNode.prototype.stop = function(...args) {
        window.stopped.push(output.get(this.buffer) || 'other');
        return stop.apply(this, args);
      };
    });
    await p.route(wrapper, r => r.fulfill({contentType:'text/html',
      body:'<iframe width="375" height="810" src="'+url.href+'"></iframe>'}));
    await p.goto(wrapper);
    const f = p.frames().find(f => f.url() === url.href);
    const send = (type,payload) => p.evaluate(data =>
      document.querySelector('iframe').contentWindow.postMessage(data,location.origin), {type,...payload});
    const mute = muted => send('APP_SOUND_SETTINGS_UPDATE',{payload:{muted}});
    const play = id => f.locator('[data-act="summon/' + id + '"]').tap();
    const skip = () => f.locator('.summon-skip').tap();
    const keep = async () => {
      await f.locator('.summon [value=keep]').tap();
      await f.locator('.summon').waitFor({state:'detached'});
    };
    const sounds = () => f.evaluate(() => window.played);
    await mute(true);
    await play('blue');
    await f.locator('.summon-action').waitFor();
    await p.waitForTimeout(1200);
    assert.deepEqual(await sounds(), [], 'silent when muted by the host');
    await send('LAHS_HOST_LIFECYCLE',{phase:'pause'});
    await f.locator('body.host-paused').waitFor();
    await mute(false);
    await p.waitForTimeout(550);
    assert.deepEqual(await sounds(), [], 'still silent during host pause');
    await send('LAHS_HOST_LIFECYCLE',{phase:'resume'});
    await f.waitForFunction(() => window.played.includes('servo.mp3'));
    await skip();
    await keep();
    assert.ok(await f.evaluate(() => window.stopped.includes('servo.mp3')), 'Skip stops the motor');
    assert.ok(!(await sounds()).includes('puff.mp3'), 'no burst on skip');

    const track = f.locator('#home-track');
    const playing = () => f.waitForFunction(() => {
      const audio = document.querySelector('#home-track');
      return !audio.paused && audio.currentTime > .1 && audio.readyState >= 2;
    });
    const silent = () => f.waitForFunction(() => document.querySelector('#home-track').paused);
    await playing();
    assert.ok(await track.evaluate(a => a.loop && a.currentSrc.endsWith('/audio/tilt-it-to-the-light.mp3') &&
      a.duration > 135 && a.duration < 136));
    await f.waitForFunction(() => {
      const audio = document.querySelector('#home-track');
      return audio.seekable.length && audio.seekable.end(0) >= audio.duration - .35;
    });
    await track.evaluate(a => { a.currentTime = a.duration - .35; });
    await f.waitForFunction(() => {
      const audio = document.querySelector('#home-track');
      return !audio.paused && audio.currentTime > .15 && audio.currentTime < 2;
    });
    await mute(true);
    await silent();
    await mute(false);
    await playing();
    await send('LAHS_HOST_LIFECYCLE',{phase:'pause'});
    await silent();
    await send('LAHS_HOST_LIFECYCLE',{phase:'resume'});
    await playing();
    await f.locator('[data-piece=binder]').tap();
    await silent();
    const position = await track.evaluate(a => a.currentTime);
    await f.locator('#nav [data-act=home]').tap();
    await f.waitForFunction(t => document.querySelector('#home-track').currentTime > t + .1, position);

    if (engine === chromium) {
      await f.evaluate(() => navigator.serviceWorker.ready);
      await ctx.setOffline(true);
      await f.goto(url.href);
      await f.locator('[data-piece=bank]').waitFor();
      await f.locator('.desk-energy').tap();
      await f.locator('#dialog [value=close]').tap();
      await playing();
    }
    // Run a five-question job with real MP3 decoding, including offline playback.
    await f.evaluate(async () => {
      const { transaction } = await import('./store.mjs');
      const { acceptJob } = await import('./progress.mjs');
      const { mistakeLimit } = await import('./jobs.mjs');
      await transaction(s => {
        const job = s.settings.jobs.offers.find(j => !j.hot && mistakeLimit(j) > 0);
        job.goal = 5;
        // First solve earns a badge. The third solve crosses 100 points.
        s.journey.points = s.journey.lifetimePoints = 55;
        if (!acceptJob(s, job.id)) throw Error('Could not start audio test job');
      });
    });
    await f.goto(url.href);
    await f.locator('.job-chain').waitFor();
    const solve = async (correct = true) => {
      await f.locator('.answer:enabled').first().waitFor();
      const index = await f.evaluate(async correct => {
        const s = (await (await import('./store.mjs')).transaction()).state;
        const q = (await import('./math.mjs')).currentQuestion(s.session);
        return q.options.findIndex(n => (n === q.answer) === correct);
      }, correct);
      await f.locator('[data-act="answer/' + index + '"]').tap();
      await f.locator('#shell[aria-busy=false]').waitFor();
    };
    await solve(false);
    await f.waitForFunction(() => window.played.includes('retry.mp3'));
    assert.deepEqual(await sounds(), ['retry.mp3']);
    await solve();
    await f.waitForFunction(() => window.played.includes('chain-link.mp3'));
    await mute(true);
    await solve();
    await f.locator('.answer:enabled').first().waitFor();
    assert.deepEqual(await sounds(), ['retry.mp3', 'chain-link.mp3']);
    await mute(false);
    await p.waitForTimeout(80);
    for (let i = 0; i < 3; i++) await solve();
    await f.waitForFunction(() => window.played.includes('chain-fall.mp3'));
    assert.deepEqual(await sounds(), [
      'retry.mp3', 'chain-link.mp3', 'chain-link.mp3', 'chain-link.mp3', 'chain-unlock.mp3', 'chain-fall.mp3'
    ], 'Badges must not interrupt feedback for a job');
    assert.deepEqual(await f.evaluate(() => window.linkRates), [1, 1, 1]);
    const earned = await f.evaluate(async () => {
      const { state } = await (await import('./store.mjs')).transaction();
      return state.badges.includes('answer') && state.journey.lifetimePoints >= 100;
    });
    assert.ok(earned, 'Silent milestones still award points and badges');
    await f.locator('#nav [data-act=home]').tap();
    await playing();
    await f.evaluate(() => { window.played.length = 0; });
    await play('red');
    await f.locator('.summon.revealed').waitFor({timeout:23000});
    await silent();
    // On a cold start the tap and flight may finish decoding in either order.
    const heard = await sounds();
    assert.ok(heard.includes('tap.mp3'));
    const sequence = heard.filter(id => id !== 'other' && id !== 'tap.mp3');
    const tier = await f.locator('.summon').getAttribute('data-tier');
    const finale = { Elite: ['fly','prize'], Legendary: ['prize','land'] }[tier] || ['prize'];
    assert.deepEqual(sequence, ['fly','land','land','land','latch','charge','servo','puff',...finale]
      .map(id => id + '.mp3'));
    await f.locator('.summon [value=open]').tap();
    await f.locator('[data-act=tear]').tap();
    await f.locator('[data-act=flip]').first().tap();
    await f.waitForFunction(() => window.played.includes('card.mp3'));
    for (const id of ['foil','card']) assert.ok((await sounds()).includes(id+'.mp3'));
    assert.deepEqual(errors,[]);
    console.log(engine.name(), 'menu loop, chain sounds, summoning, host mute and pause, skip, foil and flip passed', await sounds());
  } finally { await b.close(); }
}
