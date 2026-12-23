import { leagueActive, request, watchLeague } from './league-connection.mjs';
import { cardStandings } from './standings.mjs';
import { nickname, playerId, summaryOf, publicPlayer } from './league-rules.mjs';
import { isCard } from './league-player.mjs';
import { cardById, setById, escapeText as esc } from './library.mjs';
import { cashText } from './card-market.mjs';
import { cardFace } from './collectibles.mjs';
import { roomBackground, walls, ornaments, shortcuts, pieceArt } from './desk-art.mjs';
import { portrait } from './companion.mjs';
import { trophyCase } from './trophy-case.mjs';
import { openTrades } from './trades.mjs';

const columns=[['cash','Cash'],['value','Cards'],['points','Points']];
const icons={rename:'M4 16L16 4l4 4L8 20l-5 1zM13 7l4 4',back:'M15 5l-7 7 7 7',find:'M18 10A8 8 0 1 1 2 10a8 8 0 1 1 16 0M16 16l6 6',clear:'M5 5l14 14M5 19L19 5'};
const tool=(action,label)=>`<button class="league-square" data-l="${action}" aria-label="${label}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[action]}"/></svg></button>`;
const header=(title,note)=>`<header>${tool('back','Back')}<div><small>${note}</small><h1 id="league-title">${title}</h1></div></header>`;
const count=n=>n.toLocaleString('en-US');
const compact=new Intl.NumberFormat('en-US',{notation:'compact',maximumFractionDigits:1});
const full=(k,n)=>k==='points'?count(n):cashText(n);
const short=(k,n)=>full(k,n).length<=8?full(k,n):k==='points'?compact.format(n):'$'+compact.format(n/100);
const price=p=>p.price?cashText(p.price):'No price';
const image=(id,big=false)=>cardFace(cardById[id],big,false,{catalogOnly:true});
function playerRow(p,rank,you){
  const title=p.trophy?esc(cardById[p.trophy].name):'No trophy yet';
  const name=esc(nickname(p));
  return `<div class="league-row" data-place="${rank}" ${you?'data-self':''}>
    <div class="league-place"><span>${rank}</span></div>
    <div class="league-person">
      <button class="league-visit" data-l="visit" data-id="${p.id}" aria-label="Visit ${name}, ${title}${p.trophy?', '+price(p):''}">
        <span class="league-avatar">${p.trophy?image(p.trophy):'<img src="art/cup.svg" alt="">'}</span>
      </button>
      <button class="league-identity" data-l="wanted" data-player="${p.id}" aria-label="Trade with ${name}">
        <b>${name}</b><small>${title}</small><em>${p.trophy?price(p):'—'}</em>
      </button>
    </div>
    ${columns.map(([k])=>`<span class="ls-${k}" title="${full(k,p[k])}">${short(k,p[k])}</span>`).join('')}
  </div>`;
}
function visit(p) {
  const name=esc(nickname(p)), binder=shortcuts.find(s=>s.id==='binder');
  return `<section class="league-room">
    ${roomBackground()}${header(name,'VISITING')}
    <div class="league-totals">${columns.map(([k,label])=>`<div class="ls-${k}"><small>${label}</small>${full(k,p[k])}</div>`).join('')}</div>
    ${trophyCase({settings:{trophyCard:p.trophy}},price(p))}
    ${ornaments.map(item=>{
      const pos=p.items[item.id];if(!pos)return '';
      const x=pos.x??({figure:.16,squirtle:.84,bulbasaur:.84,zapdos:.5}[item.id]);
      const y=item.flying?.26:Math.max(.48,Math.min(.68,pos.y??(item.id==='bulbasaur'?.65:.49)));
      const side=item.flying?x:x<.5?Math.min(.23,x):Math.max(.77,x);
      return `<div class="guest-prop" style="left:${Math.max(.13,Math.min(side,.87))*100}%;top:${y*100}%;--scale:${pos.size};z-index:${pos.order+1}">${portrait(item)}</div>`;
    }).join('')}
    <button class="guest-book" data-l="binder" data-piece="binder" aria-label="View ${name}’s Binder">${pieceArt(binder,'visit')}</button>
  </section>`;
}
const pageCount=p=>Math.max(1,Math.ceil(p.slots.length/9));
function pages(p,page) {
  const total=pageCount(p), size=p.slots.filter(Boolean).length;
  return `<section class="guest-album">
    ${header(esc(nickname(p))+'’s Binder',count(size)+' SAVED '+(size===1?'CARD':'CARDS'))}
    ${size?`<div class="guest-pockets">${Array.from({length:9},(_,i)=>{
      const id=p.slots[page*9+i];
      return id?`<button data-l="inspect" data-i="${page*9+i}" aria-label="View ${esc(cardById[id].name)}">${image(id)}</button>`:'<span></span>';
    }).join('')}</div>`:'<div class="empty-book">No cards saved yet</div>'}
    <footer><button data-l="prev" ${page?'':'disabled'}>‹ Back</button><b>${page+1} / ${total}</b><button data-l="next" ${page+1<total?'':'disabled'}>Next ›</button></footer>
  </section>`;
}
function inspect(id) {
  const c=cardById[id];
  return `<section class="guest-inspect">${header(esc(c.name),esc(setById[c.series].name)+' · #'+esc(c.num))}${image(id,true)}</section>`;
}
function board(){
  return `<section class="league-board">
    <header>${tool('back','Back to desk')}<img src="art/cup.svg" alt="">
      <div><h1 id="league-title">Leaderboard</h1><small class="ls-count"></small> <span class="ls-live"></span></div>
      ${tool('find','Find a player')}
    </header>
    <div class="ls-search" hidden><input type="search" maxlength="24" aria-label="Find a nickname" placeholder="Find a nickname">${tool('clear','Close search')}</div>
    <div class="ls-profile"><span>You</span><strong class="ls-me"></strong>${tool('rename','Edit nickname')}<small>Name for trades<br>Card to visit</small></div>
    <div class="ls-invites" role="status" hidden></div>
    <button class="trade-entry" data-l="trades"><span aria-hidden="true">⇄</span> Trade inbox<small aria-live="polite"></small></button>
    <div class="league-columns"><span>#</span><span>Player</span>
      ${columns.map(([k,label])=>`<button data-l="sort" class="ls-${k}" data-sort="${k}">${label}<i></i></button>`).join('')}
    </div>
    <div class="league-list"></div>
    <p class="ls-note"></p>
  </section>`;
}
async function fetchStandings() {
  const data = await request('/board');
  const seen = new Set();
  const players = [];
  for (const row of data) {
    const s = summaryOf(row);
    if (!s || !playerId(row.id) || seen.has(row.id) || (s.trophy !== null && !isCard(s.trophy))) continue;
    seen.add(row.id);
    players.push({...s, id:row.id});
  }
  return cardStandings(players);
}

export function openLeague(dialog,me) {
  let trades;
  let entries=[],sort='value',direction=-1,query='',shown=40,view='board',person,page=0,card;
  let poll,debounce,connected=false,closed=false,received=false;
  let refreshing=false,queued=false,offline=false,visitId=0,scroll=0;
  const el=selector=>dialog.querySelector(selector);
  function invites(){
    const box=el('.ls-invites');
    if(!box || !me.nudges)return;
    const {items,trades}=me.nudges;
    const preview=el('.trade-entry small');
    const {count,first:sender,reply}=trades;
    const text=[
      count && (count===1?'Request from '+sender.name:count+' requests · Latest from '+sender.name),
      reply && (reply.name?reply.name+(reply.declined?' declined':' accepted'):'Cards ready to collect')
    ].filter(Boolean).join(' · ');
    if(preview.textContent!==text) preview.textContent=text;
    const first=items[0];
    box.hidden=!first;
    if(!first){box.replaceChildren();return}
    const note=`<div><strong>${esc(first.name)}</strong> · Check out my cards!${items.length>1?' (+'+(items.length-1)+' more)':''}</div>
      <button data-l="invite" data-notice="${first.id}">Visit</button>
      <button data-l="dismiss" data-notice="${first.id}">Dismiss</button>`;
    if(box.innerHTML!==note)box.innerHTML=note;
  }
  async function handleInvite(button){
    const item=me.nudges.items.find(n=>n.id===button.dataset.notice);
    if(!item)return;
    if(button.dataset.l==='invite' && !await loadDesk(item.sender))return;
    try {await me.nudges.dismiss(item.id)}
    catch {
      if(!closed && view==='board')el('.ls-note').textContent='Couldn’t dismiss this invite. Please try again.';
    }
  }
  function status(){
    const live=el('.ls-live');
    if(!live)return;
    live.classList.toggle('online',connected && received && !offline);
    live.textContent=offline?'Offline':!received?'Connecting':connected?'Live':'Reconnecting';
  }
  function rows(){
    if(view!=='board')return;
    const rank=entries.find(({p})=>p.id===me.id)?.rank;
    const term=query.toLowerCase().trim();
    const matched=entries.filter(({p})=>nickname(p).toLowerCase().includes(term));
    matched.sort((a,b)=>direction*(a.p[sort]-b.p[sort]) || a.rank-b.rank);
    el('.ls-me').textContent=(rank?'#'+rank+'  ·  ':'')+me.name;
    el('.ls-note').textContent=received && !rank && !offline
      ? 'Earn points or collect a card to join!'
      : 'Rank is by card value · Tap a heading to sort';
    el('.ls-count').textContent=received?count(entries.length)+(entries.length===1?' player':' players'):'';
    for(const b of dialog.querySelectorAll('[data-sort]')){
      const active=b.dataset.sort===sort;
      b.setAttribute('aria-pressed',active);
      b.querySelector('i').textContent=active?direction===-1?'↓':'↑':'↕';
      b.setAttribute('aria-label',(b.dataset.sort==='value'?'Card value':b.dataset.sort==='points'?'Points':'Cash')+
        (active?direction===-1?', highest first':', lowest first':'')+'. Sort '+(active && direction===-1?'lowest':'highest')+' first');
    }
    const list=el('.league-list');
    const focus=document.activeElement?.dataset;
    const pos=list.scrollTop;
    const html=matched.slice(0,shown).map(({p,rank})=>playerRow(p,rank,p.id===me.id)).join('');
    const retry=offline?'<div class="ls-empty">Can’t refresh the leaderboard.<button data-l="retry">Try again</button></div>':'';
    list.innerHTML=retry+(html || (offline?'':`<div class="ls-empty">${!received?'Finding players…':query?'No matching nicknames.':'Waiting for the first score…'}</div>`))+
      (matched.length>shown?'<button class="ls-more" data-l="more">Show more</button>':'');
    list.scrollTop=pos;
    const key=focus?.player?'player':'id';
    if(playerId(focus?.[key]))el('[data-'+key+'="'+focus[key]+'"]')?.focus({preventScroll:true});
    status();
  }
  function render(){
    if(closed)return;
    if(view==='board'){
      dialog.innerHTML=board();
      invites();
      if(query){el('.ls-search').hidden=false;el('input').value=query}
      rows();el('.league-list').scrollTop=scroll;
    }else if(view==='room'){
      dialog.innerHTML=visit(person);
      const backdrop=el('.room-backdrop');
      backdrop.dataset.wall=person.wall;
      backdrop.style.setProperty('--paint',walls.find(w=>w.id===person.wall).paint);
    }else dialog.innerHTML=view==='binder'?pages(person,page):inspect(card);
    el('[data-l=back]').focus({preventScroll:true});
  }
  async function refresh(){
    if(closed)return;
    if(refreshing){queued=true;return}
    refreshing=true;
    try{
      const data=await fetchStandings();
      if(closed)return;
      entries=data;
      received=true;offline=false;rows();
    }catch{
      if(!closed){offline=true;rows()}
    }finally{
      refreshing=false;
      if(queued&&!closed){queued=false;void refresh()}
    }
  }
  async function loadDesk(id,live=false) {
    const seq=++visitId;
    if(!live)scroll=el('.league-list').scrollTop;
    try{
      const result=publicPlayer(await request('/player/'+id),isCard);
      if(!result)throw Error('Invalid desk');
      if(closed||seq!==visitId)return;
      if(live && JSON.stringify({...result,id})===JSON.stringify(person))return;
      person={...result,id};
      if(!live){page=0;view='room'}
      page=Math.min(page,pageCount(person)-1);
      if(view!=='card')render();
      return true;
    }catch{
      if(!closed && seq===visitId && !live)el('.ls-note').textContent='Couldn’t open this desk. Tap again to retry.';
    }
  }
  function refreshVisit(){
    if(trades) trades.refresh();
    else if(view!=='board') loadDesk(person.id,true);
  }
  function live(type,data) {
    if(type!=='message'){
      connected=type==='open';
      status();
      if(connected){refresh();refreshVisit()}
      return;
    }
    if(data==='trades'){trades?.refresh();return}
    if(!playerId(data))return;
    if(trades?.playerId===data)trades.refresh();
    if(!trades && view!=='board' && data===person.id)loadDesk(data,true);
    debounce??=setTimeout(()=>{debounce=null;refresh()},200);
  }
  function leave(){
    visitId++;
    if(trades){trades.back();return}
    if(view==='board'){dialog.close();return}
    view=({room:'board',binder:'room',card:'binder'})[view];render();
  }
  dialog.className='league-screen';
  dialog.oncancel=e=>{e.preventDefault();leave()};
  function disconnect(){
    trades?.close();
    if(me.nudges)me.nudges.onchange=null;
    closed=true;clearTimeout(debounce);clearInterval(poll);
    unwatch();
    dialog.onclick=dialog.oninput=dialog.oncancel=dialog.onclose=null;dialog.replaceChildren();
  }
  dialog.onclose=disconnect;
  dialog.oninput=e=>{
    if(trades){trades.search(e.target.value);return}
    query=e.target.value;shown=40;el('.league-list').scrollTop=0;rows();
  };
  dialog.onclick=e=>{
    if(trades){trades.click(e);return}
    const b=e.target.closest('[data-l]');if(!b||b.disabled)return;
    switch(b.dataset.l){
      case 'back':leave();break;
      case 'wanted':
      case 'trades': {
        const id=b.dataset.player;
        const target=id && entries.find(({p})=>p.id===id)?.p;
        if(id && !target)return;
        visitId++;
        scroll=el('.league-list').scrollTop;
        view='trades';
        trades=openTrades(dialog,me,header,(visitDesk=false,find=false)=>{
          trades.close();trades=null;view='board';render();
          el(id?'[data-player="'+id+'"]':'[data-l=trades]')?.focus({preventScroll:true});
          if(visitDesk)loadDesk(id);
          if(find){el('.ls-search').hidden=false;el('input').value=query='';rows();el('input').focus()}
        },target);
        break;
      }
      case 'invite':case 'dismiss':void handleInvite(b);break;
      case 'rename':me.rename(()=>openLeague(dialog,me));break;
      case 'find':el('.ls-search').hidden=false;el('input').focus();break;
      case 'clear':query='';el('input').value='';el('.ls-search').hidden=true;rows();el('[data-l=find]').focus();break;
      case 'sort':direction=b.dataset.sort===sort?-direction:-1;sort=b.dataset.sort;el('.league-list').scrollTop=0;rows();break;
      case 'more':shown+=40;rows();break;
      case 'retry':refresh();break;
      case 'visit':loadDesk(b.dataset.id);break;
      case 'binder':view='binder';render();break;
      case 'prev':case 'next':page+=b.dataset.l==='prev'?-1:1;render();break;
      case 'inspect':card=person.slots[Number(b.dataset.i)];view='card';render();break;
    }
  };
  if(me.nudges)me.nudges.onchange=invites;
  render();if(!dialog.open)dialog.showModal();
  const unwatch=watchLeague(live);
  if(!connected) refresh();
  poll=setInterval(()=>{if(!closed && leagueActive() && (!connected || offline)){refresh();refreshVisit()}},15000);
}
