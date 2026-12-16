import { ballStyles } from './catalog.mjs';

export const pace = {
  seconds: 60,
  countdown: 2400,
  correctFeedbackMs: 350,
  comboStartMs: 8000,
  comboStepMs: 350,
  comboMinMs: 2000,
  practice: 10,
  bonusTime: 2,
  maxTime: 6,
  comboStep: 10,
  doubleEvery: 7,
  perfect: 25,
  comeback: 5,
  practiceXP: 3,
  timedXP: 5,
  badgeXP: 15,
  setPoints: 150,
  weeklyPoints: 100,
};
export const difficulties = [
  { name: 'Easy', range: [6, 10], table: [3, 5], base: 10 },
  { name: 'Medium', range: [12, 30], table: [5, 9], base: 14 },
  { name: 'Hard', range: [35, 100], table: [8, 12], base: 18 },
  { name: 'Expert', range: [100, 500], table: [12, 20], base: 24 },
];
export const operators = ['add', 'sub', 'mul', 'div'];
export const levelsPerMap = 7;
export const gymMaps = [
  { name: 'Math Gym', master: 'Master Leo', difficulty: 'Easy', theme: '', intro: 'Clear all 6 levels to challenge me!' },
  { name: 'Frost Peak', master: 'Master Skye', difficulty: 'Medium', theme: ' frost', intro: 'Climb six trails to face me at the summit!' },
  { name: 'Ember Isle', master: 'Master Kai', difficulty: 'Hard', theme: ' ember', intro: 'Cross six trails to reach my fire temple!' },
  { name: 'Starfall', master: 'Master Nova', difficulty: 'Expert', theme: ' starfall', intro: 'Cross six sky bridges to meet me at the observatory!' },
];
export const gymLevels = [
  { name: 'Addition', ops: ['add'], depth: 0 },
  { name: 'Subtraction', ops: ['sub'], depth: 0 },
  { name: 'Add & subtract', ops: ['add', 'sub'], depth: 1 },
  { name: 'Multiplication', ops: ['mul'], depth: 0 },
  { name: 'Division', ops: ['div'], depth: 0 },
  { name: 'Multiply & divide', ops: ['mul', 'div'], depth: 1 },
  { ops: operators, depth: 1, boss: true },
  { name: 'Snow Trail', ops: operators, depth: 1, totals: [25, 40], factors: [4, 7] },
  { name: 'Ice Bridge', ops: operators, depth: 1, totals: [35, 55], factors: [4, 8] },
  { name: 'Snowdrift', ops: operators, depth: 2, totals: [45, 70], factors: [5, 9] },
  { name: 'Crystal Pass', ops: operators, depth: 2, totals: [55, 85], factors: [6, 10] },
  { name: 'Glacier', ops: operators, depth: 2, totals: [65, 100], factors: [7, 11] },
  { name: 'High Ridge', ops: operators, depth: 3, totals: [85, 125], factors: [8, 12] },
  { ops: operators, depth: 3, totals: [100, 150], factors: [9, 13], boss: true },
  { name: 'Sunset Bay', ops: operators, depth: 3, totals: [125, 180], factors: [10, 14] },
  { name: 'Palm Grove', ops: operators, depth: 3, totals: [150, 210], factors: [11, 15] },
  { name: 'Ash Falls', ops: operators, depth: 3, totals: [180, 250], factors: [12, 16] },
  { name: 'Lava Bridge', ops: operators, depth: 3, totals: [210, 300], factors: [13, 17] },
  { name: 'Flame Pass', ops: operators, depth: 3, totals: [250, 360], factors: [14, 18] },
  { name: 'Crater Rim', ops: operators, depth: 3, totals: [300, 425], factors: [15, 19] },
  { ops: operators, depth: 3, totals: [360, 500], factors: [16, 20], boss: true },
  { name: 'Moon Gate', ops: operators, depth: 3, totals: [501, 600], factors: [18, 22] },
  { name: 'Comet Way', ops: operators, depth: 3, totals: [601, 750], factors: [20, 24] },
  { name: 'Star Bridge', ops: operators, depth: 3, totals: [751, 900], factors: [22, 26] },
  { name: 'Orbit Falls', ops: operators, depth: 3, totals: [901, 1100], factors: [24, 28] },
  { name: 'Nebula', ops: operators, depth: 3, totals: [1101, 1350], factors: [26, 30] },
  { name: 'Sky Vault', ops: operators, depth: 3, totals: [1351, 1650], factors: [28, 32] },
  { ops: operators, depth: 3, totals: [1651, 2000], factors: [30, 35], boss: true },
].map((stage, index) => ({
  ...stage, level: index + 1, map: Math.floor(index / levelsPerMap),
  name: stage.boss ? gymMaps[Math.floor(index / levelsPerMap)].master : stage.name,
  base: 10 + 2 * index,
  count: stage.boss ? 10 : 5, goal: stage.boss ? 8 : 4,
}));
export const gymStage = level => Number.isInteger(level) && gymLevels[level - 1];
export const gymOpen = (journey, level) =>
  !!gymStage(level) && level <= (journey.gymWins?.length ?? 0) + 1;
export function nextGymStage(journey) {
  const stage = gymStage(journey.last?.gymLevel);
  if (!stage || stage.boss || journey.last.correct < stage.goal) return;
  if (gymOpen(journey, stage.level + 1)) return gymStage(stage.level + 1);
}
export function wonGymMaster(result) {
  const stage = gymStage(result?.gymLevel);
  return stage?.boss === true && result.count === stage.count && result.correct >= stage.goal;
}
export const combos = [
  [20, 5, 'Unstoppable'],
  [15, 4, 'Mega Combo'],
  [10, 3, 'Math Genius'],
  [5, 2, 'Super Combo'],
  [3, 1.5, 'Perfect Streak'],
  [1, 1, ''],
];
export const masterySteps = [0, 10, 25, 50, 100, 200];
export const rank = (count) => masterySteps.filter((n) => n <= count).length;
export const trophyGoal = masterySteps.at(-1);
// All rates are integer weights out of 10,000. Bonus gifts never replace a roll.
export const tiers = [
  ['Common', 5500, '#71dffa', 4, 1, 0.87],
  ['Uncommon', 2500, '#50f2a5', 8, 2, 1],
  ['Rare', 1200, '#609aff', 15, 4, 1.12],
  ['Epic', 600, '#ce85ff', 25, 6, 1.25],
  ['Legendary', 180, '#ffc350', 45, 10, 1.4],
  ['Mythic', 20, '#ff6fbb', 80, 16, 1.58],
].map(([name, weight, tint, cost, shards, pitch]) => ({
  name,
  weight,
  tint,
  cost,
  shards,
  pitch,
}));
// Each design determines its ball, even on a saved reveal. No second roll.
const ballByTier = ['red', 'blue', 'yellow', 'yellow', 'purple', 'purple'];
export const mysteryBalls = ballStyles.map((ball) => ({
  ...ball,
  weight: tiers.reduce(
    (sum, t, i) => sum + (ballByTier[i] === ball.id ? t.weight : 0),
    0,
  ),
}));
export const mysteryBallFor = (tier) =>
  mysteryBalls.find((b) => b.id === ballByTier[tier]);
export const guaranteed = [
  [100, 5],
  [50, 4],
  [25, 3],
  [10, 2],
];
export const secretEvery = 20;
export const sets = ['Night sky', 'Deep sea', 'Wild garden'];
export const ballNames = [
  ['Moonbeam', 'Orbit', 'Stardust', 'Eclipse', 'Solar flare', 'Supernova'],
  ['Bubble', 'Lagoon', 'Tidal wave', 'Ice pearl', 'Leviathan', 'Atlantis'],
  ['Sprout', 'Clover', 'Dragonfly', 'Blossom', 'Sunflower', 'Evergreen'],
];
const moods = ['Curious', 'Playful', 'Bold', 'Dreamy', 'Fearless', 'Wise'];
export const balls = ballNames.flatMap((list, set) =>
  list.map((name, tier) => ({
    id: 'b' + set + tier,
    name,
    set,
    tier,
    mood: moods[(tier + set) % 6],
  })),
);
export const secrets = sets.map((_, i) => ({
  id: 'shine' + i,
  name: ['Ghost moon', 'Ghost tide', 'Ghost bloom'][i],
  set: i,
  tier: 5,
  mood: 'Elusive',
  secret: true,
}));
export const trophies = operators.map((op, i) => ({
  id: 'master' + i,
  name: ['Sum', 'Difference', 'Product', 'Quotient'][i] + ' crown',
  set: i % 3,
  tier: 4,
  mood: 'Brilliant',
  op,
}));
export const allBalls = [...balls, ...secrets, ...trophies];
export const byId = Object.fromEntries(allBalls.map((b) => [b.id, b]));
export const shop = [
  ['pack', 'Practice pack', 'pack', 800, 'Five cards for the selected set'],
  ['comet', 'Comet trail', 'effect', 1150, 'Sparkles on correct answers'],
  ['cove', 'Ocean lights', 'wall', 1600, 'Glowing waves on your wall'],
  ['frost', 'Ice crystal', 'sleeve', 1300, 'An icy card back'],
  ['halo', 'Star halo', 'trim', 2400, 'A gold ring for your ball'],
  ['pilot', 'Moon pilot', 'avatar', 2100, 'Wear a space helmet'],
  ['aurora', 'Northern lights', 'display', 3250, 'A shimmering card display'],
  ['light', 'Firefly jar', 'decor', 3900, 'A glowing desk companion'],
  ['coral', 'Coral sunset', 'wall', 6000, 'A warm sunset in your room'],
  ['nova', 'Nova prism', 'sleeve', 10500, 'Prismatic card back'],
  ['royal', 'Royal crown', 'trim', 22500, 'A jeweled ball accessory'],
  ['observatory', 'Observatory', 'wall', 22500, 'A galaxy over the desk', 50],
  [
    'nebula',
    'Stellar trail',
    'effect',
    42500,
    'Starlight on each correct answer',
    100,
  ],
  ['champion', 'Champion', 'avatar', 0, 'Earn a mastery trophy'],
  ['boreal', 'Polar star', 'effect', 0, 'Complete a ball set'],
  ['night', 'Night flight', 'sleeve', 0, 'Reach level 10'],
].map(([id, name, slot, cost, detail, rounds = 0]) => ({
  id,
  name,
  slot,
  cost,
  detail,
  rounds,
}));
export const goods = Object.fromEntries(shop.map((i) => [i.id, i]));
export const weekly = [
  ['solved', 'Solve 45 problems', 45],
  ['rounds', 'Finish 5 rounds', 5],
  ['streak', 'Reach a 7 combo', 7],
];
export const badges = [
  ['plus', 'Addition ace', 'Solve 25 additions', 25, (s) => s.stats.add.solved],
  ['combo', 'Math Genius', 'Reach a 10 combo', 10, (s) => s.journey.bestCombo],
  [
    'perfect',
    'Perfect Round',
    'Get every answer right in a round of 5 or more',
    1,
    (s) => s.journey.perfects,
  ],
  [
    'sevens',
    'Lucky seven',
    'Solve all 12 facts in the ×7 challenge',
    12,
    (s) => s.journey.sevens.length,
  ],
  [
    'ten',
    'Ball hunter',
    'Find 10 different designs',
    10,
    (s) => s.journey.owned.length,
  ],
  [
    'set',
    'First collection',
    'Finish a ball set',
    1,
    (s) => s.journey.sets.length,
  ],
  [
    'pb',
    'Personal Best',
    'Beat a previous score',
    1,
    (s) => s.journey.improved,
  ],
  [
    'quick',
    'Lightning Round',
    'Solve 15 in one minute',
    15,
    (s) => s.journey.fast,
  ],
  [
    'rebound',
    'Comeback Bonus',
    'Bounce back with three correct',
    1,
    (s) => s.journey.comebacks,
  ],
];
