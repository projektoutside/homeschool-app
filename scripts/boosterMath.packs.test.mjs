import test from 'node:test';
import assert from 'node:assert/strict';
import { boosterSets, products } from '../public/Games/BoosterMath/catalog.mjs';
import { setById, cardById } from '../public/Games/BoosterMath/library.mjs';
import { cardImageUrls, cardMeta, setMeta } from '../public/Games/BoosterMath/tcgdex.mjs';
import { applyLiveOverlay, syncLiveCatalog } from '../public/Games/BoosterMath/tcgdex-live.mjs';
import { fresh, openPack, openProduct, openSummon, valid } from '../public/Games/BoosterMath/progress.mjs';
import { drawPrints, packPools } from '../public/Games/BoosterMath/pack-odds.mjs';
import { saveKey } from '../public/Games/BoosterMath/save-slot.mjs';

function checkPull(s, id, size) {
  assert.equal(s.reveal.pack, id);
  assert.equal(s.reveal.items.length, size);
  for (const item of s.reveal.items) {
    const card = cardById[item.id];
    assert.equal(card.series, id);
    assert.equal(item.id, id + '-' + card.num);
    assert.ok(setById[id].cards.includes(card));
  }
}

test('every featured print is reachable and has its own matching set, number and images', () => {
  for (const id of boosterSets) {
    const set = setById[id];
    const info = setMeta(set);
    assert.equal(info.name, set.name);
    assert.equal(info.id, id);
    assert.equal(set.cards.length, info.total);
    const profile = packPools(set);
    const reachable = new Set();
    for (const [group, pool] of profile.pools) {
      let roll = .99;
      if (!['common','uncommon','rare',profile.fixed].includes(group)) {
        const slot = profile.odds.find(slot => slot[group]);
        assert.ok(slot, id + ' has no odds for ' + group);
        roll = 0;
        for (const [name, rate] of Object.entries(slot)) {
          if (rate && profile.pools.has(name)) roll += (name === group ? .5 : 1) / rate;
          if (name === group) break;
        }
      }
      // Prefer a supplied scan only after hitting its rarity slot.
      for (const card of pool) {
        const ids = drawPrints(profile, 10, () => roll, new Set([card.id]));
        assert.equal(new Set(ids).size, 10);
        if (id === '30th') assert.equal(cardMeta(ids.at(-1)).rarity, 'Pikachu Rare');
        if (ids.includes(card.id)) reachable.add(card.id);
      }
    }
    for (const card of set.cards) {
      const meta = cardMeta(card);
      assert.equal(meta.name, card.name);
      assert.equal(meta.localId, card.num);
      const image = 'https://assets.tcgdex.net/en/' + info.serie.id + '/' + id + '/' + card.num;
      assert.deepEqual(cardImageUrls(card), { image, low: image + '/low.webp', high: image + '/high.webp' });
      assert.ok(reachable.has(card.id), card.id);
    }
  }
});

test('pack odds apply once per upgrade slot, with no ownership or photo boost', () => {
  const set = setById.sv08;
  const profile = packPools(set);
  const special = profile.pools.get('special')[0].id;
  const photo = new Set([special]);
  // Sweep the full roll interval to check the rare tails without flaky random tests.
  for (const size of [5,10]) {
    const hits = {};
    const groups = new Map([...profile.pools].flatMap(([key, cards]) => cards.map(c => [c.id,key])));
    const trials = 20000;
    for (let i = 0; i < trials; i++) {
      const ids = drawPrints(profile,size,() => (i + .5) / trials,photo);
      for (const id of ids) {
        const key = groups.get(id);
        hits[key] = (hits[key] || 0) + 1;
      }
    }
    for (const [key, packs] of Object.entries({double:6, ultra:15, illustration:13, ace:20, special:87, gold:188}))
      assert.ok(Math.abs(hits[key] - trials * size / (10 * packs)) <= 1, key);
  }
  const s = fresh();
  s.owned = Object.fromEntries(set.cards.filter(c => c.id !== special)
    .map(c => [c.id, {count:1,date:'2026-12-15'}]));
  s.summons = [{product:'booster',pack:set.id,left:1}];
  openSummon(s,0,() => .9,photo);
  assert.equal(s.owned[special],undefined);
  assert.ok(s.reveal.items.every(item => !item.isNew));
});

test('practice, shelf and stored boxes never borrow prints from a neighboring set', () => {
  for (const id of boosterSets) {
    const other = id === 'sv03' ? 'sv03.5' : 'sv03';
    const foreign = setById[other].cards[0].id;
    const photos = new Set([foreign, setById[id].cards.at(-1).id]);
    const s = fresh();
    s.selected = other;
    s.settings.photosOnly = true;
    s.packs.push({ id, xp: 50 });
    openPack(s, id, () => .5, photos);
    checkPull(s, id, 5);
    for (const product of products) {
      s.reveal = null;
      s.settings.photosOnly = false;
      s.selected = id;
      s.solved = product.unlock;
      openProduct(s, product.id, () => .5, photos);
      checkPull(s, id, 10);
      s.selected = other;
      s.reveal = null;
      s.summons = [{ product: product.id, pack: id, left: product.count }];
      openSummon(s, 0, () => .99, new Set([foreign]));
      checkPull(s, id, 10);
    }
    const save = fresh();
    save.summons = [{ product: 'booster', pack: id, left: 1 }];
    openSummon(save, 0, () => .5);
    save.owned[foreign] = { count: 1, date: save.daily.date };
    assert.ok(valid(save));
    save.reveal.items[0].id = foreign;
    assert.equal(valid(save), false);
  }
});

test('a conflicting sync response or cached image cannot change the featured pack', async t => {
  const memory = new Map();
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: k => memory.get(k), setItem: (k,v) => memory.set(k,v) },
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  });
  const set = setById.sv03;
  const before = set.cards.slice();
  const bad = [
    { id: 'sv03.5-231' }, { set: { id: 'sv02' } }, { localId: '001' },
    { image: 'https://assets.tcgdex.net/en/sv/sv03.5/234' },
    { image: 'https://assets.tcgdex.net/en/sv/sv03/001' },
    { image: 'https://assets.tcgdex.net/ja/sv/sv03/236' },
  ];
  const updates = bad.map((change, i) => ({
    id: 'sv03-' + (231 + i), localId: String(231 + i), name: 'Test', set: { id: 'sv03' },
  }));
  const info = { id: 'sv03', name: set.name, cardCount: { total: 236 } };
  const responses = {
    '/en/series/tcgp': { sets: [] }, '/en/sets': [info], '/en/sets/sv03': info,
    '/ja/sets': [], '/en/cards': updates,
  };
  updates.forEach((item, i) => {
    responses['/en/cards/' + item.id] = { ...item, ...bad[i] };
  });
  const result = await syncLiveCatalog({
    baseUrl: 'test',
    fetchImpl: async url => ({ ok: true, json: async () => responses[url.slice(4)] }),
  });
  assert.equal(result.newCards, 0);
  assert.equal(result.errors.length, bad.length);
  const key = saveKey('catalog');
  const overlay = JSON.parse(memory.get(key));
  const art = cardImageUrls('sv03-001');
  overlay.meta.en.cards['sv03-001'] = cardMeta('sv02-001');
  overlay.meta.en.cards['sv03-231'] = cardMeta('sv02-231');
  overlay.addedCards.push({ card: { id: 'sv03-231', series: 'sv03', num: '231' } });
  overlay.addedCards.push({ card: { id: 'sv02-999', series: 'sv03', num: '999' } });
  overlay.addedSets.push({
    set: { id: 'test-set', lang: 'en' },
    cards: [{ id: 'test-set-001', series: 'test-set', num: '001' }],
  });
  overlay.meta.en.cards['test-set-001'] = cardMeta('sv02-001');
  memory.set(key, JSON.stringify(overlay));
  applyLiveOverlay();
  assert.deepEqual(cardImageUrls('sv03-001'), art);
  assert.deepEqual(set.cards, before);
  assert.equal(cardById['sv03-231'].series, 'sv03');
  assert.equal(setById['test-set'], undefined);
  overlay.meta.en.cards['test-set-001'] = { localId: '001', name: 'Test print' };
  memory.set(key, JSON.stringify(overlay));
  applyLiveOverlay();
  applyLiveOverlay();
  assert.deepEqual(setById['test-set'].cards, [cardById['test-set-001']]);
  assert.equal(cardById['test-set-001'].name, 'Test print');
});
