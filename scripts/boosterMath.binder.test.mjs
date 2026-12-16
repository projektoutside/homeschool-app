import assert from 'node:assert/strict';
import test from 'node:test';
import { products, productFor } from '../public/Games/BoosterMath/catalog.mjs';
import { sets, setById, photoIds } from '../public/Games/BoosterMath/library.mjs';
import { productKey, productArt, packageLayers } from '../public/Games/BoosterMath/products.mjs';
import { packImage } from '../public/Games/BoosterMath/collectibles.mjs';
import { purchase } from '../public/Games/BoosterMath/vault.mjs';
import { shop } from '../public/Games/BoosterMath/run-rules.mjs';
import {
  fresh, migrate, valid, openPack, openProduct, openSummon, commonExtras, tossCopies,
} from '../public/Games/BoosterMath/progress.mjs';

test('every set uses the same loose wrapper and exact outer product across all views', () => {
  const booster = productFor('booster');
  const checked = new Set();
  try {
    for (const item of products) photoIds.add('product:' + item.id);
    for (const set of sets) {
      const wrapper = packageLayers(booster, set.id, true);
      assert.ok(packImage(set).includes(wrapper));
      assert.ok(packImage(set, 'tearable', productFor('display')).includes(wrapper));
      assert.ok(wrapper.includes(set.code.toUpperCase()));
      const film = wrapper.match(/--pack-film:url\(#bm-\w+\)/)[0];
      for (const item of products) {
        const scoped = 'product:' + item.id + ':' + set.id;
        const key = item === booster ? 'pack:' + set.id : scoped;
        const art = productArt(item, set.id);
        assert.ok(art.includes(film));
        assert.ok(art.includes('data-shape="' + item.id + '" data-pack-set="' + set.id + '"'));
        assert.ok(!art.includes('<local-photo'), 'No unscoped or unrelated photo for ' + scoped);
        assert.equal(productKey(item, set.id), key);
        photoIds.add(scoped);
        assert.equal(productKey(item, set.id), scoped);
        photoIds.add(key);
        assert.ok(productArt(item, set.id).includes('data-id="' + key + '"'));
        checked.add(key);
      }
      assert.ok(packImage(set).includes('data-id="pack:' + set.id + '"'));
    }
    assert.equal(checked.size, sets.length * products.length);
    console.log(sets.length, 'sets,', checked.size, 'distinct packaging slots checked');
  } finally {
    photoIds.clear();
  }
});

test('history tracks actual pack sets, not current selection or reveal replay', () => {
  const s = fresh();
  s.packs.push({ id: 'ja_S12a', xp: 50 });
  openPack(s, 'ja_S12a');
  assert.equal(s.reveal.pack, 'ja_S12a');
  openPack(s, 'ja_S12a');
  s.reveal = null;
  s.summons.push({ pack: 'base1', product: 'trainer', left: 2 });
  s.selected = 'ja_S12a';
  openSummon(s, 0);
  s.reveal = null;
  openSummon(s, 0);
  s.reveal = null;
  s.solved = 50;
  openProduct(s, 'trainer');
  const expected = [
    { pack: 'ja_S12a', product: 'trainer', count: 1 },
    { pack: 'base1', product: 'trainer', count: 2 },
    { pack: 'ja_S12a', product: 'round', count: 1 },
  ];
  assert.deepEqual(migrate(structuredClone(s)).journey.packLog, expected);
  assert.equal(s.opened, 4);
  s.journey.packLog.push(expected[0]);
  assert.ok(!valid(s));
  delete s.journey.packLog;
  delete s.settings.autoToss;
  const legacy = migrate(s);
  assert.deepEqual(legacy.journey.packLog, [expected[0]]);
  assert.equal(legacy.opened, 4);
  assert.equal(legacy.settings.autoToss, false);
  legacy.journey.packLog[0].count = -1;
  assert.ok(!valid(legacy));
});

const copies = count => ({ count, date: '2026-12-15' });
test('only unstarred extra Commons enter the batch, and no action removes a last copy', () => {
  const s = fresh();
  s.owned = {
    'base1-43': copies(3), 'base1-44': copies(2), 'base1-1': copies(2),
    'base1-45': copies(1), 'storm-0': copies(2),
  };
  s.favorites.push('base1-44');
  assert.deepEqual(commonExtras(s), [{ id: 'base1-43', count: 2 }]);
  for (const n of [0, -1, 1.5, 3, Infinity]) assert.equal(tossCopies(s, 'base1-43', n), 0);
  assert.equal(tossCopies(s, 'base1-44', 1), 0);
  assert.equal(tossCopies(s, 'base1-43', 2), 2);
  assert.equal(tossCopies(s, 'base1-43', 2), 0);
  assert.equal(tossCopies(s, 'base1-43', 1), 0);
  assert.deepEqual(s.owned['base1-43'], copies(1));
  assert.deepEqual(commonExtras(s), []);
  assert.equal(s.journey.points, 2);
  assert.equal(s.xp, 0);
  assert.ok(valid(s));
  s.settings.autoToss = 'yes';
  assert.ok(!valid(s));
});

test('auto-toss pays for new extras once even when one print repeats within a pack', () => {
  for (const [id, star, enabled, gain] of [
    ['base1-43', false, true, 4],
    ['base1-43', false, false, 0],
    ['base1-44', true, true, 0],
    ['base1-4', false, true, 0],
    ['base1-23', false, true, 0],
  ]) {
    const s = fresh();
    s.settings.photosOnly = true;
    s.settings.autoToss = enabled;
    if (star) {
      s.owned[id] = copies(2);
      s.favorites.push(id);
    }
    s.packs.push({ id: 'base1', xp: 0 });
    openPack(s, 'base1', () => 0, new Set([id]));
    assert.equal(s.reveal.items.filter(i => i.tossed).length, gain);
    assert.equal(s.owned[id].count, 5 + (star ? 2 : 0) - gain);
    assert.equal(migrate(structuredClone(s)).journey.points, gain);
    assert.ok(valid(s));
  }
  const s = fresh();
  s.settings.autoToss = true;
  s.settings.photosOnly = true;
  const id = setById.base1.cards[42].id;
  s.owned[id] = copies(3);
  s.summons.push({ pack: 'base1', product: 'booster', left: 1 });
  openSummon(s, 0, () => 0, new Set([id]));
  assert.equal(s.owned[id].count, 3);
  assert.equal(s.journey.points, 10);
  assert.ok(valid(s));
});

test('all point-shop prices are five times the original amounts and unlocks stay free', () => {
  assert.deepEqual(shop.map(item => item.cost),
    [800, 1150, 1600, 1300, 2400, 2100, 3250, 3900, 6000, 10500, 22500, 22500, 42500, 0, 0, 0]);
  const s = fresh();
  s.journey.points = 799;
  assert.ok(!purchase(s, 'pack'));
  s.owned['base1-43'] = copies(2);
  tossCopies(s, 'base1-43', 1);
  assert.ok(purchase(s, 'pack'));
  assert.equal(s.journey.points, 0);
  assert.equal(s.packs.length, 1);
});
