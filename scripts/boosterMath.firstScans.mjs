// Exercise the import with unique test swatches. Never read personal photos or the live board.
import assert from 'node:assert/strict';
import { makePng } from './boosterMath.fixtures.mjs';
import { usePlayer } from './boosterMath.testProfile.mjs';
import { firstNumbers } from '../public/Games/BoosterMath/base-first.mjs';

const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root=process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/';
assert.match(root,/^http:\/\/(127\.0\.0\.1|localhost):\d+\/$/);
const files=firstNumbers.map(num=>({
  name:num.padStart(3,'0')+'.png',mimeType:'image/png',buffer:makePng(60,84,[30,Number(num),90]),
}));
for(const engine of [chromium,webkit]) {
  const browser=await engine.launch();
  try {
    const p=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,
      serviceWorkers:'block',reducedMotion:'reduce'});
    await usePlayer(p);
    await p.routeWebSocket('**/*',()=>{});
    await p.route(/^https?:\/\/(?!(127\.0\.0\.1|localhost):\d+\/)/,route=>route.abort());
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.setDefaultTimeout(15000);
    async function openScans() {
      await p.tap('[data-act=prints]');
      await p.tap('[data-act="browse-pack/base1st"]');
      await p.tap('[data-options]');
      await p.tap('.print-help summary');
      await p.locator('[data-first-batch]').scrollIntoViewIfNeeded();
    }
    await p.goto(root+'Games/BoosterMath/index.html');
    await openScans();
    assert.equal(await p.locator('[data-first-count]').textContent(),'0 of 102 scans');
    for(const [width,height] of [[320,480],[844,390],[1024,1366],[1440,900],[390,844]]) {
      await p.setViewportSize({width,height});
      await p.waitForFunction(w=>innerWidth===w,width);
      assert.ok(await p.locator('[data-first-tools]').evaluate(el=>el.scrollWidth<=el.clientWidth+1 &&
        document.documentElement.scrollWidth<=innerWidth+1));
    }
    if(process.env.BOOSTER_QA)await p.screenshot({path:process.env.BOOSTER_QA+'/scans-'+engine.name()+'.png'});
    const input=p.locator('[data-first-input]');
    await input.setInputFiles([files[3],{...files[3],name:'4.png'},{...files[0],name:'base1-1.png'}]);
    await p.locator('.folder-review h2').filter({hasText:'0 matched'}).waitFor();
    await p.click('.folder-review [data-cancel]');
    await input.setInputFiles(files);
    await p.locator('.folder-review h2').filter({hasText:'102 matched'}).waitFor();
    await p.click('.folder-review [data-save]');
    await p.locator('[data-first-count]').filter({hasText:'102 of 102 scans'}).waitFor({timeout:60000});
    await p.reload();
    await openScans();
    assert.equal(await p.locator('[data-first-count]').textContent(),'102 of 102 scans');
    await p.tap('[data-options]');
    const ids=[];
    for(let i=0;i<5;i++) {
      const tiles=p.locator('[data-entry] local-photo');
      ids.push(...await tiles.evaluateAll(els=>els.map(el=>el.dataset.id)));
      if(i<4)await p.tap('.print-tools [data-step="1"]');
    }
    assert.deepEqual(ids,firstNumbers.map(n=>'base1st-'+n));
    await p.click('[data-entry="base1st-102"]');
    await p.waitForFunction(()=>document.querySelector('.print-detail local-photo[data-size=full] img')?.naturalWidth===60);
    // Simulate an installed scan for the same number as a private override.
    await p.route('**/test-scan.png',r=>r.fulfill({contentType:'image/png',body:makePng(100,140)}));
    await p.route('**/missing-thumb.png',r=>r.fulfill({status:404,body:''}));
    const publicOnly=await p.evaluate(async()=>{
      const {cardById,bundledAssets}=await import('./library.mjs');
      const {cardFace}=await import('./collectibles.mjs');
      const publicFace=id=>cardFace(cardById[id],false,false,{catalogOnly:true});
      const hidden=publicFace('base1st-4');
      bundledAssets.set('base1st-4',[{kind:'card',file:'test-scan.png',thumb:'missing-thumb.png'}]);
      const fixture=document.createElement('div');
      fixture.id='public-scan';
      fixture.innerHTML=publicFace('base1st-4');
      document.querySelector('.print-detail').prepend(fixture);
      return !hidden.includes('local-photo') && !publicFace('base1-4').includes('local-photo');
    });
    assert.ok(publicOnly);
    await p.waitForFunction(()=>document.querySelector('#public-scan local-photo img')?.naturalWidth===100);
    assert.deepEqual(errors,[]);
    console.log(engine.name(),'PASS 102 scans, duplicate and wrong set rejection, reload, detail, private override isolation and thumbnail recovery');
  } finally {await browser.close()}
}
