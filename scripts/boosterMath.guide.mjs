import assert from 'node:assert/strict';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/');
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
  try {
    const page = await browser.newPage({
      viewport:{width:390, height:844}, hasTouch:true, isMobile:true, serviceWorkers:'block',
    });
    page.setDefaultTimeout(13000);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.addInitScript(() => {
      const clips = window.guideClips = [];
      if (!window.AudioBufferSourceNode) {
        const play = HTMLMediaElement.prototype.play, pause = HTMLMediaElement.prototype.pause;
        HTMLMediaElement.prototype.play = async function() {
          await play.call(this);
          if (this.src.includes('/audio/guide/')) clips.push(this.duration);
        };
        HTMLMediaElement.prototype.pause = function() {
          if (this.src.includes('/audio/guide/')) clips.push('stopped');
          return pause.call(this);
        };
        return;
      }
      const {start, stop} = AudioBufferSourceNode.prototype;
      AudioBufferSourceNode.prototype.start = function(...args) {
        if (this.buffer?.duration > 2 && !this.loop) clips.push(this.buffer.duration);
        return start.apply(this,args);
      };
      AudioBufferSourceNode.prototype.stop = function(...args) {
        if (this.buffer?.duration > 2 && !this.loop) clips.push('stopped');
        return stop.apply(this,args);
      };
    });
    const state = () => page.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
    const step = id => page.locator('#guide[open][data-lesson="'+id+'"]').waitFor();
    const tap = selector => page.locator(selector).tap();
    const press = id => tap('#guide [data-practice="'+id+'"]:not(.practice-picture)');
    const next = () => press('next');
    const act = id => tap('[data-act="'+id+'"]:visible');
    const fits = async () => {
      const layout = await page.evaluate(() => {
        const tour = document.querySelector('#guide');
        const rect = tour.getBoundingClientRect();
        return {
          width:tour.scrollWidth - tour.clientWidth, screen:document.documentElement.scrollWidth - innerWidth,
          clipped:rect.left < -1 || rect.right > innerWidth+1 || rect.top < -1 || rect.bottom > innerHeight+1,
        };
      });
      assert.ok(!layout.clipped && layout.width < 2 && layout.screen < 2, JSON.stringify(layout));
    };
    await page.goto(url.href);
    await page.locator('.guide-invite').waitFor();
    const saved = await state();
    await act('guide');
    await step('play');
    await page.waitForFunction(() => window.guideClips[0] > 7);
    await press('repeat');
    await page.waitForFunction(() => window.guideClips[2] > 7);
    await press('voice');
    assert.equal(await page.evaluate(() => window.guideClips.at(-1)), 'stopped');
    for (const [width,height] of [[320,568],[393,852],[844,390],[768,1024],[1024,768],[1440,900],[390,844]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
      await fits();
    }
    await next();
    await step('math');
    await page.reload();
    await act('guide');
    await step('math');
    assert.equal(await page.locator('[data-practice=voice]').getAttribute('aria-pressed'), 'false');
    await press('back');
    await step('play');
    await tap('.practice-picture');
    for (const id of ['math','leo','path']) {
      await step(id);
      await next();
    }
    await step('sum');
    assert.match(await page.locator('.guide-copy').innerText(), /4 out of 5 right in 50 seconds/);
    await tap('[data-answer="4"]');
    await step('sum');
    assert.match(await page.locator('.guide-actions').innerText(), /Try again/);
    await tap('[data-answer="5"]');
    await step('combo');
    await next();
    await step('jobs');
    await page.locator('#guide img.jobs-art').evaluate(img => img.decode());
    await next();
    await step('reward');
    assert.match(await page.locator('#guide .sign').innerText(), /5 sums/);
    await next();
    await step('ball');
    await tap('[data-practice-ball=purple]');
    for (const lesson of ['open-job','tear']) {
      await step(lesson);
      assert.equal(await page.locator('#guide .desk-package').getAttribute('data-pack-set'), 'swsh7');
      if (lesson !== 'tear') await next();
    }
    const swipe = async () => {
      const box = await page.locator('.practice-picture').boundingBox();
      await page.mouse.move(box.x+90, box.y+40);
      await page.mouse.down();
      await page.mouse.move(box.x+220, box.y+40, {steps:4});
      await page.mouse.up();
    };
    await swipe();
    await step('flip');
    await next();
    await step('binder');
    await swipe();
    for (const id of ['star','dex','shop']) {
      await step(id);
      await next();
    }
    await step('place');
    const lamp = page.locator('[data-practice=drag]');
    const box = await lamp.boundingBox();
    await page.mouse.move(box.x+18, box.y+28);
    await page.mouse.down();
    await page.mouse.move(box.x+165, box.y+41, {steps:5});
    await page.mouse.up();
    const moved = await lamp.boundingBox();
    assert.ok(moved.x > box.x + 100);
    await lamp.press('ArrowLeft');
    assert.ok((await lamp.boundingBox()).x < moved.x);
    await next();
    await step('luck');
    assert.match(await page.locator('.guide-copy').innerText(), /Pikachu display adds \+3% Luck/);
    await next();
    await step('ready');
    await next();
    for (const id of ['subject/math','gym-map/0','gym-level/1']) {
      await page.locator('.guide-target').waitFor();
      await act(id);
    }
    await page.locator('#dialog[open]').waitFor();
    assert.deepEqual(await state(), saved, 'practice and the invitation must never spend or award anything');
    await act('confirm');
    await page.locator('.run-board').waitFor();
    assert.equal((await state()).journey.run.gymLevel,1);
    await act('hold');
    await page.getByRole('button',{name:'Save & go home'}).tap();
    await page.locator('collector-desk').waitFor();
    assert.equal(await page.locator('.guide-invite').count(),0);
    await act('settings');
    await act('guide');
    await step('play');
    await tap('[data-chapter="15"]');
    await step('shop');
    await press('skip');
    assert.equal(await page.locator('dialog[open]').count(),0);
    assert.equal((await state()).journey.run.gymLevel,1);
    assert.deepEqual(errors,[]);
    console.log(engine.name(), 'all lessons, sizes, retry, resume, drag, swipe, real level start, replay and save isolation passed');
    await page.close();
    await checkHostVoice(browser);
  } finally {
    await browser.close();
  }
}

async function checkHostVoice(browser) {
  const parent = await browser.newPage({serviceWorkers:'block'});
  const issues = [];
  parent.setDefaultTimeout(12000);
  parent.on('pageerror', e => issues.push(e.message));
  const wrapper = new URL('guide-host.html', url.origin).href;
  await parent.route('**/audio/guide/*.mp3', r => r.abort());
  await parent.route(wrapper, r => r.fulfill({contentType:'text/html',
    body:'<iframe width="380" height="720" src="'+url.href+'"></iframe>'}));
  // WebKit's native media player bypasses Playwright network routes. Simulate a
  // missing guide file there too, after verifying real MP3 playback above.
  await parent.addInitScript(() => {
    const calls = window.readings = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function() {
      if (this.src.includes('/audio/guide/')) return Promise.reject(new Error('Missing clip'));
      return play.call(this);
    };
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value:class { constructor(text) { this.text = text; } },
    });
    Object.defineProperty(window, 'speechSynthesis', {value:{
      getVoices:() => [],
      speak:line => calls.push(line.text),
      cancel:() => calls.push('cancel'),
    }});
  });
  await parent.goto(wrapper);
  const frame = parent.frames().find(f => f.url() === url.href);
  const send = (type, data) => parent.evaluate(msg =>
    document.querySelector('iframe').contentWindow.postMessage(msg,location.origin),{type,...data});
  const last = () => frame.evaluate(() => window.readings.at(-1));
  const press = id => frame.locator('#guide [data-practice="'+id+'"]:not(.practice-picture)').click();
  await frame.locator('.guide-invite').waitFor();
  assert.equal(await last(),undefined);
  await frame.locator('[data-act=guide]').click();
  await frame.waitForFunction(() => window.readings.length > 0);
  assert.match(await last(),/teammate/);
  await press('next');
  await frame.waitForFunction(() => window.readings.length === 3);
  assert.deepEqual(await frame.evaluate(() => window.readings.slice(1)),['cancel','Pick the Math Gym. The other gyms are coming soon!']);
  await send('APP_SOUND_SETTINGS_UPDATE',{payload:{muted:true}});
  await frame.waitForFunction(() => window.readings.at(-1) === 'cancel');
  await press('next');
  assert.equal(await last(),'cancel');
  assert.match(await frame.locator('.guide-message').innerText(),/muted/);
  await send('APP_SOUND_SETTINGS_UPDATE',{payload:{muted:false}});
  await press('repeat');
  await frame.waitForFunction(() => window.readings.at(-1)?.includes('Master Leo'));
  assert.match(await last(),/Master Leo/);
  await send('LAHS_HOST_LIFECYCLE',{phase:'pause'});
  await frame.locator('.host-paused').waitFor();
  assert.equal(await last(),'cancel');
  await send('LAHS_HOST_LIFECYCLE',{phase:'resume'});
  await frame.locator('.host-paused').waitFor({state:'detached'});
  await press('repeat');
  await frame.waitForFunction(() => window.readings.at(-1)?.includes('Master Leo'));
  assert.match(await last(),/Master Leo/);
  await parent.keyboard.press('Escape');
  await frame.locator('#guide').waitFor({state:'hidden'});
  assert.equal(await last(),'cancel');
  assert.deepEqual(issues,[]);
  console.log(browser.browserType().name(), 'embedded speech controls, mute, pause and dismissal passed');
}
