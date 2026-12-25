// Exercise the real opening buttons with a private on-device save and no league writes.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { usePlayer } from './boosterMath.testProfile.mjs';
import { boosterSets } from '../public/Games/BoosterMath/catalog.mjs';
import { setById } from '../public/Games/BoosterMath/library.mjs';
import { cardImageUrls } from '../public/Games/BoosterMath/tcgdex.mjs';
import { firstId } from '../public/Games/BoosterMath/base-first.mjs';

const {chromium, webkit} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/');
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
  try {
    const p = await browser.newPage({hasTouch:true, isMobile:true, viewport:{width:390,height:844},
      reducedMotion:'reduce', serviceWorkers:'block'});
    await usePlayer(p);
    p.setDefaultTimeout(15000);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    await p.routeWebSocket('**/*', () => {});
    await p.route('**/*', r => r.request().method() === 'GET' &&
      (r.request().url().startsWith(url.href) || r.request().url().startsWith('https://assets.tcgdex.net/'))
      ? r.continue() : r.abort());
    const shot = async name => {
      if (process.env.BOOSTER_QA) await p.screenshot({path:join(process.env.BOOSTER_QA, engine.name()+'-'+name+'.png')});
    };
    const idle = () => p.locator('#shell:not([aria-busy=true])').waitFor();
    const act = async key => {
      await p.locator('[data-act="'+key+'"]:visible').first().tap();
      await idle();
    };
    const read = () => p.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
    const results = async pack => {
      const grid = p.locator('.results');
      await grid.waitFor();
      assert.equal(await grid.getAttribute('data-series'), pack);
      assert.equal(await p.locator('.pack-board h1').textContent(), setById[pack].name);
      if (pack === firstId) await p.waitForFunction(() =>
        [...document.querySelectorAll('.result-slot')].every(s=>s.querySelector('local-photo img')?.naturalWidth));
      const cards = await grid.locator('.result-slot').evaluateAll(slots => slots.map(s => {
        const photo = s.querySelector('local-photo,catalog-photo');
        return [s.dataset.id, photo?.dataset.id, photo?.querySelector('img')?.src];
      }));
      assert(cards.length);
      for (const [id, photo, src] of cards) {
        assert(setById[pack].cards.some(c => c.id === id), id+' in '+pack);
        assert.equal(photo,id);
        if (pack === firstId) assert(src?.includes('/base1st/'+id.split('-')[1]+'.'));
        else if (src) assert([cardImageUrls(id).low, cardImageUrls(id).high].includes(src),src);
      }
      return cards.map(([id]) => id);
    };
    const finish = async pack => {
      const s = await read();
      assert.equal(s.reveal.pack, pack);
      assert.equal(await p.locator('.opening').getAttribute('data-series'),pack);
      await act('all');
      assert.deepEqual(await results(pack), s.reveal.items.map(i=>i.id));
    };
    await p.goto(url.href);
    await p.locator('[data-piece=jobs]').first().waitFor();
    await p.evaluate(async packs => {
      const {transaction} = await import('./store.mjs');
      const {openSummon} = await import('./progress.mjs');
      await transaction(s => {
        s.summons = packs.map(pack => ({pack,product:'booster',left:1}));
        s.summons.unshift({pack:'base1st',product:'booster',left:4,granted:4});
        s.summons[1].left = 4;
        openSummon(s,0,()=>.2);
      });
    }, boosterSets.filter(pack=>pack!==firstId));
    await p.reload();
    await p.locator('.opening').waitFor();
    const before = await read();
    await act('my-binder/packs');
    await act('open-summon/1');
    assert.match(await p.locator('.previous-pack').textContent(),/1st Edition/);
    await p.waitForFunction(()=>document.querySelector('#dialog .pack-preview img')?.naturalWidth>0);
    await shot('switch');
    await p.locator('#dialog [value=close]').tap();
    assert.deepEqual((await read()).reveal,before.reveal);
    await act('open-summon/1');
    await act('confirm');
    await finish('sv03');
    const after = await read();
    assert.equal(after.summons[0].left,3);
    for (const id of Object.keys(before.owned)) assert.deepEqual(after.owned[id],before.owned[id]);
    await act('results-album');
    const pulls = () => p.locator('#grid .album-card').evaluateAll(els=>els.map(el=>el.dataset.act.slice(5)));
    assert.deepEqual(await pulls(),after.reveal.items.filter(i=>!i.tossed).map(i=>i.id));
    assert.equal(await p.locator('.sell-all,.sell-matches').count(),0);
    await act('binder-tab/all');
    assert((await pulls()).some(id=>id.startsWith(firstId+'-')));
    await act('binder-tab/packs');
    for (const pack of boosterSets.filter(id=>id!=='sv03')) {
      const index = (await read()).summons.findIndex(r=>r.pack===pack);
      await act('open-summon/'+index);
      await act('confirm');
      await finish(pack);
      await act('results-packs');
    }
    await act('open-summon/1');
    await p.locator('#dialog .fast-stack').tap();
    await act('confirm');
    await results('sv03');
    assert.deepEqual((await read()).summons,[{pack:firstId,product:'booster',left:2,granted:2}]);
    await act('hits-home');
    await act('shop');
    await act('products');
    await act('preview-booster/sv03');
    await act('confirm');
    await act('confirm');
    await finish('sv03');
    await act('results-home');
    await p.locator('[data-act="summon/red"]:visible').first().tap();
    const award = p.locator('.summon-award');
    await award.waitFor();
    const pack = (await read()).summons[0].pack;
    assert.notEqual(pack,firstId);
    assert.equal(await award.locator('h2').textContent(),setById[pack].name);
    await award.locator('[value=open]').tap();
    await idle();
    await finish(pack);
    await act('results-home');
    await p.evaluate(async () => {
      await (await import('./store.mjs')).transaction(s=>{
        s.summons.unshift({pack:'sv03',product:'booster',left:2});
      });
    });
    await p.reload();
    await act('my-binder');
    await act('binder-tab/packs');
    await act('fast-open');
    await act('confirm');
    await results('sv03');
    await p.waitForFunction(()=>[...document.querySelectorAll('.results catalog-photo')].every(el=>el.querySelector('img')?.naturalWidth));
    await shot('mixed-start');
    const total = Number((await p.locator('.hit-pages span').innerText()).split('/')[1]);
    assert(total >= 2);
    for (let i=1; i<total; i++) {
      await act('hit-page/1');
      await results(firstId);
    }
    assert.equal((await read()).summons.length,0);
    for (const [width,height] of [[320,480],[393,852],[844,390],[1024,1366],[1366,1024],[1440,900]]) {
      await p.setViewportSize({width,height});
      await p.waitForFunction(([w,h])=>innerWidth===w && innerHeight===h,[width,height]);
      await shot('mixed-'+width);
      const bounds = await p.locator('.pack-board').evaluate(b=>({
        width:b.clientWidth, content:b.scrollWidth, bottom:b.querySelector('footer').getBoundingClientRect().bottom,
      }));
      assert(bounds.content<=bounds.width+1 && bounds.bottom<=height+1, 'fit at '+width+' '+JSON.stringify(bounds));
    }
    await act('hits-album');
    const select = p.locator('[data-pull-set]');
    assert.equal(await select.inputValue(),firstId);
    for (const [width,height,pack] of [[1440,900,firstId],[1366,1024,'sv03'],[1024,1366,firstId],
        [844,390,'sv03'],[393,852,firstId],[390,844,'sv03'],[320,480,firstId]]) {
      await p.setViewportSize({width,height});
      await select.selectOption(pack);
      const ids = await pulls();
      assert(ids.length && ids.every(id=>setById[pack].cards.some(c=>c.id===id)));
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1 &&
        document.querySelector('#grid').clientHeight>0 && document.querySelector('[data-pull-set]').getBoundingClientRect().right<=innerWidth+1));
      await shot('pulls-'+width);
    }
    await act('collection');
    assert.equal(await p.locator('[data-field=selected]').inputValue(),firstId);
    assert.deepEqual(errors,[]);
    console.log('PASS',engine.name(),boosterSets.length,'sets, pending reveal, shop, summon, stack and mixed openings');
  } finally {
    await browser.close();
  }
}
