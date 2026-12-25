import { usePlayer } from './boosterMath.testProfile.mjs';
// Isolated browser checks for the pocket layout, page transitions and reader.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { makePng } from './boosterMath.fixtures.mjs';

const { chromium, webkit, firefox } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/';
const url = new URL('Games/BoosterMath/index.html', base).href;
const folder = process.env.BOOSTER_QA;
if (folder) await mkdir(folder, { recursive: true });
const sizes = [[390,844], [320,568], [393,852], [844,390], [568,320], [1024,1366], [1366,1024], [1440,900]];

for (const engine of [chromium, webkit, firefox]) {
  const browser = await engine.launch(engine === chromium ? { chromiumSandbox: true } : {});
  try {
    const phone = engine !== firefox;
    const ctx = await browser.newContext({
      hasTouch: phone, isMobile: phone, serviceWorkers: 'block',
      viewport: { width: 390, height: 844 }, reducedMotion: 'no-preference',
    });
    const p = await ctx.newPage();
    await usePlayer(p);
    p.setDefaultTimeout(8000);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    const fixture = makePng(245,337,[40,105,170]);
    await p.route('https://assets.tcgdex.net/**', route =>
      route.fulfill({ contentType: 'image/png', body: fixture, headers: { 'Access-Control-Allow-Origin': '*' } }));
    await p.route('https://api.tcgdex.net/**', route => {
      const id = route.request().url().split('/').pop();
      const prints = id === 'base1-27'
        ? { normal: { marketPrice: 1234.56 } }
        : { normal: { marketPrice: 0.15 }, holofoil: { marketPrice: 0.92 } };
      const pricing = id === 'base1-28' ? null : { tcgplayer: { unit: 'USD', ...prints } };
      return route.fulfill({ json: { id, pricing } });
    });
    await p.route('**/market-prices.json', route => route.fulfill({ json: {
      date: '2026-12-15', usdPerEuro: 1.1,
      quotes: Object.fromEntries(Array.from({length:28}, (_,i) =>
        ['base1-' + (i+1), ['USD', ['Normal', 0.15]]])),
    } }));
    const sel = key => p.locator('[data-act="' + key + '"]:visible').first();
    const idle = () => p.waitForSelector('#shell[aria-busy=false]');
    const hit = async locator => {
      if (phone) await locator.tap();
      else await locator.click();
      await idle();
    };
    const checkViewports = async name => {
      for (const [width, height] of sizes) {
        await p.setViewportSize({width,height});
        await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        const issues = await p.evaluate(() => {
          const main = document.querySelector('main');
          const errors = [];
          for (const el of [document.documentElement, main, ...document.querySelectorAll('dialog[open],.book-leaf,.album,.card-reader')]) {
            if (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
              errors.push([el.className || el.nodeName, el.clientWidth, el.scrollWidth, el.clientHeight, el.scrollHeight]);
          }
          if (document.querySelector('dialog[open]')) return errors;
          const limit = main.getBoundingClientRect();
          const stream = main.querySelector('.card-stream');
          if (stream && (stream.scrollWidth > stream.clientWidth + 1 ||
              (innerWidth <= 400 && stream.scrollHeight <= stream.clientHeight) || main.querySelector('.book-window,.album-pages')))
            errors.push(['collection must scroll vertically without a book']);
          if (main.querySelector('.binder-tools')) {
            if (document.querySelector('#hud > *,[data-size-choice]') ||
                !main.querySelector('#grid[data-size=large]')) errors.push(['binder controls']);
            for (const label of main.querySelectorAll('.binder-totals strong')) {
              if (label.scrollWidth > label.clientWidth + 1 ||
                  label.clientHeight > parseFloat(getComputedStyle(label).lineHeight) + 1)
                errors.push(['binder total', label.textContent]);
            }
          }
          const cards = [...main.querySelectorAll('.book-leaf .card-face')];
          if (cards.length) {
            const rects = cards.map(c => c.getBoundingClientRect());
            for (const key of ['left', 'top']) {
              const groups = [];
              for (const rect of rects)
                if (!groups.some(v => Math.abs(rect[key] - v) <= 1)) groups.push(rect[key]);
              if (groups.length !== 3) errors.push([key, groups]);
            }
          }
          for (const pocket of main.querySelectorAll('.pocket')) {
            const quote = pocket.querySelector('card-market .quote');
            const price = quote.getBoundingClientRect();
            const left = pocket.querySelector('.sell svg').getBoundingClientRect();
            const right = pocket.querySelector('.move svg').getBoundingClientRect();
            if (!price.height || quote.scrollWidth > quote.clientWidth + 1 ||
                price.left <= left.right || price.right >= right.left ||
                Math.abs((price.left - left.right) - (right.left - price.right)) > 1)
              errors.push(['pocket price', quote.textContent, price.width]);
          }
          for (const el of main.querySelectorAll('.card-face,.album-pages button,.card-reader button,.pocket-action,.protect')) {
            if (el.matches('.retry-images') && !main.querySelector('catalog-photo[data-unavailable]')) {
              if (el.getClientRects().length) errors.push(['unexpected retry']);
              continue;
            }
            const r = el.getBoundingClientRect();
            if (r.width < 28 || r.height < 28 || (!stream?.contains(el) &&
                (r.top < limit.top - 1 || r.bottom > limit.bottom + 1)))
              errors.push([el.className, r.width, r.height, r.top, r.bottom]);
            if (el.matches('.card-face') && Math.abs(r.width / r.height - 600/825) > .02)
              errors.push(['aspect',r.width/r.height]);
          }
          return errors;
        });
        if (folder && engine === chromium && (issues.length || width === 390 || width === 844))
          await p.screenshot({ path: join(folder, 'pages-' + name + '-' + width + '.jpg') });
        assert.deepEqual(issues, [], [engine.name(), name, width, height, JSON.stringify(issues)].join(' '));
      }
      await p.setViewportSize({width:390, height:844});
      await p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    const index = async (n, count = 9) => {
      await idle();
      const page = p.locator('.book-leaf');
      assert.equal(await page.getAttribute('data-index'), String(n));
      assert.equal(await page.getAttribute('data-side'), n % 2 ? 'right' : 'left');
      assert.equal(await page.locator('.album > *').count(), 9);
      assert.equal(await page.locator('.album-card').count(), count);
    };
    const cdp = engine === chromium ? await ctx.newCDPSession(p) : null;
    const swipe = async sign => {
      const {x,y,width,height} = await p.locator('.book-window').boundingBox();
      const point = t => ({x: Math.round(x+width*(.5+sign*(t-.5)*.54)), y: Math.round(y+height*.5)});
      if (cdp) {
        const dispatch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
        await dispatch('touchStart', point(0));
        for (const t of [.25,.5,.75,1]) await dispatch('touchMove', point(t));
        await dispatch('touchEnd');
      } else {
        await p.mouse.move(point(0).x, point(0).y);
        await p.mouse.down();
        await p.mouse.move(point(1).x, point(1).y, {steps: 5});
        await p.mouse.up();
      }
    };
    await p.goto(url);
    await sel('my-binder').waitFor({timeout:25000});
    await p.evaluate(async () => {
      await (await import('./store.mjs')).transaction(s => {
        s.owned = Object.fromEntries(Array.from({length: 28}, (_, i) =>
          ['base1-' + (i + 1), { count: 2, date: '2026-12-15' }]));
      });
    });
    await p.reload();
    await hit(sel('my-binder'));
    await index(0,0);
    await checkViewports('empty');
    await hit(sel('collection'));
    await index(0);
    await hit(p.locator('.album-tools [data-size-choice=small]'));
    await checkViewports('album');
    const watchTurns = () => p.evaluate(() => {
      window.turns = [];
      new MutationObserver(records => {
        for (const r of records) {
          const turn = r.target.dataset.turn;
          if (turn) window.turns.push(turn);
        }
      }).observe(document.querySelector('main'), { subtree:true, attributes:true, attributeFilter:['data-turn'] });
    });
    await watchTurns();
    await swipe(-1);
    await index(0);
    for (const target of [1, 2, 3, 2, 1, 0]) {
      await swipe(target > Number(await p.locator('.book-leaf').getAttribute('data-index')) ? 1 : -1);
      await index(target);
      await sel('card/base1-' + (target * 9 + 1)).waitFor();
    }
    const sequence = ['slide','flip','slide','slide','flip','slide'];
    assert.deepEqual(await p.evaluate(() => window.turns), sequence);
    await p.keyboard.press('ArrowRight');
    await index(1);
    await hit(sel('card/base1-10'));
    await checkViewports('reader');
    await hit(sel('zoom'));
    await p.locator('.detail-art.zoom').waitFor();
    await p.keyboard.press('Escape');
    await p.locator('.detail-art:not(.zoom)').waitFor();
    await hit(sel('card-info'));
    await checkViewports('info');
    await p.getByRole('radio', { name: 'Set & prints' }).check();
    await checkViewports('set');
    await p.getByRole('radio', { name: 'Value' }).check();
    await p.locator('.card-facts card-market').waitFor();
    await p.locator('#dialog button[value=close]').click();
    await hit(sel('inspect-card'));
    await checkViewports('inspection');
    await p.locator('#dialog button[value=close]').click();
    await hit(sel('collection'));
    await index(1);
    await p.keyboard.press('ArrowLeft');
    await index(0);
    const search = p.locator('[data-field=search]');
    await search.fill('charizard');
    await index(0,1);
    await search.press('ArrowRight');
    await index(0,1);
    await search.fill('');
    await hit(sel('card/base1-4'));
    await p.locator('.card-reader').waitFor();
    await hit(sel('collection'));
    await hit(sel('my-binder'));
    await index(0,0);
    assert.equal(await sel('sort-binder').count(),0);
    await hit(sel('binder-tab/all'));
    assert.equal(await sel('sort-binder').count(),0);
    // Prices are requested on visibility. Bring row three into view, then return.
    await p.locator('.pocket').nth(8).scrollIntoViewIfNeeded();
    await p.locator('.pocket .quote').filter({ hasText:'$0.15+' }).nth(6).waitFor();
    await p.locator('.card-stream').evaluate(el => { el.scrollTop = 0; });
    await p.locator('#card-value').filter({hasText: '$2,476.92+'}).waitFor();
    assert.equal(await p.locator('.card-stream .pocket').count(), 28);
    assert.deepEqual((await p.locator('.pocket .quote').allTextContents()).slice(0,9),
      ['—', '$1,234.56', ...Array(7).fill('$0.15+')]);
    await checkViewports('picks');
    await hit(sel('card/base1-27'));
    assert.equal(await p.locator('#hud > *').count(), 0);
    await hit(sel('keep/base1-27'));
    const glow = await p.locator('.detail-art.kept .card-face').evaluate(el => {
      const style = getComputedStyle(el);
      return [style.outlineColor, style.outlineStyle, style.boxShadow !== 'none'];
    });
    assert.deepEqual(glow, ['rgb(255, 255, 255)', 'solid', true]);
    assert.equal(await p.locator('#notice').textContent(), '');
    if (folder && engine === chromium) await p.screenshot({path:join(folder,'saved-glow.jpg')});
    await hit(sel('binder-return'));
    assert.equal(await p.locator('.card-stream .pocket').count(), 27);
    assert.equal(await sel('card/base1-27').count(), 0);
    assert.equal(await sel('binder-tab/all').locator('small').textContent(), '27');
    await hit(sel('binder-tab/saved'));
    await p.locator('.album-card.kept').waitFor();
    await hit(sel('card/base1-27'));
    await hit(sel('keep/base1-27'));
    assert.equal(await p.locator('.detail-art.kept').count(), 0);
    assert.equal(await p.locator('#notice').textContent(), '');
    await hit(sel('binder-return'));
    await hit(sel('binder-tab/all'));
    assert.equal(await p.locator('.card-stream .pocket').count(), 28);
    await sel('card/base1-27').waitFor();
    const read = () => p.evaluate(async () => (await (await import('./store.mjs')).transaction()).state);
    assert.equal(await p.locator('.pocket .protect, .pocket .binder-choice').count(),0);
    await hit(sel('move-card/base1-28'));
    assert.equal(await p.locator('.choosing .add-slot').count(),9);
    await hit(sel('place/0'));
    assert.equal(await p.locator('#notice').textContent(), '');
    await hit(sel('binder-tab/all'));
    assert.equal(await sel('card/base1-28').count(),0);
    await hit(sel('move-card/base1-27'));
    await hit(sel('place/0'));
    assert.deepEqual((await read()).settings.binderCards,['base1-27']);
    assert.equal((await read()).owned['base1-28'].count,2);
    await hit(sel('undo-move'));
    await hit(sel('pick-slot/1'));
    await hit(sel('choose-print/base1-27'));
    assert.equal(await p.locator('#notice').textContent(), '');
    await hit(sel('move-card/base1-28'));
    assert.equal(await p.locator('.book-leaf').evaluate(el => getComputedStyle(el,'::before').animationName),'binder-pulse');
    await hit(sel('place/1'));
    assert.deepEqual((await read()).settings.binderCards,['base1-27','base1-28']);
    await hit(sel('undo-move'));
    await hit(sel('move-card/base1-28'));
    await p.keyboard.press('Escape');
    await sel('sell-card/base1-28').waitFor();
    await hit(sel('sell-card/base1-28'));
    await p.locator('#dialog button[value=close]').click();
    assert.equal((await read()).owned['base1-28'].count,2);
    await hit(sel('sell-card/base1-28'));
    await hit(sel('confirm'));
    assert.equal((await read()).owned['base1-28'].count,1);
    await hit(sel('sell-card/base1-28'));
    await p.getByText(/last copy/).waitFor();
    await hit(sel('confirm'));
    assert.deepEqual((await read()).settings.binderCards,[null,'base1-27']);
    assert.equal((await read()).journey.points,2);
    assert.equal((await read()).journey.cashCents,10000);
    await hit(sel('sell-card/base1-27'));
    assert.match(await sel('confirm').innerText(), /\$1,234\.56/);
    await hit(sel('confirm'));
    assert.equal((await read()).journey.cashCents,133456);
    assert.deepEqual(await p.locator('.binder-totals strong').allTextContents(), ['3','$1,334.56','$1,242.36']);
    await p.evaluate(async () => {
      await (await import('./store.mjs')).transaction(s => {
        s.owned['base1-28'] = {count:1, date:'2026-12-15'};
        s.settings.binderCards = Array.from({length:28}, (_,i) => 'base1-' + (28-i));
      });
    });
    await p.reload();
    await hit(sel('my-binder'));
    assert.equal(await p.locator('.cash strong').innerText(), '$1,334.56');
    await checkViewports('binder');
    await p.emulateMedia({ reducedMotion:'reduce' });
    await hit(sel('move-card/base1-28'));
    assert.equal(await p.locator('.book-leaf').evaluate(el => getComputedStyle(el,'::before').animationName),'none');
    await swipe(1);
    await index(1);
    await hit(sel('place/10'));
    assert.equal((await read()).settings.binderCards[0],'base1-18');
    await hit(sel('undo-move'));
    await index(0);
    await watchTurns();
    const before = await p.evaluate(() => window.turns.length);
    await swipe(1);
    await index(1);
    await hit(sel('binder-page/2'));
    await index(2);
    await hit(sel('binder-page/3'));
    await index(3,1);
    assert.equal(await p.locator('.page-next').isDisabled(), true);
    await swipe(1);
    await index(3,1);
    await hit(sel('card/base1-1'));
    await hit(sel('binder-return'));
    await index(3,1);
    assert.equal(await p.evaluate(() => window.turns.length), before);
    await hit(sel('arrange-binder'));
    await hit(sel('place/27'));
    await hit(sel('new-page'));
    await index(4,0);
    await hit(sel('place/44'));
    await index(4,1);
    await hit(sel('place/44'));
    await hit(sel('page-picker'));
    await hit(p.locator('.page-map [data-act="binder-page/0"]'));
    await hit(sel('place/0'));
    assert.match(await sel('place/0').getAttribute('aria-label'), /^#1 ·/);
    await hit(sel('undo-move'));
    await index(4,1);
    await hit(sel('arrange-done'));
    assert.equal(await sel('card/base1-1').count(), 1);
    await hit(sel('new-page'));
    await hit(sel('page-picker'));
    await hit(sel('remove-empty-page'));
    await index(4,1);
    const unsorted=await read();
    await hit(sel('sort-binder'));
    await checkViewports('sort');
    await p.locator('#dialog button[value=close]').click();
    assert.deepEqual((await read()).settings.binderCards,unsorted.settings.binderCards);
    const sort=async order=>{
      await hit(sel('sort-binder'));
      await p.locator('[name=binder-order][value="'+order+'"]').check();
      await hit(sel('confirm'));
    };
    await sort('price-high');
    await index(0);
    const high=await read();
    assert.equal(high.settings.binderCards[0],'base1-27');
    assert.deepEqual(high.settings.binderCards.slice(28),Array(17).fill(null));
    assert.deepEqual(high.owned,unsorted.owned);
    await hit(sel('undo-move'));
    await index(4,1);
    assert.deepEqual((await read()).settings.binderCards,unsorted.settings.binderCards);
    await sort('rarest');
    await index(0);
    const rare=await read();
    assert.equal(rare.settings.binderCards[0],'base1-22');
    await sort('common');
    assert.equal((await read()).settings.binderCards[0],'base1-28');
    await hit(sel('undo-move'));
    assert.deepEqual((await read()).settings.binderCards,rare.settings.binderCards);
    await sort('price-low');
    const low=(await read()).settings.binderCards;
    assert.equal(low.indexOf('base1-27'),26);
    assert.equal(low.indexOf('base1-28'),27);
    await p.reload();
    await hit(sel('my-binder'));
    await index(0);
    assert.deepEqual((await read()).settings.binderCards,low);
    assert.deepEqual((await read()).owned,unsorted.owned);
    await p.route('**/market-prices.json',route=>route.abort());
    await p.reload();
    await hit(sel('my-binder'));
    await sort('price-high');
    await p.getByText(/Prices unavailable/).waitFor();
    assert.deepEqual((await read()).settings.binderCards,low);
    await sort('common');
    assert.equal((await read()).settings.binderCards[0],'base1-26');
    console.log(engine.name(),'Binder sort by price and rarity, cancel, undo, reload and unavailable prices passed');
    assert.deepEqual(errors, []);
    console.log(engine.name(), '3×3 pages, swipes, keyboard, reader, cross-page moves, swaps, undo and empty pages passed');
  } finally {
    await browser.close();
  }
}
