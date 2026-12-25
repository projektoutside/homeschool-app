import { signedIn } from './league-connection.mjs';
import { nickname, playerId, validAlias } from './league-rules.mjs';
import { bundledCardCount, cardById, isLeagueSet, setById, normalize, escapeText as esc } from './library.mjs';
import { cardFace, rarityLabel } from './collectibles.mjs';
import { availablePrices, cashText, loadMarket } from './card-market.mjs';
import { cardCents, sealedBoxes } from './progress.mjs';
import { loadCatalog, matchesPrint } from './print-binder.mjs';
import { countsOf, hasSpares, lastCopies, tradeLimit, tradePageSize, tradeStock, tradeValues, validTrade } from './trade-rules.mjs';
import { hasPacks, isGift, isPack, validPack } from './pack-trades.mjs';
import { productFor, rules } from './catalog.mjs';
import { productArt } from './products.mjs';

const known = id => Object.hasOwn(cardById,id) && cardById[id].series !== 'archive';
const validOffer = o => o && playerId(o.id) && validTrade(o,known,isLeagueSet);
const spareNote = 'You can trade your last copy from Saved Binder. Stars, trophies and cards being opened stay protected.';
const loadError = 'Could not load trades. Check your connection and tap Refresh.';
const actionLabel = { post:'Send request', accept:'Accept trade', decline:'Decline request',
  cancel:'Cancel request' };
const success = { post:'Request sent! Your offer is on hold.', accept:'Trade complete!', decline:'Request declined.',
  cancel:'Request canceled. Your items are back in your Binder.' };
const giftAction = {post:'Send gift', accept:'Collect gift', decline:'Return gift', cancel:'Take gift back'};
const giftSuccess = {post:'Gift delivered! +1 energy',accept:'Gift collected! Find it in Binder → Packs.',
  decline:'Gift returned to sender.',cancel:'Your packs are back in Binder → Packs.'};

// Older inbox responses have names only. Never guess an identity from a nickname.
export function playerLink(id, name) {
  return playerId(id) ? `<button class="player-link" data-l="visit" data-player="${id}">${esc(name)}</button>` : esc(name);
}

export async function playerTrades(me, player) {
  const result=await me.privateRequest('/trades?player='+player);
  const {id,name,nudge,offer,cards,packs,busy}=result;
  if(id!==player || !validAlias(name) || ![null,'ready','sent'].includes(nudge) || typeof busy!=='boolean' ||
    !Array.isArray(cards) || !cards.every(([id,n])=>known(id) && Number.isInteger(n) && n>=1 && n<=tradeLimit) ||
    (packs!==undefined && (!Array.isArray(packs) || !packs.every(([id,n])=>validPack(id,isLeagueSet) && Number.isInteger(n) && n>=1 && n<=tradeLimit))) ||
    (offer!==null && (!validOffer(offer) || offer.name!==name))) throw Error('invalid');
  return {...result,offers:result.offers??(offer?[offer]:[])};
}

function packInfo(id) {
  const [,kind,key]=id.split(':');
  const type=kind==='master'?'Master Ball':kind==='practice'?'Practice':'Booster';
  return {set:setById[key],type,size:kind==='practice'?rules.packSize:rules.collectorSize};
}
function itemFace(id,large=false) {
  if(isPack(id))return `<div class="trade-wrapper">${productArt(productFor('booster'),packInfo(id).set.id)}</div>`;
  return cardFace(cardById[id],large,false,{catalogOnly:true,trackTrade:true});
}
function printInfo(id, prices, count=1) {
  if(isPack(id)) {
    const {set,type,size}=packInfo(id);
    return `<div class="trade-print"><strong>${count>1?count+' × ':''}${esc(set.name)}</strong>
      <small>${set.lang==='ja'?'JP':'EN'} · ${size} cards</small><b>${type} pack</b></div>`;
  }
  const c = cardById[id], set = setById[c.series];
  const price = cardCents(prices,id), rarity=rarityLabel(c);
  return `<div class="trade-print"><strong>${count>1?count+' × ':''}${esc(c.name)}</strong>
    <small>${set.lang === 'ja' ? 'JP' : 'EN'} · ${esc(set.name)} #${esc(c.num)}${rarity?' · '+esc(rarity):''}</small>
    <b>${price ? cashText(price)+(count>1?' each':'') : 'No price'}</b></div>`;
}
function total({cents,missing}) {
  if(!missing) return cashText(cents);
  return cents ? cashText(cents)+' + ?' : 'No price';
}
function timestamp(time) {
  if(!Number.isSafeInteger(time))return '';
  return '<time>'+new Date(time).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})+'</time>';
}
function comparison({send,receive,difference}) {
  const missing=send.missing+receive.missing;
  const text=missing ? `Difference unknown · ${missing} unpriced ${missing===1?'card':'cards'}`
    : difference===0 ? 'Equal card value'
    : difference>0 ? `You get ${cashText(difference)} more in card value`
    : `You give ${cashText(-difference)} more in card value`;
  return `<div class="trade-difference ${difference>0?'gain':difference<0?'loss':''}">${text}</div>`;
}
function pair({give,want,declined,filled}, mine, prices, large = false) {
  const [send,receive]=mine?[give,want]:[want,give];
  const values=tradeValues(send,receive,id=>cardCents(prices,id));
  const multiple=give.length>1 || want.length>1;
  const packs=hasPacks({give,want});
  function side(ids, label, sum) {
    const single=ids.length===1 && Math.max(give.length,want.length)>=3;
    const cards=Array.from(countsOf(ids),([id,count])=>`<div class="trade-item">
      ${itemFace(id,large && (!multiple || single))}${printInfo(id,prices,count)}</div>`);
    return `<div class="trade-side ${single?'single':''}"><span>${label} · ${ids.length}</span>
      ${packs?'':'<strong>'+total(sum)+'</strong>'}${cards.join('')}</div>`;
  }
  if(isGift({give,want})) {
    const label=declined?'Gift returned':filled?'Gift delivered':mine?'You give':'You get';
    return `<div class="trade-summary gift-summary ${multiple?'multi':''}">${side(give,label,values.send)}
      <p>Nothing owed in return.</p></div>`;
  }
  if(declined || filled) return `<div class="trade-summary ${multiple?'multi':''}">${declined
    ?side(give,packs?'Returned':'Cards returned',values.send):side(want,packs?'Received':'Cards received',values.receive)}</div>`;
  return `<div class="trade-summary ${multiple?'multi':''}"><div class="trade-pair">
    ${side(send,'You give',values.send)}<span aria-hidden="true">⇄</span>
    ${side(receive,'You get',values.receive)}</div>${packs?'':comparison(values)}</div>`;
}

export function openTrades(dialog, me, header, exit, target, start) {
  const el = selector => dialog.querySelector(selector);
  let view='list', data, draft, action, query='', shown=16, offset=0, message='';
  let closed=false, busy=false, sequence=0, timer;
  let confirmation='', confirmationTimer;
  const seen=new Set();
  let folder='inbox', shortcut=start?.pack?start:null, people=[];
  const sectionNames={inbox:'Inbox',sent:'Sent',history:'History'};
  function screen(title, note, body) {
    clearTimeout(confirmationTimer);
    confirmation='';
    dialog.innerHTML=`<section class="trade-board">${header(title,note)}${body}</section>`;
    el('[data-l=back]').focus({preventScroll:true});
  }
  function list(receipt='') {
    start=null;
    view='list';
    const actions=target ? `<button data-t="desk">Visit desk</button>
      <button class="trade-primary" data-t="nudge" hidden>Nudge</button>`
      : '<button class="trade-primary" data-t="find">Find a player</button>';
    screen(target?playerLink(target.id,nickname(target)):'Trade inbox',target?'PLAYER':'LEADERBOARD',`<div class="trade-tools">
      ${actions}
      <button data-t="refresh">Refresh</button>
      </div>
      ${target?`<div class="trade-actions">
        <button class="trade-primary" data-t="new" hidden>Trade cards</button>
        <button class="trade-primary" data-t="packs" hidden>Trade packs</button>
        <button data-t="gift" hidden>Gift packs</button></div>`:''}
      ${target?'':'<div class="trade-tabs mail-tabs" role="group" aria-label="Trade folders"></div>'}
      <p role="status"></p><div class="trade-feed"></div>`);
    if(receipt) showConfirmation(receipt);
    renderList();
    refresh();
  }
  function showConfirmation(text) {
    clearTimeout(confirmationTimer);
    confirmation=text;
    confirmationTimer=setTimeout(()=>{
      confirmation='';
      renderStatus();
    },5000);
  }
  function renderStatus() {
    const status=el('[role=status]');
    const text=[confirmation,message].filter(Boolean).join(' ') || (data ? '' : 'Finding trades…');
    if(status.textContent!==text) status.textContent=text;
  }
  function renderList() {
    const feed=el('.trade-feed');
    const pos=feed.scrollTop;
    const focus=document.activeElement?.dataset;
    renderStatus();
    if(target) {
      const nudge=el('[data-t=nudge]');
      nudge.hidden=!data?.nudge;
      nudge.disabled=data?.nudge!=='ready';
      nudge.textContent=data?.nudge==='sent'?'Nudge sent':'Nudge';
      el('[data-t=new]').hidden=!data?.cards.length;
      el('[data-t=packs]').hidden=!data?.packs?.length;
      el('[data-t=gift]').hidden=!data?.packs || data.busy || target.id===me.id;
      if(data)el('#league-title .player-link').textContent=data.name;
    }
    if(!data) return;
    const {mine,offers,more,counts,history=[]}=data;
    const sent=data.sent?[...data.sent]:(mine?[mine]:[]);
    if(target && mine?.delivery && !sent.length)sent.push(mine);
    if(!target) {
      const badges={inbox:counts?.inbox,sent:counts?.sent,history:counts?.unread};
      el('.mail-tabs').innerHTML=Object.entries(sectionNames).map(([id,label])=>
        `<button data-t="folder" data-folder="${id}" aria-pressed="${id===folder}">${label}${badges[id]?' · '+badges[id]:''}</button>`).join('');
    }
    const spares=tradeStock(me.getState()), prices=availablePrices();
    const offerRow=(offer,own)=>{
      const available=own || hasSpares(spares,offer.want);
      const gift=isGift(offer), packs=hasPacks(offer);
      const name=playerLink(own?offer.recipient:target?.id ?? offer.sender,offer.name || 'Player');
      if(offer.instant)return `<article class="trade-row"><div class="trade-caption">
        <strong>Gift from ${name}</strong>${timestamp(offer.created)}</div>
        ${pair({...offer,filled:true},false,prices)}
        <p>You’ve been gifted ${offer.give.length===1?'this Pokémon pack':'these Pokémon packs'} by ${esc(offer.name)}. Already in Binder → Packs.</p>
        <div class="mail-controls"><button data-t="read" data-offer="${offer.id}">Mark as read</button></div></article>`;
      let label='From '+name, button=available?'Review trade':'Check Saved Binder';
      if(gift) {label='Gift from '+name;button='View gift'}
      else if(!available && packs)button='Items unavailable';
      if(own) {
        if((offer.declined || offer.filled) && !offer.delivery)
          return '<p>Delivery pending. Check your save space and reopen the game to retry.</p>';
        label=offer.declined?name+' declined':offer.filled?(offer.name?name+' accepted':'Trade complete')
          :offer.recipient?'Waiting for '+name:'Previous public request';
        button=offer.declined || offer.filled?'':actionLabel.cancel;
        if(gift) {
          label=offer.declined?name+' returned your gift':offer.filled?name+' collected your gift':'Gift for '+name;
          button=offer.delivery?'':giftAction.cancel;
        }
      }
      const boxReady = own && offer.filled && !offer.declined &&
        offer.want.some(id => !isPack(id) && sealedBoxes(me.getState()).includes(cardById[id].series));
      return `<article class="trade-row ${own?'own':''}"><div class="trade-caption">
        <strong>${label}</strong>${timestamp(offer.created)}
        </div>${pair(offer,own,prices)}
        ${own && offer.recipient && !offer.delivery ? '<p>On hold. You can cancel until they reply.</p>' : ''}
        <div class="mail-controls">
        ${own?'':`<button data-t="decline" data-offer="${offer.id}">${gift?'Return':'Decline'}</button>`}
        ${button?'<button data-t="review" data-offer="'+offer.id+'" '+(available?'':'disabled')+'>'+button+'</button>':''}
        ${own || !available?'':`<button class="trade-primary" data-t="accept" data-offer="${offer.id}">${gift?'Collect':'Accept'}</button>`}
        </div>
        ${boxReady ? '<p>Set complete! Your sealed 1999 box is in Binder → Packs.</p>' : ''}</article>`;
    };
    let hint='';
    if(target && target.id!==me.id) {
      if(data.busy && !mine) hint='You already have a request. Check your trade inbox.';
      else if(!data.busy && !data.packs) hint='Pack sharing unlocks when this player opens the updated game.';
      else if(!data.busy && !data.packs.length && !data.cards.length) hint='No items to request. You can still send a gift.';
    }
    const empty=!offers.length && !sent.length && !history.length && !offset;
    feed.innerHTML=offers.map(o=>offerRow(o,false)).join('')+sent.map(o=>offerRow(o,true)).join('')+
      history.map(o=>{
        const gift=isGift(o), status=o.instant?'Delivered':o.status===3?'Canceled':o.status===2?(gift?'Returned':'Declined'):(gift?'Collected':'Accepted');
        return `<article class="trade-row"><div class="trade-caption"><strong>${o.own?'To':'From'} ${playerLink(o.other,o.name)}</strong>${timestamp(o.finished)}</div>
          <b class="mail-state" data-state="${o.status}">${gift?'Gift':'Trade'} · ${status}</b>
          ${pair(o.instant?{...o,filled:true}:o,o.own,prices)}</article>`;
      }).join('')+
      (offset || more ? `<div class="trade-tools"><button data-t="prev" ${offset?'':'disabled'}>Previous</button>
        <button data-t="next" ${more?'':'disabled'}>Next</button></div>` : '')+
      (empty?`<div class="trade-empty"><img src="art/card-back.png" alt=""><strong>${target?'No open request right now':folder==='history'?'No completed exchanges yet':folder==='sent'?'Nothing waiting for a reply':'No trade requests yet'}</strong>
        ${target && data.packs && !data.busy?'<p>Trade for something you want or give packs for free.</p>':target?'':'<p>Tap a name, then Trades &amp; gifts to send a pack or swap cards and packs.</p>'}</div>`:'')+
      (hint?'<p>'+hint+'</p>':'')+
      (!signedIn && !target?'<p>Guest trades stay on this device. Keep your game data to receive trades and gifts.</p>':'');
    feed.scrollTop=pos;
    const unread=history.filter(o=>o.unread);
    if(mine?.delivery && !mine.delivery.seen)unread.push(mine);
    const reading=unread.filter(o=>!seen.has(o.id));
    if(reading.length)void Promise.all(reading.map(async({id})=>{
      seen.add(id);
      try {await me.nudges.seen(id);return true}
      catch {seen.delete(id);return false}
    })).then(results=>{
      if(closed || !results.some(Boolean) || view!=='list' || folder!=='history')return;
      clearTimeout(timer);
      timer=setTimeout(refresh,200);
    });
    if(playerId(focus?.offer)) el('[data-t="'+focus.t+'"][data-offer="'+focus.offer+'"]')?.focus({preventScroll:true});
  }
  async function refresh() {
    if(closed || view!=='list' || busy) return;
    const seq=++sequence;
    try {
      const request=target ? playerTrades(me,target.id) : me.privateRequest('/trades?offset='+offset+'&folder='+folder+'&gifts=1');
      const [result]=await Promise.all([request,loadMarket()]);
      if((result.mine && (!validOffer(result.mine) || (result.mine.recipient!==null &&
          (!playerId(result.mine.recipient) || !validAlias(result.mine.name))))) || !Array.isArray(result.offers) ||
          !result.offers.every(o=>validOffer(o) && validAlias(o.name)) ||
          ![...(result.sent??[]),...(result.history??[])].every(o=>validOffer(o) && validAlias(o.name??'Player')) ||
          (result.history??[]).some(o=>![1,2,3].includes(o.status)) ||
          Object.values(result.counts??{}).some(n=>!Number.isSafeInteger(n))) throw Error('invalid');
      if(seq!==sequence || closed || view!=='list' || busy) return;
      if(offset && !result.offers.length && !result.sent?.length && !result.history?.length) {
        offset=Math.max(0,offset-tradePageSize);
        return refresh();
      }
      if(data || message===loadError) message='';
      // A fast reply supersedes the hold notice. Ordinary refreshes leave the timer alone.
      if(result.mine?.delivery && (confirmation===success.post ||
          (data?.mine?.id===result.mine.id && !data.mine.delivery)))
        showConfirmation(isGift(result.mine)?(result.mine.declined?'Gift returned to Binder → Packs.':'Gift collected!')
          :hasPacks(result.mine)?(result.mine.declined?'Your offer is back in your Binder.':'Trade complete! Check your Binder.')
          :result.mine.declined?'Your cards are back.':'Trade complete! Cards added automatically.');
      data=result;
    } catch {
      if(seq!==sequence || closed || view!=='list' || busy) return;
      data=null;
      message=loadError;
      el('.trade-feed').replaceChildren();
    }
    renderList();
  }
  let pool, limits, gifting, showingPacks;
  function showPeople() {
    const term=normalize(query);
    const matches=people.filter(p=>normalize(p.name).includes(term));
    el('.trade-feed').innerHTML=matches.map(p=>
      `<button class="mail-person" data-t="person" data-player="${p.id}"><b>${esc(p.name)}</b><span>Choose ›</span></button>`).join('')+
      (matches.length?'':'<p>No matching players. Search for their Booster Math name.</p>');
  }
  async function recipients(hint='') {
    const seq=++sequence;
    view='people';
    target=null;
    query='';
    people=[];
    gifting=shortcut.mode==='gift';
    screen(gifting?'Send as Gift':'Trade it','CHOOSE A PLAYER',
      `<div class="mail-pack">${itemFace(shortcut.pack)}${printInfo(shortcut.pack)}</div>
        <input type="search" aria-label="Find a player" placeholder="Search by player name" maxlength="20" autocomplete="off">
        <p role="status">Finding players…</p><div class="trade-feed"></div>`);
    try {
      const result=await me.privateRequest('/trades?players=1');
      if(seq!==sequence || closed)return;
      people=result.people.filter(p=>playerId(p.id) && p.id!==me.id && validAlias(p.name));
      el('[role=status]').textContent=hint;
      showPeople();
    } catch {
      if(seq===sequence && !closed)el('[role=status]').innerHTML='Connect to find players. Your pack is safe. <button data-t="retry-people">Retry</button>';
    }
  }
  async function selectPerson(id) {
    const person=people.find(p=>p.id===id);
    if(!person)return;
    const seq=++sequence;
    const note=el('[role=status]');
    note.textContent='Checking packs…';
    try {
      const result=await playerTrades(me,id);
      if(closed || seq!==sequence)return;
      if(!tradeStock(me.getState()).has(shortcut.pack)) {
        note.textContent='Your packs changed. Pick an available pack in Binder → Packs.';
        return;
      }
      if(!result.packs || result.busy){
        note.textContent='This player is not ready to share packs yet.';
        return;
      }
      if(!gifting && !result.packs.some(([pack])=>pack!==shortcut.pack)){
        note.textContent=result.name+' has no different packs available. They may need to open the updated game to sync their packs.';
        return;
      }
      data=result;
      target={id,alias:data.name};
      draft={give:[shortcut.pack],want:[],recipient:id,name:data.name};
      if(gifting)review('post',draft);
      else choose('want',true);
    } catch {
      if(!closed && seq===sequence) note.textContent='Could not load this player. Try again.';
    }
  }
  function begin(card, mode='cards') {
    draft={want:card?[card]:[],give:[],recipient:target.id,name:data.name};
    gifting=mode==='gift';
    message='';
    choose(gifting?'give':'want',mode!=='cards');
  }
  function choose(step, packs=draft[step].some(isPack)) {
    view=step;
    query='';
    shown=16;
    const want=step==='want', state=me.getState();
    limits=want?new Map([...data.cards,...(data.packs??[])]):tradeStock(state);
    if(shortcut)for(const id of limits.keys())if(!isPack(id) || id===shortcut.pack)limits.delete(id);
    for(const id of limits.keys())
      if((!want && draft.want.includes(id)) || (isPack(id) && (!data.packs || !validPack(id,isLeagueSet))))limits.delete(id);
    const packIds=[...limits.keys()].filter(isPack);
    const cards=limits.size>packIds.length;
    showingPacks=gifting || (!!packIds.length && (packs || !cards));
    pool=showingPacks?packIds.map(id=>{
      const {type,set,size}=packInfo(id);
      return {id,search:normalize([set.name,set.code,set.lang,type,size].join(' '))};
    }):loadCatalog().entries.slice(0,bundledCardCount).filter(c=>limits.has(c.id));
    const tabs=!gifting && cards && packIds.length?`<div class="trade-tabs" role="group" aria-label="Choose items">
      <button data-t="show-cards" aria-pressed="${!showingPacks}">Cards</button>
      <button data-t="show-packs" aria-pressed="${showingPacks}">Packs</button></div>`:'';
    const title=gifting?'Gift to '+esc(data.name):want?esc(data.name)+'’s Binder':showingPacks?'Your packs':'Your Saved Binder';
    const hint=shortcut?'You give 1 '+esc(packInfo(shortcut.pack).set.name)+' pack. Choose what you want in return.':gifting?'Choose up to 4 unopened packs. Your friend receives them for free.'
      :showingPacks?'Tap a pack to add one. Tap again to add another.':want?'Tap to add a card. Tap again for another copy.':spareNote;
    screen(title,shortcut?'2 OF 3 · YOU GET':gifting?'1 OF 2 · GIFT':want?'1 OF 3 · YOU GET':'2 OF 3 · YOU GIVE',
      `${tabs}<p>${hint}</p>
      ${!showingPacks || pool.length>6?`<input type="search" maxlength="64" aria-label="Search ${showingPacks?'packs':'cards'}" placeholder="${showingPacks?'Find a set or pack type':'Name, set or #number'}" autocomplete="off">`:''}
      <div class="trade-feed trade-picker"></div>
      <div class="trade-basket"><div class="trade-picked"></div><div aria-live="polite"></div>
        <button class="trade-primary" data-t="continue">${gifting?'Review gift':want&&!shortcut?'Choose my offer':'Review trade'}</button></div>`);
    results();
  }
  function results() {
    const prices=availablePrices(), selected=draft[view];
    const terms=normalize(query).trim().split(/\s+/);
    const matches=pool.filter(c=>matchesPrint(c,terms));
    const feed=el('.trade-feed'), pos=feed.scrollTop;
    const focus=document.activeElement?.dataset.card;
    const counts=countsOf(selected);
    feed.innerHTML=matches.slice(0,shown).map(({id})=>{
      const picked=counts.get(id)||0, spares=limits.get(id);
      const disabled=selected.length>=tradeLimit || picked>=spares;
      const own=(spares===tradeLimit?'4+':spares)+' available';
      return `<button class="trade-pick" data-t="pick" data-card="${esc(id)}" ${disabled?'disabled':''}>
        ${itemFace(id)}${printInfo(id,prices)}
        <span>${picked?picked+' picked':own}${disabled?'':'<b>+ Add</b>'}</span></button>`;
    }).join('') + (matches.length>shown ? '<button data-t="more">Show more</button>' : '') ||
      `<p>${pool.length?'No matches. Try another name or set.':gifting?'No unopened packs yet. Earn or buy a pack and leave it sealed to gift it.':'No items to offer. Save a different card in your Binder or keep a pack unopened.'}</p>`;
    feed.scrollTop=pos;
    if(focus) Array.from(feed.querySelectorAll('[data-card]')).find(b=>b.dataset.card===focus)?.focus({preventScroll:true});
    el('.trade-picked').innerHTML=selected.map((id,i)=>{
      const c=cardById[id], pack=isPack(id)?packInfo(id):null;
      const label=pack?esc(pack.set.name+' · '+pack.type):esc(c.name+' · '+setById[c.series].code+' #'+c.num);
      return `<button data-t="remove" data-index="${i}" aria-label="Remove ${label}"><span>${label}</span><b>×</b></button>`;
    }).join('');
    const totals=tradeValues(draft.give,draft.want,id=>cardCents(prices,id));
    el('.trade-basket [aria-live]').innerHTML=gifting?`${selected.length} of ${tradeLimit} packs selected`
      :showingPacks || hasPacks(draft)?`${selected.length} of ${tradeLimit} ${view==='want'?'requested':'offered'}`
      :view==='want'
      ? `${selected.length} of ${tradeLimit} requested · ${total(totals.receive)}`
      : `${selected.length} of ${tradeLimit} offered · ${total(totals.send)} for ${total(totals.receive)}
         ${selected.length?comparison(totals):''}`;
    el('[data-t=continue]').disabled=!selected.length;
  }
  function review(kind, offer) {
    view='review';
    action=kind;
    draft=offer;
    pool=null;
    const answering=kind==='accept' || kind==='decline';
    const last=lastCopies(me.getState(),kind==='post'?offer.give:kind==='accept'?offer.want:[]);
    const warning=last.length?`<p class="last-copy">You’re giving up your last copy of ${last.map(({id})=>{
      const c=cardById[id];
      return esc(c.name+' ('+setById[c.series].code+' #'+c.num+')');
    }).join(', ')}.</p>`:'';
    const note={
      post:'Your cards stay on hold until '+esc(offer.name)+' replies. Cancel anytime before they reply in Sent.',
      decline:'Decline this request from '+esc(offer.name || '')+'? Your cards stay with you.',
      accept:'A completed trade is final. Only the cards shown will change hands.',
      cancel:'Take your cards back and remove this request.'
    };
    const gift=isGift(offer),packs=hasPacks(offer);
    if(packs) {
      note.post='Your offer stays on hold until '+esc(offer.name)+' replies. Cancel anytime before they reply in Sent.';
      note.cancel='Cancel this request and return your offer to your Binder?';
      note.decline='Decline this trade? You keep everything.';
      note.accept='This swap is final. Find unopened packs in Binder → Packs.';
    }
    if(gift) {
      note.post='Send directly to '+esc(offer.name)+'’s Binder? You’ll earn 1 energy. This gift can’t be undone.';
      note.decline='Send the packs back to '+esc(offer.name)+'?';
      note.accept='Your gift goes straight to Binder → Packs.';
      note.cancel='Remove this gift from '+esc(offer.name)+'’s inbox and return it to your Binder?';
    }
    const label=(gift?giftAction:actionLabel)[kind];
    screen(label,kind==='post'?(gift?'2 OF 2 · REVIEW':'3 OF 3 · REVIEW'):answering?'WITH '+esc(offer.name):'YOUR REQUEST',
      `<div class="trade-review">${pair(offer,!answering,availablePrices(),true)}
      ${gift?'':packs?'<small>Packs stay sealed. Only individual cards show prices.</small>':'<small>Estimated values only. No cash changes hands.</small>'}
      ${warning}<p>${note[kind]}</p><p role="status"></p><button class="trade-primary" data-t="confirm">${label}</button></div>`);
  }
  function invite() {
    view='nudge';
    screen('Nudge '+esc(data.name)+'?', 'INVITE TO YOUR DESK',
      `<div class="trade-review"><img src="art/cup.svg" width="96" alt="">
        <h2>“Check out my cards!”</h2>
        <p>They’ll see this in Booster Math with a button to visit your desk. You can nudge them once every 24 hours.</p>
        <p role="status"></p><button class="trade-primary" data-t="confirm">Send nudge</button></div>`);
  }
  async function confirm() {
    busy=true;
    const status=el('[role=status]');
    const sending=view==='nudge';
    status.textContent=sending?'Sending…':'Saving…';
    const enabled=Array.from(dialog.querySelectorAll('button:enabled'));
    for(const b of enabled) b.disabled=true;
    try {
      const boxesBefore = sealedBoxes(me.getState()).length;
      if(sending) await me.privateRequest('/nudges',{method:'POST',body:JSON.stringify({action:'send',id:target.id})});
      else await me.trade(action,draft);
      if(closed) return;
      if(shortcut || (!sending && action==='post' && isGift(draft))) {
        target=null;
        shortcut=null;
        folder=isGift(draft)?'history':'sent';
      }
      message=sending?'Invitation sent!':'';
      data=null;
      offset=0;
      const reward = !sending && action === 'accept' && sealedBoxes(me.getState()).length > boxesBefore;
      const receipt=sending?'':isGift(draft)?giftSuccess[action]:action==='accept' && draft.give.some(isPack)?
        'Trade complete! See Binder → Packs.':success[action];
      list(receipt + (reward ? ' Sealed 1999 box earned! See Binder → Packs.' : ''));
    } catch(error) {
      if(closed) return;
      if(sending) {
        message=({sent:'You already nudged this player in the last 24 hours.',
          limit:'You can send five nudges per hour. Try again later.',
          unavailable:'This player can’t receive nudges.'})[error.message] || 'Could not confirm the nudge. Check your connection.';
        data=null;
        list();
      } else if(error.message==='closed' || error.message==='binder') {
        message=error.message==='binder'?'Their Binder changed. Choose available items again.':'This request has changed. Check the latest trades.';
        data=null;
        if(shortcut)void recipients(message);
        else list();
      } else {
        status.textContent=({
          protected:'Some items are no longer available. Check your Binder.',
          busy:'Your game is still saving. Try again in a moment.',
          full:'Your save is full. Nothing was exchanged.'
        })[error.message] || 'Could not save. Check your connection and try again.';
        if(view==='list')showConfirmation(status.textContent);
        for(const b of enabled) b.disabled=false;
      }
    } finally {
      busy=false;
      if(!closed && view==='list') refresh();
    }
  }
  function back() {
    if(busy) return;
    if(shortcut) {
      if(view==='people')exit('close');
      else if(view==='review' && !gifting)choose('want',true);
      else void recipients();
      return;
    }
    if(view==='list') exit();
    else if(view==='want' && start) exit('card');
    else if(view==='give' && gifting)list();
    else if(view==='give') choose('want');
    else if(view==='review' && action==='post') choose('give');
    else list();
  }
  function click(event) {
    const b=event.target.closest('button');
    if(!b || b.disabled || busy) return;
    if(b.dataset.l==='back') return back();
    if(b.dataset.l==='visit') return exit('desk',b.dataset.player);
    switch(b.dataset.t) {
      case 'folder':
        if(!Object.hasOwn(sectionNames,b.dataset.folder))return;
        folder=b.dataset.folder;offset=0;data=null;message='';list();break;
      case 'person':void selectPerson(b.dataset.player);break;
      case 'read':
        if(data?.offers.some(o=>o.instant && o.id===b.dataset.offer)) {
          b.disabled=true;
          me.nudges.seen(b.dataset.offer).then(refresh).catch(()=>{
            if(closed || !b.isConnected)return;
            b.disabled=false;
            showConfirmation('Could not mark as read. Try again.');
            renderStatus();
          });
        }
        break;
      case 'retry-people':void recipients();break;
      case 'desk': exit('desk',target.id); break;
      case 'nudge': if(data?.nudge==='ready') invite(); break;
      case 'refresh': message=''; refresh(); break;
      case 'prev': case 'next':
        offset=Math.max(0,offset+(b.dataset.t==='next'?tradePageSize:-tradePageSize));
        data=null; list(); break;
      case 'find': exit('find'); break;
      case 'gift': if(data?.packs && !data.busy)begin(null,'gift'); break;
      case 'packs': if(data?.packs?.length)begin(null,'packs'); break;
      case 'show-packs': case 'show-cards': choose(view,b.dataset.t==='show-packs'); break;
      case 'new':
        if(target && data?.cards.length) begin();
        break;
      case 'more': shown+=16; results(); break;
      case 'pick':
        draft[view].push(b.dataset.card);
        if(view==='want') draft.give=draft.give.filter(id=>id!==b.dataset.card);
        results();
        break;
      case 'remove':
        draft[view].splice(Number(b.dataset.index),1);
        results();
        break;
      case 'continue':
        if(view==='want' && !shortcut) choose('give',draft.want.some(isPack));
        else review('post',draft);
        break;
      case 'accept':
      case 'decline':
      case 'review': {
        const id=b.dataset.offer;
        const own=data.sent?.find(o=>o.id===id)??(data.mine?.id===id?data.mine:null);
        if(own) {review('cancel',own);break}
        const incoming=data.offers.find(o=>o.id===id);
        if(!incoming || incoming.instant)return;
        if(b.dataset.t==='review' || (b.dataset.t==='accept' && lastCopies(me.getState(),incoming.want).length))
          review('accept',incoming);
        else {
          draft=incoming;action=b.dataset.t;
          void confirm();
        }
        break;
      }
      case 'confirm': void confirm(); break;
    }
  }
  if(shortcut)void recipients();
  else if(start) {
    data=start.data;
    begin(start.card);
  } else list();
  return {click,back,playerId:target?.id,
    search(value){query=value;shown=16;if(view==='people')showPeople();else results();el('.trade-feed').scrollTop=0},
    refresh(){clearTimeout(timer);timer=setTimeout(refresh,200)},
    close(){closed=true;clearTimeout(timer);clearTimeout(confirmationTimer)}
  };
}
