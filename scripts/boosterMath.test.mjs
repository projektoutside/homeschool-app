import test from 'node:test';
import assert from 'node:assert/strict';
import {
  modes,
  levels,
  products,
  series,
  levelOf,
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
  openProduct,
  claimQuest,
  valid,
  migrate,
  updateDay,
} from '../public/Games/BoosterMath/progress.mjs';
const numeric = (v) =>
  v
    .split('/')
    .map(Number)
    .reduce((a, b) => a / b);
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
test('retry, practice, XP, levels, quests and local-day reset', () => {
  const s = fresh();
  start(s, { mode: 'add', depth: 0, style: 'practice', pack: 'ember' });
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
  assert.equal(s.xp, 90);
  claimQuest(s, 'solved');
  claimQuest(s, 'solved');
  assert.equal(s.gems, 3);
  assert.equal(levelOf(s.xp), 2);
  s.daily.date = '2000-01-01';
  updateDay(s);
  assert.deepEqual(s.daily.claimed, []);
  assert.equal(s.daily.solved, 0);
  assert.ok(valid(s));
});
test('new beginner rounds start small and old saved equations keep their original operands', () => {
  const s = fresh();
  start(s, { mode: 'add', depth: 0, pack: 'ember' });
  for (let i = 0; i < 5; i++) {
    assert.ok(currentQuestion(s.session).answer <= 5);
    solve(s);
  }
  start(s, { mode: 'add', depth: 0, pack: 'ember' });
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
test('packs bank atomically, preserve their receipt and guarantee complete series after six openings', () => {
  const s = fresh();
  for (const set of series) {
    const locked = fresh();
    start(locked, { mode: 'add', depth: 0, pack: set.id });
    assert.equal(!!locked.session, set.unlock === 0);
    for (let i = 0; i < 6; i++) {
      start(s, { mode: 'mixed', depth: 4, pack: set.id });
      for (let j = 0; j < 5; j++) solve(s);
      assert.equal(s.packs.length, 1);
      openPack(s, set.id, () => 0);
      assert.equal(s.packs.length, 0);
      assert.equal(s.reveal.xp, 50);
      const saved = structuredClone(s);
      openPack(s, set.id);
      assert.deepEqual(s, saved);
      assert.deepEqual(migrate(JSON.parse(JSON.stringify(s))).reveal, s.reveal);
      assert.equal(s.reveal.items.length, 5);
      s.reveal = null;
    }
  }
  assert.equal(Object.keys(s.owned).length, 36);
  assert.equal(
    Object.values(s.owned).reduce((n, c) => n + c.count, 0),
    180,
  );
  assert.ok(s.badges.includes('album'));
  assert.ok(valid(s));
});
test('optional challenges and ordered adventure advance on completion', () => {
  for (const style of [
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
      pack: 'ember',
      style,
      stage: style === 'adventure' ? 0 : null,
    });
    const goal = s.session.goal;
    for (let i = 0; i < goal; i++) solve(s);
    assert.equal(s.packs.length, 1);
    assert.equal(s.stage, style === 'adventure' ? 1 : 0);
    assert.equal(s.best, goal === 10 ? 10 : 0);
    assert.ok(valid(s));
  }
});
test('collector milestones open once, preserve rounds and resume every pack in the case', () => {
  const s = fresh();
  delete s.productOpens;
  assert.deepEqual(migrate(s).productOpens, {});
  start(s, { mode: 'add', depth: 0, pack: 'ember' });
  const session = structuredClone(s.session);
  s.packs.push({ id: 'ember', xp: 50 });
  assert.deepEqual(
    products.map((p) => p.count),
    [1, 1, 3, 2, 6, 4, 9, 36, 9, 16, 216],
  );
  for (const p of products) {
    s.solved = p.unlock - 1;
    openProduct(s, p.id);
    assert.equal(s.reveal, null);
    s.solved++;
    for (let i = 0; i < p.count; i++) {
      openProduct(s, p.id, () => 0);
      const v = s.reveal;
      assert.equal(v.items.length, 10);
      if (p.id === 'case') assert.equal(v.pack, series[Math.floor(i / 36)].id);
      openProduct(s, p.id);
      assert.equal(s.productOpens[p.id], i + 1);
      assert.equal(s.reveal, v);
      v.index = 9;
      assert.deepEqual(migrate(structuredClone(s)).reveal, v);
      s.reveal = null;
    }
    openProduct(s, p.id);
    assert.equal(s.reveal, null);
  }
  assert.deepEqual(s.session, session);
  assert.deepEqual(s.packs, [{ id: 'ember', xp: 50 }]);
  assert.equal(
    Object.values(s.owned).reduce((n, c) => n + c.count, 0),
    s.opened * 10,
  );
});
test('collector saves reject invalid counts and mismatched openings', () => {
  const s = fresh();
  s.solved = 5;
  openProduct(s, 'booster');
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
