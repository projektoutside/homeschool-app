import test from 'node:test';
import assert from 'node:assert/strict';
import { boosterSets, products } from '../public/Games/BoosterMath/catalog.mjs';
import { setById, cardById } from '../public/Games/BoosterMath/library.mjs';
import { cardImageUrls, cardMeta, setMeta } from '../public/Games/BoosterMath/tcgdex.mjs';
import { applyLiveOverlay, syncLiveCatalog } from '../public/Games/BoosterMath/tcgdex-live.mjs';
import { fresh, openPack, openProduct, openSummon, valid } from '../public/Games/BoosterMath/progress.mjs';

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
    for (const [i, card] of set.cards.entries()) {
      const meta = cardMeta(card);
      assert.equal(meta.name, card.name);
      assert.equal(meta.localId, card.num);
      const image = 'https://assets.tcgdex.net/en/' + info.serie.id + '/' + id + '/' + card.num;
      assert.deepEqual(cardImageUrls(card), { image, low: image + '/low.webp', high: image + '/high.webp' });
      // Exercise every first-slot index, with an unrelated album selected.
      const s = fresh();
      s.selected = 'ja_S12a';
      s.summons = [{ product: 'booster', pack: id, left: 1 }];
      openSummon(s, 0, () => (i + 0.5) / set.cards.length);
      assert.equal(s.reveal.items[0].id, card.id);
      checkPull(s, id, 10);
    }
  }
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
  const key = 'booster-math:fresh-start:catalog';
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
