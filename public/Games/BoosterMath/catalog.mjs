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
export const levels = ['Beginner', 'Explorer', 'Trainer', 'Expert', 'Master'];
export const rarities = [
  'Common',
  'Uncommon',
  'Rare',
  'Ultra Rare',
  'Legendary',
];
export const series = [
  [
    'ember',
    'Scarlet Flame',
    'Fire',
    'Addition Valley',
    'add',
    [
      'Cinderquill',
      'Flickerscale',
      'Hearthmarten',
      'Kilnshell',
      'Obsidian Owl',
      'Solantler',
    ],
  ],
  [
    'violet',
    'Violet Legends',
    'Crystal',
    'Subtraction Forest',
    'sub',
    [
      'Geodeling',
      'Petalwing',
      'Opalrail',
      'Nightbloom',
      'Prismhorn',
      'Auroralynx',
    ],
  ],
  [
    'storm',
    'Electric Storm',
    'Storm',
    'Multiplication Mountain',
    'mul',
    [
      'Cloudpip',
      'Joltjewel',
      'Sparkwhisk',
      'Nimbus Ram',
      'Thundervane',
      'Aethergriff',
    ],
  ],
  [
    'ocean',
    'Ocean Depths',
    'Tide',
    'Division Ocean',
    'div',
    [
      'Reefkeeper',
      'Ribbonfin',
      'Pearlseal',
      'Lantern Ray',
      'Frosttusk',
      'Tideweaver',
    ],
  ],
  [
    'forest',
    'Ancient Forest',
    'Grove',
    'Fraction Islands',
    'fraction',
    [
      'Acornkin',
      'Fernfoot',
      'Blossomback',
      'Mosskeeper',
      'Orchid Sentinel',
      'Canopy Serpent',
    ],
  ],
  [
    'cosmic',
    'Cosmic Legends',
    'Star',
    'Master Arena',
    'mixed',
    [
      'Moonpearl',
      'Star Glider',
      'Crescent Ear',
      'Meteoroll',
      'Cometwake',
      'Astral Crown',
    ],
  ],
].map(([id, name, element, region, mode, names], i) => ({
  id,
  name,
  element,
  region,
  mode,
  names,
  unlock: i * 5,
  pack: 'art/' + id + '-pack.webp',
}));
const lore = [
  'guides travelers through a canyon where the stones stay warm after sunset.',
  'finds hidden paths by following reflections deep inside the amethyst caves.',
  'rides the updrafts that curl around the storm peaks before dawn.',
  'follows the turning tides beneath a canopy of luminous sea stars.',
  'keeps watch where ancient forest paths meet beneath the ferns.',
  'traces the changing constellations from one quiet night sky to the next.',
];
export const cards = series.flatMap((s, i) =>
  s.names.map((name, k) => ({
    id: s.id + '-' + k,
    name,
    series: s.id,
    element: s.element,
    number: i * 6 + k + 1,
    rarity: rarities[[0, 0, 1, 2, 3, 4][k]],
    art: 'art/' + s.id + '-' + k + '.webp',
    description: name + ' ' + lore[i],
  })),
);
export const cardById = Object.fromEntries(cards.map((c) => [c.id, c]));
export const rules = {
  packSize: 5,
  round: 5,
  answerXP: 10,
  practiceXP: 25,
  challengeXP: 50,
  levelXP: 100,
  weights: [29, 29, 22, 12, 6, 2],
};
export const levelOf = (xp) => 1 + Math.floor(xp / rules.levelXP);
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
