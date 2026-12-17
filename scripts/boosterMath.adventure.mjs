import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fresh } from '../public/Games/BoosterMath/progress.mjs';

const { chromium, webkit, firefox } = await import(
  process.env.PLAYWRIGHT_MODULE || 'playwright'
);
const url = new URL(
  'Games/BoosterMath/index.html',
  process.env.BOOSTER_ROOT || 'http://127.0.0.1:5196/',
).href;
const sizes = [
  [320, 568],
  [360, 740],
  [393, 852],
  [390, 844],
  [844, 390],
  [667, 375],
  [768, 1024],
  [1024, 1366],
  [1366, 1024],
  [1440, 900],
];
const out = process.env.BOOSTER_QA;
if (out) await mkdir(out, { recursive: true });
for (const engine of [chromium, webkit, firefox]) {
  const b = await engine.launch(
    engine === chromium ? { chromiumSandbox: true } : {},
  );
  try {
    const ctx = await b.newContext({
      hasTouch: true,
      viewport: { width: 390, height: 844 },
      reducedMotion: engine === webkit ? 'reduce' : 'no-preference',
    });
    const p = await ctx.newPage();
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.setDefaultTimeout(25000);
    const visible = (id) =>
      p.locator('[data-act="' + id + '"]:visible').first();
    const tap = async (id) => {
      await visible(id).tap();
      await p.waitForSelector('#shell[aria-busy=false]');
    };
    const page = (id) => p.waitForSelector('#shell[data-page=' + id + ']');
    const achievements = async () => {
      await tap('quests');
      await tap('achievements');
    };
    const text = (sel) => p.locator(sel).first().innerText();
    const shot = async (label) => {
      for (const [width, height] of sizes) {
        await p.setViewportSize({ width, height });
        const metrics = await p.locator('main').evaluate((e) => {
          const doc = document.documentElement;
          return [
            doc.scrollWidth - doc.clientWidth,
            doc.scrollHeight - doc.clientHeight,
            e.scrollWidth - e.clientWidth,
            e.scrollHeight - e.clientHeight,
          ];
        });
        assert.ok(
          metrics.slice(0, 3).every((n) => n <= 1),
          [label, width, engine.name(), metrics].join(' '),
        );
        if (['campus', 'leaders', 'gym', 'frost', 'ember', 'gym-board', 'gym-finish', 'board', 'combo', 'choose', 'level', 'finish', 'reveal'].includes(label))
          assert.ok(
            metrics[3] <= 1,
            [label, width, height, metrics[3], 'extra vertical space'].join(
              ' ',
            ),
          );
        if (['campus', 'leaders', 'gym', 'frost', 'ember'].includes(label)) {
          const covered = await p.locator('.campus-building, .campus-home, .leader-picker button, .gym-map button').evaluateAll(buttons =>
            buttons.filter(button => {
              const parts = [button, ...button.querySelectorAll('.campus-sign, .campus-master, .gym-node span, b')];
              return parts.some(el => {
                const rect = el.getBoundingClientRect();
                const hit = document.elementFromPoint(rect.left + rect.width/2, rect.top + rect.height/2);
                return rect.left < 0 || rect.right > innerWidth || rect.top < 0 || rect.bottom > innerHeight ||
                  rect.width < 1 || rect.height < 1 || hit?.closest('button') !== button;
              });
            }).map(button => button.dataset.act));
          assert.deepEqual(covered, [], engine.name() + ' ' + label + ' at ' + width + 'x' + height);
        }
        if (
          out &&
          (width === 390 || width === 844 || width === 320 || width === 1440) &&
          engine === chromium
        )
          await p.screenshot({
            path: join(out, label + '-' + width + '.jpg'),
            quality: 90,
          });
      }
      await p.setViewportSize({ width: 390, height: 844 });
    };
    const answer = async (wrong = false) => {
      await p.waitForSelector('.pick:enabled');
      const [a, sign, b] = (await text('.problem h1')).split(' ');
      const expected = {
        '+': Number(a) + Number(b),
        '−': a - b,
        '×': a * b,
        '÷': a / b,
      }[sign];
      const opts = (await p.locator('.pick').allTextContents()).map(Number);
      assert.equal(new Set(opts).size, 4);
      const idx = opts.indexOf(expected);
      assert.ok(idx >= 0);
      await tap('pick/' + ((idx + Number(wrong)) % 4));
    };
    await p.goto(url);
    await page('home');
    const energy = () => text('.desk-energy [data-bolt-count]');
    assert.equal(await energy(), '10/10');
    const counters = () => p.locator('.ball-count b').allTextContents();
    const noDraw = async () => {
      assert.equal(await p.locator('.loot, [data-act=discover], [data-act=skip-loot]').count(), 0);
      assert.doesNotMatch(await text('main'), /mystery ball/i);
    };
    assert.deepEqual(await counters(), ['×1', '×1', '×0', '×0']);
    await tap('play');
    await page('campus');
    const subjects = ['Math', 'ELA', 'Science', 'Social Studies'];
    assert.deepEqual(await p.locator('.campus-sign').allTextContents(), subjects);
    await shot('campus');
    for (const name of subjects.slice(1)) {
      const button = p.getByRole('button', { name, exact: true });
      await button.tap();
      const dialog = p.getByRole('dialog');
      assert.equal(await dialog.locator('strong').innerText(), name);
      assert.equal(await dialog.locator('h2').innerText(), 'Coming Soon!');
      await dialog.getByRole('button', { name: 'Close' }).tap();
      await page('campus');
    }
    await tap('subject/math');
    await page('leaders');
    await shot('leaders');
    assert.deepEqual(await p.locator('.leader-info b').allTextContents(), ['Master Leo', 'Master Skye', 'Master Kai', 'Master Nova']);
    assert.deepEqual(await p.locator('.leader-skill span').allTextContents(), ['Easy', 'Medium', 'Hard', 'Expert']);
    await p.locator('.leader-face').last().tap();
    assert.match(await text('.gym-invite p'), /Beat Master Kai at level 21/);
    await p.getByRole('button', { name: 'Close' }).tap();
    await p.locator('.leader-face').nth(1).tap();
    assert.match(await text('.gym-invite p'), /Beat Master Leo at level 7/);
    await p.getByRole('button', {name:'Close'}).tap();
    await p.locator('.leader-face').first().tap();
    await page('gym');
    await shot('gym');
    assert.equal(await p.locator('.gym-node:disabled').count(), 6);
    await tap('gym-level/1');
    await p.getByRole('button', { name: 'Close' }).tap();
    await tap('leaders');
    await tap('campus');
    await p.locator('[data-subject=math] .campus-sign').tap();
    await tap('choose');
    await page('choose');
    await noDraw();
    await shot('choose');
    await tap('op/add');
    await shot('level');
    await tap('level/0');
    await page('board');
    await p.waitForSelector('.countdown-number');
    await p.waitForSelector('.pick:enabled');
    assert.ok(Number(await text('.run-dial')) >= 58);
    await shot('board');
    await answer();
    await p.waitForSelector('.pick:enabled');
    assert.equal(await text('.run-combo b'), '1');
    assert.match(await text('.combo-clock strong'), /^[1-8]\.\ds$/);
    await shot('combo');
    await answer(true);
    assert.equal(await text('.time-lost'), '−1 second');
    assert.equal(await text('.run-combo b'), '0');
    await answer(true);
    assert.equal(await text('.time-lost'), '−2 seconds');
    await tap('hold');
    await p.waitForSelector('.run-pause');
    await p.reload();
    await p.waitForSelector('.run-pause');
    await tap('home');
    await tap('play');
    await page('campus');
    await tap('subject/ela');
    await p.keyboard.press('Escape');
    await page('campus');
    await tap('subject/math');
    await tap('resume');
    await tap('continue');
    await answer();
    await answer(true);
    assert.equal(await text('.time-lost'), '−1 second');
    await tap('hold');
    await tap('leave');
    await tap('confirm');
    await page('choose');
    await tap('style/practice');
    await tap('op/div');
    await tap('level/1');
    assert.equal(await p.locator('.combo-clock').count(), 0);
    for (let i = 0; i < 10; i++) await answer();
    await page('finish');
    await noDraw();
    await shot('finish');
    assert.equal(await text('.final-score'), '305');
    assert.match(await text('.run-data'), /100%/);
    await p.reload();
    await page('home');
    await achievements();
    await tap('vault');
    assert.equal(await text('[data-act=last-result]'), 'Last round');
    await tap('last-result');
    await page('finish');
    assert.equal(await text('.final-score'), '305');
    await noDraw();
    const expected = [1, 1, 0, 0];
    await tap('retry-run');
    await page('board');
    await answer();
    await tap('hold');
    await tap('leave');
    await tap('confirm');
    await tap('home');
    assert.equal(await energy(), '7/10', 'two starts and a retry, with no charge to resume');
    assert.deepEqual(await counters(), expected.map((n) => '×' + n));
    await achievements();
    await tap('vault');
    await shot('vault');
    assert.deepEqual(await p.locator('.ball-row b').allTextContents(), expected.map(n => '×' + n));
    await tap('ball-odds');
    assert.deepEqual(await p.locator('#dialog .ball-row b').allTextContents(), [
      '55%',
      '25%',
      '18%',
      '2%',
    ]);
    await p.locator('#dialog [value=close]').click();
    await tap('ball-set/3');
    await tap('market');
    await shot('market');
    assert.equal(await visible('buy/pack').count(), 0);
    await tap('products');
    await page('products');
    assert.equal(await p.locator('.pack-price').count(), 16);
    const earned = await p.evaluate(async () => (await (await import('./store.mjs')).transaction()).state.journey.points);
    assert.ok(earned > 305);
    // Add test funds to the same player without skipping the earned reward checks.
    await p.evaluate(async () => {
      const { transaction } = await import('./store.mjs');
      await transaction(s => { s.journey.points += 2000; });
    });
    await p.reload();
    await page('home');
    await tap('shop');
    await tap('market');
    await tap('products');
    await tap('preview-booster/sv03');
    await tap('shop-offer/sv03');
    assert.match(await text('.pack-budget'), /more needed/);
    await p.locator('#dialog [value=close]').tap();
    await tap('home');
    assert.equal(await text('.desk-points b'), (earned + 2000).toLocaleString('en-US'));
    await tap('play');
    await tap('subject/math');
    await tap('choose');
    await tap('sevens');
    for (let i = 0; i < 12; i++) await answer();
    await page('finish');
    await noDraw();
    assert.match(await text('.round-medals'), /Lucky seven/);
    await tap('choose');
    await tap('home');
    await tap('shop');
    await tap('market');
    await tap('buy/frost');
    await tap('home');
    await achievements();
    await tap('packs');
    await tap('bank-open');
    await tap('tear');
    await p.waitForSelector('.card-back');
    assert.equal(
      await p.locator('#shell').getAttribute('data-sleeve'),
      'frost',
    );
    await tap('all');
    await tap('results-album');
    await tap('quests');
    await tap('quest-tab/week');
    await tap('week/streak');
    assert.equal(await visible('week/streak').isDisabled(), true);
    await tap('achievements');
    await tap('journey');
    await shot('journey');
    await tap('home');
    await p.reload();
    await page('home');
    assert.equal(
      await p.locator('#shell').getAttribute('data-sleeve'),
      'frost',
    );
    await achievements();
    await tap('vault');
    assert.match(await text('.wallet'), /0\/25/);
    await tap('home');
    await tap('play');
    await tap('subject/math');
    await tap('gym-map/0');
    // Free Play wins haven't opened any of the six gates.
    assert.equal(await p.locator('.gym-node:enabled').count(), 1);
    const lastLevel = engine === chromium ? 7 : 2;
    for (let level = 1; level <= lastLevel; level++) {
      if (level === 2 || level === 7) {
        if (level === 7) {
          // Four Free Play starts and six gym levels used all ten bolts.
          await p.clock.install();
          await tap('next-level');
          await page('finish');
          assert.equal(await text('.energy-info h2'), 'Out of energy');
          assert.equal(await text('.energy-info [data-bolt-count]'), '0/10');
          await p.clock.fastForward('15:00');
          assert.equal(await text('.energy-info [data-bolt-count]'), '1/10');
          await p.locator('#dialog [value=close]').click();
        }
        await tap('next-level');
      } else {
        assert.equal(await visible('gym-level/7').isDisabled(), true);
        await tap('gym-level/' + level);
        await tap('confirm');
      }
      await page('board');
      assert.ok((await text('.run-header b')).startsWith('Level ' + level + ' ·'));
      if (level === 1) {
        await answer();
        await tap('hold');
        await p.waitForSelector('.run-pause');
        await p.reload();
        await p.waitForSelector('.run-pause');
        await tap('home');
        await tap('play');
        await tap('subject/math');
        await tap('resume');
        await tap('continue');
        await p.waitForSelector('.pick:enabled');
        assert.match(await text('.gym-question'), /Question 2 of 5/);
        assert.ok(Number(await text('.run-dial')) <= 50);
        await shot('gym-board');
      }
      for (let i = level === 1 ? 1 : 0; i < (level === 7 ? 10 : 5); i++) await answer();
      await page('finish');
      assert.equal(await text('.finish-title h1'), level === 7 ? 'Gym Champion!' : 'Level cleared!');
      assert.deepEqual(await p.locator('.finish-actions button').allTextContents(),
        [...(level < 7 ? ['Next Level'] : ['Next Map','Claim daily bundle']), 'Gym Map', 'Replay', 'Home']);
      if (level === 1) await shot('gym-finish');
      if (level !== 7) await noDraw();
      else {
        await visible('discover').waitFor();
        await p.reload();
        await page('home');
        assert.equal(await energy(), '0/10', 'the leader used the regenerated bolt');
        const credited = await counters();
        await achievements();
        await tap('vault');
        assert.equal(await text('[data-act=last-result]'), 'Reveal your mystery ball');
        await tap('last-result');
        await tap('discover');
        await p.waitForSelector('.loot.shown');
        await shot('reveal');
        const ball = await text('.loot h2');
        const index = ['Poké Ball', 'Great Ball', 'Ultra Ball', 'Master Ball'].indexOf(ball);
        assert.ok(index >= 0);
        expected[index]++;
        assert.deepEqual(credited, expected.map(n => '×' + n));
        assert.equal(await p.locator('.loot-img svg').count(), 1);
        assert.match(await text('.loot'), /NEW/);
        await tap('gym-map/1');
        await page('gym');
        assert.equal(await text('#gym-title'), 'Frost Peak');
        assert.equal(await p.locator('.gym-node:disabled').count(), 6);
        assert.ok(await visible('gym-level/8').isEnabled());
        assert.ok(await visible('gym-level/14').isDisabled());
        await shot('frost');
        await tap('gym-map/0');
        assert.equal(await text('#gym-title'), 'Math Gym');
      }
      if (level === 1 || level === 6) continue;
      if (level !== 7) await tap('gym');
      await page('gym');
      assert.equal(await p.locator('.gym-node.cleared').count(), level);
    }
    await tap('leaders');
    await tap('campus');
    await tap('home');
    assert.deepEqual(await counters(), expected.map(n => '×' + n));
    await p.locator('[data-piece=quests] .quest-ready').waitFor();
    await tap('quests');
    await page('quests');
    if (lastLevel === 7) {
      await tap('home');
      await tap('stash');
      const boxes = p.locator('.summon-list [data-act^="open-summon/"]');
      assert.equal(await boxes.count(), 1, 'only the actual gym prize is a new box');
      assert.equal(await p.locator('.summon-list [data-act^="stash-product/"]').count(), 0);
      await p.locator('[data-window=stats] [data-desk=close]').tap();
      await tap('quests');
      await tap('claim/leo');
      assert.equal(await visible('claim/leo').count(), 0);
      await tap('stash');
      await p.locator('[data-window=stats][open] [data-act^="open-summon/"]').first().waitFor();
      await p.locator('[data-window=stats] [data-desk=close]').tap();
    } else {
      assert.equal(await visible('claim/leo').count(), 0);
      assert.equal(await text('[data-act=quest-leo]'), 'Play level 3');
      await tap('home');
    }
    await achievements();
    await tap('vault');
    assert.deepEqual(await p.locator('.ball-row b').allTextContents(), expected.map(n => '×' + n));
    console.log(engine.name(), 'gym lock, pause, reload and progression passed');
    assert.deepEqual(errors, []);
    console.log(
      engine.name(),
      'timed pause and recover, practice, replay, sevens, loot, shop, inventory, sleeve, quests and 10 viewport widths passed',
    );
    if (engine === chromium) {
      // Resume just before Skye's challenge and play through to the third map.
      await p.evaluate(async () => {
        const { transaction } = await import('./store.mjs');
        await transaction(s => {
          s.journey.gymWins.push(5, 5, 5, 5, 5, 5);
          s.journey.rounds += 6;
          // The six intervening levels take place on another day.
          s.journey.energy.since -= 24 * 60 * 60 * 1000;
        });
      });
      await p.reload();
      await tap('play');
      await tap('subject/math');
      await tap('gym-map/1');
      assert.equal(await text('#gym-title'), 'Frost Peak');
      assert.equal(await visible('gym-map/2').count(), 0);
      await tap('gym-level/14');
      await tap('confirm');
      for (let i = 0; i < 10; i++) await answer();
      await page('finish');
      assert.equal(await text('.final-score'), '745');
      assert.equal(await text('.finish-actions button'), 'Next Map');
      await tap('gym-map/2');
      assert.equal(await text('#gym-title'), 'Ember Isle');
      assert.equal(await p.locator('.gym-node:disabled').count(), 6);
      assert.ok(await visible('gym-level/21').isDisabled());
      await shot('ember');
      await tap('gym-map/1');
      assert.ok(await visible('gym-map/0').isEnabled());
      await tap('gym-map/2');
      await tap('gym-level/15');
      assert.match(await text('.gym-invite'), /38 points/);
      await tap('confirm');
      for (let i = 0; i < 5; i++) await answer();
      await page('finish');
      await noDraw();
      assert.equal(await text('.final-score'), '291');
      await tap('gym');
      assert.ok(await visible('gym-level/16').isEnabled());
      await tap('leaders');
      await tap('campus');
      await tap('home');
      console.log('Frost Peak to Ember Isle, score scaling and map switching passed');
      const data = fresh();
      data.journey.points = 50000;
      data.journey.shards = 500;
      data.journey.rounds = 150;
      await tap('settings');
      await p
        .locator('#import')
        .setInputFiles({
          name: 'fixture.json',
          mimeType: 'application/json',
          buffer: Buffer.from(JSON.stringify(data)),
        });
      await tap('confirm');
      await page('home');
      await achievements();
      await tap('vault');
      for (const id of ['b00', 'b01', 'b02', 'b03', 'b04', 'b05'])
        await tap('craft/' + id);
      assert.match(await text('.quest-meter'), /Complete/);
      await tap('wear/b05');
      await tap('market');
      assert.equal(await visible('buy/pack').count(), 0);
      for (const id of ['royal', 'light', 'cove', 'pilot', 'aurora', 'comet'])
        await tap('buy/' + id);
      await tap('home');
      await p.waitForSelector('.desk-plane .firefly-jar');
      await p.reload();
      await page('home');
      await tap('play');
      await tap('subject/math');
      await tap('choose');
      await tap('op/sub');
      await tap('level/2');
      await p.waitForSelector('.run-board .gem-orb.royal');
      await answer();
      await tap('hold');
      await tap('home');
      await achievements();
      await tap('vault');
      assert.equal(await visible('wear/b05').innerText(), 'Unequip');
      assert.deepEqual(errors, []);
      console.log(
        'craft, full set, bonus, equipping, custom room and saved ball passed',
      );
    }
  } finally {
    await b.close();
  }
}
