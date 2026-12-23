import { leagueActive, request, watchLeague } from './league-connection.mjs';
import { playerId, validAlias } from './league-rules.mjs';

// Share the league connection while the desk is mounted. Never interrupt a round.
export function createNudges(notify) {
  let button, stop, timer, version=0, connected=false;
  const inbox={
    items:[], trades:{count:0,first:null,reply:null}, onchange:null,
    attach(node) {
      button=node;
      if(!node) {
        stop?.();
        stop=null;
        connected=false;
        schedule(0);
        return;
      }
      badge();
      if(stop)return;
      stop=watchLeague(live);
      if(!connected)schedule(100);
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
    const count=items.length+trades.count+Number(!!trades.reply);
    if(count) {
      button.dataset.nudges=count;
      button.setAttribute('aria-description',[
        trades.count && (trades.count===1?'1 trade request':trades.count+' trade requests'),
        trades.reply && 'Trade reply',
        items.length && (items.length===1?'1 desk invitation':items.length+' desk invitations'),
      ].filter(Boolean).join(', '));
    } else {
      delete button.dataset.nudges;
      button.removeAttribute('aria-description');
    }
  }
  function update(items,trades=inbox.trades) {
    const first=items[0];
    if(button && !document.querySelector('dialog[open]')) {
      if(trades.first && trades.first.id!==inbox.trades.first?.id)
        notify(trades.first.name+' sent a trade request. Open the leaderboard.');
      else if(trades.reply && trades.reply.id!==inbox.trades.reply?.id)
        notify('Your trade has a reply. Open the leaderboard.');
      else if(first && !inbox.items.some(n=>n.id===first.id))
        notify(first.name+' invited you to see their cards. Open the leaderboard.');
    }
    inbox.items=items;
    inbox.trades=trades;
    badge();
    inbox.onchange?.();
  }
  function schedule(delay) {
    clearTimeout(timer);
    version++;
    if(button && leagueActive())timer=setTimeout(refresh,delay);
  }
  async function refresh() {
    const seq=version;
    try {
      const {items,trades}=await request('/nudges');
      if(seq!==version)return;
      if(!Array.isArray(items) || !items.every(n=>playerId(n.id) && playerId(n.sender) && validAlias(n.name)))
        throw Error('Invalid invitations');
      if(trades && (!Number.isSafeInteger(trades.count) || trades.count<0 ||
        (trades.count && (!playerId(trades.first?.id) || !validAlias(trades.first.name))) ||
        (trades.reply && (!playerId(trades.reply.id) || (trades.reply.name!==null && !validAlias(trades.reply.name))))))
        throw Error('Invalid trade inbox');
      update(items,trades);
      // Check for expiration even when the socket stays connected.
      if(!connected || items.length)schedule(connected?60000:15000);
    } catch {
      if(seq===version)schedule(15000);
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
