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
    const page = await browser.newPage({hasTouch:true});
    await page.goto(url);
    await page.evaluate(async () => {
      const {earnStandalonePoints,zooWallet} = await import('./zoo/wallet.js');
      const {destinations,loadInventory} = await import('./zoo/exhibits.js');
      const {animals:catalog,maps} = await loadInventory();
      await earnStandalonePoints(2500);
      for (const item of catalog) {
        await earnStandalonePoints(10,item.id);
        const bought = await zooWallet('buy',item);
        if (!bought.accepted) continue;
        const copy = bought.copies.find(c => c.species === item.id);
        const [mapId] = destinations(item,bought.owned,maps);
        await zooWallet('place',item,{copyId:copy.key,mapId});
      }
      const item = catalog.find(animal => animal.id === 'moose');
      const herd = await zooWallet('buy',item,{quantity:3});
      for (const [number,mapId] of [[2,'map-birch'],[3,'home']]) {
        const copy = herd.copies.find(c => c.species === 'moose' && c.number === number);
        if (!(await zooWallet('place',item,{copyId:copy.key,mapId})).accepted) throw Error('Moose fixture placement failed');
      }
    });
    await page.locator('#menuReveal').click();
    await page.locator('#zooOpen').click();
    for (const [width,height] of sizes) {
      await page.setViewportSize({width,height});
      await page.getByRole('button',{name:'Zoo guide',exact:true}).click();
      const guide = page.getByRole('dialog',{name:'Earn your first points'});
      await guide.waitFor();
      const guideFits = await guide.evaluate(dialog => {
        const box = dialog.getBoundingClientRect();
        return box.left >= 0 && box.top >= 0 && box.right <= innerWidth + 1 &&
          box.bottom <= innerHeight + 1 && dialog.scrollWidth <= dialog.clientWidth + 1;
      });
      assert.ok(guideFits, 'Zoo guide fits '+engine+' '+width+'x'+height);
      await guide.getByRole('button',{name:'Close',exact:true}).click();
      await page.locator('.zoo-navigation [data-view=visit]').click();
      await page.locator('[data-habitat=Woodland]').click();
      await page.getByLabel('Choose an animal exhibit').selectOption({label:'Moose #1'});
      await page.getByRole('heading',{name:'Birch Hollow'}).waitFor();
      const actors = page.locator('.zoo-creature');
      const neighbors = ['Moose #1','Woodpecker #1','Moose #2'];
      assert.deepEqual(await actors.evaluateAll(nodes => nodes.map(n => n.getAttribute('aria-label'))),neighbors.map(n=>'Meet '+n));
      const pause = page.locator('[data-pause]');
      if (await pause.innerText() === 'Play motion') await pause.click();
      const starts = await actors.evaluateAll(nodes => nodes.map(n => parseFloat(n.style.left)));
      await page.waitForFunction(x => [...document.querySelectorAll('.zoo-creature')].every((n,i) => Math.abs(parseFloat(n.style.left)-x[i])>1),starts);
      await pause.click();
      for (const [i,name] of neighbors.entries()) {
        const actor = page.getByRole('button',{name:'Meet '+name, exact:true});
        await actor.tap();
        assert.equal(await page.locator('#zooFeatured').innerText(),name);
        assert.ok((await page.locator('#zooStatus').innerText()).startsWith(name+' '));
        assert.equal(await actor.getAttribute('data-reacting'),'true');
        if (i === 0) assert.equal(await actors.nth(1).getAttribute('data-reacting'),'false');
      }
      for (const target of [0,1]) {
        await page.locator('.habitat-stage').evaluate((stage, edge) => {
          const box = stage.getBoundingClientRect();
          stage.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:box.left+edge*box.width}));
        }, target);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const issues = await page.evaluate(() => {
          const rect = s => document.querySelector(s).getBoundingClientRect();
          const stage = rect('.habitat-stage');
          const visitor = rect('.zoo-boardwalk i'), boardwalk = rect('.zoo-boardwalk');
          const nav = rect('.zoo-navigation'), regions = rect('.zoo-habitats');
          const errors = [];
          if (document.documentElement.scrollWidth > innerWidth+1) errors.push('Page overflow');
          for (const node of document.querySelectorAll('.zoo-creature')) {
            const sprite = node.querySelector('span').getBoundingClientRect();
            if (sprite.left < stage.left-1 || sprite.right > stage.right+1 || sprite.top < stage.top-1 ||
                sprite.bottom > Math.min(visitor.top, boardwalk.top)+1) errors.push('Sprite cropped or obscured');
            const hit = document.elementFromPoint(sprite.x+sprite.width/2,sprite.y+sprite.height/2);
            if (!node.contains(hit)) errors.push('Animal tap target obscured');
          }
          if (Math.min(nav.right,regions.right)-Math.max(nav.left,regions.left)>1 &&
              Math.min(nav.bottom,regions.bottom)-Math.max(nav.top,regions.top)>1) errors.push('Navigation overlap');
          return errors;
        });
        assert.deepEqual(issues, [], engine+' '+width+'x'+height);
      }
      await page.locator('.zoo-navigation [data-view=inventory]').click();
      await page.locator('[data-remove-mode]').click();
      await page.locator('[data-remove]').first().click();
      const dialog = page.getByRole('dialog');
      const bounds = await dialog.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.y >= 0 && bounds.x+bounds.width <= width+1 && bounds.y+bounds.height <= height+1);
      await dialog.getByRole('button',{name:'Keep animal'}).click();
      assert.ok(await page.locator('.inventory-panel').evaluate(n=>n.clientHeight>42 && n.scrollWidth<=n.clientWidth+1));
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
