export const maxEnergy = 10;
const minute = 60000;
export const refillMs = 15 * minute;
export const extraBolts = 2;
export const upgradeCosts = [200, 300, 500];
export const lightningMinutes = level => refillMs / minute - level;

export function energyRules(journey) {
  const prop = journey.charms?.items?.lightning;
  const active = !!prop && !prop.hidden;
  return {
    active,
    capacity: active ? maxEnergy + extraBolts : maxEnergy,
    interval: active ? lightningMinutes(journey.lightning.level) * minute : refillMs,
  };
}

export function validEnergy(journey) {
  const {energy, lightning} = journey;
  const prop = journey.charms?.items?.lightning;
  if (prop) {
    if (!Number.isInteger(lightning?.level) || lightning.level < 0 || lightning.level > upgradeCosts.length)
      return false;
    const {stored} = lightning;
    if (!prop.hidden && stored !== 0) return false;
    if (stored !== undefined && (!Number.isInteger(stored) || stored < 0 || stored > extraBolts))
      return false;
  } else if (lightning !== undefined) return false;
  return energy === undefined || (
    Number.isInteger(energy?.bolts) && energy.bolts >= 0 && energy.bolts < energyRules(journey).capacity &&
    Number.isSafeInteger(energy.since) && energy.since >= 0
  );
}

// Only store a balance and the start of the next refill. No clock runs while away.
export function energyStatus(journey, now = Date.now()) {
  const {capacity, interval} = energyRules(journey);
  const {energy} = journey;
  if (!energy) return { bolts: capacity, wait: 0 };
  const elapsed = Math.max(0, now - energy.since);
  const bolts = Math.min(capacity, energy.bolts + Math.floor(elapsed / interval));
  return { bolts, wait: bolts === capacity ? 0 : interval - elapsed % interval };
}

// Settle time away at the old rate. Carry only the fraction of the current refill
// across a rate change, so repeatedly putting the bolt away cannot speed it up.
function changePower(journey, now, edit) {
  const before = energyRules(journey);
  const {bolts, wait} = energyStatus(journey, now);
  edit();
  const after = energyRules(journey);
  if (before.active === after.active && before.interval === after.interval) return;

  const boost = journey.lightning;
  let balance = bolts;
  if (!after.active) {
    boost.stored = Math.max(0, bolts - maxEnergy);
    balance -= boost.stored;
  } else if (!before.active) {
    // First placement fills the meter. Later placements return only unused extra bolts.
    balance = boost.stored === undefined ? after.capacity : bolts + boost.stored;
    boost.stored = 0;
  }
  if (balance >= after.capacity) delete journey.energy;
  else {
    const credit = wait ? Math.floor((before.interval - wait) * after.interval / before.interval) : 0;
    journey.energy = {bolts:balance, since:Math.max(0, now - credit)};
  }
}

export function setDeskItems(journey, items, now = Date.now()) {
  changePower(journey, now, () => { journey.charms.items = items; });
}

export function upgradeLightning(journey, expectedLevel, now = Date.now()) {
  const cost = upgradeCosts[expectedLevel];
  if (!journey.charms?.items.lightning || journey.lightning?.level !== expectedLevel ||
      !cost || journey.points < cost) return false;
  changePower(journey, now, () => {
    journey.points -= cost;
    journey.lightning.level++;
  });
  return true;
}

export class OutOfEnergy extends Error {}

export function spendBolt(journey, now) {
  const { bolts, wait } = energyStatus(journey, now);
  // Throw inside the save transaction so a failed replacement preserves the old round.
  if (!bolts) throw new OutOfEnergy('No energy left');
  journey.energy = { bolts: bolts - 1, since: wait ? now + wait - energyRules(journey).interval : now };
}
