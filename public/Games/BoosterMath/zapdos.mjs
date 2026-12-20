import { channel, current, glow, smooth } from './electric-scene.mjs';

import { poseSheet } from './pose-sheet.mjs';
import { electricSound } from './audio.mjs';

const art = poseSheet('zapdos','flight');
const tau = 2 * Math.PI;
function motion(seconds, range = 0) {
  const phase = seconds % 6 / 6;
  const t = phase * tau;
  return {
    frame: art.frames && Math.floor(phase * art.frames.beaks.length),
    x: range * Math.sin(t),
    y: range * (.105 * Math.sin(2*t-.4) - .035 * Math.cos(3*t)),
  };
}

const impact = .76;
const duration = 2.64;
function strike(c, w, h, origin, t, render, pose, light) {
  const power = smooth(0,impact,t) * (1-smooth(1.55,duration,t));
  const scale = smooth(0,.7,t) * (1-smooth(1.82,duration,t));
  const {x, y, size} = origin;
  const span = size * (1+.26*scale);
  c.clearRect(0,0,w,h);
  c.save();
  c.fillStyle = 'rgba(6,9,42,' + .45*scale + ')';
  c.fillRect(0,0,w,h);
  c.globalAlpha = power;
  glow(c,x,y,span*1.2,'#fff6ae','#427bff94');
  c.restore();
  const [[beakX,beakY]] = render(c,x,y,span,pose);
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.globalAlpha = power;
  glow(c,beakX,beakY,span*.32,'white','#ffe03d88');
  const width = Math.min(4,Math.max(1.8,w/170));
  for (const dir of [-1,1]) {
    // Stagger the two strikes so the second arc chases the first across the wall.
    const age = t-impact-(dir===1 ? 0 : .21);
    const reach = smooth(0,.14,age);
    if (!reach) continue;
    const edge = dir===1 ? w : 0;
    const hit = h * (dir===1 ? .44 : .62);
    const tipX = beakX + (edge-beakX) * reach;
    const tipY = beakY + (hit-beakY) * reach;
    const main = new Path2D(), forks = new Path2D();
    const seed = Math.floor(t*8) + 71*dir;
    channel(main,beakX,beakY,tipX,tipY,seed,t,light?null:forks);
    c.globalAlpha = power;
    current(c,main,forks,width,true);
    current(c,main,null,width*.55,false);
    const spread = smooth(.1,.48,age);
    if (!spread) continue;
    const edges = new Path2D();
    for (const side of [-1,1]) {
      channel(edges,edge,hit,edge-dir*w*.025,hit+side*h*.48*spread,seed+side,t);
    }
    c.globalAlpha = power * spread;
    current(c,edges,null,width*.74,false);
    glow(c,edge,hit,span*1.18,'white','#24baff85');
    for (let k=0;k<(light ? 9 : 22);k++) {
      const life = (age*1.8 + k*.31) % 1;
      const dx = dir*span*life*(.22+.69*Math.abs(Math.cos(k*7)));
      const dy = span*life*(Math.sin(k*5)+.42*life);
      c.globalAlpha = (1-life)*power;
      c.strokeStyle = k%2 ? '#ffd24b' : '#95ebff';
      c.lineWidth = 1.7;
      c.beginPath();
      c.moveTo(edge-dx,hit+dy);
      c.lineTo(edge-dx*.86,hit+dy*.86);
      c.stroke();
    }
  }
  c.restore();
}

export const zapdosActor = {load:art.load, motion, draw:art.draw, scene:strike, impact, duration, sound:electricSound};
