// Orthographic projection of a bent steel tube. Cache its two depth layers so
// neighboring links can pass through one another without a WebGL context.
const metal = new Map();
const directions = [-2.36, .78, -.78, 2.36];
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

  // The lower edge catches the blue light from inside the case.
  ctx.fillStyle = gradient(ctx, 31, 0, ['#36172b','#d27515','#6d2c08','#491905','#ffbd54','#28182e']);
  ctx.beginPath();
  ctx.roundRect(-31, -4, 62, 48, 8);
  ctx.fill();
  ctx.fillStyle = '#9cdfff';
  ctx.fillRect(-19, 42, 38, 1.4);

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

// One span runs from each corner to the clasp. Links peel away from the
// middle, leaving the slim tension cable visible until the final release.
const corners = [[-1,-1],[1,1],[1,-1],[-1,1]];
function frameSize(width, height) {
  const unit = Math.max(.69, Math.min(1.3, Math.min(width, height) / 335));
  const inset = Math.min(19 * unit, Math.min(width, height) * .095);
  const x = width / 2 - inset, y = height / 2 - inset;
  const radius = Math.hypot(x, y);
  const rows = 15; // Resizing the display must never add or remove links.
  return {x, y, unit, inset, rows, pitch: radius / rows};
}

export function chainLinks(goal, done, width = 350, height = 350) {
  if (done >= goal) return [];
  const {x, y, rows, pitch} = frameSize(width, height);
  const links = [];
  for (let i = done; i < rows * 4; i++) {
    const arm = i % 4;
    const row = Math.floor(i / 4);
    const [sx, sy] = corners[arm];
    // A straight span recedes from the clasp to a socket on the back wall.
    // Use the projected spacing for link length so the loops stay interlocked.
    const u = (row + .8) / rows;
    const depth = 1 + .38 * u;
    const t = 1.38 * u / depth;
    links.push({arm, row, x: sx * x * t, y: sy * y * t,
      angle: Math.atan2(sy * y, sx * x), scale: pitch / 74 * 1.38 / depth ** 2});
  }
  return links;
}

// Four tapered walls meet at the recessed mounting points.
function housing(ctx, {width, height, inset, unit}) {
  const w = width / 2, h = height / 2;
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate(i * Math.PI / 2);
    const side = i % 2, length = side ? h : w, edge = side ? w : h;
    ctx.translate(0, -edge);
    ctx.beginPath();
    ctx.moveTo(-length, 0);
    ctx.lineTo(length, 0);
    ctx.lineTo(length - inset, inset);
    ctx.lineTo(inset - length, inset);
    ctx.closePath();
    const wall = ctx.createLinearGradient(0, 0, 0, inset);
    wall.addColorStop(0, '#050517');
    wall.addColorStop(.24, '#080d21');
    wall.addColorStop(.65, ['#121832','#303c60','#426798','#26385f'][i]);
    wall.addColorStop(.91, i === 0 ? '#1d2947' : '#486697');
    wall.addColorStop(1, '#070d23');
    ctx.fillStyle = wall;
    ctx.fill();
    ctx.clip();
    const lamp = i === 0 ? '#7893d4' : '#b7faff';
    ctx.fillStyle = gradient(ctx, length, 0, ['#060d25','#3975c4',lamp,'#3975c4','#060d25']);
    ctx.fillRect(-length, inset * .81, length * 2, 1.25 * unit);
    ctx.fillStyle = gradient(ctx, length, 0, ['#271a26','#e9af65','#fff6ca','#bc7a44','#281827']);
    ctx.fillRect(-length, .6 * unit, length * 2, 1.4 * unit);
    ctx.restore();
  }
}

function socket(ctx, ax, ay, unit) {
  ctx.save();
  ctx.translate(ax, ay);
  ctx.scale(unit, unit);
  const rim = gradient(ctx, 5, 10, ['#fffedb','#f9b329','#79320d','#e59020','#fff9ad']);
  const bore = gradient(ctx, 0, 9, ['#0b0a14','#3c2334','#ffbe56']);
  for (const [radius, fill] of [[13,'#08091b'],[11.7,rim],[9.5,bore],[7,'#010311']]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  }
  ctx.restore();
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

function paintLock(ctx, size, opening) {
  ctx.save();
  ctx.scale(size, size);
  ctx.save();
  ctx.fillStyle = 'rgba(3, 4, 18, .43)';
  ctx.shadowColor = '#050519';
  ctx.shadowBlur = 8 * size;
  ctx.beginPath();
  ctx.roundRect(-23, 12, 62, 54, 9);
  ctx.fill();
  ctx.restore();
  lock(ctx, opening);
  ctx.restore();
}

function paint(ctx, frame, links, ms, final) {
  const {width, height, x, y, unit} = frame;
  const {gutter, canvasHeight} = frame;
  ctx.clearRect(-width / 2 - gutter, -height / 2, width + 2 * gutter, canvasHeight);
  const pop = clamp(ms / 250);
  const falling = final ? clamp((ms - 220) / 700) : 0;
  const shake = Math.sin(pop * Math.PI * 3) * (1 - pop);

  ctx.save();
  ctx.globalAlpha = final ? 1 - clamp(ms / 420) : 1;
  housing(ctx, frame);
  ctx.globalAlpha = 1 - falling;
  for (const [sx, sy] of corners) socket(ctx, sx * x, sy * y, Math.min(frame.inset / 14, unit));
  ctx.restore();

  // Each strand pivots around its socket as the lock springs open, then slips
  // out under gravity. The wrapper moves on its own layer behind the chain.
  const forward = Math.sin(Math.PI * falling);
  const stretch = final ? 1 + .3 * forward : 1;
  const arms = corners.map(([sx, sy]) => {
    const swing = final ? clamp((ms - 190) / 650) : 0;
    const slip = final ? clamp((ms - (sy > 0 ? 330 : 460)) / 630) : 0;
    const pivot = -sx * Math.atan2(x, -sy * y) * swing ** 1.75;
    const ax = sx * x, ay = sy * y;
    const fall = (canvasHeight + 30) * slip ** 2;
    if (!slip) {
      ctx.lineWidth = 1.8 * unit;
      ctx.strokeStyle = '#8b8fa5';
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax - stretch * (ax * Math.cos(pivot) - ay * Math.sin(pivot)),
        ay - stretch * (ax * Math.sin(pivot) + ay * Math.cos(pivot)));
      ctx.stroke();
    }
    return {ax, ay, pivot, fall};
  });
  const poses = links.map((link, i) => {
    const {ax, ay, pivot, fall} = arms[link.arm];
    const drop = !i && !final ? clamp((ms - 125) / 680) : 0;
    const dx = stretch * (link.x - ax), dy = stretch * (link.y - ay);
    const side = Math.sign(ax);
    const lift = 1 - (link.row + .8) / frame.rows;
    const swing = final ? forward * lift : Math.sin(Math.PI * drop);
    return {
      halves: steel(link.arm, link.row % 2),
      x: ax + dx * Math.cos(pivot) - dy * Math.sin(pivot) + side * 38 * unit * drop,
      y: ay + dx * Math.sin(pivot) + dy * Math.cos(pivot) + fall + (height + 55 * unit) * drop ** 2 - unit * 50 * drop,
      angle: link.angle + pivot + side * drop * 6,
      scale: link.scale * (stretch + (final ? 0 : .65 * swing)),
      tilt: 1 - .48 * Math.sin(2 * Math.PI * (final ? falling : drop)) ** 2,
      shadow: (lift + swing) * unit,
    };
  });
  // Shadows separate from the links as they stand farther off the back wall.
  ctx.strokeStyle = 'rgba(1, 4, 18, .32)';
  ctx.lineWidth = 23;
  for (const pose of poses) {
    ctx.save();
    ctx.translate(pose.x + 4 * pose.shadow, pose.y + 13 * pose.shadow);
    ctx.rotate(pose.angle);
    ctx.scale(pose.scale, pose.scale * pose.tilt);
    ctx.beginPath();
    ctx.roundRect(-43, -15, 86, 30, 15);
    ctx.stroke();
    ctx.restore();
  }
  for (const layer of [0, 1]) {
    for (const pose of poses) {
      ctx.save();
      ctx.translate(pose.x, pose.y);
      ctx.rotate(pose.angle);
      ctx.scale(pose.scale, pose.scale * pose.tilt);
      ctx.drawImage(pose.halves[layer], -56, -32);
      ctx.restore();
    }
  }
  ctx.save();
  const travel = canvasHeight - height / 2 + 120 * unit;
  ctx.translate(-30 * unit * falling, travel * falling ** 2 - 53 * unit * falling);
  ctx.rotate(.07 * shake - 2.8 * falling);
  if (!frame.separateLock) paintLock(ctx, unit * (.53 + .26 * forward), final ? pop : 0);
  ctx.restore();
  if (ms) {
    ctx.save();
    if (!final) ctx.translate(links[0].x, links[0].y);
    const scale = unit * (final ? 1 : .52);
    ctx.scale(scale, scale);
    sparks(ctx, (ms - 110) / 680, final ? 24 : 9);
    ctx.restore();
  }
}


// Draw from saved progress. Only a newly accepted answer starts sound and motion.
export function showChain(wrapper, {goal, done, release, origin, bounds, cover}, settings, paused, cue) {
  const final = done === goal;
  const motion = settings.motion !== 'reduced' &&
    (settings.motion !== 'system' || !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const animate = release && motion && settings.quality !== 'light';
  if (release) cue(final ? 'chain-unlock' : 'chain-link');
  if (final && !animate) {
    const timer = setTimeout(() => {
      if (wrapper.isConnected) cue('chain-fall');
    }, 260);
    return () => clearTimeout(timer);
  }
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx?.roundRect) {
    if (final) cue('chain-fall');
    return;
  }
  canvas.className = 'job-chain';
  canvas.setAttribute('aria-hidden', 'true');
  // On release the chains can swing outside the old frame and fall offscreen.
  const gutter = final ? Math.ceil(bounds.width * .18) : 0;
  if (final) {
    const box = wrapper.getBoundingClientRect();
    const trophy = wrapper.closest('.job-won');
    wrapper.style.setProperty('--start-x', (origin.left + origin.width/2 - box.left - box.width/2) + 'px');
    wrapper.style.setProperty('--start-y', (origin.top + origin.height/2 - box.top - box.height/2) + 'px');
    wrapper.style.setProperty('--start-scale', origin.height / box.height);
    if (cover) wrapper.append(cover);
    trophy.classList.add('unlocking');
    Object.assign(canvas.style, {
      left: (bounds.left - gutter) + 'px', top: bounds.top + 'px',
      width: (bounds.width + 2 * gutter) + 'px', height: (innerHeight - bounds.top) + 'px',
    });
    trophy.append(canvas);
  } else wrapper.parentElement.append(canvas);

  // Animate just the clasp. The pack, steel links and answer targets stay still.
  let clasp;
  if (!final && motion && wrapper.parentElement.querySelector('.last-question')) {
    const layer = document.createElement('canvas');
    layer.width = layer.height = 160;
    const pen = layer.getContext('2d');
    if (pen) {
      clasp = layer;
      clasp.className = 'last-lock';
      clasp.setAttribute('aria-hidden', 'true');
      pen.translate(80,80);
      paintLock(pen,1,0);
      wrapper.parentElement.append(clasp);
    }
  }
  let frame, links, observer, request, last;
  let active = animate, elapsed = 0;
  function resize() {
    const {clientWidth, clientHeight} = canvas;
    if (!clientWidth || !clientHeight ||
        (frame && frame.width === clientWidth && frame.height === clientHeight)) return;
    const width = clientWidth - 2 * gutter;
    const height = final ? bounds.height : clientHeight;
    const resolution = settings.quality === 'light' ? 1 : 2;
    canvas.width = clientWidth * resolution;
    canvas.height = clientHeight * resolution;
    ctx.scale(resolution, resolution);
    ctx.translate(clientWidth / 2, height / 2);
    frame = {width, height, gutter, canvasHeight: clientHeight, separateLock: !!clasp, ...frameSize(width, height)};
    if (clasp) clasp.style.width = 92 * frame.unit + 'px';
    links = chainLinks(goal, active ? done - 1 : done, width, height);
    canvas.dataset.links = links.length;
    paint(ctx, frame, links, elapsed, final);
  }
  resize();
  if (!final) {
    observer = new ResizeObserver(resize);
    observer.observe(canvas);
  }

  function tick(now) {
    if (!canvas.isConnected) return;
    if (paused()) {
      last = undefined;
    } else {
      const before = elapsed;
      // Finish the single link drop before the next question. Preserve the longer prize reveal.
      if (last !== undefined) elapsed += Math.min(80, now - last) * (final ? 1 : 1.45);
      last = now;
      if (final && before < 260 && elapsed >= 260) cue('chain-fall');
      if (elapsed >= (final ? 1140 : 900)) {
        active = false;
        elapsed = 0;
        if (final) {
          canvas.remove();
          cover?.remove();
        } else if (frame) {
          links = links.slice(1);
          canvas.dataset.links = links.length;
          paint(ctx, frame, links, 0, false);
        }
        return;
      }
      if (frame) paint(ctx, frame, links, elapsed, final);
    }
    request = requestAnimationFrame(tick);
  }
  if (active) request = requestAnimationFrame(tick);
  return () => {
    observer?.disconnect();
    cancelAnimationFrame(request);
  };
}
