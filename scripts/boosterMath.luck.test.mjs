import test from 'node:test';
import assert from 'node:assert/strict';
import { fresh, migrate, valid, summon, openSummon } from '../public/Games/BoosterMath/progress.mjs';
import { buyReward, ballInventory } from '../public/Games/BoosterMath/vault.mjs';
import { luckyProps, deskLuck, packChances, offer } from '../public/Games/BoosterMath/luck.mjs';
import { ballStyles, boosterTier, boosterSets } from '../public/Games/BoosterMath/catalog.mjs';

test('only owned, visible props count and mixes survive save, move and restore', () => {
  const s = fresh(), j = s.journey;
  assert.deepEqual(Object.keys(j.charms.items), ['figure']);
  assert.equal(deskLuck(j.charms).total,3);
  j.charms.items.figure.hidden = true;
  j.charms.seed = 42;
  assert.equal(deskLuck(j.charms).total,0);
  assert.equal(buyReward(s,'star'),false);
  j.points = 20000;
  for (const bad of ['__proto__', 'constructor', 'unknown', 'figure', '']) assert.equal(buyReward(s,bad),false);
  assert.equal(j.points,20000);
  assert.equal(luckyProps.length,10);
  let total = 0;
  for (const item of luckyProps) {
    assert.ok(buyReward(s,item.id,()=>42));
    assert.equal(buyReward(s,item.id),false);
    total += item.cost;
  }
  assert.equal(j.points,20000-total);
  const c = j.charms;
  assert.equal(deskLuck(c).total,0);
  c.items.star = {x:.1};
  assert.equal(deskLuck(c).total,2);
  c.items.planet = {x:.2};
  c.items.ruby = {x:.3};
  const mix = deskLuck(c);
  assert.ok(mix.bonus > 0);
  assert.equal(mix.total,9+mix.bonus);
  assert.deepEqual(deskLuck(migrate(structuredClone(s)).journey.charms),mix);
  c.items.star.x = .4;
  assert.equal(deskLuck(c).total,mix.total);
  c.items.trophy = {x:.25};
  assert.equal(deskLuck(c).group.length,3);
  const a = deskLuck(c).total;
  c.items.trophy.x = .05;
  assert.notEqual(deskLuck(c).total,a);
  for (const p of Object.values(c.items)) p.hidden=false;
  assert.ok(deskLuck(c).total<=30);
  assert.ok(valid(s));
  for (const bad of [{seed:-1,items:{}},{seed:12,items:{lamp:{ball:"bad"}}},{seed:0,items:{star:{x:8}}},
    {seed:0,items:{ruby:{hidden:'true'}}},{seed:1,items:{star:{luck:54}}},null]) {
    j.charms=bad;
    assert.equal(valid(s),false);
  }
});

test('all Luck ratings shift only eligible pack odds and never lower the top prize', () => {
  for (const ball of ballStyles) for (let luck=0;luck<=30;luck++) {
    const chances = packChances(ball,luck);
    assert.deepEqual(chances.map(t=>t.name),ball.boosters.map(t=>t.name));
    assert.equal(chances.reduce((sum,t)=>sum+Math.round(t.chance*100),0),10000);
    if (ball.id === 'purple') assert.equal(chances[0].chance,100);
    else {
      assert.equal(chances[0].chance,ball.boosters[0].chance*(100-luck)/100);
      if(luck) assert.ok(chances.at(-1).chance>ball.boosters.at(-1).chance);
    }
  }
  const s = fresh();
  s.journey.points = offer('red').cost;
  s.journey.charms.items.figure.hidden=true;
  assert.equal(boosterTier(summon(s,'red',()=>.69).pack).name,'Common');
  assert.ok(buyReward(s,'red'));
  s.journey.charms.items.figure.hidden=false;
  assert.equal(boosterTier(summon(s,'red',()=>.69).pack).name,'Rare');
  assert.equal(ballInventory(s.journey).red,0);
  assert.ok(valid(s));
});

test('buying a ball or a specific pack never creates a fake win or changes the practice set', () => {
  const s = fresh(), j = s.journey;
  const selected = s.selected;
  for(const {id} of ballStyles) {
    j.points=offer(id).cost;
    if (ballInventory(j)[id]) assert.ok(summon(s,id,()=>.1));
    const count=ballInventory(j)[id];
    assert.ok(buyReward(s,id));
    assert.equal(j.points,0);
    assert.equal(buyReward(s,id),false);
    assert.equal(ballInventory(j)[id],count+1);
    summon(s,id,()=>.1);
    assert.equal(ballInventory(j)[id],count);
  }
  assert.equal(j.rounds,0);
  assert.equal(j.last,null);
  assert.ok(valid(s));
  for(const pack of boosterSets) {
    const {cost, cashCents} = offer(pack);
    assert.ok(Number.isSafeInteger(cashCents) && cashCents > 0);
    for (const [points, cash] of [[cost, cashCents - 1], [cost - 1, cashCents], [cost, 0]]) {
      j.points = points;
      j.cashCents = cash;
      const before = structuredClone(s);
      assert.equal(buyReward(s,pack),false);
      assert.deepEqual(s, before);
    }
    const held = s.summons.find(row => row.product === 'booster' && row.pack === pack)?.left ?? 0;
    j.points = cost;
    j.cashCents = cashCents;
    assert.ok(buyReward(s,pack));
    assert.equal(j.cashCents,0);
    assert.equal(buyReward(s,pack),false);
    assert.equal(s.summons[0].left,held + 1);
    assert.equal(j.points,0);
    assert.equal(s.summons[0].pack,pack);
    openSummon(s,0);
    assert.equal(s.reveal.pack,pack);
    assert.equal(s.reveal.items.length,10);
    assert.equal(s.selected,selected);
    assert.ok(valid(s));
    s.reveal=null;
  }
  for(const bad of [null,[],{orange:1},{red:-1},{blue:1.5}]) {
    j.boughtBalls=bad;
    assert.equal(valid(s),false);
  }
});
