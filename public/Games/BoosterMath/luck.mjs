import { firstId } from './base-first.mjs';
import { ballWait } from './ball-cooldowns.mjs';
import { ballStyles, boosterTiers } from './catalog.mjs';

import { ornaments } from './desk-art.mjs';
// Keep paid entries readable in old saves. Only active figures can appear or affect odds.
const retired = new Set(['lightning','star','sprout','robot','planet','ruby','arcade','moon',
  'rocket','castle','trophy','mat','plant','lamp','pencils','stack']);
export const ownsProp = (j, item) => !!j.charms?.items[item.id];
export const propFor = id => ornaments.find(p => p.id === id);
export const ballPrices = {red:120, blue:350, yellow:950, purple:2500};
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
  if (id === firstId) return {id, kind:'pack', cost:15000};
  if (id === 'lightning') return {id, kind:'power', name:'Unlock Pikachu', cost:1000};
  const prop = propFor(id);
  if (prop?.cost) return {id, kind:'prop', name:prop.name, cost:prop.cost, move:prop.move};
  const ball = ballStyles.find(b => b.id === id);
  if (ball) return {kind:'ball', name:ball.name, cost:ballPrices[id], id};
  const index = boosterTiers.findIndex(tier => tier.sets.includes(id));
  if (index >= 0 && Number.isSafeInteger(packCash[id]) && packCash[id] > 0)
    return {kind:'pack', cost:0, cashCents:packCash[id], id};
}

export function canBuy(j, item, now = Date.now()) {
  if(item.kind==='pack' && !item.cost)return Number.isSafeInteger(j.cashCents) && j.cashCents>=item.cashCents;
  return j.points >= item.cost &&
    (item.kind !== 'prop' || (!!j.charms && !ownsProp(j, item))) &&
    (item.kind !== 'power' || (!!j.charms?.items.figure && !j.lightning)) &&
    (item.kind !== 'ball' || ballWait(j, item.id, now) > 0);
}

export function validCharms(charms) {
  if (charms === undefined) return true;
  if (!Number.isSafeInteger(charms?.seed) || charms.seed < 0 || charms.seed >= 2 ** 32 ||
    !charms.items || typeof charms.items !== 'object' || Array.isArray(charms.items)) return false;
  const ranges = {x:[0,1], y:[0,1], size:[.75,1.3], order:[0,1000]};
  return Object.entries(charms.items).every(([id, pos]) =>
    (propFor(id) || retired.has(id)) && pos && typeof pos === 'object' && !Array.isArray(pos) &&
    Object.entries(pos).every(([k,v]) => k === 'hidden' ? typeof v === 'boolean'
      : k === 'ball' ? id === 'lamp' && ballStyles.some(ball => ball.id === v)
      : Object.hasOwn(ranges,k) && Number.isFinite(v) && v >= ranges[k][0] && v <= ranges[k][1]));
}

export function deskLuck(charms) {
  const items = charms?.items ?? {};
  const group = ornaments.filter(p => p.luck && items[p.id] && !items[p.id].hidden);
  return {total:group.reduce((sum, p) => sum + p.luck, 0), group};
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
