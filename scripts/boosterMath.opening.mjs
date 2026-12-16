import assert from 'node:assert/strict';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/');
const pulls = [
  ['001','common'], ['003','uncommon'], ['025','rare'],
  ['210','prism'], ['198','sun'], ['228','supernova'],
];
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      reducedMotion:'no-preference', serviceWorkers:'block',
    });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const act = async name => {
      await page.locator('[data-act="'+name+'"]').first().tap();
      await page.locator('#shell[aria-busy=false]').waitFor();
    };
    const read = () => page.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
    await page.goto(url.href);
    await page.locator('[data-piece=stash]').waitFor();
    await page.evaluate(async numbers => {
      const {transaction} = await import('./store.mjs');
      const {openSummon} = await import('./progress.mjs');
      const {setById} = await import('./library.mjs');
      const pool = [...setById.sv03.cards];
      await transaction(s => {
        s.summons = [{product:'booster',pack:'sv03',left:1}];
        openSummon(s,0,() => {
          const id = numbers.shift();
          const i = id ? pool.findIndex(c => c.num === id) : 0;
          if (i < 0) throw Error('Unknown card '+id);
          const roll = (i+.5)/pool.length;
          pool.splice(i,1);
          return roll;
        });
      });
    },pulls.map(([n])=>n));
    await page.reload();
    await page.locator('.tearable img').evaluate(img=>img.decode());
    const original = await read();
    const step = async (width,height) => {
      await page.setViewportSize({width,height});
      const layout = await page.locator('main').evaluate(el=>{
        const bounds = el.getBoundingClientRect();
        const button = el.querySelector('[data-act=all]').getBoundingClientRect();
        return el.scrollWidth<=el.clientWidth+1 && button.bottom<=bounds.bottom+1;
      });
      assert.ok(layout, 'Controls fit at '+width+'x'+height);
    };
    const sizes = [[320,568],[568,320],[393,852],[844,390],[1024,1366],[1366,1024],[1440,900],[390,844]];
    for (const dims of sizes) await step(...dims);
    const box = await page.locator('.tearable').boundingBox();
    const move = x => page.mouse.move(box.x+x*box.width,box.y+box.height*.1,{steps:4});
    await move(.1);
    await page.mouse.down();
    await move(.17);
    await page.mouse.up();
    assert.equal(await page.locator('.foil-strip').count(),0);
    assert.equal((await read()).reveal.phase,'opening');
    await move(.93);
    await page.mouse.down();
    await move(.33);
    await page.locator('.foil-strip').waitFor();
    assert.ok(await page.locator('.tearable .wrapper').evaluate(el=>el.style.clipPath.startsWith('polygon')));
    await page.mouse.up();
    await page.locator('.display-card .card-back').waitFor();
    for (const [num,kind] of pulls) {
      const before = await page.locator('.display-card').boundingBox();
      await act('flip');
      const stage = page.locator('.reveal-stage');
      assert.equal(await stage.getAttribute('data-finish'),kind);
      await stage.locator('canvas').waitFor();
      await stage.locator('canvas').waitFor({state:'detached'});
      assert.equal(await stage.locator('.card-back').count(),0);
      assert.ok((await page.locator('.pull').innerText()).includes('#'+num));
      const after = await page.locator('.display-card').boundingBox();
      assert.ok(Math.abs(after.height-before.height)<2, kind+' card should not jump');
      if (kind==='supernova') for (const dims of sizes) await step(...dims);
      await act('next-card');
    }
    await page.reload();
    await page.locator('.display-card .card-back').waitFor();
    assert.equal((await read()).reveal.index,pulls.length);
    await page.emulateMedia({reducedMotion:'reduce'});
    await act('flip');
    assert.equal(await page.locator('.reveal-stage canvas').count(),0);
    await act('all');
    assert.equal(await page.locator('.results .card-face').count(),10);
    const final = await read();
    assert.deepEqual(final.owned,original.owned);
    assert.deepEqual(final.summons,original.summons);
    assert.deepEqual(errors,[]);
    console.log(engine.name(),'foil drag, six finishes, rotation, resume and reduced motion passed');
  } finally {
    await browser.close();
  }
}
