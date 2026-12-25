export const maxEnergy = 10;
const minute = 60000;
export const refillMs = 15 * minute;
export const extraBolts = 2;
export const upgradeCosts = [200, 300, 500];
export const lightningMinutes = level => refillMs / minute - level;

export function energyRules(journey) {
  // Only an old, hidden standalone bolt is inactive, until its first migration.
  const active = !!journey.lightning && !journey.charms?.items?.lightning?.hidden;
  return {
    active,
    capacity: active ? maxEnergy + extraBolts : maxEnergy,
    interval: active ? lightningMinutes(journey.lightning.level) * minute : refillMs,
  };
}

export function validEnergy(journey) {
  if (journey.giftEnergy !== undefined &&
      (!Number.isSafeInteger(journey.giftEnergy) || journey.giftEnergy < 0)) return false;
  const {energy, lightning} = journey;
  const items = journey.charms?.items;
  if (items?.lightning && !lightning) return false;
  if (lightning !== undefined) {
    const prop = items?.lightning ?? items?.figure;
    if (!prop) return false;
    if (!Number.isInteger(lightning?.level) || lightning.level < 0 || lightning.level > upgradeCosts.length)
      return false;
    const {stored} = lightning;
    if (!items.lightning?.hidden && stored !== 0) return false;
    if (stored !== undefined && (!Number.isInteger(stored) || stored < 0 || stored > extraBolts))
      return false;
  }
  return energy === undefined || (
    Number.isInteger(energy?.bolts) && energy.bolts >= 0 && energy.bolts < energyRules(journey).capacity &&
    Number.isSafeInteger(energy.since) && energy.since >= 0
  );
}

// Only store a balance and the start of the next refill. No clock runs while away.
export function energyStatus(journey, now = Date.now()) {
  const {capacity, interval} = energyRules(journey);
  const {energy} = journey;
  if (!energy) return { bolts: capacity + (journey.giftEnergy ?? 0), wait: 0 };
  const elapsed = Math.max(0, now - energy.since);
  const bolts = Math.min(capacity, energy.bolts + Math.floor(elapsed / interval));
  return { bolts: bolts + (journey.giftEnergy ?? 0), wait: bolts === capacity ? 0 : interval - elapsed % interval };
}

// One bolt per completed gift, including when the refill meter is full.
export function rewardGift(journey, now = Date.now()) {
  const {bolts, wait} = energyStatus(journey, now);
  const {capacity, interval} = energyRules(journey);
  if (bolts >= capacity) {
    delete journey.energy;
    journey.giftEnergy = (journey.giftEnergy ?? 0) + 1;
  } else if (bolts + 1 === capacity) delete journey.energy;
  else journey.energy = {bolts:bolts + 1, since:now + wait - interval};
}

// Settle elapsed time at the old speed and keep fractional progress on the next bolt.
function changePower(journey, now, edit) {
  const before = energyRules(journey);
  const {bolts, wait} = energyStatus(journey, now);
  edit();
  const after = energyRules(journey);
  if (before.active === after.active && before.interval === after.interval) return;
  let balance = bolts;
  if (!before.active) {
    // A first unlock fills the meter. A retired bolt returns only its unspent reserve.
    const boost = journey.lightning;
    balance = boost.stored === undefined ? after.capacity : bolts + boost.stored;
    boost.stored = 0;
  }
  if (balance >= after.capacity) delete journey.energy;
  else {
    const credit = wait ? Math.floor((before.interval - wait) * after.interval / before.interval) : 0;
    journey.energy = {bolts:balance, since:Math.max(0, now - credit)};
  }
}

export function restoreLightning(journey, now = Date.now()) {
  if (journey.charms.items.lightning)
    changePower(journey, now, () => { delete journey.charms.items.lightning; });
}

export function unlockLightning(journey, now) {
  changePower(journey, now, () => { journey.lightning = {level:0}; });
}

export function upgradeLightning(journey, expectedLevel, now = Date.now()) {
  const cost = upgradeCosts[expectedLevel];
  if (!journey.lightning || journey.lightning.level !== expectedLevel ||
      !cost || journey.points < cost) return false;
  changePower(journey, now, () => {
    journey.points -= cost;
    journey.lightning.level++;
  });
  return true;
}

export const refillPrices = Object.freeze({one:200, full:1000});

export function buyEnergy(journey, kind, now = Date.now(), quotedBolts) {
  if (!Object.hasOwn(refillPrices, kind)) return false;
  const cost = refillPrices[kind];
  const {bolts, wait} = energyStatus(journey, now);
  if (quotedBolts !== undefined && quotedBolts !== bolts) return false;
  if (!wait || !Number.isSafeInteger(journey.points) || journey.points < cost) return false;
  const {capacity, interval} = energyRules(journey);
  journey.points -= cost;
  if (kind === 'full' || bolts + 1 === capacity) delete journey.energy;
  else journey.energy = {bolts:bolts + 1, since:now + wait - interval};
  return true;
}

export class OutOfEnergy extends Error {}

export function spendBolt(journey, now) {
  if (journey.giftEnergy) {
    if (!--journey.giftEnergy) delete journey.giftEnergy;
    return;
  }
  const { bolts, wait } = energyStatus(journey, now);
  // Throw inside the save transaction so a failed replacement preserves the old round.
  if (!bolts) throw new OutOfEnergy('No energy left');
  journey.energy = { bolts: bolts - 1, since: wait ? now + wait - energyRules(journey).interval : now };
}
