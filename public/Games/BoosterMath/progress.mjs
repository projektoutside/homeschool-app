import { modes, levels, rules, productFor, ballStyles, prizeAt } from './catalog.mjs';
import { resetFirst, resetVersion, resetCashCents, retireRounds } from './first-reset.mjs';
import { firstId, shopOnly, rewardPack, availablePacks } from './base-first.mjs';
import { extraCopies, protectedCard } from './trade-rules.mjs';
import { validWants, wantLimit } from './league-rules.mjs';
export { extraCopies };
import {
  cardById,
  setById,
  sets,
  oldPacks,
  defaultSet,
  unlocked, unlockedCount,
} from './library.mjs';
import { newBoard, availableJob, validBoard, validJob, jobMultiplier, mistakeLimit, crossedOut } from './jobs.mjs';
import { currentQuestion, newSeed } from './math.mjs';
import { spendBolt, restoreLightning, maxEnergy, extraBolts } from './energy.mjs';
import { gymMaps, levelsPerMap } from './run-rules.mjs';
import { rarityInfo } from './tcgdex.mjs';
import { drawWithLuck, holoSlot, packPools, validPullLuck } from './pack-odds.mjs';
import { starterProps, ornaments } from './desk-art.mjs';
import { deskLuck, packChances } from './luck.mjs';
import { ballWait } from './ball-cooldowns.mjs';
import {creditPoints, newJourney, validJourney, recordRound, finishRun, checkGoals, restoreBallSlots, grantFirstPacks, addReward, validGymPrize} from './vault.mjs';
const defaultHomeMusic = 28;
export const localDay = (now = new Date()) =>
  [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-');
const counts = () =>
  Object.fromEntries(
    Object.keys(modes).map((id) => [id, { solved: 0, attempts: 0, first: 0 }]),
  );
const newDay = () => ({
  date: localDay(),
  solved: 0,
  add: 0,
  sub: 0,
  claimed: [],
});
export function fresh() {
  return {
    version: 1,
    revision: 0,
    journey: newJourney(),
    name: 'Player',
    avatar: 0,
    xp: 0,
    gems: 0,
    streak: 0,
    solved: 0,
    attempts: 0,
    opened: 0,
    best: 0,
    stage: 0,
    stats: counts(),
    history: [],
    owned: {},
    selected: defaultSet,
    favorites: [],
    packs: [],
    summons: [],
    productOpens: {}, // Legacy receipt only. Never redeem this as inventory.
    session: null,
    reveal: null,
    daily: newDay(),
    badges: [],
    settings: {
      jobs: newBoard(),
      difficulty: 0,
      music: 0,
      homeMusic: defaultHomeMusic,
      sound: 45,
      motion: 'system',
      quality: 'full',
      holo: true,
      photosOnly: false,
      hints: true,
      haptics: true,
      autoAdvance: true, // Retained for older save readers. All rounds now advance automatically.
      autoToss: false,
      autoSellTiers: [],
      autoSellCents: 0,
      firstReset: resetVersion,
      completedSets: [],
      openedSetBoxes: [],
      dexHistory: {},
      wants: [],
      binderCards: [],
      trophyCard: null,
      contrast: false,
    },
  };
}
export function updateDay(s) {
  if (s.daily.date !== localDay()) s.daily = newDay();
}
export function settle(s,seed,now,random) {
  updateDay(s);
  const start = s.journey.points;
  const receipt=finishRun(s,seed,now,random);
  if (!receipt) return receipt;
  checkGoals(s);
  receipt.earned = s.journey.points - start;
  return receipt;
}
// Read badges from older saves without creating new awards.
const oldBadges = ['answer','pack','rare','add','mul','hundred','album'];
export function acceptJob(s, id, now = Date.now()) {
  const job = availableJob(s.settings.jobs, id, now);
  return beginJob(s, job, now, now);
}

export function retryJob(s, id, now = Date.now()) {
  const retry = s.settings.jobRetry;
  if (!retry || retry.job.hot || retry.job.id !== id) return false;
  // A signed-up player keeps the original deadline and reward, even after rotation.
  return beginJob(s, retry.job, retry.started, now);
}

function beginJob(s, job, started, now) {
  if (!job || s.session || s.journey.run || (s.reveal && s.reveal.phase !== 'results')) return false;
  spendBolt(s.journey, now);
  delete s.settings.jobRetry;
  s.reveal = null;
  s.session = {
    style: 'job', job, mode: job.mode, pack: job.pack, goal: job.goal,
    depth: Math.min(4, Math.max(0, job.grade - 1)), stage: null, pace: 0,
    started, seed: newSeed(), warmup: false, tried: [], feedback: '',
    misses: 0, jobMistakes: 0, done: 0, first: 0,
  };
  // A Hot Job is spent at signup. A regular job is spent only on a win.
  if (job.hot) removeListing(s.settings.jobs, job.id);
  return true;
}

function removeListing(board, id) {
  board.offers = board.offers.filter(job => job.id !== id);
}

export function start(
  s,
  { mode, depth, pack, style, pace = 120, stage = null },
  now = Date.now(),
) {
  if (
    s.session ||
    s.journey.run ||
    s.reveal ||
    !packOk(pack) || shopOnly(pack) ||
    !['practice', 'adventure'].includes(style) ||
    !Object.hasOwn(modes, mode) ||
    !levels[depth]
  )
    return;
  spendBolt(s.journey, now);
  s.session = {
    mode,
    depth,
    pack,
    style,
    stage,
    pace,
    started: now,
    seed: newSeed(),
    warmup: depth === 0 && s.stats[mode].solved < 5,
    tried: [],
    feedback: '',
    misses: 0,
    done: 0,
    first: 0,
    goal: rules.round,
  };
}
export function answer(s, seed, choice) {
  const r = s.session;
  if (!r || r.seed !== seed || r.feedback === 'correct') return false;
  const q = currentQuestion(r);
  if (!q.options.includes(choice) || r.tried?.includes(choice) || crossedOut(r, q).includes(choice)) return false;
  updateDay(s);
  s.attempts++;
  const skillIds = new Set([
    r.mode,
    ...(Object.hasOwn(modes, q.kind) ? [q.kind] : []),
  ]);
  const skills = [...skillIds].map((id) => s.stats[id]);
  for (const stat of skills) stat.attempts++;
  if (choice !== q.answer) {
    s.streak = 0;
    r.misses++;
    r.chain = 0;
    (r.tried ??= []).push(choice);
    r.feedback = 'retry';
    if (r.job && !r.job.hot && r.shield === 'ready') {
      r.shield = 'spent';
      return false;
    }
    if (r.job && ++r.jobMistakes > mistakeLimit(r.job)) {
      if (!r.job.hot) s.settings.jobRetry = { job:r.job, started:r.started };
      s.session = null;
    }
    return false;
  }
  r.feedback = 'correct';
  if (!r.misses) r.chain=(r.chain||0)+1;
  r.high=Math.max(r.high||0,r.chain||0);
  r.done++;
  s.solved++;
  creditPoints(s.journey, rules.answerPoints * jobMultiplier(r.job));
  s.streak++;
  for (const stat of skills) {
    stat.solved++;
    if (!r.misses) stat.first++;
  }
  if (!r.misses) r.first++;
  s.history.push({ mode: r.mode, first: !r.misses, date: localDay() });
  s.history = s.history.slice(-100);
  return true;
}
export function advance(s) {
  const r = s.session;
  if (!r || r.feedback !== 'correct') return;
  if (r.done < r.goal) {
    const previous = r.job && currentQuestion(r).expression;
    r.seed = newSeed();
    for (let i = 0; previous && i < 8 && currentQuestion(r).expression === previous; i++)
      r.seed = newSeed();
    r.warmup = !r.job && r.depth === 0 && s.stats[r.mode].solved < 5;
    r.tried = [];
    r.misses = 0;
    r.feedback = '';
    return;
  }
  let bonus = 0;
  r.pack = rewardPack(r.pack);
  if (r.style === 'job') {
    removeListing(s.settings.jobs, r.job.id);
    addReward(s, r.pack, productFor('booster'), jobMultiplier(r.job));
    bonus = rules.roundBonus * jobMultiplier(r.job);
  } else if (r.style === 'practice') bonus = rules.practicePoints;
  else {
    bonus = rules.roundBonus;
    if (r.stage !== null && r.stage === s.stage) s.stage++;
    s.packs.push({ id: r.pack, xp: 0 });
  }
  creditPoints(s.journey, bonus);
  s.session = null;
  recordRound(s, r);
  return { pack: r.pack, style: r.style, bonus, first: r.first, goal: r.goal,
    ...(r.job && { packs: jobMultiplier(r.job) }) };
}
export function openPack(s, pack, random = Math.random, photos = new Set(), prices, deal) {
  const index = s.packs.findIndex((p) => p.id === pack);
  if (s.reveal || index < 0 || shopOnly(pack)) return;
  const [earned] = s.packs.splice(index, 1);
  drawPack(s, pack, earned.xp, random, photos, undefined, prices, deal);
}
// Only paid, summoned or earned packs can be opened.
export function summon(s, color, random = Math.random, now = Date.now()) {
  const ball = ballStyles.find(b => b.id === color);
  if (!ball || ballWait(s.journey, color, now)) return;
  const chances = packChances(ball, deskLuck(s.journey.charms).total);
  // Use whole hundredths of a percent so fractional Luck odds cannot lose the last roll.
  const tier = prizeAt(chances.map(t => ({...t, chance:Math.round(t.chance * 100)})),
    Math.floor(random() * 10000));
  const pack = tier.sets[Math.floor(random() * tier.sets.length)];
  if (shopOnly(pack) || !setById[pack] || setById[pack].cards.length < rules.collectorSize) return;
  const item = addReward(s, pack, productFor('booster'), 1, color === 'purple');
  s.journey.ballCooldowns[color] = now;
  return item;
}
// A completed set is the receipt. Only breaking its seal needs a separate save entry.
export const boxPackCount = 36;
export function sealedBoxes(s) {
  const opened = new Set(s.settings.openedSetBoxes);
  const earned = new Set(s.settings.completedSets);
  if (s.settings.firstBoxEarned) earned.add(firstId);
  return [...earned].filter(id => packOk(id) && !opened.has(id) &&
    (id === firstId && s.settings.firstBoxEarned || setById[id].cards.every(card => unlocked(s, card.id))));
}
export function openSetBox(s, earnedFor) {
  if (!sealedBoxes(s).includes(earnedFor) || !setById[firstId] || !grantFirstPacks(s, boxPackCount)) return false;
  (s.settings.openedSetBoxes ??= []).push(earnedFor);
  return true;
}
export function openSummon(s, index, random = Math.random, photos = new Set(), prices, deal) {
  if (s.reveal || !Number.isSafeInteger(index) || index < 0) return;
  const item = s.summons[index];
  if (!item || !Number.isSafeInteger(item.left) || item.left < 1 || !productFor(item.product) || !packOk(item.pack)) return;
  if (!availablePacks(item)) return;
  // Recheck the current starting value at opening, including saved and offline packs.
  const premium = item.master ? setById[item.pack].cards
    .filter(c => rarityInfo(c)?.tier === 'ultra' && cardCents(prices, c.id) >= 3000)
    .sort((a,b) => cardCents(prices,a.id) - cardCents(prices,b.id)) : null;
  if (premium && !premium.length) return false;
  if (shopOnly(item.pack)) {
    item.granted--;
    s.settings.firstShopOpened = true;
  }
  item.left--;
  if (!item.left) s.summons.splice(index, 1);
  drawPack(s, item.pack, 0, random, photos, item.product, prices, deal, premium);
  s.reveal.summoned = true;
}
// One row per set and outer product, newest first. Replaying a reveal never draws again.
function recordPack(s, pack, product = 'round') {
  const log = s.journey.packLog ??= [];
  const index = log.findIndex(p => p.pack === pack && p.product === product);
  const row = index < 0 ? { pack, product, count: 0 } : log.splice(index, 1)[0];
  row.count++;
  log.unshift(row);
}

// Only the authenticated guest with a pending repair may use this on the original save.
// The log counts openings by product. Never infer which copies to remove from a mixed stack.
export function undoFirstOpening(s) {
  const t = s.settings;
  const first = id => cardById[id]?.series === firstId;
  const rows = s.journey.packLog?.filter(row => row.pack === firstId);
  if (t.firstOpeningRemoved || t.firstShopOpened || t.lastGuestTrade || !s.opened ||
      rows?.length !== 1 || rows[0].count !== 1 || t.completedSets.includes(firstId) ||
      Object.keys(t.dexHistory).some(first) || t.binderCards.some(first) ||
      s.favorites.some(first) || first(t.trophyCard)) return false;
  const row = rows[0];
  const ids = Object.keys(s.owned).filter(first);
  const size = row.product === 'round' ? rules.packSize : rules.collectorSize;
  if (ids.length !== size || ids.some(id => s.owned[id].count !== 1) ||
      ids.filter(id => s.owned[id].holo).length !== 1 ||
      new Set(ids.map(id => s.owned[id].date)).size !== 1 ||
      !['2026-12-22','2026-12-23'].includes(s.owned[ids[0]].date)) return false;
  const v = s.reveal;
  if (v?.pack === firstId) {
    if ((v.product ?? 'round') !== row.product || v.items.length !== size ||
        new Set(v.items.map(item => item.id)).size !== size ||
        v.items.some(item => !item.isNew || item.tossed || !ids.includes(item.id) ||
          !!item.holo !== !!s.owned[item.id].holo)) return false;
    s.reveal = null;
  }
  for (const id of ids) {
    delete s.owned[id];
    if (t.newCards) delete t.newCards[id];
  }
  s.journey.packLog.splice(s.journey.packLog.indexOf(row), 1);
  s.opened--;
  t.firstOpeningRemoved = true;
  return true;
}

function validPackLog(log, opened) {
  if (log === undefined) return true;
  if (!Array.isArray(log)) return false;
  const keys = new Set();
  let total = 0;
  for (const row of log) {
    if (!record(row) || !packOk(row.pack) ||
        (row.product !== 'round' && !productFor(row.product)) ||
        !nat(row.count) || !row.count) return false;
    const key = row.product + ':' + row.pack;
    if (keys.has(key)) return false;
    keys.add(key);
    total += row.count;
  }
  return total <= opened;
}
export const saleTiers = {
  common: 'Common',
  uncommon: 'Uncommon',
  rare: 'Rare',
  ultra: 'Ultra Rare+',
};

export const pocketsPerPage = 9;
export function setWanted(s,id,selected) {
  const list=s.settings.wants;
  if (!selected) {
    s.settings.wants=list.filter(card=>card!==id);
    return;
  }
  if (!Object.hasOwn(cardById,id) || s.owned[id] || list.includes(id) || list.length>=wantLimit) return;
  list.push(id);
}
export const binderPages = slots => Math.max(1, Math.ceil(slots.length / pocketsPerPage));

// Empty pockets are explicit so removing a card never shifts the rest of the book.
export function newBinderPage(s) {
  const slots = s.settings.binderCards;
  const next = binderPages(slots);
  if (next >= Object.keys(cardById).length) return;
  while (slots.length < (next + 1) * pocketsPerPage) slots.push(null);
  return next;
}

export function canRemovePage(slots, page) {
  const start = page * pocketsPerPage;
  return Number.isInteger(page) && page >= 0 && page < binderPages(slots) &&
    binderPages(slots) > 1 && !slots.slice(start, start + pocketsPerPage).some(Boolean);
}

export function removeEmptyPage(s, page) {
  const slots = s.settings.binderCards;
  if (!canRemovePage(slots, page)) return;
  slots.splice(page * pocketsPerPage, pocketsPerPage);
  return Math.min(page, binderPages(slots) - 1);
}

export function placeBinderCard(s, id, target, { replace = false } = {}) {
  const slots = s.settings.binderCards;
  if (typeof id !== 'string' || !Object.hasOwn(s.owned, id) ||
      !Number.isInteger(target) || target < 0 || target >= binderPages(slots) * pocketsPerPage) return;
  const source = slots.indexOf(id);
  if (source === target || (source < 0 && slots[target] && !replace)) return;
  while (slots.length <= target) slots.push(null);
  const swapped = slots[target];
  if (source >= 0) slots[source] = swapped;
  slots[target] = id;
  return { source, target, id, swapped };
}

const binderRanks = { common:1, uncommon:2, rare:3, ultra:4 };
export function sortBinder(s, order, prices) {
  const before = s.settings.binderCards;
  const byPrice = order === 'price-high' || order === 'price-low';
  if (!byPrice && order !== 'rarest' && order !== 'common') return;
  const direction = order === 'price-high' || order === 'rarest' ? -1 : 1;
  const cards = before.filter(Boolean).map(id => ({
    id, rank: byPrice ? cardCents(prices,id) : binderRanks[rarityInfo(id)?.tier] || 0,
  }));
  if (!cards.some(card => card.rank)) return;
  // Ties keep the player's order. Unpriced or unclassified prints always go last.
  cards.sort((a,b) => a.rank && b.rank ? direction * (a.rank - b.rank) : b.rank - a.rank);
  const after = before.map((_,i) => cards[i]?.id ?? null);
  if (after.every((id,i) => before[i] === id)) return false;
  s.settings.binderCards = after;
  return { before, after:after.slice() };
}

export function undoBinderMove(s, move) {
  const slots = s.settings.binderCards;
  if (move?.before) {
    if (slots.length !== move.after.length || slots.some((id,i) => id !== move.after[i])) return false;
    s.settings.binderCards = move.before;
    return true;
  }
  if (!move || slots[move.target] !== move.id) return false;
  if (move.source === -1) {
    if (move.swapped && (!Object.hasOwn(s.owned, move.swapped) || slots.includes(move.swapped))) return false;
    slots[move.target] = move.swapped;
    return true;
  }
  if (slots[move.source] !== move.swapped) return false;
  return !!placeBinderCard(s, move.id, move.source);
}

export function toggleBinderCard(s, id) {
  if (typeof id !== 'string' || !Object.hasOwn(s.owned, id)) return;
  const ids = s.settings.binderCards;
  const index = ids.indexOf(id);
  if (index !== -1) ids[index] = null;
  else {
    const empty = ids.indexOf(null);
    if (empty < 0) ids.push(id);
    else ids[empty] = id;
  }
  return index === -1;
}

function validBinder(slots, owned) {
  if (!Array.isArray(slots)) return false;
  const seen = new Set();
  for (const id of slots) {
    if (id === null) continue;
    if (!has(owned, id) || seen.has(id)) return false;
    seen.add(id);
  }
  return true;
}

// Changing the rule affects future pulls only. Existing copies need a separate review.
export function commonExtras(s) {
  const protectedIds = new Set([...s.favorites, ...s.settings.binderCards]);
  return Object.keys(s.owned).filter(id => !protectedIds.has(id) &&
      s.owned[id].count > 1 && rarityInfo(id)?.tier === 'common')
    .map(id => ({ id, count: s.owned[id].count - 1 }));
}

export function cardCents(prices, id) {
  const cents = Math.round(prices?.get(id)?.low * 100);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : 0;
}

export function collectionValue(owned, prices) {
  let cents = 0, unpriced = 0;
  for (const [id, { count }] of Object.entries(owned)) {
    const price = cardCents(prices, id);
    if (price) cents += price * count;
    else unpriced += count;
  }
  return { cents, unpriced };
}

// Record the sale in the same save as the removed copies. Later quotes never reprice cash.
function creditSale(s, count, totalCents) {
  if (!Number.isSafeInteger(totalCents) || totalCents < 0) throw Error('Invalid sale total');
  creditPoints(s.journey, count);
  s.journey.cashCents += totalCents;
}

export function tossCopies(s, id, count, cents = 0) {
  if (!Number.isSafeInteger(count) || count <= 0 || count > extraCopies(s, id)) return 0;
  s.owned[id].count -= count;
  creditSale(s, count, count * cents);
  return count;
}

function rememberCompleteSet(s, setId) {
  const set = setById[setId];
  if (!s.settings.completedSets.includes(setId) && unlockedCount(s, set) === set.cards.length)
    s.settings.completedSets.push(setId);
}

function removeOwnedCard(s, id) {
  if (s.settings.trophyCard === id) s.settings.trophyCard = null;
  s.settings.dexHistory[id] = true;
  delete s.owned[id];
}

// A confirmed sale can remove a saved card or its last copy.
export function sellCard(s, id, cents = 0) {
  if (typeof id !== 'string' || !Object.hasOwn(s.owned, id)) return false;
  if (s.owned[id].count === 1) {
    if (s.reveal?.items.some(item => item.id === id && !item.tossed)) return false;
    // Older saves predate last-copy sales. Remember the completed set before breaking it up.
    rememberCompleteSet(s, cardById[id].series);
    const slot = s.settings.binderCards.indexOf(id);
    if (slot !== -1) s.settings.binderCards[slot] = null;
    s.favorites = s.favorites.filter(card => card !== id);
    removeOwnedCard(s, id);
  } else {
    s.owned[id].count--;
  }
  creditSale(s, 1, cents);
  return true;
}

function matchesSaleRule(s, id, prices) {
  if (prices === null) return false; // Price list failed to load.
  const {autoToss, autoSellTiers, autoSellCents} = s.settings;
  const tier = rarityInfo(id)?.tier;
  // Older saves only opted in to extra Commons.
  if (autoToss) return tier === 'common' && !!s.owned[id];
  if (autoSellTiers.length && !autoSellTiers.includes(tier)) return false;
  if (!autoSellCents) return autoSellTiers.length > 0;
  // Match the Pokédex's USD ranking. Every priced finish must be below the limit.
  const high = prices?.get(id)?.high;
  return Number.isFinite(high) && high > 0 && Math.round(high * 100) < autoSellCents;
}

// Quote every unsaved copy, including rows not loaded yet. Binder cards never enter a bulk sale.
export function reviewSale(s, mode, prices) {
  if (!['matches', 'all', 'everything'].includes(mode) || !prices) return null;
  const saved = new Set(s.settings.binderCards);
  const starred = new Set(s.favorites);
  const opening = new Set(s.reveal?.items.filter(i => !i.tossed).map(i => i.id));
  const rows = [];
  let count = 0, cents = 0, unpriced = 0, protectedCount = 0, openingCount = 0, lastCopies = 0;
  for (const [id, owned] of Object.entries(s.owned)) {
    if (saved.has(id)) continue;
    if (opening.has(id)) {
      openingCount += owned.count;
      continue;
    }
    if (starred.has(id)) {
      protectedCount += owned.count;
      if (mode !== 'everything') continue;
    }
    let copies = owned.count;
    if (mode === 'matches') {
      if (!matchesSaleRule(s, id, prices)) continue;
      if (s.settings.autoToss) copies--;
    }
    if (!copies) continue;
    const price = cardCents(prices, id);
    rows.push({ id, count: copies, cents: price });
    if (copies === owned.count) lastCopies++;
    count += copies;
    cents += price * copies;
    if (!price) unpriced += copies;
  }
  return { mode, revision: s.revision, rows, count, cents, unpriced, protectedCount, openingCount, lastCopies };
}

export function confirmSale(s, quote, prices) {
  if (!quote?.count || quote.revision !== s.revision) return false;
  const sale = reviewSale(s, quote.mode, prices);
  if (!sale || sale.cents !== quote.cents || sale.count !== quote.count ||
      sale.rows.length !== quote.rows.length || sale.rows.some(({id, count, cents}, i) =>
        id !== quote.rows[i].id || count !== quote.rows[i].count || cents !== quote.rows[i].cents)) return false;
  // Remember completed sets before removing any cards, including on old saves.
  const sets = new Set(sale.rows.map(row => cardById[row.id].series));
  for (const id of sets) rememberCompleteSet(s, id);
  for (const row of sale.rows) {
    s.owned[row.id].count -= row.count;
    if (!s.owned[row.id].count) removeOwnedCard(s, row.id);
  }
  if (sale.mode === 'everything') {
    s.favorites = s.favorites.filter(id => s.owned[id]);
  }
  creditSale(s, sale.count, sale.cents);
  return true;
}

function drawPack(s, pack, xp, random, photos, product, prices, deal, premium) {
  const size = product ? rules.collectorSize : rules.packSize;
  const set = setById[pack];
  const scans = set.cards.filter((c) => photos.has(c.id));
  const available = s.settings.photosOnly && scans.length ? scans : set.cards;
  const hadMissing = available.some(c => !unlocked(s, c.id));
  const items = [];
  const profile = packPools(set, available);
  // Accept only a full, unique deal from the right set. Offline and custom decks roll locally.
  const verified = Array.isArray(deal) && deal.length === size && !scans.length &&
    new Set(deal).size === size && deal.every(id => typeof id === 'string' && cardById[id]?.series === pack);
  const ids = drawWithLuck(s.settings, profile, size, random, photos, verified ? deal.slice() : undefined);
  let guaranteed;
  if (premium) {
    guaranteed = ids.find(id => premium.some(c => c.id === id));
    if (!guaranteed) {
      // Keep natural hits and fixed slots. Leave the most valuable prints at normal odds.
      const scanned = premium.filter(c => photos.has(c.id));
      const pool = (scanned.length ? scanned : premium).slice(0, 6);
      guaranteed = pool[Math.floor(random() * pool.length)].id;
      const slot = ids.findLastIndex(id => ['common','uncommon'].includes(rarityInfo(id)?.tier));
      ids[slot < 0 ? 0 : slot] = guaranteed;
    }
  }
  const holo = holoSlot(ids, profile, random, photos);
  for (const id of ids) {
    const isNew = !unlocked(s, id);
    if (isNew) (s.settings.newCards ??= {})[id] = true;
    if (id !== guaranteed && !protectedCard(s, id) && matchesSaleRule(s, id, prices)) {
      if (!s.owned[id]) s.settings.dexHistory[id] = true;
      creditSale(s, 1, cardCents(prices, id));
      items.push({ id, isNew: false, tossed: true });
    } else {
      items.push({ id, isNew });
      delete s.settings.dexHistory[id];
      s.owned[id] ??= { count: 0, date: localDay() };
      s.owned[id].count++;
    }
  }
  markHolo(s, items[holo]);
  s.settings.wants=s.settings.wants.filter(id=>!s.owned[id]);
  const completed = hadMissing && !s.settings.completedSets.includes(pack) &&
    unlockedCount(s, set) === set.cards.length;
  if (completed) {
    s.settings.completedSets.push(pack);
    creditPoints(s.journey, rules.completionPoints);
  }
  s.opened++;
  recordPack(s, pack, product);
  s.reveal = {
    pack,
    xp,
    completed,
    ...(product ? { product } : {}),
    items,
    index: 0,
    phase: 'opening',
    flipped: false,
  };
}
function markHolo(s, item) {
  item.holo = true;
  // Stacks show the best finish. Extra copies sell first, the last sale clears it.
  if (!item.tossed) s.owned[item.id].holo = true;
}
const nat = (v, max = 1e9) => Number.isSafeInteger(v) && v >= 0 && v <= max;
const record = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const date = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const has = (obj, id) => typeof id === 'string' && Object.hasOwn(obj, id);
const packOk = (id) => has(setById, id) && id !== 'archive';
const modeOk = (id) => has(modes, id);
const saveFields = new Set(Object.keys(fresh()));
export function valid(s) {
  if (
    !record(s) ||
    Object.keys(s).some((k) => !saveFields.has(k)) ||
    s.version !== 1 ||
    !validJourney(s.journey) || (s.journey.run && s.session !== null) ||
    typeof s.name !== 'string' ||
    s.name.trim().length === 0 ||
    s.name.length > 24 ||
    !nat(s.avatar, 5) ||
    ![
      'revision',
      'xp',
      'gems',
      'streak',
      'solved',
      'attempts',
      'opened',
      'best',
      'stage',
    ].every((k) => nat(s[k])) ||
    !nat(s.best, 10) ||
    !validPackLog(s.journey.packLog, s.opened) ||
    !nat(s.stage, 18) ||
    !record(s.stats) ||
    !Object.keys(modes).every((k) => {
      const v = s.stats[k];
      return (
        record(v) &&
        ['attempts', 'solved', 'first'].every((n) => nat(v[n])) &&
        v.first <= v.solved &&
        v.solved <= v.attempts
      );
    }) ||
    !Array.isArray(s.history) ||
    s.history.length > 100 ||
    !s.history.every(
      (h) =>
        record(h) &&
        modeOk(h.mode) &&
        typeof h.first === 'boolean' &&
        date(h.date),
    ) ||
    !packOk(s.selected) ||
    !record(s.owned) ||
    !Object.entries(s.owned).every(
      ([id, v]) =>
        has(cardById, id) &&
        record(v) &&
        nat(v.count) &&
        v.count > 0 &&
        (v.holo === undefined || v.holo === true) &&
        date(v.date),
    ) ||
    !record(s.productOpens) ||
    !Object.entries(s.productOpens).every(([id, n]) => {
      const p = productFor(id);
      return p && s.solved >= p.unlock && nat(n, p.count) && n > 0;
    }) ||
    !Array.isArray(s.packs) ||
    !s.packs.every((p) => record(p) && packOk(p.id) && nat(p.xp)) ||
    !Array.isArray(s.summons) ||
    !s.summons.every(p => record(p) && packOk(p.pack) && productFor(p.product) && nat(p.left) && p.left > 0 &&
      (p.master === undefined || (p.master === true && p.product === 'booster' &&
        ballStyles.find(ball => ball.id === 'purple').boosters.some(tier => tier.sets.includes(p.pack)))) &&
      (p.granted === undefined || (p.pack === firstId && p.product === 'booster' && nat(p.granted) && p.granted <= p.left)) &&
      (p.paid === undefined || (p.pack === firstId && p.product === 'booster' && nat(p.paid) && p.paid <= p.left))) ||
    !Array.isArray(s.favorites) ||
    !s.favorites.every((id) => has(s.owned, id)) ||
    !Array.isArray(s.badges) ||
    !s.badges.every(id => oldBadges.includes(id))
  )
    return false;
  const d = s.daily,
    t = s.settings;
  if (
    !record(d) ||
    !date(d.date) ||
    (d.leo !== undefined && (!s.journey.gymWins?.[levelsPerMap-1] ||
      (d.leo !== 'ready' && !validGymPrize(d.leo)))) ||
    !['solved','add','sub'].every(id => nat(d[id])) ||
    !Array.isArray(d.claimed) ||
    !d.claimed.every(id => ['solved','add','sub'].includes(id)) ||
    !record(t) || !validBoard(t.jobs) ||
    (t.jobRetry !== undefined && (!validJob(t.jobRetry?.job) || t.jobRetry.job.hot || s.session?.job ||
      !nat(t.jobRetry.started, 9e15) || t.jobRetry.started >= t.jobRetry.job.expires ||
      t.jobRetry.job.id > t.jobs.serial)) ||
    (t.pullLuck !== undefined && !validPullLuck(t.pullLuck)) ||
    (t.autoToss !== undefined && typeof t.autoToss !== 'boolean') ||
    !validBinder(t.binderCards, s.owned) ||
    !validWants(t.wants,id=>has(cardById,id) && !has(s.owned,id)) ||
    (t.trophyCard !== null && !has(s.owned, t.trophyCard)) ||
    !Array.isArray(t.autoSellTiers) ||
    !nat(t.autoSellCents) ||
    (t.newCards !== undefined && (!record(t.newCards) ||
      !Object.entries(t.newCards).every(([id, flag]) => has(cardById, id) && flag === true))) ||
    !record(t.dexHistory) ||
    !Object.entries(t.dexHistory).every(([id, seen]) => has(cardById, id) && seen === true) ||
    !Array.isArray(t.completedSets) || t.completedSets.some(id => !has(setById, id)) ||
    t.completedSets.length !== new Set(t.completedSets).size ||
    (t.openedSetBoxes !== undefined && (!Array.isArray(t.openedSetBoxes) ||
      t.openedSetBoxes.some(id => !packOk(id) || (!t.completedSets.includes(id) && !(id === firstId && t.firstBoxEarned === true))) ||
      new Set(t.openedSetBoxes).size !== t.openedSetBoxes.length)) ||
    (t.autoToss && (t.autoSellTiers.length > 0 || t.autoSellCents > 0)) ||
    t.autoSellTiers.length !== new Set(t.autoSellTiers).size ||
    !t.autoSellTiers.every(tier => has(saleTiers, tier)) ||
    !nat(t.difficulty, 4) ||
    !nat(t.music, 100) ||
    !nat(t.homeMusic, 100) ||
    !nat(t.sound, 100) ||
    !['system', 'reduced', 'full'].includes(t.motion) ||
    !['full', 'light'].includes(t.quality) ||
    !['photosOnly', 'holo', 'hints', 'contrast', 'autoAdvance','haptics'].every(
      (k) => typeof t[k] === 'boolean',
    )
  )
    return false;
  if (s.session !== null) {
    const r = s.session;
    if (
      !record(r) ||
      !modeOk(r.mode) ||
      !nat(r.depth, 4) ||
      !packOk(r.pack) ||
      ![
        'job',
        'practice',
        'adventure',
      ].includes(r.style) ||
      !(r.stage === null || nat(r.stage, 17)) ||
      !nat(r.seed, 4294967295) ||
      (r.shield !== undefined && (!r.job || r.job.hot || !['ready', 'spent'].includes(r.shield))) ||
      (r.split !== undefined && (!r.job || r.job.hot || r.split !== true)) ||
      !nat(r.started, 9e15) ||
      !nat(r.pace, 3600) ||
      (r.style === 'job'
        ? !validJob(r.job) || r.job.goal !== r.goal || r.job.mode !== r.mode ||
          r.job.pack !== r.pack || r.job.expires <= r.started || r.job.id > t.jobs.serial ||
          !nat(r.jobMistakes, mistakeLimit(r.job)) ||
          (r.job.hot && t.jobs.offers.some(j => j.id === r.job.id)) || (r.done === r.goal && r.feedback !== 'correct')
        : r.job !== undefined || ![5, 10].includes(r.goal)) ||
      !nat(r.done, r.goal) ||
      !nat(r.first, r.done) ||
      !nat(r.high ?? 0, r.done) || !nat(r.chain ?? 0, r.done) ||
      !nat(r.misses) ||
      (r.warmup !== undefined && typeof r.warmup !== 'boolean') ||
      (r.tried !== undefined &&
        (!Array.isArray(r.tried) ||
          r.tried.length > 3 ||
          !r.tried.every(
            (v) =>
              typeof v === 'string' &&
              v !== currentQuestion(r).answer &&
              currentQuestion(r).options.includes(v),
          ))) ||
      !['', 'correct', 'retry'].includes(r.feedback)
    )
      return false;
  }
  if (s.reveal !== null) {
    const v = s.reveal;
    const product = productFor(v?.product);
    const size = product ? rules.collectorSize : rules.packSize;
    if (
      !record(v) ||
      !nat(v.xp) ||
      (!packOk(v.pack) && v.pack !== 'archive') ||
      (v.completed !== undefined && typeof v.completed !== 'boolean') ||
      (v.summoned !== undefined && (v.summoned !== true || !product || v.xp !== 0 || !packOk(v.pack))) ||
      (v.product !== undefined && (!product || (!v.summoned && !s.productOpens[v.product]))) ||
      !nat(v.index, size - 1) ||
      !['opening', 'reveal', 'results'].includes(v.phase) ||
      typeof v.flipped !== 'boolean' ||
      !Array.isArray(v.items) ||
      v.items.length !== size ||
      !v.items.every(
        (i) =>
          record(i) &&
          has(cardById, i.id) &&
          (i.tossed === true || has(s.owned, i.id)) &&
          cardById[i.id].series === v.pack &&
          (i.holo === undefined || i.holo === true) &&
          (i.tossed === undefined || (i.tossed === true && i.isNew === false)) &&
          typeof i.isNew === 'boolean',
      )
    )
      return false;
  }
  return true;
}
// Each offline build validates only the maps it knows. Keep newer maps in
// separate fields that older builds preserve, including the original Frost key.
const gymExtensions = gymMaps.slice(1).map((_, i) => ({
  field: i === 0 ? 'gymExtension' : 'gymExtension' + (i + 1),
  offset: (i + 1) * levelsPerMap,
}));
export function savedJourney(j) {
  const saved = { ...j };
  // Build 43 rejects unknown desk items and partial balances of 10 or 11.
  // It preserves extra journey fields, so keep the new data there on disk.
  for (const {id,cost} of ornaments) {
    if (!cost || !j.charms?.items[id]) continue;
    if (!saved.companions) {
      saved.companions = {};
      saved.charms = {...j.charms, items:{...j.charms.items}};
    }
    saved.companions[id] = j.charms.items[id];
    delete saved.charms.items[id];
  }
  if (j.lightning && j.energy?.bolts >= maxEnergy) {
    saved.energy = {...j.energy, bolts:j.energy.bolts-extraBolts};
    saved.reserveSince = j.energy.since;
  }
  for (let i = gymExtensions.length - 1; i >= 0; i--) {
    const { field, offset } = gymExtensions[i];
    if (!saved.gymWins || saved.gymWins.length < offset) continue;
    const extra = { wins: saved.gymWins.slice(offset), records: {} };
    saved.gymWins = saved.gymWins.slice(0, offset);
    const records = saved.gymRecords;
    if (records) {
      saved.gymRecords = {};
      for (const [level, score] of Object.entries(records))
        (Number(level) > offset ? extra.records : saved.gymRecords)[level] = score;
    }
    for (const key of ['run', 'last']) {
      if (saved[key]?.gymLevel > offset) {
        extra[key] = saved[key];
        saved[key] = null;
      }
    }
    if (extra.wins.length || extra.run || extra.last || Object.keys(extra.records).length)
      saved[field] = extra;
  }
  if (saved.last?.drop === null) {
    saved.lastScore = saved.last;
    saved.last = null;
  }
  return saved;
}
export function migrate(data) {
  // Early standalone exports stored just the player name and earned XP.
  if (data?.version === 0 && typeof data.name === 'string' && nat(data.xp)) {
    const s = fresh();
    s.journey = newJourney(data.xp, { legacy: true });
    s.journey.cashCents = resetCashCents;
    s.journey.charms = {seed:0, items:starterProps()};
    s.name = data.name.trim().slice(0, 24) || 'Player';
    s.xp = data.xp;
    return s;
  }
  if (
    data?.version === 1 &&
    record(data.settings) &&
    data.settings.autoAdvance === undefined
  )
    data.settings.autoAdvance = true;
  if (data?.version === 1 && data.productOpens === undefined)
    data.productOpens = {};
  if (data?.version === 1 && data.summons === undefined)
    data.summons = [];
  if (data?.version === 1 && data.selected === undefined) {
    const convert = (id) => (has(oldPacks, id) ? oldPacks[id] : id);
    data.selected = convert(
      data.session?.pack ??
        data.reveal?.pack ??
        data.packs?.[0]?.id ??
        defaultSet,
    );
    if (record(data.session)) data.session.pack = convert(data.session.pack);
    if (Array.isArray(data.packs))
      for (const p of data.packs) if (record(p)) p.id = convert(p.id);
    if (record(data.reveal) && has(oldPacks, data.reveal.pack))
      data.reveal.pack = 'archive';
  }
  if (
    data?.version === 1 &&
    record(data.settings) &&
    data.settings.photosOnly === undefined
  )
    data.settings.photosOnly = false;
  if (data?.version === 1 && record(data.settings) && data.settings.homeMusic === undefined)
    data.settings.homeMusic = defaultHomeMusic;
  if (data?.version === 1 && record(data.settings)) {
    if (data.settings.jobs === undefined) data.settings.jobs = newBoard();
    const retry = data.settings.jobRetry;
    if (retry?.job?.hot && validJob(retry.job) && validBoard(data.settings.jobs)) {
      removeListing(data.settings.jobs, retry.job.id);
      delete data.settings.jobRetry;
    }
    if (data.settings.jobSession !== undefined) {
      if (data.session === null && !data.settings.journey?.run)
        data.session = data.settings.jobSession;
      delete data.settings.jobSession;
    }
    // Old active jobs had no cumulative counter. Start the allowance on upgrade.
    if (data.session?.job && data.session.jobMistakes === undefined) data.session.jobMistakes = 0;
    if (data.settings.autoToss === undefined) data.settings.autoToss = false;
    if (data.settings.autoSellTiers === undefined) data.settings.autoSellTiers = [];
    if (data.settings.autoSellCents === undefined) data.settings.autoSellCents = 0;
    if (data.settings.completedSets === undefined) data.settings.completedSets = [];
    if (data.settings.binderCards === undefined) data.settings.binderCards = [];
    if (data.settings.wants === undefined) data.settings.wants = [];
    // An imported save can mention a live print this device hasn't synced.
    if (Array.isArray(data.settings.wants) && record(data.owned))
      data.settings.wants=data.settings.wants.filter(id=>typeof id==='string' && has(cardById,id) && !has(data.owned,id));
    if (data.settings.trophyCard === undefined) data.settings.trophyCard = null;
    if (data.settings.saleReveal !== undefined) {
      const { opened, reveal } = data.settings.saleReveal;
      if (data.reveal === null && opened === data.opened) data.reveal = reveal;
      delete data.settings.saleReveal;
    }
    if (data.settings.haptics === undefined) data.settings.haptics=true;
    // Older builds reject new top-level keys but preserve additional settings.
    if (data.journey === undefined)
      data.journey = data.settings.journey === undefined ? newJourney(data.xp, { legacy: true }) : data.settings.journey;
    delete data.settings.journey;
    if (record(data.journey) && Object.hasOwn(data.journey, 'lastScore')) {
      if (data.journey.last === null) data.journey.last = data.journey.lastScore;
      delete data.journey.lastScore;
    }
    const j = data.journey;
    if (record(j) && Object.hasOwn(j,'companions')) {
      if (!record(j.companions) || !record(j.charms?.items) ||
          Object.keys(j.companions).some(id=>!ornaments.some(p=>p.id===id && p.cost)))
        throw Error('Invalid companion list.');
      j.charms.items = {...j.charms.items,...j.companions};
      delete j.companions;
    }
    if (record(j) && Object.hasOwn(j,'reserveSince')) {
      if (j.lightning && j.energy && j.energy.since===j.reserveSince)
        j.energy.bolts+=extraBolts;
      delete j.reserveSince;
    }
    if (record(j) && j.cashCents === undefined) j.cashCents = 0;
    // Old XP overlaps scores already awarded. Preserve lifetime earnings without paying those scores twice.
    if (record(j) && j.lifetimePoints === undefined) j.lifetimePoints = Math.max(j.points, data.xp);
    for (const { field, offset } of gymExtensions) {
      if (!record(j) || !Object.hasOwn(j, field)) continue;
      const extra = j[field];
      const inMap = level => level > offset && level <= offset + levelsPerMap;
      if (!Array.isArray(j.gymWins) || j.gymWins.length !== offset ||
          !record(extra) || !Array.isArray(extra.wins) || extra.wins.length > levelsPerMap ||
          !record(extra.records) || Object.keys(extra.records).some(level => !inMap(Number(level))) ||
          (extra.run && !inMap(extra.run.gymLevel)) || (extra.last && !inMap(extra.last.gymLevel)))
        throw Error('Invalid gym progress.');
      j.gymWins = j.gymWins.concat(extra.wins);
      if (Object.keys(extra.records).length)
        j.gymRecords = { ...j.gymRecords, ...extra.records };
      if (!data.session && extra.run) j.run ??= extra.run;
      if (extra.last) j.last ??= extra.last;
      delete j[field];
    }
  }
  // Preserve saved job progress, replacing only a retired prize with another Mythical pack.
  if (data?.version === 1 && record(data.settings)) {
    // Old Master Ball stacks could contain this set before its removal from the draw pool.
    // Drop retired stock before validating against today's eligible Master Ball sets.
    if (data.settings.firstReset !== resetVersion && Array.isArray(data.summons))
      data.summons = data.summons.filter(item => item?.pack !== firstId);
    if (shopOnly(data.selected)) data.selected = defaultSet;
    const offers = data.settings.jobs?.offers;
    const jobs = Array.isArray(offers) ? [...offers] : [];
    jobs.push(data.settings.jobRetry?.job, data.session?.job, data.session);
    for (const entry of jobs) if (shopOnly(entry?.pack)) entry.pack = rewardPack(entry.pack);
  }
  // Retire old lesson and challenge sessions without reversing earned points.
  retireRounds(data);
  const oldDex = record(data?.settings) && data.settings.dexHistory === undefined;
  if (oldDex) data.settings.dexHistory = {};
  if (!valid(data)) throw Error('This file is not a valid Booster Math save.');
  // Resume a pre-holo pack without changing any committed cards or sales.
  const items = data.reveal?.items;
  if (items && !items.some(i => i.holo)) markHolo(data, items[holoSlot(items.map(i => i.id))]);
  // Pre-history saves can still prove completed sets and pending sales.
  if (oldDex) {
    for (const setId of data.settings.completedSets) {
      for (const {id} of setById[setId].cards)
        if (!data.owned[id]) data.settings.dexHistory[id] = true;
    }
    for (const {id} of data.reveal?.items ?? [])
      if (!data.owned[id]) data.settings.dexHistory[id] = true;
  }
  // Older collections can prove completion even if the game did not record the final pull.
  if (data.settings.openedSetBoxes === undefined) {
    data.settings.openedSetBoxes = [];
    for (const set of sets)
      if (set.cards.length && !data.settings.completedSets.includes(set.id) &&
          set.cards.every(card => unlocked(data, card.id))) data.settings.completedSets.push(set.id);
  }
  // Consume each old gem once. Saving a zero prevents repeat credits after reload.
  if (data.gems > 0) {
    creditPoints(data.journey, data.gems);
    data.gems = 0;
    if (!validJourney(data.journey)) throw Error('Invalid point balance.');
  }
  // A clock correction or a save from another device must not freeze refills.
  if (data.journey.energy?.since > Date.now()) data.journey.energy.since = Date.now();
  const j = data.journey;
  j.charms ??= {seed:0, items:{}};
  j.charms.items.figure ??= starterProps().figure;
  restoreLightning(j);
  restoreBallSlots(data.journey);
  if (!data.journey.packLog && data.opened && packOk(data.reveal?.pack))
    recordPack(data, data.reveal.pack, data.reveal.product);
  resetFirst(data);
  return data;
}
