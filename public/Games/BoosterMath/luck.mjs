import { ballWait } from './ball-cooldowns.mjs';
import { ballStyles, boosterTiers } from './catalog.mjs';

import { ornaments } from './desk-art.mjs';
export { luckyProps } from './desk-art.mjs';

export const ownsProp = (j, item) =>
  !!j.charms?.items[item.id] || (item.classic && !j.starterKit);

export const propFor = id => ornaments.find(p => p.id === id);
export const ballPrices = {red:120, blue:350, yellow:950, purple:2500};
const packPoints = [400, 800, 1500, 3000, 6000];
// US English single boosters, in cents. See docs/booster-math/README.md for the sources.
export const packPriceDate = 'Dec 17, 2026';
const packCash = {
  sv03: 1278, sv02: 1526, sv05: 1189,
  sv07: 1053, sv09: 681, sv06: 943,
  sv08: 873, swsh11: 1947, me02: 1103,
  sv10: 817, 'me02.5': 1039, 'sv03.5': 2979, me06: 640,
  swsh7: 4489, 'sv08.5': 1287, '30th': 812,
};
export function offer(id) {
  const prop = propFor(id);
  if (prop?.cost) return {kind:'prop', ...prop};
  const ball = ballStyles.find(b => b.id === id);
  if (ball) return {kind:'ball', name:ball.name, cost:ballPrices[id], id};
  const index = boosterTiers.findIndex(tier => tier.sets.includes(id));
  if (index >= 0 && Number.isSafeInteger(packCash[id]) && packCash[id] > 0)
    return {kind:'pack', cost:packPoints[index], cashCents:packCash[id], id};
}

export function canBuy(j, item, now = Date.now()) {
  return j.points >= item.cost &&
    (item.kind !== 'ball' || ballWait(j, item.id, now) > 0) &&
    (item.kind !== 'pack' || (Number.isSafeInteger(j.cashCents) && j.cashCents >= item.cashCents));
}

export function validCharms(charms) {
  if (charms === undefined) return true;
  if (!Number.isSafeInteger(charms?.seed) || charms.seed < 0 || charms.seed >= 2 ** 32 ||
    !charms.items || typeof charms.items !== 'object' || Array.isArray(charms.items)) return false;
  const ranges = {x:[0,1], y:[0,1], size:[.75,1.3], order:[0,1000]};
  return Object.entries(charms.items).every(([id, pos]) =>
    propFor(id) && pos && typeof pos === 'object' && !Array.isArray(pos) &&
    Object.entries(pos).every(([k,v]) => k === 'hidden' ? typeof v === 'boolean'
      : k === 'ball' ? id === 'lamp' && ballStyles.some(ball => ball.id === v)
      : Object.hasOwn(ranges,k) && Number.isFinite(v) && v >= ranges[k][0] && v <= ranges[k][1]));
}

// A mix stays the same for this player across reloads, even if reversed.
// Use the best consecutive group, so even a full display can score well.
function mixBonus(seed, group) {
  if (group.length < 2) return 0;
  const mask = group.reduce((bits, item) => bits | (1 << item.index), 0);
  let x = seed ^ mask;
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return 1 + ((x ^ (x >>> 16)) >>> 0) % (group.length === 2 ? 5 : 14);
}

export function deskLuck(charms) {
  const items = charms?.items ?? {};
  const x = p => items[p.id].x ?? (p.rect[0] + p.rect[2] / 2) / 1086;
  const visible = ornaments.filter(p => p.luck && items[p.id] && !items[p.id].hidden)
    .sort((a,b) => x(a) - x(b));
  let best = {total:0, bonus:0, group:[]};
  for (let i = 0; i < visible.length; i++) {
    for (let n = 1; n <= Math.min(3, visible.length - i); n++) {
      const group = visible.slice(i, i + n);
      const bonus = mixBonus(charms.seed, group);
      const total = group.reduce((sum, item) => sum + item.luck, bonus);
      if (total > best.total) best = {total, bonus, group};
    }
  }
  return best;
}

// Move a fraction of each eligible tier up exactly one step. Keep the top tier.
export function packChances(ball, luck) {
  if (!luck || ball.boosters.length === 1) return ball.boosters;
  return ball.boosters.map((tier, i, rows) => {
    const incoming = (rows[i - 1]?.chance ?? 0) * luck;
    const outgoing = i === rows.length - 1 ? 0 : tier.chance * luck;
    return {...tier, chance:(100 * tier.chance + incoming - outgoing) / 100};
  });
}
