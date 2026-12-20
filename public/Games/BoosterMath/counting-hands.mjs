import { paintHands } from './hand-art.mjs';

// Touch targets go from left to right. Raise the index and middle fingers first.
const order = [3, 2, 1, 0, 4, 6, 7, 8, 9, 5];
const names = ['little finger', 'ring finger', 'middle finger', 'index finger', 'thumb'];

export function fingerPlan(kind, start, steps) {
  if (!['add', 'sub'].includes(kind) || !Number.isInteger(start) || !Number.isInteger(steps) ||
      start < 0 || start > 10 || steps < 0) return null;
  const target = start + (kind === 'add' ? steps : -steps);
  if (target < 0 || target > 10) return null;
  const initial = Array(10).fill(false);
  for (const i of order.slice(0, start)) initial[i] = true;
  return {start, target, initial, up: initial.slice()};
}

export function fingerMove(plan, i) {
  const {initial, up, start, target} = plan;
  if (!Number.isInteger(i) || i < 0 || i >= up.length) return '';
  if (up[i] !== initial[i]) return 'undo';
  if (up.filter(Boolean).length === target) return '';
  return (target > start && !up[i]) || (target < start && up[i]) ? 'count' : '';
}

export function mountFingers(panel, plan) {
  panel.insertAdjacentHTML('beforeend', `<div class="hand-space"><div class="hand-pad">
      <canvas width="1040" height="576" aria-hidden="true"></canvas>
      ${plan.up.map((_, i) => `<button type="button" class="digit" data-digit="${i}" style="--slot:${i}"></button>`).join('')}
    </div><div class="finger-progress" aria-hidden="true">${'<i></i>'.repeat(Math.abs(plan.target-plan.start))}</div></div>`);
  const shell = panel.closest('#shell');
  const fingers = [...panel.querySelectorAll('.digit')];
  const steps = panel.querySelectorAll('.finger-progress i');
  const canvas = panel.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  ctx.scale(2, 2);
  let pose = plan.up.map(Number);
  let frame;
  function refresh(animate) {
    const count = plan.up.filter(Boolean).length;
    const left = Math.abs(plan.target - count);
    const adding = plan.target > plan.start;
    const noun = left === 1 ? 'finger' : 'fingers';
    const instruction = plan.missing
      ? left ? 'Count up to ' + plan.target : 'You added ' + (count - plan.start) + '!'
      : !left ? 'Pick your answer!' : 'Tap ' + left + ' ' + noun + (adding ? ' up' : ' down');
    panel.classList.toggle('counted', !left);
    steps.forEach((step,i) => step.classList.toggle('filled', i < steps.length - left));
    panel.querySelector('b').textContent = count + ' up';
    panel.querySelector('strong').textContent = instruction;
    const moves = fingers.map((el, i) => {
      const move = fingerMove(plan, i);
      const side = i < 5 ? 'Left' : 'Right';
      const name = names[i < 5 ? i : 9 - i];
      el.setAttribute('aria-label', side + ' ' + name + (plan.up[i] ? ' up' : ' down') +
        (move === 'undo' ? ', undo' : move ? adding ? ', lift' : ', fold' : ''));
      el.setAttribute('aria-pressed', plan.up[i]);
      el.disabled = !move;
      return move;
    });
    cancelAnimationFrame(frame);
    const reduced = shell.dataset.motion === 'reduced' || shell.dataset.quality === 'light' ||
      (shell.dataset.motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches);
    const from = pose, startTime = performance.now();
    function draw(now) {
      if (!panel.isConnected) return;
      const t = !animate || reduced ? 1 : Math.min(1, Math.max(0, (now - startTime) / 265));
      const ease = t * t * (3 - 2 * t);
      pose = from.map((p,i) => p + (Number(plan.up[i]) - p) * ease);
      paintHands(ctx, pose, moves);
      if (t < 1) frame = requestAnimationFrame(draw);
    }
    draw(startTime);
  }
  panel.onclick = e => {
    if (shell.classList.contains('host-paused') || shell.getAttribute('aria-busy') === 'true') return;
    const finger = e.target.closest('.digit');
    if (finger && !finger.disabled) {
      const i = Number(finger.dataset.digit);
      plan.up[i] = !plan.up[i];
    } else if (e.target.closest('.guide-reset')) {
      plan.up = plan.initial.slice();
    } else return;
    refresh(true);
  };
  refresh(false);
}
