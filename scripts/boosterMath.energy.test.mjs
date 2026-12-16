import test from 'node:test';
import assert from 'node:assert/strict';
import { energyStatus, OutOfEnergy, refillMs } from '../public/Games/BoosterMath/energy.mjs';
import { fresh, migrate, start, valid } from '../public/Games/BoosterMath/progress.mjs';
import { freeze, startRun, unfreeze } from '../public/Games/BoosterMath/sprint.mjs';

test('gyms, Free Play and quests share ten starts without charging invalid starts or resumes', () => {
  const s = migrate(fresh());
  const j = s.journey;
  const now = 5000;
  assert.equal(startRun(s, 'add', 1, 'practice', now, 7), false);
  start(s, { mode: 'add', depth: 0, pack: 'missing' }, now);
  assert.deepEqual(energyStatus(j, now), { bolts: 10, wait: 0 });
  assert.ok(startRun(s, 'add', 0, 'practice', now, 1));
  freeze(j.run, now + 5000);
  assert.equal(startRun(s, 'add', 0, 'timed', now + 6000), false);
  unfreeze(j.run, now + 7000);
  assert.equal(energyStatus(j, now + 7000).bolts, 9);
  j.run = null;
  const lesson = () => start(s, { mode: 'add', depth: 0, pack: s.selected }, now + 8000);
  lesson();
  assert.ok(s.session);
  s.session = null;
  for (let n = 7; n >= 0; n--) {
    assert.ok(startRun(s, 'add', 0, 'timed', now + 9000));
    assert.equal(energyStatus(j, now + 9000).bolts, n);
    j.run = null;
  }
  assert.ok(valid(s));
  const before = structuredClone(s);
  assert.throws(lesson, OutOfEnergy);
  assert.throws(() => startRun(s, 'add', 0, 'practice', now + 899999, 1), OutOfEnergy);
  assert.deepEqual(s, before);
  const restored = migrate(structuredClone(s));
  assert.deepEqual(energyStatus(restored.journey, now + 900000), { bolts: 1, wait: 900000 });
  assert.ok(startRun(restored, 'add', 0, 'practice', now + 900000, 1));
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
