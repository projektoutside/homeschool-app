import { offer } from '../public/Games/BoosterMath/luck.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { fresh, migrate, openSummon, openSetBox, sealedBoxes, valid } from '../public/Games/BoosterMath/progress.mjs';
import { buyPacks, maxPacks, buyReward } from '../public/Games/BoosterMath/vault.mjs';
import { setById } from '../public/Games/BoosterMath/library.mjs';
import { addTradeCards } from '../public/Games/BoosterMath/trade-rules.mjs';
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

test('1.0.59 reset covers all 102 prints with an empty Saved binder and obsolete master packs',()=>{
  const s=oldGame();
  s.settings.firstReset=2;
  s.settings.binderCards=[];
  s.settings.trophyCard=null;
  s.favorites=[];
  s.summons.push({product:'booster',pack:'base1st',master:true,left:8});
  const cleaned=migrate(s);
  assert.deepEqual(cleaned.owned,{[base]:copy});
  assert.equal(cleaned.settings.firstReset,4);
  assert.equal(cleaned.opened,1);
  assert.ok(buyReward(cleaned,'base1st'));
  openSummon(cleaned,0);
  assert.deepEqual(migrate(structuredClone(cleaned)),cleaned);
});

test('1.0.60 clears previous discoveries and sealed packs without repeating the cash reset',()=>{
  const s=oldGame();
  s.settings.firstReset=3;
  s.settings.newCards={[first]:true,[base]:true};
  s.journey.cashCents=6993;
  s.summons=[{product:'booster',pack:'base1st',granted:10,left:10}];
  const cleaned=migrate(s);
  assert.equal(cleaned.journey.cashCents,6993);
  assert.deepEqual(cleaned.settings.newCards,{[base]:true});
  assert.deepEqual(cleaned.owned,{[base]:copy});
  assert.deepEqual(cleaned.summons,[]);
  assert.ok(buyReward(cleaned,'base1st'));
  openSummon(cleaned,0);
  assert.deepEqual(migrate(structuredClone(cleaned)),cleaned);
});

test('new markers persist through saves, skip repeats, and include incoming trades',()=>{
  const s=fresh();
  s.summons=[{product:'booster',pack:'sv03',left:1}];
  openSummon(s,0);
  const id=s.reveal.items[0].id;
  assert.ok(s.reveal.items.every(card=>s.settings.newCards[card.id]));
  const loaded=migrate(structuredClone(s));
  assert.equal(loaded.settings.newCards[id],true);
  delete loaded.settings.newCards[id];
  const traded='base1-1', sold='base1-2';
  loaded.settings.dexHistory[sold]=true;
  addTradeCards(loaded,[id,traded,sold],'2026-12-23',card=>({id:card.split('-')[0],cards:[card,base]}));
  assert.equal(loaded.settings.newCards[id],undefined);
  assert.equal(loaded.settings.newCards[traded],true);
  assert.equal(loaded.settings.newCards[sold],undefined);
  loaded.settings.newCards[traded]=false;
  assert.equal(valid(loaded),false);
});

test('a stale completion flag cannot earn a box for an incomplete retired set',()=>{
  const old=oldGame();
  old.settings.completedSets.push('base1st');
  delete old.owned[first];
  old.settings.trophyCard=null;
  old.settings.binderCards[0]=null;
  old.favorites=[base];
  assert.equal(openSetBox(migrate(old),'base1st'),false);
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

test('the v4 league reset preserves spent cash for guests and accounts after v3',()=>{
  const db=new DatabaseSync(':memory:');
  const sql={exec(q,...args){
    const rows=db.prepare(q).all(...args);
    return {toArray:()=>rows,one:()=>{assert.equal(rows.length,1);return rows[0]}};
  }};
  try {
    db.exec('CREATE TABLE players (id TEXT PRIMARY KEY, summary TEXT, details TEXT, progress TEXT, version INTEGER)');
    prepareTrades(sql);
    db.exec("CREATE TABLE league_repairs(name TEXT PRIMARY KEY);INSERT INTO league_repairs VALUES('first-reset-v3')");
    const data=oldGame();
    data.settings.firstReset=3;
    data.journey.cashCents=6993;
    const details=JSON.stringify({alias:'A',slots:[first,base],trophy:first,price:712525,value:1425100,cash:6993});
    for (const id of ['account','guest']) sql.exec('INSERT INTO players VALUES(?,?,?,?,5)',id,details,details,
      id==='guest'?null:JSON.stringify(data));
    resetLeague(sql,new Map(),1850000);
    for(const row of sql.exec('SELECT * FROM players').toArray()){
      assert.equal(JSON.parse(row.summary).cash,6993);
      assert.deepEqual(JSON.parse(row.details).slots,[null,base]);
      if(row.progress) {
        const save=JSON.parse(row.progress);
        assert.equal(save.journey.cashCents,6993);
        assert.deepEqual(save.owned,{[base]:copy});
      }
    }
  } finally {db.close()}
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
    db.exec("CREATE TABLE league_repairs(name TEXT PRIMARY KEY);INSERT INTO league_repairs VALUES('first-reset-v2')");
    const data=oldGame();
    data.settings.firstReset=2;
    data.journey.cashCents=200000;
    data.settings.binderCards=[first,null,base];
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
    assert.deepEqual(save.favorites,[base]);
    assert.deepEqual(save.settings.binderCards,[null,null,base]);
    assert.equal(save.settings.trophyCard,null);
    assert.equal(save.settings.firstReset,4);
    assert.equal(save.journey.cashCents,10000);
    assert.equal(JSON.parse(row.summary).cash,10000);
    assert.equal(JSON.parse(row.details).cash,10000);
    assert.equal(JSON.parse(sql.exec("SELECT summary FROM players WHERE id='guest'").one().summary).cash,10000);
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
    assert.ok(buyReward(save,'sv03'));
    assert.equal(save.journey.cashCents,8722);
    assert.ok(buyReward(save,'base1st'));
    openSummon(save,0);
    sql.exec("UPDATE players SET progress=? WHERE id='account'",JSON.stringify(save));
    run();
    assert.deepEqual(JSON.parse(read().progress),JSON.parse(JSON.stringify(save)));
    assert.deepEqual(guestChanges(sql,'guest'),moves);
  } finally {db.close()}
});

test('every pre-update first edition copy and sealed purchase is removed, even when saved and starred', () => {
  const s=oldGame();
  s.settings.firstReset=2;
  s.settings.binderCards=[base,...setById.base1st.cards.map(c=>c.id)];
  s.favorites=s.settings.binderCards.slice();
  s.summons=[{pack:'base1st',product:'booster',left:10,granted:10}];
  s.session={style:'learn',pack:'base1st'};
  const clean=migrate(s);
  assert.deepEqual(clean.owned,{[base]:copy});
  assert.deepEqual(clean.favorites,[base]);
  assert.deepEqual(clean.settings.binderCards.filter(Boolean),[base]);
  assert.equal(clean.settings.binderCards[0],base);
  assert.equal(clean.session,null);
  assert.deepEqual(clean.summons,[]);
  assert.equal(clean.journey.points,15000);
  assert.equal(clean.journey.cashCents,10000);
  assert.ok(buyPacks(clean,'sv03',7));
  assert.equal(migrate(structuredClone(clean)).journey.cashCents,1054);
});

test('bulk pack purchases charge exact currency, enforce the balance and survive reload', () => {
  for(const id of ['base1st','sv03']) {
    const s=fresh(), item=offer(id), unit=item.cost || item.cashCents;
    const wallet=item.cost?'points':'cashCents';
    const other=item.cost?'cashCents':'points';
    s.journey[wallet]=unit*513+1;
    s.journey[other]=907;
    s.journey.lifetimePoints=s.journey.points;
    const before=structuredClone(s);
    assert.equal(maxPacks(s,item),513);
    for(const n of [-1,0,1.1,'3',null,NaN,Infinity,514,Number.MAX_SAFE_INTEGER]) assert.equal(buyPacks(s,id,n),false);
    assert.equal(buyPacks(s,'red',2),false);
    assert.deepEqual(s,before);
    assert.ok(buyPacks(s,id,3));
    assert.equal(maxPacks(s,item),510);
    assert.equal(buyPacks(s,id,511),false);
    assert.ok(buyPacks(s,id,510));
    assert.equal(s.journey[wallet],1);
    assert.equal(s.journey[other],907);
    const after=migrate(structuredClone(s));
    assert.equal(after.summons.length,1);
    assert.equal(after.summons[0].left,513);
    if (item.cost) assert.equal(after.summons[0].granted,513);
    assert.equal(buyPacks(after,id,1),false);
    after.summons[0].left=999999999;
    after.journey[wallet]=unit*3;
    assert.equal(maxPacks(after,item),1);
    assert.equal(buyPacks(after,id,2),false);
  }
});
