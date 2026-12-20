// Joints and outlines use the supplied portrait's 1024px coordinates. Build the
// transparent layers once, shared by the desk, enlarged attack and shop.
function layer(photo, [u,v,w,h], outline) {
  const surface = document.createElement('canvas');
  surface.width = w;
  surface.height = h;
  const ctx = surface.getContext('2d');
  ctx.translate(-u,-v);
  ctx.clip(new Path2D(outline));
  ctx.drawImage(photo,0,0);
  return (c, x=0, y=0, angle=0) => {
    c.save();
    if (angle) {
      c.translate(x,y);
      c.rotate(angle);
      c.translate(-x,-y);
    }
    c.drawImage(surface,u,v);
    c.restore();
  };
}

function rig(photo) {
  const body = `M405 490 Q386 492 379 542 C381 592 345 696 337 771
    Q331 833 383 865 C428 883 470 847 597 865 Q630 870 658 863
    C712 841 719 784 689 689 Q710 643 685 590 Q672 563 670 548
    Q666 487 616 489 Z`;
  return {
    tail:layer(photo, [110,340,260,375], `M116 347 Q204 369 367 441 L367 480 313 602 363 609
      343 678 352 680 344 711 310 705 323 644 257 639 277 549 145 544
      Q125 439 114 352 Q114 347 116 347 Z`),
    leftEar:layer(photo, [235,130,210,210], `M240 143 Q238 133 249 136 C308 146 399 211 439 284
      L443 309 416 336 C332 289 257 213 240 143 Z`),
    rightEar:layer(photo, [607,130,158,210], `M622 285 C644 218 710 145 750 135 Q759 132 758 145
      C755 208 714 275 666 322 L648 338 610 309 Z`),
    leftFoot:layer(photo, [350,845,90,74], `M398 859 Q361 873 357 907 Q356 914 366 911
      Q371 914 382 912 Q414 907 430 895 Q435 886 432 859 Z`),
    rightFoot:layer(photo, [585,845,140,74], `M600 850 Q588 887 600 890 Q629 897 706 902 L706 898 Q719 904 717 898
      Q703 872 645 859 Z`),
    torso:layer(photo, [330,480,390,400], body),
    bodyMask:new Path2D(body),
    head:layer(photo, [360,250,350,345], `M369 480 C365 400 378 329 412 306
      C467 248 592 247 657 310 C694 345 680 418 695 456
      Q712 492 683 524 Q675 535 671 551
      Q623 590 540 590 C456 590 397 568 380 541 Z`),
    leftPaw:layer(photo, [360,550,154,200], `M373 596 Q388 545 432 580
      Q483 608 509 718 L502 715 504 727 497 723 494 739 482 734 479 743
      469 737 466 743 Q399 701 371 641 Q365 625 373 596 Z`),
    rightPaw:layer(photo, [600,560,105,190], `M665 567 Q690 589 697 633 Q705 699 642 741
      L639 735 628 739 627 731 618 736 616 725 610 728 612 716 605 717
      Q622 603 665 567 Z`),
  };
}

let parts, loading;
export function loadPikachu() {
  if (!loading) {
    const photo = new Image();
    photo.src = new URL('./assets/pikachu-portrait.png',import.meta.url).href;
    loading = photo.decode().then(() => { parts = rig(photo); })
      .catch(() => { loading = null; });
  }
  return loading;
}

// The raised paw uncovers the belly. Keep its shading inside the torso.
function paw(c, draw, side, reach) {
  if (reach <= 0) return;
  c.save();
  c.clip(parts.bodyMask);
  const left = side < 0, x = left ? 439 : 647;
  const joint = left ? 411 : 659;
  c.globalAlpha = Math.min(1,reach*16);
  c.save();
  c.translate(x,666);
  c.rotate(left ? -.59 : .33);
  c.scale(left ? .75 : .67,1);
  const fur = c.createRadialGradient(0,0,5,0,0,150);
  fur.addColorStop(0,left ? '#edb438' : '#fbda67');
  fur.addColorStop(.69,left ? '#f4c044' : '#f9cf51');
  fur.addColorStop(1,'#f6ca4700');
  c.fillStyle = fur;
  c.fillRect(-150,-150,300,300);
  c.restore();
  c.translate(joint,600);
  c.rotate(-side*reach);
  c.translate(x-joint,90);
  c.scale(.73,1);
  const shade=c.createRadialGradient(0,0,15,0,0,110);
  shade.addColorStop(0,'#a4510bb5');
  shade.addColorStop(1,'#b45b0400');
  c.fillStyle=shade;
  c.fillRect(-110,-110,220,220);
  c.restore();
  draw(c,joint,600,-side*reach);
}

function blink(c,x,rx,amount) {
  c.save();
  c.translate(x,414);
  const h=32*(1-amount);
  const lid=c.createLinearGradient(0,-36,0,36);
  lid.addColorStop(0,x<500 ? '#f8cd3f' : '#ffe363');
  lid.addColorStop(.6,x<500 ? '#fcd447' : '#ffdc54');
  lid.addColorStop(1,x<500 ? '#ffe154' : '#ffe46c');
  c.fillStyle=lid;
  c.beginPath();
  c.ellipse(0,0,rx+2,32,0,0,Math.PI*2);
  c.clip();
  c.fillRect(-34,-34,68,34-h);
  c.fillRect(-34,h,68,34-h);
  if (amount>.8) {
    c.strokeStyle='#43200f';
    c.lineWidth=6;
    c.lineCap='round';
    c.beginPath();
    c.moveTo(-rx+4,1);
    c.quadraticCurveTo(0,12,rx-4,1);
    c.stroke();
  }
  c.restore();
}

function expression(c,p) {
  if (p.blink>0) {
    blink(c,462,28,p.blink);
    blink(c,645,22,p.blink);
  }
  if (p.shout>0) {
    c.save();
    c.translate(568,477);
    c.scale(1,p.shout);
    c.fillStyle='#571415';
    c.beginPath();
    c.moveTo(-40,7);
    c.quadraticCurveTo(-23,9,0,-3);
    c.quadraticCurveTo(24,9,39,7);
    c.bezierCurveTo(20,68,-23,68,-40,7);
    c.fill();
    c.clip();
    c.fillStyle='#fc7880';
    c.beginPath();
    c.ellipse(0,48,32,22,0,0,Math.PI*2);
    c.fill();
    c.restore();
  }
}

export function drawPikachu(c,p) {
  if (!parts) {
    c.font='112px sans-serif';
    c.fillStyle='#ffda57';
    c.textAlign='center';
    c.fillText('⚡',150,190);
    return [[138,140],[174,140]];
  }
  const base = c.getTransform().inverse();
  c.save();
  c.imageSmoothingQuality='high';
  c.translate(166,275);
  c.scale(.325,.325);
  c.translate(-526,-913);
  const tuck=p.tuck || 0, crouch=p.crouch || 0;
  parts.leftFoot(c,411,864,-.48*tuck);
  parts.rightFoot(c,619,864,.29*tuck);
  c.translate(526,859);
  c.rotate(p.tilt*.12);
  c.scale(1+.025*p.focus+.28*crouch,1+.013*p.breath+.019*p.lift-.055*p.focus+.035*p.shout-crouch);
  c.translate(-526,-859);
  parts.tail(c,350,690,p.tail);
  parts.torso(c);
  paw(c,parts.leftPaw,-1,.98*p.reach+1.28*p.wave);
  paw(c,parts.rightPaw,1,.98*p.reach);
  c.translate(526+11*p.yaw,539-3*p.lift+7*p.focus);
  c.rotate(p.tilt*.73);
  c.translate(-526,-539);
  parts.leftEar(c,415,302,p.left);
  parts.rightEar(c,645,302,p.right);
  parts.head(c);
  expression(c,p);
  // Convert the animated cheek centers back into the scene's local space.
  const face = base.multiply(c.getTransform());
  c.restore();
  return [417,683].map(x=>{
    const pt = face.transformPoint({x,y:486});
    return [pt.x,pt.y];
  });
}
