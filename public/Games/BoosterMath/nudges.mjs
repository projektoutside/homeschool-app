import { leagueActive, signedIn, watchLeague } from './league-connection.mjs';
import { playerId, validAlias } from './league-rules.mjs';
import { setById, isLeagueSet } from './library.mjs';
import { validPack } from './pack-trades.mjs';

// Keep deliveries in sync even while the player is away from the desk.
export function createNudges(notify,receiveDelivery,request) {
  let button, watching=false, timer, version=0, connected=false;
  const inbox={
    items:[], trades:{count:0,first:null,reply:null}, onchange:null,
    attach(node) {
      const returning=node && !button;
      button=node;
      badge();
      if(!watching) {
        watching=true;
        watchLeague(live);
        if(!connected)schedule(100);
      } else if(returning) schedule(0);
    },
    async seen(id) {
      await request('/trades',{method:'POST',body:JSON.stringify({action:'seen',id})});
      if(inbox.trades.gift?.id===id)schedule(0);
      if(inbox.trades.reply?.id===id) update(inbox.items,{...inbox.trades,reply:null});
    },
    async dismiss(id) {
      await request('/nudges',{method:'POST',body:JSON.stringify({action:'dismiss',id})});
      update(inbox.items.filter(item=>item.id!==id));
      schedule(120);
    }
  };
  function badge() {
    if(!button)return;
    const {trades,items}=inbox;
    const count=items.length+trades.count+Number(!!trades.reply)+(trades.gift?.count??0);
    if(count) {
      button.dataset.nudges=count;
      button.setAttribute('aria-description',[
        trades.count && (trades.count===1?(trades.first.gift?'1 gift':'1 trade request'):trades.count+' inbox items'),
        trades.reply && 'Trade reply',
        trades.gift && 'Pack gift delivered',
        items.length && (items.length===1?'1 desk invitation':items.length+' desk invitations'),
      ].filter(Boolean).join(', '));
    } else {
      delete button.dataset.nudges;
      button.removeAttribute('aria-description');
    }
  }
  let waitingForWelcome = false;
  function announce(items,trades,previous) {
    const first=items[0];
    if(button && !document.querySelector('dialog[open]')) {
      if(trades.gift && trades.gift.id!==previous.trades.gift?.id) {
        const {packs,name,sender}=trades.gift;
        const label=packs.length===1?'a Pokémon pack':packs.length+' Pokémon packs';
        const set=packs.length===1?setById[packs[0].split(':')[2]].name+' · ':'';
        notify('You’ve been gifted '+label+' by '+name+'! '+set+'Binder → Packs',sender);
      } else if(trades.first && trades.first.id!==previous.trades.first?.id)
        notify(trades.first.name+(trades.first.gift?' sent you a gift! ':' sent a trade request. ')+(playerId(trades.first.sender)?'Visit player':'Open the leaderboard.'),trades.first.sender);
      else if(trades.reply && trades.reply.id!==previous.trades.reply?.id)
        notify(trades.reply.gift?(trades.reply.declined?'Gift returned to Binder → Packs.':'Your gift was collected!')
          :trades.reply.packs?(trades.reply.declined?'Trade declined. Your offer is back.':'Trade accepted! Check your Binder.')
          :trades.reply.declined?'Trade declined. Your cards are back.':'Trade accepted! Cards added to your collection.');
      else if(first && !previous.items.some(n=>n.id===first.id))
        notify(first.name+' invited you to see their cards. Visit player',first.sender);
    }
  }
  function update(items,trades=inbox.trades) {
    // A returning player can receive mail before dismissing the season welcome.
    const welcome = document.querySelector('dialog.season-gate[open]');
    if (welcome && !waitingForWelcome) {
      waitingForWelcome = true;
      const previous = {items:inbox.items, trades:inbox.trades};
      welcome.addEventListener('close', () => {
        waitingForWelcome = false;
        announce(inbox.items,inbox.trades,previous);
      }, {once:true});
    } else if (!waitingForWelcome) announce(items,trades,inbox);
    inbox.items=items;
    inbox.trades=trades;
    badge();
    inbox.onchange?.();
  }
  function schedule(delay) {
    clearTimeout(timer);
    version++;
    if(leagueActive())timer=setTimeout(refresh,delay);
  }
  async function refresh() {
    const seq=version;
    try {
      const {items,trades}=await request(signedIn?'/nudges':'/trades?inbox=1');
      if(seq!==version)return;
      if(!Array.isArray(items) || !items.every(n=>playerId(n.id) && playerId(n.sender) && validAlias(n.name)))
        throw Error('Invalid invitations');
      if(trades && (!Number.isSafeInteger(trades.count) || trades.count<0 ||
        (trades.gift && (!playerId(trades.gift.id) || !playerId(trades.gift.sender) || !validAlias(trades.gift.name) ||
          !Number.isSafeInteger(trades.gift.count) || trades.gift.count<1 || !Array.isArray(trades.gift.packs) ||
          !trades.gift.packs.length || !trades.gift.packs.every(id=>validPack(id,isLeagueSet)))) ||
        (trades.count && (!playerId(trades.first?.id) || !validAlias(trades.first.name))) ||
        (trades.reply && (!playerId(trades.reply.id) || (trades.reply.name!==null && !validAlias(trades.reply.name))))))
        throw Error('Invalid trade inbox');
      await receiveDelivery(trades?.deliveryVersion);
      if(seq!==version)return;
      if(button)update(items,trades);
      // Check for expiration even when the socket stays connected.
      if(!connected || items.length)schedule(connected?60000:15000);
    } catch(error) {
      if(seq===version)schedule(error.message==='busy'?500:15000);
    }
  }
  function live(type,data) {
    if(type==='message') {
      if(data==='nudges' || data==='trades' || inbox.items.some(n=>n.sender===data))schedule(120);
      return;
    }
    connected=type==='open';
    schedule(0);
  }
  return inbox;
}
