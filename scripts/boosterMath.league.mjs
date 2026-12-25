import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { season } from '../public/Games/BoosterMath/season.mjs';
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=process.env.BOOSTER_ROOT||'http://127.0.0.1:5196/';
assert.match(root,/^http:\/\/(127\.0\.0\.1|localhost):\d+\/$/);
const url=root+'Games/BoosterMath/index.html';
const out=process.env.BOOSTER_QA;
if(out)await mkdir(out,{recursive:true});
const shot=async(p,name)=>{
  if(!out)return;
  await p.waitForTimeout(240);
  await p.screenshot({path:out+'/league'+name+'.png'});
};
const stats=async p=>p.evaluate(async()=>{
  const s=(await (await import('./store.mjs')).transaction()).state;
  return [s.journey.points,s.journey.cashCents,s.settings.trophyCard,s.settings.binderCards];
});
async function award(p,n,copies=1){
  await p.evaluate(async ({points,copies})=>{
    const {transaction}=await import('./store.mjs');
    await transaction(s=>{
      s.owned={'base1-4':{count:copies,date:'2026-12-16'},'base1-1':{count:1,date:'2026-12-16'}};
      s.settings.trophyCard='base1-4';
      s.settings.binderCards=['base1-4',...Array(8).fill(null),'base1-1'];
      s.journey.points=s.journey.lifetimePoints=points;
      s.journey.cashCents=copies===1?1234:100;
    });
    const channel=new BroadcastChannel((await import('./save-slot.mjs')).saveKey('changes'));
    channel.postMessage('updated');
    channel.close();
  },{points:n,copies});
}
async function join(p){
  const dialog=p.locator('.league-form');
  await dialog.waitFor();
  const name='Test-'+Math.random().toString(36).slice(2,7);
  await dialog.locator('[name=alias]').fill(name);
  await dialog.locator('[type=submit]').click();
  await p.waitForSelector('collector-desk');
  if(await p.locator('.season-welcome button').isVisible())await p.click('.season-welcome button');
  return name;
}
const sizes=[[384,824],[320,480],[320,568],[393,852],[390,844],[844,390],[1024,1366],[1366,1024],[1440,900]];
async function fit(p,selector){
  for(const [width,height] of sizes){
    await p.setViewportSize({width,height});
    await p.waitForTimeout(100);
    assert.ok(await p.locator(selector).first().evaluate(el=>{
      const r=el.getBoundingClientRect();
      const layout=document.querySelectorAll('.guest-pockets,.guest-inspect,.guest-album,.guest-price,.guest-book,.league-room header,.league-room h1');
      return Array.from(layout).every(node=>node.scrollWidth<=node.clientWidth+2) &&
        r.left>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.top>=-1&&
        document.documentElement.scrollWidth<=innerWidth+1;
    }),selector+' '+width+'x'+height);
  }
  await p.setViewportSize({width:384,height:824});
}
const hub=root+'Games/BoosterMath/league.css?synthetic-hub';
async function launch(p,token) {
  await p.goto(hub);
  await p.setContent(`
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
    <script>addEventListener('message',async e=>{
      if(e.data.type!=='BOOSTER_LOGIN')return;
      const response=await fetch('http://127.0.0.1:8796/session',{method:'POST',body:'{}',
        headers:{apikey:'sb_publishable_test',Authorization:'Bearer ${token}','Content-Type':'application/json'}});
      e.source.postMessage({type:'BOOSTER_TICKET',nonce:e.data.nonce,ticket:await response.json()},location.origin);
    })</script><iframe style="position:fixed;inset:0;width:100%;height:100%;border:0" src="/Games/BoosterMath/index.html#xio"></iframe>`);
  return p.frames().find(f=>f.url().endsWith('#xio'));
}
for(const engine of process.argv.includes('--webkit-only')?[webkit]:[chromium,webkit]){
 const b=await engine.launch();
 const errors=[];
 const page=async(options={})=>{
   const context=await b.newContext({viewport:{width:384,height:824},hasTouch:true,isMobile:true,reducedMotion:'reduce',serviceWorkers:'block',...options});
   await context.route(/^https?:\/\/(?!(?:127\.0\.0\.1|localhost):\d+\/)/,route=>route.abort());
   const p=await context.newPage();
   p.setDefaultTimeout(10000);
   p.on('pageerror',e=>errors.push(e.message));
   return p;
 };
 try{
   if(process.argv.includes('--season')) {
     const token=engine===chromium?'tester1':'tester2';
     const p=await page();
     const f=await launch(p,token);
     const saved=()=>p.waitForResponse(r=>r.url().endsWith('/me') && r.status()===200 && r.request().method()==='POST');
     const registration=saved();
     const name=await join(f);
     const {id}=await (await registration).json();
     const guest='Guest '+crypto.randomUUID()+crypto.randomUUID();
     const pack='pack:booster:sv03';
     const post=async(path,body)=>{
       const reply=await fetch('http://127.0.0.1:8796'+path,{
         method:'POST',body:JSON.stringify(body),
         headers:{origin:new URL(root).origin,authorization:guest,Accept:'application/json; packs=1; edition=4; season='+season,'Content-Type':'application/json'},
       });
       assert.equal(reply.status,200);
     };
     await post('/me',{version:0,packs:[[pack,1]],spares:[],player:{
       alias:'Lake '+engine.name(),price:0,cash:10000,value:0,points:8,slots:[],trophy:null,wall:'studio',items:{},
     }});
     let sent=false;
     await p.route('**/me',async route=>{
       const request=route.request();
       if(!sent && request.method()==='POST' && request.postDataJSON().progress.settings.restartId){
         sent=true;
         await post('/trades',{action:'gift',version:1,value:0,recipient:id,give:[pack],want:[]});
       }
       await route.continue();
     });
     const reset=saved();
     await f.click('[data-act=settings]');
     await f.click('[data-act=reset]');
     await f.click('#dialog [data-act=confirm]');
     await f.click('.season-welcome button');
     const {progress}= (await reset).request().postDataJSON();
     assert.ok(sent && progress.settings.restartId);
     assert.deepEqual(progress.summons,[]);
     const next=await launch(await page(),token);
     await next.click('.season-welcome button');
     assert.equal(await next.locator('.season-welcome bdi').textContent(),name);
     assert.deepEqual(await stats(next),[0,10000,null,[]]);
     assert.deepEqual(errors,[]);
     console.log('PASS',engine.name(),'restart during delivery and fresh login on another device');
     continue;
   }
   if(process.argv.includes('--mail')) {
     const {testMailUI}=await import('./boosterMath.packTrades.mjs');
     await testMailUI({page,join,shot,url,engine:engine.name()});
     assert.deepEqual(errors,[]);
     continue;
   }
   if(process.argv.includes('--packs')) {
     const {testPackUI}=await import('./boosterMath.packTrades.mjs');
     await testPackUI({page,launch,join,shot,url,engine:engine.name()});
     assert.deepEqual(errors,[]);
     continue;
   }
   if(process.argv.includes('--wants')) {
     const {testWantUI}=await import('./boosterMath.wants.mjs');
     await testWantUI({page,launch,join,shot,url,engine:engine.name()});
     assert.deepEqual(errors,[]);
     continue;
   }
   if(process.argv.includes('--guests')) {
     const { testGuestTradeUI }=await import('./boosterMath.trades.mjs');
     await testGuestTradeUI({page,launch,join,shot,url,engine:engine.name()});
     assert.deepEqual(errors,[]);
     continue;
   }
   if(process.argv.includes('--trades')) {
     const { testTradeUI }=await import('./boosterMath.trades.mjs');
     await testTradeUI({page,launch,join,shot,url,engine:engine.name()});
     assert.deepEqual(errors,[]);
     continue;
   }
   const a=await page(),p=await page();
   await a.goto(url); await a.waitForSelector('.league-form');await a.keyboard.press('Escape');
   assert.equal(await a.locator('#league[open]').count(),1);
   const sibling=await a.context().newPage();
   await sibling.goto(url);await sibling.waitForSelector('.league-form');
   const name=await join(a);
   let duplicate=false;
   sibling.on('request',r=>{if(r.method()==='POST' && r.url().endsWith('/me') && r.postDataJSON().version===0)duplicate=true});
   await join(sibling);
   await sibling.click('[data-act=league]');
   assert.ok((await sibling.locator('.ls-me').innerText()).includes(name));
   assert.equal(duplicate,false);
   await sibling.close();
   await a.click('[data-act=league]');
   await a.click('[data-l=rename]');
   await a.locator('.league-nickname input').fill('Sky '+name);
   await a.click('#league [type=submit]');
   await a.locator('.ls-me').filter({hasText:'Sky '+name}).waitFor();
   await a.reload();await a.waitForSelector('collector-desk');
   await p.goto(url);await join(p);
   let original=await stats(p);
   await p.route('**/board',r=>r.fulfill({status:503,json:{}}));
   await p.click('[data-act=league]');
   await p.waitForSelector('[data-l=retry]');
   await p.click('[data-sort=cash]');
   assert.equal(await p.locator('.ls-live').innerText(),'Offline');
   assert.equal(await p.locator('[data-l=retry]').count(),1);
   await p.unroute('**/board');
   await p.click('[data-l=retry]');
   await p.waitForSelector('.ls-live.online');
   await p.click('[data-l=back]');
   await p.waitForSelector('#league:not([open])',{state:'attached'});
   await p.click('[data-act=league]');await p.waitForSelector('.ls-live.online');
   const row=p.locator('.league-row').filter({hasText:'Sky '+name});
   assert.match(await p.locator('.ls-note').innerText(),/collect a card to join/);
   assert.equal(await row.count(),0,'Nicknames alone should not appear on the board');
   let badValue=false;
   a.on('request',r=>{
     if(r.method()!=='POST' || !r.url().endsWith('/me'))return;
     const {player}=r.postDataJSON();
     if(player.points===391 && !player.value)badValue=true;
   });
   await a.route('**/market-prices.json',r=>r.fulfill({status:503,json:{}}));
   await award(a,391);
   await a.waitForTimeout(750);
   assert.equal(badValue,false);
   await a.unroute('**/market-prices.json');
   await a.evaluate(()=>window.dispatchEvent(new Event('online')));
   await row.locator('.ls-points').filter({hasText:'391'}).waitFor();
   assert.match(await row.innerText(),/Charizard/);
   assert.match(await row.innerText(),/\$12\.34/);
   // Make our own cards worth more but our cash and points lower.
   // The two browser runs share the same isolated Worker.
   const leadCopies=engine===chromium?2:20;
   await award(p,50,leadCopies);
   await p.locator('.league-row[data-self][data-place="1"]').waitFor();
   original=await stats(p);
   const myRank=await p.locator('.ls-me').innerText();
   assert.ok(myRank.startsWith('#1'));
   const places=()=>p.locator('.league-row').evaluateAll(rows=>rows.map(r=>[
     r.querySelector('.league-visit').dataset.id,r.dataset.place,r.querySelector('.league-place').textContent,
   ]).sort());
   const byValue=await places();
   assert.ok(Number(await row.getAttribute('data-place'))>1);
   await shot(p,'Populated');
   assert.equal(await p.locator('[data-sort=value]').getAttribute('aria-pressed'),'true');
   assert.equal(await p.locator('[data-sort=value] i').innerText(),'↓');
   for(const key of ['value','cash','points']){
     for(const dir of (key==='value'?[1,-1]:[-1,1])){
       await p.click('[data-sort='+key+']');
       const values=await p.locator('.league-row .ls-'+key).evaluateAll(nodes=>nodes.map(n=>Number(n.title.replace(/[^0-9.]/g,''))));
       assert.deepEqual(values,[...values].sort((x,y)=>dir*(x-y)),key);
       assert.deepEqual(await places(),byValue,'Card value ranks stay fixed when sorting by '+key);
       assert.equal(await p.locator('.ls-me').innerText(),myRank);
     }
   }
   // A new leader arrives while we are looking at another sort, ties us, then falls behind.
   const newcomer=await page();
   await newcomer.goto(url);await join(newcomer);
   const self=p.locator('.league-row[data-self]');
   await award(newcomer,18,leadCopies+1);
   await p.waitForSelector('.league-row[data-self][data-place="2"]');
   assert.ok((await p.locator('.ls-me').innerText()).startsWith('#2'));
   await award(newcomer,19,leadCopies);
   await p.waitForSelector('.league-row[data-self][data-place="1"]');
   assert.ok(await p.locator('.league-row[data-place="1"]').count()>=2);
   await award(newcomer,20,1);
   await p.locator('.league-row .ls-points').filter({hasText:/^20$/}).waitFor();
   assert.equal(await self.getAttribute('data-place'),'1');
   await newcomer.close();
   await fit(p,'.league-row');await p.click('[data-l=find]');await p.fill('.ls-search input',name);
   assert.ok(Number(await row.getAttribute('data-place'))>1,'Filtering does not renumber the matching player');
   await row.locator('.league-identity').click();
   await p.locator('.league-room #league-title').filter({hasText:'Sky '+name}).waitFor();
   await p.click('[data-l=wanted]');
   await p.getByText('Trade cards',{exact:true}).waitFor();
   assert.ok(await p.locator('[data-t=nudge]').isHidden());
   await p.click('[data-l=back]');
   await p.click('[data-l=back]');
   assert.equal(await p.locator('.ls-search input').inputValue(),name);
   await row.locator('.league-visit').click();await p.waitForSelector('.guest-book');await shot(p,'Room');
   assert.equal(await p.locator('.league-room button').count(),4);
   await fit(p,'.guest-book');
   await p.click('.guest-book');await shot(p,'Book');
   assert.equal(await p.locator('.guest-album [data-act]').count(),0);
   await fit(p,'.guest-pockets');
   await p.click('[data-l=inspect]');await p.waitForSelector('.guest-inspect');await shot(p,'Inspect');
   await p.getByText(/Trophies are protected/).waitFor();
   assert.ok(await p.locator('[data-l=trade-card]').isDisabled());
   await fit(p,'.guest-inspect footer');
   await p.click('[data-l=back]');await p.click('[data-l=next]');
   await p.locator('[data-l=inspect][data-i="9"]').waitFor();
   await p.route('**/trades?player=*',route=>route.abort());
   await p.click('[data-l=inspect]');
   await p.getByText(/Couldn’t check this trade/).waitFor();
   await p.unroute('**/trades?player=*');
   await p.click('[data-l=trade-card]');
   await p.getByText(/1 copy available/).waitFor();
   assert.ok(await p.locator('[data-l=trade-card]').isEnabled());
   await p.click('[data-l=back]');
   await p.locator('[data-l=inspect][data-i="9"]').waitFor();
   for(let i=0;i<3;i++)await p.click('[data-l=back]');
   assert.deepEqual(await stats(p),original);
   console.log(engine.name(),'PASS guest nickname, live prices/points, sorting, visits, Binder and viewports');
   const token=engine===chromium?'tester1':'tester2';
   const one=await launch(a,token);
   await one.waitForSelector('collector-desk,.league-form');
   assert.equal(await one.locator('.league-copy input').isChecked(),false);
   const beforeCopy=await stats(one);
   assert.equal(beforeCopy[0],0);
   if(engine===chromium)await one.locator('.league-copy input').check();
   await join(one);
   assert.equal((await stats(one))[0],engine===chromium?391:0);
   const points=500+Math.floor(Math.random()*800);
   const upload=a.waitForResponse(r=>r.url().endsWith('/me')&&r.request().method()==='POST'&&r.status()===200&&r.request().postDataJSON().player.points===points);
   await award(one,points);await upload;
   await one.click('[data-act=my-binder]');
   await one.click('[data-act=sort-binder]');
   await one.locator('[name=binder-order][value=rarest]').check();
   const sorted=a.waitForResponse(r=>r.url().endsWith('/me') && r.request().method()==='POST' &&
     r.status()===200 && r.request().postDataJSON().player.slots[1]==='base1-1');
   await one.click('[data-act=confirm]');
   const saved=(await sorted).request().postDataJSON();
   assert.deepEqual(saved.player.slots,['base1-4','base1-1',...Array(8).fill(null)]);
   assert.deepEqual(saved.progress.settings.binderCards,saved.player.slots);
   await one.click('[data-act=home]');
   const two=await launch(p,token);await two.waitForSelector('collector-desk');
   assert.deepEqual(await stats(two),await stats(one));
   assert.deepEqual((await stats(two))[3],saved.player.slots);
   console.log(engine.name(),'PASS saved Binder order on the public desk and a second signed-in session');
   const secondUpload=p.waitForResponse(r=>r.url().endsWith('/me')&&r.request().method()==='POST'&&r.status()===200&&r.request().postDataJSON().player.points===points+1);
   await award(two,points+1);await secondUpload;
   await one.click('[data-act=league]');
   await one.waitForSelector('.league-row');
   await award(one,points+2);
   await one.getByText('Newer XiO save').waitFor();
   await Promise.all([
     a.waitForEvent('framenavigated',{predicate:f=>f===one}),
     one.getByText('Try again').click(),
   ]);
   await one.waitForSelector('collector-desk');
   assert.equal((await stats(one))[0],points+1);
   await p.goto(url);await p.waitForSelector('collector-desk');
   assert.deepEqual(await stats(p),original);
   const blocked=await launch(p,'invalid');
   await blocked.getByText('XiO save unavailable').waitFor();
   assert.equal(await blocked.locator('collector-desk').count(),0);
   await blocked.getByText('Play as guest instead').click();await blocked.waitForSelector('collector-desk');
   assert.deepEqual(await stats(blocked),original);
   await p.goto(url);await p.waitForSelector('collector-desk');
   await p.evaluate(async()=>{
     const {transaction}=await import('./store.mjs');
     await transaction(s=>{
       s.settings.pullLuck={early:6,hits:0,left:3};
       s.summons=[{pack:'sv03',product:'booster',left:1},{pack:'sv08',product:'booster',left:1}];
     });
   });
   await p.reload();await p.waitForSelector('collector-desk');
   await shot(p,'RipDesk');
   await p.getByRole('button',{name:'Lets Rip!',exact:true}).click();
   await p.click('[data-act="open-summon/0"]');
   const response=p.waitForResponse(r=>r.url().endsWith('/draw')&&r.request().method()==='POST');
   await p.click('#dialog [data-act=confirm]');
   const result=await (await response).json();
   assert.deepEqual(Object.keys(result),['cards']);
   await p.waitForSelector('.tearable');
   const readReveal=()=>p.evaluate(async()=>(await (await import('./store.mjs')).transaction()).state.reveal.items.map(i=>i.id));
   assert.deepEqual(await readReveal(),result.cards);
   await p.click('[data-act=all]');
   await p.waitForSelector('.pack-board');
   await p.waitForFunction(()=>!document.getElementById('notice')?.textContent);
   await shot(p,'RipResults');
   await p.click('[data-act=results-packs]');
   await p.locator('.pack-stream').waitFor();
   await p.route('**/draw',r=>r.fulfill({status:503,json:{}}));
   await p.click('[data-act="open-summon/0"]');
   await p.click('#dialog [data-act=confirm]');
   await p.waitForSelector('.tearable');
   assert.ok((await readReveal()).every(id=>id.startsWith('sv08-')));
   console.log(engine.name(),'PASS live arrivals, ties, authenticated draw, More Packs and offline fallback');
   assert.deepEqual(errors,[]);
   console.log(engine.name(),'PASS two-device XiO restore, rejected login, guest isolation');
 }finally{await b.close()}
}
