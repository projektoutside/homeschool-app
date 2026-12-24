import { leagueActive, watchLeague } from './league-connection.mjs';

const label='Requested for trade by another player';

// Warm the list during the pack tear. Keep it through flips and the results page,
// then release the subscription. A slow or offline board never delays opening.
export function setupWantGlow(request) {
  let root, stop, timer, connected=false, revision=0;
  const wants=new Set();
  function paint() {
    for(const signal of root?.querySelectorAll('.card-face > trade-signal')??[]) {
      const face=signal.parentElement;
      const active=wants.has(signal.dataset.print);
      if(face.hasAttribute('data-wanted')===active)continue;
      face.toggleAttribute('data-wanted',active);
      const button=face.closest('button.display-card');
      if(!active) {
        face.querySelector('.want-signal')?.remove();
        button?.removeAttribute('aria-description');
        continue;
      }
      button?.setAttribute('aria-description','Another player wants this card');
      const badge=document.createElement('span');
      badge.className='want-signal';
      badge.setAttribute('role','img');
      badge.setAttribute('aria-label','Another player wants this card');
      badge.textContent='♥';
      face.append(badge);
    }
  }
  function schedule(delay) {
    clearTimeout(timer);
    const current=++revision;
    if(!root || !leagueActive())return;
    timer=setTimeout(async()=>{
      try {
        const result=await request('/trades?wants=1');
        if(current!==revision)return;
        if(!Array.isArray(result) || !result.every(id=>typeof id==='string'))throw Error('invalid');
        wants.clear();
        for(const id of result)wants.add(id);
        paint();
        if(!connected)schedule(15000);
      } catch {
        if(current===revision)schedule(12000);
      }
    },delay);
  }
  function live(type,data) {
    if(type==='message') {
      if(data==='wants'||data==='trades')schedule(100);
      return;
    }
    connected=type==='open';
    if(!connected){wants.clear();paint()}
    schedule(0);
  }
  return node=>{
    root=node;
    if(!node) {
      if(stop){stop();stop=null;connected=false;wants.clear();schedule(0)}
      return;
    }
    if(!stop){stop=watchLeague(live);if(!connected)schedule(0)}
    paint();
  };
}

// Watch only while owned cards are mounted. Update the border in place so a live
// request cannot turn a binder page, interrupt a reveal or steal keyboard focus.
export function setupTradeGlow(owned,request) {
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
