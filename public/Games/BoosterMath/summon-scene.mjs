// Orthographic projection. The lid turns around the rear edge of its equator.
// Local coordinates are in ball radii, with +z toward the viewer.
const pi = Math.PI, tau = 2 * pi;
const { sin, cos, min, max } = Math;
export const unit = n => min(1, max(0, n));
export function ease(t, from, to) {
  const u = unit((t - from) / (to - from));
  return u * u * (3 - 2 * u);
}
function stops(gradient, colors) {
  colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color));
  return gradient;
}
const metal = ['#202437', '#a4bee4', '#faffff', '#627091', '#212941', '#0b0d1e', '#a9b8d3'];
const enamel = {
  red: ['#ffbca3', '#ff3d43', '#ef0322', '#990122', '#490523', '#ff464d'],
  blue: ['#a4ffff', '#21baff', '#0867ff', '#132da1', '#0b1253', '#2482fd'],
  yellow: ['#b4bfd7', '#5e6780', '#272837', '#12111c', '#060612', '#676c88'],
  purple: ['#ffc3ff', '#e161ff', '#a425fc', '#5f0da5', '#320653', '#b96dfa'],
};

export function oval(c, x, y, w, h, color, angle = 0) {
  c.beginPath();
  c.ellipse(x,y,w,h,angle,0,tau);
  c.fillStyle = color;
  c.fill();
}
export function line(c, x, y, a, b, color, width) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x,y);
  c.lineTo(a,b);
  c.stroke();
}
export function glow(c, x, y, w, h, color, opacity) {
  if (opacity <= 0) return;
  c.save();
  c.translate(x,y);
  c.scale(w,h);
  c.globalAlpha *= unit(opacity);
  const light = c.createRadialGradient(0,0,0,0,0,1);
  light.addColorStop(0,color);
  light.addColorStop(.34,color+'88');
  light.addColorStop(1,color+'00');
  c.fillStyle = light;
  c.fillRect(-1,-1,2,2);
  c.restore();
}

// Project markings onto the moving hemisphere, hiding the far side as it turns.
function markings(c, id, angle) {
  if (id === 'red') return;
  const shade = stops(c.createLinearGradient(0,-1,0,.24),
    id === 'yellow' ? ['#fff8b0','#fff02a','#ffbd00','#f58602'] :
    id === 'blue' ? ['#ff9a88','#ff263b','#b60029'] : ['#ffb1ec','#ff418c','#c6075d']);
  function panel(points, fill, edge) {
    c.beginPath();
    for (let j = 0; j < points.length; j++) {
      const [x,y] = points[j], [u,v] = points[(j+1) % points.length];
      for (let k = 0; k < 10; k++) {
        const a = x+(u-x)*k/10, b = y+(v-y)*k/10;
        const z = Math.sqrt(max(0,1-a*a-b*b));
        const py = b*cos(angle) + z*sin(angle);
        const visible = z*cos(angle)-b*sin(angle) >= 0;
        c.lineTo(a, visible ? py : -Math.sqrt(1-a*a));
      }
    }
    c.closePath();
    c.strokeStyle = edge;
    c.lineWidth = .022;
    c.stroke();
    c.fillStyle = fill;
    c.fill();
  }
  for (const side of [1,-1]) {
    c.save();
    c.scale(side,1);
    if (id === 'blue') panel([[.36,-.43],[.64,-.765],[.855,-.511],[.535,-.25]],shade,'#570b34');
    if (id === 'purple') panel([[.49,-.87],[.463,-.69],[.56,-.48],[.755,-.335],[.938,-.319],[.8,-.6]],shade,'#671061');
    c.restore();
  }
  if (id === 'yellow') {
    const crown = Array.from({length:21}, (_,i) => {
      const x = (i-10)*.052;
      return [x, -Math.sqrt(1-x*x)];
    });
    panel([...crown,[.64,-.64],[.65,0],[.34,0],[.31,-.59],[.34,-.8],
      [0,-.86],[-.34,-.8],[-.31,-.59],[-.34,0],[-.65,0],[-.64,-.64]],shade,'#17111a');
  }
  if (id === 'purple') panel([[-.38,-.37],[-.21,-.795],[0,-.56],[.21,-.795],[.38,-.37],[.24,-.37],[.17,-.58],[0,-.395],[-.17,-.58],[-.24,-.37]],'#fff','#751d91');
}

// The rotating light tracks and segmented plates are recessed inside each shell.
function iris(c, depth, time, glowColor, power, lid) {
  if (depth < .012) return;
  c.save();
  c.scale(1,depth);
  oval(c,0,0,1,1,stops(c.createLinearGradient(-1,0,1,.25),metal));
  oval(c,0,0,.94,.94,'#0b1021');
  c.rotate((lid ? 1 : -1) * (time*.42 + power*1.8));
  for (let i=0; i<24; i++) {
    c.rotate(tau/24);
    line(c,.7,0,.89,.055,i%3 ? '#474f6b' : '#a2a5b8',.115);
    line(c,.78,.015,.903,.05,i%3 ? '#242b43' : glowColor,.048);
  }
  oval(c,0,0,.715,.715,glowColor);
  oval(c,0,0,.685,.685,'#171e32');
  c.rotate(-time*1.2);
  for (let i=0; i<9; i++) {
    c.rotate(tau/9);
    c.beginPath();
    c.arc(0,0,.62,.03,.61);
    c.strokeStyle = i%3 ? '#596e89' : '#eaffff';
    c.lineWidth = .055;
    c.stroke();
  }
  oval(c,0,0,.53,.53,stops(c.createLinearGradient(-.5,0,.5,0),metal));
  oval(c,0,0,.46,.46,'#0a0b1f');
  oval(c,0,0,.39,.39,glowColor);
  oval(c,0,0,.25+.12*power,.25+.12*power,'white');
  c.restore();
}
function dome(c, style, angle, top) {
  const depth = sin(angle);
  c.save();
  c.beginPath();
  c.arc(0,0,1,pi,top ? tau : 0,!top);
  c.ellipse(0,0,1,Math.abs(depth),0,0,pi,depth<0);
  c.closePath();
  c.clip();
  const surface = c.createRadialGradient(-.39,-.54,.01,-.09,-.15,1.16);
  c.fillStyle = stops(surface,top ? enamel[style.id] :
    ['#fff','#f7fcff','#fefaff','#fff6ff','#cecbe5','#7c759e','#e8ceff']);
  c.fillRect(-1,-1,2,2);
  if (top) {
    markings(c,style.id,angle);
    glow(c,-.5,-.6,.38,.36,'#ffffff',.55);
    oval(c,-.51,-.61,.174,.082,'#fff',-.68);
    oval(c,-.7,-.39,.038,.038,'#fff');
    c.beginPath();
    c.arc(0,0,.953,-1.86,-.48);
    c.arc(0,.095,1.01,-.54,-1.85,true);
    c.fillStyle = '#ffffffac';
    c.fill();
    oval(c,.856,-.244,.03,.192,'#ffffff88',-.34);
  } else {
    glow(c,-.53,.46,.42,.54,'#fff7cf',.8);
    oval(c,-.69,.58,.16,.028,'#ffffffae',.83);
  }
  c.restore();
}
function seam(c, depth, y, color, width) {
  c.beginPath();
  c.ellipse(0,y,1,Math.abs(depth),0,0,pi,depth<0);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.stroke();
}
// Time is relative to the flash so the latch follows each ball's own wind-up.
export function mechanicalBall(c, style, t, power, opening) {
  const tilt = .225, angle = tilt - opening*1.73;
  const hinge = .935, shift = hinge*(sin(angle)-sin(tilt)) - .07*ease(t,-2.72,-2.33);
  const color = style.glow;
  const charge = ease(t,-3.16,-2.62);
  const seamY = sin(tilt);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  // Lower cup and the two extending, jointed struts behind its front rim.
  dome(c,style,tilt,false);
  iris(c,seamY,t,color,power,false);
  if (opening > .01) {
    for (const sign of [-1,1]) {
      const x = sign*.8;
      const to = shift - sin(angle)*.23;
      line(c,x,-.06,x*.9,to,'#080a16',.112);
      line(c,x,-.06,x*.9,to,'#a9bdde',.07);
      line(c,x,-.06,x*.95,(to-.06)/2,'#343956',.118);
      line(c,x,-.06,x*.95,(to-.06)/2,color,.035);
      oval(c,x,-.06,.085,.073,'#171c29');
      oval(c,x,-.06,.04,.035,'#c8ddff');
    }
  }
  c.save();
  c.translate(0,shift);
  dome(c,style,angle,true);
  if (angle < 0) iris(c,-sin(angle),t,color,power,true);
  seam(c,sin(angle),-.035,'#101321',.069);
  seam(c,sin(angle),-.065,'#ffffff66',.014);
  if (charge) seam(c,sin(angle),.003,color,.02*charge);
  c.restore();
  seam(c,seamY,.059,'#3f335950',.085);
  seam(c,seamY,.035,'#0b0c1a',.097);
  seam(c,seamY,.072,'#f1e8ff88',.012);
  if (charge) seam(c,seamY,0,color,.022*charge);
  c.save();
  c.translate(0,seamY+.05*charge);
  c.scale(1,.974);
  glow(c,.02,.065,.41,.39,'#1d122f',.7);
  oval(c,0,0,.302,.302,'#080a14');
  oval(c,0,0,.263,.263,stops(c.createLinearGradient(-.2,-.25,.2,.25),metal));
  oval(c,0,0,.211,.211,'#121321');
  c.rotate(charge*pi*.8);
  for (let i=0; i<8; i++) {
    c.rotate(pi/4);
    line(c,.225,0,.248,0,charge > i/8 ? color : '#0b1020',.019);
  }
  oval(c,0,0,.176,.176,stops(c.createRadialGradient(-.052,-.06,.01,0,0,.18),['#fff','#fff','#cad8f8','#8391bc']));
  glow(c,0,0,.37,.37,color,charge);
  glow(c,0,0,.23,.23,'#ffffff',charge);
  c.restore();
}

// Generate a few backlit, turbulent smoke puffs once. Motion only composites them.
const clouds = [];
function smokePuff(seed) {
  const tile = document.createElement('canvas');
  const n = tile.width = tile.height = 160;
  const ctx = tile.getContext('2d');
  const map = ctx.createImageData(n,n);
  const field = new Float32Array(n*n);
  const grid = Float32Array.from({length:4096}, () => {
    seed = (1664525*seed+1013904223) >>> 0;
    return seed/4294967296;
  });
  function noise(x,y) {
    const X = Math.floor(x), Y = Math.floor(y);
    const u = ease(x-X,0,1), v = ease(y-Y,0,1);
    const i = X+Y*64;
    return (grid[i]*(1-u)+grid[i+1]*u)*(1-v)+(grid[i+64]*(1-u)+grid[i+65]*u)*v;
  }
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const a = x/n, b = y/n;
    let f = 0;
    for (let k=3;k<=48;k*=2) f += (noise(a*k,b*k)-.5)*3/k;
    field[x+n*y] = 1 - 2.45*Math.hypot(a-.5,b-.5) + .56*f;
  }
  for (let i=n*3; i<n*(n-3); i++) {
    const d = field[i], slope = d-field[i-3*n-2];
    const light = unit(.52 + slope*2.3 + .2*sin(d*12) - .3*d);
    const k = 4*i;
    map.data[k] = 134 + 121*light;
    map.data[k+1] = 149 + 106*light;
    map.data[k+2] = 186 + 69*light;
    const x = i%n, y = Math.floor(i/n);
    const edge = min(x,y,n-1-x,n-1-y);
    map.data[k+3] = 249*ease(d,.07,.49)*ease(edge,0,9);
  }
  ctx.putImageData(map,0,0);
  return tile;
}
export function fog(c, t, color) {
  const out = ease(t,.02,1.95);
  for (let i=0; i<22; i++) {
    const phi = 2.4*i;
    const speed = .6+.4*cos(i*18);
    const travel = 1-Math.exp(-t*(1.3+speed*.7));
    const x = cos(phi)*travel*(1.35+speed*3.2);
    const y = min(.74, sin(phi)*travel*(.72+speed*1.85)) - out*(.4+speed+t*.38);
    const r = (.44+1.7*ease(t,-.08,.43)+.4*t)*(.76+.31*sin(i*5));
    c.save();
    c.translate(x,y);
    c.rotate(phi + (i%2 ? 1 : -1)*t*(.17+speed*.28));
    c.globalAlpha = (1-ease(t,.64+.48*speed,2.33+.73*speed))*.93;
    c.drawImage(clouds[i%clouds.length],-r,-r,2*r,2*r);
    c.restore();
  }
  c.globalCompositeOperation = 'screen';
  glow(c,0,-.28,3.6,2.9,color,1-ease(t,.22,1.6));
  glow(c,0,0,2.5,2.5,'#ffffff',1-ease(t,.08,1.15));
  c.globalCompositeOperation = 'source-over';
}
export function beams(c, radius, t, power, color) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i=0; i<31; i++) {
    const angle = i*2.4 + t*(i%2 ? .22 : -.15);
    const length = radius*(.67 + .24*cos(6*i+t) + .06*sin(8*i));
    const spread = (.009+.045*(1+sin(i*35)))*length;
    const g = c.createLinearGradient(0,0,length,0);
    g.addColorStop(0,'#ffffff');
    g.addColorStop(.32,i%4 ? color : '#fffac4');
    g.addColorStop(1,color+'00');
    c.save();
    c.rotate(angle);
    c.beginPath();
    c.moveTo(0,-.042);
    c.lineTo(length,-spread);
    c.lineTo(length,spread);
    c.lineTo(0,.042);
    c.globalAlpha = power*(.105+.14*(1+sin(i*21+t*2.9)));
    c.fillStyle = g;
    c.fill();
    c.restore();
  }
  glow(c,0,0,5.2,.17,color,power);
  glow(c,0,0,3.7,.064,'#ffffff',power);
  glow(c,0,0,2.36,1.6,color,power);
  glow(c,0,0,1.2,1.1,'#ffffff',power);
  c.restore();
}
export function sparks(c,t,strength,color) {
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i=0; i<56; i++) {
    const p = (i*.713+t*(.21+.08*sin(i)))%1;
    const x = (1+3*p)*cos(i*3.73);
    const y = .8-p*(3+sin(i)*1.8);
    const s = .012+.026*(1+cos(i*4.32));
    c.globalAlpha = strength*sin(pi*p);
    glow(c,x,y,s*3,s*3,color,.79);
    oval(c,x,y,s*.55,s,'#fff');
    if (i%5 === 0) {
      line(c,x-s*1.7,y,x+s*1.7,y,'#ffffff',.012);
      line(c,x,y-s*2.1,x,y+s*2.1,'#ffffff',.012);
    }
  }
  c.restore();
}
export function impact(c, k, color) {
  if (k<=0 || k>=1) return;
  c.save();
  c.globalAlpha = (1-k)*.8;
  c.scale(1,.16);
  const size = .4+2.65*(1-(1-k)**2);
  c.beginPath();
  c.arc(0,0,size,0,tau);
  c.strokeStyle = color;
  c.lineWidth = .065;
  c.stroke();
  glow(c,0,0,size,size,color,.67);
  c.restore();
}

export function prepareClouds(t) {
  // Spread the texture work across early frames, before the light and fog peak.
  if (clouds.length < 3 && t > .12 + clouds.length*.31)
    clouds.push(smokePuff([67,2026,345][clouds.length]));
}
