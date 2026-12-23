import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cardStandings } from '../public/Games/BoosterMath/standings.mjs';
import { drawPolicy, dealPack } from '../workers/booster-league/draw.mjs';
import { packIndex } from './boosterMath.packIndex.mjs';
import { packPools, drawPrints } from '../public/Games/BoosterMath/pack-odds.mjs';
import { setById } from '../public/Games/BoosterMath/library.mjs';
import { fresh, openSummon, migrate } from '../public/Games/BoosterMath/progress.mjs';
import { checkGoals, creditPoints } from '../public/Games/BoosterMath/vault.mjs';

const board = values => values.map((value,id) => ({id, alias:'Player ' + id, value, cash:id, points:id*99}));
const seed = n => () => ((n = (Math.imul(n,1664525)+1013904223) >>> 0) / 4294967296);

test('value ties, arrivals, falling behind, taking first and returning to first need no stored rank', () => {
  const players = board([600, 1000, 600, 0]);
  const ranks = () => cardStandings(players).map(({p,rank}) => [p.id,rank]);
  const policy = index => drawPolicy(players,players[index].value);
  assert.deepEqual(ranks(),[[1,1],[0,2],[2,2],[3,4]]);
  assert.equal(policy(1),null);
  assert.deepEqual(policy(0),policy(2));
  const before = policy(0).chance;
  players.push({alias:'New',id:4,value:1500});
  assert.ok(policy(0).chance > before && policy(1).chance > 0);
  assert.equal(policy(4),null);
  players[1].value=1500;
  assert.equal(policy(1),null);
  assert.equal(policy(4),null);
  assert.deepEqual(ranks().map(r => r[1]), [1,1,3,3,5]);
  players[4].value=300;
  assert.equal(policy(1),null);
  assert.ok(policy(4).chance > policy(0).chance);
  players[1].value=1000; // Restore the original gap and vary only the board size.
  assert.ok(policy(0).chance < before);
  assert.equal(drawPolicy(board([0,0]),0),null);
  assert.equal(drawPolicy(board([500]),500),null);
});

test('a larger deficit raises the chance gradually while each board stays bounded', () => {
  for (const size of [2, 4, 20, 250]) {
    const players=board(Array.from({length:size},(_,i)=>(size-i)*100));
    let last=0;
    for (const p of players.slice(1)) {
      const {chance}=drawPolicy(players,p.value);
      assert.ok(chance > last && chance < .10);
      last=chance;
    }
    assert.ok(drawPolicy(players,players[1].value).chance <= .02);
  }
  const cap=value=>drawPolicy(board([15000,value]),value).maxCents;
  assert.deepEqual([0,1000,5500,14000].map(cap),[250,350,800,350]);
});

test('Worker catalog matches the game and standard rolls stay identical for every pack', () => {
  const index=packIndex();
  assert.deepEqual(JSON.parse(readFileSync(new URL('../workers/booster-league/pack-index.json', import.meta.url))),index);
  for (const pack of Object.keys(index)) {
    const profile=packPools(setById[pack]);
    for (const size of [5,10]) for(let i=0;i<50;i++)
      assert.deepEqual(dealPack(pack,size,null,seed(i)), drawPrints(profile,size,seed(i),new Set()),pack);
  }
});

test('optional upgrades stay inside their set, protect hits and never inject jackpot cards', () => {
  for (const [pack,{groups}] of Object.entries(packIndex())) {
    const cards=new Map();
    for(const [group,rows] of Object.entries(groups))
      for(const [n,cents] of rows)cards.set(pack+'-'+n,{group,cents});
    for(const size of [5,10]) {
      let changed=0;
      for(let i=0;i<150;i++) {
        const base=dealPack(pack,size,null,seed(i));
        const dealt=dealPack(pack,size,{chance:1,maxCents:250},seed(i));
        const swaps=dealt.filter((id,k)=>id!==base[k]);
        assert.equal(new Set(dealt).size,size);
        assert.ok(swaps.length<=1);
        if(!swaps.length)continue;
        const id=swaps[0], old=cards.get(base[dealt.indexOf(id)]), hit=cards.get(id);
        assert.ok(['common','uncommon','rare'].includes(old.group));
        assert.ok(['double','vmax','illustration','ultra'].includes(hit.group));
        assert.ok(hit.cents>old.cents && hit.cents>=50 && hit.cents<=250);
        changed++;
      }
      if (pack === 'base1st') assert.equal(changed, 0, 'no modern upgrades in the classic pool');
      else assert.ok(changed>0,pack);
    }
  }
});

test('invalid deals use the original draw and cannot take a second pack or alter a saved reveal', () => {
  const open=deal=>{
    const s=fresh();
    s.summons=[{product:'booster',pack:'sv03',left:1}];
    openSummon(s,0,seed(1),new Set(),undefined,deal);
    return s;
  };
  const base=open();
  for (const bad of [[], ['sv03-001'], Array(10).fill('sv03-001'), dealPack('sv02',10,null)]) {
    const s=open(bad);
    assert.deepEqual(s.reveal,base.reveal);
    const saved=migrate(structuredClone(s));
    openSummon(saved,0,seed(10));
    assert.deepEqual(saved.reveal,s.reveal);
    assert.equal(saved.summons.length,0);
  }
});

test('Night flight stays available at 900 lifetime points independent of spending', () => {
  const s=fresh();
  creditPoints(s.journey,899);
  checkGoals(s);
  assert.ok(!s.journey.items.includes('night'));
  s.journey.points=0;
  creditPoints(s.journey,1);
  checkGoals(s);
  assert.ok(s.journey.items.includes('night'));
  assert.equal(s.journey.points,1);
});
