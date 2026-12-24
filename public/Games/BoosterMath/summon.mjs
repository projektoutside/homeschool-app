import { ballStyles, boosterTier, productFor } from './catalog.mjs';
import { packLabel, productArt } from './products.mjs';
import { cue, stopSummonAudio } from './audio.mjs';
import { sequenceFor, drawScene, revealPrize } from './summon-effects.mjs';
import { paintReveal } from './summon-reveals.mjs';

const crown = `
  <svg class="prize-crown" viewBox="0 0 200 96" focusable="false">
    <defs>
      <linearGradient id="crown-gold" x2="0" y2="1">
        <stop stop-color="#fff6bc"/><stop offset=".4" stop-color="#ffc12b"/>
        <stop offset=".72" stop-color="#c25905"/><stop offset=".8" stop-color="#fff48c"/>
        <stop offset="1" stop-color="#ff8d06"/>
      </linearGradient>
    </defs>
    <path d="M43 79 27 28 71 51 100 9 129 51 173 28 157 79Q100 64 43 79Z"
      fill="url(#crown-gold)" stroke="#fff6ab" stroke-width="3" stroke-linejoin="round"/>
    <path d="M33 37 52 66 71 56 48 71ZM167 37 148 66 129 56 152 71Z" fill="#fff7ae"/>
    <path d="M100 12 80 49 100 37 120 49Z" fill="#fffada"/>
    <path d="M45 86Q100 72 155 86" fill="none" stroke="#ffe473" stroke-width="5" stroke-linecap="round"/>
    <path d="M100 31 118 53 100 78 82 53Z" fill="#9a22dc" stroke="white" stroke-width="3"/>
    <path d="M100 34 100 54 85 53Z" fill="#ffb4ff"/>
    <path d="M100 54 115 53 100 75Z" fill="#530c9b"/>
    <g fill="#fffaca" stroke="#ffca38" stroke-width="2">
      <circle cx="100" cy="9" r="6"/><circle cx="27" cy="27" r="5"/><circle cx="173" cy="27" r="5"/>
    </g>
  </svg>`;

function scene(ball, item, tier, show) {
  const product = productFor(item.product);
  const dialog = document.createElement('dialog');
  dialog.className = 'summon';
  dialog.dataset.ball = ball.id;
  dialog.dataset.tier = tier.name;
  dialog.style.setProperty('--aura',show.light);
  dialog.style.setProperty('--rim',show.rim);
  dialog.style.setProperty('--rarity', tier.color);
  dialog.setAttribute('aria-label',ball.name + ' summon');
  dialog.innerHTML = `
    <div class="summon-lights" aria-hidden="true"></div>
    <canvas class="summon-seal" aria-hidden="true"></canvas>
    <div class="summon-prize" aria-hidden="true">
      ${tier.name === 'Mythical' ? crown : ''}
      ${productArt(product, item.pack, true)}
    </div>
    <canvas class="summon-action" aria-hidden="true"></canvas>
    <button class="summon-skip" type="button">Skip ›</button>
    <section class="summon-award" hidden>
      <h2>${packLabel(item.pack)}</h2>
      <p><b>${tier.name}</b> · ${item.master ? '$30+ card guaranteed' : '1 booster pack'}</p>
      <div>
        <button type="button" value="open" class="gold">Open Pack</button>
        <button type="button" value="keep">Send to Binder</button>
        <button type="button" value="gift">Send as Gift</button>
        <button type="button" value="trade">Trade it</button>
      </div>
    </section>`;
  return dialog;
}

function soundTrack(color, show) {
  const { hit, burst, rate, bounces, pitch, chime } = show;
  const cues = [
    [Math.max(.04, hit - .92), 'fly', { rate }],
    [hit, 'land', { rate }],
    [burst - 2.74, 'latch', { rate }],
    [burst - 2.48, 'charge', { rate: pitch }],
    [burst - 2.18, 'servo', { rate: .5 + pitch*.5 }],
    [burst - .03, 'puff', { rate: pitch }],
    [burst + chime, 'prize', { rate: pitch }],
  ];
  let contact = hit;
  for (const [dt,height] of bounces) {
    contact += dt;
    cues.push([contact, 'land', { rate: rate * 1.19, volume: Math.sqrt(height) * .5 }]);
  }
  if (color === 'blue' && show.name !== 'Mythical')
    cues.push([hit + .62, 'fly', {rate: 1.38, volume: .42}]);
  if (color === 'yellow') cues.push([hit + .42, 'latch', {rate: .82}]);
  if (show.name === 'Elite') cues.push([burst + .62, 'fly', {rate: 1.45, volume: .43}]);
  if (show.name === 'Legendary') cues.push([burst + 1.94, 'land', {rate: .74, volume: .56}]);
  if (show.name === 'Mythical') cues.push(
    [hit + .62, 'fly', {rate: .53, volume: .67}],
    [hit + 1.22, 'prize', {rate: 1.48, volume: .4}],
    [burst - .91, 'fly', {rate: .96, volume: .73}],
    [burst + .21, 'charge', {rate: .69, volume: .36}],
  );
  return cues.sort(([a],[b]) => a-b);
}

export function playSummon(color, item, settings, paused) {
  const shell = document.querySelector('#shell');
  const ball = ballStyles.find(b => b.id === color);
  const tier = boosterTier(item.pack);
  const show = sequenceFor(color, tier.name);
  const dialog = scene(ball, item, tier, show);
  const canvas = dialog.querySelector('.summon-action');
  const seal = dialog.querySelector('.summon-seal');
  const lights = dialog.querySelector('.summon-lights');
  const skip = dialog.querySelector('.summon-skip');
  const award = dialog.querySelector('section');
  const prize = dialog.querySelector('.summon-prize');
  const reduced = settings.motion === 'reduced' ||
    (settings.motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const ctx = !reduced && settings.quality !== 'light' && canvas.getContext('2d');
  let frame, elapsed = 0, last = 0;
  let slowFrames = 0, resolution = 1;
  const { burst, tail } = show;
  const cues = soundTrack(color, show);
  const backdrop = seal.getContext('2d');
  function paint(seconds) {
    if (!backdrop || seal.hidden) return;
    const size = Math.min(ctx && seconds < tail ? Math.round(680*resolution) : 1240, Math.ceil(seal.clientWidth*devicePixelRatio));
    if (!size) return;
    if (seal.width !== size || seal.height !== size) seal.width = seal.height = size;
    try {
      paintReveal(backdrop, show, seconds);
    } catch (error) {
      // The pack has already been saved. A failed effect must never block it.
      seal.hidden = true;
      console.warn('Summon animation unavailable', error);
    }
  }
  function reveal() {
    cancelAnimationFrame(frame);
    stopSummonAudio();
    canvas.hidden = true;
    skip.hidden = true;
    lights.style.opacity = 1;
    paint(tail);
    prize.removeAttribute('style');
    award.hidden = false;
    dialog.classList.add('revealed');
    dialog.setAttribute('aria-label', 'Summoned ' + award.querySelector('h2').textContent);
    award.querySelector('.gold').focus({preventScroll:true});
  }
  function animate(now) {
    if (!last || paused() || document.hidden) last = now;
    const dt = Math.min(.24, (now-last)/1000);
    last = now;
    elapsed += dt;
    if (elapsed >= burst + tail) return reveal();
    frame = requestAnimationFrame(animate);
    if (paused() || document.hidden) return;
    try {
      const w = dialog.clientWidth, h = dialog.clientHeight;
      if (!w || !h) return;
      // Step down the moving layers only after sustained slow frames. The
      // winner, final lighting and text always use their full resolution.
      slowFrames = dt > .05 ? slowFrames+1 : 0;
      if (slowFrames === 5) {
        resolution = Math.max(.5, resolution*.72);
        slowFrames = 0;
      }
      // The flash hides a resolution change. Soft smoke needs far fewer pixels
      // than the moving latch, and the prize is always rendered at native scale.
      const fog = elapsed >= burst;
      const scale = resolution*Math.min(devicePixelRatio, fog ? 1 : 2, Math.sqrt((fog ? 430000 : 1050000)/(w*h)));
      const width = Math.round(w*scale), height = Math.round(h*scale);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.setTransform(width/w,0,0,height/h,0,0);
      while (cues.length && elapsed >= cues[0][0]) {
        const [, sound, options] = cues.shift();
        cue(sound, options);
      }
      drawScene(ctx,w,h,ball,elapsed,show);
      const s = elapsed-burst;
      if (s > -2.25) {
        lights.style.opacity = Math.min(1, (s+2.25)/1.63);
        paint(s);
      }
      if (fog) revealPrize(prize,show,s);
    } catch (error) {
      console.warn('Summon animation unavailable',error);
      reveal();
    }
  }
  shell.append(dialog);
  shell.classList.add('summoning');
  return new Promise(resolve => {
    dialog.onclose = () => {
      cancelAnimationFrame(frame);
      stopSummonAudio();
      shell.classList.remove('summoning');
      dialog.remove();
      resolve(dialog.returnValue || 'keep');
    };
    dialog.oncancel = e => {
      if (award.hidden) {
        e.preventDefault();
        reveal();
      }
    };
    skip.onclick = reveal;
    award.onclick = e => {
      const b = e.target.closest('button');
      if (b) dialog.close(b.value);
    };
    dialog.showModal();
    dialog.classList.toggle('instant', !ctx);
    if (ctx) frame = requestAnimationFrame(animate);
    else reveal();
  });
}
