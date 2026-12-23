import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { rules } from '../public/Games/BoosterMath/catalog.mjs';
import { sets, setById } from '../public/Games/BoosterMath/library.mjs';
import { boosterFrame } from '../public/Games/BoosterMath/products.mjs';
import {
  fresh, migrate, valid, openSummon, sealedBoxes, openSetBox, sellCard,
} from '../public/Games/BoosterMath/progress.mjs';
import { addTradeCards } from '../public/Games/BoosterMath/trade-rules.mjs';

const reload = s => migrate(structuredClone(s));
const pack = (id, left = 1) => ({ pack:id, product:'booster', left });

test('a final pull earns one sealed box, and opening it gives 36 separate first edition packs once', () => {
  const s = fresh();
  const ids = setById.base1.cards.map(c => c.id);
  for (const id of ids.slice(1)) s.owned[id] = { count:1, date:'2026-12-22' };
  s.summons = [pack('base1')];
  assert.deepEqual(sealedBoxes(s), []);
  assert.equal(openSetBox(s, 'base1'), false);
  const before = s.journey.points;
  openSummon(s, 0, () => 0, new Set(), undefined, ids.slice(0, rules.collectorSize));
  assert.equal(s.reveal.completed, true);
  assert.deepEqual(s.badges, ['pack', 'rare', 'album']);
  assert.equal(s.journey.points, before + rules.completionPoints + rules.badgePoints * s.badges.length);
  assert.deepEqual(s.summons, []);
  const kept = reload(s);
  kept.reveal = null;
  assert.deepEqual(sealedBoxes(kept), ['base1']);
  assert.equal(openSetBox(kept, 'base1'), true);
  assert.deepEqual(kept.summons, [pack('base1st', 36)]);
  const opened = reload(kept);
  assert.equal(openSetBox(opened, 'base1'), false);
  assert.deepEqual(sealedBoxes(opened), []);
  assert.ok(sellCard(opened, ids[0]));
  addTradeCards(opened, [ids[0]], '2026-12-22', () => ({ id:'base1', cards:ids }));
  assert.deepEqual(sealedBoxes(opened), []);
  for (let i = 36; i > 0; i--) {
    assert.equal(opened.summons[0].left, i);
    openSummon(opened, 0, () => 0);
    assert.equal(opened.reveal.items.length, rules.collectorSize);
    assert.ok(opened.reveal.items.every(c => c.id.startsWith('base1st-')));
    assert.equal(opened.reveal.items.filter(c => c.holo).length, 1);
    opened.reveal = null;
  }
  assert.deepEqual(opened.summons, []);
  assert.ok(valid(opened));
});

test('every real set earns the same box, including earlier completions and a final trade', () => {
  const s = fresh();
  delete s.settings.openedSetBoxes;
  const ids = setById.base1st.cards.map(c => c.id);
  for (const id of ids.slice(1)) s.settings.dexHistory[id] = true;
  for (const {id} of setById.base1.cards) s.settings.dexHistory[id] = true;
  s.settings.completedSets = ['sv03'];
  s.summons = [pack('base1st', 2), pack('base1', 5)];
  const old = reload(s);
  assert.deepEqual(sealedBoxes(old), ['sv03', 'base1']);
  addTradeCards(old, [ids[0]], '2026-12-22', () => ({ id:'base1st', cards:ids }));
  assert.deepEqual(sealedBoxes(old), ['sv03', 'base1', 'base1st']);
  assert.equal(openSetBox(old, 'sv03'), true);
  assert.equal(openSetBox(old, 'base1st'), true);
  assert.deepEqual(sealedBoxes(reload(old)), ['base1']);
  assert.deepEqual(old.summons, [pack('base1st', 74), pack('base1', 5)]);
  const complete = fresh();
  complete.settings.completedSets = sets.map(set => set.id);
  for (const {id} of sets) assert.equal(openSetBox(complete, id), true, id);
  assert.deepEqual(complete.summons, [pack('base1st', 36 * sets.length)]);
  assert.deepEqual(sealedBoxes(reload(complete)), []);
});

test('invalid box receipts and full pack stacks do not grant packs or lose the seal', () => {
  const s = fresh();
  s.settings.completedSets = ['base1'];
  assert.equal(openSetBox(s, 'unknown'), false);
  for (const invalid of ['base1', ['base1','base1'], ['unknown'], ['base1st'], null]) {
    s.settings.openedSetBoxes = invalid;
    assert.throws(() => reload(s), /valid Booster Math save/);
  }
  s.settings.openedSetBoxes = [];
  s.summons = [pack('base1st', 1e9)];
  assert.equal(openSetBox(s, 'base1'), false);
  assert.deepEqual(sealedBoxes(s), ['base1']);
  assert.equal(s.summons[0].left, 1e9);
});

test('each Base Set printing has three distinct wrapper frames in its own photo', () => {
  const root = new URL('../public/Games/BoosterMath/', import.meta.url);
  const {assets} = JSON.parse(readFileSync(new URL('asset-library.json', root)));
  for (const id of ['base1', 'base1st']) {
    const wrappers = assets.filter(asset => asset.id === 'pack:' + id);
    assert.equal(wrappers.length, 3);
    const frames = wrappers.map(({file, variant}) => {
      assert.ok(file.endsWith('/' + id + '-wrappers.png'));
      const [l,t,r,b] = boosterFrame(file, variant);
      assert.ok(0 <= l && l < r && r <= 100 && 0 <= t && t < b && b <= 100);
      return l;
    });
    assert.equal(new Set(frames).size, 3);
  }
});
