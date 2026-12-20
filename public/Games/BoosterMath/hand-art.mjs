// Palm view in a 520 × 288 space. Each hand has four moving fingers and an
// opposing thumb. The knuckles stay put as a finger curls toward the palm.
const edge = '#833f29';
const fingers = [
  // knuckle x, y, length, radius, spread
  [34, 144, 91, 17, -.105],
  [78, 126, 106, 19, -.045],
  [123, 122, 117, 20, .015],
  [167, 129, 104, 19, .095],
];

function gradient(c, x, y, u, v, ...colors) {
  const g = c.createLinearGradient(x,y,u,v);
  colors.forEach((color,i) => g.addColorStop(i/(colors.length-1), color));
  return g;
}
function paint(c, d, fill, border = edge, width = 3) {
  const path = new Path2D(d);
  if (fill) { c.fillStyle = fill; c.fill(path); }
  if (border) { c.strokeStyle = border; c.lineWidth = width; c.stroke(path); }
}
function oval(c, x, y, rx, ry, fill) {
  c.fillStyle = fill;
  c.beginPath();
  c.ellipse(x,y,rx,ry,0,0,Math.PI*2);
  c.fill();
}

function palm(c, right) {
  const skin = gradient(c, 30,130,165,233,'#ffcd94','#ffe3ad','#ffc78b','#ef9361');
  paint(c,'M17 144 Q17 128 45 124 Q112 96 171 118 Q184 120 186 136 L190 181 Q184 218 157 238 L157 263 L61 263 L61 239 C31 222 14 206 17 144Z',skin);
  paint(c,'M19 152 Q16 210 69 234 L68 249 63 249 63 238 Q13 214 19 152','#c259303d',null);
  paint(c,'M34 173 Q72 153 113 173 M48 191 Q91 178 117 200 M131 167 Q106 190 127 219',null,'#c66c446e',3);
  oval(c,67,204,21,9,'#fcab7352');
  // Separate, color-coded cuffs leave a clear wrist under each hand.
  const cloth = right
    ? gradient(c,45,0,170,0,'#07566c','#2ce2ca','#0cafa9','#086071')
    : gradient(c,45,0,170,0,'#203da0','#6db7ff','#347af2','#20328b');
  paint(c,'M51 250 Q49 239 61 238 Q110 245 156 238 Q169 236 169 248 L167 272 Q167 282 156 282 L62 282 Q51 282 51 272Z',cloth,'#0e2146',4);
  paint(c,'M56 249 Q110 256 164 249 M58 274 Q104 277 162 274',null,'#ffffff66',3);
  c.save();
  c.translate(110,261);
  paint(c,'M0 -17 5 -6 17 -5 8 4 11 15 0 9 -11 15 -8 4 -17 -5 -5 -6Z',
    gradient(c,0,-14,0,14,'#fffcc7','#ffe259','#ff9f17'),'#90502a',2);
  c.restore();
}

function thumb(c, up) {
  // A thumb swings across the palm, underneath the bent fingers.
  c.save();
  c.translate(158,211);
  c.rotate(.72 - (1-up)*2.21);
  const skin = gradient(c,-24,0,21,0,'#f4a56c','#ffdba2','#ffdb9d','#f6a268','#dc7750');
  paint(c,'M-29 -3 C-32 -23 -25 -36 -21 -54 L-17 -90 C-15 -116 19 -115 21 -89 L24 -37 Q27 -9 9 14',skin);
  paint(c,'M-11 -86 Q-11 -100 2 -100',null,'#fff0c7',5);
  paint(c,'M-15 -63 Q-4 -59 8 -64 M-21 -40 Q-16 -37 -7 -38',null,'#bd603f84',2.5);
  c.restore();
}

function finger(c, finger, up) {
  const [x,y,length,r,spread] = finger;
  const fold = 1-up;
  // Bend at the middle joint first, then roll the fingertip down over the palm.
  const top = -23 - (length-23)*up*up;
  const bottom = 13 + 45*fold*fold;
  c.save();
  c.translate(x,y);
  c.rotate(spread * (2*up-1));
  const skin = gradient(c,-r,0,r,0,'#ec915f','#ffd295','#ffe1ad','#ffc88b','#e88251');
  if (fold>.1) oval(c,0,bottom-2,r+2,12*fold,'#7c301a42');
  const path = `M${-r} ${bottom-r} L${-r} ${top+r}
    C${-r} ${top-r*.34} ${r} ${top-r*.34} ${r} ${top+r}
    L${r} ${bottom-r} Q${r+2} ${bottom} 0 ${bottom} Q${-r-2} ${bottom} ${-r} ${bottom-r}Z`;
  paint(c,path,skin);
  // Blend the open base into the palm as the finger straightens.
  if (up>0) {
    c.globalAlpha = up;
    const merge = gradient(c,0,-12,0,20,'#ffdc9e00','#ffda9f','#ffda9f','#ffda9f00');
    c.fillStyle=merge;
    c.fillRect(-r-2,-12,2*r+4,34);
  }
  c.globalAlpha=1;
  paint(c,`M${-r+6} ${top+18} Q${-r+7} ${top+5} 1 ${top+5}`,null,'#fff3cd',4);
  c.globalAlpha=up;
  for (const v of [.31,.6]) {
    const k = top*v;
    paint(c,`M-11 ${k} Q-2 ${k+4} 9 ${k}`,null,'#b85e4070',2.5);
  }
  c.globalAlpha=fold;
  const n=bottom-23;
  paint(c,`M-11 ${n} Q0 ${n-5} 11 ${n} L11 ${n+8} Q11 ${n+17} 0 ${n+17} Q-11 ${n+17} -11 ${n+8}Z`,
    gradient(c,0,n,0,n+17,'#ffd8bd','#ffb697'),'#cd7752',1.6);
  paint(c,`M-9 ${n+2} Q0 ${n-1} 9 ${n+2}`,null,'#fff1da',3);
  c.restore();
}

// A single directional chevron marks each finger that can make the next move.
function marker(c,x,y,up) {
  c.save();
  c.translate(x,y);
  if (!up) c.scale(1,-1);
  oval(c,0,0,13,13,'#fff6d6');
  oval(c,0,0,11.4,11.4,up?'#2954ad':'#006f70');
  paint(c,'M-5 -2 0 3 5 -2',null,'white',3.6);
  c.restore();
}

export function paintHands(c, pose, moves) {
  c.clearRect(0,0,520,288);
  c.lineJoin = c.lineCap = 'round';
  for (const right of [false,true]) {
    c.save();
    if (right) { c.translate(520,0); c.scale(-1,1); }
    const index = i => right ? 9-i : i;
    palm(c,right);
    thumb(c,pose[index(4)]);
    fingers.forEach((shape,i) => finger(c,shape,pose[index(i)]));
    for (let i=0;i<5;i++) {
      const id=index(i), up=pose[id];
      if (moves[id]!=='count' || (up>0 && up<1)) continue;
      if (i===4) marker(c,up ? 219 : 111,up ? 143 : 206,up);
      else {
        const [x,y,len,,angle]=fingers[i];
        marker(c,up ? x+(len-20)*Math.sin(angle) : x, up ? y-len+21 : y+1,up);
      }
    }
    c.restore();
  }
}
