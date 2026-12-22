import { leagueActive, request, watchLeague } from './league-connection.mjs';
import { playerId, validAlias } from './league-rules.mjs';

// Share the league connection while the desk is mounted. Never interrupt a round.
export function createNudges(notify) {
  let button, stop, timer, version=0, connected=false;
  const inbox={
    items:[], onchange:null,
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
    const count=inbox.items.length;
    if(count) {
      button.dataset.nudges=count;
      button.setAttribute('aria-description',count+(count===1?' desk invitation':' desk invitations'));
    } else {
      delete button.dataset.nudges;
      button.removeAttribute('aria-description');
    }
  }
  function update(items) {
    const first=items[0];
    if(first && !inbox.items.some(n=>n.id===first.id) && button && !document.querySelector('dialog[open]'))
      notify(first.name+' invited you to see their cards. Open the leaderboard.');
    inbox.items=items;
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
      const {items}=await request('/nudges');
      if(seq!==version)return;
      if(!Array.isArray(items) || !items.every(n=>playerId(n.id) && playerId(n.sender) && validAlias(n.name)))
        throw Error('Invalid invitations');
      update(items);
      // Check for expiration even when the socket stays connected.
      if(!connected || items.length)schedule(connected?60000:15000);
    } catch {
      if(seq===version)schedule(15000);
    }
  }
  function live(type,data) {
    if(type==='message') {
      if(data==='nudges' || inbox.items.some(n=>n.sender===data))schedule(120);
      return;
    }
    connected=type==='open';
    schedule(0);
  }
  return inbox;
}
