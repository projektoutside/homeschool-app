import test from 'node:test';
import assert from 'node:assert/strict';
import { boosterSets, products } from '../public/Games/BoosterMath/catalog.mjs';
import { setById, cardById } from '../public/Games/BoosterMath/library.mjs';
import { binderPacks } from '../public/Games/BoosterMath/products.mjs';
import { cardImageUrls, rarityInfo, cardMeta, setMeta } from '../public/Games/BoosterMath/tcgdex.mjs';
import { applyLiveOverlay, syncLiveCatalog } from '../public/Games/BoosterMath/tcgdex-live.mjs';
import { readFileSync } from 'node:fs';
import { buildPriceIndex } from '../public/Games/BoosterMath/card-market.mjs';
import { fresh, migrate, summon, cardCents, openPack, openSummon, sellCard, valid } from '../public/Games/BoosterMath/progress.mjs';
import { drawPrints, drawWithLuck, packPools } from '../public/Games/BoosterMath/pack-odds.mjs';
import { buyReward } from '../public/Games/BoosterMath/vault.mjs';
import { dealPack } from '../workers/booster-league/draw.mjs';
import { openingPlan, openBatch } from '../public/Games/BoosterMath/fast-open.mjs';
import { saveKey } from '../public/Games/BoosterMath/save-slot.mjs';

test('all shop sets reject unrelated deals in single and mixed openings with all 102 scans loaded', () => {
  const photos = new Set(setById.base1st.cards.map(c => c.id));
  const wrongDeal = pack => dealPack(pack === 'base1st' ? 'sv03' : 'base1st',10,null,()=>.12);
  const s = fresh();
  s.settings.photosOnly = true;
  s.summons = boosterSets.map(pack => ({pack, product:'booster', left:2, ...(pack === 'base1st' && {granted:2})}));
  for (const [index, pack] of boosterSets.entries()) {
    openSummon(s,index,()=>.34,photos,undefined,wrongDeal(pack));
    checkPull(s,pack,10);
    s.reveal = null;
  }
  const {rows} = openingPlan(s);
  const pulls = openBatch(s,rows,new Map(),rows.map(r=>wrongDeal(r.pack)),photos,()=>.65);
  for (const [index,pack] of boosterSets.entries()) checkPull({reveal:pulls[index]},pack,10);
  assert.equal(s.summons.length,0);
  assert.equal(s.opened,boosterSets.length*2);
  assert(valid(s));
});

test('a pending print with the correct set prefix cannot be dealt before it joins the Pokédex', () => {
  const s = fresh();
  s.summons = [{pack:'sv03', product:'booster', left:1}];
  const id = 'sv03-pending';
  cardById[id] = {id, series:'sv03', num:'pending', name:'Pending'};
  try {
    const deal = [id, ...setById.sv03.cards.slice(0, 9).map(card=>card.id)];
    openSummon(s, 0, () => .72, new Set(), undefined, deal);
    checkPull(s, 'sv03', 10);
    assert.equal(s.owned[id], undefined);
  } finally {
    delete cardById[id];
  }
});

function checkPull(s, id, size) {
  assert.equal(s.reveal.pack, id);
  assert.equal(s.reveal.items.length, size);
  assert.equal(s.reveal.items.filter(item => item.holo).length,1);
  for (const item of s.reveal.items) {
    const card = cardById[item.id];
    assert.equal(card.series, id);
    assert.equal(item.id, id + '-' + card.num);
    assert.ok(setById[id].cards.includes(card));
  }
}

test('1999 1st Edition has one stamped print per number and never mixes regular Base Set copies', () => {
  const set = setById.base1st;
  assert.deepEqual(set.cards.map(c => c.num), Array.from({length:102}, (_, i) => String(i + 1)));
  for (const card of set.cards) {
    const regular = cardMeta('base1-' + card.num);
    const edition = cardMeta(card);
    const finish = Number(card.num) <= 16 ? 'holo' : 'normal';
    const stamp = finish + '|shadowless|stamp:1st-edition';
    assert.equal(edition.name, regular.name);
    assert.ok(regular.prints.includes(stamp));
    assert.deepEqual(edition.prints, [stamp]);
    assert.deepEqual(edition.variants, ['firstEdition', finish]);
  }
  const ordinary = set.cards.slice(0, 10).map(c => 'base1-' + c.num);
  const mixed = dealPack(set.id, 10, null, () => .5);
  mixed[0] = 'base1-4';
  const tooManyRares = set.cards.slice(0,10).map(c => c.id);
  for (const deal of [ordinary, mixed, tooManyRares, undefined]) {
    const s = fresh();
    const original = {count: 1, date: '2026-12-20'};
    s.owned['base1-4'] = {...original};
    s.settings.photosOnly = true;
    s.journey.points = 15000;
    assert.ok(buyReward(s, set.id));
    openSummon(s, 0, () => .99, new Set(['base1-4']), undefined, deal);
    checkPull(s, set.id, 10);
    assert.equal(s.reveal.items.filter(i => rarityInfo(i.id).tier === 'rare').length,1);
    assert.deepEqual(s.owned['base1-4'], original);
    assert.ok(valid(s));
    assert.deepEqual(migrate(structuredClone(s)).owned, s.owned);
  }
});

test('Master Ball packs retain a $30+ same-set premium after reload, with Auto Sell, online and offline', () => {
  const prices = buildPriceIndex(JSON.parse(readFileSync(new URL('../public/Games/BoosterMath/market-prices.json', import.meta.url))));
  for (const pos of [0,.5,.99999]) {
    const s = fresh();
    s.journey.ballCooldowns = {};
    const {pack} = summon(s,'purple',()=>pos);
    s.journey.cashCents=99999;
    assert.ok(buyReward(s,pack));
    assert.deepEqual(binderPacks(s).map(row=>[row.count,!!row.master]),[[1,false],[1,true]]);
    const before = structuredClone(s);
    assert.equal(openSummon(s,1,Math.random,new Set(),new Map()),false);
    assert.deepEqual(s,before);
    for (let i=0; i<100; i++) {
      const saved = migrate(structuredClone(s));
      saved.settings.autoSellTiers=['ultra'];
      const photos = new Set();
      const random = () => i/100;
      const deal = i%2 ? dealPack(pack,10,null,random) : undefined;
      if (i===0) {
        saved.settings.photosOnly = true;
        for (const c of setById[pack].cards.slice(0,12)) photos.add(c.id);
      }
      openSummon(saved,1,random,photos,prices,deal);
      checkPull(saved,pack,10);
      const ids=saved.reveal.items.map(item=>item.id);
      assert.equal(new Set(ids).size,10);
      const matches = id => rarityInfo(id)?.tier==='ultra' && cardCents(prices,id)>=3000;
      assert.ok(ids.some(id=>matches(id) && saved.owned[id]),pack);
      if (deal) assert.ok(deal.filter(matches).every(id=>ids.includes(id)));
      assert.deepEqual(saved.summons,[{pack,product:'booster',left:1}]);
      assert.ok(valid(saved));
    }
  }
});

test('First Edition guarantees a foil with one rare slot and per-pack 6%, 6%, 3% chase rates', () => {
  const profile = packPools(setById.base1st);
  const holos = profile.pools.get('holo').map(c => c.id);
  assert.equal(holos.length, 16);
  const full = new Set(setById.base1st.cards.map(c => c.id));
  for (const online of [false,true]) {
    const counts = new Map(holos.map(id => [id,0]));
    for (let i = 0; i < 2600; i++) {
      const s = fresh();
      s.journey.points = 15000;
      assert.ok(buyReward(s,'base1st'));
      s.settings.pullLuck = {early:6, hits:2, left:0};
      // Sweep the final slot and its print separately, independent of earlier slots.
      let call = 0;
      const random = () => {
        call++;
        if (call === 12) return (i + .5) / 2600;
        if (call === 13) return (i % 975 + .5) / 975;
        return .5;
      };
      const deal = online ? dealPack('base1st',10,{chance:1,maxCents:800},random) : undefined;
      openSummon(s,0,random,online ? new Set() : full,undefined,deal);
      const items = s.reveal.items;
      assert.equal(items.filter(item => rarityInfo(item.id).tier === 'rare').length,1);
      assert.equal(new Set(items.map(item => item.id)).size,10);
      const foils = items.filter(item => item.holo);
      assert.equal(foils.length,1);
      assert.equal(s.owned[foils[0].id].holo,true);
      const last = items.at(-1);
      assert.equal(!!last.holo, i < 975);
      if (!last.holo) assert.ok(['common','uncommon'].includes(rarityInfo(foils[0].id).tier));
      assert.equal(!!last.holo, counts.has(last.id));
      if (last.holo) counts.set(last.id,counts.get(last.id)+1);
      assert.ok(valid(s));
    }
    for (const [id, n] of counts) {
      const expected = {'base1st-2':156, 'base1st-15':156, 'base1st-4':78};
      assert.equal(n,expected[id] ?? 45,id);
    }
  }
});

test('First Edition Open All and Pikachu keep the same odds with incomplete photos', () => {
  const s = fresh();
  s.journey.points = 500;
  assert.ok(buyReward(s,'lightning'));
  s.settings.photosOnly = true;
  const photos = new Set(['base1st-4']);
  openSummon(s,0,()=>.9,photos);
  assert.equal(s.reveal.items.filter(i=>i.holo).length,1);
  assert.ok(!s.reveal.items.at(-1).holo);
  assert.equal(new Set(s.reveal.items.map(i=>i.id)).size,10);
  assert.deepEqual(migrate(structuredClone(s)).reveal,s.reveal);
  s.reveal = null;
  s.journey.points = 30000;
  assert.ok(buyReward(s,'base1st'));
  assert.ok(buyReward(s,'base1st'));
  const [row] = openingPlan(s).rows;
  const [miss,hit] = openBatch(s,[row,row],undefined,[],photos,()=>s.opened === 1 ? .375 : .37499);
  assert.equal(miss.items.filter(item=>item.holo).length,1);
  assert.ok(!miss.items.at(-1).holo);
  assert.deepEqual(hit.items.filter(item=>item.holo), [hit.items.at(-1)]);
  assert.ok(cardMeta(hit.items.at(-1).id).variants.includes('holo'));
  assert.equal(s.summons.length,0);
  assert.ok(valid(s));
});

test('featured packs respect their holo policy without adding premium pulls or replacing rares', () => {
  for (const pack of boosterSets) {
    const profile = packPools(setById[pack]);
    const ordinary = new Set(['common', 'uncommon', 'rare', 'holo']);
    const groups = new Map([...profile.pools].flatMap(([group, cards]) => cards.map(c => [c.id, group])));
    const hits = ids => ids.filter(id => !ordinary.has(groups.get(id)));
    for (const size of [5, 10]) for (const online of [false, true]) {
      if (pack === 'base1st' && size === 5) continue;
      for (const roll of [.999, .62, .18, 0]) {
        const random = () => roll;
        const deal = online ? Object.freeze(dealPack(pack, size, null, random)) : undefined;
        const base = deal ?? drawPrints(profile, size, random, new Set());
        const s = fresh();
        s.settings.pullLuck = { early: 6, hits: 2, left: 7 };
        if (size === 5) {
          s.packs.push({ id: pack, xp: 0 });
          openPack(s, pack, random, new Set(), undefined, deal);
        } else {
          if (pack === 'base1st') {
            s.journey.points = 15000;
            assert.ok(buyReward(s,pack));
          } else s.summons = [{ product: 'booster', pack, left: 1 }];
          openSummon(s, 0, random, new Set(), undefined, deal);
        }
        checkPull(s, pack, size);
        const cards = s.reveal.items;
        const ids = cards.map(i => i.id);
        const foil = cards.filter(i => i.holo);
        if (pack === 'base1st') assert.deepEqual(ids, base);
        assert.equal(foil.length, 1);
        if (pack === 'base1st' && roll >= .375)
          assert.ok(['common','uncommon'].includes(groups.get(foil[0].id)));
        else assert.ok(cardMeta(foil[0].id).variants.includes('holo'), foil[0].id);
        assert.equal(s.owned[foil[0].id].holo, true);
        assert.equal(new Set(ids).size, size);
        assert.deepEqual(hits(ids), hits(base));
        assert.ok(base.filter(id => groups.get(id) === 'rare').every(id => ids.includes(id)));
        assert.ok(valid(s));
      }
    }
  }
});

test('holo stays with the stack and survives a reload, including sales and older reveals', () => {
  const s = fresh();
  s.settings.photosOnly = true;
  const id = 'sv03-001';
  const open = () => {
    s.summons = [{product:'booster', pack:'sv03', left:1}];
    openSummon(s, 0, () => .99, new Set([id]));
  };
  open();
  assert.ok(s.reveal.items.every(i => i.id === id));
  assert.equal(s.reveal.items.filter(i => i.holo).length, 1);
  assert.deepEqual(migrate(structuredClone(s)).reveal, s.reveal);
  const old = structuredClone(s);
  for (const item of old.reveal.items) delete item.holo;
  delete old.owned[id].holo;
  const restored = migrate(old);
  assert.deepEqual(restored.owned, s.owned);
  assert.deepEqual(restored.reveal, s.reveal);
  s.reveal = null;
  assert.ok(sellCard(s, id));
  assert.ok(s.owned[id].holo);
  while (s.owned[id]) assert.ok(sellCard(s, id));
  s.settings.autoSellTiers = ['common'];
  open();
  assert.ok(s.reveal.items.some(i => i.holo && i.tossed));
  assert.ok(!s.owned[id]);
  assert.deepEqual(migrate(structuredClone(s)).reveal, s.reveal);
});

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
      if (id === 'base1st') assert.equal(cardImageUrls(card), null, 'never substitute the regular scan');
      else assert.deepEqual(cardImageUrls(card), { image, low: image + '/low.webp', high: image + '/high.webp' });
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

test('practice packs and stored boxes never borrow prints from a neighboring set', () => {
  for (const id of boosterSets) {
    if (id === 'base1st') continue;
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

test('hidden Ultra protection only swaps an ordinary slot for a modest same-set print', () => {
  const prices = buildPriceIndex(JSON.parse(readFileSync(new URL('../public/Games/BoosterMath/market-prices.json', import.meta.url))));
  for (const pack of boosterSets) {
    const profile = packPools(setById[pack]);
    const ultras = profile.pools.get('ultra') ?? [];
    const value = card => prices.get(card.id).low;
    const modest = [...ultras].sort((a, b) => value(a) - value(b)).slice(0, Math.floor(.6 * ultras.length));
    const chosen = new Set();
    for (let n = 0; n < 100; n++) {
      const settings = { pullLuck: { early: 5, hits: 0, left: 1 } };
      // Force an ordinary last slot then sample the entire assist pool.
      let calls = 0;
      const normal = drawPrints(profile, 10, () => { calls++; return .99; }, new Set());
      const ids = drawWithLuck(settings, profile, 10, () => calls-- > 0 ? .99 : n / 100, new Set());
      if (pack === '30th' || pack === 'base1st') {
        assert.deepEqual(ids, normal);
        assert.equal(settings.pullLuck.left, 0);
      } else {
        assert.deepEqual(ids.slice(0, 9), normal.slice(0, 9));
        assert.equal(new Set(ids).size, 10);
        chosen.add(ids[9]);
      }
    }
    assert.deepEqual(chosen, new Set(modest.map(c => c.id)), pack);
  }
});

test('first three, early 4–8 and ongoing 10–20 limits persist across reloads and Auto Sell', () => {
  let s = fresh();
  s.settings.autoSellTiers = ['ultra'];
  const ultras = packPools(setById.sv08).pools.get('ultra').map(c => c.id);
  for (let hit = 1; hit <= 10; hit++) {
    const interval = hit === 1 ? 3 : hit <= 8 ? 8 : 20;
    for (let i = 1; i <= interval; i++) {
      s.reveal = null;
      s.summons = [{ product: 'booster', pack: 'sv08', left: 1 }];
      openSummon(s, 0, () => .999);
      const ultra = s.reveal.items.find(item => ultras.includes(item.id));
      assert.equal(!!ultra, i === interval);
      if (ultra) assert.ok(ultra.tossed && !s.owned[ultra.id]);
      const previous = structuredClone(s.settings.pullLuck);
      openSummon(s, 0);
      s = migrate(structuredClone(s));
      assert.ok(valid(s));
      assert.deepEqual(s.settings.pullLuck, previous);
    }
  }
  for (const patch of [{ hits: -1 }, { early: 9 }, { left: 21 }, { left: 1.5 }]) {
    const edited = structuredClone(s);
    Object.assign(edited.settings.pullLuck, patch);
    assert.equal(valid(edited), false);
  }
});

test('natural hits reset the countdown immediately, including the most valuable Ultra', () => {
  const profile = packPools(setById.sv08);
  for (const [hits, left] of [[0, 4], [4, 10], [5, 10]]) {
    const settings = { pullLuck: { early: 5, hits, left: 1 } };
    const photos = new Set([profile.pools.get('ultra').at(-1).id]);
    const ids = drawWithLuck(settings, profile, 10, () => 0, photos);
    assert.deepEqual(ids, drawPrints(profile, 10, () => 0, photos));
    assert.deepEqual(settings.pullLuck, { early: 5, hits: Math.min(5, hits + 1), left });
  }
  const settings = { pullLuck: { early: 6, hits: 2, left: 6 } };
  drawWithLuck(settings, profile, 10, () => 0, new Set());
  assert.deepEqual(settings.pullLuck, { early: 6, hits: 3, left: 4 });
});

test('photo-only and sets without Ultra Rares carry a pending hit to the next eligible pack', () => {
  const s = fresh();
  s.settings.photosOnly = true;
  const scans = new Set([setById.sv03.cards[0].id]);
  for (const pack of ['30th', 'sv03', '30th', 'sv03', 'sv08']) {
    s.summons = [{ product: 'booster', pack, left: 1 }];
    openSummon(s, 0, () => .99, scans);
    checkPull(s, pack, 10);
    assert.equal(s.settings.pullLuck.hits, Number(pack === 'sv08'));
    s.reveal = null;
  }
});
