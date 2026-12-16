import { ease, glow, line, oval } from './summon-scene.mjs';

const { PI, sin, cos } = Math;
const tau = 2 * PI;

// One clock drives the latch, lights, pack and sound. Times are seconds.
export const reveals = {
  Common:    { light: '#16ed96', rim: '#ceff80', windup: 3.42, tail: 2.74, chime: 1.02, pitch: 1.14, paint: laurel },
  Rare:      { light: '#1570ff', rim: '#4becff', windup: 3.7, tail: 3.02, chime: 1.16, pitch: 1.06, paint: surf },
  Elite:     { light: '#982cff', rim: '#ee9dff', windup: 3.94, tail: 3.3, chime: 1.35, pitch: 1, paint: prism },
  Legendary: { light: '#ff7906', rim: '#ffed36', windup: 4.38, tail: 3.57, chime: 1.55, pitch: .94, paint: wings },
  Mythical:  { light: '#ff0728', rim: '#ff593d', windup: 5.17, tail: 3.98, chime: 1.84, pitch: .85, paint: eclipse },
};

function arc(c, radius, a, b, width, color) {
  c.beginPath();
  c.arc(0, 0, radius, a, b);
  c.lineWidth = width;
  c.strokeStyle = color;
  c.stroke();
}

function glint(c, x, y, size, color) {
  glow(c, x, y, size*3, size*3, color, .78);
  c.save();
  c.translate(x,y);
  c.scale(size, size*1.45);
  c.beginPath();
  c.moveTo(0,-1);
  for (let i=0; i<4; i++) {
    c.quadraticCurveTo(.06,-.06,1,0);
    c.rotate(PI/2);
  }
  c.fillStyle = '#fff';
  c.fill();
  c.restore();
}

// Coordinates are in half-pack heights. Mirror a pair of curved stems.
function laurel(c, p, t) {
  for (const side of [-1, 1]) {
    c.save();
    c.scale(side,1);
    for (let i=0; i<11; i++) {
      const k = ease(p, i*.047, .48+i*.047);
      if (!k) continue;
      const a = -1.1 + i*.235;
      const x = 1.07*cos(a), y = -.98*sin(a);
      c.save();
      c.translate(x,y);
      c.rotate(-a-.38+.18*sin(i+t*4));
      c.scale(k,k);
      const length = .24+.16*cos(a);
      const leaf = c.createLinearGradient(0,0,length,-.11);
      leaf.addColorStop(0,'#047846');
      leaf.addColorStop(.55,'#31f699');
      leaf.addColorStop(1,'#f2ff9b');
      c.beginPath();
      c.moveTo(0,0);
      c.quadraticCurveTo(.04,-.16,length,-.11);
      c.quadraticCurveTo(.2,.09,0,0);
      c.fillStyle = leaf;
      c.fill();
      line(c,0,0,length*.84,-.09,'#d1ffad',.008);
      c.restore();
      if (i%3 === 1) glint(c,x*1.29,y*1.32,.067*k,'#b2ff66');
    }
    arc(c,1.025,1.3-2.72*p,1.3,.014,'#cbffa8');
    c.restore();
  }
}

// Blue water curls upward on opposing sides and breaks into droplets.
function surf(c,p,t) {
  for (const side of [-1,1]) {
    c.save();
    c.scale(side,1);
    for (let i=0; i<5; i++) {
      const k = ease(p,.052*i,.78+.05*i);
      if (!k) continue;
      c.save();
      c.rotate(.94*(1-k)+i*.114);
      const crest = 1.14+.068*i+.047*sin(3*t+i);
      const water = c.createLinearGradient(0,1.18,0,-1);
      water.addColorStop(0,'#4bffff');
      water.addColorStop(.34,'#087bff');
      water.addColorStop(.74,'#0734e8');
      water.addColorStop(1,'#62fbff');
      c.beginPath();
      c.moveTo(-.22,1);
      c.bezierCurveTo(1.05,1.28,crest+.45,-.54,.4,-1.14);
      c.bezierCurveTo(crest+.024,-.59,1.76,1.02,-.22,1);
      c.fillStyle = water;
      c.fill();
      c.lineWidth = .008;
      c.strokeStyle = i%2 ? '#43cfff' : '#b7ffff';
      c.stroke();
      c.restore();
    }
    for (let j=0; j<20; j++) {
      // The wind-up uses negative time. Keep each droplet on [0,1).
      const cycle = j*.618+t*.39;
      const phase = cycle-Math.floor(cycle);
      const a = phase*2.72-1;
      const r = 1.18+.41*sin(j*18)**2;
      const x = cos(a)*r, y = -sin(a)*r;
      const d = (.014+.051*cos(21*j)**4)*sin(PI*phase);
      oval(c,x,y,d,d*1.6,'#279cff',-a);
      oval(c,x-d*.3,y-d*.58,d*.5,d*.53,'#c3ffff');
    }
    glint(c,side*.12+.99,-.66,.106*p,'#3ae9ff');
    c.restore();
  }
}

function prism(c,p,t) {
  c.save();
  c.rotate(PI*(1-p)*.52+.06*sin(3*t));
  for (let j=0;j<2;j++) {
    c.rotate(PI/4);
    const r = .91+j*.114;
    c.strokeStyle = j ? '#d67aff' : '#fff2ff';
    c.lineWidth = j ? .015 : .006;
    c.strokeRect(-r,-r,r*2,r*2);
  }
  c.restore();
  for (let i=0; i<12; i++) {
    c.save();
    c.rotate(i*PI/6+(1-p)**2*PI);
    c.translate(0,-1.01-.05*sin(i*3+t*3));
    const length = i%3 ? .42 : .71;
    c.scale(.72+.28*cos(4*t+i*1.4), length*(.22+.78*p));
    const gem = c.createLinearGradient(0,-1,0,.05);
    gem.addColorStop(0,'#fffaff');
    gem.addColorStop(.29,'#e67aff');
    gem.addColorStop(.6,'#9622ff');
    gem.addColorStop(1,'#2d0c87');
    c.beginPath();
    c.moveTo(0,-1);
    c.lineTo(.17,-.27);
    c.lineTo(0,.18);
    c.lineTo(-.17,-.27);
    c.closePath();
    c.fillStyle = gem;
    c.fill();
    c.strokeStyle = '#f8cbff';
    c.lineWidth = .016;
    c.stroke();
    c.beginPath();
    c.moveTo(0,-1);
    c.lineTo(-.17,-.27);
    c.lineTo(.045,-.38);
    c.fillStyle = '#faf7ffbe';
    c.fill();
    line(c,.045,-.38,0,.18,'#b6afff',.018);
    c.restore();
  }
}

// Each flight feather unfurls on its own hinge, from the long tips inward.
function wings(c,p,t) {
  for (const side of [-1,1]) {
    c.save();
    c.scale(side,1);
    for (let i=0; i<10; i++) {
      const k = ease(p,i*.035,.56+i*.04);
      c.save();
      c.translate(.32,.18);
      c.rotate(-.77+i*.158+(1-k)*1.53+.026*sin(t*4+i*.7));
      const l = 1.36-i*.065;
      const feather = c.createLinearGradient(0,0,l,0);
      feather.addColorStop(0,'#bd3600');
      feather.addColorStop(.42,'#ff8b00');
      feather.addColorStop(.78,'#ffeb27');
      feather.addColorStop(1,'#ffffdc');
      c.beginPath();
      c.moveTo(0,0);
      c.quadraticCurveTo(l*.74,.05,l,-.39);
      c.quadraticCurveTo(l*.85,.08,l*.46,.14);
      c.lineTo(.03,.07);
      c.closePath();
      c.fillStyle = feather;
      c.fill();
      c.strokeStyle = '#fff495';
      c.lineWidth = .014;
      c.stroke();
      line(c,l*.38,.062,l*.82,-.1,'#fff5a8',.014);
      if (i%3===0) glint(c,l,-.39,.078*k,'#ffbf13');
      c.restore();
    }
    c.restore();
  }
  arc(c,1.145,0,tau,.015,'#fff080');
  arc(c,1.20,0,tau,.006,'#ffe899');
}

// A smooth crimson corona with independent currents, a dark core and an
// inclined ring. The two light sources meet at the edge of the eclipse.
function eclipse(c,p,t) {
  const r = 1.13+.12*(1-p);
  c.save();
  c.rotate(-.28);
  glow(c,0,0,2,.47,'#ff0019',1);
  glow(c,0,0,2,.09,'#ff7056',.93);
  oval(c,0,0,r,r,'#22010e');
  arc(c,r,0,tau,.117,'#fe0017');
  c.globalCompositeOperation = 'lighter';
  for (let i=0; i<12; i++) {
    c.beginPath();
    const phase = i*2.4 + t*(i%2 ? 1 : -1);
    for (let j=0;j<=72;j++) {
      const a = tau*j/72;
      const d = r+.035+i*.018+.035*cos(a*3+phase)+.052*sin(a*5+phase*.86);
      c.lineTo(cos(a)*d, sin(a)*d);
    }
    c.lineWidth = .056-i*.0036;
    c.strokeStyle = i<5 ? '#ff07176b' : '#ff091835';
    c.stroke();
  }
  arc(c,r,0,tau,.022,'#ffecd9');
  for (const side of [-1,1]) {
    const a = (1-p)*PI*1.44+(side<0 ? PI : 0);
    const x = cos(a)*r, y = sin(a)*r;
    arc(c,r+.032,a-.74,a,.027,'#ff7356');
    glow(c,x,y,.54,.44,'#ff0012',1);
    glow(c,x,y,.83,.046,'#ff4d27',1);
    glint(c,x,y,.1,'#ff451d');
  }
  c.restore();
}

export function paintReveal(c,show,seconds) {
  const { light, rim, tail, paint } = show;
  const size = c.canvas.width;
  // Ease the clock to rest on the final frame. The seal then stays sharp
  // behind the booster without keeping an animation loop alive.
  const time = Math.min(1,seconds/tail);
  const t = seconds < 0 ? seconds : tail*(time-.5*time*time);
  const charge = ease(seconds,-2.25,-.76);
  const p = ease(seconds,.32,tail-.58);
  const hold = ease(seconds,-.86,-.06);
  const spread = seconds < 0 ? .69+.13*charge-.48*hold :
    .34+.73*ease(seconds,.04,1.37)-.07*p;
  c.clearRect(0,0,size,size);
  c.save();
  c.translate(size/2,size/2);
  c.scale(size/4.2,size/4.2);
  c.globalAlpha = charge;
  glow(c,0,0,2.09,2.09,light,1);
  c.scale(spread,spread);
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i=0;i<36;i++) {
    c.rotate(tau/36);
    const d = 1.18+.55*cos(i*8+t)**2;
    const beam = c.createLinearGradient(0,0,d,0);
    beam.addColorStop(0,rim);
    beam.addColorStop(.5,i%2 ? light+'bd' : rim+'95');
    beam.addColorStop(1,light+'00');
    c.beginPath();
    c.moveTo(0,0);
    c.lineTo(d,-.09);
    c.lineTo(d,.09);
    c.fillStyle=beam;
    c.fill();
  }
  c.restore();
  paint(c,p,t);
  for(let i=0;i<38;i++) {
    const a = i*2.4+t*.29;
    const d = 1.21+.56*sin(i*17+t*.64)**2;
    glint(c,d*cos(a),d*sin(a),.011+.043*cos(i*14+t*3)**4,rim);
  }
  c.restore();
}
