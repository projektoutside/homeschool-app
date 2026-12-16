import {
  ease, unit, glow, line, oval, mechanicalBall, beams, sparks, impact, fog, prepareClouds,
} from './summon-scene.mjs';
import { reveals } from './summon-reveals.mjs';

const { sin, cos, PI, min, max } = Math;
const tau = 2*PI;

// All times are seconds on the same clock as the sound cues. Bounces are
// [seconds since the previous contact, peak height in ball radii].
const throws = {
  red:    { hit: .88, rate: 1.06, bounces: [[.36,.49],[.21,.15]] },
  blue:   { hit: .96, rate: 1.02, bounces: [[.43,.32]] },
  yellow: { hit: 1.04, rate: .97, bounces: [[.21,.09]] },
  purple: { hit: 1.18, rate: .93, bounces: [[.34,.2]] },
};
export function sequenceFor(color, name) {
  const ball = throws[color], reveal = reveals[name];
  return { ...ball, ...reveal, name, burst: ball.hit + reveal.windup };
}

const pink = '#ff59de', cyan = '#5efaff', gold = '#ffcd46', violet = '#9850ff';
const space = [pink, cyan, violet];
const fire = ['#ff4912','#ff9122','#ffe576'];
const sea = ['#32adff',cyan,'#dfffff'];
const live = (t, a, b, c, d) => ease(t,a,b)*(1-ease(t,c,d));

function ring(c, x, y, w, h, color, width, angle = 0) {
  c.beginPath();
  c.ellipse(x,y,w,h,angle,0,tau);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
function star(c, x, y, r, color) {
  c.save();
  c.translate(x,y);
  glow(c,0,0,2.4*r,2.4*r,color,.88);
  c.scale(r,r*1.32);
  c.beginPath();
  c.moveTo(0,-1);
  for (let k=0; k<4; k++) {
    c.quadraticCurveTo(.083,-.083,1,0);
    c.rotate(PI/2);
  }
  c.fillStyle = '#fff';
  c.fill();
  c.restore();
}

// A tapered path with a bright core. Points run from the tail to the head.
function streak(c, points, width, color) {
  c.save();
  c.lineCap = 'round';
  const alpha = c.globalAlpha;
  for (let i=1; i<points.length; i++) {
    const k = i/(points.length-1);
    const [x,y] = points[i-1], [a,b] = points[i];
    c.globalAlpha = alpha*.18*k;
    line(c,x,y,a,b,color,width*k*3);
    c.globalAlpha = alpha*k;
    line(c,x,y,a,b,color,width*k);
    line(c,x,y,a,b,'#fff',width*k*.32);
  }
  c.restore();
}

function flight(id,p,w,h) {
  const k = 1-p;
  if (id === 'red') return [(w/2+1.4)*k**1.65+.27, -k*(h*.39+2.5*p)];
  if (id === 'blue') return [-(w/2+1.6)*k**1.36-.18, -k*(.55+7.1*p)];
  if (id === 'yellow') return [1.2*k*k, -(h*.586+.28)*(1-p**1.62)];
  return [sin(p*tau)*1.46*k, -(h*.586+1.4)*k**1.6-1.4*sin(PI*p)];
}
function entrance(c, id, p, w, h) {
  if (p > 1.29) return;
  const colors = {red:fire,blue:sea,yellow:[gold,'#fff7a9',gold],purple:space}[id];
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.globalAlpha = 1-ease(p,.85,1.29);
  for (let j=-1;j<=1;j++) {
    const path = [];
    for (let i=0;i<=16;i++) {
      const k = 1-i/16;
      const [x,y] = flight(id,unit(p-k*.52),w,h);
      const spread = j*(.37+k*.4);
      path.push([x+spread,y-.85+(id === 'blue' ? -spread : spread*.25)]);
    }
    streak(c,path,j ? .072 : .32,colors[1+j]);
  }
  c.restore();
}

// A low, skipping throw that kicks up fans of hot cinders at every bounce.
function embers(c, t, strength) {
  if (t < 0 || t > 1.48) return;
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i=0;i<30;i++) {
    const p = unit(t/(.84+.62*sin(i*13)**2));
    const dx = (i%2 ? 1 : -1)*(.9+2.8*sin(16*i)**2);
    const dy = 2+6*cos(i*1.3)**2;
    const x = dx*p, y = -dy*p+5.9*p*p;
    const len = .032+.09*(1-p);
    c.globalAlpha = strength*(1-p)*(1-ease(y,.1,.5));
    const color = fire[i%3];
    glow(c,x,y,.16,.16,color,.82);
    line(c,x,y,x-len*dx,y+len*(dy-11.8*p),color,.035);
    if (i%4 === 0) star(c,x,y,.105,color);
  }
  c.restore();
}

function firelight(c,t,y,strength) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i=0; i<38; i++) {
    const p = (i*.528+t*(.68+.32*cos(i*12)**2))%1;
    const side = i%2 ? 1 : -1;
    const x = side*(.52+.84*sin(i*.87)**2+.22*sin(6*p+i));
    const v = y+.86-p*(1.36+1.82*sin(i*4)**2);
    c.globalAlpha = sin(PI*p)*strength;
    glow(c,x,v,.27,.61,'#ff3606',.56);
    glow(c,x,v,.11,.32,'#ff9924',.83);
    oval(c,x,v,.027,.085,'#ffed92',.37*sin(i+12*p));
  }
  c.restore();
}

// Separate the front and back halves of each wave so they curl around the shell.
function tide(c,t,y,energy,front) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.globalAlpha = energy;
  for (let j=0;j<2;j++) {
    const wave = [];
    for (let i=0;i<=30;i++) {
      const k = i/30, a = k*PI+(front ? 0 : PI);
      const r = 1.38+.27*cos(t*3.4+a*2);
      wave.push([cos(a)*r, y+.36*sin(a)+.49*cos(a+t*3+j*PI)+.3*(j-.5)]);
    }
    if (j) wave.reverse();
    streak(c,wave,.093,sea[j]);
  }
  c.restore();
}

function bubbles(c,t,strength) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i=0; i<32; i++) {
    const p = (i*.618+t*(.24+.15*cos(i*34)**2))%1;
    const x = (i%2 ? 1 : -1)*(.84+1.68*cos(i*5)**2+.25*sin(9*p+i));
    const y = .12-5.55*p, s = .035+.107*cos(i*23)**4;
    c.globalAlpha = sin(p*PI)*strength;
    ring(c,x,y,s,s,cyan,.011);
    glow(c,x,y,s,s,'#1597fc',.42);
    oval(c,x-s*.34,y-s*.48,s*.24,s*.14,'white',-.61);
  }
  c.restore();
}

// Gold plates lock into a hexagon. The two arcs travel down to the desk,
// using continuous noise so each fork moves without flickering on and off.
function storm(c,t,y,energy) {
  c.save();
  c.translate(0,y);
  c.globalAlpha = energy;
  c.globalCompositeOperation = 'lighter';
  c.save();
  c.rotate(.32*t+.45*(1-energy));
  for (let i=0; i<6; i++) {
    c.rotate(PI/3);
    const d = 1.34+(1-energy)*.55;
    line(c,-.72,d,.72,d,gold,.035);
    line(c,-.33,d+.091,.33,d+.091,'#fffac1',.057);
    line(c,-.65,d+.21,.65,d+.21,gold,.012);
    for (let j=-2;j<=2;j++) line(c,j*.065,d+.19,j*.065,d+.24,gold,.014);
    star(c,.77,d,.133,gold);
  }
  c.restore();
  for (const side of [-1,1]) {
    const path = [];
    for (let i=0;i<=23;i++) {
      const p = i/23;
      const jag = sin(11*i+t*14)*.35+sin(13*i-t*19)*.14;
      const x = side*(1.02+p+sin(PI*p)*(.31+jag));
      const v = -.5+(.5-y)*p;
      path.push([x,v]);
      if (i%8 === 5) streak(c,[[x+side*.64,v-.58],[x+side*.3,v-.17],[x+side*.37,v-.3],[x,v]],.022,gold);
    }
    streak(c,path,.044,gold);
    glow(c,side*2.02,-y,.54,.13,gold,1);
  }
  c.restore();
}
function shards(c,t,energy) {
  c.save();
  for (let i=0;i<36;i++) {
    const p = (i*.731+t*(.23+.19*sin(i*7)**2))%1;
    c.save();
    c.globalAlpha = energy*sin(p*PI);
    c.translate((i%2 ? -1 : 1)*(.83+2.67*cos(i*13)**2+.21*sin(p*5)), p*6.8-5.9);
    c.rotate(i+t*(1+.76*cos(i*8)));
    const k = .065+.135*cos(i)**2;
    c.scale(k*(.06+.52*Math.abs(cos(t*5+i))),k);
    c.beginPath();
    c.moveTo(0,-1.38);
    c.lineTo(1,.24);
    c.lineTo(0,1);
    c.lineTo(-1,.24);
    c.closePath();
    c.fillStyle = '#ff971d';
    c.fill();
    c.beginPath();
    c.moveTo(0,-1.38);
    c.lineTo(0,1);
    c.lineTo(-1,.24);
    c.fillStyle = '#fff89a';
    c.fill();
    line(c,0,-1.38,1,.24,'#fffefa',.16);
    c.restore();
  }
  c.restore();
}

// The Master portal has two spinning dials, a star field stretching toward
// the viewer, and comet trails that pass both behind and in front of the ball.
function constellation(c,t,k) {
  c.save();
  c.rotate(t*.24);
  const r = 1.71*k;
  c.scale(r,r);
  ring(c,0,0,1,1,'#ffd5cf',.008);
  ring(c,0,0,1.15,1.15,'#ff3546',.006);
  ring(c,0,0,.91,.91,'#ff6c3c',.012);
  for (let j=0;j<72;j++) {
    c.rotate(tau/72);
    if (j%9) line(c,1.05,0,j%3 ? 1.09 : 1.135,0,'#d1b9ff',.012);
    else {
      c.beginPath();
      c.moveTo(.95,0);
      c.lineTo(1.08,.075);
      c.lineTo(1.29,0);
      c.lineTo(1.08,-.075);
      c.closePath();
      c.strokeStyle = '#ffe5ad';
      c.lineWidth = .012;
      c.stroke();
      star(c,1.082,0,.075,j%2 ? '#ffbc5a' : '#ff0930');
    }
  }
  c.rotate(-t*.84);
  for (let j=0;j<8;j++) {
    c.rotate(PI/4);
    line(c,.91,0,0,.91,j%2 ? '#ffc665' : '#ff3144',.007);
    star(c,.91,0,.065,'#ff3251');
  }
  c.restore();
}

function comet(c,t,r,side,front) {
  c.save();
  c.rotate(side*.42);
  const phase = t*(side === 1 ? 2.92 : 3.42)+side*1.63;
  const color = side === 1 ? '#ff5624' : '#ff032f';
  const tail = [];
  for (let i=0;i<=36;i++) {
    const a = phase-(36-i)*.076;
    if ((sin(a)>0) === front) tail.push([cos(a)*r,sin(a)*r*.32]);
  }
  if (tail.length>1) streak(c,tail,.053,color);
  if ((sin(phase)>0) === front) {
    const x = cos(phase)*r, y = sin(phase)*r*.32;
    glow(c,x,y,.48,.43,color,.94);
    star(c,x,y,.177,color);
  }
  c.restore();
}

function galaxy(c,t,strength,warp,reach) {
  c.save();
  c.globalAlpha = strength;
  c.fillStyle = '#140010eb';
  c.fillRect(-reach,-reach,2*reach,2*reach);
  c.globalCompositeOperation = 'lighter';
  c.save();
  c.rotate(-.36+t*.085);
  glow(c,-1.35,-.48,2.96,1.12,'#e40840',.6);
  glow(c,1.18,.34,3.18,1.66,'#ff2807',.53);
  glow(c,0,0,3.3,3.3,'#ad0025',.57);
  c.restore();
  for (let i=0; i<172; i++) {
    const p = (1+i*.618+.41*sin(i*26)+t*.094+warp*.25)%1;
    const a = 4.785*i+.47*sin(i*11)+.09*t;
    const d = .9+p*p*reach*.79;
    const x = d*cos(a), y = d*sin(a);
    c.globalAlpha = strength*sin(PI*p)*(.72+.28*sin(i+t*3));
    const k = warp*(.08+.36*cos(i*8)**2);
    const color = fire[i%3];
    if (warp>.02) line(c,x*(1-k),y*(1-k),x,y,color,.015);
    if (i%9 === 1) star(c,x,y,.08,color);
    else oval(c,x,y,.008+.016*p,.008+.016*p,i%4 ? '#fff' : color);
  }
  c.restore();
}

function portal(c,t,energy,scale,front) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.globalAlpha = energy;
  if (!front) {
    glow(c,0,0,2.9*scale,2.9*scale,'#ff0621',.68);
    constellation(c,t,scale);
  }
  for (const side of [-1,1]) comet(c,t,2.14*scale,side,front);
  c.restore();
}

// Prismatic shaft converges to a single star before the smoke erupts.
function nova(c,t,reach) {
  const k = live(t,-.86,-.14,.07,1.04);
  if (!k) return;
  c.save();
  c.globalCompositeOperation = 'lighter';
  c.globalAlpha = k;
  const w = .055+.32*ease(t,-.28,.04)+ease(t,0,1.63);
  for (const side of [-1,1]) {
    const x = side*w;
    glow(c,x,0,w*2.6,reach,side<0 ? '#ff3406' : '#ff0039',.8);
  }
  glow(c,0,0,w*2,reach,'#ffffff',.97);
  glow(c,0,0,5,.084,'#ffffff',1);
  star(c,0,0,.8*k,'#ffe7ae');
  c.restore();
}

function starfall(c,s,fade) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i=0; i<30; i++) {
    const p = unit((s-1-i*.048)/1.48);
    if (p===0 || p===1) continue;
    const side = i%2 ? -1 : 1;
    const x = side*(.22+(.92+1.53*sin(i*4.1)**2)*sin(p*1.78));
    const y = -2.42-(2.65+1.48*cos(i))*p+5.1*p*p;
    const color = fire[i%3];
    c.globalAlpha = sin(PI*p)*fade;
    const arc = [];
    for (let j=0;j<7;j++) {
      const d = (6-j)*.022;
      arc.push([x-side*d*2.9*cos(p*1.78),y-d*(10.2*p-2.65-1.48*cos(i))]);
    }
    streak(c,arc,.019,color);
    star(c,x,y,.065+.072*sin(i*17)**2,color);
  }
  c.restore();
}

function pose(id,t,w,h,show) {
  const {hit,burst,bounces} = show;
  const p = unit(t/hit);
  let [x,y] = flight(id,p,w,h);
  x *= 1-ease(t,hit,hit+.48);
  let contact = hit;
  for (const [dt,height] of bounces) {
    const u = unit((t-contact)/dt);
    y -= 4*u*(1-u)*height;
    contact += dt;
  }
  const squash = live(t,hit-.045,hit,hit,hit+.14);
  const lift = ease(t,hit+.47,burst-2.12);
  const s = t-burst;
  let scale = .85, roll = (1-ease(t,-.31,hit+.38))*7.85;
  if (id === 'red') roll -= .13*live(t,hit+.25,hit+.46,hit+.47,hit+.75);
  if (id === 'blue') {
    roll *= -1;
    y -= lift*(.37+.108*sin(t*5));
  }
  if (id === 'yellow') {
    roll *= .37;
    y -= .19*ease(s,-1.92,-.9);
  }
  if (show.name === 'Mythical') {
    const collapse = ease(s,-.89,-.2);
    scale *= (1+.15*lift)*(1-.81*collapse);
    y -= lift*(.78+.107*cos(4.3*t))+.36*collapse;
    roll += .135*lift*sin((t-hit)*2.68)+PI*collapse;
  }
  return { x, y: y-.85+.046*squash, roll, scale, squash };
}

export function drawScene(c,w,h,style,t,show) {
  prepareClouds(t);
  const {id} = style;
  const {hit,burst,tail,bounces,name,light,rim} = show;
  const s = t-burst, age = t-hit;
  const color = s < -2.74 ? style.glow : light;
  const r = min(w*.204,h*.138,205), reach = Math.hypot(w,h)/r;
  const { x,y,roll,scale,squash } = pose(id,t,w/r,h/r,show);
  const master = name === 'Mythical';
  const opening = .08*ease(s,-2.64,-2.25)+.92*ease(s,-2.13,master ? -1 : -.38);
  const power = ease(s,-2.78,master ? -1.18 : -.17);
  const energy = live(age,-.04,.58,burst-hit-2.53,burst-hit-1.5);
  const fade = 1-ease(s,tail-1,tail);
  const center = y-.48*opening;
  const collapse = ease(s,-.89,-.2);
  const radius = .51+.49*ease(age,.36,1.63)-.87*collapse;
  const portalPower = live(age,.24,1.17,burst-hit-.43,burst-hit);
  c.clearRect(0,0,w,h);
  c.save();
  c.translate(w/2,h*.586);
  c.scale(r,r);
  if (master && s > -3.12 && s < 1.08) {
    c.save();
    c.translate(0,-1.78);
    galaxy(c,t,live(s,-3.12,-1.3,.1,1.08),live(s,-1.2,-.15,.05,1.17),reach);
    c.restore();
  }
  // Reflected light sweeps across the tabletop as the latch charges.
  const wash = live(s,-2.73,-.74,1.08,tail);
  if (wash) {
    c.save();
    c.globalAlpha = wash;
    c.globalCompositeOperation = 'lighter';
    for (const side of [-1,1]) {
      const d = side*(1.8+.74*cos(2.8*s))*(1-.65*collapse+ease(s,.04,1.12));
      glow(c,d,-1.15,1.74,4.6,light,.58);
      glow(c,d,0,1.48,.25,rim,.65);
      glow(c,d,.12,.62,1.13,light,.38);
    }
    c.restore();
  }
  impact(c,age*1.77,color);
  impact(c,(s+.1)*1.13,color);
  if (s < 0) {
    entrance(c,id,t/hit,w/r,h/r);
    glow(c,x,0,1.28,.211,'#0e0315',.91/(.15-y));
    glow(c,x,0,2.9,.51,color,max(energy*.71,power*.92));
    if (age >= 0 && id === 'red' && energy) {
      embers(c,age,1);
      embers(c,age-bounces[0][0],.54);
      firelight(c,t,center,energy);
    } else if (energy && id === 'blue') {
      tide(c,t,y,energy,false);
      impact(c,(age-.29)*1.5,cyan);
    } else if (energy && id === 'yellow') {
      storm(c,t,center,energy);
      impact(c,(age-.24)*1.4,'#fffac4');
    }
    c.save();
    // Spin about the gap between the two halves as the portal contracts.
    c.translate(x,center);
    if (master && portalPower) portal(c,t,portalPower,radius,false);
    c.rotate(roll);
    c.scale(scale*(1+squash*.045),scale*(1-squash*.065));
    c.translate(0,.565*opening);
    glow(c,0,-.5,2.85,2.95,color,power);
    mechanicalBall(c,{ ...style, glow: color },s,power,opening);
    c.restore();
    if (energy && id === 'blue') tide(c,t,y,energy,true);
    c.save();
    c.translate(0,center);
    if (master && portalPower) portal(c,t,portalPower,radius,true);
    if (power) beams(c,reach,t,power**1.65*(master ? .68-.58*collapse : 1),color);
    c.restore();
  }

  c.translate(0,-.85);
  if (s >= 0 && s < 3.06) {
    c.save();
    if (master) c.translate(0,-1.23*(1-ease(s,.24,1.21)));
    fog(c,s,color);
    c.restore();
  }
  if (name === 'Rare' && wash) bubbles(c,t,fade*wash);
  if (name === 'Legendary' && wash) {
    embers(c,s-.18,.95);
    shards(c,t,fade*wash);
  }
  if (master) {
    c.save();
    const settle = ease(s,0,.54);
    c.translate(0,(center+.85)*(1-settle)-1.23*settle);
    nova(c,s,reach);
    if (s>1) starfall(c,s,fade);
    c.restore();
  }
  const strength = ease(age,.36,1.94)*fade;
  if (strength) sparks(c,t,strength*(master ? 1 : .75),color);

  // One continuous bloom masks the swap to smoke, even at low frame rates.
  const flash = ease(s,master ? -.23 : -.45,.015)*(1-ease(s,.04,.65));
  if (flash>0) {
    glow(c,0,-.6,reach,reach,color,flash*.88);
    glow(c,0,-.6,4.8,4.8,'#fffaf3',flash);
  }
  c.restore();
}

export function revealPrize(prize,show,s) {
  const {name,tail,chime} = show;
  const rise = ease(s,chime-.64,tail-.52);
  const k = 1-rise;
  let y = 12*k, roll = 0, yaw = 0, scale = .78+.22*rise;
  if (name === 'Common') {
    y -= 9*sin(rise*PI);
    roll = -9*k;
  } else if (name === 'Rare') {
    y -= 12*sin(2*PI*rise);
    roll = 15*k*cos(PI*rise*1.55);
    yaw = -42*k;
  } else if (name === 'Elite') {
    yaw = 87*k-16*sin(PI*rise);
    y = -8*sin(PI*rise);
    scale = 1-.46*k+.16*sin(PI*rise);
  } else if (name === 'Legendary') {
    y = -23*(1-ease(s,1.2,1.94))-3*live(s,1.94,2.12,2.12,2.4);
    scale = 1+.12*k;
  } else {
    y = -26*k;
    scale = .44+.56*rise+.23*sin(PI*rise);
    prize.style.setProperty('--crown',ease(s,2.42,3.29));
  }
  prize.style.opacity = ease(s,chime-.57,chime+.46);
  prize.style.setProperty('--shine',live(s,chime-.3,chime,chime+.05,chime+.63));
  prize.style.transform = `perspective(900px) translateY(${y}%) rotate(${roll}deg) rotateY(${yaw}deg) scale(${scale})`;
}
