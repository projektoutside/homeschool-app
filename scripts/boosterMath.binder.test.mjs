import assert from 'node:assert/strict';
import test from 'node:test';
import { products, productFor } from '../public/Games/BoosterMath/catalog.mjs';
import { sets, setById, photoIds, unlocked, unlockedCount } from '../public/Games/BoosterMath/library.mjs';
import { binderPacks, productKey, productArt, packageLayers } from '../public/Games/BoosterMath/products.mjs';
import { packImage } from '../public/Games/BoosterMath/collectibles.mjs';
import { purchase } from '../public/Games/BoosterMath/vault.mjs';
import { shop } from '../public/Games/BoosterMath/run-rules.mjs';
import { buildPriceIndex } from '../public/Games/BoosterMath/card-market.mjs';
import {
  fresh, migrate, valid, openPack, openSummon, commonExtras, tossCopies, sellCard,
  cardCents, collectionValue, reviewSale, confirmSale,
  newBinderPage, removeEmptyPage, toggleBinderCard, placeBinderCard, sortBinder, undoBinderMove,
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

test('Binder stacks matching unopened packs by size and uses only one from the chosen stack', () => {
  const s = fresh();
  assert.deepEqual(binderPacks(s), []);
  s.summons = [
    { pack: 'sv03', product: 'booster', left: 1 },
    { pack: 'sv02', product: 'booster', left: 1 },
    { pack: 'sv03', product: 'tin', left: 2 },
  ];
  s.packs = [{ id: 'sv03', xp: 50 }, { id: 'sv03', xp: 50 }];
  assert.deepEqual(binderPacks(s), [
    { pack: 'sv03', cards: 10, count: 3, action: 'open-summon/0' },
    { pack: 'sv02', cards: 10, count: 1, action: 'open-summon/1' },
    { pack: 'sv03', cards: 5, count: 2, action: 'open-earned/sv03' },
  ]);
  openSummon(s, 0);
  assert.equal(s.reveal.items.length, 10);
  assert.deepEqual(binderPacks(s)[1], { pack: 'sv03', cards: 10, count: 2, action: 'open-summon/1' });
  s.reveal = null;
  openPack(s, 'sv03');
  assert.equal(s.reveal.items.length, 5);
  assert.deepEqual(binderPacks(s).map(p => p.count), [1, 2, 1]);
});

test('the trophy case preserves a pick until the last copy is sold and rejects unowned cards', () => {
  const s = fresh(), id = 'base1-1';
  delete s.settings.trophyCard;
  assert.equal(migrate(s).settings.trophyCard, null);
  s.settings.trophyCard = id;
  assert.equal(valid(s), false);
  s.owned[id] = {count: 2, date:'2026-12-18'};
  assert.equal(valid(s), true);
  assert.ok(sellCard(s, id));
  assert.equal(s.settings.trophyCard, id);
  const other = structuredClone(s);
  assert.ok(sellCard(s, id));
  assert.equal(s.settings.trophyCard, null);
  const prices = new Map();
  assert.ok(confirmSale(other, reviewSale(other, 'all', prices), prices));
  assert.equal(other.settings.trophyCard, null);
  assert.ok(valid(other));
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
  s.summons.push({ pack: 'ja_S12a', product: 'trainer', left: 1 });
  openSummon(s, 0);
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
  assert.equal(s.journey.lifetimePoints, 2);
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
    assert.equal(migrate(structuredClone(s)).journey.points, 15 + gain, 'first pack badge and sales');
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
  assert.equal(s.journey.points, 15 + 10);
  assert.ok(valid(s));
});

test('Binder price sort uses each print’s starting value, keeps ties stable and restores every pocket', () => {
  const s=fresh();
  const [a,b,c,d,e]=['base1-1','base1-2','base1-3','base1-4','base1-5'];
  s.owned={[a]:copies(10),[b]:copies(1),[c]:copies(2),[d]:copies(1),[e]:copies(1)};
  s.favorites=[a];
  s.settings.trophyCard=c;
  s.settings.binderCards=[null,b,d,null,a,...Array(12).fill(null),c];
  newBinderPage(s);
  const prices=new Map([[a,{low:1,high:100}],[b,{low:1}],[c,{low:3}],[e,{low:20}]]);
  const original=structuredClone(s);
  for(const [order,expected] of [['price-high',[c,b,a,d]],['price-low',[b,a,c,d]]]) {
    const move=sortBinder(s,order,prices);
    const sorted=[...expected,...Array(23).fill(null)];
    assert.deepEqual(s.settings.binderCards,sorted);
    assert.deepEqual(migrate(structuredClone(s)).settings.binderCards,sorted);
    assert.equal(sortBinder(s,order,prices),false);
    assert.ok(undoBinderMove(s,move));
    assert.deepEqual(s,original);
    assert.ok(!undoBinderMove(s,move));
  }
  assert.ok(!sortBinder(s,'price-high',new Map()));
  assert.ok(!sortBinder(s,'invalid',prices));
  assert.deepEqual(s,original);
  const move=sortBinder(s,'price-high',prices);
  toggleBinderCard(s,d);
  assert.ok(!undoBinderMove(s,move),'Undo must not overwrite newer changes');
  assert.ok(!s.settings.binderCards.includes(d));
});

test('Binder rarity sort uses the game tiers in either direction and puts missing rarities last', () => {
  const s=fresh();
  const common='base1-43', uncommon='base1-27', rare='base1-1', ultra='me06-011', missing='30th-c-001';
  assert.ok(!sortBinder(s,'rarest'));
  s.settings.binderCards=[missing,uncommon,rare,common,ultra];
  s.owned=Object.fromEntries(s.settings.binderCards.map(id=>[id,copies(1)]));
  sortBinder(s,'rarest');
  assert.deepEqual(s.settings.binderCards,[ultra,rare,uncommon,common,missing]);
  sortBinder(s,'common');
  assert.deepEqual(s.settings.binderCards,[common,uncommon,rare,ultra,missing]);
  assert.ok(valid(s));
});

test('binder starts empty and keeps pocket positions across moves, swaps, undo and reload', () => {
  const s = fresh();
  const a = 'base1-1', b = 'base1-43', c = 'base1-44';
  s.owned = { [a]: copies(1), [b]: copies(3), [c]: copies(2) };
  const cards = structuredClone(s.owned);
  assert.deepEqual(s.settings.binderCards, []);
  assert.equal(toggleBinderCard(s, 'base1-2'), undefined);
  assert.ok(placeBinderCard(s, a, 8));
  assert.equal(newBinderPage(s), 1);
  assert.equal(newBinderPage(s), 2);
  assert.ok(placeBinderCard(s, b, 18));
  assert.ok(!placeBinderCard(s, c, 18));
  assert.ok(!placeBinderCard(s, a, 27));
  const swap = placeBinderCard(s, a, 18);
  assert.equal(s.settings.binderCards[8], b);
  assert.equal(s.settings.binderCards[18], a);
  assert.ok(undoBinderMove(s, swap));
  assert.ok(!undoBinderMove(s, swap));
  const move = placeBinderCard(s, b, 17);
  assert.equal(s.settings.binderCards[18], null);
  assert.ok(undoBinderMove(s, move));
  assert.ok(!toggleBinderCard(s, a));
  assert.ok(toggleBinderCard(s, c));
  const saved = migrate(structuredClone(s));
  assert.equal(saved.settings.binderCards[0], c);
  assert.equal(saved.settings.binderCards[8], null);
  assert.equal(saved.settings.binderCards[18], b);
  assert.equal(removeEmptyPage(saved, 2), undefined);
  assert.equal(removeEmptyPage(saved, 1), 1);
  assert.equal(saved.settings.binderCards[9], b);
  assert.equal(removeEmptyPage(fresh(), 0), undefined);
  assert.deepEqual(saved.owned, cards);
  assert.deepEqual(commonExtras(s), []);
  assert.equal(tossCopies(s, b, 1), 0);
  assert.equal(s.journey.points, 0);
});

test('replacing a pocket from All cards can be undone without changing ownership', () => {
  const s = fresh();
  const a = 'base1-1', b = 'base1-43';
  s.owned = { [a]: copies(1), [b]: copies(2) };
  toggleBinderCard(s,a);
  const swap = placeBinderCard(s,b,0,{replace:true});
  assert.deepEqual(s.settings.binderCards,[b]);
  assert.ok(undoBinderMove(s,swap));
  assert.deepEqual(s.settings.binderCards,[a]);
  const add = placeBinderCard(s,b,8);
  assert.ok(undoBinderMove(s,add));
  assert.equal(s.settings.binderCards[8],null);
  assert.equal(s.owned[b].count,2);
  assert.ok(valid(s));
});

test('a confirmed sale awards one point and only vacates a pocket on the last copy', () => {
  const s = fresh();
  const a = 'base1-1', b = 'base1-43';
  s.owned = { [a]: copies(2), [b]: copies(1) };
  s.favorites = [a];
  s.settings.binderCards = [a, null, b];
  assert.ok(sellCard(s,a));
  assert.equal(s.owned[a].count,1);
  assert.deepEqual(s.favorites,[a]);
  assert.deepEqual(s.settings.binderCards,[a,null,b]);
  assert.ok(sellCard(s,a));
  assert.equal(s.owned[a],undefined);
  assert.deepEqual(s.favorites,[]);
  assert.deepEqual(s.settings.binderCards,[null,null,b]);
  assert.equal(sellCard(s,a),false);
  assert.equal(sellCard(s,'__proto__'),false);
  assert.equal(migrate(structuredClone(s)).journey.points,2);
  s.packs.push({id:'base1',xp:0});
  openPack(s,'base1',()=>0);
  const pending = s.reveal.items.find(item => s.owned[item.id].count === 1);
  assert.equal(sellCard(s,pending.id),false);
  assert.ok(valid(s));
});

test('selling and finding the last card again never repeats the set completion bonus', () => {
  const player = fresh();
  player.badges = ['pack','rare','album'];
  player.owned = Object.fromEntries(setById.base1.cards.map(card => [card.id, copies(1)]));
  delete player.settings.completedSets;
  const s = migrate(player);
  assert.ok(sellCard(s,'base1-1'));
  s.packs.push({id:'base1', xp:0});
  const before = s.journey.points;
  openPack(s,'base1',()=>0);
  assert.equal(s.reveal.completed,false);
  assert.equal(s.journey.points,before);
  assert.ok(s.owned['base1-1']);
  assert.ok(valid(s));
});

test('bulk matches use the same strict price, tier and legacy extra-copy rules as new pulls', () => {
  const s = fresh();
  const [a,b,c,d,e,f] = ['base1-43','base1-44','base1-45','base1-46','base1-47','base1-1'];
  s.owned = Object.fromEntries([a,b,c,d,e,f].map(id => [id, copies(2)]));
  s.settings.binderCards = [b];
  s.favorites = [c];
  const prices = new Map([a,b,c,d,f].map(id => [id,{low:.12, high:id === d ? .50 : .49}]));
  const matching = () => reviewSale(s,'matches',prices);
  assert.equal(matching().count,0);
  s.settings.autoToss = true;
  assert.equal(matching().count,3);
  assert.equal(matching().lastCopies,0);
  s.settings.autoToss = false;
  s.settings.autoSellCents = 50;
  assert.deepEqual(matching().rows.map(row => row.id),[a,f]);
  s.settings.autoSellTiers = ['common'];
  const quote = matching();
  assert.deepEqual(quote.rows,[{id:a,count:2,cents:12}]);
  assert.equal(confirmSale(s,quote,prices),true);
  assert.equal(confirmSale(s,quote,prices),false);
  assert.equal(s.journey.cashCents,24);
  assert.equal(s.journey.points,2);
  assert.equal(s.owned[a],undefined);
  assert.equal(s.owned[b].count,2);
  assert.equal(s.owned[c].count,2);
  assert.equal(s.owned[d].count,2);
  assert.equal(s.owned[e].count,2);
  s.settings.autoSellCents = 0;
  assert.equal(matching().count,4);
  assert.equal(matching().unpriced,2);
  assert.ok(valid(s));
});

test('Sell all can include stars but never binder cards, rejects stale quotes and preserves completed sets', () => {
  const s = fresh();
  const a = 'base1-43', b = 'base1-1';
  s.owned = Object.fromEntries(setById.base1.cards.map(card => [card.id, copies(2)]));
  s.settings.binderCards = [a,null];
  s.favorites = [a,b];
  const prices = new Map([[a,{low:2}],[b,{low:.35}]]);
  const quote = reviewSale(s,'all',prices);
  assert.equal(quote.count,200);
  assert.equal(quote.lastCopies,100);
  assert.equal(quote.protectedCount,2);
  assert.equal(reviewSale(s,'all',null),null);
  const before = structuredClone(s);
  assert.equal(confirmSale(s,{...quote,revision:5},prices),false);
  assert.equal(confirmSale(s,{...quote,cents:99999},prices),false);
  assert.deepEqual(s,before);
  assert.equal(confirmSale(s,quote,prices),true);
  assert.ok(s.settings.completedSets.includes('base1'));
  assert.equal(unlockedCount(migrate(structuredClone(s)), setById.base1),setById.base1.cards.length);
  assert.deepEqual(s.owned,{[a]:copies(2),[b]:copies(2)});
  assert.equal(reviewSale(s,'all',prices).count,0);
  assert.equal(confirmSale(s,reviewSale(s,'everything',prices),prices),true);
  assert.deepEqual(s.favorites,[a]);
  assert.deepEqual(s.settings.binderCards,[a,null]);
  assert.deepEqual(s.owned,{[a]:copies(2)});
  assert.equal(s.journey.cashCents,70);
  assert.equal(s.journey.points,202);
  assert.ok(valid(s));
});

test('no bulk mode removes cards from an unfinished reveal', () => {
  const s = fresh();
  s.packs.push({id:'base1',xp:0});
  openPack(s,'base1',()=>.5);
  for (const mode of ['matches','all','everything']) {
    const offer = reviewSale(s,mode,new Map());
    assert.equal(offer.count,0);
    assert.equal(offer.openingCount,5);
    assert.equal(confirmSale(s,offer,new Map()),false);
  }
  assert.ok(valid(s));
});

test('sale cash stays separate from points and the current value of all owned copies', () => {
  const old = fresh();
  delete old.journey.cashCents;
  old.journey.points = 85;
  const a = 'base1-43', b = 'base1-44', c = 'base1-45';
  old.owned = { [a]: copies(3), [b]: copies(2), [c]: copies(1) };
  old.settings.binderCards = [b];
  old.favorites = [b];
  const s = migrate(old);
  assert.equal(s.journey.cashCents,0);
  const market = buildPriceIndex({date:'2026-12-16', usdPerEuro:1.1, quotes:{
    [a]:['USD',['Holo',0.45],['Normal',0.17]], [b]:['EUR',['Standard',1.23]], [c]:null,
  }});
  assert.deepEqual(collectionValue(s.owned, market), {cents:321, unpriced:1});
  assert.equal(tossCopies(s,b,1,cardCents(market,b)),0);
  assert.equal(tossCopies(s,a,2,cardCents(market,a)),2);
  assert.equal(tossCopies(s,a,2,cardCents(market,a)),0);
  assert.ok(sellCard(s,b,cardCents(market,b)));
  assert.equal(s.journey.points,88);
  assert.equal(s.journey.cashCents,169);
  assert.deepEqual(collectionValue(s.owned, market), {cents:152, unpriced:1});
  market.get(a).low = 1;
  assert.deepEqual(collectionValue(s.owned, market), {cents:235, unpriced:1});
  assert.equal(migrate(structuredClone(s)).journey.cashCents,169);
  for (const cashCents of [-1, null, '2', 1.5, Infinity, Number.MAX_SAFE_INTEGER + 1])
    assert.ok(!valid({ ...s, journey: { ...s.journey, cashCents } }));
});

test('price rules use the highest finish in USD, strict limits, optional tiers and protections', () => {
  const id = 'base1-43';
  for (const [high, tiers, expected, protect] of [
    [0.49, [], 5], [0.50, [], 0], [0.51, [], 0], [0.499, [], 0],
    [null, [], 0], [NaN, [], 0], [0, [], 0], [0.2, ['rare'], 0],
    [0.49, ['common'], 5], [1.1, ['common'], 0], [null, ['common'], 0],
    [0.2, [], 0, 'star'], [0.2, ['common'], 0, 'binder'],
  ]) {
    const s = fresh();
    s.settings.photosOnly = true;
    s.settings.autoSellCents = 50;
    s.settings.autoSellTiers = tiers;
    if (protect) s.owned[id] = copies(1);
    if (protect === 'binder') toggleBinderCard(s,id);
    if (protect === 'star') s.favorites.push(id);
    s.packs.push({id:'base1',xp:0});
    openPack(s,'base1',()=>0,new Set([id]),high === null ? undefined : new Map([[id,{low:0.01,high}]]));
    assert.equal(s.journey.points,15 + expected);
    assert.equal(s.journey.cashCents,expected);
    assert.equal(s.reveal.items.filter(item=>item.tossed).length,expected);
    assert.equal(migrate(structuredClone(s)).journey.points,15 + expected);
  }
});

test('Auto Sell only sells selected new pulls, including the first, exactly once', () => {
  for (const [tier, id, pack] of [
    ['common', 'base1-43', 'base1'], ['uncommon', 'base1-23', 'base1'],
    ['rare', 'base1-1', 'base1'], ['ultra', 'me06-011', 'me06'],
  ]) {
    for (const rule of ['off', 'other', 'first', 'existing', 'binder', 'star']) {
      const s = fresh();
      s.settings.photosOnly = true;
      if (rule !== 'off') s.settings.autoSellTiers =
        rule === 'other' ? [tier === 'rare' ? 'common' : 'rare'] : [tier];
      if (['existing','binder','star'].includes(rule)) s.owned[id] = copies(2);
      if (rule === 'binder') toggleBinderCard(s, id);
      if (rule === 'star') s.favorites.push(id);
      const before = s.owned[id]?.count ?? 0;
      s.summons.push({ pack, product: 'booster', left: 1 });
      openSummon(s, 0, () => 0, new Set([id]), new Map([[id, { low: 0.29, high: 1 }]]));
      const sales = ['first','existing'].includes(rule) ? 10 : 0;
      assert.equal(s.journey.cashCents,29 * sales);
      assert.equal(s.journey.points, 15 + sales, id + ' ' + rule);
      assert.equal(s.owned[id]?.count ?? 0, before + 10 - sales);
      assert.equal(s.reveal.items.filter(i => i.tossed).length, sales);
      assert.ok(unlocked(migrate(structuredClone(s)),id));
      assert.equal(migrate(structuredClone(s)).journey.points, 15 + sales);
      assert.ok(valid(s));
    }
  }
});

test('legacy settings do not widen sales and invalid binder and sale rules are rejected', () => {
  const old = fresh();
  old.settings.autoToss = true;
  delete old.settings.autoSellTiers;
  delete old.settings.autoSellCents;
  delete old.settings.binderCards;
  old.owned['base1-43'] = copies(3);
  const s = migrate(old);
  assert.deepEqual(s.settings.binderCards, []);
  assert.deepEqual(s.settings.autoSellTiers, []);
  assert.equal(s.settings.autoSellCents,0);
  for (const cents of [-1,0.01,'20',NaN,Infinity,1e10,50])
    assert.ok(!valid({...s, settings:{...s.settings, autoSellCents:cents}}));
  assert.ok(s.settings.autoToss);
  s.settings.autoToss = false;
  for (const ids of [null, ['base1-44'], ['base1-43', 'base1-43'], ['__proto__']])
    assert.ok(!valid({...s, settings:{...s.settings, binderCards:ids}}));
  for (const tiers of [null, ['other'], ['rare','rare'], ['constructor'], 'common'])
    assert.ok(!valid({...s, settings:{...s.settings, autoSellTiers:tiers}}));
});

test('point shop keeps cosmetic prices and cannot sell packs for points alone', () => {
  assert.deepEqual(shop.map(item => item.cost),
    [1150, 1600, 1300, 2400, 3250, 6000, 10500, 22500, 22500, 42500, 0, 0]);
  const s = fresh();
  s.journey.points = 1149;
  assert.ok(!purchase(s, 'pack'));
  s.owned['base1-43'] = copies(2);
  tossCopies(s, 'base1-43', 1);
  assert.ok(!purchase(s, 'pack'));
  assert.equal(s.packs.length, 0);
  assert.ok(purchase(s, 'comet'));
  assert.equal(s.journey.points, 0);
});

test('last-copy sales keep a discovery, without granting another copy, value or sale', () => {
  const s = fresh();
  const id = 'base1-43';
  s.owned[id] = copies(1);
  assert.ok(sellCard(s,id,45));
  const loaded = migrate(JSON.parse(JSON.stringify(s)));
  assert.equal(unlockedCount(loaded,setById.base1),1);
  assert.equal(unlocked(loaded,'base1-44'),false);
  assert.equal(collectionValue(loaded.owned,new Map([[id,{low:5}]])).cents,0);
  assert.equal(sellCard(loaded,id),false);
  assert.equal(loaded.journey.cashCents,45);
  assert.equal(unlocked(fresh(),id),false);
  loaded.settings.photosOnly=true;
  loaded.packs.push({id:'base1',xp:0});
  openPack(loaded,'base1',()=>0,new Set([id]));
  assert.ok(loaded.reveal.items.every(i=>i.id===id && !i.isNew));
  assert.equal(unlockedCount(loaded,setById.base1),1);
  assert.equal(loaded.settings.dexHistory[id],undefined);
  loaded.settings.dexHistory.unknown=true;
  assert.equal(valid(loaded),false);
});

test('old saves restore only provable discoveries from finishes and pending sales', () => {
  const s = fresh();
  s.settings.completedSets=['sv03'];
  s.settings.photosOnly=true;
  s.settings.autoSellTiers=['common'];
  s.packs.push({id:'base1',xp:0});
  openPack(s,'base1',()=>0,new Set(['base1-43']));
  delete s.settings.dexHistory;
  const restored=migrate(s);
  assert.equal(unlockedCount(restored,setById.sv03),setById.sv03.cards.length);
  assert.equal(unlockedCount(restored,setById.base1),1);
  assert.deepEqual(restored.owned,{});
  assert.equal(unlocked(restored,'base1-43'),true);
});
