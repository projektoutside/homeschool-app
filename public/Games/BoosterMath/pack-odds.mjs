import { rarityInfo } from './tcgdex.mjs';

// Approximate packs per hit, not odds per card. Sources and exceptions in docs/booster-math.
// A missing category leaves its probability with the regular slot.
function modern(double, illustration, ultra, special, gold, ace, attack) {
  return [
    { special, gold, illustration, ace, attack },
    { ultra, double },
  ];
}
const standard = modern(6, 13, 15, 86, 150, 20, 45);
const profiles = {
  sv02: modern(7, 13, 15, 32, 57),
  sv03: modern(7, 13, 15, 32, 52),
  'sv03.5': modern(8, 12, 16, 32, 51),
  sv05: modern(6, 13, 15, 86, 139, 20),
  sv06: modern(6, 13, 15, 86, 146, 20),
  sv07: modern(6, 13, 15, 90, 137, 20),
  sv08: modern(6, 13, 15, 87, 188, 20),
  'sv08.5': modern(6, null, 13, 45, 180, 21),
  sv09: modern(5, 12, 15, 86, 137),
  sv10: modern(5, 12, 16, 94, 149),
  me02: modern(5, 9, 12, 80, 1260),
  'me02.5': modern(5, 9, 21, 70, 540, null, 29),
  me06: modern(5, 9, 12, 82, 1100),
  swsh7: [{}, { gold: 42, ultra: 25, vmax: 23, double: 8, holo: 5 }],
  swsh11: [{ ace: 22.5 }, { gold: 47, ultra: 32, vmax: 20, double: 8.5, holo: 5 }],
  '30th': [{ rgb: 3000, future: 120, special: 21, illustration: 5 }, { double: 5 }],
};

function group(card) {
  const info = rarityInfo(card);
  if (!info) return 'common';
  const label = info.label.toLowerCase();
  if (label === 'holo rare' || label === 'rare holo') return 'holo';
  if (/special illustration/.test(label)) return 'special';
  if (/hyper|secret|rainbow/.test(label)) return 'gold';
  if (/illustration/.test(label)) return 'illustration';
  if (/ace spec|radiant/.test(label)) return 'ace';
  if (/vmax|vstar/.test(label)) return 'vmax';
  if (/double rare|holo rare v/.test(label)) return 'double';
  if (/mega attack/.test(label)) return 'attack';
  if (/futuristic/.test(label)) return 'future';
  if (/rgb rare/.test(label)) return 'rgb';
  if (/pikachu rare/.test(label)) return 'pikachu';
  if (/triple rare|character|shining|prime|lv\.x/.test(label)) return 'ultra';
  return info.tier === 'other' ? 'common' : info.tier;
}

// Keep each print in its own set. Rebuild from current metadata at opening time.
export function packPools(set, cards = set.cards) {
  const odds = profiles[set.id] ?? standard;
  const fixed = set.id === '30th' ? 'pikachu' : null;
  const pools = new Map();
  for (const card of cards) {
    let key = group(card);
    if (key === 'holo' && !odds[1].holo) key = 'rare';
    if (key !== fixed && !['common','uncommon','rare'].includes(key) &&
        !odds.some(slot => slot[key])) key = 'ultra';
    if (!pools.has(key)) pools.set(key, []);
    pools.get(key).push(card);
  }
  return { pools, odds, fixed };
}

function upgrade(slot, roll, scale, pools) {
  for (const [key, packs] of Object.entries(slot)) {
    if (packs && pools.has(key) && (roll -= scale / packs) < 0) return key;
  }
}

export function drawPrints({ pools, odds, fixed }, size, random, photos) {
  const used = new Set();
  const ordinary = ['common', 'uncommon', 'rare'].filter(key => pools.has(key));
  const fallback = ordinary.length ? ordinary : [...pools.keys()];
  if (!fallback.length) throw Error('This pack has no cards');
  const pick = key => {
    // Very small sets and the optional photos-only pool may lack a whole rarity.
    const keys = pools.has(key) ? [key, ...fallback] : fallback;
    for (const k of keys) {
      const eligible = pools.get(k).filter(card => !used.has(card.id));
      if (!eligible.length) continue;
      const scans = photos.size ? eligible.filter(card => photos.has(card.id)) : [];
      const choices = scans.length ? scans : eligible;
      const card = choices[Math.floor(random() * choices.length)];
      used.add(card.id);
      return card.id;
    }
    used.clear();
    return pick(key);
  };
  // Practice packs have half as many cards and half the chance of each upgrade.
  const scale = size / 10;
  const ids = [];
  const hasFixed = fixed && pools.has(fixed);
  for (let i = 0; i < size - 2 - Number(!!hasFixed); i++)
    ids.push(pick(i < Math.floor(size / 2) ? 'common' : 'uncommon'));
  ids.push(pick(upgrade(odds[0], random(), scale, pools) || (random() < .6 ? 'common' : 'uncommon')));
  ids.push(pick(upgrade(odds[1], random(), scale, pools) || 'rare'));
  if (hasFixed) ids.push(pick(fixed));
  return ids;
}

// Lower-priced 60% of each set's Ultra Rares in the bundled price snapshot.
// Keep this small pool stable offline. Premium prints stay natural-roll only.
const assisted = new Set(Object.entries({
  sv03: [221,216,218,220,213,219,212],
  sv02: [249,255,252,230,243,251,245,247,250,246,235,232,241,236,233],
  sv05: [192,190,189,186,191,194,201,188,199,187],
  sv07: [161,162,165,163,166,159],
  sv09: [181,171,174,180,176,172],
  sv06: [203,208,205,191,193,189,192,202,204,206,197,199],
  sv08: [216,229,231,235,224,215,232,227,233,221,226,228],
  swsh11: [195,192,190,175,182,183,196,178,172,191,176,181,188,174,179],
  me02: [122,121,117,120,110,119,111,123,112,114],
  sv10: [206,211,210,212,214,218,220,207,217,223,222,227,221],
  'me02.5': [259,258,260,261,252,255,254,263],
  'sv03.5': [194,195,197,191,189,190,185,196,188],
  me06: [127,130,134,120,128,129,119,125,123,132],
  swsh7: [201,185,197,200,176,168,181,187,190,195,202,203,170,178,173,199,198,186,177,171,169,179],
  'sv08.5': [138,143,132,134,141,135,133],
}).flatMap(([set, numbers]) => numbers.map(n => set + '-' + n)));

export function validPullLuck(luck) {
  return !!luck && Number.isSafeInteger(luck.early) && luck.early >= 5 && luck.early <= 8 &&
    Number.isSafeInteger(luck.hits) && luck.hits >= 0 && luck.hits <= luck.early &&
    Number.isSafeInteger(luck.left) && luck.left >= 0 &&
    luck.left <= (!luck.hits ? 3 : luck.hits < luck.early ? 8 : 20);
}

export function drawWithLuck(settings, profile, size, random, photos) {
  const ids = drawPrints(profile, size, random, photos);
  const roll = (min, max) => min + Math.floor(random() * (max - min + 1));
  const luck = settings.pullLuck ??= { early: roll(5, 8), hits: 0, left: roll(1, 3) };
  const ultras = (profile.pools.get('ultra') ?? []).filter(card => rarityInfo(card)?.label === 'Ultra Rare');
  const natural = ultras.filter(card => ids.includes(card.id)).length;
  if (!natural) {
    luck.left = Math.max(0, luck.left - 1);
    if (luck.left) return ids;
    // Never replace a natural upgrade or mix sets. Keep a due hit pending
    // for 30th Celebration and photo filters with no eligible Ultra Rare.
    const choices = ultras.filter(card => assisted.has(card.id));
    const ordinary = ['common', 'uncommon', 'rare'].flatMap(key => profile.pools.get(key) ?? []);
    const slot = ids.findLastIndex(id => ordinary.some(card => card.id === id));
    if (!choices.length || slot < 0) return ids;
    ids[slot] = choices[roll(0, choices.length - 1)].id;
  }
  // Count pulls before Auto Sell. A natural hit starts a new window immediately.
  luck.hits = Math.min(luck.early, luck.hits + (natural || 1));
  // Weight later deadlines to average about six packs including early natural hits.
  luck.left = luck.hits < luck.early
    ? Math.max(roll(4, 8), roll(4, 8), roll(4, 8), roll(4, 8))
    : roll(10, 20);
  return ids;
}
