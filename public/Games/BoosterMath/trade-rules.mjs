// Shared by the desk and the league. The holo finish belongs to the kept stack.
export function protectedCard(s, id) {
  return s.favorites.includes(id) || s.settings.binderCards.includes(id);
}

export function extraCopies(s, id) {
  if (!Object.hasOwn(s.owned, id) || protectedCard(s, id)) return 0;
  return s.owned[id].count - 1;
}

export const tradeLimit = 4;
export const tradePageSize = 20;

export function validTrade({give, want}, known) {
  const valid = cards => Array.isArray(cards) && cards.length > 0 && cards.length <= tradeLimit &&
    cards.every(id => typeof id === 'string' && known(id));
  return valid(give) && valid(want) && !give.some(id => want.includes(id));
}

export function tradeSpares(s, id) {
  if (!Number.isSafeInteger(s.owned[id]?.count) || s.settings.trophyCard === id ||
      s.reveal?.items.some(item => item.id === id && !item.tossed)) return 0;
  return Math.max(0, extraCopies(s, id));
}

export function countsOf(cards) {
  const counts = new Map();
  for (const id of cards) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

export function canTrade(s, cards) {
  for (const [id, count] of countsOf(cards)) if (count > tradeSpares(s, id)) return false;
  return true;
}

// All prices are integer cents. An unpriced print makes the comparison incomplete.
export function tradeValues(give, want, priceOf) {
  function total(ids) {
    let cents = 0, missing = 0;
    for (const id of ids) {
      const price = priceOf(id);
      if (price) cents += price;
      else missing++;
    }
    return { cents, missing };
  }
  const send = total(give), receive = total(want);
  const difference = send.missing || receive.missing ? null : receive.cents - send.cents;
  return { send, receive, difference };
}

// Posting moves the spare into the offer. Only one of cancel or collect can return a card.
export function tradeCards(action, { give, want }) {
  switch (action) {
    case 'post': return { send: give, receive: [] };
    case 'accept': return { send: want, receive: give };
    case 'cancel': return { send: [], receive: give };
    case 'collect': return { send: [], receive: want };
    default: throw Error('Invalid trade');
  }
}
