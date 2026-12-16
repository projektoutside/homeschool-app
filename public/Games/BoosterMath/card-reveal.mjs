import { rarityInfo, cardImageUrls } from './tcgdex.mjs';
import { photoIds } from './library.mjs';
import { cue } from './audio.mjs';
import { ease, glow, line, oval } from './summon-scene.mjs';
import { quickOpening } from './pack-opening.mjs';

const {sin, cos, PI} = Math;
const circle = PI*2;
// Visual treatments only. Keep the catalog's exact label, including unknowns.
const finishes = {
  plain:     {color:'#afc7e7', duration:650, count:8, rate:1},
  common:    {color:'#b0ecff', duration:720, count:12, rate:1.12},
  uncommon:  {color:'#38ffad', duration:930, count:21, rate:1.06},
  rare:      {color:'#3095ff', duration:1160, count:30, rate:1},
  prism:     {color:'#bb63ff', duration:1360, count:36, rate:.95},
  sun:       {color:'#ffac24', duration:1590, count:48, rate:.88},
  supernova: {color:'#ff214a', duration:1850, count:64, rate:.81},
};

export function finishFor(id) {
  const rarity = rarityInfo(id);
  if (!rarity) return 'plain';
  const {label, tier} = rarity;
  if (/special illustration|secret|hyper|black white|mega attack|rgb rare/i.test(label)) return 'supernova';
  if (/illustration|shiny ultra|full art|rainbow|gold|legend|character super|futuristic/i.test(label)) return 'sun';
  if (tier === 'ultra' || /triple rare|rare shining|character rare/i.test(label)) return 'prism';
  return tier === 'other' ? 'plain' : tier;
}

export function readyCard(stage, {items, index, flipped}) {
  if (flipped) {
    const finish = finishFor(items[index].id);
    stage.dataset.finish = finish;
    stage.style.setProperty('--spark', finishes[finish].color);
  }
  // Give the first image the whole tear to load, then stay one card ahead.
  const item = items[index + (flipped ? 1 : 0)];
  if (item && !photoIds.has(item.id)) {
    const url = cardImageUrls(item.id)?.high;
    if (url) new Image().src = url;
  }
}

function sparkle(c,x,y,r,color) {
  glow(c,x,y,r*2.7,r*2.7,color,.85);
  c.save();
  c.translate(x,y);
  c.scale(r,1.42*r);
  c.beginPath();
  c.moveTo(0,-1);
  for (let j=0; j<4; j++) {
    c.quadraticCurveTo(.07,-.07,1,0);
    c.rotate(PI/2);
  }
  c.fillStyle = '#fff';
  c.fill();
  c.restore();
}

// The card hides the center of the burst. Draw particles behind its edges
// so the front stays legible all the way through the reveal.
function burst(c,kind,style,t) {
  const {width:w, height:h} = c.canvas;
  const {color,count} = style;
  const scale = Math.min(w*.43,h*.34);
  const p = ease(t,.28,.92);
  const fade = ease(t,.05,.39)*(1-ease(t,.59,1));
  c.clearRect(0,0,w,h);
  c.save();
  c.translate(w/2,h/2);
  c.scale(scale,scale);
  c.globalCompositeOperation = 'lighter';
  c.globalAlpha = fade;
  glow(c,0,0,2.3,2.6,color,.8);
  glow(c,0,0,2.7,.085,'#ffffff',1-p);
  if (kind === 'rare' || kind === 'supernova') {
    for (let j=0;j<3;j++) {
      const r = .24 + 1.78*ease(t,.21+j*.09,.68+j*.13);
      c.beginPath();
      c.ellipse(0,0,r,r*.82,t*2+j,0,circle);
      c.strokeStyle = j===1 ? '#ffffff' : color;
      c.lineWidth = .02*(1-p)+.003;
      c.stroke();
    }
  }
  if (kind === 'sun' || kind === 'supernova') {
    c.save();
    c.rotate(.66*p);
    for (let j=0;j<32;j++) {
      c.rotate(circle/32);
      const length = 1.55+.61*sin(j*17)**2;
      const beam = c.createLinearGradient(0,0,length,0);
      beam.addColorStop(0,'#ffffda');
      beam.addColorStop(.54,j%3 ? color : '#fff285');
      beam.addColorStop(1,color+'00');
      c.beginPath();
      c.moveTo(0,0); c.lineTo(length,-.079); c.lineTo(length,.079);
      c.fillStyle = beam;
      c.fill();
    }
    c.restore();
  }
  for (let i=0;i<count;i++) {
    const q = ease(t,.16+(i%7)*.039,.78+.19*sin(i*4)**2);
    const a = circle*i/count + .18*sin(i*5) + (kind==='uncommon' ? 1.5*q : .25*p);
    const d = .36+(1.02+.56*cos(i*3.75)**2)*q;
    const x=cos(a)*d, y=sin(a)*d*1.24 + q*q*.23;
    const r=.044+.053*cos(5*i)**2;
    c.globalAlpha = Math.sin(q*PI)**.6;
    if (kind === 'prism') {
      c.save();
      c.translate(x,y);
      c.rotate(a+q*3);
      c.scale(r*(.15+Math.abs(cos(i+t*6))),r*1.74);
      c.fillStyle = i%2 ? '#ffaeff' : '#b778ff';
      c.beginPath(); c.moveTo(0,-1); c.lineTo(1,0); c.lineTo(0,1); c.lineTo(-1,0); c.fill();
      c.fillStyle = '#fff0ff';
      c.beginPath(); c.moveTo(0,-1); c.lineTo(.25,0); c.lineTo(-1,0); c.fill();
      c.restore();
    } else if (kind==='uncommon' && i%2) {
      oval(c,x,y,r*.47,r*1.4,'#9affbf',a);
    } else {
      if (kind==='supernova' || kind==='rare')
        line(c,x*.76,y*.76,x,y,color,.013);
      sparkle(c,x,y,r,kind==='supernova' && i%3===0 ? '#ffb135' : color);
    }
  }
  c.restore();
}

export function presentCard(main, back, settings) {
  const stage = main.querySelector('.reveal-stage');
  if (!stage || !back) return;
  const kind = stage.dataset.finish;
  const style = finishes[kind];
  cue('card',{rate:style.rate});
  if (quickOpening(settings)) return;

  const spin = stage.querySelector('.card-spin');
  const canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  stage.prepend(canvas);
  const c = canvas.getContext('2d');
  spin.append(back);
  stage.classList.add('turning');
  const rare = ['rare','prism','sun','supernova'].includes(kind);
  const apex = kind === 'supernova';
  let elapsed=0, last, sounded=false;
  const settle = () => {
    spin.style.removeProperty('transform');
    spin.style.removeProperty('--glint');
    stage.classList.remove('turning','face-down');
    canvas.remove();
    back.remove();
  };
  function frame(now) {
    if (!stage.isConnected) return;
    if (document.hidden || document.body.matches('.host-paused')) {
      last=now;
      requestAnimationFrame(frame);
      return;
    }
    elapsed += Math.min(90,now-(last??now));
    last=now;
    const t = elapsed/style.duration;
    if (t>=1) return settle();
    const turn = ease(t,apex ? .17 : .065,.64);
    const tilt = sin(turn*PI);
    const lift = sin(PI*ease(t,0,.9));
    const bounce = sin(PI*ease(t,.49,.93));
    const angle = 180*(1-turn)-9*bounce;
    const scale = 1-(apex ? .17 : .085)*lift+.087*bounce;
    spin.style.transform = `rotateZ(${tilt*(kind==='prism' ? 12 : -5)}deg) rotateX(${-lift*9}deg) rotateY(${angle}deg) scale(${scale})`;
    spin.style.setProperty('--glint',(-110+220*ease(t,.35,.93))+'%');
    if (!sounded && angle<=90) {
      sounded=true;
      stage.classList.remove('face-down');
      if (rare) cue('rare',{rate:style.rate, volume:apex ? .47 : .29});
    }
    if (c) {
      const scale = Math.min(devicePixelRatio,1.5,740/Math.max(stage.clientWidth,stage.clientHeight));
      const width=Math.round(stage.clientWidth*scale), height=Math.round(stage.clientHeight*scale);
      if (canvas.width!==width || canvas.height!==height) {
        canvas.width=width;
        canvas.height=height;
      }
      if (width && height) {
        try {
          burst(c,kind,style,t);
        } catch {
          settle();
          return;
        }
      }
    }
    requestAnimationFrame(frame);
  }
  stage.classList.add('face-down');
  spin.style.transform='rotateY(180deg)';
  requestAnimationFrame(frame);
}
