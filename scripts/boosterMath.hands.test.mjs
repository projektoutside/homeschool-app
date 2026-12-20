import assert from 'node:assert/strict';
import test from 'node:test';
import { fingerPlan, fingerMove, handButton } from '../public/Games/BoosterMath/counting-hands.mjs';

test('7 minus 3 starts with five and two, allows any three folds and lets a child undo', () => {
  const p = fingerPlan('sub', 7, 3);
  assert.deepEqual(p.up, [true,true,true,true,true,false,true,true,false,false]);
  assert.equal(fingerMove(p, 9), '');
  for (const i of [7,1,4]) {
    assert.equal(fingerMove(p, i), 'count');
    p.up[i] = false;
    assert.equal(fingerMove(p, i), 'undo');
  }
  assert.equal(p.up.filter(Boolean).length, 4);
  assert.equal(fingerMove(p, 0), '');
  p.up[1] = true;
  assert.equal(fingerMove(p, 0), 'count');
});

test('all simple facts through ten have exactly enough legal steps, including zero', () => {
  for (let start = 0; start <= 10; start++) {
    for (let answer = 0; answer <= 10; answer++) {
      for (const kind of ['sub', 'add']) {
        const steps = kind === 'add' ? answer - start : start - answer;
        const p = fingerPlan(kind, start, steps);
        if (steps < 0) {
          assert.equal(p, null);
          continue;
        }
        assert.equal(p.up.filter(Boolean).length, start);
        assert.notEqual(p.up, p.initial);
        for (let i = 0; i < steps; i++) {
          const next = p.up.findIndex((_, n) => fingerMove(p, n) === 'count');
          assert.ok(next >= 0);
          p.up[next] = !p.up[next];
        }
        assert.equal(p.up.filter(Boolean).length, answer);
        assert.ok(p.up.every((_, n) => fingerMove(p, n) !== 'count'));
      }
    }
  }
});

test('larger or different problems keep their own visual models', () => {
  for (const args of [['add',8,3], ['sub',11,9], ['sub',1,2], ['add',2,.5],
    ['mul',2,3], ['div',10,2], ['missing',2,5], ['fraction',1,3]]) {
    assert.equal(handButton(...args, 1), '');
  }
});
