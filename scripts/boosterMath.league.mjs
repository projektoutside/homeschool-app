import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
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
async function award(p,n){
  await p.evaluate(async points=>{
    const {transaction}=await import('./store.mjs');
    await transaction(s=>{
      s.owned={'base1-4':{count:1,date:'2026-12-16'},'base1-1':{count:1,date:'2026-12-16'}};
      s.settings.trophyCard='base1-4';
      s.settings.binderCards=['base1-4',...Array(8).fill(null),'base1-1'];
      s.journey.points=s.journey.lifetimePoints=points;
      s.journey.cashCents=1234;
    });
    const channel=new BroadcastChannel((await import('./save-slot.mjs')).saveKey('changes'));
    channel.postMessage('updated');
    channel.close();
  },n);
}
async function join(p){
  const dialog=p.locator('.league-form');
  await dialog.waitFor();
  const name='Test-'+Math.random().toString(36).slice(2,7);
  await dialog.locator('[name=alias]').fill(name);
  await dialog.locator('[type=submit]').click();
  await p.waitForSelector('collector-desk');
  return name;
}
const sizes=[[384,824],[320,568],[844,390],[1024,1366],[1440,900]];
async function fit(p,selector){
  for(const [width,height] of sizes){
    await p.setViewportSize({width,height});
    await p.waitForTimeout(100);
    assert.ok(await p.locator(selector).first().evaluate(el=>{
      const r=el.getBoundingClientRect();
      return r.left>=-1&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&r.top>=-1&&
        document.documentElement.scrollWidth<=innerWidth+1;
    }),selector+' '+width+'x'+height);
  }
  await p.setViewportSize({width:384,height:824});
}
const hub=root+'Games/BoosterMath/league.css?synthetic-hub';
async function launch(p,token) {
  await p.goto(hub);
  await p.setContent(`
    <script>addEventListener('message',async e=>{
      if(e.data.type!=='BOOSTER_LOGIN')return;
      const response=await fetch('http://127.0.0.1:8796/session',{method:'POST',body:'{}',
        headers:{apikey:'sb_publishable_test',Authorization:'Bearer ${token}','Content-Type':'application/json'}});
      e.source.postMessage({type:'BOOSTER_TICKET',nonce:e.data.nonce,ticket:await response.json()},location.origin);
    })</script><iframe style="position:fixed;inset:0;width:100%;height:100%" src="/Games/BoosterMath/index.html#xio"></iframe>`);
  return p.frames().find(f=>f.url().endsWith('#xio'));
}
for(const engine of [chromium,webkit]){
 const b=await engine.launch();
 const errors=[];
 const page=async()=>{
   const context=await b.newContext({viewport:{width:384,height:824},hasTouch:true,isMobile:true,reducedMotion:'reduce',serviceWorkers:'block'});
   const p=await context.newPage();
   p.setDefaultTimeout(10000);
   p.on('pageerror',e=>errors.push(e.message));
   return p;
 };
 try{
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
   const original=await stats(p);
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
   await shot(p,'Populated');
   assert.equal(await p.locator('[data-sort=value]').getAttribute('aria-pressed'),'true');
   assert.equal(await p.locator('[data-sort=value] i').innerText(),'↓');
   for(const key of ['value','cash','points']){
     for(const dir of (key==='value'?[1,-1]:[-1,1])){
       await p.click('[data-sort='+key+']');
       const values=await p.locator('.league-row .ls-'+key).evaluateAll(nodes=>nodes.map(n=>Number(n.title.replace(/[^0-9.]/g,''))));
       assert.deepEqual(values,[...values].sort((x,y)=>dir*(x-y)),key);
     }
   }
   await fit(p,'.league-row');await p.click('[data-l=find]');await p.fill('.ls-search input',name);
   await row.locator('.league-visit').click();await p.waitForSelector('.guest-book');await shot(p,'Room');
   assert.equal(await p.locator('.league-room button').count(),2);
   await fit(p,'.guest-book');
   await p.click('.guest-book');await shot(p,'Book');
   assert.equal(await p.locator('.guest-album [data-act]').count(),0);
   await fit(p,'.guest-pockets');
   await p.click('[data-l=inspect]');await p.waitForSelector('.guest-inspect');await shot(p,'Inspect');
   await p.click('[data-l=back]');await p.click('[data-l=next]');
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
   const two=await launch(p,token);await two.waitForSelector('collector-desk');
   assert.deepEqual(await stats(two),await stats(one));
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
   assert.deepEqual(errors,[]);
   console.log(engine.name(),'PASS two-device XiO restore, rejected login, guest isolation');
 }finally{await b.close()}
}
