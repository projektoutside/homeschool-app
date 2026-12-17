import test from 'node:test';
import assert from 'node:assert/strict';
import { refillMs } from '../public/Games/BoosterMath/energy.mjs';
import {
  fresh,
  claimQuest,
  readyQuests,
  updateDay,
  migrate,
  savedJourney,
  valid,
  settle,
  openSummon,
  answer,
  start,
  advance,
} from '../public/Games/BoosterMath/progress.mjs';
import { currentQuestion } from '../public/Games/BoosterMath/math.mjs';
import { boosterSets, gymPrizes, prizeAt } from '../public/Games/BoosterMath/catalog.mjs';
import {
  adventureViews,
  summonView,
} from '../public/Games/BoosterMath/adventure-view.mjs';
import {
  scoreRun,
  comboWindow,
  comboRemaining,
  elapsed,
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
  gymLevels,
  difficulties,
  pace,
  ballNames,
  tiers,
  mysteryBallFor,
  mysteryBalls,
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

function begin(s, mode = 'add', depth = 0, style = 'timed', seed = 1, now = 10000) {
  assert.equal(startRun(s, mode, depth, style, now), true);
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
test('Leo gives a second multi-pack once per day only after a real victory', () => {
  const s = fresh();
  s.journey.rounds = 6;
  s.journey.gymWins = [5, 5, 5, 5, 5, 5];
  function play(correct) {
    assert.ok(startRun(s, 'add', 0, 'timed', 10000, 7));
    const r = s.journey.run;
    for (let i = 0; i < 10; i++) solve(r, i < correct);
    end(s, r, () => 0);
    assert.ok(valid(s));
  }
  play(7);
  assert.equal(claimQuest(s, 'leo'), undefined);
  assert.equal(valid({...s, daily:{...s.daily, leo:'ready'}}), false);
  play(8);
  assert.equal(migrate(structuredClone(s)).daily.leo, 'ready');
  const ready = readyQuests(s);
  const prize = claimQuest(s, 'leo', () => 0);
  assert.deepEqual(prize, {product:'blister', pack:boosterSets[0]});
  assert.equal(s.summons[0].left, 6);
  assert.equal(readyQuests(s), ready - 1);
  play(10);
  assert.equal(claimQuest(s, 'leo'), undefined);
  assert.deepEqual(migrate(structuredClone(s)).daily.leo, prize);
  s.daily.date = '2025-01-01';
  updateDay(s);
  assert.equal(readyQuests(s), 0);
  assert.equal(claimQuest(s, 'leo'), undefined);
  play(10);
  assert.equal(claimQuest(s, 'leo', n => n - 1).product, 'case');
  assert.ok(valid(s));
});
test('each gym requires six distinct wins and its master unlocks the next map or finishes the climb', () => {
  const s = fresh();
  delete s.journey.gymWins; // A save from before the gym.
  let now = 10000;
  const launch = stage => {
    now += refillMs;
    return startRun(s, stage.ops[0], stage.depth, 'timed', now, stage.level);
  };
  const boss = gymLevels.at(-1);
  const bossLevels = [7, 14, 21, 28];
  assert.deepEqual(gymLevels.filter(stage => stage.boss).map(stage => stage.level), bossLevels);
  const roundTrip = () => {
    const { journey, ...save } = structuredClone(s);
    save.settings.journey = savedJourney(journey);
    assert.ok(save.settings.journey.gymWins?.length <= 7 || !journey.gymWins);
    assert.ok((save.settings.journey.gymExtension?.wins.length ?? 0) <= 7);
    assert.deepEqual(migrate(save).journey, journey);
  };
  assert.ok(valid(s));
  assert.equal(launch(boss), false);
  assert.equal(startRun(s, 'div', 1, 'practice', 10000, 1), false);
  const play = (stage, correct) => {
    assert.ok(launch(stage));
    const r = s.journey.run;
    roundTrip();
    assert.equal(settle(s, r.seed, r.since), undefined);
    const seen = new Set();
    for (let i = 0; i < stage.count; i++) {
      seen.add(scoreRun(r).next.expression.split(' ')[1]);
      solve(r, i < correct);
      if (i === 0) assert.equal(scoreRun(r).points, 10 + 2 * (stage.level - 1));
    }
    assert.equal(seen.size, stage.ops.length);
    assert.ok(valid(s));
    const before = structuredClone(s.journey.draws);
    const winsBall = bossLevels.includes(stage.level) && correct >= 8;
    const balance = s.journey.points;
    const result = end(s, r, () => {
      assert.ok(winsBall, 'only a win against the Gym Master may roll a ball');
      return 0;
    });
    assert.equal(result.correct, correct);
    assert.equal(result.earned, s.journey.points - balance);
    assert.equal(result.points, scoreRun(r).points);
    assert.ok(result.earned >= result.points);
    const finish = adventureViews.finish(s, { badgeLabels: {} });
    const advance = correct >= stage.goal && !stage.boss;
    assert.equal(finish.includes('data-act="next-level"'), advance);
    assert.equal(finish.includes('Next Map'), stage.level < boss.level && winsBall);
    if (advance) assert.ok(finish.indexOf('Next Level') < finish.indexOf('Gym Map'));
    assert.equal(!!result.drop, winsBall);
    assert.equal(!!result.prize, winsBall);
    assert.equal(finish.includes('class="gym-prize"'), winsBall);
    assert.equal(summonView(s, result).includes('Mystery ball'), winsBall);
    assert.equal(adventureViews.vault(s, { set: 0 }).includes('Reveal your mystery ball'), winsBall);
    assert.deepEqual(s.journey.draws, winsBall ? { red: (before.red ?? 0) + 1 } : before);
    roundTrip();
    assert.equal(end(s, r), undefined);
    assert.ok(valid(s));
    assert.deepEqual(new Set(s.history.slice(-stage.count).map(h => h.mode)), new Set(stage.ops));
  };
  for (const stage of gymLevels) {
    play(stage, stage.goal - 1);
    assert.equal(s.journey.gymWins?.length ?? 0, stage.level - 1);
    if (stage.level < boss.level) assert.equal(launch(gymLevels[stage.level]), false);
    play(stage, stage.goal);
    assert.equal(s.journey.gymWins.length, stage.level);
    play(stage, stage.goal - 1);
    assert.equal(s.journey.gymWins[stage.level - 1], stage.goal);
    assert.ok(valid(migrate(JSON.parse(JSON.stringify(s)))));
  }
  assert.equal(s.journey.gymWins.length, 28);
  assert.equal(Object.keys(s.journey.gymRecords).length, 28);
  assert.deepEqual(s.journey.draws, { red: 4 });
  assert.ok(launch(boss));
  const forged = structuredClone(s);
  forged.journey.gymWins = [5, 5, 5, 5, 5];
  forged.journey.last = null;
  forged.journey.gymRecords = {};
  assert.equal(valid(forged), false);
  assert.equal(end(forged, forged.journey.run), undefined);
  s.journey.gymWins[3] = 2;
  assert.equal(valid(s), false);
});
test('saved champions open the newest map and each trail raises the math ranges', () => {
  const s = fresh();
  s.journey.rounds = 7;
  s.journey.gymWins = [4, 4, 4, 4, 4, 4, 8];
  assert.match(adventureViews.gym(migrate(s), {}), /Level 8 · Snow Trail · ready/);
  assert.match(adventureViews.gym(s, {}), /Level 14 · Master Skye · locked/);
  assert.doesNotMatch(adventureViews.gym(s, { gymMap: 0 }), /gym-level\/8/);
  let prev;
  let now = 10000;
  for (const stage of gymLevels.slice(7)) {
    if (stage.level === 22) {
      assert.match(adventureViews.gym(migrate(s)), /Level 22 · Moon Gate · ready/);
      assert.match(adventureViews.gym(s), /Level 28 · Master Nova · locked/);
      assert.match(adventureViews.leaders(s), /Master Nova[\s\S]*Expert[\s\S]*Play level 22/);
    }
    if (stage.level === 15) {
      assert.match(adventureViews.gym(migrate(s)), /Level 15 · Sunset Bay · ready/);
      assert.match(adventureViews.gym(s), /Level 21 · Master Kai · locked/);
      assert.match(adventureViews.gym(s, { gymMap: 1 }), /gym-map\/0.*\n.*gym-map\/2/);
    }
    const key = stage.map < 2 ? 'totals' : 'factors';
    if (prev?.map === stage.map) {
      assert.ok(stage[key][0] >= prev[key][0]);
      assert.ok(stage[key][1] > prev[key][1]);
    }
    for (let seed = 1; seed <= 24; seed++) {
      now += refillMs;
      assert.ok(startRun(s, operators[stage.map], stage.depth, 'timed', now, stage.level));
      const r = s.journey.run;
      r.seed = seed;
      for (let i = 0; i < stage.count; i++) {
        const { a, b, answer, choices } = scoreRun(r).next;
        const op = operators[stage.map];
        const inside = (n, [low, high]) => Number.isInteger(n) && n >= low && n <= high;
        assert.equal(answer, { add: a+b, sub: a-b, mul: a*b, div: a/b }[op]);
        if (op === 'add' || op === 'sub') {
          assert.ok(inside(op === 'add' ? answer : a, stage.totals));
        } else {
          assert.ok(inside(b, stage.factors) && inside(op === 'mul' ? a : answer, stage.factors));
        }
        assert.equal(new Set(choices).size, 4);
        solve(r);
      }
      s.journey.run = null;
    }
    s.journey.gymWins.push(stage.goal);
    s.journey.rounds++;
    prev = stage;
  }
  s.journey.gymRecords = { '014': 0 };
  assert.equal(valid(s), false);
});
test('each leader teaches a single operation, with progressively harder facts and faster clocks', () => {
  assert.equal(gymLevels.length, 28);
  for (const [i, stage] of gymLevels.entries()) {
    const map = Math.floor(i / 7);
    const mode = ['add','sub','mul','div'][map];
    const range = stage.totals ?? stage.factors;
    assert.deepEqual(stage.ops, [mode]);
    if (i) {
      const prior = gymLevels[i - 1];
      assert.ok(stage.seconds / stage.count < prior.seconds / prior.count);
      assert.ok(stage.comboMs < prior.comboMs);
      if (map === prior.map) {
        const before = prior.totals ?? prior.factors;
        assert.ok(range[0] >= before[0] && range[1] > before[1]);
      }
    }
    const s = fresh();
    s.journey.rounds = i;
    s.journey.gymWins = gymLevels.slice(0,i).map(level => level.goal);
    assert.equal(startRun(s, mode, stage.depth, 'practice', 10000, i + 1), false);
    assert.ok(startRun(s, mode, stage.depth, 'timed', 10000, i + 1));
    const r = s.journey.run;
    assert.equal(totalTime(scoreRun(r)), stage.seconds * 1000);
    for (let seed = 0; seed < 20; seed++) {
      r.seed = seed;
      r.answers = [];
      for (let n = 0; n < stage.count; n++) {
        const { a, b, expression, answer, choices } = scoreRun(r).next;
        assert.equal(expression.split(' ')[1], ['+', '−', '×', '÷'][map]);
        assert.ok(Number.isInteger(answer) && answer > 0 && b > 0);
        assert.equal(answer, [a + b, a - b, a * b, a / b][map]);
        assert.ok(new Set(choices).size === 4 && choices.includes(answer));
        const operands = [[answer], [a], [a,b], [b,answer]][map];
        assert.ok(operands.every(value => value >= range[0] && value <= range[1]));
        solve(r);
      }
      assert.ok(expired(r,scoreRun(r),r.since + 550 * stage.count));
    }
  }
});
test('gym timeout respects the goal, does not invent attempts or perfects, and pays at most once', () => {
  for (const level of [1,7,28]) for (const short of [0,1]) {
    const s = fresh();
    const stage = gymLevels[level-1];
    s.journey.gymWins = gymLevels.slice(0, level-1).map(t => t.goal);
    s.journey.rounds = level - 1;
    assert.ok(startRun(s, stage.ops[0], stage.depth, 'timed', 10000, level));
    const r = s.journey.run;
    solve(r);
    const score = scoreRun(r);
    assert.equal(comboRemaining(score, score.lastTime), stage.comboMs);
    for (let i = 1; i < stage.goal-short; i++) solve(r);
    const deadline = r.since + stage.seconds * 1000;
    assert.equal(settle(s,r.seed,deadline-1), undefined);
    assert.equal(submit(r,r.seed,r.answers.length,0,deadline), false);
    const receipt = settle(s,r.seed,deadline,()=>0);
    assert.equal(receipt.timedOut,true);
    assert.equal(receipt.perfect,false);
    assert.equal(s.attempts,stage.goal-short);
    assert.equal(s.journey.gymWins.length,level-short);
    assert.equal(!!receipt.drop,stage.boss && !short);
    assert.equal(!!receipt.prize,stage.boss && !short);
    assert.equal(settle(s,r.seed,deadline),undefined);
    assert.ok(valid(migrate(structuredClone(s))));
  }
});
test('an older subtraction round can finish before the same level switches to timed addition', () => {
  const s = fresh();
  delete s.journey.starterKit;
  delete s.journey.charms;
  s.journey.gymWins = [5];
  s.journey.rounds = 1;
  const legacy = s.journey.run = {
    mode: 'sub', depth: 0, style: 'practice', gymLevel: 2, gymScoring: 2,
    seed: 42, since: 10000, elapsed: 0, answers: [], paused: false,
  };
  solve(legacy);
  const restored = migrate(structuredClone(s));
  const run = restored.journey.run;
  assert.match(scoreRun(run).next.expression, /−/);
  assert.equal(scoreRun(run).correct, 1);
  assert.equal(expired(run, scoreRun(run), run.since + 60000), false);
  while (run.answers.length < 5) solve(run);
  assert.equal(end(restored, run).correct, 5);
  assert.ok(startRun(restored, 'add', 0, 'timed', 80000, 2));
  assert.match(scoreRun(restored.journey.run).next.expression, /\+/);
  assert.ok(valid(restored));
});
test('new gym runs scale points, keep bonuses, and preserve earlier in-progress scores', () => {
  const s = fresh();
  s.journey.gymWins = gymLevels.slice(0, 20).map(stage => stage.goal);
  s.journey.rounds = 20;
  const skye = s.journey.run = {
    mode: 'add', depth: 3, style: 'practice', gymLevel: 14,
    seed: 42, since: 10000, elapsed: 0, answers: [], paused: false,
  };
  solve(skye);
  assert.equal(scoreRun(skye).points, 24);
  assert.equal(scoreRun(migrate(structuredClone(s)).journey.run).points, 24);
  for (let i = 1; i < 10; i++) solve(skye);
  assert.equal(end(s, skye, () => 0).points, 505);
  assert.ok(startRun(s, 'mul', 2, 'timed', 10000, 21));
  const kai = s.journey.run;
  for (const points of [50, 50, 75, 75, 100, 100, 200, 100, 100, 150]) {
    solve(kai);
    assert.equal(scoreRun(kai).last.points, points);
  }
  const result = end(s, kai, () => 0);
  assert.equal(result.points, 1025);
  assert.equal(s.journey.gymRecords[21], result.points);
  assert.ok(valid(s));
  const stored = savedJourney(s.journey);
  assert.equal(stored.gymExtension2.last.gymLevel, 21);
  const champion = migrate({ ...s, journey: structuredClone(stored) });
  assert.ok(startRun(champion, 'div', 3, 'timed', 10000, 22));
  assert.equal(savedJourney(champion.journey).gymExtension3.run.gymLevel, 22);
  stored.gymExtension.wins.pop();
  assert.throws(() => migrate({ ...s, journey: stored }), /Invalid gym progress/);
});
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
  assert.equal(v.drop, null);
  assert.deepEqual(s.journey.draws, {});
  assert.equal(v.correct, 23);
  assert.equal(v.points, expected.reduce((a, b) => a + b) + 40);
  assert.equal(v.earned, s.journey.points);
  assert.equal(v.earned, s.journey.lifetimePoints);
  assert.equal(v.xp, 0);
  assert.ok(!v.perfect);
  assert.equal(s.packs.length, 1);
  const snapshot = structuredClone(s);
  assert.equal(end(s, r), undefined);
  assert.deepEqual(s, snapshot);
  assert.deepEqual(migrate(structuredClone(s)), s);
});
test('combo clock speeds up, pauses and expires without taking regular points', () => {
  const s = fresh(),
    r = begin(s);
  assert.equal(comboWindow(1), 8000);
  for (let i = 2; i <= 19; i++) assert.ok(comboWindow(i) < comboWindow(i - 1));
  assert.equal(comboWindow(40), 2000);
  const first = solve(r, true, 12000);
  assert.equal(
    comboRemaining(scoreRun(r), elapsed(r, first + pace.correctFeedbackMs)),
    8000,
  );
  freeze(r, first + 1350);
  assert.equal(comboRemaining(scoreRun(r), elapsed(r, first + 20000)), 7000);
  unfreeze(r, first + 30000);
  assert.equal(comboRemaining(scoreRun(r), elapsed(r, r.since)), 7000);
  solve(r, true, comboWindow(1) + pace.correctFeedbackMs - 1);
  solve(r, true, comboWindow(2) + pace.correctFeedbackMs - 1);
  const hot = scoreRun(r);
  assert.equal(hot.combo, 3);
  assert.equal(hot.last.points, 15);
  const limit = comboWindow(3) + pace.correctFeedbackMs;
  assert.equal(comboRemaining(hot, hot.lastTime + limit), 0);
  solve(r, true, limit);
  const slow = scoreRun(r);
  assert.equal(slow.combo, 1);
  assert.equal(slow.best, 3);
  assert.equal(slow.last.points, 10);
  assert.equal(totalTime(slow), 60000);
  solve(r);
  solve(r);
  assert.equal(scoreRun(r).comebacks, 0);
  const receipt = end(s, r);
  assert.ok(receipt.perfect);
  assert.equal(s.streak, 6);
});
test('consecutive misses cost 1, 2, 3 seconds, reset on a correct answer and can end play', () => {
  const s = fresh(),
    r = begin(s);
  for (const n of [1, 2, 3]) {
    solve(r, false, 1250);
    const scored = scoreRun(r);
    assert.equal(scored.last.penalty, n);
    assert.equal(scored.penaltyTime, (n * (n + 1)) / 2);
    assert.equal(scored.combo, 0);
  }
  assert.equal(totalTime(scoreRun(r)), 54000);
  solve(r);
  solve(r, false, 1250);
  assert.equal(scoreRun(r).last.penalty, 1);
  const now = solve(r, false, 47000);
  assert.equal(totalTime(scoreRun(r)), 51000);
  assert.ok(expired(r, scoreRun(r), now));
  assert.ok(!submit(r, r.seed, 6, 0, now + 200));
  assert.ok(valid(s));
  assert.equal(settle(s, r.seed, now).points, 10);
  assert.equal(end(s, r), undefined);
  assert.equal(s.journey.rounds, 1);
});
test('old timed saves, practice and sevens keep their original scoring', () => {
  for (const style of ['timed', 'practice', 'sevens']) {
    const s = fresh(),
      r = begin(s, 'mul', 1, style);
    if (style === 'timed') delete r.clockVersion;
    solve(r, false, 10000);
    solve(r, false, 10000);
    solve(r, true, 10000);
    solve(r, true, 10000);
    solve(r, true, 19999);
    freeze(r, r.since + 59999);
    const after = migrate(structuredClone(s)).journey.run;
    assert.equal(scoreRun(after).penaltyTime, 0);
    assert.equal(scoreRun(after).combo, 3);
    assert.equal(validRun({ ...r, clockVersion: 999 }), false);
  }
});
test('every special Gym prize pays once, keeps the chosen wrapper and opens one pack at a time', () => {
  assert.equal(gymPrizes.reduce((n, p) => n + p.chance, 0), 100);
  const outcomes = new Map();
  for (let roll = 0; roll < 100; roll++) outcomes.set(prizeAt(gymPrizes, roll).product, roll);
  assert.equal(outcomes.size, 9);
  for (const [product, roll] of outcomes) {
    assert.ok(product.count > 1);
    const s = fresh();
    s.journey.rounds = 6;
    s.journey.gymWins = [5, 5, 5, 5, 5, 5];
    assert.ok(startRun(s, 'add', 0, 'timed', 10000, 7));
    const r = s.journey.run;
    for (let i = 0; i < 10; i++) solve(r);
    const result = end(s, r, limit => limit === 100 ? roll : limit - 1);
    const prize = { product: product.id, pack: boosterSets.at(-1) };
    assert.deepEqual(result.prize, prize);
    assert.equal(s.packs.length, 0);
    assert.equal(end(s, r), undefined);
    assert.deepEqual(s.summons, [{ ...prize, left: product.count }]);
    const saved = migrate(structuredClone(s));
    openSummon(saved, 0, () => .1);
    assert.equal(saved.summons[0].left, product.count - 1);
    assert.equal(saved.reveal.pack, prize.pack);
    assert.equal(saved.reveal.product, product.id);
    assert.equal(saved.reveal.items.length, 10);
    assert.ok(valid(saved));
    for (const bad of [null, { ...prize, product: 'sleeved' }, { ...prize, pack: 'unknown' }]) {
      saved.journey.last.prize = bad;
      assert.equal(valid(saved), false);
    }
  }
});
test('Gym Master rematches award one desk ball per win and never duplicate a saved draw', () => {
  const bins = { red: 0, blue: 0, yellow: 0, purple: 0 };
  for (let i = 0; i < 10000; i++) bins[mysteryBallFor(tierAt(i)).id]++;
  assert.deepEqual(bins, { red: 5500, blue: 2500, yellow: 1800, purple: 200 });
  for (const b of mysteryBalls) assert.equal(b.weight, bins[b.id]);
  const s = fresh();
  delete s.journey.draws;
  s.journey.gymWins = [5, 5, 5, 5, 5, 5];
  s.journey.rounds = 6;
  const win = () => {
    assert.ok(startRun(s, 'add', 0, 'timed', 10000, 7));
    const r = s.journey.run;
    for (let i = 0; i < 10; i++) solve(r);
    return r;
  };
  assert.ok(valid(s));
  for (const [roll, name, id] of [
    [0, 'Poké Ball', 'red'],
    [5500, 'Great Ball', 'blue'],
    [8000, 'Ultra Ball', 'yellow'],
    [9200, 'Ultra Ball', 'yellow'],
    [9800, 'Master Ball', 'purple'],
    [9999, 'Master Ball', 'purple'],
  ]) {
    const r = win();
    const result = end(s, r, (limit) => (limit === 10000 ? roll : 0));
    const saved = migrate(structuredClone(s));
    const html = summonView(saved, saved.journey.last, 'shown');
    assert.ok(html.includes('<h2>' + name + '</h2>'));
    assert.ok(
      html.includes(
        'reveal-' + mysteryBalls.find((b) => b.id === id).counter + '-shell',
      ),
    );
    assert.equal(html, summonView(s, result, 'shown'));
    assert.equal(end(s, r), undefined);
  }
  assert.deepEqual(s.journey.draws, { red: 1, blue: 1, yellow: 2, purple: 2 });
  const corrupt = structuredClone(s);
  corrupt.journey.last.drop = null;
  corrupt.journey.last.revealed = true;
  assert.ok(!valid(corrupt));
  delete s.journey.draws;
  assert.match(adventureViews.vault(s, { set: 0 }), /Master Ball<\/span><b>×1/);
  const legacy = structuredClone(s);
  delete legacy.journey.last.prize;
  delete legacy.journey.last.gymLevel;
  migrate(legacy);
  assert.deepEqual(legacy.journey.draws, { purple: 1 });
  assert.equal(summonView(legacy, legacy.journey.last), '');
  assert.doesNotMatch(adventureViews.vault(legacy, { set: 0 }), /Reveal your mystery ball/);
  const repeat = end(s, win(), () => 0);
  assert.equal(repeat.drop.shards, 1);
  assert.match(summonView(s, repeat, 'shown'), /\+1 shard</);
  assert.deepEqual(s.journey.draws, { purple: 1, red: 1 });
  for (const draws of [
    { other: 1 },
    { red: s.journey.rounds + 1 },
    { blue: -1 },
    { purple: 0.5 },
    null,
  ]) {
    s.journey.draws = draws;
    assert.ok(!valid(s));
  }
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
  assert.ok(v.perfect);
  assert.equal(v.drop, null);
  assert.equal(v.earned, 305 + 10 * 3 + 3 * 15);
  assert.equal(s.journey.points, 120 + v.earned);
  assert.ok(!end(s, r));
  const again = begin(s, 'sub', 1, 'practice');
  for (let n = 0; n < 10; n++) solve(again);
  const repeat = end(s, again, () => 0);
  assert.equal(repeat.drop, null);
  assert.equal(s.journey.shards, 0);
  assert.equal(summonView(s, repeat, 'shown'), '');
  assert.match(adventureViews.vault(s, { set: 0 }), /◆ 0 shards</);
  assert.match(adventureViews.vault(fresh(), { set: 0 }), /◆ 0 shards</);
  assert.ok(!repeat.record);
  assert.equal(s.journey.rounds, 2);
  start(s, { mode: 'mixed', depth: 0, pack: s.selected });
  while (s.session) {
    const q = currentQuestion(s.session);
    answer(s, q.seed, q.answer);
    const reward = advance(s);
    if (reward) assert.equal(reward.drop, null);
  }
  assert.equal(s.journey.rounds, 3);
  assert.deepEqual(s.journey.draws, {});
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
  assert.equal(j.points, 450 + 2 * 15);
  assert.deepEqual(j.sets, [0, 1, 2]);
  assert.ok(wear(j, 'b01'));
  for (const op of operators)
    s.stats[op] = { first: 200, solved: 200, attempts: 200 };
  checkGoals(s);
  assert.equal(j.owned.length, allBalls.length);
  assert.ok(j.items.includes('champion') && j.items.includes('boreal'));
  j.points = shop.reduce((sum, item) => sum + item.cost, 0);
  assert.ok(!purchase(s, 'observatory'));
  j.rounds = 100;
  for (const product of shop.filter((i) => i.cost)) {
    const before = j.points;
    assert.ok(purchase(s, product.id));
    assert.ok(!purchase(s, product.id));
    assert.equal(j.points, before - product.cost);
  }
  assert.equal(s.packs.length, 0);
  assert.equal(j.points, 0);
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
    const r = begin(s, 'mul', 1, 'sevens', round, round * refillMs);
    for (let i = 0; i < 12; i++) solve(r, round !== 1 || i !== 4);
    const v = end(s, r, () => 0);
    assert.equal(v.drop, null);
    assert.deepEqual(s.journey.draws, {});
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
