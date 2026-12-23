import test from 'node:test';
import assert from 'node:assert/strict';
import { canTrade, tradeValues, validTrade } from '../public/Games/BoosterMath/trade-rules.mjs';

const prices = new Map([['a',101],['b',250],['c',1000]]);
const price = id => prices.get(id);
const four = ['a','b','b','a'];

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

test('only spare copies from Saved Binder can change hands', () => {
  const s={owned:{a:{count:3},b:{count:2}},favorites:[],settings:{binderCards:[]}};
  assert.equal(canTrade(s,['a']),false);
  s.settings.binderCards=['a',null,'b'];
  assert.ok(canTrade(s,['a','a','b']));
  assert.equal(canTrade(s,['a','a','a']),false);
  assert.equal(canTrade(s,['b','b']),false);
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
