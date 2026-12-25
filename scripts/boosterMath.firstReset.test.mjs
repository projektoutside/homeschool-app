import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { fresh, migrate, openSummon, openSetBox, sealedBoxes, valid } from '../public/Games/BoosterMath/progress.mjs';
import { buyReward } from '../public/Games/BoosterMath/vault.mjs';
import { setById } from '../public/Games/BoosterMath/library.mjs';
import { resetLeague } from '../workers/booster-league/first-reset.mjs';
import { deliveries, guestChanges, prepareTrades, tradeList } from '../workers/booster-league/trades.mjs';

const first='base1st-4', base='base1-4', sealed='pack:booster:base1st', regular='pack:booster:sv03';
const copy={count:2,date:'2026-12-22',holo:true};
function oldGame() {
  const s=fresh();
  delete s.settings.firstReset;
  s.settings.completedSets=['base1'];
  for (const {id} of setById.base1.cards) s.settings.dexHistory[id]=true;
  for (const {id} of setById.base1st.cards) s.owned[id]={...copy};
  s.owned[base]={...copy};
  s.settings.dexHistory['base1st-5']=true;
  s.settings.trophyCard=first;
  s.settings.binderCards=[first,null,base];
  s.favorites=[first,base];
  s.opened=4;
  s.journey.packLog=[{pack:'base1st',product:'booster',count:2},{pack:'base1',product:'round',count:1},
    {pack:'base1st',product:'round',count:1}];
  s.journey.points=s.journey.lifetimePoints=15000;
  s.packs=[{id:'base1st',xp:0},{id:'base1',xp:0}];
  s.summons=[{product:'booster',pack:'base1st',left:9,paid:7},{product:'tin',pack:'base1st',left:3}];
  return s;
}

test('clear all prior stamped cards, unopened stock and opening logs once, even on import',()=>{
  const s=migrate(oldGame());
  assert.ok(valid(s));
  assert.deepEqual(s.owned,{[base]:copy});
  assert.deepEqual(s.favorites,[base]);
  assert.deepEqual(s.settings.binderCards,[null,null,base]);
  assert.equal(s.settings.trophyCard,null);
  assert.equal(s.settings.dexHistory['base1st-5'],undefined);
  assert.equal(s.opened,1);
  assert.deepEqual(s.journey.packLog,[{pack:'base1',product:'round',count:1}]);
  assert.deepEqual(s.packs,[{id:'base1',xp:0}]);
  assert.deepEqual(s.summons,[]);
  assert.ok(openSetBox(s,'base1'));
  assert.ok(buyReward(s,'base1st'));
  assert.equal(s.journey.points,0);
  openSummon(s,0);
  assert.equal(s.summons[0].granted,36);
  assert.deepEqual(migrate(structuredClone(s)),s);
  delete s.settings.firstReset;
  const restored=migrate(s);
  assert.equal(restored.reveal,null);
  assert.equal(restored.opened,1);
  assert.deepEqual(restored.owned,{[base]:copy});
  assert.deepEqual(sealedBoxes(restored),[]);
});

test('second reset covers all 102 prints with an empty Saved binder and obsolete master packs',()=>{
  const s=oldGame();
  s.settings.firstReset=true;
  s.settings.binderCards=[];
  s.settings.trophyCard=null;
  s.favorites=[];
  s.summons.push({product:'booster',pack:'base1st',master:true,left:8});
  const cleaned=migrate(s);
  assert.deepEqual(cleaned.owned,{[base]:copy});
  assert.equal(cleaned.settings.firstReset,2);
  assert.equal(cleaned.opened,1);
  assert.ok(buyReward(cleaned,'base1st'));
  openSummon(cleaned,0);
  assert.deepEqual(migrate(structuredClone(cleaned)),cleaned);
});

test('old completed set keeps one box without counting as an open pack or a discovery',()=>{
  const old=oldGame();
  old.settings.completedSets.push('base1st');
  const s=migrate(old);
  assert.deepEqual(s.settings.completedSets,['base1']);
  assert.ok(openSetBox(s,'base1st'));
  assert.equal(openSetBox(migrate(s),'base1st'),false);
  assert.deepEqual(sealedBoxes(s),['base1']);
});

test('league reset clears accounts, public slots and queued guest moves and returns unaffected holds once',()=>{
  const db=new DatabaseSync(':memory:');
  const sql={exec(q,...args){
    const rows=db.prepare(q).all(...args);
    return {toArray:()=>rows,one:()=>{assert.equal(rows.length,1);return rows[0]}};
  }};
  try {
    db.exec('CREATE TABLE players (id TEXT PRIMARY KEY, summary TEXT, details TEXT, progress TEXT, version INTEGER)');
    prepareTrades(sql);
    db.exec("CREATE TABLE league_repairs(name TEXT PRIMARY KEY);INSERT INTO league_repairs VALUES('first-reset')");
    const data=oldGame();
    data.settings.firstReset=true;
    data.settings.binderCards=[];
    data.settings.trophyCard=null;
    for(const id of Object.keys(data.owned)) if (id!==base && id!==first) delete data.owned[id];
    const details=JSON.stringify({alias:'A',slots:[first,null,base],trophy:first,price:712525,value:1425100});
    for (const id of ['account','guest']) sql.exec('INSERT INTO players VALUES(?,?,?,?,5)',id,details,details,
      id==='guest'?null:JSON.stringify(data));
    sql.exec('INSERT INTO guest_binders VALUES(?,?,?)','guest',JSON.stringify([[first,2],[base,1],[sealed,2]]),
      JSON.stringify([{id:'move',send:[first],receive:[sealed,regular],holo:[first],restore:[{id:first}]}]));
    const post=(id,maker,give,want)=>sql.exec('INSERT INTO trade_mail(id,maker,give,want,filled,recipient) VALUES(?,?,?,?,0,?)',
      id,maker,JSON.stringify(give),JSON.stringify(want),maker==='guest'?'account':'guest');
    post('mixed','account',[first,regular],[base]);
    post('pending','guest',[regular],[sealed]);
    post('other','account',[base],[regular]);
    const run=()=>resetLeague(sql,new Map(),1850000);
    db.exec('BEGIN');
    run();
    db.exec('COMMIT');
    const read=()=>sql.exec("SELECT * FROM players WHERE id='account'").one();
    const row=read(), save=JSON.parse(row.progress);
    assert.ok(valid(save));
    assert.equal(save.opened,1);
    assert.equal(save.owned[first],undefined);
    assert.deepEqual(save.summons,[{product:'booster',pack:'sv03',left:1}]);
    assert.deepEqual(deliveries(sql,'account',true)[0].cards,[regular]);
    assert.equal(JSON.parse(row.summary).value,50);
    assert.equal(JSON.parse(row.summary).trophy,null);
    assert.deepEqual(JSON.parse(sql.exec("SELECT details FROM players WHERE id='guest'").one().details).slots,[null,null,base]);
    assert.deepEqual(JSON.parse(sql.exec('SELECT spares FROM guest_binders').one().spares),[[base,1]]);
    const moves=guestChanges(sql,'guest');
    assert.deepEqual(moves[0],{id:'move',send:[],receive:[regular],holo:[],restore:[]});
    assert.deepEqual(moves[1].receive,[regular]);
    assert.deepEqual(tradeList(sql,'guest',0,true,'inbox').offers.map(o=>o.id),['other']);
    assert.deepEqual(tradeList(sql,'account',0,true,'history').history,[]);
    assert.ok(buyReward(save,'base1st'));
    openSummon(save,0);
    sql.exec("UPDATE players SET progress=? WHERE id='account'",JSON.stringify(save));
    run();
    assert.deepEqual(JSON.parse(read().progress),JSON.parse(JSON.stringify(save)));
    assert.deepEqual(guestChanges(sql,'guest'),moves);
  } finally {db.close()}
});
