import { drawPrints, slotsFor } from '../../public/Games/BoosterMath/pack-roll.mjs';
import { shopOnly } from '../../public/Games/BoosterMath/base-first.mjs';
import index from './pack-index.json' with { type: 'json' };

const profiles = new Map();
const noPhotos = new Set();

export function featured(pack, size) {
  return typeof pack === 'string' && Object.hasOwn(index, pack) && (size === 10 || (size === 5 && !shopOnly(pack)));
}

function profileFor(pack) {
  if (profiles.has(pack)) return profiles.get(pack);
  const {groups, fixed} = index[pack];
  const pools = new Map(), byId = new Map();
  for (const [group, rows] of Object.entries(groups)) {
    pools.set(group, rows.map(([number, cents]) => {
      const card = {id: pack + '-' + number, group, cents};
      byId.set(card.id, card);
      return card;
    }));
  }
  const eligible = ['double', 'illustration', 'vmax', 'ultra'];
  const prices = eligible.flatMap(key => pools.get(key) ?? []).map(c => c.cents)
    .filter(c => c > 0).sort((a,b) => a - b);
  const ceiling = prices[Math.floor((prices.length - 1) * .70)] ?? 0;
  const profile = {setId:pack, pools, fixed, byId, odds:slotsFor(pack), eligible, ceiling};
  profiles.set(pack, profile);
  return profile;
}

// Strictly higher collections determine place. Equal values get equal odds.
// Bound the effect even on a large board and taper it near the leader.
export function drawPolicy(players, value) {
  let count = 0, ahead = 0, highest = 0;
  for (const player of players) {
    count++;
    if (player.value > value) ahead++;
    highest = Math.max(highest, player.value);
  }
  if (!ahead || count < 2 || !Number.isSafeInteger(value) || value < 0) return null;
  const percentile = ahead / (count - 1);
  const gap = 1 - value / highest;
  const chance = .10 * ahead / (ahead + 4) * (.5 + .3 * percentile + .2 * Math.sqrt(gap));
  // Start small, grow with the collection and narrow again near first place.
  const maxCents = 250 + Math.min(550, Math.floor(Math.min(value, highest - value) / 10));
  return {chance, maxCents};
}

export function dealPack(pack, size, policy, random = Math.random) {
  const profile = profileFor(pack);
  const ids = drawPrints(profile, size, random, noPhotos);
  if (!policy || random() >= policy.chance * size / 10) return ids;

  // Never take away a hit or change a fixed slot. Only include upgrades that
  // strictly increase the value of the replaced print in the price snapshot.
  const {pools, fixed, odds, byId} = profile;
  const first = size - 2 - Number(!!fixed);
  const choices = [];
  let total = 0;
  const ceiling = Math.min(profile.ceiling, policy.maxCents);
  for (const key of profile.eligible) {
    const slot = odds[0][key] ? 0 : 1;
    const rate = odds[slot][key];
    if (!rate) continue;
    const pos = first + slot;
    const old = byId.get(ids[pos]);
    if (!old.cents || !['common','uncommon','rare'].includes(old.group)) continue;
    const candidates = pools.get(key)?.filter(c =>
      c.cents >= 50 && c.cents <= ceiling && c.cents > old.cents && !ids.includes(c.id));
    if (!candidates?.length) continue;
    total += 1 / rate;
    choices.push({pos, candidates, total});
  }
  if (!choices.length) return ids;
  const roll = random() * total;
  const {candidates, pos} = choices.find(c => roll < c.total) ?? choices.at(-1);
  ids[pos] = candidates[Math.floor(random() * candidates.length)].id;
  return ids;
}