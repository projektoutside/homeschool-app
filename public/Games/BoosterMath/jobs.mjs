import { boosterSets, rewardTiers, rewardSets } from './catalog.mjs';

export const grades = ['K4', 'K5', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5'];
export const skills = ['add', 'sub', 'mul', 'div'];
export const difficulties = ['Easy', 'Medium', 'Hard'];
// Keep the numeric role field so saved and in-progress jobs keep their assigned person.
export const jobNames = [
  'Tom', 'Eddie', 'Lisa', 'Benny', 'Stacy',
  'Mia', 'Sam', 'Ava', 'Jack', 'Maya',
  'Noah', 'Ben', 'Emma', 'Leo', 'Zoe',
];

// Maximum total for + and −, or largest factor for × and exact division.
const totals = [
  [3, 4, 5], [5, 8, 10], [10, 15, 20], [25, 50, 100],
  [100, 250, 500], [250, 500, 1000], [500, 1000, 5000],
];
const factors = [null, null, null, [3, 4, 5], [5, 8, 10], [8, 10, 12], [10, 12, 20]];
const groups = mode => mode === 'mul' || mode === 'div';
export function problemLimit({ grade, difficulty, mode }) {
  return (groups(mode) ? factors : totals)[grade][difficulty];
}
const int = (x, min, max) => Number.isSafeInteger(x) && x >= min && x <= max;
export function validJob(job) {
  return !!job && int(job.id, 1, Number.MAX_SAFE_INTEGER) &&
    (job.hot === undefined || typeof job.hot === 'boolean') &&
    int(job.role, 0, jobNames.length - 1) && int(job.grade, 0, grades.length - 1) &&
    int(job.difficulty, 0, 2) && skills.includes(job.mode) &&
    (!groups(job.mode) || !!factors[job.grade]) &&
    int(job.goal, 5, 20) && typeof job.mystery === 'boolean' &&
    boosterSets.includes(job.pack) && int(job.expires, 1, 9e15);
}
const maxOffers = 9;
const gradeIds = grades.map((_, i) => i);
const hotBreak = 60000;
const hotWindow = 5 * 60000;
const cycle = hotWindow + hotBreak;
const roundOf = now => Math.floor(now / cycle);

// A shared clock and seed keep the board identical, including mystery rewards.
// Individual questions and saved progress stay private to each player.
function picker(seed) {
  let word = Math.imul(seed + 1, 0x9e3779b1);
  word = Math.imul(word ^ (word >>> 16), 0x85ebca6b);
  return n => {
    word = (Math.imul(word, 1664525) + 1013904223) >>> 0;
    return Math.floor(word / 4294967296 * n);
  };
}

export function mistakeLimit(job) {
  const roll = picker(job.id);
  const slot = (job.id - 1) % maxOffers;
  const strict = picker(Math.floor((job.id - 1) / maxOffers) + 97)(grades.length);
  if (slot === strict || (job.hot && !roll(5))) return 0;
  const min = Math.ceil(job.goal / 10);
  return min + roll(Math.floor(job.goal / 4) - min + 1);
}

function hotGrade(round) {
  const block = Math.floor(round / grades.length);
  const roll = picker(block);
  const order = [...gradeIds];
  // Fix a different starting grade each cycle and reserve the next starter.
  const first = block % grades.length;
  const next = (block + 1) % grades.length;
  order.splice(first, 1);
  order.splice(order.indexOf(next), 1);
  const result = [first];
  while (order.length) result.push(...order.splice(roll(order.length), 1));
  result.splice(1 + roll(grades.length - 2), 0, next);
  return result[round % grades.length];
}
export const jobMultiplier = job => job?.hot ? 2 : 1;

// Players may finish every job on a scheduled board. Legacy boards always had at least two.
export function validBoard(board) {
  return !!board && int(board.serial, 2, Number.MAX_SAFE_INTEGER) &&
    (board.round === undefined || (int(board.round, 0, Number.MAX_SAFE_INTEGER) &&
      board.nextHot === (board.round + 1) * cycle)) &&
    Array.isArray(board.offers) && int(board.offers.length, board.round === undefined ? 2 : 0, maxOffers) &&
    board.offers.every(j => validJob(j) && j.id <= board.serial) &&
    board.offers.filter(j => j.hot).length <= 1 &&
    (board.nextHot === undefined || int(board.nextHot, 0, 9e15)) &&
    (board.hotGrades === undefined || (Array.isArray(board.hotGrades) &&
      board.hotGrades.every(g => gradeIds.includes(g)) &&
      new Set(board.hotGrades).size === board.hotGrades.length)) &&
    new Set(board.offers.map(j => j.id)).size === board.offers.length;
}

export function newBoard(now = Date.now()) {
  const round = roundOf(now);
  const nextHot = (round + 1) * cycle;
  const roll = picker(round);
  const offers = [];
  const varied = (key, pool) => {
    const missing = pool.filter(value => !offers.some(job => job[key] === value));
    const choices = missing.length ? missing : pool;
    return choices[roll(choices.length)];
  };
  const add = (grade, hot = false) => {
    const mode = varied('mode', factors[grade] ? skills : skills.slice(0, 2));
    const difficulty = varied('difficulty', [0, 1, 2]);
    const goal = 5 + roll(16);
    const tier = Math.min(4, Math.floor((goal - 5) / 5) + difficulty + roll(2));
    const mystery = roll(5) === 0;
    const pack = varied('pack', mystery ? rewardSets : rewardTiers[tier].sets);
    const role = varied('role', jobNames.map((_, i) => i));
    offers.push({ id: round * maxOffers + offers.length + 1, role, grade, mode,
      difficulty, goal, pack, mystery, hot, expires: hot ? nextHot - hotBreak : nextHot });
  };
  for (const grade of gradeIds) add(grade);
  if (roll(2)) add(roll(grades.length));
  if (now < nextHot - hotBreak) add(hotGrade(round), true);
  return { round, nextHot, offers, serial: (round + 1) * maxOffers };
}

export function availableJob(board, id, now) {
  if (board.round !== roundOf(now)) return;
  return board.offers.find(item => item.id === id && item.expires > now);
}

export function hotJobDelay(board, now) {
  if (board.round !== roundOf(now)) return 0;
  const hot = board.offers.find(job => job.hot);
  return (hot?.expires ?? board.nextHot) - now;
}

export function needsJobRefresh(board, now = Date.now()) {
  return hotJobDelay(board, now) <= 0 || board.offers.some(job => job.expires <= now);
}

export function refreshBoard(board, now = Date.now()) {
  if (!needsJobRefresh(board, now)) return;
  if (board.round !== roundOf(now)) {
    const serial = board.serial;
    Object.assign(board, newBoard(now));
    // A saved round can still be in progress after a device clock correction.
    board.serial = Math.max(board.serial, serial);
    delete board.hotGrades;
  } else {
    board.offers = board.offers.filter(job => job.expires > now);
  }
}

export function matchingJobs(offers, filters, now = Date.now()) {
  const { from = 0, to = grades.length - 1, mode = '', difficulty = '' } = filters;
  return offers.filter(job => job.expires > now && job.grade >= from && job.grade <= to &&
    (!mode || job.mode === mode) && (difficulty === '' || job.difficulty === Number(difficulty)));
}

// A partial sequence lasts only while the same question and target are on screen.
export function powerSequence() {
  let target, last, count;
  return (button, now) => {
    count = target === button && now - last < 900 ? count + 1 : 1;
    target = count === 5 ? null : button;
    last = now;
    return count;
  };
}

export function canCharge(round, power) {
  return !!round?.job && !round.job.hot && round.feedback !== 'correct' &&
    (power === 'shield' ? !round.shield : power === 'split' && !round.split);
}

export function chargePower(round, power, seed) {
  if (!canCharge(round, power) || seed !== round.seed) return false;
  if (power === 'shield') round.shield = 'ready';
  else round.split = true;
  return true;
}

// Pick the same decoy on retries. Guessing it still counts as a miss.
export function crossedOut(round, question) {
  if (!round.split || !round.job || round.job.hot) return [];
  const wrong = question.options.filter(v => v !== question.answer);
  wrong.splice(round.seed % wrong.length, 1);
  return wrong;
}
