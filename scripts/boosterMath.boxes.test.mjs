import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { rules } from '../public/Games/BoosterMath/catalog.mjs';
import { sets, setById } from '../public/Games/BoosterMath/library.mjs';
import { addReward, buyReward } from '../public/Games/BoosterMath/vault.mjs';
import { binderPacks, boosterFrame } from '../public/Games/BoosterMath/products.mjs';
import {
  fresh, migrate, valid, openSummon, openPack, start, undoFirstOpening, sealedBoxes, openSetBox, sellCard,
} from '../public/Games/BoosterMath/progress.mjs';
import { addTradeCards } from '../public/Games/BoosterMath/trade-rules.mjs';

const reload = s => migrate(structuredClone(s));
const pack = (id, left = 1) => ({ pack:id, product:'booster', left });

test('a final pull earns a sealed display box once even after selling and trading back', () => {
  const s = fresh();
  const ids = setById.base1.cards.map(c => c.id);
  for (const id of ids.slice(1)) s.owned[id] = { count:1, date:'2026-12-22' };
  s.summons = [pack('base1')];
  assert.deepEqual(sealedBoxes(s), []);
  assert.equal(openSetBox(s, 'base1'), false);
  const before = s.journey.points;
  openSummon(s, 0, () => 0, new Set(), undefined, ids.slice(0, rules.collectorSize));
  assert.equal(s.reveal.completed, true);
  assert.deepEqual(s.badges, []);
  assert.equal(s.journey.points, before + rules.completionPoints);
  assert.deepEqual(s.summons, []);
  const kept = reload(s);
  kept.reveal = null;
  assert.deepEqual(sealedBoxes(kept), ['base1']);
  assert.ok(openSetBox(kept, 'base1'));
  assert.deepEqual(kept.summons, [{...pack('base1st',36),granted:36}]);
  assert.equal(openSetBox(reload(kept), 'base1'), false);
  assert.ok(sellCard(kept, ids[0]));
  addTradeCards(kept, [ids[0]], '2026-12-22', () => ({ id:'base1', cards:ids }));
  assert.deepEqual(sealedBoxes(reload(kept)), []);
});

test('shop packs spend exactly 15,000 points and never unlock old free stock', () => {
  const s = fresh();
  s.packs.push({id:'base1st',xp:0});
  s.summons = [pack('base1st', 35)];
  s.journey.cashCents = 999999;
  s.journey.points = 14999;
  const before = structuredClone(s);
  start(s, {mode:'add',depth:0,style:'practice',pack:'base1st'});
  openPack(s, 'base1st');
  openSummon(s, 0);
  addReward(s, 'base1st', {id:'booster',count:1});
  assert.equal(buyReward(s,'base1st'), false);
  assert.deepEqual(s, before);
  assert.deepEqual(binderPacks(s), []);
  s.journey.points = 30000;
  assert.ok(buyReward(s,'base1st'));
  assert.equal(s.journey.points,15000);
  assert.ok(buyReward(s,'base1st'));
  assert.equal(s.journey.points,0);
  assert.equal(s.journey.cashCents,999999);
  const kept = reload(s);
  assert.equal(binderPacks(kept)[0].count,2);
  for (let i=0; i<2; i++) {
    openSummon(kept,0);
    assert.equal(kept.reveal.items.length,10);
    assert.ok(kept.reveal.items.every(c => c.id.startsWith('base1st-')));
    kept.reveal=null;
  }
  openSummon(kept,0);
  assert.equal(kept.reveal,null);
  assert.equal(kept.summons[0].left,35);
  assert.deepEqual(binderPacks(reload(kept)),[]);
  kept.summons[0].granted=36;
  assert.equal(valid(kept),false);
});

test('an old job or practice selection survives without awarding a shop-only pack', () => {
  const s=fresh();
  s.settings.jobs.offers[0].pack=s.selected='base1st';
  const next=reload(s);
  assert.equal(next.settings.jobs.offers[0].pack,'30th');
  assert.notEqual(next.selected,'base1st');
});

test('every real set earns the same box, including earlier completions and a final trade', () => {
  const s = fresh();
  delete s.settings.openedSetBoxes;
  const ids = setById.base1st.cards.map(c => c.id);
  for (const id of ids.slice(1)) s.settings.dexHistory[id] = true;
  for (const {id} of setById.base1.cards) s.settings.dexHistory[id] = true;
  s.settings.completedSets = ['sv03'];
  for (const {id} of setById.sv03.cards) s.settings.dexHistory[id] = true;
  s.summons = [pack('base1st', 2), pack('base1', 5)];
  const old = reload(s);
  assert.deepEqual(sealedBoxes(old), ['sv03', 'base1']);
  addTradeCards(old, [ids[0]], '2026-12-22', () => ({ id:'base1st', cards:ids }));
  assert.deepEqual(sealedBoxes(old), ['sv03', 'base1', 'base1st']);
  assert.ok(openSetBox(old, 'sv03'));
  assert.deepEqual(old.summons, [{...pack('base1st',38),granted:36}, pack('base1', 5)]);
  for (let i=0; i<36; i++) {
    openSummon(old,0);
    assert.equal(old.reveal.pack,'base1st');
    old.reveal=null;
  }
  openSummon(old,0);
  assert.equal(old.reveal,null);
  const complete = fresh();
  complete.settings.completedSets = sets.map(set => set.id);
  assert.equal(openSetBox(complete,'base1'),false); // No discoveries to prove the receipt.
  for (const {cards} of sets) for (const {id} of cards) complete.settings.dexHistory[id]=true;
  for (const {id} of sets) assert.ok(openSetBox(complete, id), id);
  assert.equal(complete.summons[0].granted,36*sets.length);
  assert.deepEqual(sealedBoxes(reload(complete)), []);
});

function legacyOpening() {
  const s=fresh();
  s.journey.points=15000;
  buyReward(s,'base1st');
  // Pre-change packs always had one holo. Recreate that legacy save explicitly.
  openSummon(s,0,()=>.2);
  assert.equal(s.reveal.items.filter(item=>item.holo).length,1);
  delete s.settings.firstShopOpened;
  for (const item of Object.values(s.owned)) item.date='2026-12-22';
  s.owned['base1-4']={count:3,date:'2026-12-20'};
  return reload(s);
}

test('one identifiable legacy opening can be undone once with or without a pending reveal', () => {
  for (const revealed of [true,false]) {
    const s=legacyOpening();
    if (revealed) s.reveal=null;
    const before=structuredClone(s);
    assert.ok(undoFirstOpening(s));
    assert.deepEqual(s.owned,{'base1-4':before.owned['base1-4']});
    assert.equal(s.opened,0);
    assert.equal(s.reveal,null);
    assert.deepEqual(s.journey,{...before.journey,packLog:[]});
    assert.deepEqual(s.summons,[]);
    assert.equal(undoFirstOpening(reload(s)),false);
  }
});

test('uncertain, protected, traded, sold or new shop pulls stay untouched', () => {
  for (const edit of [
    s=>s.settings.firstShopOpened=true, s=>s.settings.lastGuestTrade='delivery',
    s=>s.settings.firstOpeningRemoved=true, s=>s.journey.packLog[0].count++,
    s=>s.journey.packLog=[], (s,id)=>s.owned[id].count++, (s,id)=>delete s.owned[id],
    (s,id)=>s.favorites.push(id), (s,id)=>s.settings.binderCards.push(id),
    (s,id)=>s.settings.trophyCard=id, (s,id)=>s.settings.dexHistory[id]=true,
    (s,id)=>s.owned[id].date='2026-12-24', s=>s.reveal.items[0].tossed=true,
    s=>s.reveal.items[0].isNew=false, s=>s.settings.completedSets.push('base1st'),
  ]) {
    const s=legacyOpening();
    edit(s,s.reveal.items[0].id);
    const before=structuredClone(s);
    assert.equal(undoFirstOpening(s),false);
    assert.deepEqual(s,before);
  }
});

test('invalid box receipts and full pack stacks do not grant packs or lose the seal', () => {
  const s = fresh();
  s.settings.completedSets = ['base1'];
  for (const {id} of setById.base1.cards) s.settings.dexHistory[id]=true;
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
