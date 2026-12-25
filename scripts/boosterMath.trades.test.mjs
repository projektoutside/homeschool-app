import test from 'node:test';
import assert from 'node:assert/strict';
import { addTradeCards, canTrade, lastCopies, removeTradeCards, tradeValues, validTrade } from '../public/Games/BoosterMath/trade-rules.mjs';
import { fresh, migrate, openPack, openSummon, setWanted, valid } from '../public/Games/BoosterMath/progress.mjs';
import { packStock } from '../public/Games/BoosterMath/pack-trades.mjs';

const prices = new Map([['a',101],['b',250],['c',1000]]);
const price = id => prices.get(id);
const four = ['a','b','b','a'];

test('one sealed pack per item, keeping practice, Master Ball and shop receipts separate',()=>{
  const s=fresh(), other=fresh();
  s.summons=[
    {product:'booster',pack:'base1st',left:4,granted:4},
    {product:'booster',pack:'sv02',left:1},
    {product:'booster',pack:'30th',left:1,master:true},
    {product:'tin',pack:'30th',left:1},
    {product:'booster',pack:'30th',left:6}
  ];
  s.packs=[{id:'30th',xp:5},{id:'30th',xp:0}];
  const blocked='pack:booster:base1st';
  assert.equal(canTrade(s,[blocked]),false);
  assert.equal(validTrade({give:[blocked],want:[]},()=>true,()=>true),false);
  assert.throws(()=>addTradeCards(other,[blocked]),/protected/);
  const items=['pack:booster:sv02','pack:master:30th','pack:booster:30th','pack:practice:30th'];
  assert.deepEqual([...packStock(s,4).values()],[1,1,4,1]);
  assert.equal(canTrade(s,[items[0],items[0]]),false);
  assert.ok(validTrade({give:items,want:[]},()=>false,()=>true));
  assert.equal(validTrade({give:[items[0],'a'],want:[]},()=>true,()=>true),false);
  assert.deepEqual(lastCopies(s,items),[]);
  assert.equal(tradeValues(items,['a'],()=>101).send.cents,0);
  assert.equal(tradeValues(items,['a'],()=>101).difference,null);
  removeTradeCards(s,items);
  assert.equal(s.summons[0].granted,4);
  assert.deepEqual(s.packs,[{id:'30th',xp:5}]);
  assert.deepEqual([...packStock(s,4)],[[items[2],4]]);
  assert.throws(()=>removeTradeCards(s,items),/protected/);
  addTradeCards(other,items,'2026-12-24',()=>assert.fail());
  assert.ok(valid(s) && valid(other));
  assert.deepEqual(other.owned,{});
  assert.equal(other.summons[1].master,true);
  assert.equal(other.summons[0].pack,'sv02');
  assert.equal(other.summons[2].master,undefined);
  assert.deepEqual(other.packs,[{id:'30th',xp:0}]);
  openPack(other,'30th');
  assert.equal(other.reveal.items.length,5);
  other.reveal=null;
  openSummon(other,0);
  assert.equal(other.reveal.items.length,10);
  assert.equal(other.reveal.pack,'sv02');
  assert.equal(packStock(other,4).has(items[0]),false);
});

test('want list migrates, counts exact missing prints once and ignores fifth or owned choices',()=>{
  const s=fresh();
  delete s.settings.wants;
  const restored=migrate(s);
  assert.deepEqual(restored.settings.wants,[]);
  restored.owned['base1-1']={date:'2026-12-10',count:1};
  restored.settings.dexHistory['base1-2']=true;
  for(const id of ['base1-1','bad','base1-2','base1-2','base1st-2','base1-4','base1-5','base1-6'])setWanted(restored,id,true);
  assert.deepEqual(restored.settings.wants,['base1-2','base1st-2','base1-4','base1-5']);
  setWanted(restored,'base1-5',false);
  setWanted(restored,'base1-6',true);
  assert.ok(valid(restored));
  restored.settings.wants.push('base1-7');
  assert.equal(valid(restored),false);
});

test('a missing local catalog update cannot invalidate progress on another device',()=>{
  const s=fresh();
  s.owned['base1-1']={date:'2026-12-10',count:1};
  s.settings.wants=['base1-1','base1-900','base1st-1'];
  const restored=migrate(s);
  assert.deepEqual(restored.settings.wants,['base1st-1']);
  assert.equal(restored.owned['base1-1'].count,1);
  assert.ok(valid(restored));
});

test('trading a whole stack preserves history and a return leaves a reused slot alone',()=>{
  const s=fresh(), id='base1-4',send=[id,id];
  s.owned[id]={count:2,holo:true,date:'2026-12-10'};
  s.settings.binderCards=[id];
  const restore=lastCopies(s,send);
  removeTradeCards(s,send);
  assert.ok(valid(s));
  assert.equal(s.owned[id],undefined);
  assert.equal(s.settings.dexHistory[id],true);
  assert.throws(()=>removeTradeCards(s,[id]));
  s.owned['base1-2']={count:1,date:'2026-12-11'};
  s.settings.binderCards[0]='base1-2';
  setWanted(s,id,true);
  addTradeCards(s,send,'2026-12-15',()=>({id:'base1',cards:[id,'base1-3']}),{restore,holo:[id]});
  assert.deepEqual(s.owned[id],{count:2,holo:true,date:'2026-12-10'});
  assert.deepEqual(s.settings.binderCards,['base1-2']);
  assert.deepEqual(s.settings.wants,[]);
  assert.ok(valid(s));
});

test('four-for-one comparison counts every copy and flips for the other player', () => {
  assert.deepEqual(tradeValues(four,['c'],price), {
    send:{cents:702,missing:0},receive:{cents:1000,missing:0},difference:298,
  });
  assert.equal(tradeValues(['c'],four,price).difference,-298);
  assert.equal(tradeValues(['c'],Array(4).fill('b'),price).difference,0);
});

test('unknown prices allow a subtotal but never a misleading difference', () => {
  for (const [a,b] of [[['a','x'],['b']],[['b'],['a','x']],[['x'],['y']]])
    assert.equal(tradeValues(a,b,price).difference,null);
  assert.deepEqual(tradeValues(['a','x','x'],['b'],price).send,{cents:101,missing:2});
});

test('offers need one to four known cards per side, without overlap', () => {
  const valid=(give,want)=>validTrade({give,want},id=>prices.has(id));
  assert.ok(valid(four,['c']));
  assert.ok(valid(['c'],four));
  assert.ok(valid(four,Array(4).fill('c')));
  for(const bad of [[],[...four,'a'],['c','a'],['x'],[null],'a'])
    assert.equal(valid(bad,['c']),false);
});

test('Saved Binder can trade the last copy but never more than owned', () => {
  const s={owned:{a:{count:3},b:{count:2}},favorites:[],settings:{binderCards:[]}};
  assert.equal(canTrade(s,['a']),false);
  s.settings.binderCards=['a',null,'b'];
  assert.ok(canTrade(s,['a','a','b']));
  assert.ok(canTrade(s,['a','a','a']));
  assert.ok(canTrade(s,['b','b']));
  assert.equal(canTrade(s,['a','a','a','a']),false);
  assert.equal(canTrade(s,['b','b','b']),false);
  s.favorites=['a'];
  assert.equal(canTrade(s,['a']),false);
  s.favorites=[];
  s.settings.trophyCard='b';
  assert.equal(canTrade(s,['b']),false);
  s.settings.trophyCard=null;
  s.reveal={items:[{id:'a'}]};
  assert.equal(canTrade(s,['b','a']),false);
  assert.ok(canTrade(s,['b']));
});
