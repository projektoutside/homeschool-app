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

// Saved stacks stay protected from sales. Only their spare copies can be traded.
export function binderSpares(s) {
  const spares = new Map();
  const protectedIds = new Set([...s.favorites, s.settings.trophyCard]);
  for (const item of s.reveal?.items ?? []) if (!item.tossed) protectedIds.add(item.id);
  for (const id of s.settings.binderCards) {
    const count = s.owned[id]?.count;
    if (id && Number.isSafeInteger(count) && count > 1 && !protectedIds.has(id))
      spares.set(id, Math.min(tradeLimit, count - 1));
  }
  return spares;
}

export function countsOf(cards) {
  const counts = new Map();
  for (const id of cards) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

export function hasSpares(spares, cards) {
  for (const [id, count] of countsOf(cards)) if (count > (spares.get(id) ?? 0)) return false;
  return true;
}

export const canTrade = (s, cards) => !cards.length || hasSpares(binderSpares(s), cards);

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
    case 'return':
    case 'cancel': return { send: [], receive: give };
    case 'collect': return { send: [], receive: want };
    default: throw Error('Invalid trade');
  }
}
