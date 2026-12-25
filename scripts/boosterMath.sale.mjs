import { usePlayer } from './boosterMath.testProfile.mjs';
// Use an isolated save and a fixed price list. Never sell a player's actual cards.
import assert from 'node:assert/strict';
import { makePng } from './boosterMath.fixtures.mjs';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/');
for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
  try {
    const p = await browser.newPage({
      hasTouch:true, isMobile:true, viewport:{width:390,height:844},
      reducedMotion:'reduce', serviceWorkers:'block',
    });
    await usePlayer(p);
    p.setDefaultTimeout(11000);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    const button = a => p.locator('[data-act="' + a + '"]:visible').first();
    const tap = async a => {
      await button(a).tap();
      await p.locator('#shell[aria-busy=false]').waitFor();
    };
    const read = () => p.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
    const image = makePng(245,337,[40,105,170]);
    await p.route('https://assets.tcgdex.net/**', r => r.fulfill({contentType:'image/png',body:image}));
    await p.route('https://api.tcgdex.net/**', r => r.fulfill({json:{
      id:r.request().url().split('/').pop(),
      pricing:{tcgplayer:{unit:'USD',normal:{marketPrice:0.1},holofoil:{marketPrice:0.49}}},
    }}));
    let offline = true;
    await p.route('**/market-prices.json', r => r.fulfill(offline ? {status:503,body:''} : {json:{
      date:'2026-12-16',usdPerEuro:1.1,
      quotes:Object.fromEntries(Array.from({length:102},(_,i) =>
        ['base1-' + (i+1), ['USD',['Normal',0.1],['Holo',0.49]]])),
    }}));
    await p.goto(url.href);
    await button('my-binder').waitFor();
    await p.evaluate(async () => (await import('./store.mjs')).transaction(s => {
      s.packs = [{id:'base1',xp:0},{id:'base1',xp:0}];
    }));
    await p.reload();
    await tap('my-binder');
    await tap('auto-sell');
    const mode = name => p.getByRole('radio',{name,exact:true}).check();
    const price = p.locator('[data-sell-price]');
    await mode('Price');
    for (const value of ['', '0', '-3','1.235','1e2','cat']) {
      await price.fill(value);
      assert.ok(await button('confirm').isDisabled());
    }
    await price.fill('0,50');
    await mode('Both');
    await p.locator('[data-sell-tier=common]').uncheck();
    assert.ok(await button('confirm').isDisabled());
    await p.locator('[data-sell-tier=rare]').check();
    for (const [width,height] of [[320,568],[568,320],[1024,1366],[390,844]]) {
      await p.setViewportSize({width,height});
      assert.ok(await p.locator('#dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    }
    await tap('confirm');
    assert.deepEqual((await read()).settings.autoSellTiers,['rare']);
    await p.reload();
    await tap('my-binder');
    await tap('auto-sell');
    assert.equal(await price.inputValue(),'0.50');
    assert.ok(await p.getByRole('radio',{name:'Both'}).isChecked());
    await mode('Price');
    await tap('confirm');
    assert.deepEqual((await read()).settings.autoSellTiers,[]);
    await tap('home');
    for (const noQuote of [true,false]) {
      offline = noQuote;
      await tap('my-binder');
      await tap('binder-tab/packs');
      await tap('open-earned/base1');
      await tap('confirm');
      await tap('all');
      const s = await read();
      assert.equal(s.reveal.items.filter(i=>i.tossed).length,noQuote ? 0 : 5);
      assert.equal(s.journey.points,15 + (noQuote ? 0 : 5), 'first pack badge plus sales');
      assert.equal(s.journey.cashCents,noQuote ? 10000 : 10050);
      assert.equal(Object.keys(s.owned).length,5);
      await tap('results-home');
    }
    assert.deepEqual(await p.locator('.desk-dock strong').allTextContents(), ['$100.50', '$0.50']);
    await tap('my-binder');
    assert.equal(await p.locator('.cash strong').innerText(), '$100.50');
    assert.equal(await p.locator('#card-value').innerText(), '$0.50');
    await tap('auto-sell');
    await tap('stop-selling');
    assert.equal((await read()).settings.autoSellCents,0);
    // A large collection needs multiple batches. Sales must cover unseen cards too.
    await p.evaluate(async () => (await import('./store.mjs')).transaction(s => {
      s.owned = Object.fromEntries(Array.from({length:102}, (_,i) =>
        ['base1-'+(i+1),{count:2,date:'2026-12-16'}]));
      s.settings.binderCards = ['base1-1'];
      s.favorites = ['base1-2'];
      s.settings.autoSellTiers = ['rare'];
      s.settings.autoSellCents = 50;
    }));
    await p.reload();
    await tap('my-binder');
    await tap('binder-tab/all');
    const grid = p.locator('.card-stream');
    const close = () => p.locator('#dialog button[value=close]').tap();
    const protectedBox = p.locator('[data-include-protected]');
    const scrollToEnd = () => grid.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await tap('sell-many/matches');
    assert.equal(await button('confirm').innerText(),'Sell 60 cards');
    assert.match(await p.locator('.bulk-total').innerText(),/\$6\.00/);
    await close();
    const before = await read();
    assert.equal(Object.keys(before.owned).length,102);
    for (const index of [48,96]) {
      await scrollToEnd();
      await grid.locator('.pocket').nth(index).waitFor();
    }
    await scrollToEnd();
    assert.equal(await grid.locator('.pocket').count(),101);
    assert.equal(await button('card/base1-1').count(),0);
    await tap('card/base1-2');
    await tap('binder-return');
    assert.ok(await grid.evaluate(el => el.scrollTop > 0 && el.scrollTop+el.clientHeight >= el.scrollHeight-2));
    await tap('move-card/base1-2');
    await tap('cancel-move');
    assert.ok(await grid.evaluate(el => el.scrollTop > 0));
    await tap('sell-many/matches');
    await tap('confirm');
    const matched = await read();
    assert.equal(matched.journey.points,before.journey.points+60);
    assert.equal(matched.journey.cashCents,before.journey.cashCents+600);
    assert.equal(Object.keys(matched.owned).length,72);
    await tap('sell-many/matches');
    assert.equal(await button('confirm').isDisabled(),true);
    await close();
    await tap('sell-many/all');
    assert.equal(await protectedBox.isChecked(),false);
    assert.equal(await button('confirm').innerText(),'Sell 140 cards');
    await protectedBox.check();
    assert.equal(await button('confirm').innerText(),'Sell 142 cards');
    await close();
    await tap('sell-many/all');
    assert.equal(await protectedBox.isChecked(),false);
    await tap('confirm');
    assert.deepEqual(Object.keys((await read()).owned),['base1-1','base1-2']);
    await tap('sell-many/all');
    assert.equal(await button('confirm').isDisabled(),true);
    await protectedBox.check();
    await tap('confirm');
    await p.reload();
    const sold = await read();
    assert.deepEqual(sold.owned,{'base1-1':before.owned['base1-1']});
    assert.deepEqual(sold.settings.binderCards,['base1-1']);
    assert.deepEqual(sold.favorites,[]);
    assert.equal(sold.journey.points,before.journey.points+202);
    assert.equal(sold.journey.cashCents,before.journey.cashCents+2020);
    await tap('my-binder');
    await tap('binder-tab/all');
    assert.equal(await button('sell-many/all').count(),0);
    await p.getByText('All your cards are in your binder.').waitFor();
    await tap('binder-tab/saved');
    await tap('card/base1-1');
    await tap('keep/base1-1');
    assert.equal(await p.locator('.detail-art.kept').count(),0);
    assert.equal(await p.locator('#notice').textContent(),'');
    await tap('binder-return');
    await tap('binder-tab/all');
    await button('card/base1-1').waitFor();
    assert.equal((await read()).owned['base1-1'].count,2);
    assert.deepEqual(sold.settings.autoSellTiers,['rare']);
    assert.equal(sold.settings.autoSellCents,50);
    assert.deepEqual(errors,[]);
    console.log(engine.name(),'sale rules, missing prices, collection scroll, bulk payouts, protections and reload passed');
  } finally {
    await browser.close();
  }
}
