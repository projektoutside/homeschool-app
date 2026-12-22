import { signedIn, request } from './league-connection.mjs';
import { playerId, validAlias } from './league-rules.mjs';
import { bundledCardCount, cardById, setById, normalize, escapeText as esc } from './library.mjs';
import { cardFace, rarityLabel } from './collectibles.mjs';
import { availablePrices, cashText, loadMarket } from './card-market.mjs';
import { cardCents } from './progress.mjs';
import { loadCatalog, matchesPrint } from './print-binder.mjs';
import { canTrade, countsOf, tradeSpares, tradeLimit, tradePageSize, tradeValues, validTrade } from './trade-rules.mjs';

const known = id => Object.hasOwn(cardById,id) && cardById[id].series !== 'archive';
const validOffer = o => o && playerId(o.id) && validTrade(o,known);
const spareNote = 'Keep one copy. Favorites, Binder cards, trophies and cards being opened stay with you.';
const actionLabel = { post:'Post request', accept:'Accept trade', cancel:'Cancel request', collect:'Collect cards' };
const success = { post:'Request posted! Your offer is on hold.', accept:'Trade complete!', cancel:'Request canceled. Your cards are back.', collect:'Cards collected!' };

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
function pair({give,want}, mine, prices, large = false) {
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
  return `<div class="trade-summary ${multiple?'multi':''}"><div class="trade-pair">
    ${side(send,'You give',values.send)}<span aria-hidden="true">⇄</span>
    ${side(receive,'You get',values.receive)}</div>${comparison(values)}</div>`;
}

export function openTrades(dialog, me, header, exit) {
  const el = selector => dialog.querySelector(selector);
  let view='list', data, draft, action, query='', shown=16, offset=0, message='';
  let closed=false, busy=false, sequence=0, timer;
  function screen(title, note, body) {
    dialog.innerHTML=`<section class="trade-board">${header(title,note)}${body}</section>`;
    el('[data-l=back]').focus({preventScroll:true});
  }
  function list() {
    view='list';
    if(!signedIn) {
      screen('Trade cards','LEADERBOARD',`<div class="trade-empty"><img src="art/cup.svg" alt="">
        <h2>Sign in to trade</h2><p>Open Booster Math from your signed-in XiO account to swap spare cards with other players. Your guest cards stay on this device.</p></div>`);
      return;
    }
    screen('Trade cards','LEADERBOARD',`<div class="trade-tools">
      <button class="trade-primary" data-t="new">＋ Request a card</button>
      <button data-t="refresh">Refresh</button></div>
      <p role="status"></p><div class="trade-feed"></div>`);
    renderList();
    refresh();
  }
  function renderList() {
    const feed=el('.trade-feed');
    const pos=feed.scrollTop;
    const focus=document.activeElement?.dataset.offer;
    el('[role=status]').textContent=message || (data ? '' : 'Finding trades…');
    el('[data-t=new]').hidden=!!data?.mine;
    el('[data-t=new]').disabled=!data;
    if(!data) return;
    const {mine,offers,more}=data;
    const state=me.getState(), prices=availablePrices();
    const offerRow=(offer,own)=>{
      const available=own || canTrade(state,offer.want);
      const label=own ? (offer.filled ? 'Ready to collect' : 'Your request · On hold') : esc(offer.name);
      const button=own ? actionLabel[offer.filled ? 'collect' : 'cancel'] : available ? 'Review trade' : 'Need more spares';
      return `<article class="trade-row ${own?'own':''}"><div class="trade-caption">
        <strong>${label}</strong><button data-t="review" data-offer="${offer.id}" ${available?'':'disabled'}>${button}</button>
        </div>${pair(offer,own,prices)}</article>`;
    };
    feed.innerHTML=(mine ? offerRow(mine,true) : '') + `<h2>Open trades</h2>` +
      (offers.length ? offers.map(o=>offerRow(o,false)).join('') + `<p>${spareNote}</p>` :
        `<div class="trade-empty"><img src="art/card-back.png" alt=""><strong>No open trades here yet</strong>
          <p>${mine?'Check back for new offers.':'Pick up to four cards on each side of a trade.'}</p></div>`) +
      (offset || more ? `<div class="trade-tools"><button data-t="prev" ${offset?'':'disabled'}>Previous</button>
        <button data-t="next" ${more?'':'disabled'}>Next</button></div>` : '');
    feed.scrollTop=pos;
    if(focus && playerId(focus)) el('[data-offer="'+focus+'"]')?.focus({preventScroll:true});
  }
  async function refresh() {
    if(closed || view!=='list' || !signedIn || busy) return;
    const seq=++sequence;
    try {
      const [result]=await Promise.all([request('/trades?offset='+offset),loadMarket()]);
      if((result.mine && !validOffer(result.mine)) || !Array.isArray(result.offers) ||
          !result.offers.every(o=>validOffer(o) && validAlias(o.name))) throw Error('invalid');
      if(seq!==sequence || closed || view!=='list') return;
      if(data || message.startsWith('Could not')) message='';
      data=result;
    } catch {
      if(seq!==sequence || closed || view!=='list') return;
      data=null;
      message='Could not load trades. Check your connection and tap Refresh.';
      el('.trade-feed').replaceChildren();
    }
    renderList();
  }
  let pool;
  function choose(step) {
    view=step;
    query='';
    shown=16;
    const want=step==='want', state=me.getState();
    const catalog=loadCatalog().entries.slice(0,bundledCardCount);
    pool=want ? catalog : catalog.filter(c=>state.owned[c.id] && !draft.want.includes(c.id) && tradeSpares(state,c.id)>0);
    screen(want?'What do you want?':'Pick your spares',want?'1 OF 3 · REQUEST':'2 OF 3 · OFFER',
      `<p>${want?'Pick up to four cards. Tap again to add another copy.':spareNote}</p>
      <input type="search" maxlength="64" aria-label="Search cards" placeholder="Name, set or #number" autocomplete="off">
      <div class="trade-feed trade-picker"></div>
      <div class="trade-basket"><div class="trade-picked"></div><div aria-live="polite"></div>
        <button class="trade-primary" data-t="continue">${want?'Choose spares':'Review trade'}</button></div>`);
    results();
  }
  function results() {
    const state=me.getState(), prices=availablePrices(), selected=draft[view];
    const terms=normalize(query).trim().split(/\s+/);
    const matches=pool.filter(c=>matchesPrint(c,terms));
    const feed=el('.trade-feed'), pos=feed.scrollTop;
    const focus=document.activeElement?.dataset.card;
    const counts=countsOf(selected);
    feed.innerHTML=matches.slice(0,shown).map(c=>{
      const count=state.owned[c.id]?.count || 0, picked=counts.get(c.id)||0;
      const spares=view==='give'?tradeSpares(state,c.id):0;
      const disabled=selected.length>=tradeLimit || (view==='give' && picked>=spares);
      const own=view==='want' ? count ? count+' owned' : 'Missing' : spares+' spare';
      return `<button class="trade-pick" data-t="pick" data-card="${esc(c.id)}" ${disabled?'disabled':''}>
        ${cardFace(c,false,false,{catalogOnly:true,trackTrade:true})}${printInfo(c.id,prices)}
        <span>${picked?picked+' picked':own}</span></button>`;
    }).join('') + (matches.length>shown ? '<button data-t="more">Show more</button>' : '') ||
      `<p>${pool.length?'No matches. Try another name or set.':'No eligible spares. Open more packs or change which cards you want.'}</p>`;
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
    const note={
      post:'Your spares go on hold. Any signed-in player can accept. Cancel before then to get your cards back.',
      accept:'A completed trade is final. Only the cards shown will change hands.',
      cancel:'Take your spares back and remove this request.',
      collect:'Another player accepted! Add the requested cards to your collection.'
    };
    screen(actionLabel[kind],kind==='post'?'3 OF 3 · REVIEW':kind==='accept'?'WITH '+esc(offer.name):'YOUR REQUEST',
      `<div class="trade-review">${pair(offer,kind!=='accept',availablePrices(),true)}
      <small>Estimated values only. No cash changes hands.</small>
      <p>${note[kind]}</p><p role="status"></p><button class="trade-primary" data-t="confirm">${actionLabel[kind]}</button></div>`);
  }
  async function confirm() {
    busy=true;
    const status=el('[role=status]');
    status.textContent='Saving…';
    for(const b of dialog.querySelectorAll('button')) b.disabled=true;
    try {
      await me.trade(action,draft);
      if(closed) return;
      message=success[action];
      data=null;
      offset=0;
      list();
    } catch(error) {
      if(closed) return;
      if(error.message==='closed') {
        message='This request has changed. Check the latest trades.';
        data=null;
        list();
      } else {
        status.textContent=({
          protected:'Some cards are no longer available. Go back and check your spares.',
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
    else if(view==='give') choose('want');
    else if(view==='review' && action==='post') choose('give');
    else list();
  }
  function click(event) {
    const b=event.target.closest('button');
    if(!b || b.disabled || busy) return;
    if(b.dataset.l==='back') return back();
    switch(b.dataset.t) {
      case 'refresh': message=''; refresh(); break;
      case 'prev': case 'next':
        offset=Math.max(0,offset+(b.dataset.t==='next'?tradePageSize:-tradePageSize));
        data=null; list(); break;
      case 'new': draft={want:[],give:[]}; message=''; choose('want'); break;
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
      case 'review': {
        const id=b.dataset.offer;
        if(data.mine?.id===id) review(data.mine.filled?'collect':'cancel',data.mine);
        else review('accept',data.offers.find(o=>o.id===id));
        break;
      }
      case 'confirm': void confirm(); break;
    }
  }
  list();
  return {click,back,
    search(value){query=value;shown=16;results();el('.trade-feed').scrollTop=0},
    refresh(){clearTimeout(timer);timer=setTimeout(refresh,200)},
    close(){closed=true;clearTimeout(timer)}
  };
}
