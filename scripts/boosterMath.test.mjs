import {
  cards,
  sets,
  setById,
  cardById,
} from '../public/Games/BoosterMath/library.mjs';
import test from 'node:test';
import { buildPriceIndex } from '../public/Games/BoosterMath/card-market.mjs';
import { binderPacks } from '../public/Games/BoosterMath/products.mjs';
import { ballWait, refillTimes, refillClock } from '../public/Games/BoosterMath/ball-cooldowns.mjs';
import { ballInventory, buyReward } from '../public/Games/BoosterMath/vault.mjs';
import {
  planPhotos,
  maxPhotoBytes,
} from '../public/Games/BoosterMath/photo-library.mjs';
import assert from 'node:assert/strict';
import { refillMs } from '../public/Games/BoosterMath/energy.mjs';
import {
  modes,
  levels,
  products,
  ballStyles,
  prizeAt,
  boosterTiers,
} from '../public/Games/BoosterMath/catalog.mjs';
import {
  currentQuestion,
  question,
} from '../public/Games/BoosterMath/math.mjs';
import {
  fresh,
  start,
  answer,
  advance,
  openPack,
  summon,
  openSummon,
  valid,
  migrate,
  updateDay,
} from '../public/Games/BoosterMath/progress.mjs';
const numeric = (v) =>
  v
    .split('/')
    .map(Number)
    .reduce((a, b) => a / b);
test('home volume migrates independently and preserves an explicit mute', () => {
  const old = fresh();
  delete old.settings.homeMusic;
  old.settings.music = 14;
  assert.equal(migrate(old).settings.homeMusic, fresh().settings.homeMusic);
  assert.equal(old.settings.music, 14);
  old.settings.homeMusic = 0;
  assert.equal(migrate(old).settings.homeMusic, 0);
  old.settings.homeMusic = 101;
  assert.throws(() => migrate(old));
});
function expected(q) {
  const n = q.expression.match(/\d+/g)?.map(Number) || [];
  switch (q.kind) {
    case 'add':
      return n[0] + n[1];
    case 'sub':
      return n[0] - n[1];
    case 'mul':
      return n[0] * n[1];
    case 'div':
      return n[0] / n[1];
    case 'missing':
      return n[1] - n[0];
    case 'multi':
      return n[0] * n[1] + n[2];
    case 'pattern':
      return n[3] + n[1] - n[0];
    case 'fraction':
      return q.depth ? n[0] / n[1] + n[2] / n[3] : q.model[0] / q.model[1];
  }
}
test('40,000 equations have exactly one numerically correct choice, reproducible order and bounded early arithmetic', () => {
  for (const mode of Object.keys(modes))
    for (const depth of levels.keys()) {
      const positions = new Set();
      for (let i = 0; i < 1000; i++) {
        const seed = Math.imul(i + 37, 2654435761) >>> 0,
          q = question(mode, depth, seed);
        const compare = (v) => Math.abs(numeric(v) - expected(q)) < 1e-10;
        assert.ok(compare(q.answer));
        assert.equal(new Set(q.options.map(numeric)).size, 4);
        assert.equal(q.options.filter(compare).length, 1);
        positions.add(q.options.indexOf(q.answer));
        if (depth < 2 && ['add', 'sub'].includes(q.kind))
          assert.ok(numeric(q.answer) <= (depth ? 20 : 10));
        if (i === 1) assert.deepEqual(question(mode, depth, seed), q);
      }
      assert.equal(positions.size, 4);
    }
});
function solve(s) {
  const r = s.session,
    q = currentQuestion(r);
  assert.ok(answer(s, r.seed, q.answer));
  assert.equal(answer(s, r.seed, q.answer), false);
  return advance(s);
}
test('retry, practice, points, levels and local-day reset', () => {
  const s = fresh();
  start(s, { mode: 'add', depth: 0, style: 'practice', pack: 'base1' });
  const r = s.session,
    q = currentQuestion(r);
  answer(
    s,
    r.seed,
    q.options.find((x) => x !== q.answer),
  );
  assert.equal(r.feedback, 'retry');
  assert.equal(s.solved, 0);
  assert.equal(s.attempts, 1);
  assert.equal(answer(s, r.seed, r.tried[0]), false);
  assert.equal(s.attempts, 1);
  for (let i = 0; i < 5; i++) solve(s);
  assert.equal(s.attempts, 6);
  assert.equal(s.stats.add.first, 4);
  assert.equal(s.packs.length, 0);
  assert.equal(s.journey.points, 75);
  assert.equal(s.gems, 0);
  assert.equal(s.journey.lifetimePoints, 75);
  s.daily.date = '2000-01-01';
  updateDay(s);
  assert.deepEqual(s.daily.claimed, []);
  assert.equal(s.daily.solved, 0);
  assert.ok(valid(s));
});
test('legacy gems convert only once and overlapping experience preserves lifetime points without re-paying points', () => {
  const player = fresh();
  delete player.journey.lifetimePoints;
  player.journey.points = 42;
  player.journey.cashCents = 125;
  player.xp = 915;
  player.gems = 7;
  const result = migrate(player);
  assert.equal(result.journey.points, 49);
  assert.equal(result.journey.cashCents, 125);
  assert.equal(result.journey.lifetimePoints, 922);
  assert.equal(result.gems, 0);
  assert.deepEqual(migrate(structuredClone(result)), result);
  assert.equal(migrate({version:0, name:'Learner', xp:220}).journey.points, 220);
  for (const gems of [-1, 0.5, '7']) assert.throws(() => migrate({...fresh(), gems}));
});

test('new beginner rounds start small and old saved equations keep their original operands', () => {
  const s = fresh();
  start(s, { mode: 'add', depth: 0, style: 'practice', pack: 'base1' });
  for (let i = 0; i < 5; i++) {
    assert.ok(currentQuestion(s.session).answer <= 5);
    solve(s);
  }
  start(s, { mode: 'add', depth: 0, style: 'practice', pack: 'base1' });
  assert.equal(s.session.warmup, false);
  delete s.settings.autoAdvance;
  delete s.session.warmup;
  delete s.session.tried;
  const restored = migrate(s);
  assert.equal(restored.settings.autoAdvance, true);
  assert.deepEqual(
    currentQuestion(restored.session),
    question('add', 0, s.session.seed),
  );
});
test('offline print IDs stay distinct across languages and filenames', () => {
  assert.ok(sets.length >= 326 && cards.length >= 34800);
  assert.equal(
    new Set(cards.map((c) => c.id.toLowerCase())).size,
    cards.length,
  );
  for (const c of cards) {
    assert.equal(cardById[c.id], c);
    assert.ok(setById[c.series].cards.includes(c));
    assert.match(c.id, /^[a-zA-Z0-9!%._-]+$/);
  }
});
test('numbered scans are opt-in, edition-specific and keep existing photos', () => {
  const prints = setById.base1st.cards;
  const byId = new Map([...prints,...setById.base1.cards].map(c => [c.id,c]));
  const files = prints.map(c => ({name:c.num.padStart(3,'0')+'.png',size:512}));
  assert.equal(planPhotos(files,byId,new Set()).matches.size,0);
  const plan = planPhotos(files,byId,new Set(),'base1st');
  assert.equal(plan.cards,102);
  for (const [i,card] of prints.entries()) assert.equal(plan.matches.get(card.id),files[i]);
  const bad = ['004.jpg','base1-5.jpg','103.jpg','000.png','pack-base1st.jpg','bad.txt'];
  const mixed = planPhotos([...files,...bad.map(name=>({name,size:300}))],byId,new Set(['base1st-8']),'base1st');
  assert.equal(mixed.cards,100);
  assert.equal(mixed.saved,1);
  assert.ok(!mixed.matches.has('base1st-4') && !mixed.matches.has('base1st-8'));
  assert.ok(!mixed.matches.has('base1-5') && !mixed.matches.has('pack:base1st'));
});
test('bulk matches every catalog ID and set folder without crossing languages', () => {
  const byId = new Map(
    cards.map((c) => [c.id.toLowerCase(), { ...c, set: setById[c.series] }]),
  );
  const file = (path, size = 100) => ({
    name: path.split('/').at(-1),
    webkitRelativePath: path,
    size,
  });
  for (const make of [
    (c) => c.id + '.jpg',
    (c) => 'Library/' + c.series + '/' + c.num + '.png',
    (c) => {
      const set = setById[c.series];
      return (
        'Photos/' +
        set.lang +
        '/' +
        set.code +
        '/' +
        c.id.slice(set.id.length + 1) +
        '.jpg'
      );
    },
  ]) {
    const files = cards.map((c) => file(make(c)));
    const { matches } = planPhotos(files, byId, new Set());
    assert.equal(matches.size, cards.length);
    cards.forEach((c, i) => assert.equal(matches.get(c.id), files[i]));
  }
  const batch = [
    'en/Base Set/Charizard.png',
    'en/base1/pack.webp',
    'base1/sleeve.jpg',
    'base1/box.jpg',
    'base1/product-trainer.jpg',
    'ja/S12a/001.jpg',
    'base1/2.png',
    'base1/002.webp',
    'base1-1.png',
    'ja/base1/4.png',
    'ja/S12a/base1-8.jpg',
    'base1/5.svg',
    'wrong.jpg',
  ].map((path) => file(path));
  batch.push(file('base1-3.jpg', maxPhotoBytes + 1));
  const plan = planPhotos(batch, byId, new Set(['base1-1']));
  assert.deepEqual(
    [...plan.matches.keys()],
    [
      'base1-4',
      'pack:base1',
      'sleeve:base1',
      'product:display:base1',
      'product:trainer:base1',
      'ja_S12a-001',
    ],
  );
  assert.equal(plan.bytes, 600);
  assert.equal(plan.cards, 2);
  assert.equal(plan.saved, 1);
  assert.equal(plan.skipped, 8);
});
test('saved winnings and incomplete legacy reveals survive migration', () => {
  const s = fresh();
  start(s, { mode: 'add', depth: 0, style: 'practice', pack: 'base1' });
  s.session.pack = 'ember';
  delete s.selected;
  s.packs.push({ id: 'violet', xp: 50 });
  s.owned['storm-0'] = { count: 5, date: '2026-12-14' };
  s.favorites = ['storm-0'];
  s.reveal = {
    pack: 'storm',
    items: Array.from({ length: 5 }, () => ({ id: 'storm-0', isNew: false })),
    xp: 50,
    phase: 'reveal',
    index: 2,
    flipped: true,
  };
  const restored = migrate(structuredClone(s));
  assert.equal(restored.selected, 'base1');
  assert.equal(restored.session.pack, 'base1');
  assert.equal(restored.packs[0].id, 'sv08.5');
  assert.equal(restored.reveal.pack, 'archive');
  assert.equal(restored.owned[restored.favorites[0]].count, 5);
  assert.ok(valid(restored));
});
test('a missing card is never forced and set completion still pays exactly once', () => {
  for (const pack of [
    'base1',
    'ja_S12a',
    sets.find((x) => x.cards.length === 1).id,
  ]) {
    const s = fresh();
    const set = setById[pack];
    const photos = new Set([set.cards.at(-1).id]);
    const last = set.cards.at(-1).id;
    for (const card of set.cards.slice(0,-1)) s.owned[card.id] = {count:1, date:'2026-12-15'};
    let completed = 0;
    for (let n = 0; n < 3; n++) {
      start(s, { mode: 'mixed', depth: 4, style: 'adventure', pack }, n * refillMs);
      for (let j = 0; j < 5; j++) solve(s);
      const before = s.journey.points;
      s.settings.photosOnly = n > 0;
      openPack(s, pack, () => .5, n ? photos : new Set());
      const receipt = s.reveal;
      assert.equal(receipt.items.length, 5);
      assert.equal(receipt.xp, 0);
      assert.equal(s.packs.length, 0);
      if (!n && set.cards.length > 1) {
        assert.ok(!s.owned[last]);
        assert.equal(new Set(receipt.items.map(c => c.id)).size, 5);
      } else assert.ok(receipt.items.every(c => c.id === last));
      if (receipt.completed) {
        completed++;
        assert.ok(s.journey.points >= before + 100);
      } else if (n === 2) assert.equal(s.journey.points, before);
      openPack(s, pack);
      assert.equal(s.reveal, receipt);
      assert.ok(valid(s));
      s.reveal = null;
    }
    assert.equal(completed, 1);
    assert.equal(Object.keys(s.owned).length, set.cards.length);
    assert.deepEqual(s.badges, []);
  }
});
test('retired rounds cannot start or resume, ordered adventure still works', () => {
  for (const style of [
    'learn',
    'ten',
    'mix',
    'accuracy',
    'best',
    'timed',
    'adventure',
  ]) {
    const s = fresh();
    start(s, {
      mode: 'mixed',
      depth: 2,
      pack: 'base1',
      style,
      stage: style === 'adventure' ? 0 : null,
    });
    if (style !== 'adventure') {
      assert.equal(s.session,null);
      s.session={style,goal:10,feedback:'correct',done:10,pack:'base1st'};
      const restored=migrate(s);
      assert.equal(restored.session,null);
      assert.deepEqual(restored.packs,[]);
      continue;
    }
    const goal = s.session.goal;
    for (let i = 0; i < goal; i++) solve(s);
    assert.equal(s.packs.length, 1);
    assert.equal(s.stage, style === 'adventure' ? 1 : 0);
    assert.equal(s.best, goal === 10 ? 10 : 0);
    assert.ok(valid(s));
  }
});
test('starter balls, old rewards and spending survive reloads without free refills', () => {
  const s = fresh();
  const starter = { red: 1, blue: 1, yellow: 0, purple: 0 };
  assert.deepEqual(ballInventory(s.journey), starter);
  for (const color of ['yellow', 'purple', 'unknown']) {
    assert.equal(summon(s, color), undefined);
  }
  assert.deepEqual(s.summons, []);
  assert.ok(summon(s, 'blue'));
  assert.ok(summon(s, 'red'));
  const saved = migrate(structuredClone(s));
  assert.deepEqual(ballInventory(saved.journey), {red:0,blue:0,yellow:0,purple:0});
  assert.equal(summon(saved, 'red'), undefined);
  assert.equal(summon(saved, 'blue'), undefined);
  assert.deepEqual(saved, s);
  const old = fresh();
  delete old.journey.ballCooldowns;
  delete old.journey.starterKit;
  delete old.journey.charms;
  old.journey.rounds = 3;
  old.journey.draws = { red: 1, purple: 2 };
  assert.deepEqual(ballInventory(migrate(structuredClone(old)).journey), {...starter, purple:1});
  old.journey.spentBalls = {red: 5};
  assert.equal(ballInventory(migrate(structuredClone(old)).journey).red, 1);
  const upgraded = migrate(structuredClone(old));
  assert.ok(summon(upgraded, 'purple'));
  assert.equal(ballInventory(migrate(structuredClone(upgraded)).journey).purple, 0);
  old.journey.spentBalls = {red:6, blue:1, purple:2};
  old.journey.boughtBalls = {yellow:3};
  assert.deepEqual(ballInventory(migrate(structuredClone(old)).journey), {red:0,blue:0,yellow:1,purple:0});
  for (const bad of [{red:7}, {red:-1}, {green:1}, {purple:2.5}, null, []]) {
    old.journey.spentBalls = bad;
    assert.throws(() => migrate(old));
  }
});
test('empty slots refill independently, never stack, and restart only on a successful summon', () => {
  const s = fresh();
  const j = s.journey;
  const start = j.ballCooldowns.purple;
  const times = {red:900_000, blue:3_600_000, yellow:21_600_000, purple:86_400_000};
  assert.deepEqual(refillTimes, times);
  assert.deepEqual(Object.values(times).map(refillClock), ['15:00','1:00:00','6:00:00','24:00:00']);
  assert.equal(refillClock(1), '0:01');
  assert.deepEqual(j.ballCooldowns, {yellow:start, purple:start});
  assert.ok(summon(s, 'red', () => 0, start));
  assert.ok(summon(s, 'blue', () => 0, start));
  assert.deepEqual(ballInventory(j, start + times.blue), {red:1, blue:1, yellow:0, purple:0});
  j.points = 10000;
  for (const [id, duration] of Object.entries(times)) {
    const ready = start + duration;
    assert.equal(ballWait(j, id, ready - 1), 1);
    assert.equal(summon(s, id, () => 0, ready - 1), undefined);
    assert.equal(ballInventory(j, ready)[id], 1);
    assert.equal(buyReward(s, id, undefined, ready), false);
    assert.equal(j.points, 10000);
    const later = ready + 10 * times.purple;
    assert.equal(ballInventory(j, later)[id], 1);
    assert.ok(summon(s, id, () => 0, later));
    assert.equal(ballWait(j, id, later), duration);
    assert.equal(summon(s, id, () => 0, later), undefined);
    assert.equal(ballWait(j, id, later + 1), duration - 1);
  }
  assert.ok(valid(s));
});
test('shop refills cancel the current wait and leave no banked time', () => {
  const s = fresh();
  const j = s.journey;
  j.points = 6000;
  const start = j.ballCooldowns.purple;
  const deadline = start + refillTimes.purple;
  assert.ok(buyReward(s, 'purple', undefined, deadline - 10));
  assert.equal(j.points, 3500);
  assert.equal(j.ballCooldowns.purple, undefined);
  assert.equal(buyReward(s, 'purple', undefined, deadline - 9), false);
  assert.equal(j.points, 3500);
  assert.ok(summon(s, 'purple', () => 0, deadline - 5));
  assert.equal(ballWait(j, 'purple', deadline), refillTimes.purple - 5);
});
test('reload restores elapsed waits and rejects malformed cooldown data', () => {
  const s = fresh();
  const now = Date.now();
  s.journey.ballCooldowns = {red: now - refillTimes.red, blue: now - 10000, purple: now + 60000};
  const j = migrate(structuredClone(s)).journey;
  assert.equal(j.ballCooldowns.red, undefined);
  assert.equal(j.ballCooldowns.blue, now - 10000);
  assert.ok(j.ballCooldowns.purple <= Date.now());
  for (const bad of [null, [], {foo:1}, {blue:-1}, {red:1.5}, {purple:'today'}, {yellow:Infinity}]) {
    s.journey.ballCooldowns = bad;
    assert.throws(() => migrate(s));
  }
});
test('every ball has the requested booster percentages, including exact roll boundaries', () => {
  const expected = {
    red: [70, 20, 7, 3, 0],
    blue: [0, 50, 30, 15, 5],
    yellow: [0, 0, 50, 35, 15],
    purple: [0, 0, 0, 0, 100],
  };
  assert.deepEqual(boosterTiers.map(t => t.name), ['Common', 'Rare', 'Elite', 'Legendary', 'Mythical']);
  for (const ball of ballStyles) {
    const counts = [0, 0, 0, 0, 0];
    for (let roll = 0; roll < 100; roll++) {
      const group = prizeAt(ball.boosters, roll);
      counts[boosterTiers.findIndex(t => t.name === group.name)]++;
    }
    assert.deepEqual(counts, expected[ball.id]);
    assert.equal(ball.boosters.reduce((sum, b) => sum + b.chance, 0), 100);
  }
});
test('no ball awards a shop-only pack, including the last Master Ball roll with Luck', () => {
  for (const ball of ballStyles) {
    for (const tier of ball.boosters) assert.ok(!tier.sets.includes('base1st'));
  }
  const s = fresh();
  const seen = new Set();
  for (const position of [0, 1/3, 2/3, 1 - Number.EPSILON]) {
    s.journey.ballCooldowns = {};
    const draws = [1 - Number.EPSILON, position];
    seen.add(summon(s, 'purple', () => draws.shift()).pack);
  }
  assert.deepEqual([...seen], ['swsh7', 'sv08.5', '30th']);
});

test('each ball spends once for a single photographed booster from its own tier', async () => {
  const { readFile, stat } = await import('node:fs/promises');
  const base = new URL('../public/Games/BoosterMath/', import.meta.url);
  const { assets } = JSON.parse(await readFile(new URL('asset-library.json', base), 'utf8'));
  const prices = buildPriceIndex(JSON.parse(await readFile(new URL('market-prices.json',base))));
  const pools = [
    ['red', 0, ['sv03', 'sv02', 'sv05']],
    ['blue', .499999, ['sv07', 'sv09', 'sv06']],
    ['yellow', .499999, ['sv08', 'swsh11', 'me02']],
    ['yellow', .50, ['sv10', 'me02.5', 'sv03.5', 'me06']],
    ['purple', 0, ['swsh7', 'sv08.5', '30th']],
  ];
  for (const [color, roll, ids] of pools) {
    for (const [i, id] of ids.entries()) {
      const art = assets.find(a => a.id === 'pack:' + id);
      assert.equal(art.kind, 'pack');
      for (const path of [art.file, art.thumb]) assert.ok((await stat(new URL(path, base))).size);
      const s = fresh();
      s.journey.charms.items.figure.hidden = true; // Check the base pools without a Luck boost.
      delete s.summons;
      assert.deepEqual(migrate(s).summons, []);
      s.journey.ballCooldowns = {};
      s.journey.points = 3000;
      const balance = ballInventory(s.journey);
      start(s, {mode:'add',depth:0,style:'practice',pack:s.selected});
      const before = structuredClone(s.session);
      const draw = () => {
        const rolls = [roll, (i+.5)/ids.length];
        return summon(s, color, () => rolls.shift());
      };
      const result = draw();
      assert.deepEqual(ballInventory(s.journey), {...balance, [color]: balance[color] - 1});
      assert.deepEqual(result, { product: 'booster', pack: id, left: 1, ...(color==='purple' && {master:true}) });
      assert.equal(draw(), undefined);
      assert.ok(buyReward(s, color));
      draw();
      assert.equal(s.summons.length, 1);
      assert.equal(result.left, 2);
      openSummon(s, 0, () => .1, new Set(), prices);
      openSummon(s, 0, () => .1, new Set(), prices);
      assert.equal(result.left, 1);
      assert.deepEqual(ballInventory(s.journey), {...balance, [color]: 0});
      assert.equal(s.reveal.items.length, 10);
      assert.ok(s.reveal.items.every(item => cardById[item.id].series === id));
      assert.equal(s.reveal.product, 'booster');
      assert.equal(s.reveal.pack, result.pack);
      assert.deepEqual(migrate(structuredClone(s)),s);
      assert.deepEqual(s.productOpens, {});
      assert.deepEqual(s.packs, []);
      assert.deepEqual(s.session, before);
    }
  }
});
test('featured boosters preserve the album language and reject malformed summons', () => {
  const s = fresh();
  s.journey.points = 120;
  s.selected = sets.find(set => set.lang === 'ja').id;
  const a = summon(s, 'red', () => 0);
  assert.ok(buyReward(s, 'red'));
  const b = summon(s, 'red', () => .999999);
  assert.notEqual(a.pack,b.pack);
  for (const item of [a,b]) assert.equal(setById[item.pack].lang,'en');
  assert.equal(setById[s.selected].lang, 'ja');
  assert.equal(summon(s,'unknown'),undefined);
  openSummon(s, 0);
  assert.deepEqual(s.summons,[a]);
  assert.equal(valid(s),true);
  for (const bad of [null, [null], [{...a,left:-1}], [{...a,left:.5}], [{...a,pack:'archive'}], [{...a,product:'none'}]])
    assert.throws(() => migrate({...s,summons:bad}));
  delete s.reveal.summoned;
  assert.equal(valid(s),false);
});
test('lifetime answers and old collector receipts never create spendable packs', () => {
  const s = fresh();
  s.solved = 500;
  for (const product of products) {
    s.productOpens[product.id] = 1;
    assert.equal(buyReward(s, product.id), false);
  }
  const restored = migrate(structuredClone(s));
  assert.deepEqual(binderPacks(restored), []);
  openPack(restored, restored.selected);
  openSummon(restored, 0);
  assert.equal(restored.reveal, null);
  assert.equal(restored.opened, 0);
  assert.deepEqual(restored.owned, {});
});

test('stored products spend one owned pack per reveal, even across a reload', () => {
  const s = fresh();
  delete s.productOpens;
  assert.deepEqual(migrate(s).productOpens, {});
  start(s, { mode: 'add', depth: 0, style: 'practice', pack: 'base1' });
  const session = structuredClone(s.session);
  s.packs.push({ id: 'base1', xp: 50 });
  assert.deepEqual(
    products.map((p) => p.count),
    [1, 1, 3, 2, 6, 4, 9, 36, 9, 16, 216],
  );
  for (const p of products) {
    s.summons.push({ pack: s.selected, product: p.id, left: p.count });
    for (let i = 0; i < p.count; i++) {
      openSummon(s, 0, () => 0);
      const v = s.reveal;
      assert.equal(v.items.length, 10);
      assert.equal(v.pack, s.selected);
      openSummon(s, 0);
      assert.equal(s.summons[0]?.left ?? 0, p.count - i - 1);
      assert.equal(s.reveal, v);
      v.index = 9;
      assert.deepEqual(migrate(structuredClone(s)).reveal, v);
      s.reveal = null;
    }
    openSummon(s, 0);
    assert.equal(s.reveal, null);
  }
  assert.deepEqual(s.session, session);
  assert.deepEqual(s.packs, [{ id: 'base1', xp: 50 }]);
  assert.equal(
    Object.values(s.owned).reduce((n, c) => n + c.count, 0),
    s.opened * 10,
  );
});
test('collector saves reject invalid counts and mismatched openings', () => {
  const s = fresh();
  s.solved = 5;
  s.summons.push({ pack: s.selected, product: 'booster', left: 1 });
  openSummon(s, 0);
  // A reveal started in an old build can finish, but its receipt is never a new pack.
  delete s.reveal.summoned;
  s.productOpens.booster = 1;
  assert.deepEqual(migrate(structuredClone(s)).reveal, s.reveal);
  assert.deepEqual(binderPacks(s), []);
  for (const bad of [
    { booster: 2 },
    { booster: -1 },
    { ultra: 1 },
    { other: 1 },
    null,
    {},
  ])
    assert.throws(() => migrate({ ...s, productOpens: bad }));
  s.reveal.items.pop();
  assert.equal(valid(s), false);
});
test('import validates nested records and migrates legacy progression', () => {
  assert.equal(migrate({ version: 0, name: 'Learner', xp: 220 }).xp, 220);
  for (const mutation of [
    (s) => (s.settings.motion = 'bad'),
    (s) => (s.owned.random = { count: 1 }),
    (s) => s.packs.push({ id: 'fake', xp: 0 }),
    (s) => s.favorites.push('__proto__'),
    (s) => (s.selected = 'archive'),
    (s) => (s.version = 2),
    (s) => (s.session = {}),
    (s) => (s.xp = -1),
    (s) => (s.unexpected = 'x'),
  ]) {
    const s = fresh();
    mutation(s);
    assert.throws(() => migrate(s));
  }
});
