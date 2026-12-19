import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fresh, acceptJob, advance, answer, openSummon, valid, migrate, savedJourney,
} from '../public/Games/BoosterMath/progress.mjs';
import { newBoard, refreshBoard, validBoard, matchingJobs, problemLimit, skills, grades } from '../public/Games/BoosterMath/jobs.mjs';
import { currentQuestion } from '../public/Games/BoosterMath/math.mjs';
import { cardById } from '../public/Games/BoosterMath/library.mjs';
import { OutOfEnergy } from '../public/Games/BoosterMath/energy.mjs';

function seeded(n) {
  return () => ((n = (Math.imul(n, 1664525) + 1013904223) >>> 0) / 4294967296);
}

test('personal boards persist and rotate, with seven to nine live jobs covering every grade and no reroll on visit', () => {
  const rng = seeded(5748);
  const board = newBoard(0, rng);
  assert.notDeepEqual(board, newBoard(0, rng));
  assert.equal(new Set(board.offers.map(j => j.grade)).size, grades.length);
  const first = structuredClone(board);
  refreshBoard(board, 1000, rng);
  assert.deepEqual(board, first);
  const counts = new Set(), goals = new Set(), types = new Set(), rewards = new Set();
  for (let i = 0; i < 250; i++) {
    const now = Math.min(...board.offers.map(j => j.expires));
    const kept = board.offers.filter(job => job.expires > now);
    refreshBoard(board, now, rng);
    assert.ok(validBoard(board));
    assert.ok(board.offers.every(j => j.expires > now));
    assert.equal(new Set(board.offers.map(job => job.grade)).size, grades.length);
    assert.deepEqual(board.offers.slice(0, kept.length), kept);
    counts.add(board.offers.length);
    for (const job of board.offers) {
      goals.add(job.goal);
      types.add(job.mode);
      rewards.add(job.mystery);
    }
  }
  assert.deepEqual(counts, new Set([7, 8, 9]));
  assert.equal(goals.size, 16);
  assert.deepEqual(types, new Set(skills));
  assert.equal(rewards.size, 2);
});

test('old boards fill missing grades and every grade remains available after signup', () => {
  const rng = seeded(24);
  for (const size of [2, 7, 9]) {
    const board = newBoard(0, () => 0.99);
    board.offers.length = size;
    for (const job of board.offers) Object.assign(job, { grade: 0, mode: 'add' });
    assert.ok(validBoard(board));
    const kept = structuredClone(board.offers.slice(0, 2));
    refreshBoard(board, 10, rng);
    assert.deepEqual(board.offers.slice(0, 2), kept);
    for (let i = 0; i < 70; i++) {
      assert.ok(validBoard(board));
      const grade = i % grades.length;
      const [job] = matchingJobs(board.offers, { from: grade, to: grade }, 10);
      assert.ok(job);
      refreshBoard(board, 10, rng, job.id);
      assert.ok(!board.offers.some(j => j.id === job.id));
      assert.equal(new Set(board.offers.map(j => j.grade)).size, grades.length);
    }
  }
});

test('all grade, skill and difficulty combinations have bounded answers and inclusive filters', () => {
  const board = newBoard(0, seeded(47));
  for (let grade = 0; grade < grades.length; grade++) {
    for (const mode of grade < 3 ? skills.slice(0, 2) : skills) {
      let prior = 0;
      for (let difficulty = 0; difficulty <= 2; difficulty++) {
        const job = { ...board.offers[0], grade, mode, difficulty };
        const limit = problemLimit(job);
        assert.ok(limit > prior);
        prior = limit;
        const expressions = new Set();
        for (let seed = 1; seed <= 50; seed++) {
          const q = currentQuestion({ mode, depth: 0, seed: seed * 8181, job });
          expressions.add(q.expression);
          const [a,,b] = q.expression.split(' ').map(Number);
          const result = { add: a + b, sub: a - b, mul: a * b, div: a / b }[mode];
          assert.equal(+q.answer, result);
          assert.ok(Number.isInteger(result) && result >= 0);
          assert.ok((mode === 'mul' ? Math.max(a,b) : mode === 'div' ? Math.max(b,result) : Math.max(a,b,result)) <= limit);
          assert.equal(new Set(q.options).size, 4);
          assert.ok(q.options.includes(q.answer));
        }
        assert.ok(expressions.size > 1, grades[grade] + " " + mode + " needs variety");
        assert.deepEqual(matchingJobs([job], { from: grade, to: grade, mode, difficulty: String(difficulty) }, 0), [job]);
        assert.deepEqual(matchingJobs([job], { difficulty: String((difficulty + 1) % 3) }, 0), []);
        assert.deepEqual(matchingJobs([job], {}, job.expires), []);
      }
    }
  }
});

test('closed, unknown, busy and out-of-energy signups are free and cannot take a job', () => {
  const s = fresh(), job = s.settings.jobs.offers[0];
  const before = structuredClone(s);
  assert.equal(acceptJob(s, job.id, job.expires), false);
  assert.equal(acceptJob(s, -1), false);
  assert.deepEqual(s, before);
  s.journey.energy = { since: Date.now(), bolts: 0 };
  assert.throws(() => acceptJob(s, job.id), OutOfEnergy);
  assert.deepEqual(s.settings.jobs, before.settings.jobs);
  delete s.journey.energy;
  assert.equal(acceptJob(s, job.id), true);
  assert.equal(acceptJob(s, s.settings.jobs.offers[0].id), false);
  assert.equal(s.journey.energy.bolts, 9);
  assert.equal(s.settings.jobs.offers.some(o => o.id === job.id), false);
  assert.equal(new Set(s.settings.jobs.offers.map(o => o.grade)).size, grades.length);
});

test('5 through 20 correct answers earn exactly one promised ten-card booster even after expiry and reload', () => {
  for (let goal = 5; goal <= 20; goal++) {
    let s = fresh();
    const job = s.settings.jobs.offers[0];
    job.goal = goal;
    job.mystery = goal % 2 === 0;
    assert.ok(acceptJob(s, job.id));
    refreshBoard(s.settings.jobs, job.expires + 1);
    const q = currentQuestion(s.session);
    assert.equal(answer(s, q.seed, q.options.find(v => v !== q.answer)), false);
    assert.equal(s.session.done, 0);
    assert.equal(advance(s), undefined);
    const { journey, session, ...data } = structuredClone(s);
    s = migrate({ ...data, session: null, settings: { ...data.settings, jobSession: session, journey: savedJourney(journey) } });
    assert.deepEqual(currentQuestion(s.session), q);
    for (let i = 0; i < goal; i++) {
      const question = currentQuestion(s.session);
      assert.ok(answer(s, question.seed, question.answer));
      assert.equal(answer(s, question.seed, question.answer), false);
      assert.equal(s.summons.length, 0);
      assert.ok(valid(s));
      const receipt = advance(s);
      if (i < goal - 1) assert.equal(receipt, undefined);
      else assert.equal(receipt.pack, job.pack);
    }
    assert.equal(advance(s), undefined);
    assert.equal(acceptJob(s, job.id), false);
    assert.equal(s.packs.length, 0);
    assert.deepEqual(s.summons, [{ product: 'booster', left: 1, pack: job.pack }]);
    openSummon(s, 0);
    assert.equal(s.reveal.items.length, 10);
    assert.ok(s.reveal.items.every(i => cardById[i.id].series === job.pack));
    assert.equal(s.summons.length, 0);
    assert.ok(valid(s));
  }
});

test('old saves keep their collection and unopened rewards, malformed jobs are rejected', () => {
  const s = fresh();
  delete s.settings.jobs;
  s.summons.push({ pack: 'sv03', product: 'booster', left: 2 });
  s.packs.push({ id: 'base1', xp: 0 });
  s.journey.points = s.journey.lifetimePoints = 123;
  const copy = migrate(structuredClone(s));
  assert.deepEqual(copy.summons, s.summons);
  assert.deepEqual(copy.packs, s.packs);
  assert.equal(copy.journey.points, 123);
  assert.ok(validBoard(copy.settings.jobs));
  for (const bad of [{ grade: 7 }, { goal: 21 }, { goal: 4 }, { difficulty: -1 },
    { pack: 'invalid' }, { mode: 'div', grade: 0 }, { expires: null }, { id: -1 }]) {
    const edited = structuredClone(copy);
    Object.assign(edited.settings.jobs.offers[0], bad);
    assert.equal(valid(edited), false);
  }
  acceptJob(copy, copy.settings.jobs.offers[0].id);
  copy.session.goal = 99;
  assert.equal(valid(copy), false);
});
