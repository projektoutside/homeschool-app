import assert from 'node:assert/strict';
import { fresh, valid, cardCents, openSetBox, sealedBoxes } from '../public/Games/BoosterMath/progress.mjs';
import { setById } from '../public/Games/BoosterMath/library.mjs';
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
  for(const key of [null,guest,maker]) {
    assert.equal((await list(key)).code,401);
    assert.equal((await api('/trades?requested=1',key)).code,401);
    assert.equal((await trade(key,'post',1)).code,401);
  }
  const create=async(key,alias,points,progress)=>api('/me',key,{version:0,progress,
    player:{...blank,alias,points,slots:progress.settings.binderCards}});
  const quiet=await create(maker,'Pine',0,fresh());
  assert.equal((await profile(maker,quiet.id)).code,404);
  const progress=fresh();
  progress.owned[give]={...stack(3),holo:true};
  progress.settings.dexHistory[want]=true;
  for(const id of ['base1-1','base1-2','base1-3','base1-5','base1-6','base1-7']) progress.owned[id]=stack(2);
  progress.owned['base1-1']=stack(1);
  progress.settings.binderCards=[give,'base1-1','base1-3','base1-5','base1-6','base1-7'];
  progress.favorites=['base1-3'];
  progress.settings.trophyCard='base1-5';
  assert.ok(valid(progress));
  const player={...blank,alias:'Pine',points:1,slots:progress.settings.binderCards};
  const saved=await api('/me',maker,{version:1,player,progress});
  assert.equal(saved.code,200);
  const other=fresh();
  other.owned[want]={...stack(5),holo:true};
  other.owned['base1-2']=stack(5);
  other.settings.binderCards=[want];
  const {id:recipient}=await create(b,'Sun 0',10,other);
  assert.equal((await create(c,'Sun 1',10,progress)).code,200);
  const post=(version,extra={})=>trade(maker,'post',version,null,{recipient,prices:[125,35],...extra});
  assert.deepEqual((await profile(maker,recipient)).cards,[[want,4]]);
  assert.equal((await profile(guest,saved.id)).code,401);
  assert.equal((await profile(null,saved.id)).code,401);
  assert.equal((await profile(b,'invalid')).code,400);
  for(const bad of [{recipient:saved.id},{recipient:null},{give:[want]},{want:['__proto__']},{give:['fake']},
    {want:[]},{give:[]},{give},{want},{want:Array(5).fill(want)},{give:Array(5).fill(give)},{value:-1}])
    assert.equal((await post(2,bad)).code,400);
  assert.equal((await post(2,{recipient:(await read(guest)).id})).error,'binder');
  assert.equal((await post(2,{want:['base1-2']})).error,'binder');
  for(const id of ['base1-1','base1-2','base1-3','base1-5','base1-9'])
    assert.equal((await post(2,{give:[give,id]})).error,'protected');
  assert.equal((await post(2,{give:[give,give,give]})).error,'protected');
  assert.equal((await post(1)).error,'conflict');
  assert.equal((await post(2,{prices:[-1,2]})).error,'invalid');
  const posted=await post(2);
  assert.equal(posted.code,200);
  assert.deepEqual(posted.progress.owned[give],{...stack(2),holo:true});
  const {id}= (await list(maker)).mine;
  assert.equal((await post(3)).error,'closed');
  assert.deepEqual(await requested(maker),[]);
  assert.deepEqual(await requested(c),[]);
  assert.deepEqual(await requested(b),[want]);
  assert.deepEqual((await list(c)).offers,[]);
  assert.deepEqual((await list(b)).offers,[{id,give:[give],want:[want],name:'Pine'}]);
  assert.equal((await profile(c,saved.id)).offer,null);
  assert.equal((await profile(c,saved.id)).mine,null);
  assert.equal((await profile(b,saved.id)).offer.id,id);
  assert.equal((await profile(maker,recipient)).mine.id,id);
  const notices=async key=>(await api('/nudges',key)).trades;
  assert.deepEqual(await notices(b),{count:1,first:{name:'Pine',id},reply:null});
  assert.equal((await notices(c)).count,0);
  for(const path of ['/board','/player/'+saved.id,'/player/'+recipient])
    assert.doesNotMatch(JSON.stringify(await api(path)),new RegExp(id+'|recipient|offers|pending'));
  for(const action of ['cancel','collect','return','accept','decline'])
    assert.equal((await trade(maker,action,3,id)).error,'closed');
  for(const action of ['accept','decline','cancel','return','collect'])
    assert.equal((await trade(c,action,1,id)).error,'closed');
  assert.equal((await trade(b,'accept',1,id,{want:['base1-1']})).error,'closed');
  assert.equal((await trade(b,'accept',0,id)).error,'conflict');
  const second=await trade(c,'post',1,null,{recipient});
  assert.equal(second.code,200);
  const pending=(await list(c)).mine;
  const relogged='XiO '+(await session('tester4')).token;
  assert.equal((await notices(relogged)).count,2);
  assert.equal((await trade(relogged,'decline',1,id)).code,200);
  assert.deepEqual((await read(b)).progress,other);
  assert.equal((await trade(b,'accept',1,id)).error,'closed');
  assert.equal((await trade(b,'decline',1,id)).error,'closed');
  assert.equal((await notices(maker)).reply.declined,true);
  assert.deepEqual(await requested(b),[want]);
  assert.equal((await trade(b,'decline',1,pending.id)).code,200);
  assert.deepEqual(await requested(b),[]);
  assert.equal((await trade(maker,'collect',3,id)).error,'closed');
  const returned=await read(maker);
  assert.equal(returned.version,4);
  assert.equal(returned.player.value,325);
  assert.equal(returned.delivery.id,id);
  assert.deepEqual(returned.progress.owned,progress.owned);
  assert.equal((await trade(maker,'return',4,id)).error,'closed');
  assert.equal((await api('/trades',c,{action:'seen',id})).error,'closed');
  assert.equal((await notices(maker)).reply.declined,true);
  assert.equal((await api('/trades',maker,{action:'seen',id})).code,200);
  assert.equal((await notices(maker)).reply,null);
  assert.equal((await profile(maker,recipient)).busy,false);
  assert.deepEqual((await read(maker)).progress,returned.progress);
  console.log('PASS private recipient, login, independent inboxes, no sender cancellation and automatic return on decline');

  const bundle={give:[give,give,'base1-6','base1-7'],want:Array(4).fill(want)};
  const held=await post(4,bundle);
  assert.equal(held.code,200);
  const next=(await list(maker)).mine.id;
  const edit=async (slots,count)=>{
    const body=await read(b);
    body.progress.settings.binderCards=body.player.slots=slots;
    body.progress.owned[want].count=count;
    assert.equal((await api('/me',b,body)).code,200);
  };
  await edit([],5);
  assert.equal((await trade(b,'accept',2,next,bundle)).error,'protected');
  await edit([want],4);
  assert.equal((await trade(b,'accept',3,next,bundle)).error,'protected');
  assert.equal((await list(b)).offers[0].id,next);
  await edit([want],5);
  held.progress.journey.points=held.progress.journey.lifetimePoints=42;
  assert.equal((await api('/me',maker,{version:5,progress:held.progress,player:{...player,value:200,points:42}})).code,200);
  const results=await Promise.all([b,relogged].map(key=>trade(key,'accept',4,next,bundle)));
  assert.deepEqual(results.map(result=>result.code).sort(),[200,409]);
  const swapped=await read(b);
  assert.ok(valid(swapped.progress));
  assert.deepEqual(swapped.progress.owned[want],{...stack(1),holo:true});
  assert.equal(swapped.progress.owned[give].holo,undefined);
  assert.equal((await trade(b,'decline',5,next,bundle)).error,'closed');
  assert.equal((await trade(b,'collect',5,next,bundle)).error,'closed');
  assert.deepEqual(await requested(b),[]);
  assert.equal((await notices(b)).count,0);
  assert.equal((await notices(maker)).reply.declined,false);
  assert.equal((await api('/me',maker,{version:6,progress:held.progress,player})).error,'conflict');
  const result=await read(maker);
  assert.equal(result.version,7);
  assert.equal(result.delivery.version,7);
  assert.deepEqual(result.delivery.cards,bundle.want);
  assert.ok(valid(result.progress));
  assert.equal(result.progress.journey.points,42);
  assert.equal(result.progress.settings.dexHistory[want],undefined);
  assert.equal(result.progress.owned[want].count,4);
  assert.equal(result.progress.owned[give].count,1);
  assert.equal(result.progress.owned[give].holo,true);
  for(const id of bundle.give)
    assert.equal(result.progress.owned[id].count+swapped.progress.owned[id].count,progress.owned[id].count);
  assert.equal((await trade(maker,'collect',7,next,bundle)).error,'closed');
  assert.equal((await list(maker)).mine.delivery.version,7);
  assert.equal((await profile(maker,recipient)).busy,false);
  assert.deepEqual((await read(maker)).progress,result.progress);
  assert.equal((await api('/me',maker,{version:5,player,progress})).error,'conflict');
  assert.equal((await api('/player/'+saved.id)).value,235);
  console.log('PASS Saved Binder, last copy, changed stacks, duplicate accepts, stale writes and automatic four-for-four delivery');
  // Swap the same collector number across editions, completing a different set on each side.
  const stamped = 'base1st-4';
  async function oneShort(key, spare, missing, set) {
    const {version, player} = await read(key);
    const progress = fresh();
    progress.owned[spare] = stack(2);
    progress.settings.binderCards = player.slots = [spare];
    for (const card of setById[set].cards)
      if (card.id !== missing) progress.settings.dexHistory[card.id] = true;
    assert.ok(valid(progress));
    const update = await api('/me',key,{version, player, progress});
    assert.equal(update.code,200);
    return update.version;
  }
  const left = await oneShort(maker,give,stamped,'base1st');
  const right = await oneShort(b,stamped,give,'base1');
  const swap = {give:[give],want:[stamped]};
  assert.equal((await post(left,swap)).code,200);
  assert.deepEqual(await requested(b),[stamped]);
  const receipt = (await list(maker)).mine.id;
  assert.equal((await trade(b,'accept',right,receipt,swap)).code,200);
  assert.equal((await trade(b,'accept',right,receipt,swap)).error,'closed');
  for (const [key,set] of [[maker,'base1st'],[b,'base1']]) {
    const {progress,version,player} = await read(key);
    assert.equal(progress.owned[give].count,1);
    assert.equal(progress.owned[stamped].count,1);
    assert.deepEqual(sealedBoxes(progress),[set]);
    assert.ok(openSetBox(progress,set));
    assert.equal((await api('/me',key,{progress,version,player})).code,200);
    const restored = (await read(key)).progress;
    assert.ok(valid(restored));
    assert.equal(openSetBox(restored,set),false);
    assert.deepEqual(restored.summons,[{pack:'base1st',product:'booster',left:36}]);
  }
  console.log('PASS separate Base Set prints, two completed sets, one box each after retry and reload');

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
  async function confirmAndCheck(f,text) {
    // Measure the message itself. A slow tap or refresh can take several seconds on WebKit.
    const duration=f.evaluate(expected=>new Promise(resolve=>{
      let start;
      const watch=new MutationObserver(()=>{
        const node=document.querySelector('.trade-board [role=status]');
        if(node?.innerText===expected && node.getClientRects().length) start??=performance.now();
        else if(start!==undefined) finish(performance.now()-start);
      });
      const timer=setTimeout(()=>finish(0),15000);
      function finish(ms){clearTimeout(timer);watch.disconnect();resolve(ms)}
      watch.observe(document.querySelector('#league'),{subtree:true,childList:true,characterData:true});
    }),text);
    await press(f,'confirm');
    const status=f.locator('.trade-board [role=status]');
    await status.filter({hasText:text}).waitFor();
    await Promise.all([
      f.page().waitForResponse(r=>/\/trades\?(offset|player)=/.test(r.url()) && r.ok()),
      press(f,'refresh'),
    ]);
    const ms=await duration;
    console.log(engine,text,Math.round(ms)+'ms');
    assert.ok(ms>=4800 && ms<7000,'Expected a five-second confirmation');
    await status.waitFor({state:'hidden'});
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
        s.settings.binderCards=Object.keys(s.owned);
        s.owned['base1-2']={count:3,date:'2026-12-16'}; // Unsaved copies are never selectable.
      });
      const channel=new BroadcastChannel((await import('./save-slot.mjs')).saveKey('changes'));
      channel.postMessage('updated');
      channel.close();
    },id);
    await saved;
    await enter(f);
    await f.getByText('No trade requests yet').waitFor();
    return name;
  }
  const [oneName,twoName]=await Promise.all([seed(a,one,give),seed(b,two,want)]);
  const identity=(f,name)=>f.locator('.league-identity').filter({hasText:name});
  await press(one,'find');
  await identity(one,twoName).tap();
  const viewer=await page({isMobile:false,hasTouch:false,viewport:{width:1440,height:900}});
  const binder=await launch(viewer,tokens[1]);
  await binder.click('[data-act=my-binder]');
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
    assert.deepEqual(await one.locator('.trade-pick').evaluateAll(ns=>ns.map(n=>n.dataset.card)),[want]);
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
    assert.match(await one.locator('.trade-review').innerText(),/on hold until .* replies.*no time limit.*can’t cancel/);
    if(checkLayout) await layout(a,one,'Review');
    assert.deepEqual(await counts(one),[2,2,2,2,1]);
    if(checkLayout) await confirmAndCheck(one,'Request sent! Your offer is on hold.');
    else await press(one,'confirm');
    await one.getByText('Waiting for '+twoName,{exact:true}).waitFor();
    assert.equal(await one.locator('.trade-row.own button').count(),0);
    await two.getByText('Review trade').waitFor();
    assert.deepEqual(await counts(one),[1,1,1,1,1]);
    await glow.waitFor();
    await two.locator('.trade-row [data-requested] trade-signal[data-print="'+want+'"]').waitFor();
    assert.equal(await one.locator('.trade-row.own [data-requested]').count(),0);
    assert.equal(await two.locator('.trade-difference').innerText(),'You get '+difference+' more in card value');
  }
  await post(true);
  const returning=await page();
  const inbox=await launch(returning,tokens[1]);
  await inbox.locator('[data-act=league][data-nudges="1"]').tap();
  await inbox.locator('.trade-entry small').filter({hasText:oneName}).waitFor();
  await inbox.locator('[data-l=trades]').tap();
  await inbox.getByText('From '+oneName,{exact:true}).waitFor();
  await returning.close();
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
  await back(two);
  await two.locator('.trade-entry small').filter({hasText:oneName}).waitFor();
  await shot(b,engine+'TradeInbox');
  await two.locator('[data-l=trades]').tap();
  await press(two,'decline');
  await back(two);
  await two.getByText('Review trade').waitFor();
  await press(two,'decline');
  await confirmAndCheck(two,'Request declined.');
  await one.getByText('Cards returned · 4',{exact:true}).waitFor();
  assert.equal(await one.locator('.trade-row.own button').count(),0);
  await one.waitForFunction(async id=>(await (await import('./store.mjs')).transaction()).state.owned[id].count===2,give);
  assert.deepEqual(await counts(one),[2,2,2,2,1]);
  await shot(a,engine+'AutoReturn');
  await glow.waitFor({state:'detached'});
  assert.equal(await binder.locator(exact).getAttribute('aria-label'),original);
  assert.deepEqual(await counts(two),[0,0,0,0,2]);
  console.log(engine,'PASS private inbox, saved spares, automatic return on decline and protected last copies');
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
  await identity(one,twoName).tap();
  await one.getByText('Cards returned · 4',{exact:true}).waitFor();
  console.log(engine,'PASS player lookup, retry, search, visit, nudge confirmation, badge, cooldown and invitation to the right desk');
  await post(false);
  assert.equal(await two.locator('#league-title').innerText(),oneName);
  assert.equal(await two.locator('.trade-row').count(),1);
  assert.deepEqual(await two.locator('.trade-side>span').allTextContents(),['You give · 1','You get · 4']);
  await layout(b,two,'Offers');
  await press(two,'review');
  // Drop only the successful response. Reloading must not submit the trade again.
  if(engine==='chromium') await b.route('**/trades',async route=>{
    if(route.request().method()!=='POST') return route.continue();
    const response=await route.fetch();
    assert.equal(response.status(),200);
    await route.abort();
  });
  if(engine==='chromium') {
    await press(two,'confirm');
    await two.getByRole('heading',{name:'Check your trade',exact:true}).waitFor();
    await b.unroute('**/trades');
    await Promise.all([
      b.waitForEvent('framenavigated',{predicate:f=>f===two}),
      two.getByText('Reload cards').click(),
    ]);
    await two.waitForSelector('collector-desk');
  } else {
    await confirmAndCheck(two,'Trade complete!');
    await two.getByText('No open request right now').waitFor();
  }
  assert.deepEqual(await counts(two),[1,1,1,1,1]);
  await glow.waitFor({state:'detached'});
  assert.equal(await binder.locator(exact).getAttribute('aria-label'),original);
  await viewer.close();
  console.log(engine,'PASS live exact-print glow, self exclusion, focus, detail, decline and acceptance');
  await one.getByText('Cards received · 1',{exact:true}).waitFor();
  assert.doesNotMatch(await one.locator('.trade-board [role=status]').innerText(),/on hold/);
  assert.equal(await one.locator('.trade-row.own button').count(),0);
  await one.waitForFunction(async id=>(await (await import('./store.mjs')).transaction()).state.owned[id].count===2,want);
  await shot(a,engine+'AutoDelivery');
  await press(one,'refresh');
  assert.deepEqual(await counts(one),[1,1,1,1,2]);
  console.log(engine,'PASS automatic sender delivery with no collection action, confirmations survive refresh');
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
  await restored.getByText('Cards received · 1',{exact:true}).waitFor();
  assert.deepEqual(await counts(restored),[1,1,1,1,2]);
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
  await identity(third,oneName).click();
  await third.click('[data-t=new]');
  await third.getByRole('searchbox').fill('Masquerain');
  await third.click('[data-card="mep-111"]');
  await third.click('[data-t=continue]');
  await third.getByText(/No eligible spares/).waitFor();
  await desktop.keyboard.press('Escape');
  await third.getByText(oneName+'’s Binder').waitFor();
  console.log(engine,'PASS guest gate, search, protected cards, four-for-one, values, decline, auto-delivery, cloud restore, retry, desktop and touch layouts');
}
