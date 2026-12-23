import assert from 'node:assert/strict';
import { fresh, valid, cardCents } from '../public/Games/BoosterMath/progress.mjs';
import { buildPriceIndex, cashText } from '../public/Games/BoosterMath/card-market.mjs';
import { readFileSync } from 'node:fs';

const give='base1-4', want='ja_S12a-001';
const stack=count=>({count,date:'2026-12-15'});

export async function testTrades(api,session,guest,blank) {
  const keys=await Promise.all([3,4,5].map(async n=>'XiO '+(await session('tester'+n)).token));
  const [maker,b,c]=keys;
  const list=key=>api('/trades',key);
  const requested=async key=>{
    const {code,...ids}=await api('/trades?requested=1',key);
    assert.equal(code,200);
    return Object.values(ids).sort();
  };
  const read=key=>api('/me',key);
  const profile=(key,id)=>api('/trades?player='+id,key);
  const trade=(key,action,version,id,overrides={})=>
    api('/trades',key,{action,version,id,give:[give],want:[want],value:200,...overrides});
  assert.equal((await list(null)).code,401);
  assert.equal((await list(guest)).code,401);
  assert.equal((await api('/trades?requested=1',guest)).code,401);
  assert.equal((await api('/trades?requested=1')).code,401);
  assert.equal((await list(maker)).code,401);
  assert.equal((await trade(guest,'post',1)).code,401);
  const player={...blank,alias:'Pine'};
  let progress=fresh();
  progress.owned[give]={...stack(2),holo:true};
  progress.settings.dexHistory[want]=true;
  progress.owned['base1-1']=stack(1);
  progress.owned['base1-2']=stack(3);
  progress.owned['base1-3']=stack(3);
  progress.owned['base1-5']=stack(3);
  progress.settings.binderCards=['base1-2'];
  progress.favorites=['base1-3'];
  progress.settings.trophyCard='base1-5';
  assert.ok(valid(progress));
  const saved=await api('/me',maker,{version:0,player,progress});
  assert.equal(saved.code,200);
  assert.equal((await profile(maker,saved.id)).code,404,'Unranked players have no public player view');
  for(const [i,key] of [b,c].entries()) {
    const other=fresh();
    other.owned[want]=stack(2);
    const result=await api('/me',key,{version:0,player:{...player,alias:'Sun '+i,points:10},progress:other});
    assert.equal(result.code,200);
  }
  for(const bad of [{give:[want]},{want:['__proto__']},{give:['fake']},{want:[]},{give:[]},
    {give},{want},{want:Array(5).fill(want)},{give:Array(5).fill(give)},{value:-1},{action:'remove'}])
    assert.equal((await trade(maker,'post',1,null,bad)).code,400);
  for(const id of ['base1-1','base1-2','base1-3','base1-5','base1-6'])
    assert.equal((await trade(maker,'post',1,null,{give:[give,id]})).error,'protected');
  assert.equal((await trade(maker,'post',1,null,{give:[give,give]})).error,'protected');
  assert.equal((await trade(maker,'post',0)).error,'conflict');
  assert.equal((await list(b)).offers.length,0);
  const posted=await trade(maker,'post',1);
  assert.equal(posted.code,200);
  assert.ok(valid(posted.progress));
  assert.deepEqual(posted.progress.owned[give],{...stack(1),holo:true});
  assert.equal((await list(maker)).offers.length,0);
  const {id}= (await list(maker)).mine;
  assert.deepEqual(await requested(maker),[]);
  assert.deepEqual(await requested(b),[want]);
  assert.deepEqual((await list(b)).offers,[{id,give:[give],want:[want],name:'Pine'}]);
  assert.equal((await profile(guest,saved.id)).code,401);
  assert.equal((await profile(null,saved.id)).code,401);
  assert.equal((await profile(b,'invalid')).code,400);
  assert.deepEqual(await profile(b,saved.id),{code:200,id:saved.id,name:'Pine',nudge:'ready',
    offer:{id,give:[give],want:[want],name:'Pine'}});
  assert.equal((await profile(maker,saved.id)).nudge,null);
  assert.equal((await profile(b,(await read(c)).id)).offer,null);
  assert.equal((await trade(maker,'post',2)).error,'closed');
  assert.equal((await trade(maker,'accept',2,id)).error,'closed');
  assert.equal((await trade(b,'cancel',1,id)).error,'closed');
  assert.equal((await trade(maker,'collect',2,id)).error,'closed');
  assert.equal((await trade(b,'accept',1,id,{want:['base1-1']})).error,'closed');
  assert.equal((await trade(b,'accept',0,id)).error,'conflict');
  const canceled=await trade(maker,'cancel',2,id);
  assert.equal((await profile(b,saved.id)).offer,null);
  assert.deepEqual(await requested(b),[]);
  assert.equal(canceled.progress.owned[give].count,2);
  assert.equal((await trade(maker,'cancel',3,id)).error,'closed');
  assert.equal((await trade(b,'accept',1,id)).error,'closed');
  const reopened=await trade(maker,'post',3);
  const next=(await list(maker)).mine.id;
  assert.notEqual(next,id);
  const results=await Promise.all([b,c].map(key=>trade(key,'accept',1,next)));
  assert.deepEqual(results.map(result=>result.code).sort(),[200,409]);
  const winner=results[0].code===200?b:c;
  const loser=winner===b?c:b;
  assert.deepEqual((await read(loser)).progress.owned,{[want]:stack(2)});
  const swapped=await read(winner);
  assert.ok(valid(swapped.progress));
  assert.equal(swapped.progress.owned[want].count,1);
  assert.equal(swapped.progress.owned[give].count,1);
  assert.equal(swapped.progress.owned[give].holo,undefined);
  assert.equal((await trade(winner,'accept',2,next)).error,'closed');
  assert.equal((await trade(winner,'collect',2,next)).error,'closed');
  assert.equal((await list(loser)).offers.length,0);
  assert.equal((await list(maker)).mine.filled,true);
  assert.equal((await profile(loser,saved.id)).offer,null);
  assert.deepEqual(await requested(loser),[]);
  assert.equal((await trade(maker,'cancel',4,next)).error,'closed');
  assert.deepEqual((await read(maker)).progress,reopened.progress);
  // The maker can save unrelated gameplay between acceptance and collection.
  progress=reopened.progress;
  progress.journey.points=progress.journey.lifetimePoints=42;
  assert.equal((await api('/me',maker,{version:4,progress,player:{...player,points:42}})).code,200);
  assert.equal((await trade(maker,'collect',4,next)).error,'conflict');
  const result=await trade(maker,'collect',5,next);
  assert.ok(valid(result.progress));
  assert.equal(result.progress.journey.points,42);
  assert.equal(result.progress.owned[want].count,1);
  assert.equal(result.progress.settings.dexHistory[want],undefined);
  assert.equal(result.progress.owned[give].count,1);
  assert.equal((await trade(maker,'collect',6,next)).error,'closed');
  assert.equal((await list(maker)).mine,null);
  assert.deepEqual((await read(maker)).progress,result.progress);
  assert.equal((await api('/me',maker,{version:5,player,progress})).error,'conflict');
  assert.equal((await api('/player/'+saved.id)).value,200);
  console.log('PASS trade ownership, protected cards, cancellation, stale saves, concurrent acceptance and single collection');

  const bundle={give:[give,give,'base1-6','base1-7'],want:Array(4).fill(want)};
  const inventory=result.progress;
  inventory.owned[give].count=3;
  for(const id of ['base1-6','base1-7']) inventory.owned[id]=stack(2);
  assert.equal((await api('/me',maker,{version:6,progress:inventory,player})).code,200);
  const bundlePosted=await trade(maker,'post',7,null,bundle);
  assert.equal(bundlePosted.code,200);
  const offer=(await list(maker)).mine;
  assert.deepEqual(await requested(loser),[want]);
  assert.deepEqual(offer.give,bundle.give);
  assert.equal((await trade(loser,'accept',1,offer.id,bundle)).error,'protected');
  assert.equal((await trade(loser,'accept',1,offer.id,{...bundle,want:[want]})).error,'closed');
  assert.deepEqual((await read(loser)).progress.owned,{[want]:stack(2)});
  const ready=await read(loser);
  ready.progress.owned[want].count=5;
  assert.equal((await api('/me',loser,ready)).code,200);
  const accepted=await trade(loser,'accept',2,offer.id,bundle);
  assert.ok(valid(accepted.progress));
  assert.deepEqual(accepted.progress.owned[want],stack(1));
  assert.equal(accepted.progress.owned[give].count,2);
  const collected=await trade(maker,'collect',8,offer.id,bundle);
  assert.ok(valid(collected.progress));
  assert.equal(collected.progress.owned[want].count,5);
  for(const id of bundle.give) {
    assert.equal(collected.progress.owned[id].count,1);
    assert.equal(collected.progress.owned[id].count+accepted.progress.owned[id].count,inventory.owned[id].count);
  }
  console.log('PASS four-for-four, duplicate copies, partial inventory rejection and card totals');

  const first={give:[want],want:['base1-6','base1-7']};
  const second={give:[give],want:['base1-6']};
  assert.equal((await trade(maker,'post',9,null,first)).code,200);
  assert.equal((await trade(loser,'post',3,null,second)).code,200);
  assert.deepEqual(await requested(winner),first.want);
  assert.deepEqual(await requested(maker),second.want);
  assert.deepEqual(await requested(loser),first.want);
  const pending=(await list(maker)).mine;
  assert.deepEqual((await profile(winner,saved.id)).offer.want,first.want);
  assert.deepEqual((await profile(winner,(await read(loser)).id)).offer.want,second.want);
  assert.equal((await trade(maker,'cancel',10,pending.id,first)).code,200);
  assert.deepEqual(await requested(winner),second.want);
  console.log('PASS requested prints exclude self, guests, canceled and filled offers and retain other matching requests');
  console.log('PASS player requests isolate open offers by ID and exclude guests, unranked, canceled and filled requests');

  const inbox=key=>api('/nudges',key);
  const nudge=(key,id,action='send',extra={})=>api('/nudges',key,{action,id,...extra});
  const sender=(await read(b)).id, guestId=(await read(guest)).id;
  assert.equal((await inbox(null)).code,401);
  assert.equal((await inbox(guest)).code,401);
  assert.equal((await nudge(guest,saved.id)).code,401);
  assert.equal((await nudge(b,sender)).code,400);
  assert.equal((await nudge(b,guestId)).code,403);
  assert.equal((await profile(b,guestId)).nudge,null);
  assert.equal((await nudge(b,saved.id,'send',{message:'custom'})).code,400);
  assert.equal((await nudge(b,saved.id,'send',{sender:guestId})).code,400);
  const before=await read(maker);
  const replies=await Promise.all([nudge(b,saved.id),nudge(b,saved.id)]);
  assert.deepEqual(replies.map(r=>r.code).sort(),[200,409]);
  assert.equal((await profile(b,saved.id)).nudge,'sent');
  const {items}=await inbox(maker);
  assert.equal(items.length,1);
  assert.deepEqual(items[0],{id:items[0].id,name:'Sun 0',sender});
  assert.deepEqual((await inbox(c)).items,[]);
  assert.deepEqual((await inbox(b)).items,[]);
  assert.doesNotMatch(JSON.stringify(await api('/board')),/nudges|sender|recipient/);
  assert.doesNotMatch(JSON.stringify(await api('/player/'+saved.id)),/nudges|sender|recipient/);
  await nudge(c,items[0].id,'dismiss');
  assert.deepEqual((await inbox(maker)).items,items);
  assert.equal((await nudge(maker,items[0].id,'dismiss')).code,200);
  assert.deepEqual((await inbox(maker)).items,[]);
  assert.equal((await nudge(b,saved.id)).error,'sent');
  assert.deepEqual(await read(maker),before);
  for(const n of [2,6,7]) {
    const key='XiO '+(await session('tester'+n)).token;
    const candidate={...blank,alias:'Invite '+n};
    const joined=await api('/me',key,{version:0,player:candidate,progress:fresh()});
    assert.equal((await nudge(b,joined.id)).code,403);
    assert.equal((await nudge(key,sender)).code,403);
    await api('/me',key,{version:1,player:{...candidate,points:1},progress:fresh()});
    assert.equal((await nudge(b,joined.id)).code,200);
  }
  assert.equal((await nudge(b,(await read(c)).id)).code,200);
  const sixth=await read('XiO '+(await session('tester1')).token);
  assert.equal((await nudge(b,sixth.id)).code,429);
  console.log('PASS private invitations, duplicate sends, eligibility, recipient-only dismissal and hourly cap');
}

export async function testTradeUI({page,launch,join,shot,url,engine}) {
  const offered=[give,'base1-6','base1-7','base1-9'];
  const prices=buildPriceIndex(JSON.parse(readFileSync(new URL('../public/Games/BoosterMath/market-prices.json',import.meta.url))));
  const offeredValue=offered.reduce((n,id)=>n+cardCents(prices,id),0);
  const difference=cashText(offeredValue-cardCents(prices,want));
  const a=await page(), b=await page();
  for(const p of [a,b]) {
    await p.setViewportSize(engine==='webkit'?{width:390,height:844}:{width:393,height:852});
  }
  const press=(f,action)=>f.locator('[data-t="'+action+'"]').tap();
  async function checkConfirmation(f,text) {
    const status=f.locator('.trade-board [role=status]');
    await status.filter({hasText:text}).waitFor();
    await Promise.all([
      f.page().waitForResponse(r=>/\/trades\?(offset|player)=/.test(r.url()) && r.ok()),
      press(f,'refresh'),
    ]);
    // The live trade notice also refreshes the list shortly after the save.
    await f.waitForTimeout(3000);
    assert.equal(await status.innerText(),text);
    assert.ok(await status.isVisible());
    await status.waitFor({state:'hidden',timeout:4000});
  }
  const enter=async f=>{
    await f.locator('[data-act=league]').tap();
    await f.locator('[data-l=trades]').tap();
  };
  const back=f=>f.locator('[data-l=back]').tap();
  const counts=f=>f.evaluate(async()=>{
    const s=(await (await import('./store.mjs')).transaction()).state;
    return ['base1-4','base1-6','base1-7','base1-9','ja_S12a-001'].map(id=>s.owned[id]?.count??0);
  });
  async function layout(p,f,stage) {
    const original=p.viewportSize();
    for(const [width,height] of [[320,568],[393,852],[390,844],[844,390],[1024,1366],[1366,1024],[1440,900]]) {
      await p.setViewportSize({width,height});
      await f.waitForFunction(w=>Math.abs(innerWidth-w)<=1,width);
      await p.waitForTimeout(100);
      const overflow=await f.evaluate(()=>{
        const nodes=document.querySelectorAll('#league,.league-board,.league-list,.league-row,.league-person,.ls-invites,.trade-board,.trade-feed,.trade-review,.trade-row,.trade-pair,.trade-pick,.trade-tools,.trade-basket,.trade-item,.trade-picked');
        return Array.from(nodes).filter(el=>el.scrollWidth>el.clientWidth+2 ||
          (el.matches('.trade-pick,.trade-item') && el.scrollHeight>el.clientHeight+2)).map(el=>el.className);
      });
      assert.deepEqual(overflow,[],engine+' '+stage+' '+width+'x'+height);
      if(stage==='Requested') {
        assert.equal(await f.locator('#grid [data-requested]').count(),1);
        assert.ok(await f.locator('#grid').evaluate(grid=>grid.scrollWidth<=grid.clientWidth+1));
      }
      if(width===original.width || (width===1440 && stage==='Offers') || (width===320 && stage==='Selection') ||
         (width===393 && stage==='Requested')) await shot(p,engine+stage+width);
    }
    await p.setViewportSize(original);
  }
  await a.goto(url);
  await join(a);
  await enter(a);
  await a.getByText('Sign in to trade').waitFor();
  await back(a);
  await a.locator('.league-board').waitFor();
  const tokens=engine==='chromium'?['tester3','tester4']:['tester5','tester6'];
  const one=await launch(a,tokens[0]), two=await launch(b,tokens[1]);
  async function seed(p,f,id) {
    const name=await join(f);
    const saved=p.waitForResponse(r=>r.url().endsWith('/me') && r.request().method()==='POST' &&
      r.status()===200 && r.request().postDataJSON().progress.owned[id]?.count===2);
    await f.evaluate(async card=>{
      const {transaction}=await import('./store.mjs');
      await transaction(s=>{
        s.owned[card]={count:2,date:'2026-12-16'};
        if(card==='base1-4') {
          for(const id of ['base1-6','base1-7','base1-9','mep-111']) s.owned[id]={count:2,date:'2026-12-16'};
          s.owned['ja_S12a-001']={count:1,date:'2026-12-16'};
        } else {
          s.owned[card].holo=true;
          s.owned['ja_S12a-207']={count:1,date:'2026-12-16'};
          s.owned['ja_S10a-001']={count:1,date:'2026-12-16'};
        }
        s.owned['base1-1']={count:3,date:'2026-12-16'};
        s.favorites=['base1-1'];
      });
      const channel=new BroadcastChannel((await import('./save-slot.mjs')).saveKey('changes'));
      channel.postMessage('updated');
      channel.close();
    },id);
    await saved;
    await enter(f);
    await f.getByText('No open trades here yet').waitFor();
    return name;
  }
  const [oneName,twoName]=await Promise.all([seed(a,one,give),seed(b,two,want)]);
  const identity=(f,name)=>f.locator('.league-identity').filter({hasText:name});
  const viewer=await page({isMobile:false,hasTouch:false,viewport:{width:1440,height:900}});
  const binder=await launch(viewer,tokens[1]);
  await binder.click('[data-act=my-binder]');
  await binder.click('[data-act="binder-tab/all"]');
  const exact='[data-act="card/'+want+'"]';
  const glow=binder.locator(exact+' .card-face[data-requested]');
  await binder.locator(exact).waitFor();
  assert.equal(await glow.count(),0);
  const original=await binder.locator(exact).getAttribute('aria-label');
  await binder.locator(exact).focus();
  const before=await binder.locator(exact).boundingBox();
  async function post(checkLayout) {
    await press(one,'new');
    assert.ok(await one.locator('[data-t=continue]').isDisabled());
    await one.getByRole('searchbox').fill('S12a #1');
    await one.locator('[data-card="'+want+'"]').waitFor();
    if(checkLayout) await layout(a,one,'Search');
    await one.locator('[data-card="'+want+'"]').tap();
    await press(one,'continue');
    assert.equal(await one.locator('.trade-pick').count(),5);
    if(checkLayout) {
      await one.locator('[data-card="mep-111"]').tap();
      await one.getByText(/Difference unknown/).waitFor();
      await press(one,'remove');
    }
    for(const id of offered) await one.locator('[data-card="'+id+'"]').tap();
    assert.equal(await one.locator('.trade-pick:enabled').count(),0);
    if(checkLayout) await layout(a,one,'Selection');
    await press(one,'continue');
    await one.locator('.trade-review').waitFor();
    assert.equal(await one.locator('.trade-difference').innerText(),'You give '+difference+' more in card value');
    assert.equal(await one.locator('.trade-side>strong').first().innerText(),cashText(offeredValue));
    if(checkLayout) await layout(a,one,'Review');
    assert.deepEqual(await counts(one),[2,2,2,2,1]);
    await press(one,'confirm');
    await one.getByText('Cancel request',{exact:true}).waitFor();
    if(checkLayout) await checkConfirmation(one,'Request posted! Your offer is on hold.');
    await two.getByText('Review trade').waitFor();
    assert.deepEqual(await counts(one),[1,1,1,1,1]);
    await glow.waitFor();
    await two.locator('.trade-row [data-requested] trade-signal[data-print="'+want+'"]').waitFor();
    assert.equal(await one.locator('.trade-row.own [data-requested]').count(),0);
    assert.equal(await two.locator('.trade-difference').innerText(),'You get '+difference+' more in card value');
  }
  await post(true);
  assert.equal(await binder.locator('#grid [data-requested]').count(),1,'Other numbers and sets with the same name stay dark');
  assert.equal(await glow.getAttribute('data-foil'),'holo');
  assert.match(await glow.evaluate(el=>getComputedStyle(el).boxShadow),/152, 36, 255/);
  assert.match(await binder.locator(exact).getAttribute('aria-label'),/Requested for trade/);
  assert.deepEqual(await binder.locator(exact).boundingBox(),before);
  assert.ok(await binder.locator(exact).evaluate(el=>el===document.activeElement));
  const signal=glow.locator('trade-signal');
  assert.equal(await signal.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
  assert.equal(await signal.evaluate(el=>getComputedStyle(el,'::after').animationName),'none');
  await viewer.emulateMedia({reducedMotion:'no-preference'});
  await binder.waitForFunction(()=>getComputedStyle(document.querySelector('[data-requested] trade-signal'),'::after').animationName==='trade-shimmer');
  await viewer.emulateMedia({reducedMotion:'reduce'});
  const host=phase=>viewer.evaluate(phase=>document.querySelector('iframe').contentWindow.postMessage(
    {type:'LAHS_HOST_LIFECYCLE',phase},location.origin),phase);
  await host('pause');
  await glow.waitFor({state:'detached'});
  await host('resume');
  await glow.waitFor();
  await layout(viewer,binder,'Requested');
  await binder.click(exact);
  await binder.locator('.detail-art .card-face[data-requested]').waitFor();
  await shot(viewer,engine+'RequestedDetail');
  await binder.click('[data-act=binder-return]');
  await glow.waitFor();
  await press(two,'review');
  await press(one,'review');
  await press(one,'confirm');
  await checkConfirmation(one,'Request canceled. Your cards are back.');
  assert.deepEqual(await counts(one),[2,2,2,2,1]);
  await glow.waitFor({state:'detached'});
  assert.equal(await binder.locator(exact).getAttribute('aria-label'),original);
  await press(two,'confirm');
  await two.getByText(/request has changed/).waitFor();
  assert.deepEqual(await counts(two),[0,0,0,0,2]);
  await back(one);
  await back(one);
  await back(two);
  await identity(two,twoName).tap();
  await two.getByText('No open request right now').waitFor();
  assert.equal(await two.locator('[data-t=nudge]:visible').count(),0);
  await back(two);
  await two.locator('[data-l=find]').tap();
  await two.locator('.ls-search input').fill(oneName);
  await b.route('**/trades?player=*',route=>route.abort());
  await identity(two,oneName).tap();
  await two.getByText(/Could not load trades/).waitFor();
  await b.unroute('**/trades?player=*');
  await press(two,'refresh');
  await two.getByText('No open request right now').waitFor();
  await press(two,'desk');
  await two.locator('.league-room').waitFor();
  assert.equal(await two.locator('#league-title').innerText(),oneName);
  await back(two);
  assert.equal(await two.locator('.ls-search input').inputValue(),oneName);
  await identity(two,oneName).tap();
  await press(two,'nudge');
  await two.getByText('Send nudge').waitFor();
  await layout(b,two,'Invite');
  await back(two);
  assert.equal(await one.locator('[data-nudges]').count(),0);
  await b.route('**/nudges',r=>r.request().method()==='POST'?r.abort():r.continue());
  await press(two,'nudge');
  await press(two,'confirm');
  await two.getByText(/Could not confirm the nudge/).waitFor();
  await two.locator('[data-t=nudge]:enabled').waitFor();
  assert.match(await two.locator('.trade-board [role=status]').innerText(),/Could not confirm the nudge/);
  assert.equal(await one.locator('[data-nudges]').count(),0);
  await b.unroute('**/nudges');
  await press(two,'nudge');
  await press(two,'confirm');
  await two.getByText('Nudge sent').waitFor();
  assert.ok(await two.locator('[data-t=nudge]').isDisabled());
  const badge=one.locator('[data-act=league][data-nudges="1"]');
  await badge.waitFor();
  await shot(a,engine+'Badge');
  await badge.tap();
  await one.locator('.ls-invites').getByText(/Check out my cards/).waitFor();
  assert.equal(await one.locator('.ls-invites strong').innerText(),twoName);
  await layout(a,one,'Notice');
  await one.locator('[data-l=invite]').tap();
  await one.locator('.league-room').waitFor();
  assert.equal(await one.locator('#league-title').innerText(),twoName);
  await badge.waitFor({state:'detached'});
  await back(one);
  assert.ok(await one.locator('.ls-invites').isHidden());
  await one.locator('[data-l=trades]').tap();
  await one.getByText('No open trades here yet').waitFor();
  console.log(engine,'PASS player lookup, retry, search, visit, nudge confirmation, badge, cooldown and invitation to the right desk');
  await post(false);
  assert.equal(await two.locator('#league-title').innerText(),oneName);
  assert.equal(await two.locator('.trade-row').count(),1);
  assert.deepEqual(await two.locator('.trade-side>span').allTextContents(),['Looking for · 1','Offering · 4']);
  await layout(b,two,'Offers');
  await press(two,'review');
  // Drop only the successful response. Reloading must not submit the trade again.
  if(engine==='chromium') await b.route('**/trades',async route=>{
    if(route.request().method()!=='POST') return route.continue();
    const response=await route.fetch();
    assert.equal(response.status(),200);
    await route.abort();
  });
  await press(two,'confirm');
  if(engine==='chromium') {
    await two.getByText('Check your trade').waitFor();
    await b.unroute('**/trades');
    await Promise.all([
      b.waitForEvent('framenavigated',{predicate:f=>f===two}),
      two.getByText('Reload cards').click(),
    ]);
    await two.waitForSelector('collector-desk');
  } else {
    await checkConfirmation(two,'Trade complete!');
    await two.getByText('No open request right now').waitFor();
  }
  assert.deepEqual(await counts(two),[1,1,1,1,1]);
  await glow.waitFor({state:'detached'});
  assert.equal(await binder.locator(exact).getAttribute('aria-label'),original);
  await viewer.close();
  console.log(engine,'PASS live exact-print glow, self exclusion, focus, detail, cancellation and acceptance');
  await one.getByText('Collect cards',{exact:true}).waitFor();
  await press(one,'review');
  await press(one,'confirm');
  await checkConfirmation(one,'Cards collected!');
  console.log(engine,'PASS trade confirmations survive refresh and clear after reading');
  assert.deepEqual(await counts(one),[1,1,1,1,2]);
  await back(one);
  await back(one);
  await one.waitForSelector('collector-desk');
  const restored=await launch(b,tokens[0]);
  await restored.waitForSelector('collector-desk');
  assert.deepEqual(await counts(restored),[1,1,1,1,2]);
  await b.route('**/trades*',route=>route.abort());
  await enter(restored);
  await restored.getByText(/Could not load trades/).waitFor();
  await b.unroute('**/trades*');
  await press(restored,'refresh');
  await restored.getByText('No open trades here yet').waitFor();
  const desktop=await page({isMobile:false,hasTouch:false,viewport:{width:1440,height:900}});
  const third=await launch(desktop,tokens[1]);
  await third.waitForSelector('collector-desk');
  assert.deepEqual(await counts(third),[1,1,1,1,1]);
  await third.click('[data-act=league]');
  await identity(third,oneName).press('Enter');
  await third.getByText('No open request right now').waitFor();
  assert.ok(await third.locator('[data-t=nudge]').isDisabled());
  await desktop.keyboard.press('Escape');
  assert.ok(await identity(third,oneName).evaluate(el=>document.activeElement===el));
  const pauseDesk=phase=>desktop.evaluate(phase=>document.querySelector('iframe').contentWindow.postMessage(
    {type:'LAHS_HOST_LIFECYCLE',phase},location.origin),phase);
  await pauseDesk('pause');
  await third.locator('.ls-live:not(.online)').waitFor();
  await back(restored);
  await identity(restored,twoName).tap();
  await press(restored,'nudge');
  await press(restored,'confirm');
  await restored.getByText('Nudge sent').waitFor();
  assert.ok(await third.locator('.ls-invites').isHidden());
  await pauseDesk('resume');
  await third.locator('[data-l=dismiss]').click();
  await third.locator('.ls-invites').waitFor({state:'hidden'});
  assert.equal(await third.locator('.league-room').count(),0);
  console.log(engine,'PASS keyboard navigation, four-for-one from player view, reloaded cooldown, delivery on resume and dismissal');
  await third.click('[data-l=trades]');
  await third.click('[data-t=new]');
  await third.getByRole('searchbox').fill('Charizard #4');
  await third.click('[data-card="base1-4"]');
  await third.click('[data-t=continue]');
  await third.getByText(/No eligible spares/).waitFor();
  await desktop.keyboard.press('Escape');
  await third.getByText('What do you want?').waitFor();
  console.log(engine,'PASS guest gate, search, protected cards, four-for-one, values, cancel, stale accept, collect, cloud restore, retry, desktop and touch layouts');
}
