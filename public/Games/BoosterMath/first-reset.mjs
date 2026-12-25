import { firstId, firstNumbers } from './base-first.mjs';

export const resetVersion = 4;
export const resetCashCents = 10000;
export const firstCard = id => typeof id === 'string' && id.startsWith(firstId + '-');
export const firstItem = id => firstCard(id) ||
  (typeof id === 'string' && id.startsWith('pack:') && id.endsWith(':' + firstId));
export const clearFirstSlots = slots => slots.map(id => firstCard(id) ? null : id);

export function retireRounds(s) {
  if (['learn','ten','mix','accuracy','best','timed'].includes(s?.session?.style)) s.session = null;
  if (s?.journey?.run?.style === 'sevens') s.journey.run = null;
}

// Old gift receipts looked like purchases. Retire previous copies and packs once.
export function resetFirst(s) {
  const t = s.settings;
  if (t.firstReset === resetVersion) return;
  // The 1.0.59 reset is a one-time balance change, never a floor on player spending.
  if (s.journey && !(t.firstReset >= 3)) s.journey.cashCents = resetCashCents;
  // Verify the original checklist before retiring these prints.
  const complete = t.completedSets?.includes(firstId) && firstNumbers.every(number => {
    const id = firstId + '-' + number;
    return s.owned[id]?.count > 0 || t.dexHistory?.[id] === true;
  });
  for (const id of Object.keys(s.owned)) if (firstCard(id)) delete s.owned[id];
  for (const id of Object.keys(t.dexHistory ?? {})) if (firstCard(id)) delete t.dexHistory[id];
  for (const id of Object.keys(t.newCards ?? {})) if (firstCard(id)) delete t.newCards[id];
  if (t.binderCards) t.binderCards = clearFirstSlots(t.binderCards);
  if (firstCard(t.trophyCard)) t.trophyCard = null;
  if (s.favorites) s.favorites = s.favorites.filter(id => !firstCard(id));
  if (s.packs) s.packs = s.packs.filter(p => p.id !== firstId);
  if (s.summons) s.summons = s.summons.filter(p => p.pack !== firstId);
  if (s.reveal?.pack === firstId) s.reveal = null;
  if (t.saleReveal?.reveal?.pack === firstId) delete t.saleReveal;
  if (s.journey?.packLog) {
    const log = s.journey.packLog;
    for (const row of log) if (row.pack === firstId) s.opened -= row.count;
    s.journey.packLog = log.filter(row => row.pack !== firstId);
  }
  // A box already earned belongs to its player even after the set becomes incomplete.
  if (t.completedSets?.includes(firstId)) {
    if (complete || t.openedSetBoxes?.includes(firstId)) t.firstBoxEarned = true;
    t.completedSets = t.completedSets.filter(id => id !== firstId);
  }
  delete t.firstShopOpened;
  t.firstReset = resetVersion;
}
