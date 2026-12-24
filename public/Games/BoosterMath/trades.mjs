import { signedIn } from './league-connection.mjs';
import { nickname, playerId, validAlias } from './league-rules.mjs';
import { bundledCardCount, cardById, setById, normalize, escapeText as esc } from './library.mjs';
import { cardFace, rarityLabel } from './collectibles.mjs';
import { availablePrices, cashText, loadMarket } from './card-market.mjs';
import { cardCents, sealedBoxes } from './progress.mjs';
import { loadCatalog, matchesPrint } from './print-binder.mjs';
import { binderSpares, countsOf, hasSpares, lastCopies, tradeLimit, tradePageSize, tradeValues, validTrade } from './trade-rules.mjs';

const known = id => Object.hasOwn(cardById,id) && cardById[id].series !== 'archive';
const validOffer = o => o && playerId(o.id) && validTrade(o,known);
const spareNote = 'You can trade your last copy from Saved Binder. Stars, trophies and cards being opened stay protected.';
const loadError = 'Could not load trades. Check your connection and tap Refresh.';
const actionLabel = { post:'Send request', accept:'Accept trade', decline:'Decline request',
  cancel:'Cancel request' };
const success = { post:'Request sent! Your offer is on hold.', accept:'Trade complete!', decline:'Request declined.',
  cancel:'Request canceled. Your cards are back.' };

// Older inbox responses have names only. Never guess an identity from a nickname.
export function playerLink(id, name) {
  return playerId(id) ? `<button class="player-link" data-l="visit" data-player="${id}">${esc(name)}</button>` : esc(name);
}

export async function playerTrades(me, player) {
  const result=await me.privateRequest('/trades?player='+player);
  const {id,name,nudge,offer,cards,busy}=result;
  if(id!==player || !validAlias(name) || ![null,'ready','sent'].includes(nudge) || typeof busy!=='boolean' ||
    !Array.isArray(cards) || !cards.every(([id,n])=>known(id) && Number.isInteger(n) && n>=1 && n<=tradeLimit) ||
    (offer!==null && (!validOffer(offer) || offer.name!==name))) throw Error('invalid');
  return {...result,offers:offer?[offer]:[]};
}

function printInfo(id, prices, count=1) {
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
  function side(ids, label, sum) {
    const single=ids.length===1 && Math.max(give.length,want.length)>=3;
    const cards=Array.from(countsOf(ids),([id,count])=>`<div class="trade-item">
      ${cardFace(cardById[id],large && (!multiple || single),false,{catalogOnly:true,trackTrade:true})}${printInfo(id,prices,count)}</div>`);
    return `<div class="trade-side ${single?'single':''}"><span>${label} · ${ids.length}</span>
      <strong>${total(sum)}</strong>${cards.join('')}</div>`;
  }
  if(declined || filled) return `<div class="trade-summary ${multiple?'multi':''}">${declined
    ?side(give,'Cards returned',values.send):side(want,'Cards received',values.receive)}</div>`;
  return `<div class="trade-summary ${multiple?'multi':''}"><div class="trade-pair">
    ${side(send,'You give',values.send)}<span aria-hidden="true">⇄</span>
    ${side(receive,'You get',values.receive)}</div>${comparison(values)}</div>`;
}

export function openTrades(dialog, me, header, exit, target, start) {
  const el = selector => dialog.querySelector(selector);
  let view='list', data, draft, action, query='', shown=16, offset=0, message='';
  let closed=false, busy=false, sequence=0, timer;
  let confirmation='', confirmationTimer, seen;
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
      ${target?'<button class="trade-primary" data-t="new" hidden>Request Binder cards</button>':''}</div>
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
      if(data)el('#league-title .player-link').textContent=data.name;
    }
    if(!data) return;
    const {mine,offers,more}=data;
    const spares=binderSpares(me.getState()), prices=availablePrices();
    const offerRow=(offer,own)=>{
      const available=own || hasSpares(spares,offer.want);
      const name=playerLink(own?offer.recipient:target?.id ?? offer.sender,offer.name || 'Player');
      let label='From '+name, button=available?'Review trade':'Check Saved Binder';
      if(own) {
        if((offer.declined || offer.filled) && !offer.delivery)
          return '<p>Delivery pending. Check your save space and reopen the game to retry.</p>';
        label=offer.declined?name+' declined':offer.filled?(offer.name?name+' accepted':'Trade complete')
          :offer.recipient?'Waiting for '+name:'Previous public request';
        button=offer.recipient || offer.declined || offer.filled?'':actionLabel.cancel;
      }
      const boxReady = own && offer.filled && !offer.declined &&
        offer.want.some(id => sealedBoxes(me.getState()).includes(cardById[id].series));
      return `<article class="trade-row ${own?'own':''}"><div class="trade-caption">
        <strong>${label}</strong>
        ${own?'':'<button data-t="decline" data-offer="'+offer.id+'">Decline</button>'}
        ${button?'<button data-t="review" data-offer="'+offer.id+'" '+(available?'':'disabled')+'>'+button+'</button>':''}
        </div>${pair(offer,own,prices)}
        ${own && offer.recipient && !offer.delivery ? '<p>Your cards are on hold until they accept or decline.</p>' : ''}
        ${boxReady ? '<p>Set complete! Your sealed 1999 box is in Binder → Packs.</p>' : ''}</article>`;
    };
    let hint='';
    if(target && target.id!==me.id) {
      if(data.busy && !mine) hint='You already have a request. Check your trade inbox.';
      else if(!data.busy && !data.cards.length) hint='No cards available to trade in this player’s Saved Binder.';
    }
    const empty=!offers.length && !mine && !offset;
    feed.innerHTML=(!target && offers.length?'<h2>Received</h2>':'')+offers.map(o=>offerRow(o,false)).join('')+
      (offset || more ? `<div class="trade-tools"><button data-t="prev" ${offset?'':'disabled'}>Previous</button>
        <button data-t="next" ${more?'':'disabled'}>Next</button></div>` : '')+
      (mine?(!target?'<h2>'+(mine.delivery?'Latest trade':'Sent')+'</h2>':'')+offerRow(mine,true):'')+
      (empty?`<div class="trade-empty"><img src="art/card-back.png" alt=""><strong>${target?'No open request right now':'No trade requests yet'}</strong>
        ${target?'':'<p>Tap a player’s name, open their Binder and choose a card to trade.</p>'}</div>`:'')+
      (hint?'<p>'+hint+'</p>':'')+((offers.length || data.cards?.length)?'<p>'+spareNote+'</p>':'')+
      (!signedIn && !target?'<p>Guest trades stay with this game. Return on this device and keep your game data to receive cards.</p>':'');
    feed.scrollTop=pos;
    if(mine?.delivery && !mine.delivery.seen && seen!==mine.id) {
      seen=mine.id;
      me.nudges.seen(seen).catch(()=>{seen=null});
    }
    if(playerId(focus?.offer)) el('[data-t="'+focus.t+'"][data-offer="'+focus.offer+'"]')?.focus({preventScroll:true});
  }
  async function refresh() {
    if(closed || view!=='list' || busy) return;
    const seq=++sequence;
    try {
      const request=target ? playerTrades(me,target.id) : me.privateRequest('/trades?offset='+offset);
      const [result]=await Promise.all([request,loadMarket()]);
      if((result.mine && (!validOffer(result.mine) || (result.mine.recipient!==null &&
          (!playerId(result.mine.recipient) || !validAlias(result.mine.name))))) || !Array.isArray(result.offers) ||
          !result.offers.every(o=>validOffer(o) && validAlias(o.name))) throw Error('invalid');
      if(seq!==sequence || closed || view!=='list') return;
      if(data || message===loadError) message='';
      // A fast reply supersedes the hold notice. Ordinary refreshes leave the timer alone.
      if(result.mine?.delivery && (confirmation===success.post ||
          (data?.mine?.id===result.mine.id && !data.mine.delivery)))
        showConfirmation(result.mine.declined?'Your cards are back.':'Trade complete! Cards added automatically.');
      data=result;
    } catch {
      if(seq!==sequence || closed || view!=='list') return;
      data=null;
      message=loadError;
      el('.trade-feed').replaceChildren();
    }
    renderList();
  }
  let pool, limits;
  function begin(card) {
    draft={want:card?[card]:[],give:[],recipient:target.id,name:data.name};
    message='';
    choose('want');
  }
  function choose(step) {
    view=step;
    query='';
    shown=16;
    const want=step==='want', state=me.getState();
    const catalog=loadCatalog().entries.slice(0,bundledCardCount);
    limits=want?new Map(data.cards):binderSpares(state);
    pool=catalog.filter(c=>limits.has(c.id) && (want || !draft.want.includes(c.id)));
    screen(want?esc(data.name)+'’s Binder':'Your Saved Binder',want?'1 OF 3 · TRADE REQUEST':'2 OF 3 · OFFER',
      `<p>${want?'Tap to add up to '+tradeLimit+' cards. Tap again for another copy.':spareNote}</p>
      <input type="search" maxlength="64" aria-label="Search cards" placeholder="Name, set or #number" autocomplete="off">
      <div class="trade-feed trade-picker"></div>
      <div class="trade-basket"><div class="trade-picked"></div><div aria-live="polite"></div>
        <button class="trade-primary" data-t="continue">${want?'Choose my cards':'Review trade'}</button></div>`);
    results();
  }
  function results() {
    const prices=availablePrices(), selected=draft[view];
    const terms=normalize(query).trim().split(/\s+/);
    const matches=pool.filter(c=>matchesPrint(c,terms));
    const feed=el('.trade-feed'), pos=feed.scrollTop;
    const focus=document.activeElement?.dataset.card;
    const counts=countsOf(selected);
    feed.innerHTML=matches.slice(0,shown).map(c=>{
      const picked=counts.get(c.id)||0, spares=limits.get(c.id);
      const disabled=selected.length>=tradeLimit || picked>=spares;
      const own=spares+' available';
      return `<button class="trade-pick" data-t="pick" data-card="${esc(c.id)}" ${disabled?'disabled':''}>
        ${cardFace(c,false,false,{catalogOnly:true,trackTrade:true})}${printInfo(c.id,prices)}
        <span>${picked?picked+' picked':own}${disabled?'':'<b>+ Add</b>'}</span></button>`;
    }).join('') + (matches.length>shown ? '<button data-t="more">Show more</button>' : '') ||
      `<p>${pool.length?'No matches. Try another name or set.':'No eligible cards. Save a different card in your Binder.'}</p>`;
    feed.scrollTop=pos;
    if(focus) Array.from(feed.querySelectorAll('[data-card]')).find(b=>b.dataset.card===focus)?.focus({preventScroll:true});
    el('.trade-picked').innerHTML=selected.map((id,i)=>{
      const c=cardById[id], label=esc(c.name+' · '+setById[c.series].code+' #'+c.num);
      return `<button data-t="remove" data-index="${i}" aria-label="Remove ${label}"><span>${label}</span><b>×</b></button>`;
    }).join('');
    const totals=tradeValues(draft.give,draft.want,id=>cardCents(prices,id));
    el('.trade-basket [aria-live]').innerHTML=view==='want'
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
      post:'Your cards stay on hold until '+esc(offer.name)+' replies. There’s no time limit, and you can’t cancel. Cards move or return automatically.',
      decline:'Decline this request from '+esc(offer.name || '')+'? Your cards stay with you.',
      accept:'A completed trade is final. Only the cards shown will change hands.',
      cancel:'Take your cards back and remove this request.'
    };
    screen(actionLabel[kind],kind==='post'?'3 OF 3 · REVIEW':answering?'WITH '+esc(offer.name):'YOUR REQUEST',
      `<div class="trade-review">${pair(offer,!answering,availablePrices(),true)}
      <small>Estimated values only. No cash changes hands.</small>
      ${warning}<p>${note[kind]}</p><p role="status"></p><button class="trade-primary" data-t="confirm">${actionLabel[kind]}</button></div>`);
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
    for(const b of dialog.querySelectorAll('button')) b.disabled=true;
    try {
      const boxesBefore = sealedBoxes(me.getState()).length;
      if(sending) await me.privateRequest('/nudges',{method:'POST',body:JSON.stringify({action:'send',id:target.id})});
      else await me.trade(action,draft);
      if(closed) return;
      message=sending?'Invitation sent!':'';
      data=null;
      offset=0;
      const reward = !sending && action === 'accept' && sealedBoxes(me.getState()).length > boxesBefore;
      list(sending ? '' : success[action] + (reward ? ' Sealed 1999 box earned! See Binder → Packs.' : ''));
    } catch(error) {
      if(closed) return;
      if(sending) {
        message=({sent:'You already nudged this player in the last 24 hours.',
          limit:'You can send five nudges per hour. Try again later.',
          unavailable:'This player can’t receive nudges.'})[error.message] || 'Could not confirm the nudge. Check your connection.';
        data=null;
        list();
      } else if(error.message==='closed' || error.message==='binder') {
        message=error.message==='binder'?'Their Binder changed. Choose available cards again.':'This request has changed. Check the latest trades.';
        data=null;
        list();
      } else {
        status.textContent=({
          protected:'Some cards are no longer available. Check your Saved Binder.',
          busy:'Your game is still saving. Try again in a moment.',
          full:'Your save is full. No cards were exchanged.'
        })[error.message] || 'Could not save. Check your connection and try again.';
        for(const b of dialog.querySelectorAll('button')) b.disabled=false;
      }
    } finally {
      busy=false;
      if(!closed && view==='list') refresh();
    }
  }
  function back() {
    if(busy) return;
    if(view==='list') exit();
    else if(view==='want' && start) exit('card');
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
      case 'desk': exit('desk',target.id); break;
      case 'nudge': if(data?.nudge==='ready') invite(); break;
      case 'refresh': message=''; refresh(); break;
      case 'prev': case 'next':
        offset=Math.max(0,offset+(b.dataset.t==='next'?tradePageSize:-tradePageSize));
        data=null; list(); break;
      case 'find': exit('find'); break;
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
        if(view==='want') choose('give');
        else review('post',draft);
        break;
      case 'decline':
      case 'review': {
        const id=b.dataset.offer;
        if(data.mine?.id===id) review('cancel',data.mine);
        else review(b.dataset.t==='decline'?'decline':'accept',data.offers.find(o=>o.id===id));
        break;
      }
      case 'confirm': void confirm(); break;
    }
  }
  if(start) {
    data=start.data;
    begin(start.card);
  } else list();
  return {click,back,playerId:target?.id,
    search(value){query=value;shown=16;results();el('.trade-feed').scrollTop=0},
    refresh(){clearTimeout(timer);timer=setTimeout(refresh,200)},
    close(){closed=true;clearTimeout(timer);clearTimeout(confirmationTimer)}
  };
}
