import { usePlayer } from './boosterMath.testProfile.mjs';
import assert from 'node:assert/strict';
import { question } from '../public/Games/BoosterMath/math.mjs';
import { guideNumbers } from '../public/Games/BoosterMath/visual-guide.mjs';
const {chromium, webkit} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/');
const sizes = [[320,568],[393,852],[390,844],[568,320],[844,390],[768,1024],[1024,1366],[1366,1024],[1440,900]];

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
  try {
    const p = await browser.newPage({hasTouch:true, isMobile:true, serviceWorkers:'block',
      viewport:{width:384, height:824}, reducedMotion:engine===webkit ? 'reduce' : 'no-preference'});
    await usePlayer(p);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    p.setDefaultTimeout(8000);
    const tap = i => p.locator('[data-digit="'+i+'"]').tap();
    const guide = p.locator('[data-guide]');
    const positions = () => p.locator('.round-head,.round-art,.equation,.answer,.round-tools,.guide-toggle')
      .evaluateAll(items => items.map(item => item.getBoundingClientRect().toJSON()));
    const raised = () => p.locator('.digit[aria-pressed=true]').count();
    const read = () => p.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
    await p.goto(url.href);
    await p.locator('collector-desk').waitFor();
    async function sample(mode, a, b, job = true, grade = 1) {
      const offer = {mode, grade, difficulty:2, goal:10, pack:'sv03'};
      let seed = 0;
      while (seed < 100000) {
        const q = question(mode, job ? 0 : 1, seed, false, job ? offer : undefined);
        const [x,y] = guideNumbers(q);
        if (x === a && y === b) break;
        seed++;
      }
      assert.ok(seed < 100000);
      await p.evaluate(async ({offer,seed,job}) => {
        const {transaction} = await import('./store.mjs');
        const {acceptJob,start} = await import('./progress.mjs');
        const {newBoard} = await import('./jobs.mjs');
        await transaction(s => {
          s.session = null;
          s.settings.autoAdvance = false;
          if (job) {
            const now=Date.now();
            s.settings.jobs=newBoard(now);
            const item = s.settings.jobs.offers.find(entry => !entry.hot);
            Object.assign(item,offer,{expires:now+60000});
            if (!acceptJob(s,item.id,now)) throw Error('Unable to start the sample job');
          } else start(s,{mode:offer.mode,depth:1,style:'practice',pack:offer.pack});
          s.session.seed = seed;
        });
      },{offer,seed,job});
      await p.reload();
      await p.locator('.equation').waitFor();
    }

    async function checkLayout() {
      for (const [width,height] of sizes) {
        await p.setViewportSize({width,height});
        await p.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
        const issues = await p.evaluate(() => {
          const controls = document.querySelectorAll('.digit,.guide-reset,.answer,.guide-toggle,[data-group],.lesson-step');
          const main = document.querySelector('main');
          return [...controls].filter(el => {
            const r = el.getBoundingClientRect();
            return r.width < 24 || r.height < 24 || r.bottom > main.getBoundingClientRect().bottom + 1 ||
              !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          }).map(el => el.outerHTML.slice(0,120));
        });
        assert.deepEqual(issues, [], engine.name()+' '+width+'x'+height);
        const open = await positions();
        const box = await guide.boundingBox();
        const sameSpot = () => p.touchscreen.tap(box.x + box.width/2, box.y + 6);
        await sameSpot();
        assert.deepEqual(await positions(),open,'closing the guide must not move the answers');
        await sameSpot();
        assert.deepEqual(await positions(),open,'a second tap must reopen the guide');
        assert.equal(await guide.getAttribute('aria-expanded'),'true');
      }
      await p.setViewportSize({width:390,height:844});
    }
    await sample('sub',7,3);
    const before = await read();
    await p.evaluate(() => document.fonts.ready);
    const initial = await positions();
    await guide.tap();
    assert.deepEqual(await positions(),initial);
    assert.equal(await raised(),7);
    assert.equal(await p.locator('.digit:disabled').count(),3);
    await checkLayout();
    await tap(4);
    await tap(6);
    await tap(1);
    assert.equal(await raised(),4);
    assert.equal(await p.locator('.digit:enabled').count(),3);
    assert.equal(await p.locator('.finger-progress .filled').count(),3);
    assert.equal((await p.locator('.visual-guide').innerText()).trim(),'');
    assert.doesNotMatch(await p.locator('.visual-guide').ariaSnapshot(),/[0-9=]/);
    await tap(6);
    assert.equal(await raised(),5);
    await p.locator('.guide-reset').tap();
    assert.equal(await raised(),7);
    await p.locator('[data-digit="2"]').press('Space');
    assert.equal(await raised(),6);
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('.visual-guide').count(),0);
    assert.equal(await p.locator('.job-chain').isVisible(),true);
    const after = await read();
    assert.equal(after.revision,before.revision);
    assert.deepEqual(after.session,before.session);
    assert.deepEqual(after.journey.energy,before.journey.energy);
    await guide.tap();
    const placement = () => p.locator('.round-art,.equation,.round-tools').evaluateAll(nodes =>
      nodes.map(node => node.getBoundingClientRect().toJSON()));
    const startBox = await placement();
    await p.locator('[data-act=hint]').tap();
    await p.locator('dialog [value=close]').tap();
    assert.deepEqual(await placement(),startBox);
    await p.locator('.answer').getByText('4',{exact:true}).tap();
    await p.locator('.success').waitFor();
    assert.deepEqual(await placement(),startBox,'keep the reward still during feedback');
    assert.equal(await p.locator('.visual-guide').count(),0);
    assert.equal((await read()).session.done,1);
    assert.match(await p.locator('.success').textContent(), /Correct! The answer is 4/);
    assert.equal(await p.locator('[data-act^="advance/"]').count(),0);
    await p.locator('.answers').waitFor();
    assert.equal(await p.locator('.visual-guide').count(),0);
    assert.deepEqual(await placement(),startBox,'keep the same slots on the next question');

    await sample('add',3,7);
    await guide.tap();
    assert.equal(await raised(),3);
    for (const i of [0,4,5,6,7,8,9]) await tap(i);
    assert.equal(await raised(),10);
    await sample('sub',10,10);
    await guide.tap();
    for (let i=0; i<10; i++) await tap(i);
    assert.equal(await raised(),0);
    await sample('add',7,4,false);
    await guide.tap();
    assert.equal(await p.locator('.digit').count(),0);
    for (let i=0; i<4; i++) await p.locator('.lesson-step').tap();
    assert.equal(await p.locator('.counted .place-blocks .lit').count(),2);
    assert.equal((await p.locator('.visual-guide').innerText()).trim(),'');
    assert.deepEqual(errors,[]);
    for (const [kind, a, groups, each] of [['mul',3,3,4], ['div',12,3,4], ['mul',20,20,20], ['div',400,20,20]]) {
      const multiply = kind === 'mul';
      await sample(kind, a, multiply ? each : groups, true, groups === 20 ? 6 : 3);
      const unchanged = await read();
      const chain = p.locator('.job-chain');
      assert.equal(await chain.isVisible(),true);
      assert.equal(await p.locator('.visual-guide').count(),0);
      await guide.tap();
      assert.equal(await chain.isVisible(),false);
      assert.equal(await p.locator('.round-art .basket').count(),groups);
      await checkLayout();
      const step = p.locator('.lesson-step');
      const group = i => p.locator('[data-group="'+i+'"]');
      if (multiply) {
        await group(0).press('Space');
        assert.equal(await group(0).getAttribute('aria-pressed'),'true');
        await group(0).tap();
        assert.equal(await group(0).getAttribute('aria-pressed'),'false');
      } else {
        await step.tap();
        assert.equal(await p.locator('.fruit .apple').count(),groups);
        await p.locator('.guide-reset').tap();
        assert.equal(await p.locator('.fruit .apple').count(),0);
      }
      await guide.tap();
      assert.equal(await chain.isVisible(),true);
      await guide.tap();
      for (let n=1; n <= (multiply ? groups : each); n++) {
        if (multiply) {
          await group(n-1).tap();
          assert.equal(await p.locator('[data-group][aria-pressed=true]').count(),n);
        } else {
          await step.tap();
          assert.equal(await p.locator('.fruit .apple').count(),n*groups);
          if (a<=24) assert.equal(await p.locator('.apple-pile .apple').count(),a-n*groups);
        }
        assert.equal((await p.locator('.visual-guide').innerText()).trim(),'');
      }
      assert.equal(await p.locator('.counted').count(),1);
      assert.deepEqual((await read()).session,unchanged.session);
      assert.equal((await read()).revision,unchanged.revision);
      await p.locator('.answer').getByText(String(multiply ? a*each : each),{exact:true}).tap();
      await p.locator('.success').waitFor();
      assert.equal(await chain.isVisible(),true);
      assert.equal(await guide.count(),0);
      assert.equal((await read()).session.done,1);
      await guide.waitFor();
      assert.equal(await p.locator('.visual-guide').count(),0);
    }
    assert.deepEqual(errors,[]);
    console.log(engine.name(), 'hands, jumps, apple groups, sharing, layout and pack return passed');
  } finally {
    await browser.close();
  }
}
