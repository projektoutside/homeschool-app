import { validEnergy } from './energy.mjs';
import {
  gymStage,
  gymLevels,
  levelsPerMap,
  gymOpen,
  wonGymMaster,
  mysteryBalls,
  mysteryBallFor,
  tiers,
  balls,
  secrets,
  trophies,
  byId,
  badges,
  weekly,
  pace,
  guaranteed,
  secretEvery,
  goods,
  trophyGoal,
} from './run-rules.mjs';
import { newSeed } from './math.mjs';
import { validRun, validChallenge, operationFor, scoreRun, runKey, expired } from './sprint.mjs';
import { rules, levelOf, boosterSets, gymPrizes, prizeAt, productFor } from './catalog.mjs';
import { validCharms, offer, ownsProp, canBuy } from './luck.mjs';
import { starterProps } from './desk-art.mjs';

export function weekKey(now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return [start.getFullYear(), start.getMonth() + 1, start.getDate()].join('-');
}
function week(key) {
  return { key, solved: 0, rounds: 0, streak: 0, claimed: [] };
}
export function newJourney(points = 0, { legacy = false } = {}) {
  return {
    version: 1,
    ...(!legacy && {
      starterKit: 2,
      charms: { seed: newSeed(), items: starterProps() },
    }),
    run: null,
    gymWins: [],
    last: null,
    points,
    lifetimePoints: points,
    cashCents: 0,
    shards: 0,
    rounds: 0,
    draws: {},
    owned: [],
    sets: [],
    awards: [],
    bestCombo: 0,
    perfects: 0,
    improved: 0,
    fast: 0,
    comebacks: 0,
    sevens: [],
    records: {},
    equipped: {},
    items: [],
    week: week(weekKey()),
  };
}
// Spending points never takes away a player's earned level.
export function creditPoints(j, amount) {
  j.lifetimePoints = Math.max(j.lifetimePoints, j.points) + amount;
  j.points += amount;
}
export function updateWeek(j, key = weekKey()) {
  if (j.week.key !== key) j.week = week(key);
}
export function claimWeek(j, id) {
  updateWeek(j);
  const goal = weekly.find(([key]) => key === id);
  if (!goal || j.week[id] < goal[2] || j.week.claimed.includes(id))
    return false;
  j.week.claimed.push(id);
  creditPoints(j, pace.weeklyPoints);
  return true;
}
function randomBelow(limit) {
  const bound = 4294967296 - (4294967296 % limit);
  let value;
  do {
    value = newSeed();
  } while (value >= bound);
  return value % limit;
}
export function tierAt(roll) {
  if (!Number.isInteger(roll) || roll < 0 || roll >= 10000)
    throw Error('Invalid draw');
  for (const [i, tier] of tiers.entries()) {
    roll -= tier.weight;
    if (roll < 0) return i;
  }
  throw Error('Invalid drop table');
}
export function rollBall(random = randomBelow) {
  const tier = tierAt(random(10000));
  const set = random(3);
  return tier === 5 && random(secretEvery) === 0
    ? secrets[set]
    : balls[set * 6 + tier];
}
export const craftCost = (b) => (b.secret ? 120 : tiers[b.tier].cost);
function collect(j, ball) {
  const repeat = j.owned.includes(ball.id);
  const shards = repeat ? tiers[ball.tier].shards : 0;
  if (!repeat) j.owned.push(ball.id);
  j.shards += shards;
  return { id: ball.id, fresh: !repeat, shards };
}
export function checkGoals(s) {
  const j = s.journey;
  for (const b of trophies) {
    if (s.stats[b.op].first >= trophyGoal && !j.owned.includes(b.id))
      collect(j, b);
  }
  for (let i = 0; i < 3; i++) {
    if (
      !j.sets.includes(i) &&
      balls.filter((b) => b.set === i).every((b) => j.owned.includes(b.id))
    ) {
      j.sets.push(i);
      creditPoints(j, pace.setPoints);
    }
  }
  for (const [id, , , goal, count] of badges) {
    if (count(s) >= goal && !j.awards.includes(id)) {
      j.awards.push(id);
      creditPoints(j, rules.badgePoints);
    }
  }
  for (const [id, ready] of [
    ['night', levelOf(j.lifetimePoints) >= 10],
    ['boreal', j.sets.length > 0],
    ['champion', trophies.some((b) => j.owned.includes(b.id))],
  ]) {
    if (ready && !j.items.includes(id)) j.items.push(id);
  }
}
export function craft(s, id) {
  const j = s.journey,
    b = Object.hasOwn(byId, id) && byId[id];
  if (!b || b.op || j.owned.includes(id) || j.shards < craftCost(b))
    return false;
  j.shards -= craftCost(b);
  collect(j, b);
  checkGoals(s);
  return true;
}
export function wear(j, id) {
  const slot = j.owned.includes(id)
    ? 'ball'
    : j.items.includes(id) && goods[id]?.slot;
  if (!slot) return false;
  if (j.equipped[slot] === id) delete j.equipped[slot];
  else j.equipped[slot] = id;
  return true;
}
export function purchase(s, id) {
  const j = s.journey,
    item = Object.hasOwn(goods, id) && goods[id];
  if (
    !item ||
    !item.cost ||
    j.items.includes(id) ||
    item.cost > j.points ||
    j.rounds < item.rounds
  )
    return false;
  j.points -= item.cost;
  j.items.push(id);
  wear(j, id);
  return true;
}
export function buyReward(s, id, random = randomBelow) {
  const j = s.journey;
  const item = offer(id);
  if (!item || !canBuy(j, item)) return false;
  if (item.kind === 'prop') {
    if (ownsProp(j, item)) return false;
    const charms = j.charms ??= {seed:random(1000000000), items:{}};
    charms.items[id] = {hidden:true};
  } else if (item.kind === 'ball') {
    const bought = j.boughtBalls ??= {};
    bought[id] = (bought[id] ?? 0) + 1;
  } else {
    j.cashCents -= item.cashCents;
    stashProduct(s, id, productFor('booster'));
  }
  j.points -= item.cost;
  return true;
}
// Older profiles only kept their last draw. Crafted designs and gifts don't count.
export function drawCounts(j) {
  if (j.draws) return j.draws;
  if (!j.last?.drop || !j.rounds) return {};
  return { [mysteryBallFor(byId[j.last.drop.id].tier).id]: 1 };
}
// Keep purchases separate from real Mystery Ball wins.
const starterBalls = { red: 1, blue: 1, yellow: 0, purple: 0 };
export function ballInventory(j) {
  const earned = drawCounts(j);
  return Object.fromEntries(
    mysteryBalls.map(({ id }) => [
      id,
      // The original five red balls are part of existing players’ balances.
      (id === 'red' && !j.starterKit ? 5 : starterBalls[id]) + (earned[id] ?? 0) + (j.boughtBalls?.[id] ?? 0) - (j.spentBalls?.[id] ?? 0),
    ]),
  );
}
function grant(s, score, random) {
  const j = s.journey;
  j.draws = drawCounts(j);
  j.rounds++;
  creditPoints(j, score.points);
  j.week.solved += score.correct;
  j.week.rounds++;
  j.week.streak = Math.max(j.week.streak, score.best);
  j.bestCombo = Math.max(j.bestCombo, score.best);
  if (score.perfect) j.perfects++;
  let drop = null;
  if (wonGymMaster(score)) {
    const design = rollBall(random);
    drop = collect(j, design);
    const ball = mysteryBallFor(design.tier);
    j.draws[ball.id] = (j.draws[ball.id] ?? 0) + 1;
  }
  const tier = guaranteed.find(([step]) => j.rounds % step === 0)?.[1];
  let gift = null;
  if (tier !== undefined) {
    const pool = balls.filter((b) => b.tier === tier);
    gift = collect(j, pool.find((b) => !j.owned.includes(b.id)) || pool[0]);
  }
  return { drop, gift };
}
// Lesson answers and completion bonuses were already credited during play.
export function lessonReward(s, lesson) {
  const result = grant(s, {
    points: 0,
    correct: lesson.done,
    best: lesson.high || 0,
    perfect: lesson.first === lesson.goal,
  });
  checkGoals(s);
  return result;
}
// Merge only identical products from the same print set. The newest comes first.
export function stashProduct(s, pack, product) {
  const index = s.summons.findIndex(item => item.pack === pack && item.product === product.id);
  const item = index < 0
    ? { product: product.id, pack, left: 0 }
    : s.summons.splice(index, 1)[0];
  item.left += product.count;
  s.summons.unshift(item);
  return item;
}
export function awardGymPrize(s, random = randomBelow) {
  const { product } = prizeAt(gymPrizes, random(100));
  const pack = boosterSets[random(boosterSets.length)];
  stashProduct(s, pack, product);
  return { product: product.id, pack };
}
export function validGymPrize(prize) {
  return obj(prize) && gymPrizes.some(({product}) => product.id === prize.product) &&
    boosterSets.includes(prize.pack);
}
export function finishRun(s, seed, now, random = randomBelow) {
  const j = s.journey,
    r = j.run;
  if (!r || r.seed !== seed || r.paused || now < r.since || !validRun(r))
    return;
  if (r.gymLevel && !gymOpen(j, r.gymLevel)) return;
  const score = scoreRun(r);
  if (!expired(r, score, now)) return;
  j.run = null;
  // Let a child who never answered try again. No points or drops for idle timers.
  if (!score.count) {
    j.last = null;
    return null;
  }
  const start = j.points,
    awards = j.awards.length,
    badgesBefore = s.badges.length;
  const items = j.items.length,
    sets = j.sets.length,
    owned = j.owned.length;
  if (r.gymLevel && score.count < gymStage(r.gymLevel).count) score.timedOut = true;
  if (r.gymLevel && score.correct >= gymStage(r.gymLevel).goal) {
    // One best passing score per level, always in order, even after a replay.
    const wins = j.gymWins ??= [];
    const index = r.gymLevel - 1;
    wins[index] = Math.max(wins[index] ?? 0, score.correct);
  }
  s.attempts += score.count;
  s.solved += score.correct;
  s.streak =
    (score.correct === score.count ? s.streak : 0) + score.correctStreak;
  s.daily.solved += score.correct;
  // The dashboard's history uses one record for each completed fact.
  score.outcomes.forEach((first, index) => {
    const mode = operationFor(r, index);
    const stats = s.stats[mode];
    stats.attempts++;
    if (first) {
      stats.solved++;
      stats.first++;
      if (mode === 'add' || mode === 'sub') s.daily[mode]++;
    }
    s.history.push({ mode, first, date: s.daily.date });
  });
  s.history = s.history.slice(-100);
  j.sevens = [...new Set([...j.sevens, ...score.facts])];
  j.fast = Math.max(score.fast, j.fast);
  j.comebacks += score.comebacks;
  const records = r.gymLevel ? (j.gymRecords ??= {}) : j.records;
  const key = r.gymLevel || runKey(r),
    prior = records[key] || 0;
  const points = score.points + (score.perfect ? pace.perfect : 0);
  const record = points > prior;
  if (record && prior > 0) j.improved++;
  records[key] = Math.max(prior, points);
  const loot = grant(s, { ...score, points, gymLevel: r.gymLevel }, random);
  creditPoints(j, score.correct * (r.style === 'timed' ? pace.timedBonus : pace.practiceBonus));
  if (loot.drop) {
    loot.prize = awardGymPrize(s, random);
    if (r.gymLevel === levelsPerMap) s.daily.leo ??= 'ready';
  } else if (score.correct >= 5) {
    s.packs.push({ id: s.selected, xp: 0 });
  }
  checkGoals(s);
  j.last = {
    seed,
    ...(r.gymLevel ? { gymLevel: r.gymLevel } : {}),
    ...(score.timedOut ? { timedOut: true } : {}),
    mode: r.mode,
    depth: r.depth,
    style: r.style,
    count: score.count,
    correct: score.correct,
    best: score.best,
    perfect: score.perfect,
    points,
    earned: j.points - start,
    prior,
    record,
    // Retain the v1 receipt format for older offline clients.
    xp: 0,
    from: 0,
    awards: j.awards.slice(awards),
    items: j.items.slice(items),
    sets: j.sets.slice(sets),
    trophies: j.owned.slice(owned).filter((id) => byId[id].op),
    revealed: !loot.drop,
    ...loot,
    badges: s.badges.slice(badgesBefore),
  };
  return j.last;
}

const obj = (v) => v && typeof v === 'object' && !Array.isArray(v);
const amount = (v) => Number.isSafeInteger(v) && v >= 0 && v <= 1e10;
const list = (v, check) =>
  Array.isArray(v) && new Set(v).size === v.length && v.every(check);
const award = (id) => badges.some(([key]) => id === key);
const cosmetic = (id) =>
  typeof id === 'string' && Object.hasOwn(goods, id) && id !== 'pack';
const setIndex = (i) => [0, 1, 2].includes(i);
const ballId = (id) => typeof id === 'string' && Object.hasOwn(byId, id);
const entry = (v) =>
  obj(v) &&
  ballId(v.id) &&
  typeof v.fresh === 'boolean' &&
  v.shards === (v.fresh ? 0 : tiers[byId[v.id].tier].shards);
function validReceipt(v, j) {
  return (
    obj(v) &&
    [
      'seed',
      'count',
      'correct',
      'best',
      'points',
      'earned',
      'prior',
      'xp',
      'from',
    ].every((k) => amount(v[k])) &&
    v.correct <= v.count &&
    v.best <= v.correct &&
    validChallenge(v) &&
    (!v.gymLevel || (gymOpen(j, v.gymLevel) &&
      (v.timedOut === true ? v.style === 'timed' && v.count > 0 && v.count < gymStage(v.gymLevel).count && !v.perfect
        : v.count === gymStage(v.gymLevel).count) &&
      (v.correct < gymStage(v.gymLevel).goal || j.gymWins?.[v.gymLevel - 1] >= v.correct))) &&
    ['record', 'perfect', 'revealed'].every((k) => typeof v[k] === 'boolean') &&
    list(v.awards, award) &&
    list(v.items, cosmetic) &&
    list(v.sets, setIndex) &&
    list(v.trophies, (id) => trophies.some((b) => b.id === id)) &&
    list(v.badges, (id) => typeof id === 'string') &&
    (v.prize === undefined || (wonGymMaster(v) && validGymPrize(v.prize))) &&
    // Older saves can have a real, already credited draw from any round.
    (v.drop === null ? !wonGymMaster(v) && v.revealed :
      entry(v.drop) && j.owned.includes(v.drop.id)) &&
    (v.gift === null || (entry(v.gift) && j.owned.includes(v.gift.id)))
  );
}
export function validJourney(j) {
  return !!(
    obj(j) &&
    j.version === 1 &&
    validEnergy(j.energy) &&
    Number.isSafeInteger(j.cashCents) && j.cashCents >= 0 &&
    [
      'points',
      'lifetimePoints',
      'shards',
      'rounds',
      'bestCombo',
      'perfects',
      'improved',
      'fast',
      'comebacks',
    ].every((k) => amount(j[k])) &&
    j.perfects <= j.rounds &&
    (j.gymWins === undefined || (Array.isArray(j.gymWins) &&
      j.gymWins.length <= Math.min(j.rounds, gymLevels.length) &&
      Array.from(j.gymWins).every((best, i) => Number.isInteger(best) &&
        best >= gymLevels[i].goal && best <= gymLevels[i].count))) &&
    validCharms(j.charms) &&
    (j.starterKit === undefined || (j.starterKit === 2 && !!j.charms?.items.figure)) &&
    (j.boughtBalls === undefined || (obj(j.boughtBalls) &&
      Object.entries(j.boughtBalls).every(([id,n]) => Object.hasOwn(starterBalls,id) && amount(n)))) &&
    (j.draws === undefined ||
      (obj(j.draws) &&
        Object.entries(j.draws).every(
          ([id, n]) => mysteryBalls.some((b) => b.id === id) && amount(n),
        ) &&
        Object.values(j.draws).reduce((sum, n) => sum + n, 0) <= j.rounds)) &&
    list(j.owned, ballId) &&
    list(j.items, cosmetic) &&
    list(j.awards, award) &&
    list(j.sets, setIndex) &&
    list(j.sevens, (n) => Number.isInteger(n) && n > 0 && n <= 12) &&
    obj(j.equipped) &&
    Object.entries(j.equipped).every(([slot, id]) =>
      slot === 'ball'
        ? j.owned.includes(id)
        : j.items.includes(id) && goods[id].slot === slot,
    ) &&
    (j.gymRecords === undefined || (obj(j.gymRecords) &&
      Object.entries(j.gymRecords).every(([level, points]) =>
        /^[1-9]\d*$/.test(level) && gymOpen(j, Number(level)) && amount(points)))) &&
    obj(j.records) &&
    Object.entries(j.records).every(
      ([id, value]) =>
        /^(add|sub|mul|div)-[0-3]-(timed|practice|sevens)$/.test(id) &&
        amount(value),
    ) &&
    obj(j.week) &&
    typeof j.week.key === 'string' &&
    /^\d{4}-\d{1,2}-\d{1,2}$/.test(j.week.key) &&
    weekly.every(([id]) => amount(j.week[id])) &&
    list(j.week.claimed, (key) => weekly.some(([id]) => key === id)) &&
    (j.run === null || (validRun(j.run) &&
      (!j.run.gymLevel || gymOpen(j, j.run.gymLevel)))) &&
    (j.last === null || validReceipt(j.last, j)) &&
    (j.spentBalls === undefined ||
      (obj(j.spentBalls) &&
        Object.entries(j.spentBalls).every(
          ([id, n]) => Object.hasOwn(starterBalls, id) && amount(n),
        ) &&
        Object.values(ballInventory(j)).every((n) => n >= 0)))
  );
}
