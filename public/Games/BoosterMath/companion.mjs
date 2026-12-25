import { drawPikachu, loadPikachu } from './prop-art.mjs';
import { electricScene, duration, impact, smooth } from './electric-scene.mjs';
import { unlock, electricSound } from './audio.mjs';
import { zapdosActor } from './zapdos.mjs';
import { starterActor } from './starter-moves.mjs';

const actors = {
  figure:{load:loadPikachu, draw:drawPikachu, scene:electricScene, duration, impact, sound:electricSound},
  zapdos:zapdosActor,
  squirtle:starterActor('squirtle'),
  bulbasaur:starterActor('bulbasaur'),
};
const still = {yaw:0,tilt:0,left:0,right:0,blink:0,breath:0,reach:0,wave:0,tail:0,
  lift:0,focus:0,shout:0,charge:0};

export function portrait(item, live = false) {
  return `<desk-companion data-actor="${item.id}"${live?' live':''} aria-hidden="true"></desk-companion>`;
}

function idleMotion() {
  let blinkAt=1+Math.random()*2, eventAt=.65, gesture=0, began=-10, side=1;
  return t => {
    if (t > blinkAt+.21) blinkAt=t+1.85+Math.random()*3.6;
    if (t > eventAt) {
      began = t;
      eventAt = t+2.5+Math.random()*3.4;
      gesture = (gesture+1+Math.floor(Math.random()*3))%4;
      side = Math.random()>.5 ? 1 : -1;
    }
    const dt=t-began, drift=smooth(0,.54,dt)*(1-smooth(1.26,2.04,dt));
    const twitch=Math.sin(dt*17)*Math.exp(-dt*3.4);
    const breath=Math.sin(t*2.5)+.16*Math.sin(t*4.2);
    return {...still,breath,
      blink:smooth(0,.08,t-blinkAt)*(1-smooth(.095,.21,t-blinkAt)),
      yaw:.055*Math.sin(t*1.5)+(gesture===0?side*drift*.73:0),
      lift:gesture===2?drift:0,
      tilt:.029*Math.sin(t*1.7)+side*drift*(gesture===1 ? .115 : .045),
      left:.035*Math.cos(t*2.7)+(side<0 ? .28*twitch : 0),
      right:.04*Math.sin(t*2.2)+(side>0 ? .28*twitch : 0),
      tail:.04*Math.sin(t*2.6)+.08*Math.sin(t*4.2)*drift,
      wave:gesture===3?drift*(.42+.11*Math.sin(10*dt)):0};
  };
}

class DeskCompanion extends HTMLElement {
  connectedCallback() {
    this.actor=actors[this.dataset.actor];
    this.canvas=document.createElement('canvas');
    this.canvas.width=this.canvas.height=this.hasAttribute('live')?320:384;
    this.replaceChildren(this.canvas);
    this.ctx=this.canvas.getContext('2d');
    const canvas=this.canvas;
    this.loaded=this.actor.load(this.hasAttribute('live')).then(()=>{
      if (!this.isConnected || this.canvas!==canvas) return;
      this.drawStill(still);
      this.setAttribute('ready','');
      if (this.hasAttribute('live')) this.sync();
    });
    if (!this.hasAttribute('live')) return;
    this.desk=this.closest('collector-desk');
    this.shell=this.closest('#shell');
    this.button=this.closest('button');
    this.idle=this.actor.idle || idleMotion();
    this.start=performance.now();
    this.media=matchMedia('(prefers-reduced-motion: reduce)');
    this.observer=new MutationObserver(this.sync);
    this.observer.observe(this.shell,{attributes:true,attributeFilter:['class','data-motion','data-quality','data-page']});
    this.observer.observe(this.desk,{attributes:true,subtree:true,attributeFilter:['open','editing','hidden']});
    this.observer.observe(document.querySelector('#dialog'),{attributes:true,attributeFilter:['open']});
    document.addEventListener('visibilitychange',this.sync);
    this.media.addEventListener('change',this.sync);
  }
  disconnectedCallback() {
    this.removeAttribute('ready');
    if (!this.observer) return;
    this.observer.disconnect();
    this.media.removeEventListener('change',this.sync);
    document.removeEventListener('visibilitychange',this.sync);
    this.onComplete=null;
    this.stop();
  }
  drawStill(pose) {
    const n=this.canvas.width;
    this.ctx.clearRect(0,0,n,n);
    this.render(this.ctx,n/2,n/2,n,pose);
  }
  render=(c,x,y,size,pose)=>{
    c.save();
    // Allow the ears and tail to move past the resting silhouette, keeping the soles grounded.
    const scale=size/320, left=x-150*scale, top=y-142*scale;
    c.translate(left,top);
    c.scale(scale,scale);
    const anchors=this.actor.draw(c,pose);
    c.restore();
    return anchors.map(([u,v])=>[left+u*scale,top+v*scale]);
  };
  get paused() {
    return !this.isConnected || document.hidden ||
      this.shell.classList.contains('host-paused') || this.shell.dataset.page!=='home' ||
      !!document.querySelector('dialog[open]');
  }
  get onDesk() {
    return !this.button.hidden && !this.desk.editing;
  }
  get reduced() {
    const {motion}=this.shell.dataset;
    return motion==='reduced' || (motion==='system' && this.media.matches);
  }
  sync=()=>{
    if (!this.hasAttribute('ready')) return;
    if (!this.stage) this.finishPurchase();
    if (this.paused || this.reduced || (!this.onDesk && !this.previewOnly)) {
      const freeze = this.paused && !this.reduced && this.onDesk && !!this.offset;
      this.stop(freeze);
      this.drawStill(freeze ? this.offset : still);
    } else if (!this.frame) {
      if (this.stoppedAt) this.start+=performance.now()-this.stoppedAt;
      this.stoppedAt=0;
      this.frame=requestAnimationFrame(this.tick);
    }
  };
  stop(freeze=false) {
    this.stoppedAt ||= performance.now();
    cancelAnimationFrame(this.frame);
    this.frame=0;
    this.endScene();
    this.feedback?.cancel();
    if (this.actor.motion && !freeze) {
      this.offset=null;
      this.button.style.removeProperty('translate');
    }
  }
  // A purchase survives an interrupted animation. Wait until the desk is visible.
  finishPurchase() {
    if (!this.onComplete || this.paused) return;
    const showReward=this.onComplete;
    this.onComplete=null;
    showReward();
  }
  endScene() {
    this.previewOnly=false;
    this.stage?.remove();
    this.stage=null;
    this.fx=null;
    this.stopSound?.();
    this.stopSound=null;
    this.shake?.cancel();
    this.shake=null;
    this.removeAttribute('casting');
    this.finishPurchase();
  }
  async activate({purchase=false, onComplete}={}) {
    if (!this.hasAttribute('ready')) await this.loaded;
    if (!this.isConnected || this.onComplete) return;
    if (purchase) this.onComplete=onComplete;
    if (this.paused) return;
    if (this.desk.querySelector('.companion-scene') || (!this.onDesk && !purchase)) return this.finishPurchase();
    if (this.reduced) {
      this.feedback?.cancel();
      this.feedback=this.canvas.animate({filter:['none','brightness(1.22) drop-shadow(0 0 7px gold)','none']},820);
      return this.finishPurchase();
    }
    unlock();
    this.previewOnly=!this.onDesk;
    const stage=document.createElement('canvas');
    stage.className='companion-scene';
    stage.setAttribute('aria-hidden','true');
    this.desk.append(stage);
    this.stage=stage;
    const area=stage.getBoundingClientRect(), home=this.getBoundingClientRect();
    const {width:w,height:h}=area;
    this.light=this.shell.dataset.quality==='light';
    const res=Math.min(devicePixelRatio||1,2,Math.sqrt((this.light?420000:1350000)/(w*h)));
    stage.width=Math.round(w*res);
    stage.height=Math.round(h*res);
    this.fx=stage.getContext('2d');
    this.fx.scale(res,res);
    // A purchase can happen with Pikachu put away. Keep the player's layout intact.
    this.origin=this.previewOnly ? {x:w/2,y:h/2,size:1} :
      {x:home.x-area.x+home.width/2,y:home.y-area.y+home.height/2,size:Math.min(home.width,home.height)};
    if (this.offset) {
      this.origin.x-=this.offset.x;
      this.origin.y-=this.offset.y;
    }
    this.w=w; this.h=h;
    this.cast=performance.now();
    this.setAttribute('casting','');
    this.stopSound=this.actor.sound?.(this.actor.impact);
    this.sync();
  }
  tick=now=>{
    this.frame=0;
    // Changes to visibility, dialogs, motion and editing already go through sync().
    const time=Math.max(0,(now-this.start)/1000);
    // Move the actual button with the bird, including during its attack.
    const flight=this.actor.motion?.(time,this.flightRange);
    if (flight) {
      this.offset=flight;
      this.button.style.translate=flight.x+'px '+flight.y+'px';
    }
    if (this.stage) {
      const t=Math.max(0,(now-this.cast)/1000);
      if (t>=this.actor.duration || Math.abs(this.w-this.desk.clientWidth)>1 || Math.abs(this.h-this.desk.clientHeight)>1) {
        this.endScene();
        this.last=0;
        if (this.paused || !this.onDesk) {
          this.drawStill(still);
          return;
        }
      } else {
        if (t>=this.actor.impact && !this.light && !this.shake)
          this.shake=this.desk.plane.animate({transform:['none','translate(5px,-3px)','translate(-4px,3px)',
            'translate(2px,-1px)','none']},{duration:320,easing:'ease-out'});
        const origin=flight ? {x:this.origin.x+flight.x,y:this.origin.y+flight.y,size:this.origin.size} : this.origin;
        this.actor.scene(this.fx,this.w,this.h,origin,t,this.render,flight || this.idle(time),this.light);
      }
    }
    if (!this.stage && (!this.last || now-this.last>=(this.shell.dataset.quality==='light'?80:38))) {
      this.drawStill(flight || this.idle(time));
      this.last=now;
    }
    this.frame=requestAnimationFrame(this.tick);
  };
}
customElements.define('desk-companion',DeskCompanion);
