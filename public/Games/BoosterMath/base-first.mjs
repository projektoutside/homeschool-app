// This printing needs its own inventory keys. Never relabel an older base1 copy.
export const firstId = 'base1st';
// Per pack, including packs whose guaranteed foil is a common or uncommon.
export const firstHoloChance = 3 / 8;
export const firstChaseOdds = Object.freeze({
  'base1st-2': .06,  // Blastoise
  'base1st-15': .06, // Venusaur
  'base1st-4': .03,  // Charizard
});
// Restricted to the shop, first energy unlock and set completion.
export const shopOnly = id => id === firstId;
export const rewardPack = id => shopOnly(id) ? '30th' : id;
export function availablePacks(item) {
  if (!shopOnly(item.pack)) return item.left;
  return item.product === 'booster' && !item.master && Number.isSafeInteger(item.granted) &&
    item.granted > 0 && item.granted <= item.left ? item.granted : 0;
}
export const firstName = '1999 1st Edition Base Set';
export const firstNumbers = Array.from({length: 102}, (_, i) => String(i + 1));

export function firstSet(base) {
  const names = new Map(base.cards);
  return {
    id: firstId,
    name: firstName,
    cards: firstNumbers.map(num => {
      if (!names.get(num)) throw Error('Missing Base Set card ' + num);
      return [num, names.get(num)];
    }),
  };
}

// Keep the normal shadowless print for #58, not an extra red-cheek entry.
// The generic Base Set scan is not evidence of a stamped print.
export function firstPrint(source) {
  const print = source?.prints?.find(value =>
    /^(normal|holo)\|shadowless\|stamp:1st-edition$/.test(value));
  if (!print || !source.variants?.includes('firstEdition')) return null;
  const {image, low, high, ...card} = source;
  return {...card, variants: ['firstEdition', print.split('|')[0]], prints: [print]};
}
