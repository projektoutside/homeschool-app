import { firstChaseOdds, firstHoloChance, firstId } from './base-first.mjs';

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
  [firstId]: [{}, { holo: 1 / firstHoloChance }],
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

export const slotsFor = set => profiles[set] ?? standard;

function upgrade(slot, roll, scale, pools) {
  for (const [key, packs] of Object.entries(slot)) {
    if (packs && pools.has(key) && (roll -= scale / packs) < 0) return key;
  }
}

// Allocate the rest of the rare-holo roll evenly across the other 13 prints.
const otherHoloChance = (firstHoloChance - Object.values(firstChaseOdds).reduce((a,b) => a + b, 0))
  / (16 - Object.keys(firstChaseOdds).length);
function firstHolo(cards, roll) {
  const weight = card => firstChaseOdds[card.id] ?? otherHoloChance;
  let left = roll * cards.reduce((sum, card) => sum + weight(card), 0);
  for (const card of cards) {
    left -= weight(card);
    if (left < 0) return card;
  }
  return cards.at(-1);
}

export function drawPrints({ setId, pools, odds, fixed }, size, random, photos) {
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
      const card = k === 'holo' && setId === firstId
        ? firstHolo(choices, random())
        : choices[Math.floor(random() * choices.length)];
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
