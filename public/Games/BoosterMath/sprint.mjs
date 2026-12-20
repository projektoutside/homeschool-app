import { pace, combos, difficulties, operators, gymStage, gymOpen } from './run-rules.mjs';
import { modes } from './catalog.mjs';
import { newSeed, placeValueChoices } from './math.mjs';
import { spendBolt } from './energy.mjs';

// Previously saved gym attempts use the practice style. Replay their exact
// question stream so a paused answer cannot change its meaning after an update.
const oldFirstGym = [
  [['add'], 0, 'Addition'], [['sub'], 0, 'Subtraction'], [['add','sub'], 1, 'Add & subtract'],
  [['mul'], 0, 'Multiplication'], [['div'], 0, 'Division'], [['mul','div'], 1, 'Multiply & divide'],
  [operators, 1, 'Master Leo'],
];
const oldMixedGyms = [
  [1,25,40,4,7], [1,35,55,4,8], [2,45,70,5,9], [2,55,85,6,10], [2,65,100,7,11],
  [3,85,125,8,12], [3,100,150,9,13], [3,125,180,10,14], [3,150,210,11,15],
  [3,180,250,12,16], [3,210,300,13,17], [3,250,360,14,18], [3,300,425,15,19],
  [3,360,500,16,20], [3,501,600,18,22], [3,601,750,20,24], [3,751,900,22,26],
  [3,901,1100,24,28], [3,1101,1350,26,30], [3,1351,1650,28,32], [3,1651,2000,30,35],
];
export function stageForRun({ gymLevel, style }) {
  const stage = gymStage(gymLevel);
  if (!stage || style !== 'practice') return stage;
  if (stage.map === 0) {
    const [ops, depth, name] = oldFirstGym[gymLevel - 1];
    return { ...stage, ops, depth, name, totals: undefined };
  }
  const [depth, min, max, low, high] = oldMixedGyms[gymLevel - oldFirstGym.length - 1];
  return { ...stage, ops: operators, depth, totals: [min, max], factors: [low, high] };
}

export const roundBudget = (score) => ((score.seconds ?? pace.seconds) + score.bonusTime) * 1000;
export const totalTime = (score) =>
  Math.max(0, roundBudget(score) - score.penaltyTime * 1000);
export const isTimed = (run) => run.style === 'timed';
// Rounds saved before the new clocks must replay under their original rules.
export const hasComboClock = (run) => isTimed(run) && run.clockVersion === 2;
export const comboWindow = (combo, startMs = pace.comboStartMs) =>
  Math.max(
    pace.comboMinMs,
    startMs - Math.max(0, combo - 1) * pace.comboStepMs,
  );
export function comboRemaining(score, at) {
  if (!score.combo) return 0;
  const solving = Math.max(0, at - score.lastTime - pace.correctFeedbackMs);
  return Math.max(0, comboWindow(score.combo, score.comboMs) - solving);
}
export const target = (r) => r.gymLevel ? gymStage(r.gymLevel).count
  : r.style === 'sevens' ? 12 : pace.practice;
export const runKey = (r) => [r.mode, r.depth, r.style].join('-');
export function validChallenge({ mode, depth, style, gymLevel }) {
  if (gymLevel !== undefined) {
    const stage = stageForRun({gymLevel, style});
    return !!stage && (style === 'timed' || style === 'practice') && mode === stage.ops[0] && depth === stage.depth;
  }
  return operators.includes(mode) &&
    Number.isInteger(depth) && !!difficulties[depth] &&
    (style === 'timed' || style === 'practice' || (style === 'sevens' && mode === 'mul' && depth === 1));
}
export function startRun(s, mode, depth, style, now, gymLevel) {
  if (
    s.session ||
    s.reveal ||
    s.journey.run ||
    !validChallenge({ mode, depth, style, gymLevel }) ||
    (gymLevel !== undefined && (style !== 'timed' || !gymOpen(s.journey, gymLevel)))
  )
    return false;
  spendBolt(s.journey, now);
  s.journey.run = {
    clockVersion: 2,
    ...(gymLevel ? { gymLevel, gymScoring: 2 } : {}),
    mode,
    depth,
    style,
    seed: newSeed(),
    answers: [],
    elapsed: 0,
    since: now + pace.countdown,
    paused: false,
  };
  return true;
}
export const elapsed = (r, now) =>
  r.elapsed + (r.paused ? 0 : Math.max(0, now - r.since));
export function freeze(r, now) {
  if (!r || r.paused) return;
  r.elapsed = Math.min(1e12, elapsed(r, now));
  r.paused = true;
}
export function unfreeze(r, now) {
  if (!r?.paused) return;
  r.since = now + pace.countdown;
  r.paused = false;
}

// Per-question deterministic stream. Resume and validation see the same facts.
function stream(seed, index) {
  let x = (seed ^ Math.imul(index + 1, 0x9e3779b9)) >>> 0;
  return (n) => {
    x = (x + 0x6d2b79f5) >>> 0;
    let t = Math.imul(x ^ (x >>> 15), x | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * n);
  };
}
export function operationFor(r, index) {
  if (!r.gymLevel) return r.mode;
  const { ops } = stageForRun(r);
  return ops[(r.seed + index) % ops.length];
}
function question(r, score) {
  const i = score.count,
    random = stream(r.seed, i);
  const d = difficulties[r.depth],
    mode = operationFor(r, i);
  const stage = stageForRun(r);
  const additive = mode === 'add' || mode === 'sub';
  const bounds = additive ? stage?.totals : stage?.factors;
  const [min, max] = additive ? d.range : d.table;
  const limit = bounds?.[1] ?? min + Math.round((max - min) * Math.min(1, score.correct / 12));
  let a, b, answer, expression;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (r.style === 'sevens') {
      a = 7;
      b = 1 + (((r.seed % 12) + i * [1, 5, 7, 11][r.seed % 4]) % 12);
      answer = a * b;
    } else if (additive) {
      const low = bounds?.[0] ?? 2;
      const total = low + random(limit - low + 1);
      const part = bounds ? Math.ceil(total / 4) : 1;
      b = part + random(total - 2 * part + 1);
      a = mode === 'add' ? total - b : total;
      answer = mode === 'add' ? total : total - b;
    } else {
      const low = bounds?.[0] ?? (r.depth > 1 ? Math.floor(limit / 2) : 1);
      b = low + random(limit - low + 1);
      const factor = low + random(limit - low + 1);
      a = mode === 'div' ? factor * b : factor;
      answer = mode === 'div' ? factor : a * b;
    }
    expression = a + ' ' + modes[mode][1] + ' ' + b;
    if (
      !score.recent.slice(attempt < 30 ? -8 : -2).includes(expression) &&
      (attempt >= 18 || score.previous !== answer)
    )
      break;
  }
  const options = new Set([answer]);
  const stride = mode === 'mul' ? b : answer > 30 ? 10 : 2;
  const distractors = [1, -1, stride, -stride, 2, -2, 3, -3, 4];
  while (options.size < 4) {
    const value = answer + distractors.splice(random(distractors.length), 1)[0];
    if (value >= 0) options.add(value);
  }
  const choices = [...options];
  for (let j = 3; j > 0; j--) {
    const k = random(j + 1);
    [choices[k], choices[j]] = [choices[j], choices[k]];
  }
  return {
    a,
    b,
    expression,
    answer,
    choices: Math.max(a,b,answer)>=10 ? placeValueChoices(choices,answer,random) : choices,
    double: (i + 1) % pace.doubleEvery === 0,
  };
}
export const multiplier = (streak) =>
  combos.find(([n]) => streak >= n)?.[1] ?? 1;
export function scoreRun(run) {
  const stage = isTimed(run) && gymStage(run.gymLevel);
  const score = {
    ...(stage ? { seconds: stage.seconds, comboMs: stage.comboMs } : {}),
    count: 0,
    correct: 0,
    points: 0,
    combo: 0,
    best: 0,
    bonusTime: 0,
    penaltyTime: 0,
    wrongStreak: 0,
    correctStreak: 0,
    comebacks: 0,
    fast: 0,
    facts: [],
    outcomes: [],
    recent: [],
    last: null,
    next: null,
    lastTime: 0,
  };
  // Saved answers are replayed on every load. Keep the old rate for unfinished rounds.
  const base = run.gymScoring === 2 ? gymStage(run.gymLevel).base : difficulties[run.depth].base;
  const timedCombo = hasComboClock(run);
  for (const [pick, at] of run.answers) {
    if (
      !Number.isSafeInteger(at) ||
      at < score.lastTime ||
      at < 0 ||
      at > 1e12 ||
      !Number.isInteger(pick) ||
      pick < 0 ||
      pick > 3 ||
      (isTimed(run) && at >= totalTime(score)) ||
      ((!isTimed(run) || stage) && score.count >= target(run))
    )
      throw Error('Invalid round response');
    const q = question(run, score);
    if (timedCombo && !comboRemaining(score, at)) score.combo = 0;
    score.lastTime = at;
    score.count++;
    const ok = q.choices[pick] === q.answer;
    score.outcomes.push(ok);
    let points = 0,
      extra = 0,
      penalty = 0,
      label = '';
    if (ok) {
      score.correct++;
      score.correctStreak++;
      score.wrongStreak = 0;
      if (isTimed(run) && !stage && at < pace.seconds * 1000) score.fast++;
      if (run.style === 'sevens') score.facts.push(q.b);
      score.combo++;
      score.best = Math.max(score.best, score.combo);
      if (isTimed(run) && !stage && score.combo % pace.comboStep === 0) {
        extra = Math.min(pace.maxTime - score.bonusTime, pace.bonusTime);
        score.bonusTime += extra;
      }
      points = base * multiplier(score.combo) * (q.double ? 2 : 1);
      label = combos.find(([n]) => n === score.combo)?.[2] || '';
      if (score.combo === 3 && score.correctStreak === 3 && score.count > 3) {
        points += pace.comeback;
        score.comebacks++;
        label = 'Comeback Bonus';
      }
      if (score.fast === 15) label = 'Lightning Round';
      score.points += points;
    } else {
      score.combo = 0;
      score.correctStreak = 0;
      score.wrongStreak++;
      if (timedCombo) {
        penalty = score.wrongStreak;
        score.penaltyTime += penalty;
      }
    }
    score.last = { ...q, pick, ok, points, extra, penalty, label };
    score.previous = q.answer;
    score.recent.push(q.expression);
  }
  score.next = question(run, score);
  score.perfect = score.count >= 5 && score.correct === score.count && (!stage || score.count === stage.count);
  return score;
}
export function expired(r, score, now) {
  return (isTimed(r) && elapsed(r, now) >= totalTime(score)) ||
    ((!isTimed(r) || !!r.gymLevel) && score.count >= target(r));
}
export function submit(r, id, index, pick, now) {
  if (
    !r ||
    id !== r.seed ||
    index !== r.answers.length ||
    r.paused ||
    now < r.since ||
    !Number.isInteger(pick) ||
    pick < 0 ||
    pick > 3
  )
    return false;
  const previous = scoreRun(r);
  if (expired(r, previous, now)) return false;
  const time = elapsed(r, now);
  if (index && time - previous.lastTime < 180) return false;
  r.answers.push([pick, time]);
  return true;
}
export function validRun(r) {
  if (
    !r ||
    (r.clockVersion !== undefined && r.clockVersion !== 2) ||
    (r.gymScoring !== undefined && (r.gymScoring !== 2 || !r.gymLevel)) ||
    !validChallenge(r) ||
    !Number.isSafeInteger(r.seed) ||
    r.seed < 0 ||
    r.seed > 4294967295 ||
    !Number.isSafeInteger(r.since) ||
    r.since < 0 ||
    r.since > 9e15 ||
    !Number.isSafeInteger(r.elapsed) ||
    r.elapsed < 0 ||
    r.elapsed > 1e12 ||
    typeof r.paused !== 'boolean' ||
    !Array.isArray(r.answers) ||
    r.answers.length > 370 ||
    !r.answers.every(
      (v, i) =>
        Array.isArray(v) &&
        v.length === 2 &&
        (!i || v[1] - r.answers[i - 1][1] >= 180),
    )
  )
    return false;
  try {
    const score = scoreRun(r);
    return !r.paused || r.elapsed >= score.lastTime;
  } catch {
    return false;
  }
}
