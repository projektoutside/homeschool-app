import assert from 'node:assert/strict';

// Two independent browser profiles against the isolated league Worker.
export async function testWantUI({page,launch,join,shot,url,engine}) {
  const a=await page(), b=await page();
  await b.goto(url);
  await join(b);
  const signed=engine==='webkit';
  if(!signed)await a.goto(url);
  const owner=signed?await launch(a,'tester6'):a;
  const name=await join(owner);
  const sizes=[[320,480],[393,852],[390,844],[844,390],[1024,1366],[1366,1024],[1440,900],[390,844]];
  const fit=async(p,f,selector)=>{
    for(const [width,height] of sizes) {
      await p.setViewportSize({width,height});
      await f.waitForFunction(w=>innerWidth===w,width);
      const good=await f.locator(selector).evaluate(el=>
        el.scrollWidth<=el.clientWidth+2 && document.documentElement.scrollWidth<=innerWidth+1);
      assert.ok(good,selector+' '+width+'x'+height);
    }
  };
  const prints=['base1st-4','base1st-23','base1st-24','base1st-25'];
  const dex=async f=>{
    await f.click('[data-act=prints]');
    await f.click('[data-act="browse-pack/base1st"]');
  };
  const detail=async(f,id)=>{
    const tile=f.locator('[data-entry="'+id+'"]');
    await f.locator('[data-entry]').first().waitFor();
    if (!await tile.count()) {
      const step=Number(id.split('-')[1])>24 ? 1 : -1;
      await f.click('.print-tools [data-step="'+step+'"]');
    }
    await tile.click();
  };
  const close=f=>f.click('.gallery-dialog [data-close]');
  const toggle=async(f,on)=>{
    await f.click('[data-want]');
    await f.locator('[data-want][aria-pressed="'+on+'"]').waitFor();
  };
  await dex(owner);
  for(const id of prints) {
    await detail(owner,id);
    await toggle(owner,true);
    if(id===prints[0]) {
      await fit(a,owner,'.gallery-dialog');
      await owner.locator('[data-want]').scrollIntoViewIfNeeded();
      await shot(a,engine+'WantButton');
    }
    await close(owner);
  }
  await detail(owner,'base1st-6');
  assert.ok(await owner.locator('[data-want]').isDisabled());
  await close(owner);
  await owner.locator('[data-act=back-to-packs]').first().click();
  await owner.click('[data-act="browse-pack/wants"]');
  await owner.locator('.print-list [data-entry]').nth(3).waitFor();
  await detail(owner,prints[3]);
  await owner.click('[data-want]');
  await owner.locator('.gallery-dialog').waitFor({state:'detached'});
  assert.equal(await owner.locator('[data-entry]').count(),3);
  await owner.click('[data-act=back-to-packs]');
  await owner.click('[data-act="browse-pack/base1st"]');
  await detail(owner,prints[3]);
  await toggle(owner,true);
  await close(owner);
  const visit=async()=>{
    await b.click('[data-act=league]');
    await b.getByRole('button',{name:'Visit '+name,exact:true}).click();
    await b.locator('.guest-wants').filter({hasText:'4'}).waitFor();
    await shot(b,engine+'WantDesk');
    await b.click('[data-l=wishes]');
    await b.locator('[data-l=wish]').nth(3).waitFor();
    await fit(b,b,'.guest-album');
    await shot(b,engine+'WantList');
    await b.click('[data-l=wish][data-i="0"]');
    await b.locator('.guest-inspect .guest-price').filter({hasText:'7,125.25'}).waitFor();
    for(let i=0;i<4;i++)await b.click('[data-l=back]');
  };
  await visit();
  if(signed)await launch(a,'tester6');else await a.reload();
  const returning=signed?a.frames().find(f=>f.url().endsWith('#xio')):a;
  await returning.click('[data-act=prints]');
  await returning.click('[data-act="browse-pack/wants"]');
  await returning.locator('[data-entry]').nth(3).waitFor();
  await dex(b);
  await detail(b,'base1st-43');
  await toggle(b,true);
  await close(b);
  await b.evaluate(async()=>{
    const {transaction}=await import('./store.mjs');
    const {openSummon}=await import('./progress.mjs');
    const {buyReward}=await import('./vault.mjs');
    await transaction(s=>{
      s.journey.points=15000;
      buyReward(s,'base1st');
      openSummon(s,0,()=>.5,new Set(),undefined,[4,43,44,45,46,47,23,24,25,26].map(n=>'base1st-'+n));
    });
  });
  await b.reload();
  await b.click('[data-act=tear]');
  await b.click('.display-card[data-act=flip]');
  const glow=b.locator('.display-card [data-wanted] .want-signal');
  await glow.waitFor();
  assert.equal(await b.locator('.display-card').getAttribute('aria-description'),'Another player wants this card');
  assert.equal(await glow.evaluate(el=>getComputedStyle(el).animationName),'none');
  await b.emulateMedia({reducedMotion:'no-preference'});
  await b.waitForFunction(()=>getComputedStyle(document.querySelector('.want-signal')).animationName==='want-pulse');
  await fit(b,b,'.reveal-stage');
  await shot(b,engine+'PinkReveal');
  await detail(returning,prints[0]);
  await returning.click('[data-want]');
  await glow.waitFor({state:'detached'});
  assert.equal(await b.locator('.display-card').getAttribute('aria-description'),null);
  await b.emulateMedia({reducedMotion:'reduce'});
  await b.click('.display-card[data-act=next-card]');
  await b.click('.display-card[data-act=flip]');
  await b.locator('.display-card [data-print="base1st-43"]').waitFor({state:'attached'});
  assert.equal(await glow.count(),0);
  await b.click('[data-act=all]');
  await b.locator('.result-slot [data-wanted]').nth(2).waitFor();
  const ids=await b.locator('.result-slot:has([data-wanted])').evaluateAll(els=>els.map(el=>el.dataset.id));
  assert.deepEqual(ids.sort(),prints.slice(1).sort());
  await shot(b,engine+'PinkResults');
  await b.click('[data-act=results-home]');
  await dex(b);
  await detail(b,'base1st-43');
  assert.equal(await b.locator('[data-want]').count(),0);
  await close(b);
  assert.deepEqual(await b.evaluate(async()=>(await (await import('./store.mjs')).transaction()).state.settings.wants),[]);
  // A live update may append a print the shared catalog hasn't received yet.
  const lists=await returning.evaluate(async()=>{
    const {cards,cardById}=await import('./library.mjs');
    const {snapshot}=await import('./league-player.mjs');
    const {transaction}=await import('./store.mjs');
    const print={id:'base1-900',series:'base1',num:'900',name:'Future print'};
    cards.push(print);
    cardById[print.id]=print;
    await document.querySelector('print-binder').changeWant(print.id,true);
    const {state}=await transaction();
    return [state.settings.wants,snapshot(state,{alias:'Future player'}).wants];
  });
  assert.deepEqual(lists,[[...prints.slice(1),'base1-900'],prints.slice(1)]);
  console.log(engine,'PASS four Want Cards, removal, player visits, reload, exact print, live pink glow, reduced motion and collecting a wish');
}
