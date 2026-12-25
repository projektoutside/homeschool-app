import test from 'node:test';
import assert from 'node:assert/strict';
import {fresh, openSummon, answer, advance, acceptJob, valid, openSetBox, sealedBoxes} from '../public/Games/BoosterMath/progress.mjs';
import {buyPacks} from '../public/Games/BoosterMath/vault.mjs';
import {currentQuestion} from '../public/Games/BoosterMath/math.mjs';
import {powerSequence, chargePower, crossedOut, newBoard} from '../public/Games/BoosterMath/jobs.mjs';
import {openingPlan, openingBatches, openBatch, recordPulls, newReceipt, highlightPages} from '../public/Games/BoosterMath/fast-open.mjs';
import {setById} from '../public/Games/BoosterMath/library.mjs';

const now = Math.floor(Date.now() / 360000) * 360000;
const playable = hot => {
  const s = fresh();
  s.settings.jobs = newBoard(now);
  const job = s.settings.jobs.offers.find(j => j.hot === hot);
  assert(acceptJob(s, job.id, now));
  return s;
};
test('hidden interactions require one deliberate sequence on one target', () => {
  const tap = powerSequence(), a = {}, b = {};
  assert.deepEqual([tap(a,0),tap(a,100),tap(b,200),tap(b,1200)], [1,2,1,1]);
  assert.deepEqual([2,3,4,5,6].map(i => tap(b,1200 + i * 70)), [2,3,4,5,1]);
  for (const r of [playable(true).session, {style:'practice'}, null]) {
    for (const power of ['shield','split']) assert(!chargePower(r,power,r?.seed));
  }
});
test('regular job powers survive retries but never grant points, answers or items', () => {
  const s = playable(false), r = s.session, q = currentQuestion(r);
  const before = structuredClone(s.journey);
  assert(!chargePower(r,'shield',r.seed + 1));
  assert(!chargePower(r,'other',r.seed));
  for (const power of ['shield','split']) {
    assert(chargePower(r,power,r.seed));
    assert(!chargePower(r,power,r.seed));
  }
  assert(valid(s));
  const hidden = crossedOut(r,q);
  assert.equal(hidden.length,2);
  assert(!hidden.includes(q.answer));
  assert(!answer(s,r.seed,hidden[0]));
  assert.equal(s.attempts,0);
  const wrong = q.options.find(v => v !== q.answer && !hidden.includes(v));
  assert(!answer(s,r.seed,wrong));
  assert.equal(r.misses,1);
  assert.equal(r.jobMistakes,0);
  assert.equal(r.shield,'spent');
  assert(!chargePower(r,'shield',r.seed));
  assert.deepEqual(s.journey,before);
  assert(answer(s,r.seed,q.answer));
  assert.equal(r.first,0);
  advance(s);
  assert(valid(s));
  const next = currentQuestion(r);
  assert.equal(crossedOut(r,next).length,2);
  const decoy = next.options.find(v=>v !== next.answer && !crossedOut(r,next).includes(v));
  assert(!answer(s,r.seed,decoy));
  assert.equal(r.jobMistakes,1);
  assert(valid(s));
  const hot=playable(true);
  hot.session.shield='ready';
  assert(!valid(hot));
});
function randomSequence(){
  let n=777;
  return () => ((n = (Math.imul(1664525,n) + 1013904223) >>> 0) / 4294967296);
}
const stack = (pack,left) => ({pack,product:'booster',left});
test('40 fast openings match 40 single openings including sales, progress, box and odds', () => {
  const fast=fresh();
  fast.settings.autoSellTiers=['common'];
  fast.summons=[stack('sv03',40)];
  fast.settings.wants=[setById.sv03.cards[0].id];
  const single=structuredClone(fast);
  const prices = new Map(setById.sv03.cards.map(c=>[c.id,{low:12,high:12}]));
  const rand=randomSequence();
  for(let i=0;i<40;i++){
    openSummon(single,0,rand,new Set(),prices);
    single.reveal=null;
  }
  const plan=openingPlan(fast);
  assert.equal(plan.count,40);
  const [batch]=openingBatches(plan.rows);
  const pulls=openBatch(fast,batch,prices,[],new Set(),randomSequence());
  assert.deepEqual(fast,single);
  assert(valid(fast));
  const receipt=newReceipt();
  recordPulls(receipt,pulls,prices);
  assert.equal(receipt.packs,40);
  assert.equal(receipt.cards,400);
  assert(receipt.sold>0);
  assert.equal([...receipt.highlights.values()].reduce((n,c)=>n+c.count,0),400);
  assert.throws(()=>openBatch(fast,batch,prices,[],new Set()));
});
test('multi-stack opening excludes ungranted packs, box claims and nonselected stacks', () => {
  const s=fresh();
  s.journey.points=s.journey.lifetimePoints=45000;
  assert(buyPacks(s,'base1st',3));
  s.summons[0].left+=2;
  s.summons.push(stack('sv03',10),stack('sv03',31),stack('sv05',1));
  const plan=openingPlan(s,'open-summon/1');
  assert.equal(plan.count,41);
  assert.equal(openingPlan(s).count,45);
  const batches=[...openingBatches(plan.rows)];
  assert.deepEqual(batches.map(b=>b.length),[40,1]);
  for(const batch of batches) openBatch(s,batch,new Map(),[],new Set());
  assert.equal(s.opened,41);
  assert.equal(openingPlan(s).count,4);
  const [last]=openingBatches(openingPlan(s).rows);
  openBatch(s,last,new Map(),[],new Set());
  assert.equal(s.opened,45);
  assert.equal(openingPlan(s).count,0);
  assert.equal(s.summons[0].left,2);
  assert.equal(s.summons[0].granted,0);
  assert.equal(s.journey.points,0);
  assert(!openSetBox(s,'base1st'));
  assert.deepEqual(sealedBoxes(s),[]);
});
test('unsafe or unpriced openings stop without spending a pack', () => {
  const s=fresh();
  s.summons=[{...stack('sv03',2),master:true}];
  const [batch]=openingBatches(openingPlan(s).rows);
  assert.throws(()=>openBatch(s,batch,null,[],new Set()));
  assert.equal(s.summons[0].left,2);
  s.reveal={phase:'opening'};
  assert.throws(()=>openBatch(s,batch,null,[],new Set()));
  assert.equal(s.summons[0].left,2);
});

test('a complete set opens once, and the 36 restricted boosters count exactly once', () => {
  const s=fresh();
  const id='sv03';
  s.settings.completedSets=[id];
  for (const c of setById[id].cards) s.owned[c.id]={date:'2026-12-23',count:1};
  assert.equal(openingPlan(s).count,0);
  assert(openSetBox(s,id));
  assert.equal(openingPlan(s).count,36);
  const [batch]=openingBatches(openingPlan(s).rows);
  const pulls=openBatch(s,batch,new Map(),[],new Set(),randomSequence());
  assert.equal(pulls.length,36);
  assert(pulls.every(p=>p.pack==='base1st'));
  assert.equal(openingPlan(s).count,0);
  assert(!openSetBox(s,id));
  assert(valid(s));
});
test('highlights group repeats, omit routine pulls and keep valuable ones', () => {
  const receipt=newReceipt();
  const a='base1-99', b='base1-100';
  const prices=new Map([[a,{low:9.99}],[b,{low:10}]]);
  recordPulls(receipt,[{pack:'base1',items:[{id:a},{id:b},{id:b}]}],prices);
  assert.deepEqual([...receipt.picks.get('base1')],[[a,1],[b,2]]);
  assert.equal(receipt.cards,3);
  assert.equal(receipt.highlights.size,1);
  assert.equal(receipt.highlights.get(b).count,2);
});

test('Open All shows one set per page even when every First Edition card is worth more', () => {
  const receipt = newReceipt();
  assert.deepEqual(highlightPages(receipt), []);
  const pulls = ['sv03', 'base1st', 'base1', 'sv03'].map(pack => ({
    pack, items:setById[pack].cards.slice(0, 11).map(c => ({id:c.id})),
  }));
  const prices = new Map(pulls.flatMap(({pack,items}) => items.map(({id}, i) =>
    [id, {low:(pack === 'base1st' ? 1000 : 10) + i}])));
  recordPulls(receipt, pulls, prices);
  assert.deepEqual([...receipt.picks.keys()], ['sv03','base1st','base1']);
  assert.equal(receipt.picks.get('base1st').get('base1-4'), undefined);
  assert.equal(receipt.picks.get('sv03').get(pulls[0].items[0].id),2);
  const pages = highlightPages(receipt);
  assert.deepEqual(pages.map(p => [p.pack, p.items.length]), [
    ['sv03',10], ['sv03',1], ['base1st',10], ['base1st',1], ['base1',10], ['base1',1],
  ]);
  for (const {pack,items} of pages) {
    assert(items.every(i => i.id.startsWith(pack + '-') && i.count === (pack === 'sv03' ? 2 : 1)));
    assert(items.every((item,i) => !i || item.cents <= items[i-1].cents));
  }
  assert.equal(new Set(pages.flatMap(p=>p.items.map(i=>i.id))).size,33);
});
