import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fresh, acceptJob, retryJob, advance, answer, openSummon, valid, migrate, savedJourney,
} from '../public/Games/BoosterMath/progress.mjs';
import { newBoard, refreshBoard, validBoard, availableJob, mistakeLimit, hotJobDelay, matchingJobs, problemLimit, skills, grades } from '../public/Games/BoosterMath/jobs.mjs';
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

test('shared listings align at different visit times, vary and always cover every grade', () => {
  const board = newBoard(0);
  assert.deepEqual(board, newBoard(299999));
  assert.equal(new Set(board.offers.map(j => j.grade)).size, grades.length);
  const first = structuredClone(board);
  refreshBoard(board, 1000);
  assert.deepEqual(board, first);
  const counts = new Set(), goals = new Set(), types = new Set(), rewards = new Set();
  for (let i = 0; i < 250; i++) {
    const now = Math.min(...board.offers.map(j => j.expires));
    const kept = board.offers.filter(job => job.expires > now);
    refreshBoard(board, now);
    assert.ok(validBoard(board));
    assert.ok(board.offers.every(j => j.expires > now));
    assert.equal(new Set(board.offers.map(job => job.grade)).size, grades.length);
    assert.deepEqual(board.offers.slice(0, kept.length), kept);
    assert.deepEqual(board, newBoard(now));
    assert.ok(board.offers.some(job => mistakeLimit(job) === 0));
    assert.ok(board.offers.some(job => mistakeLimit(job) > 0));
    counts.add(board.offers.length);
    for (const job of board.offers) {
      const limit = mistakeLimit(job);
      assert.ok(limit === 0 || (limit >= job.goal * .1 && limit <= job.goal * .25));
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

test('legacy boards sync on visit without cancelling the accepted job', () => {
  const s = fresh();
  const active = s.settings.jobs.offers[0];
  assert.ok(acceptJob(s, active.id));
  delete s.session.jobMistakes;
  s.settings.jobs = { serial: active.id + 3, offers: s.settings.jobs.offers.slice(1, 3) };
  const restored = migrate(structuredClone(s));
  assert.equal(restored.session.jobMistakes, 0);
  const now = active.expires + 1;
  refreshBoard(restored.settings.jobs, now);
  assert.deepEqual(restored.session.job, active);
  assert.deepEqual(restored.settings.jobs, newBoard(now));
  assert.ok(valid(restored));
});

test('all grade, skill and difficulty combinations have bounded answers and inclusive filters', () => {
  const board = newBoard(0);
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
  assert.deepEqual(s.settings.jobs, before.settings.jobs);
  assert.equal(new Set(s.settings.jobs.offers.map(o => o.grade)).size, grades.length);
});

test('5 through 20 correct answers earn exactly one promised ten-card booster even after expiry and reload', () => {
  for (let goal = 5; goal <= 20; goal++) {
    let s = fresh();
    const job = s.settings.jobs.offers.find(j => !j.hot && mistakeLimit(j));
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

test('five-minute shared window, one-minute pause, shuffled grades and individual Hot Job rewards', () => {
  const order = [];
  for (let turn = 0; turn < 21; turn++) {
    const now = turn * 360000;
    const board = newBoard(now);
    const hot = board.offers.find(j => j.hot);
    assert.ok(hot && validBoard(board));
    assert.equal(hot.expires, now + 300000);
    assert.notEqual(hot.grade, order.at(-1));
    order.push(hot.grade);
    assert.equal(hotJobDelay(board, now + 299999), 1);
    assert.equal(matchingJobs(board.offers, {}, hot.expires).some(j => j.hot), false);
    const players = [fresh(), fresh()];
    for (const [i, s] of players.entries()) {
      s.settings.jobs = newBoard(now + i * 299999);
      assert.deepEqual(s.settings.jobs, board);
      assert.ok(acceptJob(s, hot.id, now + i * 299999));
      assert.deepEqual(s.session.job, hot);
      assert.equal(s.settings.jobs.offers.some(j => j.hot), false);
      for (let n = 0; n < hot.goal; n++) {
        const q = currentQuestion(s.session);
        assert.ok(answer(s, q.seed, q.answer));
        advance(s);
      }
      assert.deepEqual(s.summons, [{ pack: hot.pack, product: 'booster', left: 2 }]);
      assert.equal(acceptJob(s, hot.id, now + 299999), false);
      assert.equal(s.journey.energy.bolts, 9);
      assert.ok(valid(s));
    }
    refreshBoard(board, hot.expires);
    assert.equal(hotJobDelay(board, hot.expires), 60000);
    assert.deepEqual(board, newBoard(now + 359999));
    refreshBoard(board, now + 360000);
    assert.equal(board.offers.filter(j => j.hot).length, 1);
  }
  for (let i = 0; i < order.length; i += grades.length)
    assert.equal(new Set(order.slice(i, i + grades.length)).size, grades.length);
});

test('only distinct mistakes count across questions and reloads, exceeding the budget ends the job', () => {
  for (const strict of [true, false]) {
    let s = fresh();
    const job = s.settings.jobs.offers.find(j => (mistakeLimit(j) === 0) === strict);
    assert.ok(acceptJob(s, job.id));
    const limit = mistakeLimit(job);
    for (let i = 0; i <= limit; i++) {
      const q = currentQuestion(s.session);
      const wrong = q.options.find(v => v !== q.answer);
      assert.equal(answer(s, q.seed + 1, wrong), false);
      assert.equal(s.session.jobMistakes, i);
      assert.equal(answer(s, q.seed, wrong), false);
      if (i === limit) break;
      assert.equal(answer(s, q.seed, wrong), false);
      assert.equal(s.session.jobMistakes, i + 1);
      assert.ok(answer(s, q.seed, q.answer));
      advance(s);
      s = migrate(structuredClone(s));
    }
    assert.equal(s.session, null);
    assert.equal(s.summons.length, 0);
    assert.equal(s.journey.energy.bolts, 9);
    assert.ok(valid(s));
  }
});

test('Hot Jobs double points and both boosters once, even after expiry, reload and a wrong try', () => {
  for (const mystery of [true, false]) {
    let s = fresh();
    const now = 360000;
    s.settings.jobs = newBoard(now);
    const job = s.settings.jobs.offers.find(j => j.hot);
    Object.assign(job, { mystery, goal: 5 });
    assert.ok(mistakeLimit(job) > 0);
    assert.ok(acceptJob(s, job.id, now));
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
  const b = newBoard(0);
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

const windowStart = 360000;
function playerAtStart() {
  const s = fresh();
  s.settings.jobs = newBoard(windowStart);
  return s;
}

function failAttempt(s) {
  const limit = mistakeLimit(s.session.job);
  for (let i = 0; i <= limit; i++) {
    const q = currentQuestion(s.session);
    answer(s, q.seed, q.options.find(v => v !== q.answer));
    if (s.session) {
      assert.ok(answer(s, q.seed, q.answer));
      advance(s);
    }
  }
  assert.equal(s.session, null);
}

function finishAttempt(s) {
  const goal = s.session.goal;
  for (let i = 0; i < goal; i++) {
    const q = currentQuestion(s.session);
    assert.ok(answer(s, q.seed, q.answer));
    advance(s);
  }
  assert.equal(s.session, null);
  assert.equal(advance(s), undefined);
}

test('regular job retries keep the prize and a win removes only this player’s listing', () => {
  let s = playerAtStart();
  const other = playerAtStart();
  const job = s.settings.jobs.offers.find(j => !j.hot);
  assert.ok(acceptJob(s, job.id, windowStart));
  failAttempt(s);
  s = migrate(structuredClone(s));
  assert.deepEqual(availableJob(s.settings.jobs, job.id, windowStart + 1), job);
  assert.equal(s.summons.length, 0);
  assert.equal(s.journey.energy.bolts, 9);
  assert.ok(acceptJob(s, job.id, windowStart + 1));
  assert.equal(s.journey.energy.bolts, 8);
  assert.deepEqual(s.session.job, job);
  assert.equal(s.session.jobMistakes, 0);
  assert.equal(s.session.done, 0);
  finishAttempt(s);
  s = migrate(structuredClone(s));
  refreshBoard(s.settings.jobs, windowStart + 2);
  assert.equal(availableJob(s.settings.jobs, job.id, windowStart + 2), undefined);
  assert.equal(acceptJob(s, job.id, windowStart + 2), false);
  assert.equal(s.journey.energy.bolts, 8);
  assert.deepEqual(s.summons, [{pack:job.pack, product:'booster', left:1}]);
  assert.ok(acceptJob(other, job.id, windowStart + 2));
  assert.deepEqual(other.session.job, job);
  assert.equal(other.summons.length, 0);
});

test('a Hot Job is one attempt per player, even after failure and reload', () => {
  let s = playerAtStart();
  const other = playerAtStart();
  const job = s.settings.jobs.offers.find(j => j.hot);
  s.journey.energy = {bolts:0, since:windowStart};
  assert.throws(() => acceptJob(s, job.id, windowStart), OutOfEnergy);
  assert.deepEqual(availableJob(s.settings.jobs, job.id, windowStart), job);
  s.journey.energy.bolts = 2;
  assert.ok(acceptJob(s, job.id, windowStart));
  failAttempt(s);
  assert.equal(s.settings.jobRetry, undefined);
  assert.equal(s.summons.length, 0);
  s = migrate(structuredClone(s));
  refreshBoard(s.settings.jobs, windowStart + 1);
  assert.equal(availableJob(s.settings.jobs, job.id, windowStart + 1), undefined);
  assert.equal(acceptJob(s, job.id, windowStart + 1), false);
  assert.equal(retryJob(s, job.id, windowStart + 1), false);
  assert.equal(s.journey.energy.bolts, 1);
  assert.ok(acceptJob(other, job.id, windowStart + 1));
  finishAttempt(other);
  assert.deepEqual(other.summons, [{pack:job.pack, product:'booster', left:2}]);
  const next = windowStart + 360000;
  refreshBoard(s.settings.jobs, next);
  assert.ok(acceptJob(s, s.settings.jobs.offers.find(j => j.hot).id, next));
  failAttempt(s);
  assert.equal(s.settings.jobRetry, undefined);
  assert.equal(s.journey.energy.bolts, 0);
});

test('a stale saved Hot Job retry cannot grant another attempt or remove a new posting', () => {
  const s = playerAtStart();
  const job = s.settings.jobs.offers.find(j => j.hot);
  s.settings.jobRetry = {job, started:windowStart};
  assert.equal(retryJob(s, job.id, windowStart), false);
  const restored = migrate(structuredClone(s));
  assert.equal(restored.settings.jobRetry, undefined);
  assert.equal(acceptJob(restored, job.id, windowStart), false);
  assert.deepEqual(restored.journey, s.journey);
  const next = windowStart + 360000;
  refreshBoard(s.settings.jobs, next);
  assert.deepEqual(migrate(s).settings.jobs, newBoard(next));
});

test('players can clear every listing, reload an empty board and get a fresh lineup', () => {
  const s = playerAtStart();
  for (const job of [...s.settings.jobs.offers]) {
    assert.ok(acceptJob(s, job.id, windowStart));
    finishAttempt(s);
    assert.ok(valid(s));
  }
  const restored = migrate(structuredClone(s));
  assert.equal(restored.settings.jobs.offers.length, 0);
  refreshBoard(restored.settings.jobs, windowStart + 360000);
  assert.deepEqual(restored.settings.jobs, newBoard(windowStart + 360000));
});

test('a failed regular job is private after expiry, costs one bolt per retry and survives empty energy', () => {
  let s = playerAtStart();
  const job = s.settings.jobs.offers.find(j => !j.hot);
  job.mystery = true;
  const now = windowStart + 360000;
  assert.ok(acceptJob(s, job.id, windowStart));
  refreshBoard(s.settings.jobs, now);
  failAttempt(s);
  s = migrate(structuredClone(s));
  const next = structuredClone(s.settings.jobs);
  assert.deepEqual(next, newBoard(now));
  assert.equal(acceptJob(s, job.id, now), false);
  assert.equal(retryJob(s, job.id + 1, now), false);
  s.journey.energy = {bolts:0, since:now};
  const before = structuredClone(s);
  assert.throws(() => retryJob(s, job.id, now), OutOfEnergy);
  assert.deepEqual(s, before);
  s.journey.energy.bolts = 1;
  assert.ok(retryJob(s, job.id, now));
  assert.equal(s.journey.energy.bolts, 0);
  assert.equal(retryJob(s, job.id, now), false);
  s = migrate(structuredClone(s));
  finishAttempt(s);
  assert.equal(retryJob(s, job.id, now), false);
  assert.deepEqual(s.settings.jobs, next);
  assert.deepEqual(s.summons, [{pack:job.pack, product:'booster', left:1}]);
  assert.ok(valid(s));
});

test('a new signup replaces the saved retry, and invalid retry saves are rejected', () => {
  const s = playerAtStart();
  const [first, second] = s.settings.jobs.offers;
  assert.ok(acceptJob(s, first.id, windowStart));
  failAttempt(s);
  for (const bad of [null, {}, {job:first, started:first.expires}, {job:{...first,pack:'fake'},started:1}]) {
    const edited = structuredClone(s);
    edited.settings.jobRetry = bad;
    assert.equal(valid(edited),false);
  }
  assert.ok(acceptJob(s, second.id, windowStart + 10));
  assert.equal(s.settings.jobRetry, undefined);
  finishAttempt(s);
  assert.equal(retryJob(s, first.id, windowStart + 20), false);
});
