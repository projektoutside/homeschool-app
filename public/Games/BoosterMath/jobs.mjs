import { boosterSets, boosterTiers } from './catalog.mjs';

export const grades = ['K4', 'K5', 'Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5'];
export const skills = ['add', 'sub', 'mul', 'div'];
export const difficulties = ['Easy', 'Medium', 'Hard'];
export const roles = [
  'Berry Picker', 'Star Scout', 'Garden Keeper', 'Trail Guide', 'Rocket Pilot',
  'Gem Miner', 'Ball Builder', 'Cake Baker', 'Mail Carrier', 'Night Ranger',
  'Cafe Helper', 'Bridge Builder', 'Pet Sitter', 'Cloud Catcher', 'Shop Helper',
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
    int(job.role, 0, roles.length - 1) && int(job.grade, 0, grades.length - 1) &&
    int(job.difficulty, 0, 2) && skills.includes(job.mode) &&
    (!groups(job.mode) || !!factors[job.grade]) &&
    int(job.goal, 5, 20) && typeof job.mystery === 'boolean' &&
    boosterSets.includes(job.pack) && int(job.expires, 1, 9e15);
}
export function validBoard(board) {
  return !!board && int(board.serial, 2, Number.MAX_SAFE_INTEGER) &&
    Array.isArray(board.offers) && int(board.offers.length, 2, 9) &&
    board.offers.every(j => validJob(j) && j.id <= board.serial) &&
    new Set(board.offers.map(j => j.id)).size === board.offers.length;
}

export function newBoard(now = Date.now(), random = Math.random) {
  const board = { serial: 0, offers: [] };
  refreshBoard(board, now, random);
  return board;
}

// Keep live listings stable across visits. Replace expired or taken offers only.
export function refreshBoard(board, now = Date.now(), random = Math.random, taken) {
  const live = board.offers.filter(j => j.expires > now && j.id !== taken);
  if (live.length && live.length === board.offers.length) return;
  const roll = n => Math.floor(random() * n);
  const pick = pool => pool[roll(pool.length)];
  const varied = (key, pool) => {
    const missing = pool.filter(value => !live.some(job => job[key] === value));
    return pick(missing.length ? missing : pool);
  };
  const target = !board.serial ? 7 + roll(3) : taken ? board.offers.length : 2 + roll(8);
  while (live.length < target) {
    const grade = varied('grade', grades.map((_, i) => i));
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
}

export function matchingJobs(offers, filters, now = Date.now()) {
  const { from = 0, to = grades.length - 1, mode = '', difficulty = '' } = filters;
  return offers.filter(job => job.expires > now && job.grade >= from && job.grade <= to &&
    (!mode || job.mode === mode) && (difficulty === '' || job.difficulty === Number(difficulty)));
}
