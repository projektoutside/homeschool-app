import assert from 'node:assert/strict';
import { cashText } from '../public/Games/BoosterMath/card-market.mjs';
import { ornaments } from '../public/Games/BoosterMath/desk-art.mjs';
import { deskLuck, packChances, offer } from '../public/Games/BoosterMath/luck.mjs';
import { ballStyles, boosterSets } from '../public/Games/BoosterMath/catalog.mjs';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html',process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/');
for (const engine of [chromium,webkit]) {
  const browser = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
  try {
    const p = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true,serviceWorkers:'block'});
    const issues = [];
    p.on('pageerror',e => issues.push(e.message));
    p.setDefaultTimeout(14000);
    const tap = async sel => {
      await p.locator(sel).first().tap();
      await p.locator('#shell:not([aria-busy=true])').waitFor();
    };
    const act = id => tap('[data-act="'+id+'"]:visible');
    const desk = id => tap('[data-desk="'+id+'"]:visible');
    const home = () => p.locator('collector-desk:not([editing])').waitFor();
    const state = () => p.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
    await p.goto(url.href);
    await home();
    await desk('luck');
    await act('shop-offer/star');
    assert.match(await p.locator('#dialog').innerText(),/90 more needed/);
    await act('confirm');
    await p.locator('.job-list .job-offer').first().waitFor();
    assert.deepEqual(Object.keys((await state()).journey.charms.items),['figure']);
    await p.evaluate(async () => {
      const {transaction} = await import('./store.mjs');
      await transaction(s => {
        s.journey.points=36000;
        s.journey.cashCents=1278;
        s.owned['base1-4']={count:1,date:'2026-12-17'};
      });
    });
    await p.reload();
    await home();
    let wallet=36000;
    for (const {id,cost} of ornaments.filter(p => p.cost)) {
      await desk('luck');
      await act('shop-offer/'+id);
      const original = await p.locator('collector-desk').elementHandle();
      await act('confirm');
      await p.locator('[data-piece="'+id+'"].picked').waitFor();
      assert.equal(await original.evaluate(el => el.isConnected), true);
      assert.equal(await p.locator('dialog[open]').count(), 0);
      assert.equal(await p.locator('.desk-points b').innerText(), (wallet-cost).toLocaleString('en-US'));
      assert.match(await p.locator('.luck-preview').innerText(), /tap Save/);
      if (id === 'star') {
        const star = p.locator('[data-piece=star]');
        const box = await star.boundingBox();
        await p.mouse.move(box.x+16,box.y+16);
        await p.mouse.down();
        await p.mouse.move(box.x+48,box.y+34);
        assert.equal(await star.evaluate(el => !!el.closest('collector-desk').drag?.moved),true);
        await p.evaluate(() => window.dispatchEvent(new Event('blur')));
        assert.equal(await star.evaluate(el => !!el.closest('collector-desk').drag),false);
        await p.mouse.up();
        await desk('cancel');
        assert.equal(deskLuck((await state()).journey.charms).total,3);
        await desk('luck');
        await tap('[data-prop-choice=star]');
      }
      await desk('save');
      await home();
      wallet -= cost;
      const savedJourney = (await state()).journey;
      assert.equal(savedJourney.points,wallet);
      assert.equal(savedJourney.charms.items[id].hidden, false, id+' should stay on the desk');
    }
    const energy = () => p.locator('main [data-bolt-count]').innerText();
    assert.equal(await energy(), '12/12');
    await desk('luck');
    await act('upgrade-lightning');
    await tap('#dialog [value=close]');
    assert.equal((await state()).journey.points, wallet);
    for (const [level, price] of [200, 300, 500].entries()) {
      await act('upgrade-lightning');
      assert.equal(await p.locator('#dialog [data-act=confirm]').innerText(), 'Upgrade for ★ ' + price);
      await act('confirm');
      wallet -= price;
      assert.equal((await state()).journey.points, wallet);
      assert.equal(await p.locator('.bolt-upgrades div b').innerText(), (14 - level) + ' min / bolt');
    }
    assert.equal(await p.locator('[data-act=upgrade-lightning]').count(), 0);
    await desk('close');
    await act('play');
    await p.locator('#shell[data-page=jobs]').waitFor();
    assert.equal(await energy(), '12/12');
    await act('energy');
    assert.equal(await p.locator('.energy-cells [data-filled]').count(), 12);
    assert.match(await p.locator('.energy-info').innerText(), /every 12 minutes/);
    await tap('#dialog [value=close]');
    await p.reload();
    await home();
    const j = (await state()).journey;
    assert.equal(j.lightning.level, 3);
    assert.equal(Object.keys(j.charms.items).length,ornaments.length);
    for (const {id} of ornaments) assert.ok(await p.locator('[data-piece="'+id+'"]').isVisible(), id);
    const score = deskLuck(j.charms);
    assert.ok((await p.locator('.luck-readout').innerText()).endsWith(score.total+'%'));
    await desk('arrange');
    const star = p.locator('[data-piece=star]');
    await star.press('Shift+ArrowRight');
    await desk('style');
    await desk('hide');
    await desk('close');
    await desk('save');
    await home();
    const saved = (await state()).journey.charms;
    assert.ok(saved.items.star.hidden && saved.items.star.x>0);
    await p.reload();
    await home();
    assert.ok(await star.isHidden());
    await act('shop');
    await tap('[data-shop=balls]');
    await act('shop-offer/blue');
    const expected=packChances(ballStyles[1],deskLuck(saved).total).map(t=>t.chance+'%');
    assert.deepEqual(await p.locator('#dialog .row b').allTextContents(),expected);
    assert.match(await p.locator('#dialog').innerText(), /Ready on your desk/);
    assert.equal(await p.locator('#dialog [data-act=confirm]').count(), 0);
    await tap('#dialog [value=close]');
    await act('shop-offer/yellow');
    assert.match(await p.locator('#dialog').innerText(), /Free refill in/);
    await act('confirm');
    assert.equal((await state()).journey.ballCooldowns.yellow, undefined);
    assert.equal((await state()).journey.points, wallet - offer('yellow').cost);
    assert.equal(await p.locator('[data-piece=gems] .ball-clock').innerText(), 'Ready');
    await act('shop');
    await act('products');
    for(const [width,height] of [[320,568],[844,390],[1024,768],[390,844]]) {
      await p.setViewportSize({width,height});
      const overflow=await p.locator('main').evaluate(el=>el.scrollWidth-el.clientWidth);
      assert.ok(overflow<=1,'pack list overflow '+overflow+'px at '+width);
    }
    assert.equal(await p.locator('.pack-price').count(),16);
    for (const id of boosterSets) {
      const label = p.locator('[data-act="preview-booster/' + id + '"]');
      assert.equal(await label.locator('.pack-cash').innerText(), cashText(offer(id).cashCents));
    }
    await act('preview-booster/swsh7');
    await act('shop-offer/swsh7');
    assert.match(await p.locator('.pack-budget').innerText(), /\$32\.11 more needed/);
    assert.equal(await p.locator('[data-act=confirm]').innerText(), 'Sell cards in Binder');
    await p.locator('#dialog [value=close]').tap();
    assert.equal((await state()).journey.cashCents,1278);
    await act('preview-booster/sv03');
    await act('shop-offer/sv03');
    await act('confirm');
    const after = await state();
    assert.equal(after.journey.cashCents,0);
    assert.equal(after.owned['base1-4'].count,1);
    assert.equal(await p.locator('.pack-wallet .pack-cash').innerText(),'Cash $0.00');
    assert.equal(after.journey.points,wallet-offer('yellow').cost-400);
    assert.deepEqual(after.summons[0],{pack:'sv03',product:'booster',left:1});
    assert.match(await p.locator('#dialog-body').innerText(), /later in Binder/);
    await tap('#dialog [value=close]');
    await act('preview-booster/sv03');
    await act('shop-offer/sv03');
    await act('confirm');
    await p.locator('.card-stream[aria-label="All cards"]').waitFor();
    assert.deepEqual(await state(),after, 'Binder shortcut does not charge or sell');
    await p.reload();
    await home();
    assert.deepEqual((await state()).summons,after.summons);
    assert.equal((await state()).journey.cashCents,0);
    await act('my-binder');
    await act('binder-tab/packs');
    assert.match(await p.locator('.pack-stream').innerText(), /Obsidian Flames/);
    assert.deepEqual(issues,[]);
    console.log(engine.name(),'all purchasable props, energy upgrades, cancel, hide, save, odds, ball, pack and balance passed');
  } finally { await browser.close(); }
}
