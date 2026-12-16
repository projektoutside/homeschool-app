import { ballStyles, boosterTiers } from './catalog.mjs';

// Coordinates are the initial center and baseline in the room's 1086 × 1448 space.
export const luckyProps = [
  ['star', 'Star Lamp', 90, 2, 344, 780, '#ffd55a'],
  ['sprout', 'Jade Sprout', 180, 2, 482, 780, '#68ffbe'],
  ['robot', 'Pocket Bot', 320, 3, 621, 780, '#57dfff'],
  ['planet', 'Saturn', 480, 3, 233, 898, '#b9a0ff'],
  ['ruby', 'Ruby Prism', 700, 4, 833, 900, '#ff6f86'],
  ['arcade', 'Mini Arcade', 1000, 4, 400, 920, '#58ebf8'],
  ['moon', 'Moon Light', 1450, 4, 586, 926, '#87bcff'],
  ['rocket', 'Rocket', 2100, 5, 101, 909, '#ff9550'],
  ['castle', 'Ice Castle', 3000, 5, 974, 908, '#72efff'],
  ['trophy', 'Sun Cup', 4200, 6, 750, 946, '#ffe174'],
].map(([id,name,cost,luck,x,y,color], index) =>
  ({id, name, cost, luck, color, index, rect:[x - 72, y - 144, 144, 144]}));

export const propFor = id => luckyProps.find(p => p.id === id);
export const ballPrices = {red:120, blue:350, yellow:950, purple:2500};
const packPrices = [400, 800, 1500, 3000, 6000];
export function offer(id) {
  const prop = propFor(id);
  if (prop) return {kind:'prop', ...prop};
  const ball = ballStyles.find(b => b.id === id);
  if (ball) return {kind:'ball', name:ball.name, cost:ballPrices[id], id};
  const index = boosterTiers.findIndex(tier => tier.sets.includes(id));
  if (index >= 0) return {kind:'pack', cost:packPrices[index], id};
}

export function validCharms(charms) {
  if (charms === undefined) return true;
  if (!Number.isSafeInteger(charms?.seed) || charms.seed < 0 || charms.seed >= 2 ** 32 ||
    !charms.items || typeof charms.items !== 'object' || Array.isArray(charms.items)) return false;
  const ranges = {x:[0,1], y:[0,1], size:[.75,1.3], order:[0,1000]};
  return Object.entries(charms.items).every(([id, pos]) =>
    propFor(id) && pos && typeof pos === 'object' && !Array.isArray(pos) &&
    Object.entries(pos).every(([k,v]) => k === 'hidden' ? typeof v === 'boolean'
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
  const visible = luckyProps.filter(p => items[p.id] && !items[p.id].hidden)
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
