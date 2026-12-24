import assert from 'node:assert/strict';
import { fresh, valid } from '../public/Games/BoosterMath/progress.mjs';

const booster='pack:booster:sv03', practice='pack:practice:sv03';
const master='pack:master:30th', first='pack:booster:base1st', card='base1-1';

export async function testPackTrades(api,session,blank) {
  const request=(path,key,body)=>api(path,key,body,{Accept:'application/json; packs=1'});
  const guest=()=> 'Guest '+crypto.randomUUID()+crypto.randomUUID();
  const alice=guest(),bob=guest(),third=guest();
  const sync=(key,alias,version,packs,receipt)=>request('/me',key,{version,packs,receipt,
    player:{...blank,alias,points:8},spares:[]});
  const trade=(key,action,version,offer)=>request('/trades',key,{action,version,value:0,...offer});
  const list=async key=>(await request('/trades',key)).offers;
  const read=key=>request('/me',key);
  const profile=(key,id)=>request('/trades?player='+id,key);
  const old=await api('/me',third,{version:0,player:{...blank,alias:'Old client',points:8},spares:[]});
  const stock=[[booster,4],[practice,1],[master,1]];
  for(const bad of [[[master,5]],[[booster,-1]],[[master,1],[master,1]],[[card,1]],
    [['pack:practice:base1st',1]],[['pack:master:sv03',1]],[['pack:booster:unknown',1]],[[booster+':x',1]]])
    assert.equal((await sync(alice,'Gift A',0,bad)).code,400);
  const a=await sync(alice,'Gift A',0,stock);
  const b=await sync(bob,'Gift B',0,[]);
  assert.deepEqual((await profile(bob,a.id)).packs,stock);
  assert.deepEqual((await profile(bob,a.id)).cards,[]);
  assert.equal((await api('/trades?player='+a.id,bob)).packs,undefined);
  assert.doesNotMatch(JSON.stringify(await api('/player/'+a.id)),/pack:/);
  const gift={give:[booster,booster,master,practice],want:[],recipient:b.id};
  assert.equal((await trade(alice,'post',1,{...gift,recipient:old.id})).error,'binder');
  for(const give of [[booster,card],[...gift.give,booster],[],['pack:master:sv03'],['pack:booster:x']])
    assert.equal((await trade(alice,'post',1,{...gift,give})).code,400);
  assert.equal((await trade(alice,'post',1,{...gift,give:[master,master]})).error,'protected');
  assert.equal((await trade(alice,'post',1,{...gift,prices:[0,100]})).code,400);
  assert.equal((await trade(alice,'post',1,gift)).code,200);
  assert.deepEqual((await profile(bob,a.id)).packs,[[booster,2]]);
  assert.equal((await request('/trades?inbox=1',bob)).trades.first.gift,true);
  assert.deepEqual((await api('/trades',bob)).offers,[]);
  assert.equal((await api('/me',alice)).error,'update');
  const [offer]=await list(bob);
  assert.equal((await trade(third,'accept',1,offer)).error,'closed');
  assert.equal((await trade(bob,'accept',1,{...offer,give:[master]})).error,'closed');
  const races=await Promise.all([1,2].map(()=>trade(bob,'accept',1,offer)));
  assert.deepEqual(races.map(r=>r.code).sort(),[200,409]);
  const received=(await read(bob)).changes;
  assert.equal(received.length,1);
  assert.deepEqual(received[0].receive,gift.give);
  assert.deepEqual(received[0].send,[]);
  const held=await read(alice);
  assert.deepEqual(held.changes.map(m=>[m.send,m.receive]),[[gift.give,[]],[[],[]]]);
  const left=[[booster,2]];
  assert.equal((await sync(alice,'Gift A',held.version,left)).error,'conflict');
  const ack=await sync(alice,'Gift A',held.version,left,held.changes.at(-1).id);
  const single={...gift,give:[booster]};
  const pending=await trade(alice,'post',ack.version,single);
  const [unclaimed]=await list(bob);
  const saved=await sync(alice,'Gift A',pending.version,[[booster,1]],pending.changes[0].id);
  const back=await trade(alice,'cancel',saved.version,unclaimed);
  assert.deepEqual(back.changes[0].receive,[booster]);
  assert.equal((await trade(bob,'accept',2,unclaimed)).error,'closed');
  console.log('PASS gift limits, private stock, legacy clients, hold, simultaneous collection, recovery and withdrawal');

  const xio='XiO '+(await session('tester2')).token;
  const account=await read(xio);
  const progress=fresh();
  progress.summons=[{pack:'base1st',product:'booster',left:3,paid:1}];
  progress.owned[card]={count:1,date:'2026-12-24'};
  progress.settings.binderCards=[card];
  const updated=await request('/me',xio,{version:account.version,player:{...account.player,slots:[card],value:0},progress});
  assert.deepEqual((await profile(alice,account.id)).packs,[[first,1]]);
  const bobSave=await sync(bob,'Gift B',2,stock,received[0].id);
  const mixed={give:[first,card],want:[practice,master],recipient:b.id};
  assert.equal((await trade(xio,'post',updated.version,{...mixed,give:[first,first]})).error,'protected');
  const post=await trade(xio,'post',updated.version,mixed);
  assert.equal(post.progress.summons[0].paid,0);
  assert.deepEqual(post.progress.owned,{});
  assert.deepEqual((await profile(bob,account.id)).packs,[]);
  assert.deepEqual(Object.keys(await request('/trades?requested=1',bob)),['code']);
  const [swap]=await list(bob);
  assert.equal((await trade(xio,'cancel',post.version,swap)).error,'closed');
  const changed=await sync(bob,'Gift B',bobSave.version,[[practice,1]]);
  assert.equal((await trade(bob,'accept',changed.version,swap)).error,'protected');
  assert.equal((await trade(bob,'decline',changed.version,swap)).code,200);
  const restored=await read(xio);
  assert.deepEqual(restored.progress.summons,progress.summons);
  assert.deepEqual(restored.progress.owned,progress.owned);
  const resume=await sync(bob,'Gift B',changed.version,stock);
  assert.equal((await trade(xio,'post',restored.version,mixed)).code,200);
  assert.equal((await trade(bob,'accept',resume.version,(await list(bob))[0])).code,200);
  const delivered=await read(xio);
  assert.ok(valid(delivered.progress));
  assert.deepEqual(delivered.progress.packs,[{id:'sv03',xp:0}]);
  assert.deepEqual(delivered.progress.summons[1],{product:'booster',pack:'30th',left:1,master:true});
  assert.equal(delivered.progress.summons[0].paid,0);
  assert.equal(delivered.player.value,0);
  console.log('PASS mixed card and pack trade, paid-only stock, stale packs, decline, offline XiO delivery and Master Ball');
}

export async function testPackUI({page,launch,join,shot,url,engine}) {
  const signed=engine==='webkit';
  const a=await page({viewport:signed?{width:390,height:844}:{width:393,height:852}});
  const b=await page({isMobile:signed,viewport:signed?{width:1024,height:1366}:{width:1440,height:900}});
  const openB=async()=>signed?launch(b,'tester7'):(await b.goto(url),b);
  const press=(f,t)=>f.locator('[data-t="'+t+'"]').tap();
  const pick=(f,id)=>f.locator('.trade-pick[data-card="'+id+'"]').tap();
  async function seed(p,f,sender) {
    const name=await join(f);
    const sync=p.waitForResponse(r=>r.url().endsWith('/me') && r.ok() && r.request().method()==='POST' &&
      r.request().postDataJSON().player.points===23);
    await f.evaluate(async sender=>{
      const {transaction}=await import('./store.mjs');
      await transaction(s=>{
        s.journey.points=s.journey.lifetimePoints=23;
        if(sender) {
          s.summons=[{product:'booster',pack:'sv03',left:5},{product:'booster',pack:'30th',left:1,master:true}];
          s.packs=[{id:'sv03',xp:0}];
        } else {
          s.summons=[{product:'booster',pack:'base1st',left:2,paid:1}];
          s.owned['base1-1']={count:1,date:'2026-12-24'};
          s.settings.binderCards=['base1-1'];
        }
      });
      const channel=new BroadcastChannel((await import('./save-slot.mjs')).saveKey('changes'));
      channel.postMessage('updated');
      channel.close();
    },sender);
    await sync;
    return name;
  }
  async function visit(f,name) {
    await f.locator('[data-act=league]').tap();
    await f.getByRole('button',{name:'Visit '+name,exact:true}).tap();
    await f.getByRole('button',{name:'Trades & gifts'}).tap();
    await f.locator('[data-t=gift]').waitFor();
  }
  async function stock(f) {
    return f.evaluate(async()=>{
      const s=(await (await import('./store.mjs')).transaction()).state;
      const {packStock}=await import('./pack-trades.mjs');
      return {...Object.fromEntries(packStock(s,99)),cards:Object.keys(s.owned).length,points:s.journey.points};
    });
  }
  async function layout(stage) {
    const original=a.viewportSize();
    for(const [width,height] of [[320,568],[844,390],[original.width,original.height]]) {
      await a.setViewportSize({width,height});
      await a.waitForFunction(width=>Math.abs(width-innerWidth)<2,width);
      await a.waitForTimeout(120);
      const overflow=await a.evaluate(()=>Array.from(document.querySelectorAll(
        '#league,.trade-board,.trade-actions,.trade-picker,.trade-feed,.trade-pair,.trade-item,.trade-review,.trade-basket,.trade-picked,.trade-pick'
      )).filter(el=>el.scrollWidth>el.clientWidth+2).map(el=>el.className));
      assert.deepEqual(overflow,[],engine+' '+stage+' '+width);
      if(width===original.width || width===320)await shot(a,engine+stage+width);
    }
  }
  await a.goto(url);
  let other=await openB();
  const [one,two]=await Promise.all([seed(a,a,true),seed(b,other,false)]);
  await visit(a,two);
  await shot(a,engine+'Sharing');
  await press(a,'gift');
  assert.equal(await a.locator('[data-t=continue]').isDisabled(),true);
  await pick(a,booster);
  await pick(a,booster);
  await pick(a,master);
  await pick(a,practice);
  assert.equal(await a.locator('.trade-pick:enabled').count(),0);
  await a.locator('[data-t=remove]').last().tap();
  await pick(a,practice);
  await layout('GiftPicker');
  await press(a,'continue');
  await a.getByText('Nothing owed in return.').waitFor();
  await layout('GiftReview');
  await press(a,'confirm');
  await a.getByText('Gift for '+two,{exact:true}).waitFor();
  assert.deepEqual(await stock(a),{[booster]:3,cards:0,points:23});
  await other.locator('[data-piece=league][data-nudges]').waitFor();
  await other.locator('[data-act=league]').tap();
  await other.getByText('Gift from '+one,{exact:true}).waitFor();
  await other.locator('[data-l=trades]').tap();
  await other.getByRole('button',{name:'View gift'}).waitFor();
  await shot(b,engine+'GiftInbox');
  await press(other,'review');
  await other.locator('[data-t=confirm]').filter({hasText:'Collect gift'}).tap();
  await other.getByText(/Gift collected!/).waitFor();
  assert.deepEqual(await stock(other),{[booster]:2,[first]:1,[practice]:1,[master]:1,cards:1,points:23});
  await a.getByText(two+' collected your gift',{exact:true}).waitFor();
  await a.reload();
  await a.waitForSelector('collector-desk');
  await other.locator('[data-l=back]').tap();
  await other.locator('[data-l=back]').tap();
  await visit(other,one);
  await press(other,'packs');
  await pick(other,booster);
  await press(other,'continue');
  await pick(other,first);
  await press(other,'show-cards');
  await pick(other,card);
  await press(other,'continue');
  await other.locator('.last-copy').waitFor();
  assert.equal(await other.locator('.trade-difference').count(),0);
  await shot(b,engine+'PackSwap');
  await press(other,'confirm');
  await other.getByText('Waiting for '+one).waitFor();
  assert.deepEqual(await stock(other),{[booster]:2,[practice]:1,[master]:1,cards:0,points:23});
  await b.goto('about:blank');
  await a.locator('[data-piece=league][data-nudges]').waitFor();
  await a.locator('[data-act=league]').tap();
  await a.locator('[data-l=trades]').tap();
  await press(a,'review');
  await layout('PackReview');
  await press(a,'confirm');
  await a.getByText(/Trade complete!/).waitFor();
  assert.deepEqual(await stock(a),{[booster]:2,[first]:1,cards:1,points:23});
  other=await openB();
  await other.waitForSelector('collector-desk');
  await other.locator('[data-piece=league][data-nudges]').waitFor();
  assert.deepEqual(await stock(other),{[booster]:3,[practice]:1,[master]:1,cards:0,points:23});
  // A pure pack swap also works for someone with no cards in their Binder.
  await press(a,'find');
  await a.getByRole('button',{name:'Visit '+two,exact:true}).tap();
  await a.locator('[data-l=wanted]').tap();
  await press(a,'packs');
  await pick(a,master);
  await press(a,'continue');
  await pick(a,booster);
  await press(a,'continue');
  await a.locator('.trade-review').waitFor();
  assert.equal(await a.locator('.trade-review .trade-wrapper').count(),2);
  assert.equal(await a.locator('.trade-review .card-face').count(),0);
  await shot(a,engine+'PackOnly');
  await press(a,'confirm');
  await a.getByText('Waiting for '+two).waitFor();
  await other.locator('[data-act=league]').tap();
  await other.locator('[data-l=trades]').tap();
  await press(other,'review');
  await press(other,'confirm');
  await other.getByText(/Trade complete!/).waitFor();
  await a.getByText(two+' accepted',{exact:true}).waitFor();
  assert.deepEqual(await stock(other),{[booster]:4,[practice]:1,cards:0,points:23});
  const deadline=Date.now()+10000;
  while(!(await stock(a))[master] && Date.now()<deadline)await a.waitForTimeout(100);
  assert.deepEqual(await stock(a),{[booster]:1,[master]:1,[first]:1,cards:1,points:23});
  await other.locator('[data-l=back]').tap();
  await other.locator('[data-l=back]').tap();
  await other.locator('[data-piece=binder][data-act=my-binder]').tap();
  await other.locator('[data-act="binder-tab/packs"]').tap();
  await other.locator('[data-act="open-earned/sv03"]').tap();
  await other.getByRole('button',{name:'Open Pack',exact:true}).tap();
  await other.locator('#shell[data-page=reveal]').waitFor();
  assert.equal(await other.evaluate(async()=>(await (await import('./store.mjs')).transaction()).state.reveal?.items.length),5);
  console.log(engine,'PASS',signed?'guest and XiO':'two guests','gift, collection, mixed and pack-only swaps, offline delivery, Binder and opening a received pack');
}
