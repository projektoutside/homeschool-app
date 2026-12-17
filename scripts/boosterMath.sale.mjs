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
      await tap('stash');
      await tap('stash-open/base1');
      await tap('all');
      const s = await read();
      assert.equal(s.reveal.items.filter(i=>i.tossed).length,noQuote ? 0 : 5);
      assert.equal(s.journey.points,15 + (noQuote ? 0 : 5), 'first pack badge plus sales');
      assert.equal(s.journey.cashCents,noQuote ? 0 : 50);
      assert.equal(Object.keys(s.owned).length,5);
      await tap('results-home');
    }
    assert.deepEqual(await p.locator('.desk-dock strong').allTextContents(), ['$0.50', '$0.50']);
    await tap('my-binder');
    assert.equal(await p.locator('.cash strong').innerText(), '$0.50');
    assert.equal(await p.locator('#card-value').innerText(), '$0.50');
    await tap('auto-sell');
    await tap('stop-selling');
    assert.equal((await read()).settings.autoSellCents,0);
    assert.deepEqual(errors,[]);
    console.log(engine.name(),'price input, combined filters, reload, missing prices, under-limit sales and disable passed');
  } finally {
    await browser.close();
  }
}
