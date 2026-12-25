import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { fresh, migrate, valid, openSummon } from '../public/Games/BoosterMath/progress.mjs';
import { packStock, validPack, removePack } from '../public/Games/BoosterMath/pack-trades.mjs';
import { buyReward } from '../public/Games/BoosterMath/vault.mjs';
import { upgradeLightning, energyRules } from '../public/Games/BoosterMath/energy.mjs';
import { prepareTrades } from '../workers/booster-league/trades.mjs';
import { startSeason } from '../workers/booster-league/season.mjs';
import { season } from '../public/Games/BoosterMath/season.mjs';
import { playerProfile, saveKey } from '../public/Games/BoosterMath/save-slot.mjs';

test('a returning guest keeps the most recent name and identity without past gameplay or pending trades', () => {
  const old = {alias:'Player One',id:'1'.repeat(32),guest:'a'.repeat(72),version:8};
  const key = saveKey('player-profile');
  assert.equal(key,'booster-math:season-'+season+':player-profile');
  const profiles = new Map([
    ['booster-math:fresh-start-3:player-profile',JSON.stringify({...old,alias:'Original'})],
    ['booster-math:season-'+(season-1)+':player-profile',JSON.stringify({...old,revision:93,pendingTrade:true})],
  ]);
  const prior = Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  try {
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>profiles.get(k)??null}});
    assert.deepEqual(playerProfile(),{...old,revision:0});
    const current = {...old,alias:'New Name',revision:4};
    profiles.set(key,JSON.stringify(current));
    assert.deepEqual(playerProfile(),current);
  } finally {
    if (prior) Object.defineProperty(globalThis,'localStorage',prior);
    else delete globalThis.localStorage;
  }
});

test('every new game starts at $100 and only the initial 500-point unlock adds a personal pack',()=>{
  for(let i=0;i<2;i++){
    const s=fresh(), j=s.journey;
    assert.equal(j.cashCents,10000);
    assert.equal(j.points,0);
    assert.deepEqual(s.summons,[]);
    assert.equal(energyRules(j).capacity,10);
    j.points=j.lifetimePoints=499;
    assert.equal(buyReward(s,'lightning'),false);
    assert.equal(j.points,499);
    assert.deepEqual(s.summons,[]);
    j.points=j.lifetimePoints=500;
    assert.equal(buyReward(s,'lightning'),true);
    assert.equal(j.points,0);
    assert.equal(j.cashCents,10000);
    assert.equal(energyRules(j).capacity,12);
    j.points=2000;
    j.lifetimePoints=3000;
    assert.equal(buyReward(s,'lightning'),false);
    assert.ok(upgradeLightning(j,0));
    const loaded=migrate(structuredClone(s));
    assert.equal(loaded.journey.pikachuPackClaimed,true);
    assert.deepEqual(loaded.summons,[{pack:'base1st',product:'booster',left:1,granted:1}]);
    const id='pack:booster:base1st';
    assert.equal(validPack(id,()=>true),false);
    assert.equal(packStock(loaded,4).has(id),false);
    assert.throws(()=>removePack(loaded,id),/protected/);
    openSummon(loaded,0);
    assert.ok(loaded.reveal.items.every(c=>c.id.startsWith('base1st-')));
    assert.deepEqual(loaded.summons,[]);
    assert.ok(valid(loaded));
  }
});

test('restoring an earlier save in the same game does not award another personal pack or affect purchases',()=>{
  const s=fresh();
  s.journey.points=s.journey.lifetimePoints=15500;
  s.journey.pikachuPackClaimed=true;
  assert.ok(buyReward(s,'lightning'));
  assert.deepEqual(s.summons,[]);
  assert.ok(buyReward(s,'base1st'));
  assert.equal(s.journey.points,0);
  assert.equal(migrate(structuredClone(s)).summons[0].granted,1);
});

test('a full stack cannot charge the player for a missing unlock pack',()=>{
  const s=fresh();
  s.journey.points=s.journey.lifetimePoints=500;
  s.summons=[{pack:'base1st',product:'booster',left:1e9,granted:1e9}];
  const before=structuredClone(s);
  assert.equal(buyReward(s,'lightning'),false);
  assert.deepEqual(s,before);
});

test('season reset preserves both identities, clears all previous play and runs only once',()=>{
  const db=new DatabaseSync(':memory:');
  const sql={exec(q,...args){
    const rows=db.prepare(q).all(...args);
    return {toArray:()=>rows,one:()=>{assert.equal(rows.length,1);return rows[0]}};
  }};
  try {
    db.exec('CREATE TABLE players(id TEXT PRIMARY KEY,owner TEXT,name TEXT,summary TEXT,details TEXT,progress TEXT,version INTEGER)');
    db.exec('CREATE TABLE guest_pack_repairs(player TEXT PRIMARY KEY,status TEXT);CREATE TABLE nudges(id TEXT)');
    prepareTrades(sql);
    db.exec('CREATE TABLE league_repairs(name TEXT PRIMARY KEY)');
    sql.exec('INSERT INTO league_repairs VALUES(?)','season-'+(season-1));
    for(const name of ['Guest','Cloud']){
      const data=JSON.stringify({alias:name,cash:761,points:54000,value:780000,ranked:true,
        trophy:'base1st-4',price:700000,wants:['base1-1'],slots:['base1st-4','base1-3']});
      sql.exec('INSERT INTO players VALUES(?,?,?,?,?,?,7)',name,'owner'+name,name.toLowerCase(),data,data,
        name==='Guest'?null:JSON.stringify({old:'previous game'}));
    }
    db.exec("INSERT INTO trade_mail(id,maker,give,want,filled) VALUES('m','Guest','[]','[]',0); INSERT INTO nudges VALUES('n'); INSERT INTO guest_binders(id,spares) VALUES('Guest','[]');INSERT INTO guest_pack_repairs VALUES('Guest','pending')");
    db.exec('BEGIN');
    startSeason(sql);
    db.exec('COMMIT');
    const rows=sql.exec('SELECT * FROM players').toArray();
    assert.equal(rows.length,2);
    for(const row of rows){
      const p=JSON.parse(row.details);
      assert.equal(p.alias,row.id);
      assert.equal(row.owner,'owner'+p.alias);
      assert.equal(row.name,p.alias.toLowerCase());
      assert.equal(row.version,8);
      assert.equal(p.cash,10000);
      assert.equal(p.points+p.price+p.value,0);
      assert.equal(p.trophy,null);
      assert.deepEqual([...p.wants,...p.slots],[]);
      if(row.id==='Guest')assert.equal(row.progress,null);
      else {
        const save=migrate(JSON.parse(row.progress));
        assert.ok(valid(save));
        assert.equal(save.journey.cashCents,10000);
        assert.deepEqual(save.owned,{});
        assert.deepEqual(save.summons,[]);
      }
    }
    for(const table of ['trade_mail','trades','nudges','guest_pack_repairs','guest_binders'])
      assert.deepEqual(sql.exec('SELECT * FROM '+table).toArray(),[]);
    db.exec("UPDATE players SET version=9;INSERT INTO nudges VALUES('new')");
    startSeason(sql);
    assert.equal(sql.exec('SELECT count(*) AS n FROM players WHERE version=9').one().n,2);
    assert.equal(sql.exec('SELECT id FROM nudges').one().id,'new');
  } finally {db.close()}
});
