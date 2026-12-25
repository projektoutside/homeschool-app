import { addPack, isGift, isPack, packStock, removePack, validPack } from './pack-trades.mjs';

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

export function validTrade({give, want}, known, knownSet = () => false) {
  const valid = cards => Array.isArray(cards) && cards.length > 0 && cards.length <= tradeLimit &&
    cards.every(id => typeof id === 'string' && (isPack(id) ? validPack(id,knownSet) : known(id)));
  return valid(give) && Array.isArray(want) && (valid(want) || isGift({give,want})) &&
    !give.some(id => want.includes(id));
}

// Keep "spares" on the wire for existing guest saves. Trades can now use the last copy.
export function binderSpares(s) {
  const spares = new Map();
  const protectedIds = new Set([...s.favorites, s.settings.trophyCard]);
  for (const item of s.reveal?.items ?? []) if (!item.tossed) protectedIds.add(item.id);
  for (const id of s.settings.binderCards) {
    const count = s.owned[id]?.count;
    if (id && Number.isSafeInteger(count) && count > 0 && !protectedIds.has(id))
      spares.set(id, Math.min(tradeLimit, count));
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

export const tradeStock = s => new Map([...binderSpares(s), ...packStock(s,tradeLimit)]);
export const canTrade = (s, cards) => !cards.length || hasSpares(tradeStock(s), cards);

// Only the last copy carries the stack's finish. A declined hold can also restore its pocket.
export function lastCopies(s, cards) {
  const last=[];
  for(const [id,n] of countsOf(cards)) {
    if(isPack(id))continue;
    const stack=s.owned[id];
    if(stack?.count===n) last.push({id,holo:!!stack.holo,date:stack.date,slot:s.settings.binderCards.indexOf(id)});
  }
  return last;
}

export function removeTradeCards(s, cards) {
  if(!canTrade(s,cards))throw Error('protected');
  for(const id of cards) {
    if(isPack(id)){removePack(s,id);continue}
    if(--s.owned[id].count)continue;
    delete s.owned[id];
    s.settings.dexHistory[id]=true;
    s.settings.binderCards[s.settings.binderCards.indexOf(id)]=null;
  }
}

export function restorePockets(slots, restore=[]) {
  for(const {slot,id} of restore)
    if(slots[slot]===null && !slots.includes(id))slots[slot]=id;
}

// All prices are integer cents. An unpriced print makes the comparison incomplete.
export function tradeValues(give, want, priceOf) {
  function total(ids) {
    let cents = 0, missing = 0;
    for (const id of ids) {
      if (isPack(id)) { missing++; continue }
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

// Only pending requests can be cancelled. Direct gifts are settled on submission.
export function tradeCards(action, { give, want }) {
  switch (action) {
    case 'post': return { send: give, receive: [] };
    case 'accept': return { send: want, receive: give };
    case 'cancel': return { send: [], receive: give };
    default: throw Error('Invalid trade');
  }
}

// Apply the same additions on the server and to a sender who kept playing during delivery.
export function addTradeCards(s, cards, day, setFor, {holo=[],restore=[]}={}) {
  for (const id of cards) {
    if(isPack(id)){addPack(s,id);continue}
    const original=restore.find(card=>card.id===id);
    if (!original && !s.owned[id] && !s.settings.dexHistory[id]) (s.settings.newCards ??= {})[id]=true;
    const stack=s.owned[id] ??= {count:0,date:original?.date ?? day};
    if (!Number.isSafeInteger(stack.count) || stack.count<0 || stack.count>=1e9) throw Error('invalid');
    stack.count++;
    if(holo.includes(id))stack.holo=true;
    delete s.settings.dexHistory[id];
    const set=setFor(id);
    if (!s.settings.completedSets.includes(set.id) &&
        set.cards.every(card=>s.owned[card] || s.settings.dexHistory[card]))
      s.settings.completedSets.push(set.id);
  }
  restorePockets(s.settings.binderCards,restore);
  if(s.settings.wants) s.settings.wants=s.settings.wants.filter(id=>!s.owned[id]);
}
