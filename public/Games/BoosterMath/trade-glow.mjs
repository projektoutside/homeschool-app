import { leagueActive, request, watchLeague } from './league-connection.mjs';

const label='Requested for trade by another player';

// Watch only while owned cards are mounted. Update the border in place so a live
// request cannot turn a binder page, interrupt a reveal or steal keyboard focus.
export function setupTradeGlow(owned) {
  const faces=new Set();
  let wanted=new Set(), stop, timer, version=0, connected=false;
  function show(ids) {
    wanted=new Set(ids);
    for(const face of faces) face.update();
  }
  function schedule(delay) {
    clearTimeout(timer);
    version++;
    if(faces.size && leagueActive()) timer=setTimeout(refresh,delay);
  }
  async function refresh() {
    const current=version;
    try {
      const ids=await request('/trades?requested=1');
      if(current!==version) return;
      if(!Array.isArray(ids) || !ids.every(id=>typeof id==='string')) throw Error('Invalid requests');
      show(ids);
      if(!connected) schedule(15000);
    } catch {
      if(current!==version) return;
      show([]);
      schedule(15000);
    }
  }
  function live(type,data) {
    if(type==='message'){
      if(data==='trades') schedule(120);
      return;
    }
    connected=type==='open';
    if(!connected) show([]);
    schedule(0);
  }
  customElements.define('trade-signal',class extends HTMLElement {
    connectedCallback() {
      if(!owned()?.[this.dataset.print]) return;
      faces.add(this);
      this.update();
      if(!stop) {
        stop=watchLeague(live);
        if(!connected) schedule(100);
      }
    }
    disconnectedCallback() {
      if(!faces.delete(this) || faces.size) return;
      queueMicrotask(()=>{
        if(faces.size || !stop) return;
        stop();
        stop=null;
        connected=false;
        schedule(0);
        wanted.clear();
      });
    }
    update() {
      const id=this.dataset.print;
      const active=wanted.has(id) && !!owned()?.[id];
      const card=this.parentElement;
      if(!card || card.hasAttribute('data-requested')===active) return;
      card.toggleAttribute('data-requested',active);
      const button=card.closest('button[aria-label]');
      if(button) {
        const suffix=' · '+label, name=button.getAttribute('aria-label');
        if(active && !name.endsWith(suffix)) button.setAttribute('aria-label',name+suffix);
        if(!active && name.endsWith(suffix)) button.setAttribute('aria-label',name.slice(0,-suffix.length));
      }
      if(active) {
        card.title=label;
        this.setAttribute('role','img');
        this.setAttribute('aria-label',label);
      } else {
        card.removeAttribute('title');
        this.removeAttribute('role');
        this.removeAttribute('aria-label');
      }
    }
  });
}
