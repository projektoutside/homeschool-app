import test from 'node:test';
import assert from 'node:assert/strict';
import { question } from '../public/Games/BoosterMath/math.mjs';
import { guideNumbers, makeGuide, lessonFrame } from '../public/Games/BoosterMath/visual-guide.mjs';

test('every multiplication table and its inverse show the same equal groups', () => {
  for (let groups=1; groups<=20; groups++) {
    for (let each=1; each<=20; each++) {
      const model = Array(groups).fill(each);
      const mul = makeGuide('mul',guideNumbers({kind:'mul',model}));
      const div = makeGuide('div',guideNumbers({kind:'div',model}));
      assert.equal(mul.groups,groups);
      assert.equal(div.each,each);
      assert.equal(lessonFrame(mul).count,'0 total');
      for (let i=0; i<groups; i++) mul.selected.add(i);
      assert.equal(lessonFrame(mul).count,groups*each+' total');
      for (let step=0; step<=each; step++) {
        div.step = step;
        const frame = lessonFrame(div);
        assert.equal(frame.count, groups*(each-step)+' left');
        assert.equal(frame.done, step === each);
      }
    }
  }
});

test('number jumps count by place value and stop on the exact result', () => {
  for (const [kind,first,last,expected] of [
    ['add',7,4,11],['add',123,4877,5000],['sub',5000,4999,1],['sub',35,0,35],['missing',8,23,15],
  ]) {
    const plan = makeGuide(kind,[first,last]);
    let frame = lessonFrame(plan);
    for (let i=0; i<36 && !frame.done; i++) {
      plan.step += frame.increment;
      frame = lessonFrame(plan);
    }
    assert.ok(frame.done);
    assert.equal(parseInt(frame.count),expected);
  }
  assert.equal(makeGuide('missing',[3,8]).type,'hands');
});

test('mixed, pattern, missing-number and fraction guides match generated answers', () => {
  const seen = new Set();
  for (const mode of ['mixed','pattern','missing','fraction']) {
    for (let depth=0; depth<5; depth++) {
      for (const seed of [1,123,8487,23924,99881,4872821]) {
        const q = question(mode,depth,seed);
        const plan = makeGuide(q.kind,guideNumbers(q));
        seen.add(q.kind);
        if (plan.type === 'hands') {
          assert.equal(String(plan.target-(plan.missing ? plan.start : 0)),q.answer);
          continue;
        }
        if (plan.selected) for (let g=0; g<plan.groups; g++) plan.selected.add(g);
        let frame = lessonFrame(plan);
        for (let i=0; i<36 && !frame.done; i++) {
          assert.ok(frame.action);
          plan.step += frame.increment ?? 1;
          frame = lessonFrame(plan);
        }
        assert.ok(frame.done);
        if (q.kind === 'fraction') assert.equal(frame.caption.split(' = ').at(-1),q.answer);
        else if (q.kind === 'div') assert.equal(frame.instruction,q.answer+' in each basket!');
        else assert.equal(frame.count.split(' ')[0],q.answer);
      }
    }
  }
  assert.ok(seen.has('multi'));
});
