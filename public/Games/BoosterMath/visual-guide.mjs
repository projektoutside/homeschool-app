import { fingerPlan, mountFingers } from './counting-hands.mjs';
import { fraction } from './math.mjs';

// The lesson generator stores equal groups for both × and ÷. The timed board
// already has the two original operands. Keep the same order as the question.
export function guideNumbers({kind, model, depth}) {
  if (kind === 'mul') return [model.length, model[0]];
  if (kind === 'div') return [model.length * model[0], model.length];
  if (kind === 'sub') return [model[0], Math.abs(model[1])];
  if (kind === 'fraction' && depth >= 3) return [...model, 2];
  return model;
}

export function guideButton(kind, numbers, token) {
  return `<button type="button" class="guide-toggle link" data-act="model"
    data-guide="${kind}/${token}" data-numbers="${numbers.join(',')}" aria-expanded="false">
    <svg viewBox="0 0 28 28" aria-hidden="true" fill="#ffd374" stroke="#fff1bd" stroke-width="1.5">
      <path d="M10 19C10 16 5 15 5 10a9 9 0 0 1 18 0c0 5-5 6-5 9Z"/>
      <path d="m10 9 4 4 4-4m-4 4v6" fill="none" stroke="#a15016"/>
      <path d="M10 22h8m-6 3h4" stroke-linecap="round" stroke-width="2.5"/>
    </svg><span>Visual guide</span></button>`;
}

// The practice state belongs to this question only. It never enters the save
// and finishing a diagram never submits an answer.
export function makeGuide(kind, numbers) {
  const [a, b, c, scale] = numbers;
  const missing = kind === 'missing';
  const fingers = missing ? fingerPlan('add', a, b-a) : fingerPlan(kind, a, b);
  if (fingers) return {type:'hands', missing, ...fingers};
  if (kind === 'mul' || kind === 'multi')
    return {type:'groups', groups:a, each:b, extra:c, selected:new Set(), step:0};
  if (kind === 'div') return {type:'share', groups:b, each:a/b, step:0};
  if (kind === 'pattern') return {type:'pattern', sequence:numbers, step:0};
  if (kind === 'fraction')
    return {type:'parts', first:a, second:c ? b : 0, total:c || b, scale, step:0};
  return {type:'jumps', start:a, distance:missing ? b-a : b,
    missing, direction:kind === 'sub' ? -1 : 1, step:0};
}

export function toggleGuide(button, current) {
  if (current) {
    button.setAttribute('aria-expanded', 'false');
    button.querySelector('span').textContent = 'Visual guide';
    button.closest('main').querySelector('.visual-guide')?.remove();
    return null;
  }
  const {guide, numbers} = button.dataset;
  const plan = makeGuide(guide.split('/')[0], numbers.split(',').map(Number));
  plan.token = guide;
  mountGuide(button, plan);
  return plan;
}

export function mountGuide(button, plan) {
  button.setAttribute('aria-expanded', 'true');
  button.querySelector('span').textContent = 'Hide guide';
  const panel = document.createElement('section');
  panel.className = 'visual-guide';
  panel.dataset.lesson = plan.type;
  panel.setAttribute('aria-label', 'Visual guide');
  panel.innerHTML = `<div class="guide-instruction" role="status" aria-atomic="true">
      <b></b><strong></strong></div>
    <button type="button" class="guide-reset" aria-label="Reset guide" title="Start over">
      <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5">
        <path d="M4 4v6h6M4 10a8.4 8.4 0 1 1 1 7"/></svg></button>`;
  const board = button.closest('.run-board');
  if (board) board.querySelector('.problem').before(panel);
  else button.closest('main').querySelector('.round-art').append(panel);
  if (plan.type === 'hands') return mountFingers(panel, plan);

  const shell = panel.closest('#shell');
  const space = document.createElement('div');
  space.className = 'lesson-space';
  panel.append(space);
  let frame;
  function render() {
    frame = lessonFrame(plan);
    panel.classList.toggle('counted', frame.done);
    panel.querySelector('b').textContent = frame.count;
    panel.querySelector('strong').textContent = frame.instruction;
    space.innerHTML = frame.art + (frame.action
      ? `<button type="button" class="lesson-step">${frame.action}</button>`
      : `<div class="lesson-result">${frame.caption}</div>`);
  }
  panel.onclick = event => {
    if (shell.classList.contains('host-paused') || shell.getAttribute('aria-busy') === 'true') return;
    const target = event.target.closest('button');
    if (!target) return;
    const retainFocus = target.matches(':focus-visible');
    if (target.matches('.guide-reset')) {
      plan.step = 0;
      plan.selected?.clear();
    } else if (target.matches('[data-group]')) {
      const index = Number(target.dataset.group);
      if (plan.selected.has(index)) plan.selected.delete(index);
      else plan.selected.add(index);
      plan.step = 0;
    } else if (target.matches('.lesson-step') && frame.action) {
      plan.step += frame.increment ?? 1;
    } else return;
    render();
    if (retainFocus) {
      const next = target.matches('[data-group]') ? space.querySelector('[data-group="' + target.dataset.group + '"]')
        : target.matches('.lesson-step') ? space.querySelector('.lesson-step') : null;
      (next || panel.querySelector('.guide-reset')).focus({preventScroll:true});
    }
  };
  render();
}

const repeat = (n, render) => Array.from({length:n}, (_, i) => render(i)).join('');
const plural = (n, noun) => n + ' ' + noun + (n === 1 ? '' : 's');

function baskets(plan) {
  const {groups, each, selected, step} = plan;
  const share = plan.type === 'share';
  const cols = Math.min(5, Math.ceil(Math.sqrt(groups)));
  const rows = Math.ceil(groups / cols);
  // Prefer complete rows, with at most five apples per row for skip counting.
  const items = [2,3,4,5].find(n => n*n >= each && each % n === 0)
    ?? Math.ceil(Math.sqrt(each));
  const down = Math.ceil(each/items);
  const amount = share ? step : each;
  const fruit = '<i class="apple"></i>'.repeat(amount);
  return `<div class="orchard" style="--groups:${groups};--normal-cols:${cols};--normal-rows:${rows};--across:${items};--down:${down}">
    ${repeat(groups, i => {
      const label = 'Basket ' + (i+1) + ', ' + plural(amount, 'apple');
      const top = share ? '<div class="basket" role="img" aria-label="' + label + '">'
        : `<button type="button" class="basket" data-group="${i}" aria-label="${label}" aria-pressed="${selected.has(i)}">`;
      return top + `<span class="fruit" aria-hidden="true">${fruit}</span>
        <span class="basket-band" aria-hidden="true">${amount}</span>` + (share ? '</div>' : '</button>');
    })}
  </div>`;
}

function groupsFrame(p) {
  const n = p.selected.size;
  const sum = n * p.each;
  const all = n === p.groups;
  if (p.extra && p.step) return jumpsFrame({start:sum, distance:p.extra, direction:1, step:p.step-1});
  const done = all && !p.extra;
  return {done, count:sum + ' total', art:baskets(p),
    instruction:done ? 'Pick your answer!' : all ? 'Now add ' + p.extra : 'Tap each group of ' + p.each,
    action:all && p.extra ? 'Start at ' + sum : '',
    caption:n === 0 ? plural(p.groups,'basket') + ' · ' + plural(p.each,'apple') + ' each'
      : n === 1 ? '1 × ' + p.each + ' = ' + sum : (sum-p.each) + ' + ' + p.each + ' = ' + sum};
}

function shareFrame(p) {
  const left = (p.each - p.step) * p.groups;
  const total = p.each * p.groups;
  // The tray empties by exactly one row of shares per tap. For big tables
  // keep the written count instead of shrinking individual apples to dots.
  const tray = total <= 24 ? `<div class="apple-pile" aria-hidden="true"
    style="--pile:${total > 12 ? Math.ceil(total/2) : total};--lines:${total > 12 ? 2 : 1}">
    ${'<i class="apple"></i>'.repeat(left)}${left ? '' : '✓ All shared!'}</div>` : '';
  return {done:left === 0, art:tray+baskets(p), count:left + ' left',
    instruction:left ? 'Share into ' + plural(p.groups,'basket') : p.step + ' in each basket!',
    action:left ? 'Give 1 to each basket' : '', caption:'Pick your answer!'};
}

// Large sums use jumps by place value instead of drawing thousands of objects.
function jumpsFrame({start, distance, direction, step, missing}) {
  const left = distance-step;
  const current = start + direction*step;
  const increment = left >= 1000 ? 1000 : left >= 100 ? 100 : left >= 10 ? 10 : 1;
  const forward = direction > 0;
  const symbol = forward ? '+' : '−';
  const track = distance ? step/distance : 1;
  const tick = distance > 0 && distance <= 10 ? 100/distance : 0;
  return {done:!left, increment, count:missing ? step + ' added' : current + ' now',
    instruction:!left ? 'Pick your answer!' : missing ? 'Count up to ' + (start+distance)
      : (forward ? 'Add ' : 'Take away ') + left,
    art:`<div class="jump-board">
      <div>${start} ${symbol} ${step} = <em>${current}</em></div>
      <div class="jump-line ${forward ? '' : 'backwards'}" style="--travel:${track*100}%;--tick:${tick || 100}%"><i></i></div>
    </div>`,
    action:left ? (forward ? 'Jump forward ' : 'Jump back ') + increment : '',
    caption:missing ? start + ' + ' + step + ' = ' + current : current + ' is where you landed!'};
}

function partsFrame(p) {
  const {first, second, total, step, scale} = p;
  const shaded = first+second;
  const answer = fraction(shaded,total);
  const raw = shaded + '/' + total;
  const counted = step + '/' + total;
  const done = step === shaded;
  return {done, count:counted,
    instruction:done ? 'Pick your answer!' : scale && !step ? first/scale + '/' + total/scale + ' = ' + first + '/' + total : 'Count the colored parts',
    art:`<div class="parts-board" style="--pieces:${total > 12 ? total/2 : total}">${repeat(total, i =>
      `<i class="${i < first ? 'first' : i < shaded ? 'second' : ''}">${i < step ? '✓' : ''}</i>`)}</div>`,
    action:done ? '' : 'Count one part', caption:raw === answer ? raw : raw + ' = ' + answer};
}

function patternFrame({sequence, step}) {
  const jump = sequence[1]-sequence[0];
  const done = step === sequence.length;
  const current = sequence[0]+jump*step;
  return {done, count:current + ' now', instruction:done ? 'Pick your answer!' : 'Jump by ' + jump,
    art:`<div class="pattern-board">${repeat(sequence.length+1, i =>
      `<i class="${i === step ? 'here' : ''}">${sequence[i] ?? (done ? current : '?')}</i>`)}</div>`,
    action:done ? '' : 'Add ' + jump, caption:current-jump + ' + ' + jump + ' = ' + current};
}

export function lessonFrame(plan) {
  switch (plan.type) {
    case 'groups': return groupsFrame(plan);
    case 'share': return shareFrame(plan);
    case 'jumps': return jumpsFrame(plan);
    case 'parts': return partsFrame(plan);
    case 'pattern': return patternFrame(plan);
  }
}
