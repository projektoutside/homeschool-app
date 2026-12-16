export const maxEnergy = 10;
export const refillMs = 15 * 60 * 1000;

// Only store a balance and the start of the next refill. No clock runs while away.
export function validEnergy(energy) {
  return energy === undefined || (
    Number.isInteger(energy?.bolts) && energy.bolts >= 0 && energy.bolts < maxEnergy &&
    Number.isSafeInteger(energy.since) && energy.since >= 0
  );
}

export function energyStatus({ energy }, now = Date.now()) {
  if (!energy) return { bolts: maxEnergy, wait: 0 };
  const elapsed = Math.max(0, now - energy.since);
  const bolts = Math.min(maxEnergy, energy.bolts + Math.floor(elapsed / refillMs));
  return { bolts, wait: bolts === maxEnergy ? 0 : refillMs - elapsed % refillMs };
}

export class OutOfEnergy extends Error {}

export function spendBolt(journey, now) {
  const { bolts, wait } = energyStatus(journey, now);
  // Throw inside the save transaction so a failed replacement preserves the old round.
  if (!bolts) throw new OutOfEnergy('No energy left');
  journey.energy = { bolts: bolts - 1, since: wait ? now + wait - refillMs : now };
}
