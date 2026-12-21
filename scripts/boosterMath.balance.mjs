import assert from 'node:assert/strict';
import { offer } from '../public/Games/BoosterMath/luck.mjs';
import { refillMs } from '../public/Games/BoosterMath/energy.mjs';
import { fresh, settle, valid } from '../public/Games/BoosterMath/progress.mjs';
import {
  expired,
  scoreRun,
  startRun,
} from '../public/Games/BoosterMath/sprint.mjs';
import {
  shop,
  tiers,
  operators,
  balls,
  allBalls,
} from '../public/Games/BoosterMath/run-rules.mjs';
import {
  buyReward,
  craft,
  purchase,
  rollBall,
  craftCost,
} from '../public/Games/BoosterMath/vault.mjs';

let seed = 9256;
function random(n) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor((seed / 4294967296) * n);
}
const drops = tiers.map(() => 0);
let secrets = 0;
for (let n = 0; n < 1000000; n++) {
  const ball = rollBall(random);
  drops[ball.tier]++;
  if (ball.secret) secrets++;
}
console.log('One million draws', drops, 'secret variants', secrets);
tiers.forEach(({ weight }, i) =>
  assert.ok(Math.abs(drops[i] - weight * 100) < 5 * Math.sqrt(weight * 100)),
);
assert.ok(secrets >= 60 && secrets <= 145);

for (const [description, questions, accuracy, depth] of [
  ['Starting out', 7, 70, 0],
  ['Building fluency', 12, 83, 1],
  ['Advanced', 22, 93, 3],
]) {
  const s = fresh(),
    j = s.journey;
  // Isolate point pacing with enough sale cash for one single booster.
  j.cashCents = offer('sv03').cashCents;
  let first = 0,
    all = 0,
    complete = 0,
    nightSleeveRound = 0,
    allBallsAt = 0,
    gross = 0;
  for (let round = 1; round <= 2000; round++) {
    startRun(s, operators[round % 4], depth, 'timed', round * refillMs);
    const r = j.run;
    r.seed = random(4294967296);
    for (let k = 1; k <= questions; k++) {
      const at = Math.floor((60000 * k) / (questions + 1));
      const score = scoreRun(r);
      if (expired(r, score, r.since + at)) break;
      const q = score.next;
      const index = q.choices.indexOf(q.answer);
      r.answers.push([random(100) < accuracy ? index : (index + 1) % 4, at]);
    }
    const receipt = settle(s, r.seed, r.since + 66000, random);
    gross += receipt.points;
    if (!nightSleeveRound && j.items.includes('night')) nightSleeveRound = round;
    if (!first && buyReward(s, 'sv03')) first = round;
    const missing = shop.filter(
      (g) => g.cost && !j.items.includes(g.id),
    );
    if (missing.length) purchase(s, missing[0].id);
    if (!all && !missing.length) all = round;
    const next = allBalls.find((b) => !b.op && !j.owned.includes(b.id));
    if (next && j.shards >= craftCost(next)) craft(s, next.id);
    if (!complete && j.sets.length) complete = round;
    if (!allBallsAt && j.owned.length === allBalls.length) allBallsAt = round;
    assert.ok(valid(s) && j.points >= 0 && j.shards >= 0);
  }
  const average = Math.round(gross / j.rounds);
  console.log(description, {
    average,
    firstPack: first,
    nightSleeve: nightSleeveRound,
    allPaidItems: all,
    firstSet: complete,
    allBallDesigns: allBallsAt,
    pointsAfter2000: j.points,
    shardsAfter2000: j.shards,
  });
  assert.ok(
    first > 0 &&
      first <= 15 &&
      nightSleeveRound > 0 &&
      nightSleeveRound < 50 &&
      all > 0 &&
      complete > 0 &&
      allBallsAt > 0,
  );
  assert.ok(j.owned.length >= balls.length);
}
