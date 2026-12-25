import assert from 'node:assert/strict';
import { fresh, valid, cardCents, openSetBox, sealedBoxes } from '../public/Games/BoosterMath/progress.mjs';
import { setById } from '../public/Games/BoosterMath/library.mjs';
import { buildPriceIndex, cashText } from '../public/Games/BoosterMath/card-market.mjs';
import { readFileSync } from 'node:fs';
import { makePng } from './boosterMath.fixtures.mjs';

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
  const unnamed='Guest '+crypto.randomUUID()+crypto.randomUUID();
  for(const key of [null,unnamed,maker]) {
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
  assert.deepEqual((await profile(guest,saved.id)).cards,[[give,3],['base1-1',1],['base1-6',2],['base1-7',2]]);
  assert.equal((await profile(guest,saved.id)).nudge,null);
  assert.equal((await profile(null,saved.id)).code,401);
  assert.equal((await profile(b,'invalid')).code,400);
  for(const bad of [{recipient:saved.id},{recipient:null},{give:[want]},{want:['__proto__']},{give:['fake']},
    {want:[]},{give:[]},{give},{want},{want:Array(5).fill(want)},{give:Array(5).fill(give)},{value:-1}])
    assert.equal((await post(2,bad)).code,400);
  assert.equal((await post(2,{recipient:(await read(guest)).id})).error,'binder');
  assert.equal((await post(2,{want:['base1-2']})).error,'binder');
  for(const id of ['base1-2','base1-3','base1-5','base1-9'])
    assert.equal((await post(2,{give:[give,id]})).error,'protected');
  assert.equal((await post(2,{give:Array(4).fill(give)})).error,'protected');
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
  assert.deepEqual((await list(b)).offers,[{id,give:[give],want:[want],sender:saved.id,name:'Pine'}]);
  assert.equal((await profile(c,saved.id)).offer,null);
  assert.equal((await profile(c,saved.id)).mine,null);
  assert.equal((await profile(b,saved.id)).offer.id,id);
  assert.equal((await profile(maker,recipient)).mine.id,id);
  const notices=async key=>(await api('/nudges',key)).trades;
  assert.deepEqual(await notices(b),{count:1,first:{name:'Pine',sender:saved.id,id},reply:null});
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
  assert.equal((await notices(maker)).reply.recipient,recipient);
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
  console.log('PASS private recipient, login, independent inboxes, legacy card-only client and automatic return on decline');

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
  await edit([want],3);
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
    assert.equal(openSetBox(progress,set),true);
    assert.equal((await api('/me',key,{progress,version,player})).code,200);
    const restored = (await read(key)).progress;
    assert.ok(valid(restored));
    assert.equal(openSetBox(restored,set),false);
    assert.equal(restored.summons[0].granted,36);
    assert.deepEqual(sealedBoxes(restored),[]);
  }
  console.log('PASS separate Base Set prints, two completed sets, one box each after retry and reload');

  // Keep a wish in the same trading revision as the last copy and its finish.
  async function solo(key,card,missing) {
    const {version,player}=await read(key);
    const progress=fresh();
    progress.owned[card]={...stack(1),holo:true};
    progress.settings.binderCards=player.slots=[null,card];
    progress.settings.wants=player.wants=[missing];
    const invalid={...player,wants:[card],slots:[]};
    assert.equal((await api('/me',key,{version,player:invalid,progress})).code,400);
    const result=await api('/me',key,{version,player,progress});
    assert.equal(result.code,200);
    return result.version;
  }
  const origin=await solo(maker,give,stamped), dest=await solo(b,stamped,give);
  const only=await post(origin,swap);
  assert.equal(only.code,200);
  assert.equal(only.progress.owned[give],undefined);
  assert.equal(only.progress.settings.dexHistory[give],true);
  assert.ok(valid(only.progress));
  assert.deepEqual((await api('/player/'+saved.id)).slots,[null,null]);
  const firstHold=(await list(maker)).mine.id;
  assert.equal((await trade(b,'decline',dest,firstHold,swap)).code,200);
  const back=await read(maker);
  assert.deepEqual(back.progress.owned[give],{...stack(1),holo:true});
  assert.deepEqual(back.player.slots,[null,give]);
  assert.equal((await post(back.version,swap)).code,200);
  assert.equal((await trade(b,'accept',dest,(await list(maker)).mine.id,swap)).code,200);
  for(const [key,sent,got] of [[maker,give,stamped],[b,stamped,give]]) {
    const {progress,player}=await read(key);
    assert.ok(valid(progress));
    assert.equal(progress.owned[sent],undefined);
    assert.equal(progress.owned[got].holo,true);
    assert.deepEqual(progress.settings.binderCards,[null,null]);
    assert.deepEqual(player.slots,progress.settings.binderCards);
    assert.deepEqual(player.wants,[]);
    assert.deepEqual(progress.settings.wants,[]);
  }
  console.log('PASS last holo on hold, restore, exact-print exchange, automatic wish removal and public pockets');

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
  await testGuestTrades({api,session,guest,unnamed,blank,profile,trade,list,requested,read});
}

async function testGuestTrades({api,session,guest,unnamed,blank,profile,trade,list,requested,read}) {
  const alice='Guest '+crypto.randomUUID()+crypto.randomUUID();
  const bob='Guest '+crypto.randomUUID()+crypto.randomUUID();
  const sync=(key,version,alias,card,count=1,receipt)=>api('/me',key,{
    version,player:{...blank,alias,slots:[card],value:200},spares:[[card,count]],receipt
  });
  const legacy=await api('/me',alice,{version:0,player:{...blank,alias:'Guest Sky',slots:[give],value:200}});
  const aId=legacy.id;
  const bId=(await sync(bob,0,'Guest Sun',want)).id;
  assert.deepEqual((await profile(bob,aId)).cards,[]);
  const registered=await sync(alice,legacy.version,'Guest Sky',give);
  assert.equal(registered.id,aId);
  assert.deepEqual((await profile(bob,aId)).cards,[[give,1]]);
  for(const spares of [[[give,5]],[[give,0]],[[give,1],[give,1]],[[want,1]],[[null,1]],['fake']]) {
    assert.equal((await api('/me',alice,{version:registered.version,player:{...blank,alias:'Guest Sky',slots:[give,null]},spares})).code,400);
  }
  assert.deepEqual((await profile(alice,bId)).cards,[[want,1]]);
  assert.deepEqual((await profile(alice,aId)).cards,[]);
  assert.equal((await trade(alice,'post',registered.version,null,{recipient:bId,give:[give,give]})).error,'protected');
  const offer=await trade(alice,'post',registered.version,null,{recipient:bId});
  assert.equal(offer.code,200);
  assert.equal(offer.progress,undefined);
  assert.deepEqual(offer.changes[0].send,[give]);
  assert.deepEqual((await profile(bob,aId)).cards,[]);
  const pending=(await list(bob)).offers[0];
  assert.deepEqual(await requested(bob),[want]);
  assert.equal((await api('/trades?inbox=1',bob)).trades.first.name,'Guest Sky');
  assert.equal((await api('/trades?inbox=1',bob)).trades.first.sender,aId);
  assert.equal(pending.sender,aId);
  assert.deepEqual((await list(guest)).offers,[]);
  assert.equal((await trade(guest,'accept',1,pending.id)).error,'closed');
  assert.equal((await trade(alice,'cancel',offer.version,pending.id)).error,'closed');
  assert.equal((await sync(alice,offer.version,'Guest Sky',give)).error,'conflict');
  const accepted=await trade(bob,'accept',1,pending.id);
  assert.equal(accepted.code,200);
  assert.deepEqual(accepted.changes[0].receive,[give]);
  assert.equal((await trade(bob,'accept',1,pending.id)).error,'closed');
  const delivered=await read(alice);
  assert.equal(delivered.progress,null);
  assert.deepEqual(delivered.changes.map(m=>[m.send,m.receive]),[[[give],[]],[[],[want]]]);
  assert.deepEqual((await read(alice)).changes,delivered.changes);
  assert.equal((await sync(alice,offer.version,'Guest Sky',give,1,offer.changes[0].id)).error,'conflict');
  const synced=await sync(alice,delivered.version,'Guest Sky',give,1,delivered.changes[1].id);
  assert.equal(synced.code,200);
  assert.deepEqual((await read(alice)).changes,[]);
  assert.doesNotMatch(JSON.stringify(await api('/player/'+aId)),/changes|receipt|spares|progress|guest_binders/);
  assert.equal((await read(unnamed)).version,0);
  console.log('PASS guest-only privacy, protected copies, duplicate replies, unacknowledged hold and delivery recovery');

  const xio='XiO '+(await session('tester2')).token;
  const account=await read(xio);
  const xgame=fresh();
  xgame.owned[want]=stack(3);
  xgame.settings.binderCards=[want];
  const paired=await api('/me',xio,{version:account.version,player:{...account.player,slots:[want]},progress:xgame});
  assert.deepEqual((await profile(xio,aId)).cards,[[give,1]]);
  assert.equal((await trade(alice,'post',synced.version,null,{recipient:account.id})).code,200);
  const incoming=(await list(xio)).offers[0];
  assert.equal((await trade(xio,'decline',paired.version,incoming.id)).code,200);
  const returned=await read(alice);
  assert.deepEqual(returned.changes.at(-1).receive,[give]);
  const ack=await sync(alice,returned.version,'Guest Sky',give,1,returned.changes.at(-1).id);
  const reverse={give:[want],want:[give]};
  assert.equal((await trade(xio,'post',paired.version,null,{...reverse,recipient:aId})).code,200);
  const toGuest=(await list(alice)).offers[0];
  const received=await trade(alice,'accept',ack.version,toGuest.id,reverse);
  assert.deepEqual(received.changes[0].receive,[want]);
  assert.equal((await read(xio)).progress.owned[give].count,1);
  assert.equal((await read(xio)).progress.owned[want].count,2);
  assert.equal((await read(alice)).progress,null);
  console.log('PASS guest to XiO decline, XiO to guest acceptance and separate save types');
}

export async function testGuestTradeUI({page,launch,join,shot,url,engine}) {
  const mixed=engine==='webkit';
  // These two prints share one supplied photo but have independent prices and owners.
  const stamped='base1st-4';
  const extras=['base1-6','base1-7','mep-111','base1-9'];
  const prices=buildPriceIndex(JSON.parse(readFileSync(new URL('../public/Games/BoosterMath/market-prices.json',import.meta.url))));
  const a=await page({viewport:{width:mixed?390:393,height:mixed?844:852}});
  const b=await page({isMobile:mixed,viewport:mixed?{width:1024,height:1366}:{width:1440,height:900}});
  assert.notEqual(cardCents(prices,give),cardCents(prices,stamped));
  for(const p of [a,b]) {
    await p.route('**/asset-library.json',r=>r.fulfill({json:{assets:[{id:give,kind:'card',file:'test-base.png'}]}}));
    await p.route('**/test-base.png',r=>r.fulfill({contentType:'image/png',body:makePng(90,126,[37,78,141])}));
  }
  await a.goto(url);
  if(!mixed) await b.goto(url);
  const other=mixed?await launch(b,'tester7'):b;
  const seed=async(p,f,card,guest)=>{
    const name=await join(f);
    const upload=p.waitForResponse(r=>r.url().endsWith('/me') && r.request().method()==='POST' &&
      r.ok() && r.request().postDataJSON().player.slots.includes(card));
    const added=card===give?extras:[];
    await f.evaluate(async ({card,added})=>{
      const {transaction}=await import('./store.mjs');
      await transaction(s=>{
        for(const id of [card,'base1-1','base1-2',...added]) s.owned[id]={count:1,date:'2026-12-22'};
        s.owned[card].holo=true;
        s.favorites=['base1-1'];
        s.settings.binderCards=[card,'base1-1',...added];
      });
      const channel=new BroadcastChannel((await import('./save-slot.mjs')).saveKey('changes'));
      channel.postMessage('updated');
      channel.close();
    },{card,added});
    const body=(await upload).request().postDataJSON();
    if(guest) {
      assert.deepEqual(body.spares,[card,...added].map(id=>[id,1]));
      assert.equal(body.progress,undefined);
      assert.doesNotMatch(JSON.stringify(body),/guest|owned|favorites|base1-2/);
    }
    return name;
  };
  const [first,second]=await Promise.all([seed(a,a,give,true),seed(b,other,stamped,!mixed)]);
  const click=(f,key)=>f.locator('[data-t="'+key+'"]').click();
  async function counts(f,x,y) {
    const deadline=Date.now()+10000;
    for(;;) {
      const actual=await f.evaluate(async ids=>{
        const s=(await (await import('./store.mjs')).transaction()).state;
        return ids.map(id=>s.owned[id]?.count??0);
      },[give,stamped]);
      if(actual[0]===x && actual[1]===y)return;
      if(Date.now()>=deadline)assert.deepEqual(actual,[x,y]);
      await f.waitForTimeout(100);
    }
  }
  async function post(f,target,outgoing,incoming) {
    await f.locator('[data-act=league]').click();
    await f.getByRole('button',{name:'Visit '+target,exact:true}).click();
    await f.getByRole('button',{name:'View '+target+'’s Binder'}).click();
    const price=cashText(cardCents(prices,incoming));
    await f.locator('.guest-pockets [data-price="'+incoming+'"]').filter({hasText:price}).waitFor();
    await f.click('[data-l=inspect][data-i="1"]');
    await f.getByText(/Unavailable for trade/).waitFor();
    assert.ok(await f.locator('[data-l=trade-card]').isDisabled());
    await f.click('[data-l=back]');
    if(incoming===give) {
      assert.equal(await f.locator('.guest-pockets [data-price="mep-111"]').innerText(),'No price');
      await shot(b,engine+'GuestPrices');
    }
    await f.click('[data-l=inspect][data-i="0"]');
    await f.locator('.guest-inspect .guest-price').filter({hasText:price}).waitFor();
    await f.locator('.guest-inspect local-photo[data-id="'+give+'"] img').waitFor();
    assert.equal(await f.locator('.guest-inspect .edition-ribbon').isVisible(),incoming===stamped);
    const trade=f.getByRole('button',{name:'Trade',exact:true});
    await f.getByText(/1 copy available/).waitFor();
    // Protecting a spare changes availability without moving a single public slot.
    if(!mixed && f===a) {
      for(const protect of [true,false]) {
        await other.evaluate(async ({incoming,protect})=>{
          const {transaction}=await import('./store.mjs');
          await transaction(s=>{s.favorites=protect?['base1-1',incoming]:['base1-1']});
          const channel=new BroadcastChannel((await import('./save-slot.mjs')).saveKey('changes'));
          channel.postMessage('updated');
          channel.close();
        },{incoming,protect});
        await f.getByText(protect?/Unavailable for trade/:/1 copy available/).waitFor();
        assert.equal(await trade.isDisabled(),protect);
      }
    }
    await shot(f===a?a:b,engine+'GuestCard'+(f===a?'Phone':'Large'));
    await trade.click();
    await f.getByText('1 of 4 requested · '+price).waitFor();
    assert.ok(await f.locator('[data-card="'+incoming+'"]').isDisabled());
    assert.equal(await f.locator('[data-card="'+incoming+'"] .edition-ribbon').count(),Number(incoming===stamped));
    assert.equal(await f.locator('[data-card="'+incoming+'"] trade-signal').getAttribute('data-print'),incoming);
    assert.equal(await f.locator('.trade-picked button').count(),1);
    assert.equal(await f.locator('[data-card="base1-1"]').count(),0);
    if(incoming===give) {
      await f.click('[data-l=back]');
      await trade.click();
      for(const id of extras.slice(0,3))await f.locator('[data-card="'+id+'"]').click();
      assert.equal(await f.locator('.trade-pick:enabled').count(),0);
      assert.equal(await f.locator('.trade-picked button').count(),4);
      await f.locator('[data-t=remove]').last().click();
      await f.locator('[data-card="mep-111"]').click();
      await f.getByText(/4 of 4 requested/).waitFor();
      await shot(b,engine+'GuestFour');
    }
    await click(f,'continue');
    await f.locator('[data-card="'+outgoing+'"]').click();
    await click(f,'continue');
    await f.getByText(/Cancel anytime/).waitFor();
    await f.locator('.last-copy').filter({hasText:'last copy'}).waitFor();
    await click(f,'confirm');
    await f.getByText('Waiting for '+target).waitFor();
  }
  async function inbox(f,from) {
    await f.locator('[data-piece=league][data-nudges]').waitFor();
    await f.locator('[data-act=league]').click();
    await f.locator('[data-l=trades]').click();
    await f.getByText('From '+from,{exact:true}).waitFor();
  }
  await post(a,second,give,stamped);
  await counts(a,0,0);
  await a.locator('.trade-caption .player-link').click();
  assert.equal(await a.locator('#league-title').innerText(),second);
  await a.click('.guest-book');
  await a.click('[data-l=inspect][data-i="0"]');
  await a.locator('[data-l=trade-card]:enabled').waitFor();
  await inbox(other,first);
  await other.locator('.trade-caption .player-link').click();
  await other.locator('.league-room #league-title').filter({hasText:first}).waitFor();
  await other.click('[data-l=back]');
  await click(other,'decline');
  await counts(a,1,0);
  await counts(other,0,1);
  await other.getByText('Request declined.').waitFor();
  await a.reload();
  await a.waitForSelector('collector-desk');
  await counts(a,1,0);
  assert.ok(await a.evaluate(async()=>{
    const s=(await (await import('./store.mjs')).transaction()).state;
    return s.settings.binderCards[0]==='base1-4' && s.owned['base1-4'].holo;
  }));
  await a.click('[data-act=league]');
  await a.click('[data-l=trades]');
  await a.locator('[data-folder=history]').click();
  await a.getByText('Trade · Declined',{exact:true}).waitFor();
  await a.setViewportSize({width:320,height:568});
  await shot(a,engine+'GuestReturn');
  assert.ok(await a.locator('.trade-feed').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await a.setViewportSize({width:393,height:852});
  await a.click('[data-l=back]');
  await a.click('[data-l=back]');
  await other.click('[data-l=back]');
  await other.click('[data-l=back]');
  await post(other,first,stamped,give);
  await counts(other,0,0);
  await b.goto('about:blank');
  await a.click('[data-act=my-binder]');
  await a.locator('[data-act="card/'+give+'"] .card-face[data-requested]').waitFor();
  await a.click('[data-act=home]:visible');
  await inbox(a,second);
  await click(a,'review');
  await a.locator('.last-copy').filter({hasText:'last copy'}).waitFor();
  await shot(a,engine+'GuestReview');
  // Lose the response after committing the trade. The guest must recover without repeating the swap.
  let submits=0;
  await a.route('**/trades',async route=>{
    if(route.request().postDataJSON()?.action!=='accept') return route.continue();
    submits++;
    if(!mixed) return route.continue();
    const response=await route.fetch();
    assert.equal(response.status(),200);
    await route.abort();
  });
  await click(a,'confirm');
  if(mixed) {
    await a.getByRole('heading',{name:'Check your trade'}).waitFor();
    assert.equal(await a.getByText('Play as guest instead').count(),0);
    await Promise.all([
      a.waitForEvent('framenavigated',{predicate:f=>f===a.mainFrame()}),
      a.getByText('Reload cards').click(),
    ]);
    await a.waitForSelector('collector-desk');
  } else await a.getByText('Trade complete!',{exact:true}).waitFor();
  await counts(a,0,1);
  await a.reload();
  await a.waitForSelector('collector-desk');
  await counts(a,0,1);
  assert.equal(submits,1);
  if(!mixed) await b.goto(url);
  const returned=mixed?await launch(b,'tester7'):b;
  await returned.waitForSelector('collector-desk');
  await counts(returned,1,0);
  for(const [f,expected] of [[a,[0,0,0,1]],[returned,[1,1,1,0]]]) {
    assert.ok(await f.evaluate(async id=>{
      const s=(await (await import('./store.mjs')).transaction()).state;
      return s.settings.binderCards[0]===null && s.settings.dexHistory[id] && s.owned[id==='base1-4'?'base1st-4':'base1-4'].holo;
    },f===a?give:stamped));
    const copies=await f.evaluate(async ids=>{
      const s=(await (await import('./store.mjs')).transaction()).state;
      return ids.map(id=>s.owned[id]?.count??0);
    },extras);
    assert.deepEqual(copies,expected);
  }
  console.log(engine,'PASS',mixed?'guest and XiO with lost acceptance response':'two guests','player links, Binder prices, full card, four-for-one, decline, return, trade glow, offline sender and reload');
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
    const status=f.locator('.trade-board [role=status]');
    async function confirmAndRefresh() {
      await press(f,'confirm');
      await status.filter({hasText:text}).waitFor();
      await Promise.all([
        f.page().waitForResponse(r=>/\/trades\?(offset|player)=/.test(r.url()) && r.ok()),
        press(f,'refresh'),
      ]);
    }
    const [ms]=await Promise.all([duration,confirmAndRefresh()]);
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
  await a.getByText('No trade requests yet').waitFor();
  await a.getByText(/Guest trades stay/).waitFor();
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
  async function player(f,name) {
    await identity(f,name).tap();
    await f.locator('[data-l=wanted]').tap();
  }
  await press(one,'find');
  await player(one,twoName);
  const viewer=await page({isMobile:false,hasTouch:false,viewport:{width:1440,height:900}});
  const binder=await launch(viewer,tokens[1]);
  await binder.click('.season-welcome button');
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
    assert.deepEqual((await one.locator('.trade-pick').evaluateAll(ns=>ns.map(n=>n.dataset.card))).sort(),[want,'ja_S12a-207','ja_S10a-001'].sort());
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
    assert.match(await one.locator('.trade-review').innerText(),/on hold until .* replies.*Cancel anytime/);
    if(checkLayout) await layout(a,one,'Review');
    assert.deepEqual(await counts(one),[2,2,2,2,1]);
    if(checkLayout) await confirmAndCheck(one,'Request sent! Your offer is on hold.');
    else await press(one,'confirm');
    await one.getByText('Waiting for '+twoName,{exact:true}).waitFor();
    assert.equal(await one.locator('.trade-row.own [data-t=review]').innerText(),'Cancel request');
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
  await inbox.click('.season-welcome button');
  await inbox.locator('[data-act=league][data-nudges="1"]').waitFor();
  await inbox.locator('#notice [data-act=visit-player]').filter({hasText:oneName}).tap();
  await inbox.locator('.league-room').waitFor();
  assert.equal(await inbox.locator('#league-title').innerText(),oneName);
  await back(inbox);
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
  await press(two,'review');
  await back(two);
  await two.getByText('Review trade').waitFor();
  await press(two,'decline');
  await two.getByText('Request declined.').waitFor();
  await one.getByText('Cards returned · 4',{exact:true}).waitFor();
  assert.equal(await one.locator('.trade-row.own [data-t]').count(),0);
  await one.waitForFunction(async id=>(await (await import('./store.mjs')).transaction()).state.owned[id].count===2,give);
  assert.deepEqual(await counts(one),[2,2,2,2,1]);
  await shot(a,engine+'AutoReturn');
  await glow.waitFor({state:'detached'});
  assert.equal(await binder.locator(exact).getAttribute('aria-label'),original);
  assert.deepEqual(await counts(two),[0,0,0,0,2]);
  console.log(engine,'PASS private inbox, saved cards, automatic return on decline and protected favorites');
  await back(one);
  await back(one);
  await back(one);
  await back(two);
  await player(two,twoName);
  await two.getByText('No open request right now').waitFor();
  assert.equal(await two.locator('[data-t=nudge]:visible').count(),0);
  await back(two);
  await back(two);
  await two.locator('[data-l=find]').tap();
  await two.locator('.ls-search input').fill(oneName);
  await b.route('**/trades?player=*',route=>route.abort());
  await player(two,oneName);
  await two.getByText(/Could not load trades/).waitFor();
  await b.unroute('**/trades?player=*');
  await press(two,'refresh');
  await two.getByText('No open request right now').waitFor();
  await press(two,'desk');
  await two.locator('.league-room').waitFor();
  assert.equal(await two.locator('#league-title').innerText(),oneName);
  await back(two);
  assert.equal(await two.locator('.ls-search input').inputValue(),oneName);
  await player(two,oneName);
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
  await player(one,twoName);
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
  assert.equal(await one.locator('.trade-row.own [data-t]').count(),0);
  await one.waitForFunction(async id=>(await (await import('./store.mjs')).transaction()).state.owned[id].count===2,want);
  await shot(a,engine+'AutoDelivery');
  await press(one,'refresh');
  assert.deepEqual(await counts(one),[1,1,1,1,2]);
  console.log(engine,'PASS automatic sender delivery with no collection action, confirmations survive refresh');
  await back(one);
  await back(one);
  await back(one);
  await one.waitForSelector('collector-desk');
  const restored=await launch(b,tokens[0]);
  await restored.click('.season-welcome button');
  await restored.waitForSelector('collector-desk');
  assert.deepEqual(await counts(restored),[1,1,1,1,2]);
  await b.route('**/trades*',route=>route.abort());
  await enter(restored);
  await restored.getByText(/Could not load trades/).waitFor();
  await b.unroute('**/trades*');
  await press(restored,'refresh');
  await restored.locator('[data-folder=history]').tap();
  await restored.getByText('Trade · Accepted',{exact:true}).first().waitFor();
  assert.deepEqual(await counts(restored),[1,1,1,1,2]);
  const desktop=await page({isMobile:false,hasTouch:false,viewport:{width:1440,height:900}});
  const third=await launch(desktop,tokens[1]);
  await third.click('.season-welcome button');
  await third.waitForSelector('collector-desk');
  assert.deepEqual(await counts(third),[1,1,1,1,1]);
  await third.click('[data-act=league]');
  await identity(third,oneName).press('Enter');
  await third.locator('[data-l=wanted]').press('Enter');
  await third.getByText('No open request right now').waitFor();
  assert.ok(await third.locator('[data-t=nudge]').isDisabled());
  await desktop.keyboard.press('Escape');
  await third.locator('.guest-book').waitFor();
  await desktop.keyboard.press('Escape');
  await identity(third,oneName).waitFor();
  assert.ok(await identity(third,oneName).evaluate(el=>document.activeElement===el));
  const pauseDesk=phase=>desktop.evaluate(phase=>document.querySelector('iframe').contentWindow.postMessage(
    {type:'LAHS_HOST_LIFECYCLE',phase},location.origin),phase);
  await pauseDesk('pause');
  await third.locator('.ls-live:not(.online)').waitFor();
  await back(restored);
  await player(restored,twoName);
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
  await third.click('[data-l=wanted]');
  await third.click('[data-t=new]');
  await third.getByRole('searchbox').fill('Masquerain');
  await third.click('[data-card="mep-111"]');
  await third.click('[data-t=continue]');
  await third.locator('[data-card="'+want+'"]').click();
  await third.click('[data-t=continue]');
  await third.locator('.last-copy').filter({hasText:'last copy'}).waitFor();
  await desktop.keyboard.press('Escape');
  await third.getByText('Your Saved Binder',{exact:true}).waitFor();
  await desktop.keyboard.press('Escape');
  await third.getByText(oneName+'’s Binder').waitFor();
  console.log(engine,'PASS guest inbox, search, protected cards, four-for-one, values, decline, auto-delivery, cloud restore, retry, desktop and touch layouts');
}
