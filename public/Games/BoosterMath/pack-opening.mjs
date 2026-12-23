import { boosterFrame } from './products.mjs';
import { ease, glow } from './summon-scene.mjs';
import { cue, unlock } from './audio.mjs';

export function reducedMotion(settings) {
  return settings.motion === 'reduced' ||
    (settings.motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}

export function quickOpening(settings) {
  return settings.quality === 'light' || reducedMotion(settings);
}

// Both edges of the tear use the same cut. Coordinates are fractions of the foil.
const cut = Array.from({length: 65}, (_, i) =>
  .109 + .006*Math.sin(i*.31) + .005*Math.cos(i*1.7) + (i%2 ? .004 : -.003));

function splitFoil(pack) {
  const wrapper = pack.querySelector('.wrapper');
  const photo = wrapper.querySelector('img');
  const img = photo?.naturalWidth ? photo : null;
  const bounds = img?.classList.contains('framed-pack') && boosterFrame(img.src, img.dataset.design);
  const [left, top, right, bottom] = bounds || [0, 0, 100, 100];
  const w = pack.offsetWidth, h = pack.offsetHeight;
  const sw = img && img.naturalWidth*(right-left)/100;
  const sh = img && img.naturalHeight*(bottom-top)/100;
  const width = img ? Math.min(w, h*sw/sh) : w;
  const height = img ? Math.min(h, w*sh/sw) : h;
  const x = (w-width)/2, y = (h-height)/2;
  const points = cut.map((v,i) => (x+width*i/64)/w*100+'% '+(y+height*v)/h*100+'%').join(',');
  const strip = document.createElement('canvas');
  strip.className = 'foil-strip';
  strip.setAttribute('aria-hidden','true');
  const scale = Math.min(2, devicePixelRatio);
  strip.width = Math.ceil(w*2*scale);
  strip.height = Math.ceil(h*.72*scale);
  const c = strip.getContext('2d');
  if (!c) return () => {};
  let tab;
  if (!img) {
    // The built-in illustrated wrapper remains vector art, even offline.
    tab = wrapper.querySelector('svg').cloneNode(true);
    tab.classList.add('foil-tab');
    tab.style.clipPath = 'polygon(0 0,' + points + ',100% 0)';
    pack.append(tab);
  }
  wrapper.style.clipPath = 'polygon(0 100%,' + points + ',100% 100%)';
  pack.append(strip);

  // Bend the detached side up around the moving rip, then let the tab fly free.
  return (progress, side, release = 0) => {
    const lift = u => Math.max(0, progress-(side > 0 ? u : 1-u));
    const bend = u => {
      const d = lift(u);
      return height*(.18*d**1.35 + .028*Math.sin(d*6)**2);
    };
    const tip = side > 0 ? progress : 1-progress;
    const angle = side*release*.72;
    c.setTransform(1,0,0,1,0,0);
    c.clearRect(0,0,strip.width,strip.height);
    c.setTransform(strip.width/(w*2),0,0,strip.height/(h*.72),strip.width*.25,strip.height*.49/.72);
    c.translate(x,y);
    // The silver lining crumples along the exposed edge.
    const edge = c.createLinearGradient(0,0,width,0);
    for (let i=0;i<=12;i++)
      edge.addColorStop(i/12,['#697b99','#fffced','#a6cdf1','#45567a'][i%4]);
    const step = width/64;
    for (let i=0;i<64;i++) {
      if (lift(i/64)<=0) continue;
      const py=cut[i]*height;
      c.fillStyle = edge;
      c.fillRect(i*step,py-height*.009,step+.4,height*(.014+.007*Math.sin(i*4)**2));
    }
    c.save();
    c.globalAlpha = 1-ease(release,.4,1);
    c.translate(width*(.5+side*release*.48),-release*height*.23);
    c.rotate(angle);
    c.translate(-width*.5,0);
    if (tab) {
      tab.style.transformOrigin = side > 0 ? 'right top' : 'left top';
      tab.style.transform = `translate(${side*release*48}%,${-release*23}%) rotate(${angle+side*progress*.26}rad)`;
      tab.style.opacity = c.globalAlpha;
    }
    for (let i=0;i<64;i++) {
      const u=i/64, v=(i+1)/64, a=bend(u), b=bend(v);
      const h0=cut[i]*height, h1=cut[i+1]*height;
      c.save();
      c.transform(1,(a-b)/step,0,1,i*step,-a);
      if (img) {
        c.beginPath();
        c.moveTo(0,0); c.lineTo(step+.5,0); c.lineTo(step+.5,h1); c.lineTo(0,h0);
        c.closePath();
        c.clip();
        c.drawImage(img,img.naturalWidth*left/100+u*sw,img.naturalHeight*top/100,
          sw/64,sh*.14,0,0,step+.5,height*.14);
        const shine = lift(u);
        if (shine) {
          c.fillStyle = `rgba(255,250,234,${.12+.33*Math.sin(shine*13)**4})`;
          c.fillRect(0,0,step+.5,h0);
        }
      }
      c.restore();
    }
    c.restore();
    if (progress > 0 && release < 1) {
      const px = width*tip, py = height*cut[Math.round(64*tip)];
      c.globalCompositeOperation = 'lighter';
      const power = (1-release)*ease(progress,0,.12);
      glow(c,px,py,width*.21,height*.11,'#ffb635',power);
      glow(c,px,py,width*.43,3,'#fff6b8',power);
      glow(c,px,py,2,height*.09,'#ffffff',power);
      for (let j=0;j<18;j++) {
        const age = (progress*3+release+j*.618)%1;
        c.globalAlpha = power*Math.sin(age*Math.PI);
        c.fillStyle = j%3 ? '#fffed9' : '#ffab44';
        c.fillRect(px-side*age*width*(.13+.23*Math.cos(j)),py+height*age*(.11*Math.sin(7*j)-.06),2,3);
      }
      c.globalCompositeOperation = 'source-over';
      c.globalAlpha = 1;
    }
  };
}

export function bindOpening(stage, settings, run, asleep) {
  const pack = stage.querySelector('.tearable');
  const card = stage.querySelector('.rising-back');
  const quick = quickOpening(settings);
  let drag, paint, direction = 1, progress = 0, playing = false;
  const render = (p, release) => {
    try {
      if (!paint) {
        stage.classList.add('pulling');
        paint = splitFoil(pack);
      }
      stage.style.setProperty('--charge', p);
      paint(p,direction,release);
      pack.style.setProperty('--cut', (direction>0 ? p : 1-p)*100+'%');
    } catch {
      // A photo may change during the drag. Let the intact pack slide away.
      pack.querySelector('.wrapper').style.removeProperty('clip-path');
      pack.querySelectorAll('.foil-strip,.foil-tab').forEach(e => e.remove());
      paint = () => {};
    }
  };
  function reset() {
    drag = null;
    if (playing) return;
    stage.classList.remove('pulling');
    stage.style.removeProperty('--charge');
    pack.querySelector('.wrapper').style.removeProperty('clip-path');
    pack.querySelectorAll('.foil-strip,.foil-tab').forEach(e => e.remove());
    progress = 0;
    paint = null;
  }
  stage.addEventListener('pointerdown',e => {
    if (playing || !e.isPrimary || e.button !== 0) return;
    const box = pack.getBoundingClientRect();
    if (e.clientY > box.top+Math.max(65,box.height*.25)) return;
    unlock();
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, width:box.width};
    stage.setPointerCapture(e.pointerId);
  });
  stage.addEventListener('pointermove',e => {
    if (!drag || drag.id!==e.pointerId || playing) return;
    const dx=e.clientX-drag.x;
    if (!progress && (Math.abs(dx)<6 || Math.abs(dx)<Math.abs(e.clientY-drag.y))) return;
    if (!progress) {
      direction = Math.sign(dx);
      cue('foil');
    }
    progress = Math.max(progress,Math.min(1,dx*direction/(drag.width*.8)));
    if (!quick) render(progress,0);
  });
  stage.addEventListener('lostpointercapture',() => { if (drag) reset(); });
  stage.addEventListener('pointercancel',reset);
  stage.addEventListener('pointerup',e => {
    if (!drag || e.pointerId!==drag.id || playing) return;
    const dx=e.clientX-drag.x;
    if (Math.abs(dx)>=Math.min(35,drag.width*.23) && Math.abs(dx)>Math.abs(e.clientY-drag.y)) {
      if (!progress) direction = Math.sign(dx);
      drag = null;
      run('tear');
    } else reset();
  });
  return () => {
    if (playing) return;
    playing = true;
    drag = null;
    if (!progress) cue('foil');
    const rip = 760*(1-progress);
    let time = 0, last;
    const tick = now => {
      if (!stage.isConnected) return;
      if (!asleep()) time += Math.min(100,now-(last??now));
      last = now;
      if (quick || time >= rip+870) {
        run('finish-tear');
        return;
      }
      requestAnimationFrame(tick);
      if (asleep()) return;
      const p = rip ? progress+(1-progress)*ease(time,0,rip) : 1;
      const s = time-rip, release = ease(s,0,400);
      const drop = ease(s,75,766), pull = ease(s,70,850);
      if (s >= 0) stage.classList.add('unsealed');
      render(p,release);
      pack.style.transform = `translate(${-direction*drop*12}%,${drop*134}%) rotate(${direction*(2*Math.sin(18*p)*(1-release)-drop*9)}deg)`;
      pack.style.opacity = 1-ease(drop,.68,1);
      card.style.opacity = ease(s,50,135);
      card.style.transform = `translateY(${(1-pull)*5}%) rotate(${direction*5*Math.sin(Math.PI*pull)}deg) scale(${.52+.48*pull})`;
    };
    requestAnimationFrame(tick);
  };
}
