import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fresh, acceptJob, advance, answer, openSummon, valid, migrate, savedJourney,
} from '../public/Games/BoosterMath/progress.mjs';
import { newBoard, refreshBoard, validBoard, hotJobDelay, matchingJobs, problemLimit, skills, grades } from '../public/Games/BoosterMath/jobs.mjs';
import { rules } from '../public/Games/BoosterMath/catalog.mjs';
import { currentQuestion } from '../public/Games/BoosterMath/math.mjs';
import { cardById } from '../public/Games/BoosterMath/library.mjs';
import { OutOfEnergy } from '../public/Games/BoosterMath/energy.mjs';
import { chainLinks } from '../public/Games/BoosterMath/job-chain.mjs';

test('job chains lose one loose link per solve and both strands on the last answer', () => {
  for (let goal = 5; goal <= 20; goal++) {
    let previous = chainLinks(goal, 0);
    for (let done = 1; done < goal; done++) {
      const remaining = chainLinks(goal, done);
      assert.deepEqual(remaining, previous.slice(1));
      previous = remaining;
    }
    assert.ok(previous.length > 1);
    assert.deepEqual(chainLinks(goal, goal), []);
  }
});

test('the four strands recede from the lock and keep their progress when resized', () => {
  const saved = chainLinks(20, 7).map(({ arm, row }) => [arm, row]);
  for (const [width, height] of [[346, 368], [256, 110], [288, 170]]) {
    const links = chainLinks(20, 7, width, height);
    assert.deepEqual(links.map(({ arm, row }) => [arm, row]), saved);
    const corners = new Set();
    for (let i = 0; i < 4; i++) {
      const strand = links.filter(link => link.arm === i);
      const end = strand.at(-1);
      corners.add([Math.sign(end.x), Math.sign(end.y)].join(','));
      assert.ok(Math.abs(end.x) > width * .4 && Math.abs(end.y) > height * .38);
      assert.ok(strand.every((link, j) => !j || link.scale < strand[j - 1].scale));
    }
    assert.equal(corners.size, 4);
  }
});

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
    const job = s.settings.jobs.offers.find(j => !j.hot);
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

test('the two-minute Hot Job signup window survives reloads and caps older listings', () => {
  const now = 80000, rng = seeded(637);
  const board = newBoard(now, rng);
  const hot = board.offers.find(job => job.hot);
  assert.equal(hot.expires, now + 120000);
  const regular = board.offers.filter(job => !job.hot).map(job => job.expires);
  hot.expires = now + 900000;
  assert.equal(hotJobDelay(board, now), 0);
  refreshBoard(board, now, rng);
  assert.equal(hot.expires, now + 120000);
  assert.deepEqual(board.offers.filter(job => !job.hot).map(job => job.expires), regular);
  const restored = structuredClone(board);
  refreshBoard(restored, now + 119999, rng);
  assert.equal(hotJobDelay(restored, now + 119999), 1);
  assert.ok(matchingJobs(restored.offers, {}, now + 119999).some(job => job.hot));
  assert.ok(!matchingJobs(restored.offers, {}, now + 120000).some(job => job.hot));
  refreshBoard(restored, now + 120000, rng);
  assert.ok(!restored.offers.some(job => job.id === hot.id));
  assert.equal(hotJobDelay(restored, now + 120000), 60000);
  assert.equal(new Set(restored.offers.map(job => job.grade)).size, grades.length);
});

test('Hot Jobs take shuffled turns, pause for one minute and survive reloads', () => {
  const rng = seeded(650);
  let now = 1000, board = newBoard(now, rng);
  const order = [];
  for (let turn = 0; turn < 21; turn++) {
    const [hot] = board.offers.filter(j => j.hot);
    assert.ok(hot && validBoard(board));
    assert.equal(hot.expires, now + 120000);
    assert.notEqual(hot.grade, order.at(-1));
    order.push(hot.grade);
    const taken = turn % 2 === 0;
    now = taken ? now + 10 : hot.expires;
    refreshBoard(board, now, rng, taken ? hot.id : undefined);
    assert.ok(!board.offers.some(j => j.hot));
    board = structuredClone(board);
    refreshBoard(board, now + 59999, rng);
    assert.ok(!board.offers.some(j => j.hot));
    now += 60000;
    refreshBoard(board, now, rng);
    assert.equal(board.offers.filter(j => j.hot).length, 1);
    const saved = structuredClone(board);
    refreshBoard(board, now, rng);
    assert.deepEqual(board, saved);
  }
  for (let i = 0; i < order.length; i += grades.length)
    assert.equal(new Set(order.slice(i, i + grades.length)).size, grades.length);
});

test('Hot Jobs double points and both boosters once, even after expiry, reload and a wrong try', () => {
  for (const mystery of [true, false]) {
    let s = fresh();
    const job = s.settings.jobs.offers.find(j => j.hot);
    Object.assign(job, { mystery, goal: 5 });
    assert.ok(acceptJob(s, job.id));
    assert.equal(s.journey.energy.bolts, 9);
    refreshBoard(s.settings.jobs, job.expires + 60001);
    s = migrate(structuredClone(s));
    assert.ok(s.session.job.hot);
    const first = currentQuestion(s.session);
    assert.equal(answer(s, first.seed, first.options.find(v => v !== first.answer)), false);
    assert.equal(s.journey.points, 0);
    advance(s);
    for (let i = 0; i < job.goal; i++) {
      const q = currentQuestion(s.session);
      const before = s.journey.points;
      assert.ok(answer(s, q.seed, q.answer));
      if (i > 0) assert.equal(s.journey.points - before, 2 * rules.answerPoints);
      const result = advance(s);
      if (i === job.goal - 1) {
        assert.equal(result.bonus, 2 * rules.roundBonus);
        assert.equal(result.packs, 2);
      }
    }
    assert.equal(advance(s), undefined);
    assert.deepEqual(s.summons, [{ product: 'booster', left: 2, pack: job.pack }]);
    openSummon(s, 0);
    assert.equal(s.summons[0].left, 1);
    assert.equal(s.reveal.items.length, 10);
    assert.ok(valid(s));
  }
});

test('hot flags and the grade rotation reject invalid save data', () => {
  const b = newBoard();
  for (const patch of [{nextHot: -1}, {hotGrades: [0, 0]}, {hotGrades: [7]}, {hotGrades: '4'}])
    assert.equal(validBoard({ ...b, ...patch }), false);
  const other = b.offers.find(j => !j.hot);
  other.hot = true;
  assert.equal(validBoard(b), false);
  other.hot = 'yes';
  assert.equal(validBoard(b), false);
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
