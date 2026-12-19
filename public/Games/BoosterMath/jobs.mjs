import { boosterSets, boosterTiers } from './catalog.mjs';

export const grades = ['K4', 'K5', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5'];
export const skills = ['add', 'sub', 'mul', 'div'];
export const difficulties = ['Easy', 'Medium', 'Hard'];
// Saved jobs reference these 15 positions by number.
export const roles = [
  'Farmer', 'Teacher', 'Police Officer', 'Doctor', 'Pilot',
  'Nurse', 'Artist', 'Baker', 'Firefighter', 'Musician',
  'Chef', 'Babysitter', 'Lawyer', 'Dentist', 'Bus Driver',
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
    int(job.role, 0, roles.length - 1) && int(job.grade, 0, grades.length - 1) &&
    int(job.difficulty, 0, 2) && skills.includes(job.mode) &&
    (!groups(job.mode) || !!factors[job.grade]) &&
    int(job.goal, 5, 20) && typeof job.mystery === 'boolean' &&
    boosterSets.includes(job.pack) && int(job.expires, 1, 9e15);
}
const maxOffers = 9;
const gradeIds = grades.map((_, i) => i);
const hotBreak = 60000;
const hotWindow = 2 * 60000;
export const jobMultiplier = job => job?.hot ? 2 : 1;

// Continue to load older boards with as few as two offers.
export function validBoard(board) {
  return !!board && int(board.serial, 2, Number.MAX_SAFE_INTEGER) &&
    Array.isArray(board.offers) && int(board.offers.length, 2, maxOffers) &&
    board.offers.every(j => validJob(j) && j.id <= board.serial) &&
    board.offers.filter(j => j.hot).length <= 1 &&
    (board.nextHot === undefined || int(board.nextHot, 0, 9e15)) &&
    (board.hotGrades === undefined || (Array.isArray(board.hotGrades) &&
      board.hotGrades.every(g => gradeIds.includes(g)) &&
      new Set(board.hotGrades).size === board.hotGrades.length)) &&
    new Set(board.offers.map(j => j.id)).size === board.offers.length;
}

export function newBoard(now = Date.now(), random = Math.random) {
  const board = { serial: 0, offers: [] };
  refreshBoard(board, now, random);
  return board;
}

// A saved Hot Job may still have a longer regular listing deadline.
export function hotJobDelay(board, now) {
  const hot = board.offers.find(job => job.hot);
  if (!hot) return (board.nextHot ?? 0) - now;
  const left = hot.expires - now;
  return left > hotWindow ? 0 : left;
}

export function needsJobRefresh(board, now = Date.now()) {
  const { offers } = board;
  return offers.some(job => job.expires <= now) ||
    new Set(offers.map(job => job.grade)).size < grades.length ||
    hotJobDelay(board, now) <= 0;
}

// Give every grade a turn in random order, including across visits and reloads.
function rotateHotJob(board, previous, now, pick) {
  if (board.offers.some(job => job.hot)) return;
  if (previous) board.nextHot = Math.min(now, previous.expires) + hotBreak;
  if (now < (board.nextHot ?? 0)) return;
  const played = board.hotGrades ?? [];
  const freshCycle = played.length === grades.length;
  const skip = freshCycle ? played.slice(-1) : played;
  const grade = pick(gradeIds.filter(id => !skip.includes(id)));
  const job = pick(board.offers.filter(offer => offer.grade === grade));
  job.hot = true;
  job.expires = now + hotWindow;
  board.hotGrades = freshCycle ? [grade] : [...played, grade];
  delete board.nextHot;
}

export function refreshBoard(board, now = Date.now(), random = Math.random, taken) {
  if (!taken && !needsJobRefresh(board, now)) return;
  const previous = board.offers.find(job => job.hot);
  if (previous && previous.expires > now + hotWindow) previous.expires = now + hotWindow;
  const covered = new Set();
  let extras = maxOffers - grades.length;
  const live = board.offers.filter(job => {
    if (job.expires <= now || job.id === taken) return false;
    // Older boards may have more duplicates than will fit alongside all seven grades.
    if (covered.has(job.grade)) {
      if (!extras) return false;
      extras--;
    }
    covered.add(job.grade);
    return true;
  });
  const roll = n => Math.floor(random() * n);
  const pick = pool => pool[roll(pool.length)];
  const varied = (key, pool) => {
    const missing = pool.filter(value => !live.some(job => job[key] === value));
    return pick(missing.length ? missing : pool);
  };
  const refill = taken || (live.length > 0 && live.length === board.offers.length);
  const desired = refill ? board.offers.length : grades.length + roll(maxOffers - grades.length + 1);
  const target = Math.max(desired, live.length + grades.length - covered.size);
  while (live.length < target) {
    const grade = varied('grade', gradeIds);
    const mode = varied('mode', factors[grade] ? skills : skills.slice(0, 2));
    const difficulty = varied('difficulty', [0, 1, 2]);
    const goal = 5 + roll(16);
    // A longer or harder job can offer a rarer set at any grade.
    const tier = Math.min(4, Math.floor((goal - 5) / 5) + difficulty + roll(2));
    const mystery = roll(5) === 0;
    const pack = varied('pack', mystery ? boosterSets : boosterTiers[tier].sets);
    const role = varied('role', roles.map((_, i) => i));
    const minutes = !board.serial ? 2 + roll(3) : 4 + roll(17);
    live.push({ id: ++board.serial, role, grade, mode, difficulty, goal,
      pack, mystery, expires: now + minutes * 60000 + roll(60) * 1000 });
  }
  board.offers = live;
  rotateHotJob(board, previous, now, pick);
}

export function matchingJobs(offers, filters, now = Date.now()) {
  const { from = 0, to = grades.length - 1, mode = '', difficulty = '' } = filters;
  return offers.filter(job => job.expires > now && job.grade >= from && job.grade <= to &&
    (!mode || job.mode === mode) && (difficulty === '' || job.difficulty === Number(difficulty)));
}
