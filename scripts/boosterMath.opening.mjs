import { usePlayer } from './boosterMath.testProfile.mjs';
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
    await usePlayer(page);
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const act = async name => {
      await page.locator('[data-act="'+name+'"]').first().tap();
      await page.locator('#shell[aria-busy=false]').waitFor();
    };
    const read = () => page.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
    await page.goto(url.href);
    await page.locator('[data-piece=jobs]').waitFor();
    await page.evaluate(async numbers => {
      const {transaction} = await import('./store.mjs');
      const {openSummon} = await import('./progress.mjs');
      await transaction(s => {
        s.summons = [{product:'booster',pack:'sv03',left:1}];
        openSummon(s,0,() => .9);
        // Exercise every animation in one synthetic reveal, independent of pull odds.
        s.reveal.items = [...numbers, '002','004','005','006'].map(n => ({id:'sv03-'+n, isNew:true}));
        s.owned = Object.fromEntries(s.reveal.items.map(({id}) => [id,{count:1,date:'2026-12-15'}]));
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
    assert.equal(await page.locator('.dealing, .pack-light, .results .card-back').count(),0);
    const final = await read();
    assert.deepEqual(final.owned,original.owned);
    assert.deepEqual(final.summons,original.summons);
    const checkResults = async count => {
      const buttons = page.locator('#shell button:visible');
      assert.deepEqual(await buttons.allTextContents(), ['Binder','More Packs','Home']);
      for (const [width,height] of sizes) {
        await page.setViewportSize({width,height});
        const fits = await page.locator('.pack-board').evaluate(board => {
          const cards = [...board.querySelectorAll('.result-origin')].map(el => el.getBoundingClientRect());
          const bottom = board.querySelector('footer').getBoundingClientRect();
          const top = board.querySelector('header').getBoundingClientRect();
          const controls = [...board.querySelectorAll('footer button')];
          const fits = controls.every(b => {
            const r = b.getBoundingClientRect();
            return r.height >= 44 && r.left >= 0 && r.right <= innerWidth + 1 &&
              Math.abs(r.top - bottom.top) < 1 && b.scrollWidth <= b.clientWidth + 1;
          });
          return fits && bottom.bottom <= innerHeight + 1 && cards.every((box,i) => {
            const prev = cards[i-1];
            return box.width > 48 && box.left >= 0 && box.right <= innerWidth + 1 &&
              box.top >= top.bottom && box.bottom <= bottom.top &&
              (!prev || (box.top >= prev.bottom || box.left >= prev.right));
          }) && cards.length;
        });
        assert.equal(fits,count,`Pack layout at ${width}×${height}`);
      }
    };
    await checkResults(10);
    await act('results-packs');
    await page.getByRole('region', {name:'Unopened packs'}).waitFor();
    assert.equal((await read()).reveal,null);
    assert.deepEqual((await read()).owned, original.owned);
    await act('home');
    await page.getByRole('button', {name:'Lets Rip!', exact:true}).tap();
    await page.getByText('No unopened packs yet.').waitFor();
    await act('home');
    assert.equal((await read()).reveal,null);

    // Replay this isolated pack with motion. Observe the actual sequence, including
    // the direction changes before a rare reveal and the displayed close-up size.
    await page.emulateMedia({reducedMotion:'no-preference'});
    const restore = async reveal => {
      await page.evaluate(async v => (await import('./store.mjs')).transaction(s => {
        s.reveal = v;
      }), reveal);
      await page.reload();
      await page.locator('[data-act=all]').waitFor();
    };
    await restore(original.reveal);
    await page.evaluate(() => {
      const turns = window.packTest = {order:[], special:[], backs:0, signs:[], widths:[]};
      const observe = new MutationObserver(() => {
        const board = document.querySelector('.dealing');
        if (!board) return;
        observe.disconnect();
        turns.backs = board.querySelectorAll('.card-back').length;
        const slots = [...board.querySelectorAll('.result-slot')];
        const frame = () => {
          if (!board.matches('.dealing')) return;
          const i = slots.findIndex(slot => slot.matches('.flipping'));
          if (i >= 0 && turns.order.at(-1) !== i) turns.order.push(i);
          if (slots[i]?.matches('.spotlit')) {
            if (turns.special.at(-1) !== i) turns.special.push(i);
            const flight = slots[i].querySelector('.result-flight');
            const matrix = new DOMMatrix(getComputedStyle(flight).transform);
            const angle = Math.atan2(matrix.b, matrix.a) * 180 / Math.PI;
            if (i===3 && Math.abs(angle)>1 && turns.signs.at(-1)!==Math.sign(angle))
              turns.signs.push(Math.sign(angle));
            if (!flight.querySelector('.card-back') && getComputedStyle(flight.querySelector('.card-face')).opacity === '1') {
              const card = flight.getBoundingClientRect();
              const target = board.querySelector('.spot-target').getBoundingClientRect();
              if (Math.abs(card.x-target.x)<2 && Math.abs(card.y-target.y)<2)
                turns.widths[i] = Math.max(turns.widths[i] || 0, card.width);
            }
          }
          requestAnimationFrame(frame);
        };
        frame();
      });
      observe.observe(document.querySelector('main'), {childList:true});
    });
    await act('all');
    const turns = await page.evaluate(() => window.packTest);
    assert.equal(turns.backs,10);
    assert.deepEqual(turns.order,[0,1,2,3,4,5,6,7,8,9]);
    assert.deepEqual(turns.special,[3,4,5]);
    assert.deepEqual(turns.signs.slice(0,6), [1,-1,1,-1,1,-1], 'three wiggles before a reveal');
    for (const i of turns.special) assert.ok(turns.widths[i]>320 && turns.widths[i]<=390);
    assert.deepEqual((await read()).owned,original.owned);
    await act('results-album');
    assert.equal((await read()).reveal,null);
    assert.equal(await page.locator('.album-card').first().getAttribute('data-act'), 'card/'+original.reveal.items[0].id);

    await restore({...original.reveal, phase:'reveal', index:2, flipped:true});
    await page.locator('[data-act=all]').tap();
    await page.locator('.spotlit').first().waitFor();
    assert.equal(await page.locator('.results .card-back').count(),7);
    await page.setViewportSize({width:844,height:390});
    await page.touchscreen.tap(200,140);
    await page.locator('#shell[aria-busy=false]').waitFor({timeout:1200});
    assert.equal(await page.locator('.pack-light, .card-back').count(),0);
    assert.ok(await page.locator('.result-flight, .result-turn').evaluateAll(els => els.every(el => !el.style.length)));
    await act('results-home');
    // Interrupt the five-card reveal with pricing offline. Results and all exits still work.
    // Block the bundled fallback as well, regardless of when the home screen finishes loading.
    await page.route('**/market-prices.json', route => route.fulfill({status:503,body:''}));
    await page.route('https://api.tcgdex.net/v2/en/cards/base1-*', route => route.fulfill({
      status:503, headers:{'Access-Control-Allow-Origin':'*'}, body:'',
    }));
    await page.evaluate(async () => {
      const {openPack} = await import('./progress.mjs');
      await (await import('./store.mjs')).transaction(s => {
        s.packs.push({id:'base1',xp:50},{id:'base1',xp:0});
        openPack(s,'base1',()=>0);
      });
    });
    await page.reload();
    await page.locator('[data-act=all]').tap();
    await page.locator('.dealing').waitFor();
    const saved = await read();
    await page.reload();
    await page.locator('.results').waitFor();
    assert.equal(await page.locator('.dealing').count(),0);
    await page.locator('.results card-market .quote').filter({hasText:'Unavailable'}).nth(4).waitFor();
    await checkResults(5);
    await act('results-home');
    const home = await read();
    assert.equal(home.reveal,null);
    assert.deepEqual(home.packs,saved.packs);
    assert.deepEqual(home.owned,saved.owned);
    assert.equal(home.journey.points,saved.journey.points);

    // No premium pulls. Both opening paths must still linger on the same foil.
    await page.evaluate(async () => {
      const {openSummon} = await import('./progress.mjs');
      await (await import('./store.mjs')).transaction(s => {
        s.summons = [{product:'booster',pack:'sv08',left:1}];
        s.settings.pullLuck = {early:6,hits:1,left:7};
        openSummon(s,0,()=>.99);
      });
    });
    const plain = (await read()).reveal;
    const foil = plain.items.findIndex(item => item.holo);
    assert.equal(foil,9);
    await restore(plain);
    await page.locator('[data-act=all]').tap();
    const closeup = page.locator('.result-slot.spotlit[data-finish=holo]');
    await closeup.waitFor();
    const start = Date.now();
    await closeup.locator('.result-turn:not(:has(.card-back)) [data-foil=holo]').waitFor();
    assert.match(await page.locator('.pack-light strong').innerText(),/Holo/);
    await page.locator('#shell[aria-busy=false]').waitFor();
    assert.ok(Date.now()-start > 1500);
    assert.equal(await page.locator('.results [data-foil=holo]').count(),1);
    await act('results-album');
    const savedFoil = page.locator('[data-act="card/'+plain.items[foil].id+'"]');
    await savedFoil.locator('[data-foil=holo]').waitFor();
    await savedFoil.tap();
    await page.locator('.card-reader [data-foil=holo]').waitFor();
    await restore({...plain,phase:'reveal',index:foil});
    await act('flip');
    const reveal = page.locator('.reveal-stage[data-finish=holo]');
    await reveal.locator('.card-back').waitFor();
    const flipped = Date.now();
    await reveal.locator('canvas').waitFor({state:'detached'});
    assert.ok(Date.now()-flipped > 1250);
    assert.match(await page.locator('.pull').innerText(),/Holo/);
    assert.equal((await read()).reveal.items[foil].id,plain.items[foil].id);
    await act('next-card');
    await act('results-home');
    // Open All adds a copy count before the animated card, sometimes alongside New.
    for (const isNew of [false,true]) {
      const centered = await page.evaluate(async isNew => {
        const {screen} = await import('./ui.mjs');
        const {presentPack} = await import('./card-reveal.mjs');
        const main = document.querySelector('main');
        document.querySelector('#shell').dataset.page = 'reveal';
        const hits = [{id:'sv03-228',count:2,isNew}];
        main.innerHTML = screen({}, {page:'highlights',hitPage:0,receipt:{
          packs:40,cards:400,sold:0,pages:[{pack:'sv03',items:hits}],
        }});
        const playing = presentPack(main,0,{motion:'full',quality:'light'},()=>false);
        let visible = false;
        while (main.querySelector('.dealing')) {
          const face = main.querySelector('.spotlit .result-turn:not(:has(.card-back)) .card-face');
          if (face) {
            const card = face.getBoundingClientRect();
            const target = main.querySelector('.spot-target').getBoundingClientRect();
            visible ||= Math.abs(card.x-target.x)<2 && Math.abs(card.y-target.y)<2 &&
              Math.abs(card.width-target.width)<2 && getComputedStyle(face).opacity==='1';
          }
          await new Promise(requestAnimationFrame);
        }
        await playing;
        return visible && !main.querySelector('.result-origin [style*="transform"]');
      },isNew);
      assert.ok(centered,'Open All centers the card and leaves badges in place');
    }
    const bonus = await browser.newPage({hasTouch:true, reducedMotion:'reduce', serviceWorkers:'block'});
    await usePlayer(bonus);
    bonus.on('pageerror', e => errors.push(e.message));
    await bonus.goto(url.href);
    await bonus.locator('[data-act=unlock-pikachu]').waitFor();
    await bonus.evaluate(async () => (await import('./store.mjs')).transaction(s => {
      s.journey.points = s.journey.lifetimePoints = 500;
      s.summons = [{product:'booster',pack:'sv03',left:2}];
    }));
    await bonus.reload();
    await bonus.locator('[data-act=unlock-pikachu]').tap();
    await bonus.locator('#dialog [data-act=confirm]').tap();
    await bonus.locator('#dialog[open] .pikachu-prize').waitFor();
    await bonus.getByRole('button',{name:'Open Pack',exact:true}).tap();
    await bonus.locator('#shell[data-page=reveal] .tearable').waitFor();
    const opened = await bonus.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
    assert.equal(opened.reveal.pack, 'base1st');
    assert.equal(opened.journey.points, 0);
    assert.deepEqual(opened.summons.map(p => [p.pack,p.left]), [['sv03',2]]);
    assert.deepEqual(errors,[]);
    console.log(engine.name(),'Pikachu bonus, foil drag, seven finishes, ordered flips, holo spotlights, Binder, all three exits, rotation, resume and reduced motion passed');
  } finally {
    await browser.close();
  }
}
