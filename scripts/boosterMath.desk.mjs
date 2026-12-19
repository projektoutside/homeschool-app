import assert from 'node:assert/strict';
import { saveKey } from '../public/Games/BoosterMath/save-slot.mjs';
import { makePng } from './boosterMath.fixtures.mjs';
const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const url = new URL('Games/BoosterMath/index.html', process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/').href;
const sizes = [
  [320,568], [384,824], [393,852], [390,844], [844,390], [768,1024], [1024,768], [1295,701],
  [1440,900], [1086,1448], [390,844],
];

for (const engine of [chromium, webkit]) {
  const browser = await engine.launch(engine === chromium ? {chromiumSandbox:true} : {});
  try {
    const p = await browser.newPage({hasTouch:true, reducedMotion:'reduce'});
    p.setDefaultTimeout(8000);
    const errors = [];
    p.on('pageerror', e => errors.push(e.message));
    const piece = id => p.locator('[data-piece="' + id + '"]');
    const desk = id => p.locator('[data-desk="' + id + '"]:visible').tap();
    const edit = () => p.locator('.desk-dock [data-desk=arrange]').tap();
    const home = () => p.locator('collector-desk:not([editing])').waitFor();
    const style = p.locator('[data-window=style]');
    const shop = p.locator('[data-window=shop][open]');
    const category = name => shop.getByRole('button', {name, exact:true}).tap();
    const routes = {shop:'products', jobs:'jobs',
      binder:'my-binder', play:'campus', dex:'prints'};
    const counters = ['bank', 'cards', 'gems', 'badges'];
    const locked = [...Object.keys(routes), ...counters];
    const props = ['mat','plant','lamp','pencils','stack','figure'];
    const buttonBounds = () => Promise.all(locked.map(id => piece(id).boundingBox()));
    const wallpaper = id => p.locator('.room-backdrop[data-wall="' + id + '"]').waitFor();
    const center = async id => {
      const r = await piece(id).boundingBox();
      return { x: r.x + r.width/2, y: r.y + r.height/2 };
    };
    const drag = async (id, x, y, touch = false) => {
      const a = await center(id);
      if (touch && engine === chromium) {
        const client = await p.context().newCDPSession(p);
        const send = (type, touchPoints) => client.send('Input.dispatchTouchEvent', {type, touchPoints});
        await send('touchStart', [a]);
        for (let i = 1; i <= 8; i++) {
          await send('touchMove', [{ x: a.x + (x - a.x)*i/8, y: a.y + (y - a.y)*i/8 }]);
        }
        await p.waitForTimeout(100); // Lift after the move, without a fling.
        await send('touchEnd', []);
        await client.detach();
      } else {
        await p.mouse.move(a.x, a.y);
        await p.mouse.down();
        await p.mouse.move(x, y, {steps: 5});
        await p.mouse.up();
      }
    };
    await p.goto(url);
    await home();
    const icons = p.locator('[data-piece=jobs] img, .desk-controls img');
    assert.deepEqual(await icons.evaluateAll(async images => {
      await Promise.all(images.map(image => image.decode()));
      return images.map(image => image.getAttribute('src')).sort();
    }), ['art/edit-desk.svg', 'art/jobs.png', 'art/settings.svg']);
    const balances = p.locator('.desk-dock strong');
    assert.deepEqual(await balances.allTextContents(), ['$0.00', '$0.00']);
    assert.deepEqual(await p.locator('.room-piece.prop').evaluateAll(els => els.map(el => el.dataset.piece)), ['figure']);
    assert.match(await p.locator('.luck-readout').innerText(), /Luck 3%/);
    // Players with the original starter desk keep all six of their decorations.
    await p.evaluate(async () => (await import('./store.mjs')).transaction(s => {
      delete s.journey.starterKit;
      delete s.journey.charms;
    }));
    await p.reload();
    await home();
    assert.equal(await piece('rewards').count(), 0);
    assert.equal(await p.getByRole('button', {name:/^(Stash|Quests|Packs|Explorer)$/}).count(), 0);
    assert.equal(await p.locator('.room-piece.shortcut').count(), 5);
    assert.equal(await p.locator('[data-act=profile]').count(), 0);
    await p.locator('.desk-dock [data-act=settings]').tap();
    await p.locator('#shell[data-page=settings]').waitFor();
    assert.equal(await p.locator('[data-act=profile], #nickname').count(), 0);
    assert.doesNotMatch(await p.locator('#main').textContent(), /Explorer|Player profile/i);
    await p.locator('[data-act=dashboard]').tap();
    await p.locator('#shell[data-page=dashboard]').waitFor();
    assert.match(await p.locator('#main').innerText(), /Distinct cards/);
    await p.locator('[data-act=achievements]').tap();
    await p.locator('#shell[data-page=achievements]').waitFor();
    assert.doesNotMatch(await p.locator('#main').innerText(), /Explorer/i);
    await p.locator('#nav [data-act=home]').tap();
    await home();
    for (const [width,height] of sizes) {
      await p.setViewportSize({width,height});
      await p.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
      const bad = await p.evaluate(() => {
        const nodes = [...document.querySelectorAll('.room-piece,.desk-dock button')];
        return nodes.filter(el => {
          const r = el.getBoundingClientRect();
          return r.left < 0 || r.top < 0 || r.bottom > innerHeight || r.right > innerWidth ||
            !el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
        }).map(el => el.dataset.piece || el.outerHTML.slice(0,80));
      });
      assert.deepEqual(bad, [], engine.name() + ' ' + width + 'x' + height + ' ' + bad);
      const icons = await p.locator('.ball-count > svg').evaluateAll(nodes => nodes.map(svg => {
        const r = svg.getBoundingClientRect();
        const counter = svg.parentElement.getBoundingClientRect();
        const pad = counter.height * .075;
        return r.width > 0 && Math.abs(r.width - r.height) < 1 &&
          Math.abs(r.left - counter.left - pad) < 1 && Math.abs(r.top - counter.top - pad) < 1 &&
          Math.abs(r.height - counter.height * .85) < 1;
      }));
      assert.deepEqual(icons, counters.map(() => true), 'four smaller icons stay centered in their original tap areas');
      assert.ok(await p.locator('.desk-controls button').evaluateAll(nodes =>
        nodes.every(button => button.scrollWidth <= button.clientWidth + 1)), 'dock buttons fit ' + width);
      const dock = await p.locator('.desk-dock').boundingBox();
      const amounts = await balances.evaluateAll(nodes => nodes.map(el => {
        const r = el.getBoundingClientRect();
        const panel = el.parentElement;
        return r.width > 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth &&
          panel.scrollWidth <= panel.clientWidth + 1;
      }));
      assert.deepEqual(amounts, [true, true], 'home balances fit ' + width);
      const plane = await p.locator('.desk-plane').boundingBox();
      const row = await Promise.all(['binder','play','dex'].map(id => piece(id).boundingBox()));
      const centers = row.map(r => r.y + r.height / 2);
      assert.ok(Math.max(...centers) - Math.min(...centers) < 1, 'desk buttons stay level');
      assert.ok(centers[1] > plane.y + plane.height * .75, 'buttons near front of desk');
      assert.ok(row.every(r => r.y + r.height < dock.y), 'buttons clear the bottom controls');
      const points = await p.locator('.desk-points').boundingBox();
      assert.ok(points.y + points.height <= (await piece('shop').boundingBox()).y, 'points above shop');
      await piece('jobs').tap({trial:true});
      await piece('shop').tap();
      assert.deepEqual(await shop.locator('.shop-name').allTextContents(), ['Props', 'Wallpaper', 'Poke Balls', 'Card Packs']);
      assert.ok(await shop.evaluate(d => d.scrollWidth <= d.clientWidth + 1 && d.scrollHeight <= d.clientHeight + 1), 'shop fits ' + width);
      await desk('close');
    }
    const bounds = await buttonBounds();
    await piece('shop').tap();
    await category('Props');
    assert.equal(await shop.locator('[data-prop-choice]').count(), 6);
    await category('Plant');
    await p.locator('[data-piece=plant].picked').waitFor();
    await desk('cancel');
    await piece('shop').tap();
    await category('Wallpaper');
    await category('Sunset');
    await wallpaper('sunset');
    await desk('cancel');
    await wallpaper('studio');
    await piece('shop').tap();
    await category('Poke Balls');
    await shop.locator('[data-shop=lamps]').tap();
    await category('Master Ball');
    await piece('lamp').locator('.lamp-ball').waitFor();
    await desk('save');
    await home();
    await p.reload();
    await home();
    assert.equal(await piece('lamp').getAttribute('data-ball'), 'purple');
    await piece('shop').tap();
    await category('Poke Balls');
    await desk('shop-back');
    await category('Card Packs');
    await p.locator('#shell[data-page=products]').waitFor();
    assert.equal(await p.locator('.pack-option').count(), 16);
    await p.locator('[data-act=pack-odds]').tap();
    assert.deepEqual(await p.locator('.pack-odds tbody tr td:last-child').allTextContents(),
      ['—', '—', '—', '—', '100%']);
    await p.locator('#dialog [value=close]').tap();
    await p.locator('[data-act="preview-booster/30th"]').tap();
    const preview = p.locator('#dialog .package-viewer');
    assert.equal(await preview.locator('h2').innerText(), '30th Celebration');
    await preview.locator('local-photo[data-id="pack:30th"] img.framed-pack').evaluate(img => img.decode());
    await p.locator('#dialog [value=close]').tap();
    await p.locator('[data-act=show-shelf]').tap();
    assert.equal(await p.locator('.product-tile').count(), 11);
    await p.locator('[data-act=show-boosters]').tap();
    await p.locator('.shelf-header [data-act=shop]').tap();
    await shop.waitFor();
    await desk('close');
    // Simulate a room saved by the previous version, including old button edits.
    const layoutKey = saveKey('layout');
    await p.evaluate(({ids, key}) => localStorage.setItem(key, JSON.stringify({
      wall:'lagoon', items:Object.fromEntries(ids.map(id => [id,{x:.5,y:.5,size:1.3,hidden:true}]))
    })), {ids:locked, key:layoutKey});
    await p.reload();
    await home();
    await wallpaper('lagoon');
    assert.deepEqual(await buttonBounds(), bounds, 'ignore old button changes');
    const roomSave = () => p.evaluate(key => localStorage.getItem(key), layoutKey);
    const beforeTaps = await roomSave();
    const running = id => piece(id).locator('.prop-fx').evaluate(fx => fx.getAnimations().length);
    await piece('lamp').tap();
    assert.equal(await running('lamp'), 0, 'respect reduced motion');
    await p.emulateMedia({reducedMotion:'no-preference'});
    for (const id of props) {
      const prop = piece(id);
      const start = await prop.boundingBox();
      assert.equal(await prop.getAttribute('data-act'), null);
      assert.equal(await prop.getAttribute('data-desk'), null);
      await prop.tap();
      assert.equal(await running(id), 1, id + ' plays on tap');
      await prop.press('Enter');
      assert.equal(await running(id), 1, id + ' restarts without stacking effects');
      assert.deepEqual(await prop.boundingBox(), start);
      assert.equal(await p.locator('dialog[open], collector-desk[editing]').count(), 0);
      assert.equal(await p.locator('#shell').getAttribute('data-page'), 'home');
    }
    await p.waitForFunction(() => [...document.querySelectorAll('.prop-fx')].every(el => !el.getAnimations().length));
    assert.equal(await roomSave(), beforeTaps, 'props must not change the room');
    await p.emulateMedia({reducedMotion:'reduce'});
    await piece('jobs').tap();
    assert.equal(await p.locator('.job-rewards').count(), 0);
    await p.locator('#nav [data-act=home]').tap();
    await piece('shop').tap();
    await category('Props');
    await desk('showcase');
    await p.locator('[data-window=showcase][open]').waitFor();
    await desk('close');
    const initial = await center('lamp');
    await edit();
    await desk('style');
    await style.locator('[data-lamp-switch]').uncheck();
    await desk('close');
    assert.equal(await p.locator('#shell').getAttribute('data-lamp'), 'off');
    await desk('undo');
    assert.equal(await p.locator('#shell').getAttribute('data-lamp'), 'on');
    for (const id of locked) {
      await piece(id).press('Shift+ArrowRight');
      await drag(id, 169, 245);
    }
    assert.deepEqual(await buttonBounds(), bounds, 'mouse and arrows cannot move fixed buttons');
    assert.equal(await p.locator('[data-desk=undo]').isDisabled(), true);
    for (const id of counters) {
      await piece(id).tap();
      if (id === 'gems' || id === 'badges') {
        assert.match(await p.locator('#dialog').innerText(), /Free refill in/);
        await p.locator('#dialog [value=close]').tap();
        assert.equal(await p.locator('.summon').count(), 0);
        continue;
      }
      await p.locator('.summon.revealed [value=keep]').tap();
      await p.locator('.summon').waitFor({state:'detached'});
    }
    assert.deepEqual(await p.locator('.ball-count b').allTextContents(), ['×0','×0','×0','×0']);
    if (process.env.BOOSTER_QA)
      await p.screenshot({path: process.env.BOOSTER_QA + '/locked-' + engine.name() + '.jpg'});
    await drag('lamp', 196, 620);
    assert.deepEqual(await buttonBounds(), bounds, 'props leave Play in place');
    await piece('play').tap({trial:true});
    await desk('undo');
    await drag('lamp', 185, 422, true);
    assert.ok(Math.abs((await center('lamp')).x - 185) < 3, 'drag the lamp');
    await desk('undo');
    assert.deepEqual(await center('lamp'), initial);
    await drag('lamp', 185, 422);
    await piece('lamp').press('Shift+ArrowRight');
    assert.ok(Math.abs((await center('lamp')).x - 201) < 3, 'nudge');
    for (const [id, page] of Object.entries(routes)) {
      await piece(id).tap();
      if (id === 'shop') await category('Card Packs');
      await p.locator('#shell[data-page="' + page + '"]').waitFor();
      await p.locator(page === 'campus' ? '.campus-home' : '#nav [data-act=home]').tap();
      await p.locator('collector-desk[editing]').waitFor();
      assert.ok(Math.abs((await center('lamp')).x - 201) < 3, 'keep draft after ' + id);
    }
    assert.deepEqual(await buttonBounds(), bounds);
    await desk('style');
    assert.deepEqual(await style.locator('option').evaluateAll(nodes => nodes.map(n => n.value)), props);
    await style.locator('[data-wall-choice=cosmos]').tap();
    await style.locator('select').selectOption('pencils');
    await desk('hide');
    await piece('pencils').waitFor({state:'hidden'});
    await style.locator('select').selectOption('lamp');
    await style.locator('[type=range]').press('ArrowRight');
    assert.equal(await style.locator('output').innerText(), '105%');
    await desk('close');
    await desk('save');
    await home();
    await p.reload();
    await home();
    await wallpaper('cosmos');
    assert.deepEqual(await buttonBounds(), bounds, 'fixed after reload');
    const savedIds = Object.keys(JSON.parse(await roomSave()).items);
    assert.deepEqual(savedIds.sort(), ['lamp','pencils']);
    assert.ok(Math.abs((await center('lamp')).x - 201) < 3, 'remember placement');
    assert.equal(await piece('pencils').isVisible(), false);
    if (process.env.BOOSTER_QA)
      await p.screenshot({path: process.env.BOOSTER_QA + '/custom-' + engine.name() + '.jpg'});
    await p.setViewportSize({width:844,height:390});
    await p.waitForFunction(() => document.querySelector('[data-piece=lamp]').getBoundingClientRect().x > 350);
    for (const id of ['shop','jobs','binder','play','dex']) {
      await piece(id).tap({trial:true});
    }
    await p.setViewportSize({width:390,height:844});
    await p.waitForFunction(() => document.querySelector('[data-piece=lamp]').getBoundingClientRect().x < 250);
    assert.ok(Math.abs((await center('lamp')).x - 201) < 3, 'rotation keeps saved layout');
    await edit();
    await desk('reset');
    await wallpaper('studio');
    await desk('cancel');
    await wallpaper('cosmos');
    await edit();
    await desk('style');
    const file = style.locator('[type=file]');
    await file.setInputFiles({name:'wrong.png',mimeType:'image/png',buffer:Buffer.from('not a picture')});
    await style.getByText('Try a smaller', {exact:false}).waitFor();
    await wallpaper('cosmos');
    await file.setInputFiles({name:'wall.png',mimeType:'image/png',buffer:makePng()});
    await wallpaper('photo');
    await desk('close');
    await desk('save');
    await home();
    await p.reload();
    await home();
    await wallpaper('photo');
    assert.match(await p.locator('.wall-paper').evaluate(el => getComputedStyle(el).backgroundImage), /blob:/);
    await edit();
    await desk('reset');
    await desk('save');
    await home();
    await wallpaper('studio');
    assert.deepEqual(await center('lamp'), initial);
    assert.deepEqual(errors, []);
    console.log(engine.name() + ' points, shop, categories, lamp designs, animations, editing, drafts and reload passed');
  } finally {
    await browser.close();
  }
}
