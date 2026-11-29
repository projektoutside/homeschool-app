// Run against a local preview. This test creates and closes an isolated browser profile.
const assert = require('node:assert/strict');
const { chromium, webkit } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const url = process.argv[2];
if (!url || !['localhost','127.0.0.1','[::1]'].includes(new URL(url).hostname)) {
  throw Error('Pass the full local Animal Champion URL.');
}
const engine = process.argv[3] || 'chromium';
const sizes = engine === 'webkit'
  ? [[390,844], [844,390], [820,1180], [1024,768]]
  : [[280,653], [320,568], [360,740], [640,360], [412,915], [768,1024], [1024,600],
     [1280,800], [1920,1080], [3440,1440], [3840,2160], [456,782]];

async function main() {
  const browser = await (engine === 'webkit' ? webkit : chromium).launch(
    engine === 'chromium' && process.env.CHROME_CHANNEL ? {channel:process.env.CHROME_CHANNEL} : {});
  try {
    const page = await browser.newPage();
    await page.goto(url);
    await page.evaluate(async () => {
      const {earnStandalonePoints,zooWallet} = await import('./zoo/wallet.js');
      const catalog = await (await fetch('./zoo/catalog.json')).json();
      await earnStandalonePoints(2500);
      for (const item of catalog) {
        await earnStandalonePoints(10,item.id);
        await zooWallet('buy', item);
      }
    });
    await page.locator('#menuReveal').click();
    await page.locator('#zooOpen').click();
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await page.locator('.zoo-navigation [data-view=visit]').click();
      await page.locator('[data-habitat=Woodland]').click();
      await page.locator('select').selectOption('moose');
      await page.locator('.zoo-creature').dispatchEvent('click');
      const pause = page.locator('[data-pause]');
      if (await pause.innerText() === 'Pause motion') await pause.click();
      for (const target of [0,1]) {
        await page.locator('.habitat-stage').evaluate((stage, edge) => {
          const box = stage.getBoundingClientRect();
          stage.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:box.left+edge*box.width}));
        }, target);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const issues = await page.evaluate(() => {
          const rect = s => document.querySelector(s).getBoundingClientRect();
          const stage = rect('.habitat-stage'), sprite = rect('.zoo-creature span');
          const visitor = rect('.zoo-boardwalk i'), boardwalk = rect('.zoo-boardwalk');
          const nav = rect('.zoo-navigation'), regions = rect('.zoo-habitats');
          const errors = [];
          if (document.documentElement.scrollWidth > innerWidth+1) errors.push('Page overflow');
          if (sprite.left < stage.left-1 || sprite.right > stage.right+1 || sprite.top < stage.top-1 ||
              sprite.bottom > Math.min(visitor.top, boardwalk.top)+1) errors.push('Sprite cropped or obscured');
          if (Math.min(nav.right,regions.right)-Math.max(nav.left,regions.left)>1 &&
              Math.min(nav.bottom,regions.bottom)-Math.max(nav.top,regions.top)>1) errors.push('Navigation overlap');
          return errors;
        });
        assert.deepEqual(issues, [], engine+' '+width+'x'+height);
      }
      await page.locator('.zoo-navigation [data-view=maps]').click();
      await page.locator('[data-habitat=Coast]').click();
      await page.locator('.map-card:has-text("Aurora Sound")').scrollIntoViewIfNeeded();
      assert.ok(await page.locator('.zoo-market').evaluate(n => n.scrollWidth <= n.clientWidth+1));
    }
    console.log(engine+' passed '+sizes.length+' display layouts.');
  } finally {
    await browser.close();
  }
}
main().catch(error => {console.error(error); process.exitCode=1;});
