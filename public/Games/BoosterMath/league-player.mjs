import { firstId } from './base-first.mjs';
import { accountScope, request, signedIn } from './league-connection.mjs';
import { validName, cleanAlias, validAlias, nickname, propKeys, wallKeys, publicPlayer, playerId } from './league-rules.mjs';
import { cardById, isLeaguePrint, isLeagueSet, setById } from './library.mjs';
import { loadMarket, availablePrices, marketReady, marketUpdates } from './card-market.mjs';
import { cardCents, collectionValue, migrate, undoFirstOpening } from './progress.mjs';
import { addTradeCards, binderSpares, canTrade, lastCopies, removeTradeCards, tradeCards, tradeLimit, tradeValues } from './trade-rules.mjs';
import { isGift, packStock, validPack } from './pack-trades.mjs';
import { rewardGift } from './energy.mjs';
import { saveKey, playerProfile } from './save-slot.mjs';
import { deviceGame, transaction } from './store.mjs';

const key=saveKey('player-profile');
const profile=playerProfile;
const validGuest=p=>validName(p) && /^[a-f0-9-]{72}$/.test(p?.guest);
// A live catalog update can arrive on this device before the league knows the print.
const publicWants=state=>state.settings.wants.filter(isLeaguePrint);
function saveFields(state) {
  if(signedIn) return {progress:{...state,name:'Player',settings:{...state.settings,wants:publicWants(state)}}};
  const receipt=state.settings.lastGuestTrade;
  const packs=[...packStock(state,tradeLimit)].filter(([id])=>validPack(id,isLeagueSet));
  return {restartId:state.settings.restartId,spares:[...binderSpares(state)],packs,receipt:playerId(receipt)?receipt:undefined};
}
const snapshotKey=(player,fields)=>JSON.stringify(signedIn?player:[player,fields.spares,fields.packs,fields.restartId]);
function tradeSet(id) {
  const set=setById[cardById[id].series];
  return {id:set.id,cards:set.cards.map(card=>card.id)};
}
export const isCard=id=>typeof id==='string' && Object.hasOwn(cardById,id);
function wall(){
  let id;
  try{id=JSON.parse(localStorage.getItem(saveKey('layout'))||'null')?.wall}catch{return 'studio'}
  return wallKeys.includes(id)?id:'studio';
}
export function snapshot(state,name) {
  const prices=availablePrices();
  const trophy=state.settings.trophyCard;
  const items={};
  for(const id of propKeys){
    const pos=state.journey.charms?.items[id];
    if(pos && !pos.hidden)items[id]={x:pos.x,y:pos.y,size:pos.size??1,order:Math.round(pos.order??0)};
  }
  return publicPlayer({...name, points:state.journey.points, cash:state.journey.cashCents,
    value:collectionValue(state.owned,prices).cents,trophy, price:trophy?cardCents(prices,trophy):0,
    slots:state.settings.binderCards,wants:publicWants(state),items,wall:wall()},isCard);
}

function lockScreen(dialog) {
  // A delayed save conflict can arrive while a player is visiting another desk.
  if(dialog.classList.contains('league-screen'))dialog.onclose?.();
  dialog.className='league-gate';
  dialog.oncancel=event=>event.preventDefault();
}
function pickName(dialog, onPick, taken=false, previous=null, edit=null) {
  lockScreen(dialog);
  dialog.innerHTML=`<form class="league-form">
    <img class="league-mark" src="art/cup.svg" alt="">
    <h1 id="league-title">${edit?'Edit your name':'Pick your name'}</h1>
    <p>Choose a fun nickname. Keep your full name and contact details private.</p>
    <label class="league-nickname"><span>Leaderboard name <small></small></span>
      <input name="alias" type="text" placeholder="Type a nickname" autocomplete="off" autocorrect="off"
        spellcheck="false" maxlength="20" required dir="auto" enterkeyhint="done" aria-describedby="name-error">
    </label>
    ${previous?'<label class="league-copy"><input type="checkbox"> Copy my game from this device<br><small>'+Object.keys(previous.owned).length+' cards · '+previous.journey.points+' points · Keeps the original here</small></label>':''}
    <p class="league-hint">Players see your name, scores, trophy, desk, Saved Binder, tradeable cards and packs, and Want Cards. Photos stay private.</p>
    <div id="name-error" role="status">${taken?'Name taken. Try another one!':''}</div>
    <button class="league-go" type="submit">${edit?'Save name':'Let’s play ›'}</button>
    ${edit?'<button type="button">Cancel</button>':''}
    <small>${signedIn?'Saves to your XiO account':'Guest · Play and trade on this device'}</small>
  </form>`;
  const form=dialog.querySelector('form'), status=form.querySelector('[role=status]');
  const input=form.elements.alias;
  if(edit){
    input.value=edit.name;
    form.querySelector('[type=button]').onclick=edit.back;
    dialog.oncancel=e=>{e.preventDefault();if(form.ariaBusy!=='true')edit.back()};
  }
  const counter=form.querySelector('.league-nickname small');
  counter.textContent=input.value.length+'/20';
  input.oninput=()=>{counter.textContent=input.value.length+'/20';status.textContent=''};
  form.onsubmit=async event=>{
    event.preventDefault();
    if(form.ariaBusy==='true')return;
    const name={alias:cleanAlias(input.value)};
    if(!validAlias(name.alias)){
      status.textContent='Use a short nickname without links or contact details.';
      input.focus();
      return;
    }
    form.ariaBusy='true';
    for(const field of form.elements)field.disabled=true;
    status.textContent='Saving…';
    try { await onPick(name,form.querySelector('[type=checkbox]')?.checked); }
    catch(e) {
      status.textContent=e.message==='taken'?'That name is taken. Try a different one!'
        :e.message==='conflict'?'Your game changed. Reopen it and try again.':'Could not save. Check your connection and try again.';
    }finally{
      form.ariaBusy='false';
      for(const field of form.elements)field.disabled=false;
    }
  };
  if(!dialog.open)dialog.showModal();
}
export function accountError(dialog, conflict=false, checkTrade=false) {
  lockScreen(dialog);
  const title=checkTrade?'Check your trade':!signedIn?'Guest game changed':conflict?'Newer XiO save':'XiO save unavailable';
  const note=checkTrade?'We couldn’t confirm the result. Reconnect and reload your cards, then check your Trade inbox before trying again.'
    :!signedIn?'Reload this game to use the latest cards saved on this device.'
    :conflict?'Another device has saved a newer game. Reload to use that save.':'Reconnect to XiO to load your game. Your guest game is separate.';
  dialog.innerHTML=`<div class="league-form"><h1 id="league-title">${title}</h1>
    <p>${note}</p>
    <button class="league-go">${checkTrade?'Reload cards':'Try again'}</button>
    ${signedIn?'<a href="./index.html">Play as guest instead</a>':''}</div>`;
  dialog.querySelector('button').onclick=()=>location.reload();
  if(!dialog.open)dialog.showModal();
}

// One writer per save. Revisions protect a cloud game from a stale second device.
export async function connectPlayer(dialog,getState,notify,onTrade,queueSave) {
  if(signedIn && !accountScope)throw Error('Account not available');
  let me=profile(), latest='', lastVersion=-1, running=false, timer, dirty=false, blocked=false;
  const save=()=>localStorage.setItem(key,JSON.stringify(me));
  if (!signedIn && validGuest(me) && !localStorage.getItem(key)) save();
  const privateRequest=(path,options)=>request(path,{...options,guest:me.guest});

  // Save moves and their receipt together. A lost reply or a second tab can safely read them again.
  async function applyGuestMoves(remote,opening=false) {
    const {changes,version}=remote;
    if(!changes?.length || (remote.id && remote.id!==me.id)) return false;
    return queueSave(async()=>{
      if(me.version>version) return true;
      const data=await transaction(s=>{
        // A new game discards deliveries that belonged to the previous one.
        if (s.settings.restartId && remote.id && s.settings.restartId !== remote.restartId) return;
        const applied=changes.findIndex(move=>move.id===s.settings.lastGuestTrade);
        for(const move of changes.slice(applied+1)) {
          const {id,send,receive,day}=move;
          if(!canTrade(s,send)) throw Error('conflict');
          removeTradeCards(s,send);
          addTradeCards(s,receive,day,tradeSet,move);
          if(move.giftReward)rewardGift(s.journey);
          s.settings.lastGuestTrade=id;
        }
      });
      me.version=version;
      me.revision=data.state.revision;
      delete me.pendingTrade;
      save();
      latest='';
      if(!opening) {
        onTrade(data.state,!!remote.id);
        schedule(0);
      }
      return true;
    });
  }

  // Only merge a known delivery directly after our save. Other devices still use conflict protection.
  async function mergeDelivery(remote,local) {
    if(!signedIn) return applyGuestMoves(remote);
    const d=remote.delivery;
    if(!d || d.version!==remote.version || remote.id!==me?.id) return false;
    return queueSave(async()=>{
      const base=local ?? getState();
      const batch=(remote.deliveries??[d]).filter(move=>move.version>me.version);
      if(!base || base.revision<me.revision || batch.at(-1)?.version!==remote.version ||
          !batch.every((move,i)=>move.version===me.version+i+1))return false;
      const clean=base.revision===me.revision;
      if (base.settings.restartId !== remote.restartId) {
        // A gift reached the old game before the restart was saved. Retry the
        // restart at the new version without importing any of those items.
        if (clean || !base.settings.restartId) return false;
        me.version=remote.version;
        latest='';
        save();
        schedule(0);
        return true;
      }
      const data=await transaction(s=>{
        const applied=batch.findIndex(move=>s.settings.lastTradeDelivery===move.id);
        for(const move of batch.slice(applied+1)) {
          addTradeCards(s,move.cards,move.day,tradeSet,move);
          s.settings.lastTradeDelivery=move.id;
        }
      },base.revision);
      if(data.conflict) return false;
      me.version=remote.version;
      if(clean) lastVersion=me.revision=data.state.revision;
      latest=JSON.stringify(remote.player);
      save();
      if(!local) {
        onTrade(data.state,true);
        schedule();
      }
      return true;
    });
  }

  async function receiveDelivery(version) {
    if(blocked || !Number.isSafeInteger(version) || version<=me.version) return;
    if(running) throw Error('busy');
    running=true;
    try {
      const remote=await privateRequest('/me');
      if(remote.version<=me.version || await mergeDelivery(remote)) return;
      if(remote.version>me.version) {
        blocked=true;
        accountError(dialog,true);
      }
    } finally {
      running=false;
      if(dirty && !timer)schedule();
    }
  }

  if(!signedIn && validGuest(me) && me.pendingTrade) {
    try {
      const remote=await privateRequest('/me');
      if(!await applyGuestMoves(remote,true)) {
        delete me.pendingTrade;
        save();
      }
    } catch {throw Error('pendingTrade')}
  }
  // Check legacy openings before showing the desk. Offline play must never depend on this check.
  let repairStatus;
  if (!signedIn && validGuest(me) && me.id) {
    const local = await deviceGame();
    if (local?.settings.firstOpeningRemoved) repairStatus = 'applied';
    else if (local?.journey.packLog?.some(row => row.pack === firstId) && !local.settings.firstShopOpened) {
      const remote = await privateRequest('/me', {timeout:2500}).catch(() => null);
      if (remote?.repair === 'first-opening' && remote.id === me.id && !remote.changes?.length &&
          remote.version === me.version && local.revision >= me.revision) {
        if (!undoFirstOpening(local)) repairStatus = 'review';
        else {
          const result = await transaction(undoFirstOpening, local.revision);
          if (!result.conflict && result.result) repairStatus = 'applied';
        }
      }
    }
  }
  if(signedIn){
    const remote=await request('/me');
    if(remote.version){
      const {first,last,tag,alias,wall}=remote.player;
      latest=remote.packTrading?JSON.stringify(remote.player):'';
      lastVersion=me?.revision??-1;
      const local=await transaction();
      const merged=validName(me) && !local.recovered && local.state.revision>me.revision &&
        await mergeDelivery(remote,local.state);
      if(!merged && (!validName(me) || me.id!==remote.id || remote.version!==me.version ||
          local.recovered || local.state.revision<me.revision)){
        const restored=migrate(remote.progress);
        const data=await transaction(s=>Object.assign(s,restored,{revision:s.revision}),local.state.revision);
        if(data.conflict)throw Error('Conflict');
        localStorage.setItem(saveKey('layout'),JSON.stringify({wall}));
        me={...(alias?{alias}:{first,last,tag}),id:remote.id,version:remote.version,revision:data.state.revision};
        lastVersion=me.revision;
        save();
      }
    }else me=null;
  }
  if(!(signedIn ? validName(me) : validGuest(me))){
    const previous=signedIn?await deviceGame():null;
    async function register(name,copy){
      if(!signedIn){
        const existing=profile();
        if(validGuest(existing)){me=existing;return}
      }
      const local=(await transaction()).state;
      const state=copy && previous?{...previous,name:'Player',settings:{...previous.settings,photosOnly:false}}:local;
      if(Object.keys(state.owned).length)await loadMarket().catch(()=>{});
      const guest=signedIn?undefined:crypto.randomUUID()+crypto.randomUUID();
      const player=snapshot(state,name);
      if(!player)throw Error('invalid');
      const fields=saveFields(state);
      const body=JSON.stringify({version:0,player,...fields});
      const result=await request('/me',{method:'POST',body,guest}).catch(e=>{
        if(signedIn && e.message==='conflict'){location.reload();throw e}
        if(signedIn || e.message==='taken' || e.message==='invalid')throw e;
        return {version:0};
      });
      if(state!==local){
        const data=await transaction(s=>Object.assign(s,state,{revision:s.revision}),local.revision);
        if(data.conflict){location.reload();throw Error('conflict')}
        state.revision=data.state.revision;
      }
      me={...name,guest,...result,revision:state.revision};
      save();
      if(result.id){latest=snapshotKey(player,fields);lastVersion=state.revision}
    }
    await new Promise(resolve=>pickName(dialog,async (name,copy)=>{
      // Two windows can both prompt before either has saved the first nickname.
      if(!signedIn && navigator.locks)await navigator.locks.request(key,()=>register(name,copy));
      else await register(name,copy);
      dialog.close();
      resolve();
    },false,previous));
  }
  function schedule(delay=160) {
    if(blocked)return;
    dirty=true;
    clearTimeout(timer);
    timer=setTimeout(flush,delay);
  }
  async function flush(leaving=false){
    timer=null;
    if(running || blocked || !dirty || !getState())return;
    // WebKit rejects new price requests during pagehide. Keep the local save pending.
    if((leaving || document.hidden) && !marketReady() && Object.keys(getState().owned).length)return;
    running=true;dirty=false;
    try{
      // Retry instead of replacing an existing collection value with a partial price list.
      if(Object.keys(getState().owned).length)await loadMarket();
      const state=getState(), player=snapshot(state,me);
      if(!player)throw Error('invalid');
      if(state.revision < me.revision) return;
      const fields=saveFields(state);
      const current=snapshotKey(player,fields);
      if(latest===current && (!signedIn || lastVersion===state.revision)){
        if(!signedIn) lastVersion=me.revision=state.revision;
        return;
      }
      const body=JSON.stringify({version:me.version,player,...fields,repairStatus});
      const result=await request('/me',{method:'POST',body,guest:me.guest,keepalive:body.length<32000});
      Object.assign(me,result,{revision:state.revision});
      save();latest=current;lastVersion=state.revision;
    }catch(error){
      if(error.message==='taken'){
        blocked=true;
        pickName(dialog,async name=>{
          Object.assign(me,name);
          await request('/me',{method:'POST',guest:me.guest,body:JSON.stringify({version:0,player:snapshot(getState(),me),...saveFields(getState())})})
            .then(result=>Object.assign(me,result));
          save();blocked=false;dialog.close();schedule();
        },true);
      }else if(error.message==='conflict'){
        const current=await request('/me',{guest:me.guest}).catch(()=>null);
        if(current && await mergeDelivery(current))return;
        if(signedIn && current && current.version!==profile()?.version){
          blocked=true;accountError(dialog,true);
        }else if(current){
          me.version=current.version;me.id=current.id;save();schedule();
        }else schedule(12000);
      }else{
        if(signedIn)notify('Saved here. XiO will retry when connected.');
        schedule(15000);
      }
    }finally{
      running=false;
      if(dirty && !timer)schedule();
    }
  }
  addEventListener('storage',event=>{if(event.key===key && validName(profile()))me=profile()});
  addEventListener('online',()=>schedule(0));
  addEventListener('booster-wall-changed',()=>schedule());
  marketUpdates.addEventListener('change',()=>schedule(600));
  addEventListener('pagehide',()=>{if(dirty)void flush(true)});
  document.addEventListener('visibilitychange',()=>{
    if(!dirty)return;
    if(document.hidden)void flush(true);
    else schedule(0);
  });
  function rename(back){
    if(blocked)return;
    pickName(dialog,async name=>{
      if(running)throw Error('busy');
      running=true;
      try{
        if(Object.keys(getState().owned).length)await loadMarket();
        const state=getState();
        const player=snapshot(state,name);
        const fields=saveFields(state);
        const body=JSON.stringify({version:me.version,player,rename:true,...fields});
        const result=await request('/me',{method:'POST',body,guest:me.guest});
        me={...name,...result,guest:me.guest,revision:state.revision};
        save();latest=snapshotKey(player,fields);lastVersion=state.revision;
        back();
      }finally{running=false;if(dirty && !timer)schedule()}
    },false,null,{name:nickname(me),back});
  }
  async function draw(pack, size) {
    if (!me.id || blocked || !navigator.onLine) return;
    const body = JSON.stringify({pack, size});
    const result = await request('/draw', {method:'POST', guest:me.guest, body, timeout:1500});
    return result.cards;
  }
  async function drawBatch(packs) {
    if (!me.id || blocked || !navigator.onLine) return;
    const body = JSON.stringify({packs});
    const result = await request('/draw', {method:'POST', guest:me.guest, body, timeout:2500});
    return result.deals;
  }
  async function trade(action, offer) {
    if(blocked || !navigator.onLine) throw Error('offline');
    if(action==='decline') {
      const {id,give,want}=offer;
      return privateRequest('/trades',{method:'POST',body:JSON.stringify({action,id,give,want})});
    }
    if(dirty) await flush();
    const state=getState();
    if(running || blocked || state.revision!==me.revision || state.revision!==lastVersion)
      throw Error('busy');
    const {send,receive}=tradeCards(action,offer);
    if(!canTrade(state,send)) throw Error('protected');
    running=true;
    let submitted=false;
    try {
      const prices=await loadMarket();
      const totals=tradeValues(send,action==='post'?offer.want:receive,id=>cardCents(prices,id));
      const value=collectionValue(state.owned,prices).cents - totals.send.cents + (action==='post'?0:totals.receive.cents);
      if(state!==getState() || me.revision!==state.revision) throw Error('busy');
      const {id,give,want,recipient}=offer;
      const pricesAtPost=action==='post'?[totals.send.cents,totals.receive.cents]:undefined;
      const last=signedIn?undefined:lastCopies(state,send);
      const instant=action==='post' && isGift(offer);
      const body=JSON.stringify({version:me.version,action:instant?'gift':action,id,give,want,value,recipient,prices:pricesAtPost,last});
      if(!signedIn) {me.pendingTrade=true;save()}
      submitted=true;
      const result=await privateRequest('/trades',{method:'POST',body});
      if(!signedIn) {
        if(!await applyGuestMoves(result)) throw Error('conflict');
        return;
      }
      const saved=migrate(result.progress);
      const data=await transaction(s=>{
        s.owned=saved.owned;
        s.packs=saved.packs;
        s.summons=saved.summons;
        if(instant) {
          if(saved.journey.energy)s.journey.energy=saved.journey.energy;
          else delete s.journey.energy;
          if(saved.journey.giftEnergy)s.journey.giftEnergy=saved.journey.giftEnergy;
        }
        s.settings.dexHistory=saved.settings.dexHistory;
        if (saved.settings.newCards) s.settings.newCards=saved.settings.newCards;
        s.settings.binderCards=saved.settings.binderCards;
        s.settings.wants=s.settings.wants.filter(id=>!s.owned[id]);
        s.settings.completedSets=saved.settings.completedSets;
      },state.revision);
      if(data.conflict) throw Error('conflict');
      me.version=result.version;
      me.revision=lastVersion=data.state.revision;
      save();
      latest=JSON.stringify(snapshot(data.state,me));
      onTrade(data.state);
    } catch(error) {
      // A dropped response can hide a committed swap. Never replay or write the old collection over it.
      if(submitted && !['closed','protected','binder','invalid','full'].includes(error.message)) {
        blocked=true;
        accountError(dialog,error.message==='conflict',error.message!=='conflict');
      } else if(!signedIn && submitted) {
        delete me.pendingTrade;
        save();
      }
      throw error;
    } finally {
      running=false;
      if(dirty && !timer)schedule();
    }
  }
  return {
    schedule, rename, draw, drawBatch, trade, privateRequest, receiveDelivery, getState,
    get syncing() { return running || blocked; },
    get id() { return me.id; },
    get name() { return nickname(me); },
  };
}
