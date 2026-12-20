// Seconds from the tap. Animate with elapsed time so slower phones still land on the beat.
export const impact = 2.36;
export const duration = 4.65;
const tau = Math.PI*2;
const unit = x => Math.min(1,Math.max(0,x));
export function smooth(a,b,t) {
  const x = unit((t-a)/(b-a));
  return x*x*(3-2*x);
}
const lerp = (a,b,x) => a+(b-a)*x;
const noise = x => {
  const n = Math.sin(x*134.211+27)*31771.173;
  return n - Math.floor(n);
};

export function glow(c,x,y,r,inner,outer) {
  const g = c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,inner);
  g.addColorStop(.37,outer);
  g.addColorStop(1,'transparent');
  c.fillStyle = g;
  c.fillRect(x-r,y-r,r*2,r*2);
}

// Build small forks off a stable large-scale channel, with independently wandering tips.
export function channel(path,x,y,u,v,seed,t,branches) {
  const dx=u-x, dy=v-y;
  const steps=branches ? 33 : 16;
  let px=x, py=y;
  path.moveTo(x,y);
  for(let i=1;i<=steps;i++) {
    const k=i/steps, id=seed+i*19;
    const wiggle=Math.sin(Math.PI*k)*(.071*Math.sin(11*k+seed+t*5)+
      .074*(noise(id)-.5)+.052*Math.sin(t*38+id));
    const jitter=i===steps?0:(noise(id*5)-.5)/steps;
    const nx=x+dx*(k+jitter)+dy*wiggle, ny=y+dy*(k+jitter)-dx*wiggle;
    const tooth=(noise(id*7)-.5)*.6;
    path.lineTo((px+nx)/2+(ny-py)*tooth,(py+ny)/2-(nx-px)*tooth);
    path.lineTo(nx,ny);
    px=nx; py=ny;
    if(branches && (i===5 || i===9 || i===13 || i===20)) {
      const side = (noise(id*2)>.5 ? 1 : -1)*(.13+noise(id)*.21);
      channel(branches,px,py,px+dx*.18+dy*side,py+dy*.18-dx*side,id,t);
    }
  }
}
export function current(c,path,forks,w,blue) {
  c.lineCap='round';
  c.lineJoin='round';
  for(const [scale,color] of [[11,blue?'#007dff16':'#ff830014'],[6,blue?'#0876fd38':'#ffa0002f'],[3,blue?'#409dff80':'#ffba1790'],
    [1.55,blue?'#76faff':'#ffed48'],[.63,'#ffffff']]) {
    c.strokeStyle=color;
    c.lineWidth=w*scale;
    c.stroke(path);
    if(forks) {
      c.lineWidth*=.38;
      c.stroke(forks);
    }
  }
}

function storm(c,x,y,size,t,age,power,burst,span,light) {
  const reach=smooth(0,.12,age);
  const large=new Path2D(), small=new Path2D(), branches=new Path2D();
  const n=light?6:10;
  for(let i=0;i<n;i++) {
    const a=tau*i/n-.27+.2*Math.sin(i*13+t*3);
    const radius=size*(.32+power*.25)+span*reach;
    channel(i%3 ? large : small, x,y,x+Math.cos(a)*radius,y+Math.sin(a)*radius,
      i*74+Math.floor(t*5),t,light?null:branches);
  }
  c.globalAlpha=.55*power+.45*burst;
  current(c,small,null,size*.012,true);
  current(c,large,branches,size*(.009+.011*burst),false);
  if(age>0 && age<.82) {
    c.globalAlpha=(1-age/.82)*.8;
    const r=size*.23+span*.72*(1-(1-age/.82)**3);
    c.strokeStyle='#fff9a8';
    c.lineWidth=2+5*burst;
    c.beginPath();
    c.ellipse(x,y,r,r*.79,-.18,0,tau);
    c.stroke();
  }
}

// Follow the feet through takeoff and landing. Growth toward the camera must
// not pull them off the ground before takeoff or slide them after landing.
export function jumpMotion(t, size, height) {
  const flight=unit((t-.2)/.53);
  const arc=4*flight*(1-flight);
  const bend=smooth(0,.135,t)*(1-smooth(.135,.215,t));
  const land=smooth(.72,.795,t)*(1-smooth(.795,.935,t));
  const spring=smooth(.12,.22,t)*(1-smooth(.22,.34,t));
  const settle=smooth(.8,.924,t)*(1-smooth(.924,1.05,t));
  const follow=smooth(.18,.31,t)*(1-smooth(.31,.56,t))
    - .72*smooth(.48,.68,t)*(1-smooth(.68,.83,t)) + .31*land;
  return {flight,arc, bend,land,spring,settle,follow,
    rise:arc*Math.min(height*.165,size*.69)};
}

export function electricScene(c, w, h, origin, t, draw, rest, light) {
  const age=t-impact;
  const target=Math.min(w*.69,h*.57,488);
  const jump=jumpMotion(t,target,h);
  const arrive=smooth(0,1,jump.flight);
  const leave=smooth(3.62,duration,t);
  const appear=arrive*(1-leave);
  const charge=smooth(.32,2.28,t)*(1-smooth(3.12,3.92,t));
  const focus=smooth(.49,1.39,t)*(1-smooth(2.22,2.47,t));
  const release=smooth(-.07,.08,age)*(1-smooth(.77,1.36,age));
  const burst=smooth(-.04,.045,age)*(1-smooth(.045,.49,age));
  const span=Math.hypot(w,h);
  const size=lerp(origin.size,target,appear)*(1-.09*focus+.105*burst);
  const jolt=light ? 0 : burst*size*.029;
  const x=lerp(origin.x,w/2,jump.flight*(1-leave))+Math.sin(age*88)*jolt;
  const ground=lerp(origin.y+origin.size*.416,h*.49+target*.416,appear);
  const y=ground-size*.416-jump.rise + size*(.018*focus-.065*release) + Math.cos(age*72)*jolt;
  const pulse=.94+.06*Math.sin(t*18);
  c.clearRect(0,0,w,h);
  c.save();
  c.globalAlpha=appear;
  c.fillStyle='rgba(5,7,31,.83)';
  c.fillRect(0,0,w,h);
  glow(c,x,y,size*1.4,'#258bff','#1b4384b8');
  c.globalCompositeOperation='lighter';
  glow(c,x,y,size*(.57+charge*.29),'#fffad4','#ffb30e85');
  if (age>-.08 && age<1.28) {
    c.globalAlpha=release*.67;
    for(let i=0;i<20;i++){
      const a=tau*i/20+.07*Math.sin(t*2+i), u=Math.cos(a), v=Math.sin(a);
      const end=span*(.33+noise(i)*.38), width=size*(.025+noise(i*13)*.075);
      const ray=c.createLinearGradient(x,y,x+end*u,y+end*v);
      ray.addColorStop(0,'#fff9ae');
      ray.addColorStop(1,'#ffac0000');
      c.fillStyle=ray;
      c.beginPath();
      c.moveTo(x+v*width,y-u*width);
      c.lineTo(x+u*end,y+v*end);
      c.lineTo(x-v*width,y+u*width);
      c.fill();
    }
  }
  if (charge>0) storm(c,x,y,size,t,age,charge,burst,span,light);
  c.globalAlpha=appear;
  for(let i=0;i<(light?32:104);i++) {
    const p=noise(i+21), a=i*2.4+t*.18;
    const u=Math.cos(a),v=Math.sin(a);
    const phase=(p+t*(.37+noise(i)*.55))%1;
    const r=age<0 ? (1-phase)*span*.68+size*.12 : (p*.17+age*(.14+noise(i)*.65))*span;
    const len=size*(age<0 ? .013+.064*charge : .015+.22*burst)*(.4+p);
    c.strokeStyle=i%4 ? '#ffd361':'#88e4ff';
    c.globalAlpha=appear*(.3+.65*p);
    c.lineWidth=.65+noise(i+411)*2;
    c.beginPath();
    c.moveTo(x+u*r,y+v*r);
    c.lineTo(x+u*(r+len),y+v*(r+len));
    c.stroke();
  }
  c.restore();

  c.save();
  c.translate(x,ground);
  c.scale(1,.17);
  c.globalAlpha=(1-.79*jump.arc)*(1-.75*release);
  glow(c,0,0,size*(.42+.11*jump.arc),'#200c0cdc','#10071d87');
  c.restore();
  const {bend,land,spring,settle,follow,arc}=jump;
  const pose={...rest, tilt:rest.tilt*(1-appear)-.11*focus+.055*release-.06*Math.sin(t*4)*appear*(1-charge)
      +.085*bend-.07*follow+.075*land,
    yaw:rest.yaw*(1-appear), blink:rest.blink*(1-appear),
    left:rest.left*(1-appear)+.25*focus-.17*release-.24*follow-.15*land+.07*settle,
    right:rest.right*(1-appear)-.28*focus+.16*release+.18*follow+.21*land-.09*settle,
    reach:rest.reach*(1-appear)+.18*focus+(1.12+.09*Math.sin(8*age))*release+.61*arc,
    wave:rest.wave*(1-appear), tail:rest.tail*(1-appear)-.18*focus+.15*release-.19*follow+.1*settle,
    crouch:.14*bend-.043*spring+.115*land-.021*settle, tuck:arc,
    lift:rest.lift*(1-appear), charge:charge*pulse, focus, shout:release};
  const cheeks=draw(c,x,y,size,pose);
  if(charge<=0) return;
  c.save();
  c.globalCompositeOperation='lighter';
  for(const [i,[cx,cy]] of cheeks.entries()) {
    const side=i*2-1;
    c.globalAlpha=charge;
    glow(c,cx,cy,size*.24,'#ffffb4','#ff900035');
    const bolts=new Path2D(), forks=new Path2D();
    for(let k=0;k<3;k++) {
      const reach=smooth(-.01,.16,age);
      const dx=side*(size*(.24+.09*Math.sin(12*t+k)) + reach*w*.66);
      const dy=(k-1)*(size*.3+reach*h*.8)+size*.08*Math.cos(11*t+i+k);
      channel(bolts,cx,cy,cx+dx,cy+dy,k*13+side*41+Math.floor(6*t),t,light?null:forks);
    }
    current(c,bolts,forks,size*(.006+.012*burst),false);
    glow(c,cx,cy,size*.08,'white','#ffe04396');
  }
  // One broad flash with a soft decay, never a repeating full-screen strobe.
  c.globalAlpha=burst*(light ? .16 : .42);
  c.fillStyle='#fff6c3';
  c.fillRect(0,0,w,h);
  c.restore();
}
