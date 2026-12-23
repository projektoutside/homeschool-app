import test from 'node:test';
import assert from 'node:assert/strict';
import { fresh, migrate, valid, summon, openSummon, savedJourney } from '../public/Games/BoosterMath/progress.mjs';
import { buyReward, ballInventory } from '../public/Games/BoosterMath/vault.mjs';
import { deskLuck, packChances, offer } from '../public/Games/BoosterMath/luck.mjs';
import { ballStyles, boosterTier, boosterSets } from '../public/Games/BoosterMath/catalog.mjs';

test('Pikachu is the only starter and retired items stay readable without remaining on sale', () => {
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
  for (const id of ['lamp','star','planet','ruby','pencils','mat','trophy']) {
    assert.equal(offer(id), undefined);
    assert.equal(buyReward(s,id), false);
    j.charms.items[id]={x:.1};
  }
  assert.equal(deskLuck(j.charms).total,0);
  j.charms.items.figure.hidden=false;
  assert.equal(deskLuck(j.charms).total,3);
  assert.equal(j.points,20000);
  assert.ok(valid(s));
  assert.deepEqual(migrate(structuredClone(s)).journey.charms,j.charms);
  for (const bad of [{seed:-1,items:{}},{seed:12,items:{lamp:{ball:"bad"}}},{seed:0,items:{star:{x:8}}},
    {seed:0,items:{ruby:{hidden:'true'}}},{seed:1,items:{star:{luck:54}}},null]) {
    j.charms=bad;
    assert.equal(valid(s),false);
  }
});

test('Zapdos costs 1,500 once and adds 5% Luck only when displayed', () => {
  const s = fresh(), j = s.journey;
  j.points = 1499;
  assert.equal(buyReward(s,'zapdos'),false);
  assert.equal(j.points,1499);
  j.points = 1500;
  assert.ok(buyReward(s,'zapdos'));
  assert.equal(j.points,0);
  assert.equal(deskLuck(j.charms).total,8);
  j.points = 3000;
  assert.equal(buyReward(s,'zapdos'),false);
  j.charms.items.zapdos.hidden = true;
  assert.equal(deskLuck(j.charms).total,3);
  assert.equal(buyReward(s,'zapdos'),false);
  assert.equal(j.points,3000);
  assert.ok(valid(s));
  assert.deepEqual(migrate(structuredClone(s)).journey.charms,j.charms);
});

test('both starters cost 800 once, and four displayed companions give 14% Luck', () => {
  const s=fresh(), j=s.journey;
  j.points=1500;
  assert.ok(buyReward(s,'zapdos'));
  for(const id of ['squirtle','bulbasaur']) {
    const before=deskLuck(j.charms).total;
    j.points=799;
    assert.equal(buyReward(s,id),false);
    j.points=800;
    assert.ok(buyReward(s,id));
    assert.equal(j.points,0);
    assert.equal(deskLuck(j.charms).total,before+3);
    j.charms.items[id].hidden=true;
    assert.equal(deskLuck(j.charms).total,before);
    j.points=800;
    assert.equal(buyReward(s,id),false);
    assert.equal(j.points,800);
    j.charms.items[id].hidden=false;
  }
  assert.ok(valid(s));
  assert.equal(deskLuck(migrate(structuredClone(s)).journey.charms).total,14);
});

test('legacy desk saves preserve companions, positions and both extra energy slots', () => {
  const s=fresh(), j=s.journey;
  j.points=4100;
  for (const id of ['lightning','squirtle','bulbasaur','zapdos']) assert.ok(buyReward(s,id));
  j.charms.items.squirtle={x:.76,y:.53,hidden:true};
  for (const bolts of [0,9,10,11]) {
    j.energy={bolts,since:Date.now()};
    const stored=structuredClone(savedJourney(j));
    assert.deepEqual(Object.keys(stored.charms.items),['figure']);
    assert.ok(stored.energy.bolts<10);
    const restored=migrate({...structuredClone(s),journey:stored});
    assert.deepEqual(restored.journey.charms,j.charms);
    assert.deepEqual(restored.journey.energy,j.energy);
    assert.ok(valid(restored));
  }
  const stored=savedJourney(j);
  stored.companions.unknown={};
  assert.throws(()=>migrate({...s,journey:stored}));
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
    if (pack === 'base1st') continue; // Point checkout is covered in the box tests.
    const {cost, cashCents} = offer(pack);
    assert.ok(Number.isSafeInteger(cashCents) && cashCents > 0);
    for (const [points, cash] of [[0, cashCents - 1], [99999, cashCents - 1], [99999, 0]]) {
      j.points = points;
      j.cashCents = cash;
      const before = structuredClone(s);
      assert.equal(buyReward(s,pack),false);
      assert.deepEqual(s, before);
    }
    const held = s.summons.find(row => !row.master && row.product === 'booster' && row.pack === pack)?.left ?? 0;
    assert.equal(cost,0);
    j.points = 0;
    j.cashCents = cashCents;
    assert.ok(buyReward(s,pack));
    assert.equal(j.cashCents,0);
    assert.equal(buyReward(s,pack),false);
    assert.equal(s.summons[0].left,held + 1);
    assert.equal(s.summons[0].master,undefined);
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
