import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buyEnergy, energyRules, energyStatus, OutOfEnergy, refillMs, rewardGift, spendBolt, upgradeLightning,
} from '../public/Games/BoosterMath/energy.mjs';
import { buyReward } from '../public/Games/BoosterMath/vault.mjs';
import { deskLuck } from '../public/Games/BoosterMath/luck.mjs';
import { fresh, migrate, savedJourney, start, valid } from '../public/Games/BoosterMath/progress.mjs';
import { freeze, startRun, unfreeze } from '../public/Games/BoosterMath/sprint.mjs';

test('a gift adds one energy without losing refill time or wasting a full-meter bonus', () => {
  const s=migrate(fresh()), j=s.journey;
  const now=12000;
  j.energy={bolts:8,since:1000};
  const before=energyStatus(j,now);
  rewardGift(j,now);
  assert.deepEqual(energyStatus(j,now),{bolts:9,wait:before.wait});
  rewardGift(j,now);
  rewardGift(j,now);
  rewardGift(j,now);
  assert.ok(valid(s));
  const restored=migrate(JSON.parse(JSON.stringify(s))).journey;
  assert.deepEqual(energyStatus(restored,now),{bolts:12,wait:0});
  spendBolt(restored,now);
  spendBolt(restored,now);
  assert.deepEqual(energyStatus(restored,now),{bolts:10,wait:0});
  spendBolt(restored,now);
  assert.deepEqual(energyStatus(restored,now),{bolts:9,wait:refillMs});
});

test('gyms, Free Play and practice share ten starts without charging invalid starts or resumes', () => {
  const s = migrate(fresh());
  const j = s.journey;
  const now = 5000;
  assert.equal(startRun(s, 'add', 0, 'timed', now, 7), false);
  start(s, { mode: 'add', depth: 0, style: 'practice', pack: 'missing' }, now);
  assert.deepEqual(energyStatus(j, now), { bolts: 10, wait: 0 });
  assert.ok(startRun(s, 'add', 0, 'timed', now, 1));
  freeze(j.run, now + 5000);
  assert.equal(startRun(s, 'add', 0, 'timed', now + 6000), false);
  unfreeze(j.run, now + 7000);
  assert.equal(energyStatus(j, now + 7000).bolts, 9);
  j.run = null;
  const practice = () => start(s, { mode: 'add', depth: 0, style: 'practice', pack: s.selected }, now + 8000);
  practice();
  assert.ok(s.session);
  s.session = null;
  for (let n = 7; n >= 0; n--) {
    assert.ok(startRun(s, 'add', 0, 'timed', now + 9000));
    assert.equal(energyStatus(j, now + 9000).bolts, n);
    j.run = null;
  }
  assert.ok(valid(s));
  const before = structuredClone(s);
  assert.throws(practice, OutOfEnergy);
  assert.throws(() => startRun(s, 'add', 0, 'timed', now + 899999, 1), OutOfEnergy);
  assert.deepEqual(s, before);
  const restored = migrate(structuredClone(s));
  assert.deepEqual(energyStatus(restored.journey, now + 900000), { bolts: 1, wait: 900000 });
  assert.ok(startRun(restored, 'add', 0, 'timed', now + 900000, 1));
  assert.equal(energyStatus(restored.journey, now + 900000).bolts, 0);
});

test('time away refills one bolt per 15 minutes, preserving partial time only below the cap', () => {
  const s = fresh();
  s.journey.energy = {bolts: 0, since: 0};
  const at = 3 * refillMs + 1234;
  assert.equal(energyStatus(s.journey, at).bolts, 3);
  startRun(s, 'add', 0, 'timed', at);
  assert.deepEqual(energyStatus(s.journey, at), {bolts: 2, wait: refillMs - 1234});
  assert.equal(energyStatus(s.journey, 4 * refillMs).bolts, 3);
  const later = 20 * refillMs + 35;
  assert.deepEqual(energyStatus(s.journey, later), {bolts: 10, wait: 0});
  s.journey.run = null;
  startRun(s, 'add', 0, 'timed', later);
  assert.deepEqual(energyStatus(s.journey, later), {bolts: 9, wait: refillMs});
});

test('invalid balances are rejected and a clock change cannot strand a player', () => {
  const s = fresh();
  for (const bolts of [-1, 0.5, 11]) {
    s.journey.energy = {bolts, since: 0};
    assert.equal(valid(s), false);
  }
  s.journey.energy = {bolts: 0, since: -1};
  assert.equal(valid(s), false);
  s.journey.energy.since = Date.now() + 12 * refillMs;
  assert.ok(migrate(s).journey.energy.since <= Date.now());
});

const minute = 60000;
function place(j, hidden) {
  j.charms.items.figure.hidden = hidden;
}

test('Pikachu energy charges once, even when purchased while hidden', () => {
  const s = fresh();
  const j = s.journey;
  const now = 20 * minute;
  j.points = 499;
  assert.equal(buyReward(s, 'lightning'), false);
  assert.equal(upgradeLightning(j, 0, now), false);
  assert.equal(j.points, 499);
  j.points = j.lifetimePoints = 3000;
  spendBolt(j, now);
  const luck = deskLuck(j.charms);
  place(j, true);
  assert.equal(deskLuck(j.charms).total, 0);
  assert.ok(buyReward(s, 'lightning'));
  assert.equal(buyReward(s, 'lightning'), false);
  assert.equal(j.points, 2500);
  assert.equal(energyRules(j).capacity, 12);
  assert.equal(energyStatus(j, now).bolts, 12);
  assert.ok(valid(s));
  place(j, false);
  assert.deepEqual(deskLuck(j.charms), luck);
  assert.deepEqual(energyStatus(j, now), {bolts:12, wait:0});
  spendBolt(j, now);
  assert.ok(valid(s));
  place(j, true);
  assert.deepEqual(energyStatus(j, now), {bolts:11, wait:refillMs});
  const saved = migrate(structuredClone(s));
  place(saved.journey, false);
  assert.equal(energyStatus(saved.journey, now).bolts, 11);
  for (let i = 0; i < 11; i++) spendBolt(saved.journey, now);
  place(saved.journey, true);
  place(saved.journey, false);
  assert.throws(() => spendBolt(saved.journey, now), OutOfEnergy);
  assert.ok(valid(saved));
});

test('an existing bolt follows Pikachu without charging twice or losing purchased levels', () => {
  for (const hidden of [true,false]) {
    const s = fresh(), j=s.journey;
    j.points=245;
    j.charms.items.figure.hidden=!hidden;
    j.charms.items.lightning={hidden,x:.72};
    j.lightning={level:2, stored:hidden?1:0};
    if (!hidden) j.energy={bolts:11, since:Date.now()};
    const restored=migrate(s);
    assert.equal(valid(restored),true);
    assert.equal(energyStatus(j).bolts,11);
    assert.equal(!!j.charms.items.figure.hidden,!hidden);
    assert.equal(j.charms.items.lightning,undefined);
    assert.equal(j.points,245);
    assert.equal(j.lightning.level,2);
    const refreshed=migrate({...s, journey:savedJourney(j)});
    assert.equal(energyStatus(refreshed.journey).bolts,11);
    assert.equal(buyReward(refreshed,'lightning'),false);
  }
});

test('three upgrades charge exactly the advertised prices and reject stale confirmations', () => {
  const s = fresh();
  const j = s.journey;
  const now = 30 * minute;
  j.points = j.lifetimePoints = 2000;
  buyReward(s, 'lightning');
  assert.equal(energyRules(j).capacity, 12);
  spendBolt(j, now);
  assert.equal(energyStatus(j, now).wait, 15 * minute);
  for (const [level, price] of [200, 300, 500].entries()) {
    const balance = j.points;
    j.points = price - 1;
    assert.equal(upgradeLightning(j, level, now), false);
    assert.equal(j.points, price - 1);
    j.points = balance;
    assert.equal(upgradeLightning(j, level, now), true);
    assert.equal(upgradeLightning(j, level, now), false);
    assert.equal(j.points, balance - price);
    const interval = (14 - level) * minute;
    assert.deepEqual(energyStatus(j, now), {bolts:11, wait:interval});
    assert.equal(energyStatus(j, now + interval - 1).bolts, 11);
    assert.equal(energyStatus(j, now + interval).bolts, 12);
    assert.ok(valid(s));
  }
  assert.equal(j.points, 500);
  assert.equal(j.lifetimePoints, 2000);
  place(j, true);
  const stored = migrate({...s, journey:savedJourney(j)}).journey;
  assert.equal(energyRules(stored).interval, 12 * minute);
  assert.equal(energyRules(stored).capacity, 12);
  assert.equal(deskLuck(stored.charms).total, 0);
  place(j, false);
  j.points = 2000;
  assert.equal(upgradeLightning(j, 3, now), false);
  assert.equal(j.points, 2000);
  assert.equal(energyRules(migrate(structuredClone(s)).journey).interval, 12 * minute);
  for (const level of [-1, 1.5, 4, '2']) {
    j.lightning.level = level;
    assert.equal(valid(s), false);
  }
  j.lightning = {level:1, stored:1};
  assert.equal(valid(s), false);
  delete j.lightning;
  j.charms.items.lightning={hidden:false};
  assert.equal(valid(s), false);
});

test('rate changes preserve partial refills and never backdate faster earnings', () => {
  const s = fresh();
  const j = s.journey;
  const now = 60 * minute;
  j.points = j.lifetimePoints = 2000;
  buyReward(s, 'lightning');
  assert.equal(energyRules(j).capacity, 12);
  for (let i = 0; i < 12; i++) spendBolt(j, now);
  const later = now + 7.5 * refillMs;
  assert.equal(energyStatus(j, later).bolts, 7);
  upgradeLightning(j, 0, later);
  assert.deepEqual(energyStatus(j, later), {bolts:7, wait:7 * minute});
  place(j, true);
  upgradeLightning(j, 1, later);
  assert.deepEqual(energyStatus(j, later), {bolts:7, wait:6.5 * minute});
  place(j, false);
  upgradeLightning(j, 2, later);
  const moved = {...j.charms.items, figure:{x:0.3, size:1.2}};
  j.charms.items = moved;
  assert.deepEqual(energyStatus(j, later + minute), {bolts:7, wait:5 * minute});
  assert.deepEqual(energyStatus(j, later + 6 * minute), {bolts:8, wait:12 * minute});
  assert.deepEqual(energyStatus(j, later + 54 * minute), {bolts:12, wait:0});
  assert.ok(valid(s));
});

test('a free bolt arriving during a refill confirmation cancels the quote without spending points', () => {
  for (const kind of ['one','full']) {
    const j = {points:1200,energy:{bolts:2,since:42}};
    const quoted = energyStatus(j, 41 + refillMs).bolts;
    assert.equal(quoted, 2);
    assert.equal(buyEnergy(j, kind, 42 + refillMs, quoted), false);
    assert.equal(j.points, 1200);
    assert.equal(energyStatus(j, 42 + refillMs).bolts, 3);
    assert.equal(buyEnergy(j, kind, 42 + refillMs, 3), true);
    assert.equal(j.points, kind === 'one' ? 1000 : 200);
  }
});
