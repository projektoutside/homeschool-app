import { fingerPlan, mountFingers } from './counting-hands.mjs';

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
  panel.innerHTML = `<div class="guide-instruction" aria-hidden="true">
      <span></span><div class="jump-line"><i></i></div></div>
    <button type="button" class="guide-reset" aria-label="Reset guide" title="Start over">
      <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="2.5">
        <path d="M4 4v6h6M4 10a8.4 8.4 0 1 1 1 7"/></svg></button>`;
  button.closest('main').querySelector('.run-stage, .round-art').append(panel);
  const symbol=panel.querySelector('.guide-instruction span');
  if(plan.type==='hands'){
    symbol.innerHTML=mark(plan.target>plan.start?'up':'down');
    return mountFingers(panel,plan);
  }

  const shell = panel.closest('#shell');
  const space = document.createElement('div');
  space.className = 'lesson-space';
  panel.append(space);
  let frame;
  function render() {
    frame = lessonFrame(plan);
    panel.classList.toggle('counted', frame.done);
    const icon=frame.done?'done':frame.icon||(!frame.action?'tap':'next');
    symbol.innerHTML=mark(icon);
    panel.style.setProperty('--travel',frame.progress*100+'%');
    space.innerHTML=frame.art+(frame.action
      ? `<button type="button" class="lesson-step" aria-label="${frame.action}">${mark(icon)}</button>`
      : `<div class="lesson-result" aria-hidden="true">${mark(icon)}</div>`);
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
      const label = share?'Apple basket':'Count this basket';
      const top = share ? '<div class="basket" role="img" aria-label="' + label + '">'
        : `<button type="button" class="basket" data-group="${i}" aria-label="${label}" aria-pressed="${selected.has(i)}">`;
      return top + `<span class="fruit" aria-hidden="true">${fruit}</span>
        <span class="basket-band" aria-hidden="true"></span>` + (share ? '</div>' : '</button>');
    })}
  </div>`;
}

// Wordless controls keep the work with the player, including after the last tap.
const marks={
  next:'M5 12h14m-6-6 6 6-6 6',back:'M19 12H5m6-6-6 6 6 6',
  done:'M4 12l5 5L20 6', up:'M12 20V4M5 11l7-7 7 7',down:'M12 4v16m-7-7 7 7 7-7',
  share:'M12 3v5m0 0H5v11m7-11h7v11M2 16l3 3 3-3m8 0 3 3 3-3',
  tap:'M9 13V5a2 2 0 0 1 4 0v6l3-1 4 2v5l-3 5H9l-6-8 2-2 4 3M4 5l-2-1M6 2 5 1'
};
const mark=key=>`<svg aria-hidden="true" viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${marks[key]}"/></svg>`;

function groupsFrame(p) {
  const sum=p.selected.size*p.each;
  const all=p.selected.size===p.groups;
  if(p.extra && p.step)return jumpsFrame({start:sum,distance:p.extra,direction:1,step:p.step-1});
  return {done:all && !p.extra, art:baskets(p), amount:sum,
    progress:p.selected.size/p.groups, action:all && p.extra?'Add the extra blocks':''};
}

function shareFrame(p) {
  const left=(p.each-p.step)*p.groups;
  const total=p.each*p.groups;
  const tray=total<=24 ? `<div class="apple-pile" aria-hidden="true"
    style="--pile:${total>12?Math.ceil(total/2):total};--lines:${total>12?2:1}">
    ${'<i class="apple"></i>'.repeat(left)}</div>` : '';
  return {done:!left,art:tray+baskets(p),amount:p.step,progress:p.step/p.each,
    icon:'share',action:left?'Share apples equally':''};
}

// Each column contains at most nine units, rods, flats or stacks. Empty slots
// and the gap after the fifth block make regrouping visible without numerals.
function blocks(value,largest) {
  const places=[1000,100,10,1].filter(place=>place<=largest||place===1);
  return `<div class="place-blocks" aria-hidden="true">${places.map(place=>{
    const digit=Math.floor(value/place)%10;
    return `<div class="blocks-${place}">${repeat(10,i=>'<i'+(i<digit?' class="lit"':'')+'></i>')}</div>`;
  }).join('')}</div>`;
}
function jumpsFrame({start,distance,direction,step,missing}) {
  const left=distance-step;
  const current=start+direction*step;
  const increment=left>=1000?1000:left>=100?100:left>=10?10:1;
  const largest=Math.max(start,start+direction*distance);
  return {done:!left,increment,amount:missing?step:current,progress:distance?step/distance:1,
    art:blocks(missing?step:current,largest),icon:direction>0?'next':'back',
    action:left?(direction>0?'Add the next block':'Take away the next block'):''};
}

function partsFrame({first,second,total,step}) {
  const shaded=first+second;
  const done=step===shaded;
  return {done,amount:step,progress:step/shaded,
    art:`<div class="parts-board" style="--pieces:${total>12?total/2:total}">${repeat(total,i=>
      `<i class="${i<first?'first':i<shaded?'second':''}">${i<step?mark('done'):''}</i>`)}</div>`,
    action:done?'':'Count the next piece'};
}

function patternFrame({sequence,step}) {
  const jump=sequence[1]-sequence[0];
  const done=step===sequence.length;
  const current=sequence[0]+jump*step;
  return {done,amount:current,progress:step/sequence.length,
    art:blocks(current,sequence[0]+jump*sequence.length),action:done?'':'Repeat the pattern'};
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
