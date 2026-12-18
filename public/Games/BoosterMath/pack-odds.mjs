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
