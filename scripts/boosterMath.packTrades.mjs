import assert from 'node:assert/strict';
import { fresh, valid } from '../public/Games/BoosterMath/progress.mjs';
import { season } from '../public/Games/BoosterMath/season.mjs';

const booster='pack:booster:sv03', practice='pack:practice:sv03';
const master='pack:master:30th', regular='pack:booster:sv02', card='base1-1';

export async function testPackTrades(api,session,blank) {
  const request=(path,key,body)=>api(path,key,body,{Accept:'application/json; packs=1; edition=4; season='+season});
  const guest=()=> 'Guest '+crypto.randomUUID()+crypto.randomUUID();
  const alice=guest(),bob=guest(),third=guest();
  const sync=(key,alias,version,packs,receipt)=>request('/me',key,{version,packs,receipt,
    player:{...blank,alias,points:8},spares:[]});
  const trade=(key,action,version,offer)=>request('/trades',key,{action,version,value:0,...offer});
  const list=async key=>(await request('/trades',key)).offers;
  const read=key=>request('/me',key);
  const profile=(key,id)=>request('/trades?player='+id,key);
  {
    const roll=guest(), partner=guest(), reset='8'.repeat(32);
    const start=await sync(roll,'New Season',0,[[booster,1],[practice,1]]);
    const two=await sync(partner,'Other Season',0,[[regular,1]]);
    const outgoing={give:[booster],want:[regular],recipient:two.id};
    const incoming={give:[regular],want:[practice],recipient:start.id};
    const posted=await trade(roll,'post',start.version,outgoing);
    assert.equal(posted.code,200);
    assert.equal((await trade(partner,'post',two.version,incoming)).code,200);
    const restart=version=>request('/me',roll,{version,player:{...blank,alias:'New Season',cash:10000},restartId:reset,spares:[],packs:[]});
    assert.equal((await restart(start.version)).error,'conflict');
    const now=await restart(posted.version);
    assert.equal(now.code,200);
    assert.equal(now.id,start.id);
    assert.equal((await read(roll)).player.cash,10000);
    assert.deepEqual((await read(roll)).changes,[]);
    assert.deepEqual((await request('/trades?folder=history',roll)).history,[]);
    assert.deepEqual((await read(partner)).changes.at(-1).receive,[regular]);
    assert.equal((await restart(now.version)).code,200);
    assert.equal((await read(partner)).changes.length,2);
    console.log('PASS player reset, outgoing cancellation, private history, partner returns and retries');
  }
  const old=await api('/me',third,{version:0,player:{...blank,alias:'Old client',points:8},spares:[]});
  const stock=[[booster,4],[practice,1],[master,1]];
  for(const bad of [[[master,5]],[[booster,-1]],[[master,1],[master,1]],[[card,1]],
    [['pack:booster:base1st',1]],[['pack:practice:base1st',1]],[['pack:master:sv03',1]],[['pack:booster:unknown',1]],[[booster+':x',1]]])
    assert.equal((await sync(alice,'Gift A',0,bad)).code,400);
  const a=await sync(alice,'Gift A',0,stock);
  const b=await sync(bob,'Gift B',0,[]);
  assert.deepEqual((await profile(bob,a.id)).packs,stock);
  assert.deepEqual((await profile(bob,a.id)).cards,[]);
  assert.equal((await api('/trades?player='+a.id,bob)).packs,undefined);
  assert.doesNotMatch(JSON.stringify(await api('/player/'+a.id)),/pack:/);
  assert.equal((await trade(alice,'post',1,{give:[booster],want:['pack:booster:base1st'],recipient:b.id})).code,400);
  const gift={give:[booster,booster,master,practice],want:[],recipient:b.id};
  assert.equal((await trade(alice,'post',1,gift)).error,'invalid');
  assert.deepEqual((await profile(alice,old.id)).packs,[]);
  for(const give of [['pack:booster:base1st'],[booster,card],[...gift.give,booster],[],['pack:master:sv03'],['pack:booster:x']])
    assert.equal((await trade(alice,'gift',1,{...gift,give})).code,400);
  assert.equal((await trade(alice,'gift',1,{...gift,give:[master,master]})).error,'protected');
  assert.equal((await trade(alice,'gift',1,{...gift,prices:[0,100]})).code,400);
  assert.equal((await trade(alice,'gift',1,gift)).code,200);
  assert.deepEqual((await profile(bob,a.id)).packs,[[booster,2]]);
  assert.equal((await request('/trades?inbox=1',bob)).trades.gift.count,1);
  assert.deepEqual((await api('/trades',bob)).offers,[]);
  assert.equal((await api('/me',alice)).error,'update');
  const [offer]=(await request('/trades?folder=inbox&gifts=1',bob)).offers;
  assert.equal((await trade(third,'accept',1,offer)).error,'closed');
  assert.equal((await trade(bob,'accept',1,{...offer,give:[master]})).error,'closed');
  assert.equal((await trade(bob,'accept',2,offer)).error,'closed');
  const received=(await read(bob)).changes;
  assert.equal(received.length,1);
  assert.deepEqual(received[0].receive,gift.give);
  assert.deepEqual(received[0].send,[]);
  const held=await read(alice);
  assert.deepEqual(held.changes.map(m=>[m.send,m.receive]),[[gift.give,[]]]);
  const left=[[booster,2]];
  assert.equal((await sync(alice,'Gift A',held.version,left)).error,'conflict');
  const ack=await sync(alice,'Gift A',held.version,left,held.changes.at(-1).id);
  assert.equal((await trade(alice,'cancel',ack.version,offer)).error,'closed');
  console.log('PASS gift limits, private stock, legacy clients, recovery and irreversible delivery');

  const xio='XiO '+(await session('tester2')).token;
  const account=await read(xio);
  const progress=fresh();
  progress.summons=[{pack:'base1st',product:'booster',left:3,granted:3},{pack:'sv02',product:'booster',left:1}];
  progress.owned[card]={count:1,date:'2026-12-24'};
  progress.settings.binderCards=[card];
  const updated=await request('/me',xio,{version:account.version,player:{...account.player,slots:[card],value:0},progress});
  assert.deepEqual((await profile(alice,account.id)).packs,[[regular,1]]);
  const bobSave=await sync(bob,'Gift B',2,stock,received[0].id);
  const mixed={give:[regular,card],want:[practice,master],recipient:b.id};
  assert.equal((await trade(xio,'post',updated.version,{...mixed,give:[regular,regular]})).error,'protected');
  const post=await trade(xio,'post',updated.version,mixed);
  assert.equal(post.progress.summons[0].granted,3);
  assert.deepEqual(post.progress.owned,{});
  assert.deepEqual((await profile(bob,account.id)).packs,[]);
  assert.deepEqual(Object.keys(await request('/trades?requested=1',bob)),['code']);
  const [swap]=await list(bob);
  assert.equal((await trade(bob,'cancel',bobSave.version,swap)).error,'closed');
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
  assert.equal(delivered.progress.summons[0].granted,3);
  assert.equal(delivered.player.value,0);
  console.log('PASS mixed card and pack trade, restricted stock, stale packs, decline, offline XiO delivery and Master Ball');

  const maker=guest(),one=guest(),two=guest(),outsider=guest();
  const source=await sync(maker,'Mail sender',0,[[booster,4]]);
  const leftPlayer=await sync(one,'Mail One',0,[[practice,2]]);
  const rightPlayer=await request('/me',two,{version:0,player:{...blank,alias:'Mail Two',points:0,value:0,cash:0,trophy:null,slots:[]},
    spares:[],packs:[[practice,1]]});
  await sync(outsider,'Mail reader',0,[]);
  const people=await request('/trades?players=1',maker);
  assert(people.people.some(p=>p.id===rightPlayer.id));
  assert(!people.people.some(p=>p.id===source.id));
  const folder=(who,name)=>request('/trades?folder='+name,who);
  let version=source.version;
  const send=async(recipient,remaining,want=[practice])=>{
    const post=await trade(maker,'post',version,{give:[booster],want,recipient});
    assert.equal(post.code,200);
    const ack=await sync(maker,'Mail sender',post.version,remaining?[[booster,remaining]]:[],post.changes.at(-1).id);
    assert.equal(ack.code,200);version=ack.version;
    return (await folder(maker,'sent')).sent[0];
  };
  const pendingOne=await send(leftPlayer.id,3);
  const pendingTwo=await send(rightPlayer.id,2);
  assert.equal((await api('/player/'+rightPlayer.id)).code,404);
  assert.equal((await request('/trades?desk='+rightPlayer.id,outsider)).code,404);
  assert.equal((await request('/trades?desk='+rightPlayer.id,maker)).alias,'Mail Two');
  const retract=await send(leftPlayer.id,1);
  assert.equal((await folder(maker,'sent')).counts.sent,3);
  assert.equal((await profile(maker,leftPlayer.id)).sent.length,2);
  assert.equal((await folder(one,'inbox')).offers.length,2);
  assert.equal((await folder(outsider,'inbox')).offers.length,0);
  assert.equal((await trade(outsider,'cancel',1,retract)).error,'closed');
  assert.equal((await trade(maker,'post',version,{recipient:leftPlayer.id,give:[booster,booster],want:[practice]})).error,'protected');
  const canceled=await trade(maker,'cancel',version,retract);
  assert.deepEqual(canceled.changes[0].receive,[booster]);
  assert.equal((await trade(one,'accept',1,retract)).error,'closed');
  assert.equal((await trade(maker,'cancel',version,retract)).error,'closed');
  version=(await sync(maker,'Mail sender',canceled.version,[[booster,2]],canceled.changes[0].id)).version;
  const extra=await send(rightPlayer.id,1);
  const last=await send(leftPlayer.id,0);
  assert.equal((await trade(one,'accept',1,pendingOne)).code,200);
  assert.equal((await trade(two,'decline',1,pendingTwo)).code,200);
  assert.equal((await trade(two,'decline',1,extra)).code,200);
  assert.equal((await trade(one,'decline',1,last)).code,200);
  const offline=await read(maker);
  assert.deepEqual(offline.changes.map(c=>c.receive),[[practice],[booster],[booster],[booster]]);
  const history=await folder(maker,'history');
  assert.equal(history.counts.sent,0);
  assert.equal(history.counts.unread,4);
  assert.deepEqual(history.history.map(m=>m.status).sort(),[1,2,2,2,3]);
  assert.equal((await folder(outsider,'history')).history.length,0);
  version=(await sync(maker,'Mail sender',offline.version,[[booster,3],[practice,1]],offline.changes.at(-1).id)).version;
  const contender=await send(rightPlayer.id,2);
  const race=await Promise.all([trade(two,'accept',rightPlayer.version,contender),trade(maker,'cancel',version,contender)]);
  assert.deepEqual(race.map(r=>r.code).sort(),[200,409]);
  assert.equal((await folder(maker,'sent')).counts.sent,0);
  assert.equal((await read(maker)).changes.length,1);
  console.log('PASS independent holds, gift and trade folders, unranked recipient, private history, offline replies and cancel/accept race');
  const altOne=guest(),altTwo=guest();
  const altA=await sync(altOne,'Other A',0,[[booster,1]]);
  const altB=await sync(altTwo,'Other B',0,[[booster,1]]);
  const giveOne=await trade(xio,'post',delivered.version,{give:[master],want:[booster],recipient:altA.id});
  const giveTwo=await trade(xio,'post',giveOne.version,{give:[practice],want:[booster],recipient:altB.id});
  const [recent,earlier]=(await folder(xio,'sent')).sent;
  assert.equal((await trade(altTwo,'decline',1,recent)).code,200);
  assert.equal((await trade(altOne,'decline',1,earlier)).code,200);
  const returned=await read(xio);
  assert.deepEqual(returned.deliveries.slice(-2).map(r=>[r.id,r.version,r.cards]),
    [[recent.id,giveTwo.version+1,[practice]],[earlier.id,giveTwo.version+2,[master]]]);
  assert.deepEqual(returned.progress.summons,delivered.progress.summons);
  assert.deepEqual(returned.progress.packs,delivered.progress.packs);
  console.log('PASS ordered XiO deliveries when two people reply while the sender is offline');

  // A player registered before packs, without even a guest binder, is still eligible.
  const early=guest(), giver=guest();
  const earlyProfile=await api('/me',early,{version:0,player:{...blank,alias:'First Player',points:16}});
  const giverProfile=await sync(giver,'New Giver',0,[[booster,3]]);
  const directory=(await request('/trades?players=1',giver)).people;
  assert(directory.some(p=>p.id===earlyProfile.id));
  assert(!directory.some(p=>p.id===giverProfile.id));
  assert.deepEqual((await profile(giver,earlyProfile.id)).packs,[]);
  const present={recipient:earlyProfile.id,give:[booster,booster],want:[]};
  assert.equal((await trade(giver,'gift',1,{...present,recipient:giverProfile.id})).code,400);
  assert.equal((await trade(giver,'gift',1,{...present,want:[master]})).code,400);
  assert.equal((await trade(giver,'gift',1,{...present,give:[booster,booster,booster,booster]})).code,409);
  assert.equal((await read(giver)).changes.length,0);
  const twice=await Promise.all([1,2].map(()=>trade(giver,'gift',1,present)));
  assert.deepEqual(twice.map(r=>r.code).sort(),[200,409]);
  const sent=await read(giver);
  assert.equal(sent.changes.length,1);
  assert.equal(sent.changes[0].giftReward,true);
  assert.equal((await folder(giver,'sent')).counts.sent,0);
  const inboxPath='/trades?folder=inbox&gifts=1';
  const [notice]=(await request(inboxPath,early)).offers;
  assert.equal(notice.instant,true);
  assert.equal(notice.name,'New Giver');
  assert.equal((await request('/trades?inbox=1',early)).trades.gift.id,notice.id);
  assert.equal((await trade(giver,'cancel',sent.version,notice)).error,'closed');
  for(const action of ['accept','decline'])assert.equal((await trade(early,action,2,notice)).error,'closed');
  assert.equal((await trade(giver,'seen',2,notice)).error,'closed');
  assert.equal((await trade(early,'seen',2,notice)).code,200);
  assert.equal((await request(inboxPath,early)).offers.length,0);
  const arrival=await read(early);
  assert.deepEqual(arrival.changes.map(m=>m.receive),[present.give]);
  assert.equal(arrival.changes[0].giftReward,undefined);
  const receipt=await sync(early,'First Player',arrival.version,[[booster,2]],notice.id);
  assert.equal(receipt.code,200);
  assert.equal((await read(early)).changes.length,0);
  // Once an old player syncs their inventory, an ordinary pack trade can be canceled.
  const swapToOld=await trade(xio,'post',returned.version,{give:[practice],want:[booster],recipient:earlyProfile.id});
  assert.equal(swapToOld.code,200);
  const pendingSwap=(await list(early))[0];
  const canceledSwap=await trade(xio,'cancel',swapToOld.version,pendingSwap);
  assert.equal(canceledSwap.code,200);
  assert.equal((await trade(xio,'gift',canceledSwap.version,{recipient:earlyProfile.id,give:[practice],want:[]})).code,200);
  const accountAfter=await read(xio);
  assert.equal(accountAfter.progress.journey.giftEnergy,1);
  assert.ok(valid(accountAfter.progress));
  const backToXio=await sync(giver,'New Giver',sent.version,[[booster,1]],sent.changes[0].id);
  assert.equal((await trade(giver,'gift',backToXio.version,{recipient:account.id,give:[booster],want:[]})).code,200);
  const xioGift=await read(xio);
  assert.deepEqual(xioGift.delivery.cards,[booster]);
  assert.equal(xioGift.progress.summons.find(s=>s.pack==='sv03').left,1);
  assert.equal(xioGift.progress.journey.giftEnergy,1);
  console.log('PASS instant guest and XiO delivery, older accounts, offline receipts, exactly one reward and no reversal');
}

export async function testMailUI({page,join,shot,url,engine}) {
  const [a,b,c]=await Promise.all([393,320,412].map(width=>page({viewport:{width,height:width===320?568:852}})));
  const tap=(p,action)=>p.locator('[data-act="'+action+'"]:visible').first().tap();
  const press=(p,action)=>p.locator('[data-t="'+action+'"]').first().tap();
  const folder=(p,name)=>p.locator('[data-folder="'+name+'"]').tap();
  const inbox=async p=>{await tap(p,'league');await p.locator('[data-l=trades]').tap()};
  async function seed(p,pack) {
    await p.goto(url);
    const name=await join(p);
    const sync=p.waitForResponse(r=>r.url().endsWith('/me') && r.ok() && r.request().method()==='POST' &&
      r.request().postDataJSON().player.points===27);
    await p.evaluate(async pack=>{
      await (await import('./store.mjs')).transaction(s=>{
        s.summons=[{product:'booster',pack,left:3}];
        s.journey.points=s.journey.lifetimePoints=27;
      });
      const channel=new BroadcastChannel((await import('./save-slot.mjs')).saveKey('changes'));
      channel.postMessage('updated');channel.close();
    },pack);
    await sync;
    return name;
  }
  const [sender,friend,other]=await Promise.all([seed(a,'sv03'),seed(b,'sv02'),seed(c,'sv05')]);
  const count=(p,pack)=>p.evaluate(async pack=>{
    const s=(await (await import('./store.mjs')).transaction()).state;
    return s.summons.filter(p=>p.pack===pack).reduce((sum,p)=>sum+p.left,0);
  },pack);
  async function stock(p,pack,n){
    const deadline=Date.now()+15000;
    while(Date.now()<deadline && await count(p,pack)!==n)await p.waitForTimeout(100);
    assert.equal(await count(p,pack),n);
  }
  async function offer(to,pack){
    await tap(a,'open-summon/'+first);
    await a.locator('#dialog [data-act=gift-pack]').waitFor();
    await shot(a,engine+'PackOptions');
    await tap(a,pack?'trade-pack':'gift-pack');
    await a.locator('[aria-label="Find a player"]').fill(to);
    await a.locator('.mail-person').filter({hasText:to}).tap();
    if(pack) {
      await a.locator('[data-card="pack:booster:'+pack+'"]').tap();
      await press(a,'continue');
    }
    await a.locator('.trade-review').waitFor();
    assert.equal(await a.locator('.trade-review .trade-wrapper').count(),pack?2:1);
    if(!pack)await a.getByText(/This gift can’t be undone/).waitFor();
    await press(a,'confirm');
    await a.getByText((pack?'Waiting for ':'To ')+to,{exact:true}).waitFor();
  }
  await tap(a,'summon/red');
  await a.locator('.summon-award [value=gift]').waitFor();
  await shot(a,engine+'SummonSharing');
  await a.locator('.summon-award [value=gift]').tap();
  await a.locator('.mail-person').filter({hasText:friend}).waitFor();
  await shot(a,engine+'Recipients');
  await a.locator('[data-l=back]').tap();
  await a.locator('#league').waitFor({state:'hidden'});
  // Summoning prepends a stack. Use the existing set, never a guessed index.
  const first=await a.evaluate(async()=> (await (await import('./store.mjs')).transaction()).state.summons.findIndex(s=>s.pack==='sv03'));
  const original=await count(a,'sv03');
  const previous=await count(a,'sv05');
  await tap(a,'my-binder');await tap(a,'binder-tab/packs');
  await offer(friend);
  await stock(b,'sv03',1);
  assert.equal(await a.locator('[data-t=review]').count(),0);
  await a.getByText('Gift · Delivered').waitFor();
  await a.locator('[data-l=back]').tap();
  if(await a.locator('#league[open]').count())await a.locator('[data-l=back]').tap();
  await offer(other,'sv05');
  await a.locator('.trade-row.own').waitFor();
  await shot(a,engine+'Sent');
  await inbox(b);
  await b.getByText('Gift from '+sender,{exact:true}).waitFor();
  await shot(b,engine+'Inbox');
  assert.equal(await b.locator('[data-t=accept],[data-t=decline]').count(),0);
  await press(b,'read');
  await b.locator('[data-t=read]').waitFor({state:'detached'});
  await inbox(c);
  await c.getByText('From '+sender,{exact:true}).waitFor();
  await press(c,'accept');
  await c.getByText(/Trade complete!/).waitFor();
  await a.locator('.trade-row.own').first().waitFor({state:'detached'});
  await folder(a,'history');
  await a.locator('.mail-state').nth(1).waitFor();
  await shot(a,engine+'History');
  await stock(a,'sv05',previous+1);
  await stock(a,'sv03',original-2);
  await stock(c,'sv03',1);
  await stock(b,'sv03',1);
  await a.locator('[data-l=back]').tap();
  if(await a.locator('#league[open]').count())await a.locator('[data-l=back]').tap();
  await offer(friend,'sv02');
  await press(a,'review');await press(a,'confirm');
  await a.getByText(/Request canceled/).waitFor();
  await folder(a,'history');
  await a.getByText('Trade · Canceled').waitFor();
  await stock(a,'sv03',original-2);
  await a.locator('[data-l=back]').tap();
  if(await a.locator('#league[open]').count())await a.locator('[data-l=back]').tap();
  await offer(friend,'sv02');
  await b.getByText('From '+sender,{exact:true}).waitFor();
  await press(b,'decline');
  await b.getByText(/Request declined/).waitFor();
  await stock(a,'sv03',original-2);
  await stock(b,'sv02',3);
  await folder(a,'history');
  await a.getByText('Trade · Declined').waitFor();
  await a.getByRole('button',{name:'History',exact:true}).waitFor();
  console.log(engine,'PASS instant gift, receipt, separate trade, accept, decline, history and cancel',regular);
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
          s.journey.energy={bolts:4,since:Date.now()};
          s.summons=[{product:'booster',pack:'sv03',left:5},{product:'booster',pack:'30th',left:1,master:true}];
          s.packs=[{id:'sv03',xp:0}];
        } else {
          s.summons=[{product:'booster',pack:'sv02',left:1}];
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
  await a.getByText('To '+two,{exact:true}).waitFor();
  const balance=()=>a.evaluate(async()=>(await (await import('./store.mjs')).transaction()).state.journey.energy.bolts);
  assert.equal(await balance(),5);
  assert.deepEqual(await stock(a),{[booster]:3,cards:0,points:23});
  await other.locator('[data-piece=league][data-nudges]').waitFor();
  await other.locator('[data-act=league]').tap();
  await other.getByText('Gift from '+one,{exact:true}).waitFor();
  await other.locator('[data-l=trades]').tap();
  await other.getByText(/Already in Binder/).waitFor();
  await shot(b,engine+'GiftInbox');
  await press(other,'read');
  await other.locator('[data-t=read]').waitFor({state:'detached'});
  assert.deepEqual(await stock(other),{[booster]:2,[regular]:1,[practice]:1,[master]:1,cards:1,points:23});
  await a.reload();
  await a.waitForSelector('collector-desk');
  assert.equal(await balance(),5);
  await other.locator('[data-l=back]').tap();
  await other.locator('[data-l=back]').tap();
  await visit(other,one);
  await press(other,'packs');
  await pick(other,booster);
  await press(other,'continue');
  await pick(other,regular);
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
  assert.deepEqual(await stock(a),{[booster]:2,[regular]:1,cards:1,points:23});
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
  assert.deepEqual(await stock(a),{[booster]:1,[master]:1,[regular]:1,cards:1,points:23});
  await other.locator('[data-l=back]').tap();
  await other.locator('[data-l=back]').tap();
  await other.locator('[data-piece=binder][data-act=my-binder]').tap();
  await other.locator('[data-act="binder-tab/packs"]').tap();
  await other.locator('[data-act="open-earned/sv03"]').tap();
  await other.getByRole('button',{name:'Open Pack',exact:true}).tap();
  await other.locator('#shell[data-page=reveal]').waitFor();
  assert.equal(await other.evaluate(async()=>(await (await import('./store.mjs')).transaction()).state.reveal?.items.length),5);
  console.log(engine,'PASS',signed?'guest and XiO':'two guests','instant gift, one energy after reload, mixed and pack-only swaps, offline delivery, Binder and opening a received pack');
}
