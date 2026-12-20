// Articulated portrait based on the seated figure in the supplied collector-room atlas.
// Coordinates are in a 300-square stage, with the soles anchored at y=275.
const tau = 2 * Math.PI;
const outline = '#702509';
const ink = '#2c1420';
const paths = new Map();

function paint(g, colors) {
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}
function orb(c, x, y, r, ...colors) {
  return paint(c.createRadialGradient(x,y,0,x,y,r), colors);
}
function line(c, x, y, u, v, ...colors) {
  return paint(c.createLinearGradient(x,y,u,v), colors);
}
function shape(c, d, fill, edge, width = 2) {
  if (!paths.has(d)) paths.set(d, new Path2D(d));
  const path = paths.get(d);
  if (fill) { c.fillStyle = fill; c.fill(path); }
  if (edge) { c.strokeStyle = edge; c.lineWidth = width; c.stroke(path); }
}
function oval(c, x, y, a, b, fill, angle = 0) {
  c.beginPath();
  c.ellipse(x,y,a,b,angle,0,tau);
  c.fillStyle = fill;
  c.fill();
}

function tail(c, angle) {
  c.save();
  c.translate(188,233);
  c.rotate(angle);
  shape(c,'M-10 4 40 -4 30 -33 64 -39 50 -68 102 -90 79 -141 14 -88 36 -53 6 -45 21 -17 -14 -14Z',
    line(c,34,-111,64,-13,'#fff497','#ffce09','#ff9104','#a13703'),outline,3);
  shape(c,'M16 -88 78 -138 82 -130 27 -88 42 -51 10 -44 30 -10 20 -17 7 -45 36 -53Z','#fff7ae');
  shape(c,'M-10 3 40 -5 30 -33 28 -22 21 -25 21 -17 -12 -14Z','#823010');
  shape(c,'M50 -68 101 -90 79 -139 89 -96Z','#ff9904');
  c.restore();
}

function ear(c, side, turn, flick) {
  c.save();
  c.translate(side*47, -36);
  c.scale(side,1);
  c.rotate((side < 0 ? -.23 : .12) + side*turn*.12 + flick);
  const shell = 'M-13 5 Q-7 -52 72 -78 Q55 -5 8 13Z';
  shape(c,shell,line(c,8,-49,38,-14,'#f6a007','#ffed5c','#ffd011','#e57400','#ffbe25'),outline,3);
  shape(c,'M-9 -4 Q4 -51 70 -76 Q28 -54 9 -23Z','#fff6a4');
  shape(c,'M31 -59 Q48 -70 72 -78 Q67 -56 55 -36 Q51 -54 31 -59Z',
    line(c,45,-74,68,-42,'#564042','#211222','#100b16'),ink,1.5);
  shape(c,'M34 -59 Q55 -71 70 -76 Q49 -67 42 -58Z','#b9a29a');
  shape(c,'M8 -15 Q27 -43 45 -44 Q39 -22 8 -15Z','#ff9f094d');
  c.restore();
}

function eye(c, side, blink, focus, yaw) {
  c.save();
  c.translate(40*side + 4*yaw, -5);
  c.rotate(-side*focus*.35);
  c.scale(1 - Math.max(0,side*yaw)*.14,1);
  if (blink > .82) {
    shape(c,'M-11 1 Q0 -9 11 1',null,ink,4);
  } else {
    c.scale(1, (1 - blink) * (1 - focus*.18));
    oval(c,0,1,13,15,'#9d3d14');
    oval(c,0,0,12.5,14.6,orb(c,0,7,19,'#b35721','#401b18','#110e18','#060512'));
    oval(c,0,-2,10.6,11.7,'#1a101b');
    oval(c,-4,-7,5,5.5,'#fff');
    oval(c,5,5,1.9,2.1,'#ffe8ad');
    shape(c,'M-6 11 Q0 14 6 10',null,'#ffbb508c',1.4);
    if (focus>.04) {
      c.globalAlpha = focus;
      shape(c,'M-15 -10 Q-2 -15 15 -11',null,ink,3);
    }
  }
  c.restore();
}

function head(c, p) {
  const {yaw, tilt, blink, focus, lift, breath, shout, charge} = p;
  const x = 140 + yaw*5, y = 135 - 4*breath - 7*lift + 10*focus - 13*shout;
  c.save();
  c.translate(x,y);
  c.rotate(tilt);
  ear(c,-1,yaw,p.left);
  ear(c,1,yaw,p.right);
  const skull = 'M-76 -8 C-73 -49 -45 -67 0 -67 S73 -49 76 -8 C82 14 89 30 62 49 C35 68 -35 68 -62 49 C-89 30 -82 14 -76 -8Z';
  shape(c,skull,orb(c,-19,-25,104,'#fff483','#ffe239','#ffd017','#ffb505','#e87806'),outline,2.7);
  c.save();
  c.clip(paths.get(skull));
  shape(c,'M54 -52 Q77 -21 68 14 C61 58 -39 64 -73 30 Q-55 65 2 65 L81 57 87 -36Z','#f5880769');
  shape(c,'M-68 41 Q-6 73 59 47 Q13 78 -68 41Z','#fff58585');
  shape(c,'M-78 4 C-72 -58 -27 -73 21 -63 Q-60 -59 -78 4Z','#fffed5');
  shape(c,'M62 -40 Q80 -10 79 15 Q73 -20 62 -40Z','#fffad4');
  oval(c,-22,-51,22,5,'#fffffc44',-.21);
  oval(c,-43,-43,5,3,'#fffffcc9',-.45);
  const dx = 15*yaw, dy = focus*6 - lift*3;
  c.translate(dx,dy);
  const cheeks = [];
  for (const s of [-1,1]) {
    const cx = s*59 - yaw*6, cy = 20;
    cheeks.push([x+(cx+dx)*Math.cos(tilt)-(cy+dy)*Math.sin(tilt),
      y+(cx+dx)*Math.sin(tilt)+(cy+dy)*Math.cos(tilt)]);
    c.save();
    c.translate(cx,cy);
    c.scale(1-s*yaw*.22,1);
    oval(c,0,0,16,17.5,orb(c,-4,-6,23,'#ff5742','#ff3320','#f52412','#cc160c'),s*.24);
    oval(c,-4,-8,4,2,'#fff1cf60',-.3);
    if (charge>0) {
      c.globalAlpha = charge;
      oval(c,0,0,34,34,orb(c,0,0,34,'#fff','#fff577','#ffae0066','#ffb30000'));
    }
    c.restore();
    eye(c,s,blink,focus+.74*shout,yaw);
  }
  shape(c,'M-5 7 Q0 4 5 7 Q4 10 0 11 Q-4 10 -5 7',ink);
  oval(c,-1,7,1.6,.7,'#ffffff84');
  c.translate(0,18);
  c.scale(1.07+.2*shout,1-.78*focus+.39*shout+.08*breath);
  shape(c,'M-14 4 Q-7 4 0 -2 Q6 4 14 4 Q11 24 0 24 Q-11 24 -14 4Z',
    line(c,0,1,0,25,'#481526','#a42530'),ink,1.8);
  shape(c,'M-10 12 Q0 6 10 12 Q7 23 0 23 Q-7 23 -10 12Z','#fc7780');
  shape(c,'M-20 0 Q-14 8 0 -2 Q14 8 20 0',null,ink,3);
  c.restore();
  c.restore();
  return cheeks;
}

function paw(c, side, raise) {
  c.save();
  c.translate(140+side*(42+10*raise),187+6*raise);
  c.scale(side,1);
  c.rotate(.16-raise*1.55);
  shape(c,'M9 -6 Q30 9 14 34 L9 40 6 38 3 42 0 39 -4 41 -6 37 -10 36 Q-17 31 -9 7',
    line(c,-11,0,21,26,'#ffaf00','#ffdf26','#fff370','#fda406'),'#873009cc',2);
  shape(c,'M-10 9 Q-15 28 -7 36 L4 38 Q-7 31 -4 12Z','#e7770559');
  shape(c,'M10 -5 Q28 11 12 33',null,'#fff8ac',3);
  c.restore();
}

// Render each joint about its own pivot. Leave the placement and hit area untouched.
export function drawPikachu(c, p) {
  c.save();
  c.lineJoin = 'round';
  c.lineCap = 'round';
  tail(c,p.tail);
  const fur = orb(c,-10,-35,83,'#fff691','#ffdf31','#ffcd03','#ff9606','#cd4906');
  c.save();
  c.translate(140,257);
  c.scale(1 + p.focus*.04,1 + .03*p.breath - p.focus*.09);
  shape(c,'M-46 -101 C-48 -64 -95 -29 -60 -2 Q-36 14 0 7 Q36 14 60 -2 C95 -29 48 -64 46 -101Z',fur,outline,3);
  c.restore();
  c.save();
  c.translate(140,188-4*p.breath-6*p.lift+9*p.focus-13*p.shout);
  c.rotate(p.tilt);
  shape(c,'M-50 -5 Q0 10 50 -5 Q28 24 -5 19 Q-37 18 -50 -5Z','#b24a0a6b');
  c.restore();
  oval(c,140,239,46,29,orb(c,137,246,50,'#fffab8aa','#fff97470','#ffdd0000'));
  for (const s of [-1,1]) {
    c.save();
    c.translate(140+(49+7*p.shout)*s,246-(8+s*4)*p.shout);
    c.scale(s,1);
    c.rotate(-.34*p.shout);
    oval(c,0,-3,24,27,'#a14c09');
    oval(c,0,-4,23,26,orb(c,-6,-12,34,'#fff781','#ffcb04','#f77e06'));
    shape(c,'M-19 14 Q-15 6 -1 8 Q13 8 21 22 Q24 32 -17 26 Q-24 24 -19 14Z',
      line(c,0,6,0,30,'#ffb804','#fff581','#fc9708'),outline,2);
    shape(c,'M-17 13 Q0 4 12 15 Q1 9 -17 16Z','#fffee0');
    shape(c,'M2 26 0 21 M13 26 10 21',null,'#cc6901',1.6);
    c.restore();
    paw(c,s,p.reach + (s<0 ? p.wave : 0));
  }
  const cheeks = head(c,p);
  if (p.charge) {
    c.globalAlpha=p.charge*.5;
    c.globalCompositeOperation='lighter';
    for (const [cx,cy] of cheeks)
      oval(c,cx,cy,66,66,orb(c,cx,cy,66,'#fff9a7','#ff9f0044','#ff770000'));
  }
  c.restore();
  return cheeks;
}
