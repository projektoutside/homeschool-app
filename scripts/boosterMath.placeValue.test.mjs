import test from 'node:test';
import assert from 'node:assert/strict';
import {question, currentQuestion, placeValueChoices} from '../public/Games/BoosterMath/math.mjs';
import {scoreRun} from '../public/Games/BoosterMath/sprint.mjs';
import {buyEnergy, energyRules, energyStatus, unlockLightning, validEnergy} from '../public/Games/BoosterMath/energy.mjs';
import {fresh} from '../public/Games/BoosterMath/progress.mjs';

function check(answer, choices) {
  assert.equal(choices.length,4);
  assert.equal(new Set(choices).size,4);
  assert.ok(choices.every(n=>Number.isSafeInteger(n) && n>=0));
  assert.ok(choices.includes(answer));
  assert.ok(choices.filter(n=>n%10===answer%10).length>=(answer>=30?4:2));
}
test('Multi-digit lessons and timed rounds always have a matching last digit',()=>{
  for (const mode of ['add','sub','mul','div','pattern','mixed','missing']) {
    for(let n=1;n<=600;n++){
      const seed=Math.imul(n,0x9e3779b9)>>>0;
      const q=question(mode,n%5,seed);
      if(/\d{2}/.test(q.expression)||Number(q.answer)>=10)check(Number(q.answer),q.options.map(Number));
      if(['add','sub','mul','div'].includes(mode)){
        const {next:r}=scoreRun({mode,depth:n%3,seed,answers:[],style:'timed'});
        if(Math.max(r.a,r.b,r.answer)>=10)check(r.answer,r.choices);
      }
    }
  }
  const options=placeValueChoices([615,616,617,618],616,()=>0);
  assert.equal(options[1],616);
  check(616,options);
});
test('An older partially attempted question keeps the previously missed choice',()=>{
  const round={mode:'add',depth:4,seed:781234};
  const q=currentQuestion(round);
  assert.ok(Number(q.answer)>30);
  round.tried=[String(Number(q.answer)-1)];
  const old=currentQuestion(round);
  assert.ok(old.options.includes(round.tried[0]));
  assert.equal(old.options.indexOf(old.answer),q.options.indexOf(q.answer));
  assert.deepEqual(currentQuestion({...round,tried:[]}),q);
});
test('Paid refills respect capacity, cooldown progress, affordability and a natural refill during checkout',()=>{
  const now=10_000_000;
  for(const upgraded of [false,true]){
    const j=fresh().journey;
    if(upgraded){unlockLightning(j,now);j.lightning.level=3}
    const {capacity,interval}=energyRules(j);
    j.points=1200;
    assert.equal(buyEnergy(j,'full',now),false);
    j.energy={bolts:0,since:now-interval-17000};
    assert.equal(buyEnergy(j,'invalid',now),false);
    assert.equal(buyEnergy(j,'one',now),true);
    assert.deepEqual(energyStatus(j,now),{bolts:2,wait:interval-17000});
    assert.equal(j.points,1000);
    assert.equal(buyEnergy(j,'full',now),true);
    assert.equal(j.points,0);
    assert.deepEqual(energyStatus(j,now),{bolts:capacity,wait:0});
    assert.ok(validEnergy(j));
    j.energy={bolts:capacity-1,since:now-interval+1};
    j.points=199;
    assert.equal(buyEnergy(j,'one',now),false);
    assert.equal(buyEnergy(j,'full',now),false);
    j.points=1000;
    assert.equal(buyEnergy(j,'full',now+1),false);
    assert.equal(j.points,1000);
    assert.equal(buyEnergy(j,'one',now),true);
    assert.equal(j.energy,undefined);
    assert.equal(j.points,800);
  }
});
