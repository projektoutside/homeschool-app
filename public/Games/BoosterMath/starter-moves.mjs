import { smooth, glow } from './electric-scene.mjs';
import { poseSheet } from './pose-sheet.mjs';
import { starterSound } from './audio.mjs';

const tau = Math.PI*2;
const mix = (a,b,f) => a+(b-a)*f;
const duration=3.35;

function jet(c,w,h,x,y,size,age,light) {
  const flow=smooth(0,.16,age)*(1-smooth(.92,1.22,age));
  const reach=smooth(0,.28,age);
  const end=x-(x+size*.17)*reach;
  const crest=y-(y-h*.21+Math.sin(age*6)*h*.09)*reach;
  c.save();
  c.globalAlpha=flow;
  const width=size*.063;
  glow(c,x,y,width*2.5,'#fff','#53fcff94');
  c.lineCap='round';
  for (const [band,color] of [[2.75,'#168bff49'],[1.82,'#127cef'],[1.4,'#44e9ff'],[.74,'#baffff'],[.29,'#ffffff']]) {
    c.lineWidth=width*band;
    c.strokeStyle=color;
    c.beginPath();
    c.moveTo(x,y);
    c.quadraticCurveTo(mix(x,end,.48),mix(y,crest,.54)-width*1.6*reach,end,crest);
    c.stroke();
  }
  // Individual droplets follow the stream and fall away under gravity.
  for(let i=0;i<(light?24:68);i++) {
    const d=(age*1.8+i*.618)%1;
    const u=mix(x,end,d), v=mix(y,crest,d)-width*3*d*(1-d)*reach+
      (Math.sin(i*13)*2.8+d)*width*(.2+d);
    const r=width*(.06+.21*(i%7)/7);
    c.fillStyle=i%3 ? '#61deff' : '#edffff';
    c.beginPath();
    c.ellipse(u,v,r*2.3,r,.41,0,tau);
    c.fill();
  }
  c.globalAlpha=flow*smooth(.15,.36,age);
  glow(c,0,crest,width*10,'#ffffff','#42e6ff9d');
  c.lineWidth=1.6;
  for (let i=0;i<(light?12:32);i++) {
    const d=(age*1.24+.41*i)%1;
    const u=size*d*(.22+.64*Math.abs(Math.sin(i*7)));
    const v=crest+size*d*(Math.cos(i*4)*.86+d*.67);
    const r=width*(.12+.56*Math.sin(i)**2)*(1-d);
    c.strokeStyle='#b6faff';
    c.fillStyle='#32b9ff88';
    c.beginPath();
    c.arc(u,v,r,0,tau);
    c.fill();
    c.stroke();
    c.fillStyle='white';
    c.beginPath();
    c.arc(u-r*.32,v-r*.36,r*.22,0,tau);
    c.fill();
  }
  c.restore();
}

function blades(c,w,h,x,y,size,age,light) {
  c.save();
  const n=light?10:22;
  c.globalAlpha=smooth(0,.16,age)*(1-smooth(1.27,1.62,age));
  glow(c,x,y,size*.4,'#fffece','#a6ff5075');
  for (let i=0;i<n;i++) {
    const p=(age-i/n*.76)/1.05;
    if(p<=0 || p>=1) continue;
    const angle=i*2.4+2.8*p;
    const r=(.17*p+p*p)*Math.hypot(w,h)*.85;
    const u=x+Math.cos(angle)*r, v=y+Math.sin(angle)*r*.77;
    const s=size*(.045+.067*p)*(1+.36*Math.sin(i*7));
    c.save();
    c.translate(u,v);
    c.rotate(angle+.92);
    c.strokeStyle='#daff96b5';
    c.lineWidth=s*.12;
    c.beginPath();
    c.moveTo(0,0);
    c.quadraticCurveTo(-s*2,0,-s*3.6,s*.98);
    c.stroke();
    c.rotate(.46*Math.sin(i+age*9));
    c.scale(s,s*(.32+.68*Math.abs(Math.sin(i+age*7))));
    const green=c.createLinearGradient(0,-.52,0,.57);
    green.addColorStop(0,'#f3ff93');
    green.addColorStop(.5,'#87e633');
    green.addColorStop(.52,'#35b932');
    green.addColorStop(1,'#038764');
    c.fillStyle=green;
    c.lineWidth=.044;
    c.strokeStyle='#e0ff84';
    c.beginPath();
    c.moveTo(-1,0);
    c.quadraticCurveTo(-.2,-1.14,1.18,-.12);
    c.quadraticCurveTo(.12,1.17,-1,0);
    c.fill();
    c.stroke();
    c.lineTo(1.18,-.12);
    c.stroke();
    c.restore();
  }
  c.restore();
}

export function starterActor(name) {
  const leaf = name==='bulbasaur';
  const art = poseSheet(name,'poses',leaf ? 1.16 : 1.22,leaf ? -12 : -28);
  const impact=leaf?1.12:1.57;
  const idle = t=>({frame:art.frames && Math.floor((t/(leaf?1.72:1.46)%1)*art.frames.idle)});
  function scene(c,w,h,origin,t,render,rest,light) {
    const reveal=smooth(0,.54,t)*(1-smooth(2.72,duration,t));
    const size=mix(origin.size,Math.min(w*.55,h*.43,332),reveal);
    const x=mix(origin.x,w*(leaf ? .51 : .65),reveal);
    const y=mix(origin.y,h*.55,reveal);
    const age=t-impact;
    c.clearRect(0,0,w,h);
    c.save();
    c.globalAlpha=reveal;
    c.fillStyle=leaf?'rgba(4,25,25,.79)':'rgba(4,16,48,.79)';
    c.fillRect(0,0,w,h);
    glow(c,x,y,size*1.56,leaf?'#e8ff83':'#c4faff',leaf?'#3eb84794':'#144aecad');
    c.save();
    c.translate(x,y+size*.42);
    c.scale(1,.19);
    glow(c,0,0,size*.68,'white',leaf?'#bdff33ac':'#6ffaffad');
    c.restore();
    for (let i=0;i<(light?14:34);i++) {
      const a=i*2.4+t*1.7;
      const d=(i*.38+t*.66)%1;
      c.globalAlpha=reveal*Math.sin(Math.PI*d)*.8;
      const radius=size*(.6-.21*d+.17*Math.sin(i*7));
      glow(c,x+Math.cos(a)*radius,y+size*(.39-d)+Math.sin(a)*size*.14,
        size*.034,'white',leaf?'#cfff86':'#5afcff');
    }
    c.restore();
    // The leaf clip ends with its bulb raised. Retrace the wind-up before returning to idle.
    const phase=leaf ? (t<2.36 ? t/2.36 : 1-smooth(2.36,3.04,t)) : Math.min(1,t/2.82);
    const data=art.frames;
    const pose=data && t<3.04 ? {frame:data.idle+Math.round((data.anchors.length-1)*phase)} : rest;
    const [[u,v]]=render(c,x,y,size,pose);
    if (age>0) (leaf ? blades : jet)(c,w,h,u,v+(leaf ? 0 : size*.055),size,age,light);
  }
  return {load:art.load,draw:art.draw,idle,scene,impact,duration,sound:()=>starterSound(leaf,impact)};
}
