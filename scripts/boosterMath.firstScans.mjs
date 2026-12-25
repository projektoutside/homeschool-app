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
    async function checkPages(preview, installed = false) {
      const rows=[];
      for(let i=0;i<5;i++) {
        const tiles=p.locator('[data-entry]');
        if (installed) {
          await p.waitForFunction(()=>[...document.querySelectorAll('[data-entry]')].every(tile=>tile.querySelector('local-photo img')));
          const decoded=await tiles.evaluateAll(tiles=>Promise.all(tiles.map(async tile=>{
            const img=tile.querySelector('local-photo img');
            img.loading='eager';
            await img.decode();
            const n=tile.dataset.entry.split('-')[1];
            return img.naturalWidth>0 && img.src.endsWith('/base1st/'+n+'.thumb.webp');
          })));
          assert.ok(decoded.every(Boolean),'the grid loads a matching thumbnail per print');
        }
        rows.push(...await tiles.evaluateAll(els=>els.map(el=>[
          el.dataset.entry,el.querySelector('card-market').dataset.card,
          el.querySelector('local-photo')?.dataset.id,!!el.querySelector('.edition-ribbon')
        ])));
        if(i<4)await p.tap('.print-tools [data-step="1"]');
      }
      assert.deepEqual(rows,firstNumbers.map(n=>['base1st-'+n,'base1st-'+n,(preview?'base1-':'base1st-')+n,preview]));
    }
    const start=root+'Games/BoosterMath/index.html';
    await p.goto(start);
    await openScans();
    const count=await p.locator('[data-first-count]').textContent();
    if (count!=='0 of 102 scans') {
      assert.equal(count,'102 of 102 scans');
      await p.tap('[data-options]');
      await checkPages(false,true);
      await p.click('[data-entry="base1st-102"]');
      await p.waitForFunction(()=>{
        const img=document.querySelector('.gallery-dialog local-photo[data-size=full] img');
        return img?.complete && img.naturalWidth>0 && img.src.endsWith('/base1st/102.jpg');
      });
      await p.locator('.gallery-dialog [data-close]').click();
      console.log(engine.name(),'PASS bundled 102 scans, matching thumbnails, price IDs and full view');
    }
    // Exercise the import fallback independently of which scans ship with the game.
    await p.route('**/asset-library.json',route=>route.fulfill({json:{version:2,assets:[]}}));
    await p.reload();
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
    await p.locator('[data-base-input]').setInputFiles(files);
    await p.locator('.folder-review h2').filter({hasText:'102 matched'}).waitFor();
    assert.match(await p.locator('.folder-review').innerText(),/regular Base Set/);
    await p.click('.folder-review [data-save]');
    await p.locator('[data-previews]').filter({hasText:'102 previews'}).waitFor({timeout:60000});
    await p.reload();
    await openScans();
    assert.equal(await p.locator('[data-first-count]').textContent(),'0 of 102 scans');
    await p.tap('[data-options]');
    const pack=await p.evaluate(async()=>{
      const {photoIds}=await import('./library.mjs');
      const {fresh,openSummon}=await import('./progress.mjs');
      const {buyReward}=await import('./vault.mjs');
      const {screen}=await import('./ui.mjs');
      const s=fresh();
      s.journey.points=15000;
      s.owned['base1-4']={count:3,date:'2026-12-20'};
      buyReward(s,'base1st');
      const deal=[43,44,45,4,46,47,23,24,25,26].map(n=>'base1st-'+n);
      openSummon(s,0,()=>.5,photoIds,undefined,deal);
      Object.assign(s.reveal,{phase:'reveal',flipped:true,index:3});
      const root=document.createElement('template');
      root.innerHTML=screen(s,{page:'reveal'});
      const pull=root.content.querySelector('.display-card local-photo')?.dataset.id;
      const price=root.content.querySelector('.pull card-market')?.dataset.card;
      s.reveal.phase='results';
      root.innerHTML=screen(s,{page:'reveal'});
      return {pull,price,labels:root.content.querySelectorAll('.result-slot .edition-ribbon').length,
        counts:['base1-4','base1st-4'].map(id=>s.owned[id]?.count),scanned:photoIds.has('base1st-4')};
    });
    assert.deepEqual(pack,{pull:'base1-4',price:'base1st-4',labels:10,counts:[3,1],scanned:false});
    await p.click('[data-entry="base1st-4"]');
    const viewer=p.locator('.gallery-dialog');
    await viewer.locator('local-photo[data-id="base1-4"] img').waitFor();
    await viewer.locator('card-market[data-card="base1st-4"] .quote-row').filter({hasText:'1st Edition'}).waitFor();
    assert.equal(await viewer.locator('[data-remove]').count(),0);
    assert.ok(await viewer.locator('.viewer-art').isEnabled());
    await viewer.locator('.viewer-art').tap();
    for(const [width,height] of [[393,852],[844,390],[1024,1366],[1366,1024],[1440,900],[390,844]]) {
      await p.setViewportSize({width,height});
      await p.waitForFunction(w=>innerWidth===w,width);
      assert.ok(await viewer.locator('.edition-ribbon').evaluate(b=>{
        const r=b.getBoundingClientRect(),c=b.closest('.card-face').getBoundingClientRect();
        return r.width>0 && r.height>0 && r.left>=c.left-1 && r.right<=c.right+1 &&
          r.top>=c.top && r.bottom<=c.bottom && document.documentElement.scrollWidth<=innerWidth+1;
      }));
    }
    if(process.env.BOOSTER_QA)await p.screenshot({path:process.env.BOOSTER_QA+'/edition-'+engine.name()+'.png'});
    await viewer.locator('[data-close]').click();
    await checkPages(true);
    await p.reload();
    await openScans();
    await input.setInputFiles(files);
    await p.locator('.folder-review h2').filter({hasText:'102 matched'}).waitFor();
    await p.click('.folder-review [data-save]');
    await p.locator('[data-first-count]').filter({hasText:'102 of 102 scans'}).waitFor({timeout:60000});
    await p.reload();
    await openScans();
    assert.equal(await p.locator('[data-first-count]').textContent(),'102 of 102 scans');
    await p.tap('[data-options]');
    await checkPages(false);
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
      bundledAssets.set('base1-4',[{kind:'card',file:'test-scan.png'}]);
      const preview=publicFace('base1st-4');
      bundledAssets.set('base1st-4',[{kind:'card',file:'test-scan.png',thumb:'missing-thumb.png'}]);
      const fixture=document.createElement('div');
      fixture.id='public-scan';
      fixture.innerHTML=preview+publicFace('base1st-4');
      document.querySelector('.print-detail').prepend(fixture);
      return !hidden.includes('local-photo') && preview.includes('data-bundled-only') &&
        preview.includes('edition-ribbon') && !publicFace('base1st-4').includes('edition-ribbon') &&
        !publicFace('base1-4').includes('edition-ribbon');
    });
    assert.ok(publicOnly);
    await p.waitForFunction(()=>[...document.querySelectorAll('#public-scan local-photo img')].filter(img=>img.naturalWidth===100).length===2);
    assert.deepEqual(errors,[]);
    console.log(engine.name(),'PASS 102 labeled previews, separate price IDs, exact scan priority, duplicate and wrong set rejection, reload, zoom, photo privacy and thumbnail recovery');
  } finally {await browser.close()}
}
