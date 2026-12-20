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

export function handButton(kind, start, steps, token) {
  if (!fingerPlan(kind, start, steps)) return '';
  return `<button type="button" class="hand-toggle link" data-act="model" data-hands="${token}"
    data-kind="${kind}" data-start="${start}" data-steps="${steps}" aria-expanded="false">
    <svg viewBox="0 0 28 28" aria-hidden="true"><path fill="#ffcb78" stroke="#ffeda9" stroke-width="1.4" d="M8 15 6 5Q6 2 9 4L11 12 11 3Q12 0 14 2L15 12 17 3Q19 1 20 4L19 13 22 7Q25 5 25 9L23 19Q21 27 14 26Q10 26 7 22L2 15Q2 12 5 13Z"/><path fill="none" stroke="#b25828" stroke-linecap="round" stroke-width="1.6" d="M9 16Q16 14 17 21"/></svg>
    <span>Count on fingers</span></button>`;
}

export function toggleHands(button, current) {
  if (current) {
    button.setAttribute('aria-expanded', 'false');
    button.querySelector('span').textContent = 'Count on fingers';
    button.closest('main').querySelector('.hand-guide')?.remove();
    return null;
  }
  const {kind, start, steps, hands} = button.dataset;
  const plan = fingerPlan(kind, Number(start), Number(steps));
  if (!plan) return null;
  plan.token = hands;
  mountHands(button, plan);
  return plan;
}

// Keep practice entirely outside the save, timer, energy and answer handlers.
export function mountHands(button, plan) {
  button.setAttribute('aria-expanded', 'true');
  button.querySelector('span').textContent = 'Hide hands';
  const panel = document.createElement('section');
  panel.className = 'hand-guide';
  panel.setAttribute('aria-label', 'Count on fingers');
  panel.innerHTML = `<div class="hand-instruction" role="status" aria-atomic="true">
      <b></b><strong></strong></div>
    <button type="button" class="hand-reset" aria-label="Reset fingers" title="Reset fingers">
      <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5">
        <path d="M4 4v6h6M4 10a8.4 8.4 0 1 1 1 7"/></svg></button>
    <div class="hand-space"><div class="hand-pad">
      <canvas width="1040" height="576" aria-hidden="true"></canvas>
      ${plan.up.map((_, i) => `<button type="button" class="digit" data-digit="${i}" style="--slot:${i}"></button>`).join('')}
    </div><div class="finger-progress" aria-hidden="true">${'<i></i>'.repeat(Math.abs(plan.target-plan.start))}</div></div>`;
  const board = button.closest('.run-board');
  if (board) board.querySelector('.problem').before(panel);
  else button.closest('main').querySelector('.round-art').append(panel);

  const shell = button.closest('#shell');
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
    const instruction = !left ? 'Pick your answer!' : 'Tap ' + left + ' ' + noun + (adding ? ' up' : ' down');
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
    } else if (e.target.closest('.hand-reset')) {
      plan.up = plan.initial.slice();
    } else return;
    refresh(true);
  };
  refresh(false);
}
