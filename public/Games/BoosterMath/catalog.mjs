import { shopOnly } from './base-first.mjs';

// Retain the gym maps and saved records while the desk focuses on Jobs.
export const gymsEnabled = false;
export const modes = {
  add: ['Addition', '+', '#65d7a1'],
  sub: ['Subtraction', '−', '#ffac78'],
  mul: ['Multiplication', '×', '#f4c85b'],
  div: ['Division', '÷', '#72cffa'],
  mixed: ['Mixed Math', '±', '#ae9fff'],
  pattern: ['Number Patterns', '…', '#ff92c4'],
  missing: ['Missing Numbers', '□', '#97d5ee'],
  fraction: ['Fractions', '½', '#c6afff'],
};
export const levels = ['Beginner', 'Learner', 'Trainer', 'Expert', 'Master'];
export const series = [
  ['add', 'Addition Valley', 'add'],
  ['sub', 'Subtraction Forest', 'sub'],
  ['mul', 'Multiplication Mountain', 'mul'],
  ['div', 'Division Ocean', 'div'],
  ['fraction', 'Fraction Islands', 'fraction'],
  ['mixed', 'Master Arena', 'mixed'],
].map(([id, region, mode]) => ({ id, region, mode }));
// Counts describe real inventory. Unlock thresholds only validate old saves.
export const products = [
  ['booster', 'Booster Pack', 'Common', 5, 1, ['add'], '#ff504e'],
  ['sleeved', 'Sleeved Booster Pack', 'Common', 10, 1, ['sub'], '#ff3499'],
  [
    'blister',
    'Blister Pack',
    'Uncommon',
    15,
    3,
    ['sub', 'mul', 'add'],
    '#ffb747',
    ['Promo'],
  ],
  [
    'tin',
    'Collector’s Tin',
    'Uncommon',
    20,
    2,
    ['div', 'mul'],
    '#ff425a',
    ['Promo'],
  ],
  [
    'bundle',
    'Booster Bundle',
    'Uncommon',
    25,
    6,
    ['mul', 'div'],
    '#27ccff',
  ],
  [
    'collection',
    'Collection Box',
    'Rare',
    35,
    4,
    ['add', 'sub'],
    '#ff753b',
    ['Promo', 'Jumbo'],
  ],
  [
    'trainer',
    'Elite Trainer Box',
    'Rare',
    50,
    9,
    ['sub', 'fraction', 'mixed'],
    '#ebafff',
    ['Sleeves', 'Dice', 'Promo'],
  ],
  [
    'display',
    'Booster Box',
    'Epic',
    75,
    36,
    ['mul', 'div', 'add'],
    '#ffce2d',
  ],
  [
    'premium',
    'Premium Collection',
    'Legendary',
    100,
    9,
    series.map((s) => s.id),
    '#3ee7d9',
    ['Promo', 'Jumbo', 'Coin'],
  ],
  [
    'ultra',
    'Ultra-Premium Collection',
    'Mythic',
    150,
    16,
    ['mixed', 'add', 'div', 'fraction'],
    '#ffe693',
    ['Promo', 'Playmat', 'Dice', 'Coin', 'Sleeves'],
  ],
  [
    'case',
    'Booster Case',
    'Mythic',
    216,
    216,
    series.map((s) => s.id),
    '#efb877',
  ],
].map(([id, name, tier, unlock, count, sets, color, extras = []]) => ({
  id,
  name,
  tier,
  unlock,
  count,
  sets,
  color,
  extras,
}));
export const productFor = (id) => products.find((p) => p.id === id);
// The shop and collection include all featured sets.
export const boosterTiers = [
  { name: 'Common', color: '#55e5a3', sets: ['sv03', 'sv02', 'sv05'], odds: { red: 70 } },
  { name: 'Rare', color: '#62bcff', sets: ['sv07', 'sv09', 'sv06'], odds: { red: 20, blue: 50 } },
  { name: 'Elite', color: '#c28aff', sets: ['sv08', 'swsh11', 'me02'], odds: { red: 7, blue: 30, yellow: 50 } },
  { name: 'Legendary', color: '#ffad51', sets: ['sv10', 'me02.5', 'sv03.5', 'me06'], odds: { red: 3, blue: 15, yellow: 35 } },
  { name: 'Mythical', color: '#ff667b', sets: ['swsh7', 'sv08.5', '30th', 'base1st'], odds: { blue: 5, yellow: 15, purple: 100 } },
];
export const boosterTier = (id) => boosterTiers.find(tier => tier.sets.includes(id));
export const boosterSets = boosterTiers.flatMap(tier => tier.sets);
// Balls, gyms and jobs share the same eligible sets.
export const rewardTiers = boosterTiers.map(tier => ({
  ...tier, sets: tier.sets.filter(id => !shopOnly(id)),
}));
export const rewardSets = rewardTiers.flatMap(tier => tier.sets);
// Larger boxes are rarer. Never award a single or a sleeve for a Gym Master.
export const gymPrizes = [
  ['blister', 22], ['tin', 20], ['bundle', 18], ['collection', 14],
  ['trainer', 10], ['premium', 7], ['display', 5], ['ultra', 3], ['case', 1],
].map(([id, chance]) => ({ product: productFor(id), chance }));
export function prizeAt(choices, roll) {
  for (const choice of choices) {
    if (roll < choice.chance) return choice;
    roll -= choice.chance;
  }
  throw Error('Invalid prize roll');
}
export const ballStyles = [
  { id: 'red', name: 'Poké Ball', counter: 'bank', glow: '#ff7949' },
  { id: 'blue', name: 'Great Ball', counter: 'cards', glow: '#38ceff' },
  { id: 'yellow', name: 'Ultra Ball', counter: 'gems', glow: '#ffce36' },
  { id: 'purple', name: 'Master Ball', counter: 'badges', glow: '#db76ff' },
].map(ball => {
  const boosters = rewardTiers.filter(tier => tier.odds[ball.id])
    .map(tier => ({ ...tier, chance: tier.odds[ball.id] }));
  const odds = boosters.map(tier => tier.chance + '% ' + tier.name);
  return { ...ball, boosters, packOdds: odds.join(' · ') };
});
export const rules = {
  packSize: 5,
  collectorSize: 10,
  round: 5,
  answerPoints: 10,
  practicePoints: 25,
  roundBonus: 2,
  challengePoints: 50,
  completionPoints: 100,
  badgePoints: 15,
};
export const challenges = [
  ['ten', 'Ten-question trail', 'Finish ten questions in one round.'],
  ['mix', 'Mixed circuit', 'Switch operations across ten questions.'],
  ['accuracy', 'Accuracy run', 'Aim for eight first-try answers out of ten.'],
  ['best', 'Personal best', 'Beat your highest first-try score.'],
  [
    'timed',
    'Pace challenge',
    'Choose a personal time goal. Finish at your own pace.',
  ],
];
