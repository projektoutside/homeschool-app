import { binderPacks } from './products.mjs';
import { openPack, openSummon, cardCents } from './progress.mjs';
import { availablePacks } from './base-first.mjs';
import { rarityInfo } from './tcgdex.mjs';
import { cardById } from './library.mjs';

export const batchSize = 40;
export const pageSize = 10;

export function openingPlan(state, action) {
  const rows = binderPacks(state).filter(p => !action || p.action === action);
  return {
    rows,
    count: rows.reduce((n, p) => n + p.count, 0),
    cards: rows.reduce((n, p) => n + p.count * p.cards, 0),
  };
}

// Only describe work on this page of the queue. A stack may be much larger than memory.
export function* openingBatches(rows) {
  let batch = [];
  for (const row of rows) {
    for (let i = 0; i < row.count; i++) {
      batch.push(row);
      if (batch.length === batchSize) {
        yield batch;
        batch = [];
      }
    }
  }
  if (batch.length) yield batch;
}

// Runs inside one save transaction. Never trust a stack index after removing a row.
export function openBatch(s, batch, prices, deals, photos, random = Math.random) {
  if (!batch.length || batch.length > batchSize || (s.reveal && s.reveal.phase !== 'results'))
    throw Error('Packs changed');
  s.reveal = null;
  const reveals = [];
  for (const [i, row] of batch.entries()) {
    if (row.action.startsWith('open-earned/')) {
      openPack(s, row.pack, random, photos, prices, deals[i]);
    } else {
      const index = s.summons.findIndex(p => p.pack === row.pack &&
        !!p.master === !!row.master && availablePacks(p) > 0);
      if (index < 0 || openSummon(s, index, random, photos, prices, deals[i]) === false)
        throw Error('Pack unavailable');
    }
    if (!s.reveal || s.reveal.pack !== row.pack || s.reveal.items.length !== row.cards)
      throw Error('Packs changed');
    reveals.push(s.reveal);
    s.reveal = null;
  }
  return reveals;
}

export function newReceipt() {
  return {packs:0, cards:0, sold:0, completed:0, highlights:new Map(), picks:new Map()};
}

// Group every kept print, including saved duplicates and sets with no highlights.
export function collectPicks(picks, reveal) {
  const counts = picks.get(reveal.pack) ?? new Map();
  picks.set(reveal.pack, counts);
  for (const {id, tossed} of reveal.items)
    if (!tossed) counts.set(id, (counts.get(id) ?? 0) + 1);
  return picks;
}

// Keep the opening order between sets and rank hits only within their own set.
export function highlightPages(receipt) {
  const sets = new Map();
  for (const hit of receipt.highlights.values()) {
    const pack = cardById[hit.id].series;
    if (!sets.has(pack)) sets.set(pack, []);
    sets.get(pack).push(hit);
  }
  const pages = [];
  for (const [pack, hits] of sets) {
    hits.sort((a, b) => b.cents - a.cents);
    for (let i = 0; i < hits.length; i += pageSize)
      pages.push({pack, items:hits.slice(i, i + pageSize)});
  }
  return pages;
}

// A receipt never changes the save. Show repeated hits together, with their copy counts.
export function recordPulls(receipt, reveals, prices) {
  for (const reveal of reveals) {
    collectPicks(receipt.picks, reveal);
    receipt.packs++;
    if (reveal.completed) receipt.completed++;
    for (const card of reveal.items) {
      receipt.cards++;
      if (card.tossed) receipt.sold++;
      const cents = cardCents(prices, card.id);
      const rarity = rarityInfo(card.id);
      if (cents < 1000 && rarity?.tier !== 'ultra' &&
          !(card.holo && rarity?.tier === 'rare')) continue;
      const key = card.id + (card.tossed ? '/sold' : '');
      const prior = receipt.highlights.get(key);
      if (!prior) receipt.highlights.set(key, {...card, cents, count:1});
      else {
        prior.count++;
        if (card.holo) prior.holo = true;
        if (card.isNew) prior.isNew = true;
      }
    }
  }
}
