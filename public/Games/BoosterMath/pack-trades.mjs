import { availablePacks, shopOnly } from './base-first.mjs';
import { ballStyles, productFor } from './catalog.mjs';

// One item is one unopened pack, even when it came out of a larger product.
const masterSets = new Set(ballStyles.find(ball => ball.id === 'purple').boosters.flatMap(t => t.sets));
export const isPack = id => typeof id === 'string' && id.startsWith('pack:');
export const hasPacks = ({give,want}) => give.some(isPack) || want.some(isPack);
export const isGift = offer => offer.want.length === 0 && offer.give.length > 0 && offer.give.every(isPack);

export function validPack(id, knownSet) {
  if (!isPack(id)) return false;
  const parts = id.split(':');
  const [,kind,set] = parts;
  return parts.length === 3 && !shopOnly(set) && knownSet(set) && (kind === 'booster' ||
    kind === 'practice' || (kind === 'master' && masterSets.has(set)));
}

function available(item) {
  if (!item || shopOnly(item.pack) || !productFor(item.product) || !Number.isSafeInteger(item.left) || item.left < 1 ||
      (item.master && (item.master !== true || item.product !== 'booster' || !masterSets.has(item.pack)))) return 0;
  const n = availablePacks(item);
  return Number.isSafeInteger(n) && n > 0 && n <= item.left ? n : 0;
}

export function packStock(s, limit) {
  const stock = new Map();
  function count(id,n) {
    if (n) stock.set(id, Math.min(limit, (stock.get(id) ?? 0) + n));
  }
  if (Array.isArray(s.summons)) for (const item of s.summons) {
    if (item) count('pack:' + (item.master ? 'master:' : 'booster:') + item.pack, available(item));
  }
  // Legacy practice packs carrying a player's XP stay on that player's device.
  if (Array.isArray(s.packs)) for (const p of s.packs)
    if (p?.xp === 0 && !shopOnly(p.id)) count('pack:practice:' + p.id, 1);
  return stock;
}

export function removePack(s,id) {
  const [,kind,set] = id.split(':');
  if (shopOnly(set)) throw Error('protected');
  if (kind === 'practice') {
    const index = s.packs.findIndex(p => p.id === set && p.xp === 0);
    if (index < 0) throw Error('protected');
    s.packs.splice(index,1);
    return;
  }
  const index = s.summons.findIndex(p => p.pack === set && !!p.master === (kind === 'master') && available(p));
  if (index < 0) throw Error('protected');
  const stack = s.summons[index];
  if (!--stack.left) s.summons.splice(index,1);
}

export function addPack(s,id) {
  const [,kind,pack] = id.split(':');
  if (shopOnly(pack)) throw Error('protected');
  if (kind === 'practice') {
    s.packs.push({id:pack,xp:0});
    return;
  }
  const master = kind === 'master';
  let stack = s.summons.find(p => p.product === 'booster' && p.pack === pack && !!p.master === master);
  if (!stack) {
    stack = {product:'booster',pack,left:0,...(master && {master})};
    s.summons.push(stack);
  }
  if (!Number.isSafeInteger(stack.left) || stack.left >= 1e9) throw Error('invalid');
  stack.left++;
}
