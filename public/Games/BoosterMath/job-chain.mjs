// Orthographic projection of a bent steel tube. Cache its two depth layers so
// neighboring links can pass through one another without a WebGL context.
const metal = new Map();
const directions = [Math.PI + .4, -.4, Math.PI / 2];
const clamp = t => Math.max(0, Math.min(1, t));

function steel(arm, narrow) {
  const key = arm * 2 + Number(narrow);
  if (metal.has(key)) return metal.get(key);
  const layers = [0, 1].map(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 112;
    canvas.height = 64;
    return canvas;
  });
  const depth = new Float32Array(112 * 64).fill(-Infinity);
  const normal = new Float32Array(depth.length * 3);
  const tilt = narrow ? -.98 : .59;
  // Sweep a round cross section around two semicircles and their straight sides.
  function tube(x, y) {
    const z = y * Math.sin(tilt);
    const cx = 56 + x, cy = 32 + y * Math.cos(tilt);
    for (let j = Math.ceil(cy - 9); j <= cy + 9; j++) {
      for (let i = Math.ceil(cx - 9); i <= cx + 9; i++) {
        const dx = i - cx, dy = j - cy;
        const square = 64 - dx * dx - dy * dy;
        if (square < 0) continue;
        const dz = Math.sqrt(square), k = j * 112 + i;
        if (z + dz <= depth[k]) continue;
        depth[k] = z + dz;
        normal[k * 3] = dx / 8;
        normal[k * 3 + 1] = dy / 8;
        normal[k * 3 + 2] = dz / 8;
      }
    }
  }
  for (const side of [-1, 1]) {
    for (let i = -44; i <= 44; i++) tube(i / 2, side * 21);
    for (let i = -60; i <= 60; i++) {
      const a = Math.PI * i / 120;
      tube(side * (22 + 21 * Math.cos(a)), 21 * Math.sin(a));
    }
  }
  const images = layers.map(() => new ImageData(112, 64));
  const a = directions[arm];
  for (let k = 0; k < depth.length; k++) {
    if (depth[k] === -Infinity) continue;
    const x = normal[k * 3], y = normal[k * 3 + 1], z = normal[k * 3 + 2];
    const up = -x * Math.sin(a) - y * Math.cos(a);
    const left = -x * Math.cos(a) + y * Math.sin(a);
    const lit = clamp(.34 + up * .53 + left * .24 + z * .15);
    const strip = Math.exp(-100 * (up + .18 * left - .39) ** 2);
    const rim = Math.exp(-55 * (up + .67) ** 2);
    const softbox = Math.exp(-64 * (left - .54 + up * .22) ** 2);
    const glint = strip * 211 + softbox * 155;
    const edge = clamp(z * 3.2);
    const data = images[depth[k] > 7 ? 1 : 0].data;
    data[4 * k] = 8 + edge * (157 * lit + glint + 221 * rim);
    data[4 * k + 1] = 13 + edge * (177 * lit + glint + 176 * rim);
    data[4 * k + 2] = 22 + edge * (17 + 198 * lit + glint + 120 * rim);
    data[4 * k + 3] = 255;
  }
  layers.forEach((canvas, i) => canvas.getContext('2d').putImageData(images[i], 0, 0));
  metal.set(key, layers);
  return layers;
}

function gradient(ctx, x, y, colors) {
  const paint = ctx.createLinearGradient(-x, -y, x, y);
  colors.forEach((color, i) => paint.addColorStop(i / (colors.length - 1), color));
  return paint;
}

function lock(ctx, opening) {
  ctx.save();
  ctx.translate(-9 * opening, -15 * opening);
  ctx.lineWidth = 11;
  ctx.strokeStyle = '#1a100d';
  ctx.beginPath();
  ctx.moveTo(-17, 7);
  ctx.lineTo(-17, -15);
  ctx.arc(0, -15, 17, Math.PI, 2 * Math.PI);
  ctx.lineTo(17, -5);
  ctx.stroke();
  ctx.lineWidth = 8;
  ctx.strokeStyle = gradient(ctx, 23, 4, ['#7b8799','#fff','#a3b3cd','#434760','#eafeff','#535677']);
  ctx.stroke();
  ctx.restore();

  // Beveled brass with a recessed keyhole and four inset fasteners.
  for (const [inset, fill] of [
    [0, '#36170b'],
    [2, gradient(ctx, 0, 22, ['#fffade','#ffae1c','#a14b0c','#662107'])],
    [5, gradient(ctx, 23, 17, ['#db7304','#ffce36','#fff5a1','#ffb00c','#b94700'])],
  ]) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.roundRect(-31 + inset, -9 + inset, 62 - inset * 2, 47 - inset * 2, 8 - inset * .7);
    ctx.fill();
  }
  ctx.fillStyle = gradient(ctx, 27, 0, ['#bf6403','#ffe979','#fffbd9','#ffcf46','#973503']);
  ctx.fillRect(-24, -5, 48, 1.4);
  ctx.save();
  ctx.translate(0, 10);
  for (const y of [1.7, 0]) {
    ctx.fillStyle = y ? '#fff3a6' : '#25172a';
    ctx.beginPath();
    ctx.arc(0, y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-2.8, y + 2);
    ctx.lineTo(2.8, y + 2);
    ctx.lineTo(5.2, y + 16);
    ctx.lineTo(-5.2, y + 16);
    ctx.fill();
  }
  for (const x of [-21, 21]) for (const y of [-9, 17]) {
    ctx.fillStyle = '#9d4d03';
    ctx.beginPath();
    ctx.arc(x, y, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffbf';
    ctx.fillRect(x - 1.5, y - 2, 2.6, 2.3);
  }
  ctx.restore();
}

// The loose ends carry one link per problem. The drape hugs the foil until
// the lock comes off, even on long jobs with only one answer remaining.
const edgeX = 84, edgeY = -42;
export function chainLinks(goal, done) {
  if (done >= goal) return [];
  const links = [];
  for (let i = goal - done - 1; i >= 0; i--) {
    const side = i % 2 ? -1 : 1;
    const step = Math.floor(i / 2);
    links.push({ arm: 2, side, row: step, angle: Math.PI / 2,
      x: side * (edgeX + 4), y: edgeY + 9 + step * 12 });
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i < 8; i++) {
      const t = i / 7;
      // A light curve under tension, steepest beside the hanging lock.
      const x = 8 + t * (edgeX - 8);
      const y = edgeY + (1 - t) * (31 - 11 * t);
      const slope = Math.atan((42 - 22 * t) / (edgeX - 8));
      const angle = side === 1 ? -slope : Math.PI + slope;
      links.push({ arm: side === 1 ? 1 : 0, side, row: i, x: side * x, y, angle });
    }
  }
  return links;
}

function sparks(ctx, t, count) {
  if (t <= 0 || t >= 1) return;
  ctx.save();
  ctx.globalAlpha = Math.sin(Math.PI * Math.sqrt(t));
  ctx.shadowColor = '#ff9b13';
  ctx.shadowBlur = 8;
  for (let i = 0; i < count; i++) {
    const a = i * 2.4;
    const r = (45 + (i * 43 % 82)) * Math.sqrt(t);
    ctx.save();
    ctx.translate(Math.cos(a) * r, Math.sin(a) * r + t * t * 80);
    ctx.rotate(a + t * 4);
    ctx.fillStyle = i % 3 ? '#ffdb58' : '#fffff0';
    ctx.beginPath();
    for (let n = 0; n < 8; n++) {
      const size = (1 - t) * (n % 2 ? 2.4 : 6 + i % 6);
      ctx.lineTo(Math.cos(n * Math.PI / 4) * size, Math.sin(n * Math.PI / 4) * size);
    }
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function paint(ctx, links, ms, final) {
  ctx.clearRect(-250, -285, 500, 500);
  const pop = clamp(ms / 260);
  const falling = clamp((ms - 240) / 750);
  const shake = Math.sin(pop * Math.PI * 3) * (1 - pop);
  const swing = Math.sin(ms / 80) * Math.exp(-ms / 300) * .16;
  // After the shackle lifts, both halves swing free around the foil edges.
  const peel = final ? clamp((ms - 175) / 510) : 0;
  const slip = final ? clamp((ms - 385) / 725) : 0;
  const poses = links.map((link, i) => {
    const {side, row, arm} = link;
    const drop = !i && !final ? clamp((ms - 170) / 690) : 0;
    const pivot = side * (arm === 2 ? swing - peel * .17 : -1.63 * peel ** 1.5);
    const dx = link.x - side * edgeX, dy = link.y - edgeY;
    return {
      halves: steel(arm, row % 2),
      x: side * (edgeX + 47 * slip + 70 * drop) + dx * Math.cos(pivot) - dy * Math.sin(pivot),
      y: edgeY + dx * Math.sin(pivot) + dy * Math.cos(pivot) + 446 * slip ** 2 + 417 * drop ** 2 - 80 * drop,
      angle: link.angle + pivot + side * drop * 6,
      scale: .172 * (1 + (drop ? .25 * Math.sin(Math.PI * drop) : 0)),
    };
  });
  for (const layer of [0, 1]) {
    for (const pose of poses) {
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      ctx.scale(pose.scale, pose.scale);
      ctx.drawImage(pose.halves[layer], -56, -32);
      ctx.restore();
    }
  }
  ctx.save();
  ctx.rotate(.07 * shake);
  if (final) {
    ctx.translate(-22 * falling, 454 * falling ** 2 - 62 * falling);
    ctx.rotate(-2.8 * falling);
  }
  ctx.scale(.43, .43);
  lock(ctx, final ? pop : 0);
  ctx.restore();
  if (ms) {
    const source = final ? {x:0, y:0} : links[0];
    ctx.save();
    ctx.translate(source.x, source.y);
    if (!final) ctx.scale(.52, .52);
    sparks(ctx, (ms - 110) / 680, final ? 24 : 9);
    ctx.restore();
  }
}

// Animation has no game state of its own. Redrawing a round or closing the
// screen immediately restores the saved number of links without replaying.
export function showChain(wrapper, { goal, done, release, origin, cover }, settings, paused) {
  const final = done === goal;
  const motion = settings.quality !== 'light' && settings.motion !== 'reduced' &&
    (settings.motion !== 'system' || !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const animate = release && motion;
  if (final && !animate) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'job-chain';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.width = canvas.height = settings.quality === 'light' ? 500 : 1000;
  const ctx = canvas.getContext('2d');
  if (!ctx?.roundRect) return;
  if (final) {
    const box = wrapper.getBoundingClientRect();
    const trophy = wrapper.closest('.job-won');
    wrapper.style.setProperty('--start-x', (origin.left + origin.width/2 - box.left - box.width/2) + 'px');
    wrapper.style.setProperty('--start-y', (origin.top + origin.height/2 - box.top - box.height/2) + 'px');
    wrapper.style.setProperty('--start-scale', origin.height / box.height);
    if (cover) wrapper.append(cover);
    trophy.classList.add('unlocking');
  }
  ctx.scale(canvas.width / 500, canvas.height / 500);
  ctx.translate(250, 285);
  wrapper.append(canvas);
  const links = chainLinks(goal, animate ? done - 1 : done);
  paint(ctx, links, 0, final);
  if (!animate) return;
  let elapsed = 0, last;
  function tick(now) {
    if (!canvas.isConnected) return;
    if (paused()) {
      last = undefined;
    } else {
      if (last !== undefined) elapsed += Math.min(80, now - last);
      last = now;
      if (elapsed >= (final ? 1140 : 950)) {
        if (final) {
          canvas.remove();
          cover?.remove();
        } else paint(ctx, links.slice(1), 0, false);
        return;
      }
      paint(ctx, links, elapsed, final);
    }
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
