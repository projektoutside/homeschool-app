const minute = 60_000;
export const refillTimes = {
  red: 15 * minute,
  blue: 60 * minute,
  yellow: 6 * 60 * minute,
  purple: 24 * 60 * minute,
};

// Each empty slot stores when it was used. A full slot has no running clock.
export function ballWait(journey, id, now = Date.now()) {
  const since = journey.ballCooldowns[id];
  if (since === undefined) return 0;
  return Math.max(0, refillTimes[id] - Math.max(0, now - since));
}

export function ballInventory(journey, now = Date.now()) {
  return Object.fromEntries(Object.keys(refillTimes).map(id =>
    [id, ballWait(journey, id, now) ? 0 : 1]));
}

export function refillClock(wait) {
  const seconds = Math.ceil(wait / 1000);
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const two = n => String(n).padStart(2, '0');
  return (hours ? hours + ':' + two(minutes) : minutes) + ':' + two(seconds % 60);
}
