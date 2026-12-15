import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fresh,
  migrate,
  valid,
  settle,
  answer,
  start,
  advance,
} from '../public/Games/BoosterMath/progress.mjs';
import { currentQuestion } from '../public/Games/BoosterMath/math.mjs';
import {
  adventureViews,
  summonView,
} from '../public/Games/BoosterMath/adventure-view.mjs';
import {
  scoreRun,
  submit,
  expired,
  freeze,
  unfreeze,
  startRun,
  totalTime,
  validRun,
} from '../public/Games/BoosterMath/sprint.mjs';
import {
  operators,
  difficulties,
  pace,
  ballNames,
  tiers,
  balls,
  guaranteed,
  shop,
  allBalls,
} from '../public/Games/BoosterMath/run-rules.mjs';
import {
  tierAt,
  rollBall,
  claimWeek,
  craft,
  wear,
  purchase,
  weekKey,
  updateWeek,
  checkGoals,
} from '../public/Games/BoosterMath/vault.mjs';

function begin(s, mode = 'add', depth = 0, style = 'timed', seed = 1) {
  assert.equal(startRun(s, mode, depth, style, 10000), true);
  const r = s.journey.run;
  r.seed = seed;
  return r;
}
function solve(r, ok = true, delay = 550) {
  const { next, lastTime, count } = scoreRun(r);
  const index = next.choices.indexOf(next.answer);
  const pick = ok ? index : (index + 1) % 4;
  const now = r.since + lastTime + delay - r.elapsed;
  assert.ok(submit(r, r.seed, count, pick, now));
  return now;
}
const end = (s, r, random) => settle(s, r.seed, r.since + 67000, random);
test('all operation and difficulty pairs are reproducible, varied, accurate and bounded', () => {
  let checks = 0;
  for (const mode of operators)
    for (const [depth, d] of difficulties.entries()) {
      const positions = new Set();
      for (let seed = 0; seed < 150; seed++) {
        const run = begin(fresh(), mode, depth, 'timed', seed);
        let last = '';
        for (let i = 0; i < 20; i++) {
          const q = scoreRun(run).next;
          const { a, b, answer, expression, choices } = q;
          assert.equal(
            answer,
            { add: a + b, sub: a - b, mul: a * b, div: a / b }[mode],
          );
          assert.equal(new Set(choices).size, 4);
          assert.ok(
            choices.includes(answer) &&
              choices.every((n) => Number.isInteger(n) && n >= 0),
          );
          assert.ok(
            mode === 'add'
              ? answer <= d.range[1]
              : mode === 'sub'
                ? a <= d.range[1]
                : b <= d.table[1] &&
                  (mode === 'mul' ? a : answer) <= d.table[1],
          );
          assert.notEqual(last, expression);
          last = expression;
          positions.add(choices.indexOf(answer));
          run.answers.push([choices.indexOf(answer), i * 520]);
          checks++;
        }
        if (!seed)
          assert.deepEqual(scoreRun(structuredClone(run)), scoreRun(run));
      }
      assert.equal(positions.size, 4);
    }
  assert.equal(checks, 48000);
});
test('score, combos, bonuses, clock, interruptions and stale responses', () => {
  const s = fresh(),
    r = begin(s);
  assert.ok(!submit(r, 1, 0, 0, r.since - 1));
  assert.ok(!submit(r, 2, 0, 0, r.since));
  assert.ok(!submit(r, 1, 0, 4, r.since));
  assert.ok(!settle(s, 1, r.since + 1000));
  assert.ok(!startRun(s, 'add', 2, 'practice', 200));
  const expected = [
    10, 10, 15, 15, 20, 20, 40, 20, 20, 30, 30, 30, 30, 60, 40, 40, 40, 40, 40,
    50,
  ];
  for (const [i, points] of expected.entries()) {
    const now = solve(r);
    assert.equal(scoreRun(r).last.points, points);
    assert.ok(!submit(r, 1, i, 1, now + 300));
    assert.ok(!submit(r, 1, i + 1, 1, now + 100));
    assert.ok(valid(s));
  }
  assert.equal(totalTime(scoreRun(r)), 64000);
  freeze(r, r.since + 12000);
  assert.ok(!submit(r, 1, 20, 1, r.since + 12500));
  assert.ok(!end(s, r));
  unfreeze(r, 800000);
  assert.ok(!expired(r, scoreRun(r), r.since + 51999));
  solve(r, false, 2000);
  assert.equal(scoreRun(r).combo, 0);
  for (let n = 0; n < 3; n++) solve(r);
  assert.equal(scoreRun(r).last.points, 20);
  assert.ok(!submit(r, 1, 24, 1, r.since + 52000));
  const v = end(s, r);
  assert.equal(v.best, 20);
  assert.equal(v.correct, 23);
  assert.equal(v.points, expected.reduce((a, b) => a + b) + 40);
  assert.equal(v.xp, s.xp);
  assert.ok(!v.perfect);
  assert.equal(s.packs.length, 1);
  const snapshot = structuredClone(s);
  assert.equal(end(s, r), undefined);
  assert.deepEqual(s, snapshot);
  assert.deepEqual(migrate(structuredClone(s)), s);
});
test('idle, corrupt, legacy, paused and practice saves never mint a second prize', () => {
  const s = fresh();
  delete s.journey;
  s.xp = 120;
  migrate(s);
  assert.equal(s.journey.points, 120);
  let r = begin(s);
  assert.equal(end(s, r), null);
  assert.equal(s.journey.rounds, 0);
  r = begin(s, 'sub', 1, 'practice');
  solve(r);
  assert.ok(!end(s, r));
  assert.equal(
    validRun({
      ...r,
      answers: [
        [3, 2],
        [1, 1],
      ],
    }),
    false,
  );
  assert.equal(validRun({ ...r, depth: 4 }), false);
  const bad = structuredClone(s);
  bad.journey.run.answers = [[7, 200]];
  assert.throws(() => migrate(bad));
  for (let n = 1; n < 10; n++) solve(r, true, 100000);
  const v = settle(s, r.seed, r.since + 1000000, () => 0);
  assert.equal(v.points, 305);
  assert.ok(v.perfect && v.drop.fresh);
  assert.equal(s.journey.points, 425);
  assert.ok(!end(s, r));
  const again = begin(s, 'sub', 1, 'practice');
  for (let n = 0; n < 10; n++) solve(again);
  const repeat = end(s, again, () => 0);
  assert.equal(repeat.drop.shards, 1);
  assert.equal(s.journey.shards, 1);
  assert.match(summonView(s, repeat, 'shown'), /\+1 shard</);
  assert.match(adventureViews.vault(s, { set: 0 }), /◆ 1 shard</);
  assert.match(adventureViews.vault(fresh(), { set: 0 }), /◆ 0 shards</);
  assert.ok(!repeat.record);
  assert.equal(s.journey.rounds, 2);
  start(s, { mode: 'mixed', depth: 0, pack: s.selected });
  while (s.session) {
    const q = currentQuestion(s.session);
    answer(s, q.seed, q.answer);
    advance(s);
  }
  assert.equal(s.journey.rounds, 3);
  assert.ok(valid(s));
});
test('exact drop boundaries, secret variant, crafting, mastery, purchasing and weekly rewards', () => {
  const bins = tiers.map(() => 0);
  for (let i = 0; i < 10000; i++) bins[tierAt(i)]++;
  assert.deepEqual(bins, [5500, 2500, 1200, 600, 180, 20]);
  assert.throws(() => tierAt(10000));
  const forced = [9999, 1, 0];
  assert.equal(rollBall(() => forced.shift()).id, 'shine1');
  assert.equal(ballNames.flat().length, 18);
  const s = fresh(),
    j = s.journey;
  assert.ok(!craft(s, 'b00') && !purchase(s, 'pack') && !wear(j, 'frost'));
  j.shards = 5000;
  for (const b of allBalls) {
    if (b.op) assert.ok(!craft(s, b.id));
    else {
      assert.ok(craft(s, b.id));
      assert.ok(!craft(s, b.id));
    }
  }
  assert.equal(j.points, 450);
  assert.deepEqual(j.sets, [0, 1, 2]);
  assert.ok(wear(j, 'b01'));
  for (const op of operators)
    s.stats[op] = { first: 200, solved: 200, attempts: 200 };
  checkGoals(s);
  assert.equal(j.owned.length, allBalls.length);
  assert.ok(j.items.includes('champion') && j.items.includes('boreal'));
  j.points = 100000;
  assert.ok(!purchase(s, 'observatory'));
  j.rounds = 100;
  for (const product of shop.filter((i) => i.cost)) {
    const before = j.points;
    assert.ok(purchase(s, product.id));
    if (product.id !== 'pack') assert.ok(!purchase(s, product.id));
    assert.equal(j.points, before - product.cost);
  }
  assert.equal(s.packs.length, 1);
  assert.equal(s.packs[0].id, s.selected);
  assert.ok(!purchase(s, 'constructor') && !craft(s, '__proto__'));
  j.week.solved = 45;
  assert.ok(claimWeek(j, 'solved'));
  assert.ok(!claimWeek(j, 'solved'));
  const balance = j.points;
  updateWeek(j, '2035-1-1');
  assert.equal(j.points, balance);
  assert.equal(j.week.solved, 0);
  assert.equal(weekKey(new Date(2027, 0, 3)), '2026-12-28');
  assert.ok(valid(s));
});
test('sevens mastery, zero duplicate grants and guaranteed rarity milestones', () => {
  const s = fresh();
  for (let round = 1; round <= 100; round++) {
    const r = begin(s, 'mul', 1, 'sevens', round);
    for (let i = 0; i < 12; i++) solve(r, round !== 1 || i !== 4);
    const v = end(s, r, () => 0);
    assert.equal(v.drop.id, 'b00');
    const tier = guaranteed.find(([step]) => round % step === 0)?.[1];
    assert.equal(balls.find((b) => b.id === v.gift?.id)?.tier, tier);
    assert.equal(s.journey.rounds, round);
    assert.ok(valid(s));
  }
  assert.equal(s.journey.improved, 1);
  assert.ok(
    s.journey.awards.includes('pb') && s.journey.awards.includes('sevens'),
  );
  assert.equal(s.journey.sevens.length, 12);
  assert.equal(s.journey.owned.includes('master2'), true);
  assert.equal(pace.seconds, 60);
});
