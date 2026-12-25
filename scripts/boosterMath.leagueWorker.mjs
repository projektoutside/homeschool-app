// Run the real Worker in an isolated SQLite instance with a synthetic identity provider.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { season } from '../public/Games/BoosterMath/season.mjs';
const { Miniflare, convertV4MiniflareOptions = options => options } = await import(process.env.MINIFLARE || 'miniflare');
const local = new Miniflare(convertV4MiniflareOptions({
  modules:true, script:readFileSync(process.env.LEAGUE_JS,'utf8'), compatibilityDate:'2026-06-01',
  durableObjects:{LEAGUE:{className:'League',useSQLite:true}},
  bindings:{LOCAL_TEST:'1'},host:'127.0.0.1',port:process.argv.includes('--ui')?8796:0,
  outboundService: async req => {
    assert.equal(req.url,'https://ypjdkukyarigolncctef.supabase.co/auth/v1/user');
    const account = /^Bearer (tester[1-7])$/.exec(req.headers.get('Authorization'));
    return account ? Response.json({id:account[1],aud:'authenticated'}) : new Response('',{status:401});
  }
}));
const origin='http://127.0.0.1:5196';
const address=(await local.ready).origin;
const api=async (path,key,data,extra={})=> {
  const response=await fetch(address+path,{method:data?'POST':'GET',
    headers:{origin,'content-type':'application/json',authorization:key||'',Accept:'application/json; edition=4; season='+season,...extra},body:data?JSON.stringify(data):undefined});
  return {code:response.status,...(response.status===403?{}:await response.json())};
};
if(process.argv.includes('--ui')){
  try {await import('./boosterMath.league.mjs')} finally {await local.dispose()}
}
else try {
  const guest=()=> 'Guest '+crypto.randomUUID()+crypto.randomUUID();
  const a=guest(), b=guest();
  const player={first:1,last:2,tag:1,price:345,cash:10234,value:1000,points:309,slots:['base1-4',null],trophy:'base1-4',items:{figure:{size:1,order:1}},wall:'studio'};
  const entry={player,version:0};
  const spectator=guest();
  const blank={...player,alias:'Quiet Day',price:0,cash:0,value:0,points:0,slots:[],trophy:null};
  const registered=await api('/me',spectator,{version:0,player:{...blank,ranked:true}});
  assert.equal(registered.code,200);
  const listed=async()=>Object.values(await api('/board')).some(p=>p.id===registered.id);
  assert.equal(await listed(),false);
  assert.equal((await api('/player/'+registered.id)).code,404);
  const wanted=async key=>Object.values(await api('/trades?wants=1',key)).filter(value=>typeof value==='string');
  assert.equal((await api('/trades?wants=1')).code,401);
  const stale=await api('/me',guest(),{version:0,player:{...blank,slots:['base1st-4']},spares:[['base1st-4',1]]},
    {Accept:'application/json; packs=1'});
  assert.equal(stale.error,'update');
  const previous=await api('/me',guest(),{version:0,player:{...blank,slots:['base1st-4']},spares:[['base1st-4',1]]},
    {Accept:'application/json; packs=1; edition=2'});
  assert.equal(previous.error,'update');
  const lastBuild={Accept:'application/json; packs=1; edition=3'};
  assert.equal((await api('/me',spectator,null,lastBuild)).error,'update');
  assert.equal((await api('/me',spectator,{version:0,player:blank},lastBuild)).error,'update');
  const oldSeason={Accept:'application/json; packs=1; edition=4'};
  const priorSeason={Accept:'application/json; packs=1; edition=4; season='+(season-1)};
  assert.equal((await api('/me',spectator,{version:1,player},priorSeason)).error,'update');
  assert.equal((await api('/draw',spectator,{pack:'sv03',size:10},priorSeason)).error,'update');
  assert.equal((await api('/trades',spectator,{action:'post'},priorSeason)).error,'update');
  assert.equal((await api('/me',spectator,{version:1,player:blank},oldSeason)).error,'update');
  assert.equal((await api('/trades',spectator,{action:'post'},oldSeason)).error,'update');
  const staleCash=await api('/me',spectator,{version:1,player:{...blank,cash:999999}},
    {Accept:'application/json; packs=1; edition=2'});
  assert.equal(staleCash.error,'update');
  const chooser=guest();
  const picks=['base1st-4','base1-4','ja_S12a-001','base1-102'];
  const choose=(wants,extra={})=>api('/me',chooser,{version:0,player:{...blank,alias:'Dream List',wants,...extra}});
  for(const bad of [[...picks,'base1-2'],['base1-4','base1-4'],['__proto__'],['unknown'],false,[{}]])
    assert.equal((await choose(bad)).code,400);
  assert.equal((await choose(picks,{slots:['base1-4']})).code,400);
  assert.equal((await choose(picks,{trophy:'base1-4'})).code,400);
  const picked=await choose(picks);
  assert.equal(picked.code,200);
  assert.deepEqual((await api('/player/'+picked.id)).wants,picks);
  assert.deepEqual(await wanted(chooser),[]);
  assert.deepEqual((await wanted(spectator)).sort(),[...picks].sort());
  assert.equal((await api('/me',chooser,{version:1,player:{...blank,alias:'Dream List',wants:[]}})).code,200);
  assert.deepEqual(await wanted(spectator),[]);
  assert.equal((await api('/me',spectator)).player.alias,'Quiet Day');
  assert.equal((await api('/me',spectator,{version:1,player:{...blank,points:10}})).code,200);
  assert.equal(await listed(),true);
  assert.equal((await api('/me',spectator,{version:2,player:blank})).code,200);
  assert.equal(await listed(),true,'Spending the last points must not erase an earned rank');
  assert.equal((await api('/player/'+registered.id)).code,200);
  assert.equal((await api('/board',null,null,{origin:'https://example.org'})).code,403);
  assert.equal((await api('/me')).code,401);
  assert.equal((await api('/me',a,{...entry,player:{...player,first:'Free text'}})).code,400);
  assert.equal((await api('/me',a,{...entry,player:{...player,slots:['__proto__']}})).code,400);
  const ws=new WebSocket(address.replace('http','ws')+'/live',{origin});
  await once(ws,'open');
  const update=once(ws,'message');
  const saved=await api('/me',a,entry);
  assert.equal(saved.code,200);
  assert.equal((await update)[0].toString(),saved.id);
  ws.close();
  assert.equal((await api('/me',b,entry)).error,'taken');
  assert.equal((await api('/me',a,entry)).error,'conflict');
  assert.equal((await api('/me',b)).version,0);
  const pack={pack:'sv03',size:10};
  assert.equal((await api('/draw',null,pack)).code,401);
  assert.equal((await api('/draw',b,pack)).code,401);
  assert.equal((await api('/draw',a)).code,404);
  assert.equal((await api('/draw',a,pack,{origin:'https://example.org'})).code,403);
  for(const invalid of [{size:9,pack:'sv03'},{size:5,pack:'__proto__'}, {}, {size:10,pack:'fake'}])
    assert.equal((await api('/draw',a,invalid)).code,400);
  const deal=await api('/draw',a,{...pack,rank:15,value:0,player:saved.id});
  assert.deepEqual(Object.keys(deal).sort(),['cards','code']);
  assert.equal(deal.code,200);
  assert.equal(new Set(deal.cards).size,10);
  assert.ok(deal.cards.every(id=>id.startsWith('sv03-')));
  assert.equal((await api('/draw', a, {pack:'base1st', size:5})).code,400);
  const group=Array.from({length:40},(_,i)=>i%2 ? pack : {pack:'sv08',size:5});
  assert.equal((await api('/draw',null,{packs:group})).code,401);
  for (const invalid of [null, [], '40', [...group,pack], [null], [pack,{pack:'base1st',size:5}]])
    assert.equal((await api('/draw',a,{packs:invalid})).code,400);
  assert.equal((await api('/draw',a,{...pack,packs:group})).code,400);
  const many=await api('/draw',a,{packs:group});
  assert.equal(many.code,200);
  assert.equal(many.deals.length,group.length);
  many.deals.forEach((ids,i)=>{
    assert.equal(ids.length,group[i].size);
    assert.equal(new Set(ids).size,ids.length);
    assert(ids.every(id=>id.startsWith(group[i].pack+'-')));
  });
  console.log('PASS 40 mixed packs, normal card counts, authentication and batch limits');
  const stamped = await api('/draw', a, {pack:'base1st', size:10});
  assert.equal(stamped.code, 200);
  assert.equal(new Set(stamped.cards).size, 10);
  assert.ok(stamped.cards.every(id => /^base1st-([1-9]\d?|10[0-2])$/.test(id)));
  assert.equal((await api('/me',a)).version,1);
  assert.equal((await api('/player/'+saved.id,b,entry)).code,404);
  assert.equal((await api('/player/'+saved.id)).player,undefined);
  assert.deepEqual((await api('/player/'+saved.id)).slots,player.slots);
  for (const alias of ['','   ','123456789','<b>name</b>','a@b.com','hi\u202eabc','two  spaces','A'.repeat(21)]) {
    assert.equal((await api('/me',b,{version:0,player:{...player,alias}})).code,400);
  }
  const updated=await api('/me',a,{version:1,rename:true,player:{...player,alias:'Sky Dragon'}});
  assert.equal(updated.id,saved.id);
  assert.equal((await api('/player/'+saved.id)).alias,'Sky Dragon');
  assert.equal((await api('/me',b,{version:0,player:{...player,alias:'sky drAGON'}})).error,'taken');
  assert.equal((await api('/me',b,{version:0,player:{...player,alias:'Nia_星'}})).code,200);
  const session=user=>api('/session','Bearer '+user,{}, {apikey:'sb_publishable_test'});
  assert.equal((await session('nope')).code,401);
  const login=await session('tester1');
  const progress={version:1,revision:7,settings:{season},private:'never-public'};
  const signed=await api('/me','XiO '+login.token,{progress,player:{...player,tag:2},version:0});
  assert.equal(signed.code,200);
  const practice=await api('/draw','XiO '+login.token,{pack:'sv08',size:5});
  assert.equal(practice.cards.length,5);
  assert.deepEqual(Object.keys(practice).sort(),['cards','code']);
  const restored=await api('/me','XiO '+(await session('tester1')).token);
  assert.deepEqual(restored.progress,progress);
  assert.equal((await api('/me','XiO '+(await session('tester2')).token)).version,0);
  assert.equal((await api('/me','Guest '+login.token)).version,0);
  assert.equal((await api('/me','XiO '+a.slice(6))).code,401);
  assert.doesNotMatch(JSON.stringify(await api('/board')),/never-public|owner|progress|slots|token/);
  assert.doesNotMatch(JSON.stringify(await api('/player/'+signed.id)),/never-public|owner|progress|token/);
  console.log('PASS anonymous, verified accounts, isolation, invalid profiles, read-only visits, conflicts, socket updates');
  const { testTrades }=await import('./boosterMath.trades.mjs');
  await testTrades(api,session,a,blank);
  const {testPackTrades}=await import('./boosterMath.packTrades.mjs');
  await testPackTrades(api,session,blank);
} finally {await local.dispose()}
