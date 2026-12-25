import { leagueActive, request, watchLeague } from './league-connection.mjs';
import { cardStandings } from './standings.mjs';
import { nickname, playerId, summaryOf, publicPlayer } from './league-rules.mjs';
import { isCard } from './league-player.mjs';
import { cardById, setById, escapeText as esc } from './library.mjs';
import { availablePrices, cashText, loadMarket, marketReady, marketUpdates } from './card-market.mjs';
import { binderPages, cardCents, pocketsPerPage } from './progress.mjs';
import { cardFace } from './collectibles.mjs';
import { roomBackground, walls, ornaments, shortcuts, pieceArt } from './desk-art.mjs';
import { portrait } from './companion.mjs';
import { trophyCase } from './trophy-case.mjs';
import { openTrades, playerLink, playerTrades } from './trades.mjs';

const columns=[['cash','Cash'],['value','Cards'],['points','Points']];
const icons={rename:'M4 16L16 4l4 4L8 20l-5 1zM13 7l4 4',back:'M15 5l-7 7 7 7',find:'M18 10A8 8 0 1 1 2 10a8 8 0 1 1 16 0M16 16l6 6',clear:'M5 5l14 14M5 19L19 5'};
const tool=(action,label)=>`<button class="league-square" data-l="${action}" aria-label="${label}"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="${icons[action]}"/></svg></button>`;
const header=(title,note,action='')=>`<header>${tool('back','Back')}<div><small>${note}</small><h1 id="league-title">${title}</h1></div>${action}</header>`;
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
      <button class="league-identity" data-l="visit" data-player="${p.id}" aria-label="Visit ${name}">
        <b>${name}</b><small>${title}</small><em>${p.trophy?price(p):'—'}</em>
      </button>
    </div>
    ${columns.map(([k])=>`<span class="ls-${k}" title="${full(k,p[k])}">${short(k,p[k])}</span>`).join('')}
  </div>`;
}
function visit(p) {
  const name=esc(nickname(p)), binder=shortcuts.find(s=>s.id==='binder');
  return `<section class="league-room">
    ${roomBackground()}${header(name,'PLAYER HOME','<button class="trade-primary" data-l="wanted">Trades &amp; gifts</button>')}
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
    <button class="guest-wants" data-l="wishes" aria-label="View ${name}’s Want Cards">
      <span aria-hidden="true">♥</span> Want Cards · ${p.wants.length}
    </button>
  </section>`;
}
function wishes(p,owned) {
  return `<section class="guest-album">
    ${header(esc(nickname(p))+'’s Want Cards','♥ WANT CARDS')}
    ${p.wants.length?`<div class="want-pockets">${p.wants.map((id,i)=>{
      const c=cardById[id];
      return `<button data-l="wish" data-i="${i}">
        <span class="pocket-art" aria-hidden="true">${image(id)}</span>
        <b>${esc(c.name)}</b><small>${esc(setById[c.series].code)} · #${esc(c.num)}</small>
        <strong>${owned[id]?'You own this':'<span class="guest-price" data-price="'+esc(id)+'"></span>'}</strong>
      </button>`;
    }).join('')}</div>`:'<div class="empty-book">No Want Cards yet</div>'}
    <p>${p.wants.length?'Tap a card to see the exact print and value.':'Choose up to four cards in the Pokédex.'}</p>
  </section>`;
}
function pages(p,page) {
  const total=binderPages(p.slots), size=p.slots.filter(Boolean).length;
  return `<section class="guest-album">
    ${header(esc(nickname(p))+'’s Binder',count(size)+' SAVED '+(size===1?'CARD':'CARDS')+' · EST. VALUE')}
    ${size?`<div class="guest-pockets">${Array.from({length:pocketsPerPage},(_,i)=>{
      const index=page*pocketsPerPage+i, id=p.slots[index];
      return id?`<button data-l="inspect" data-i="${index}"><span class="pocket-art" aria-hidden="true">${image(id)}</span>
        <span class="guest-price" data-price="${esc(id)}"></span></button>`:'<span></span>';
    }).join('')}</div>`:'<div class="empty-book">No cards saved yet</div>'}
    <footer><button data-l="prev" ${page?'':'disabled'}>‹ Back</button><b>${page+1} / ${total}</b><button data-l="next" ${page+1<total?'':'disabled'}>Next ›</button></footer>
  </section>`;
}
function inspect(id, wish=false) {
  const c=cardById[id], set=setById[c.series];
  return `<section class="guest-inspect">
    ${header(esc(c.name),esc(set.name)+' · '+(set.lang==='ja'?'JP':'EN')+' #'+esc(c.num))}
    <div class="inspect-art">${image(id,true)}</div>
    <footer><div><small>Est. value</small><strong class="guest-price" data-price="${esc(id)}"></strong></div>
      ${wish?'<strong class="want-heart">♥ Want Card</strong>':
        '<button class="trade-primary" data-l="trade-card" disabled>Trade</button><p role="status">Checking availability…</p>'}</footer>
  </section>`;
}
function board(){
  return `<section class="league-board">
    <header>${tool('back','Back to desk')}<img src="art/cup.svg" alt="">
      <div><h1 id="league-title">Leaderboard</h1><small class="ls-count"></small> <span class="ls-live"></span></div>
      ${tool('find','Find a player')}
    </header>
    <div class="ls-search" hidden><input type="search" maxlength="24" aria-label="Find a nickname" placeholder="Find a nickname">${tool('clear','Close search')}</div>
    <div class="ls-profile"><span>You</span><button class="ls-me player-link" data-l="visit"></button>${tool('rename','Edit nickname')}<small>Tap a name<br>to visit</small></div>
    <div class="ls-invites" role="status" hidden></div>
    <div class="trade-entry"><button data-l="trades"><span aria-hidden="true">⇄</span> Trade inbox</button><small aria-live="polite"></small></div>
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

export function openLeague(dialog,me,visitPlayer,packAction) {
  let trades, availability, visitFocus, fromInbox=false;
  let tradeCheck=0;
  let entries=[],sort='value',direction=-1,query='',shown=40,view='board',person,page=0,card;
  let poll,debounce,connected=false,closed=false,received=false;
  let refreshing=false,queued=false,offline=false,visitId=0,scroll=0;
  const el=selector=>dialog.querySelector(selector);
  function invites(){
    const box=el('.ls-invites');
    if(!box || !me.nudges)return;
    const {items,trades}=me.nudges;
    const preview=el('.trade-entry small');
    const {count,first:latest,reply,gift}=trades;
    const text=[
      gift && ((gift.count===1?'Gift from ':gift.count+' gifts · Latest from ')+playerLink(gift.sender,gift.name)),
      count && ((count===1?(latest.gift?'Gift from ':'Request from '):count+' requests · Latest from ')+playerLink(latest.sender,latest.name)),
      reply && (reply.name?playerLink(reply.recipient,reply.name)+(reply.gift?
        (reply.declined?' returned your gift':' collected your gift'):(reply.declined?' declined':' accepted')):'Cards added')
    ].filter(Boolean).join(' · ');
    if(preview.innerHTML!==text) preview.innerHTML=text;
    const first=items[0];
    box.hidden=!first;
    if(!first){box.replaceChildren();return}
    const note=`<div><strong>${playerLink(first.sender,first.name)}</strong> · Check out my cards!${items.length>1?' (+'+(items.length-1)+' more)':''}</div>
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
    el('.ls-me').disabled=!rank;
    el('.ls-me').dataset.player=me.id;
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
    const focus=list.contains(document.activeElement)?document.activeElement.dataset:null;
    const pos=list.scrollTop;
    const html=matched.slice(0,shown).map(({p,rank})=>playerRow(p,rank,p.id===me.id)).join('');
    const retry=offline?'<div class="ls-empty">Can’t refresh the leaderboard.<button data-l="retry">Try again</button></div>':'';
    list.innerHTML=retry+(html || (offline?'':`<div class="ls-empty">${!received?'Finding players…':query?'No matching nicknames.':'Waiting for the first score…'}</div>`))+
      (matched.length>shown?'<button class="ls-more" data-l="more">Show more</button>':'');
    list.scrollTop=pos;
    const key=focus?.player?'player':'id';
    if(playerId(focus?.[key]))list.querySelector('[data-'+key+'="'+focus[key]+'"]')?.focus({preventScroll:true});
    status();
  }
  function updatePrices(failed=false) {
    if(closed || !['binder','card','wishes','wish'].includes(view))return;
    const prices=availablePrices();
    for(const label of dialog.querySelectorAll('[data-price]')) {
      const id=label.dataset.price, cents=cardCents(prices,id);
      const text=cents?cashText(cents):marketReady()?'No price':failed?'Unavailable':'Loading…';
      label.textContent=text;
      label.closest('[data-l=inspect]')?.setAttribute('aria-label','View '+cardById[id].name+' · '+text);
    }
  }
  function showPrices() {
    if(closed || !['binder','card','wishes','wish'].includes(view))return;
    updatePrices();
    if(!marketReady())loadMarket().then(()=>updatePrices(),()=>updatePrices(true));
  }
  async function checkCard() {
    const seq=++tradeCheck, button=el('[data-l=trade-card]'), note=el('.guest-inspect [role=status]');
    availability=null;
    button.disabled=true;
    button.textContent='Trade';
    if(person.id===me.id) {
      note.textContent='This is your card. Visit another player to trade.';
      return;
    }
    note.textContent='Checking availability…';
    try {
      const [data]=await Promise.all([playerTrades(me,person.id),loadMarket()]);
      if(closed || seq!==tradeCheck || !button.isConnected)return;
      const spare=data.cards.find(([id])=>id===card)?.[1];
      if(data.busy)note.textContent='You already have a request waiting for a reply. Check your trade inbox.';
      else if(!person.slots.includes(card))note.textContent='This card is no longer in their Saved Binder.';
      else if(person.trophy===card)note.textContent='This is their trophy card. Trophies are protected.';
      else if(!spare)note.textContent='Unavailable for trade. Starred cards and cards being opened are protected.';
      else {
        availability=data;
        button.disabled=false;
        note.textContent=spare+(spare===1?' copy':' copies')+' available';
      }
    } catch {
      if(closed || seq!==tradeCheck || !button.isConnected)return;
      note.textContent='Couldn’t check this trade. Check your connection and try again.';
      button.textContent='Retry';
      button.disabled=false;
    }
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
    }else {
      dialog.innerHTML=view==='binder'?pages(person,page):view==='wishes'?wishes(person,me.getState().owned):inspect(card,view==='wish');
      showPrices();
      if(view==='card')void checkCard();
    }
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
    if(!playerId(id))return;
    const seq=++visitId;
    if(!live)scroll=el('.league-list').scrollTop;
    try{
      const desk=await request('/player/'+id).catch(error=>{
        // A gift recipient may not have earned a place on the public board yet.
        if(error.message!=='Unavailable')throw error;
        return me.privateRequest('/trades?desk='+id);
      });
      const result=publicPlayer(desk,isCard);
      if(!result || desk.id!==id)throw Error('Invalid desk');
      if(closed||seq!==visitId)return;
      // A change to spare counts alone leaves the public desk unchanged.
      if(live && view!=='card' && JSON.stringify({...result,id})===JSON.stringify(person))return;
      person={...result,id};
      if(!live){page=0;view='room'}
      if(view==='wish' && !person.wants.includes(card))view='wishes';
      page=Math.min(page,binderPages(person.slots)-1);
      if(view!=='card')render();
      else void checkCard();
      return true;
    }catch{
      if(!closed && seq===visitId && !live)el('.ls-note').textContent='Couldn’t open this desk. Tap again to retry.';
    }
  }
  function refreshVisit(){
    if(trades) trades.refresh();
    else if(view!=='board')loadDesk(person.id,true);
  }
  function live(type,data) {
    if(type!=='message'){
      connected=type==='open';
      status();
      if(connected){refresh();refreshVisit()}
      return;
    }
    if(data!=='trades' && !playerId(data))return;
    if(data==='trades' || trades?.playerId===data)trades?.refresh();
    if(!trades && view!=='board' && (data===person.id || data==='trades'))loadDesk(person.id,true);
    debounce??=setTimeout(()=>{debounce=null;refresh()},200);
  }
  function showTrades(target, start) {
    visitId++;
    if(view==='board')scroll=el('.league-list').scrollTop;
    view='trades';
    trades=openTrades(dialog,me,header,(go,id)=>{
      trades.close();
      trades=null;
      if(go==='close'){dialog.close();return}
      if(target) {
        view=go==='card'?'card':'room';
        render();
        if(view==='room') {
          el('[data-l=wanted]').focus({preventScroll:true});
          void loadDesk(target.id,true);
        }
        return;
      }
      view='board';
      render();
      el('[data-l=trades]').focus({preventScroll:true});
      if(go==='desk') {
        fromInbox=true;
        void loadDesk(id);
      } else if(go==='find') {
        el('.ls-search').hidden=false;el('input').value=query='';rows();el('input').focus();
      }
    },target,start);
  }
  function leave(){
    visitId++;
    if(trades){trades.back();return}
    if(view==='board'){dialog.close();return}
    if(view==='room' && fromInbox) {
      fromInbox=false;
      showTrades();
      return;
    }
    const previous=view;
    view=({room:'board',binder:'room',card:'binder',wishes:'room',wish:'wishes'})[view];render();
    if(view==='board' && visitFocus)el(visitFocus)?.focus({preventScroll:true});
    if(view==='room')el(previous==='wishes'?'.guest-wants':'.guest-book').focus({preventScroll:true});
    if(view==='wishes')el('[data-i="'+person.wants.indexOf(card)+'"]')?.focus({preventScroll:true});
    if(view==='binder')el('[data-i="'+person.slots.indexOf(card)+'"]')?.focus({preventScroll:true});
  }
  dialog.className='league-screen';
  // WebKit can send a non-cancelable dialog close after repeated Escape presses.
  dialog.onkeydown=e=>{
    if(e.key!=='Escape' || e.isComposing || e.defaultPrevented)return;
    if(e.target.matches('input[type=search]') && e.target.value)return;
    e.preventDefault();
    if(!e.repeat)leave();
  };
  dialog.oncancel=e=>{e.preventDefault();leave()};
  function disconnect(){
    trades?.close();
    if(me.nudges)me.nudges.onchange=null;
    closed=true;clearTimeout(debounce);clearInterval(poll);
    marketUpdates.removeEventListener('change',showPrices);
    unwatch();
    dialog.onclick=dialog.oninput=dialog.onkeydown=dialog.oncancel=dialog.onclose=null;dialog.replaceChildren();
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
      case 'trades':showTrades();break;
      case 'wanted':showTrades(person);break;
      case 'trade-card':
        if(availability)showTrades(person,{data:availability,card});
        else {showPrices();void checkCard()}
        break;
      case 'invite':case 'dismiss':void handleInvite(b);break;
      case 'rename':me.rename(()=>openLeague(dialog,me));break;
      case 'find':el('.ls-search').hidden=false;el('input').focus();break;
      case 'clear':query='';el('input').value='';el('.ls-search').hidden=true;rows();el('[data-l=find]').focus();break;
      case 'sort':direction=b.dataset.sort===sort?-direction:-1;sort=b.dataset.sort;el('.league-list').scrollTop=0;rows();break;
      case 'more':shown+=40;rows();break;
      case 'retry':refresh();break;
      case 'visit': {
        const id=b.dataset.player ?? b.dataset.id;
        if(!playerId(id))return;
        fromInbox=false;
        visitFocus=b.matches('.ls-me')?'.ls-me':b.dataset.id?'[data-id="'+id+'"]':'.league-identity[data-player="'+id+'"]';
        loadDesk(id);break;
      }
      case 'binder':view='binder';render();break;
      case 'wishes':view='wishes';render();break;
      case 'wish':card=person.wants[Number(b.dataset.i)];view='wish';render();break;
      case 'prev':case 'next':page+=b.dataset.l==='prev'?-1:1;render();break;
      case 'inspect':card=person.slots[Number(b.dataset.i)];view='card';render();break;
    }
  };
  marketUpdates.addEventListener('change',showPrices);
  if(me.nudges)me.nudges.onchange=invites;
  render();if(!dialog.open)dialog.showModal();
  const unwatch=watchLeague(live);
  if(!connected) refresh();
  if(playerId(visitPlayer))void loadDesk(visitPlayer);
  if(packAction)showTrades(null,packAction);
  poll=setInterval(()=>{if(!closed && leagueActive() && (!connected || offline)){refresh();refreshVisit()}},15000);
}
