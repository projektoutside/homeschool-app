import { saveKey } from './save-slot.mjs';
import { cue, readGuide, stopGuideVoice, unlock } from './audio.mjs';
import { ballStyles, productFor } from './catalog.mjs';
import { icon } from './collectibles.mjs';
import { display, pieceArt, shortcuts } from './desk-art.mjs';
import { ballArt } from './desk-shop.mjs';
import { propFor } from './luck.mjs';
import { gymStage } from './run-rules.mjs';
import { productArt } from './products.mjs';
import { propArt } from './prop-art.mjs';

// These are practice controls. They never call the game’s purchase, reward or save actions.
const steps = [
  ['play', 'Welcome, teammate!', 'Tap Play',
    'Hey, teammate! Let’s win points, open packs, and build your dream desk! This practice is free. Tap Play!'],
  ['math', 'Choose your gym', 'Math',
    'Pick the Math Gym. The other gyms are coming soon!'],
  ['leo', 'Meet your first leader', 'Master Leo',
    'That’s Master Leo! Tap his picture to see your map. Free Play lets you practice any skill.'],
  ['path', 'Follow the trail', 'Start level 1',
    'Start at level one. Win six levels, then beat the leader to unlock a new map!'],
  ['sum', 'Your first challenge', '',
    `What’s two plus three? Take your time here. In Level 1, get 4 out of 5 right in ${gymStage(1).seconds} seconds!`],
  ['combo', 'Keep the combo going!', 'Home',
    'Nice work! Fast answers build a combo. In timed games, misses cost seconds. Tap Home to take a break.'],
  ['quests', 'Claim your reward', 'Claim',
    'You earn points for solving problems. Check Quests for today’s goals, then tap Claim to get your prize!'],
  ['ball', 'Summon a pack', 'Try a Poké Ball',
    'Each ball gives one pack. Better balls can give rarer packs! Pick a practice ball for free.'],
  ['prize', 'Your pack is ready!', 'Open Stash',
    'Your pack goes in the Stash. Beat a gym leader for a mystery ball and a box of packs! Tap the chest.'],
  ['stash', 'Pick a pack', 'Open pack',
    'Your unopened packs wait here. Pick one to open it. An empty chest means you’ve opened them all!'],
  ['tear', 'Tear the top', 'Tear open',
    'Slide across the top to tear the wrapper, or tap to open it!'],
  ['flip', 'What’s inside?', 'Flip card',
    'Tap to flip a card. Keep going to see the whole pack!'],
  ['binder', 'Fill your binder', 'Binder',
    'Tap an empty pocket and pick a card. Tap Arrange to move cards. Swipe to turn the page!'],
  ['star', 'Keep your favorites', '★ Star this card',
    'Auto Sell trades new cards for a point each, even first copies. Stars and Binder picks stay safe!'],
  ['dex', 'Find missing cards', 'Explore a set',
    'The Pokédex shows cards by pack. Pick a pack to explore. Dark cards are ones you still need.'],
  ['shop', 'Spend your points', 'Try a Star Lamp',
    'Use points for props and balls. Packs also cost green cash. Sell cards in Binder to earn cash!'],
  ['place', 'Make it yours', 'Save',
    'Drag your new prop around the desk. Tap Save to keep it there and turn on its Luck!'],
  ['luck', 'Props give you Luck!', 'Got it!',
    `Your Pikachu display adds +${display.luck}% Luck on your desk. Other props give different boosts. More Luck helps you find rarer packs!`],
  ['ready', 'You’re ready!', 'Let’s play',
    'Tap your name for your profile. In Settings, change your sound or replay this guide. Ready to play for real?'],
];
const chapters = [['Gym', 'play'], ['Prizes', 'quests'], ['Cards', 'flip'], ['Desk', 'shop']]
  .map(([name, id]) => [name, steps.findIndex(step => step[0] === id)]);
const key = saveKey('guide');
const guide = document.getElementById('guide');
let index = 0, voice = true, dismissed = false, startGame, starterDisplay;
let ball = ballStyles[0];
try {
  const progress = JSON.parse(localStorage.getItem(key));
  if (progress) {
    dismissed = !!progress.dismissed;
    voice = progress.voice !== false;
    ball = ballStyles.find(b => b.id === progress.ball) || ball;
    if (Number.isInteger(progress.index) && steps[progress.index]) index = progress.index;
  }
} catch { /* The practice tour works without storage. */ }

function remember() {
  try { localStorage.setItem(key, JSON.stringify({index, voice, dismissed, ball:ball.id})); } catch { /* Session only. */ }
}

export function guidePrompt(desk) {
  if (dismissed) return;
  desk.insertAdjacentHTML('beforeend', `<div class="guide-invite">
    <button type="button" data-act="guide" aria-haspopup="dialog">
      <span class="campus-master" aria-hidden="true"></span>
      <span>${index ? 'Resume tour' : 'How to play'}${!index && desk.journey?.starterKit && !desk.journey.charms.items.figure.hidden
        ? `<small>Pikachu · +${display.luck}% Luck</small>` : ''}</span> <b aria-hidden="true">›</b>
    </button>
    <button type="button" aria-label="Hide tour. Replay in Settings">×</button>
  </div>`);
  desk.querySelector('.guide-invite button:last-child').onclick = () => {
    dismissed = true;
    remember();
    desk.querySelector('.guide-invite').remove();
  };
}

function shortcut(id) {
  const item = id === display.id ? display : shortcuts.find(item => item.id === id);
  return `<span class="practice-icon" style="aspect-ratio:${item.rect[2]}/${item.rect[3]}">${pieceArt(item, 'guide')}</span>`;
}
const pack = () => productArt(productFor('booster'), ball.boosters[0].sets[0]);
const hero = '<span class="campus-master"></span>';
const charm = id => propArt(propFor(id), 'practice');
const sample = '<span class="sample-card">★<small>Practice</small></span>';

function illustration(id) {
  switch (id) {
    case 'play': return shortcut('play');
    case 'math': return hero + '<b class="sign">Math</b>';
    case 'leo': return hero + '<b class="sign">Master Leo</b>';
    case 'path': return '<span class="trail"><b>1</b><b>2</b><b>3</b><b>…</b><b>7</b></span>';
    case 'combo': return '<span class="combo-example">2× combo!<i></i></span>' + icon('home');
    case 'quests': return shortcut('quests') + '<b class="sign">✓ Goal met</b>';
    case 'prize': return pack() + shortcut('stash');
    case 'stash': return pack();
    case 'tear': return pack() + '<span class="practice-seam">‹ · · · · · · ›</span>';
    case 'flip': return '<img class="practice-back" src="art/card-back.png" alt="">';
    case 'binder': return sample + shortcut('binder');
    case 'star': return sample + '<b class="sign">★ Keep</b>';
    case 'dex': return shortcut('dex') + pack();
    case 'shop': return shortcut('shop') + charm('star');
    case 'luck': return starterDisplay
      ? shortcut(display.id) + '<b class="sign">+' + display.luck + '% Luck</b>'
      : ['sprout','star','robot'].map(charm).join('') + '<b class="sign">✦ Luck</b>';
    case 'ready': return hero + icon('settings');
  }
}
function scene(id, label) {
  if (id === 'ball') return `<div class="practice-balls">${ballStyles.map(b =>
    `<button type="button" data-practice-ball="${b.id}" aria-label="Try ${b.name}">${ballArt(b.id)}</button>`).join('')}</div>`;
  if (id === 'sum') return `<div class="practice-sum"><strong>2 + 3</strong>
    <div>${[4,5,6,7].map(n => `<button type="button" data-answer="${n}">${n}</button>`).join('')}</div></div>`;
  if (id === 'place') return `<div class="practice-desk"><button type="button" data-practice="drag"
    aria-label="Move Star Lamp. Drag, use arrow keys, or tap.">${charm('star')}</button></div>`;
  return `<button type="button" class="practice-picture" data-practice="next" aria-label="${label}">
    <span aria-hidden="true">${illustration(id)}</span></button>`;
}

function lessonText() {
  if (steps[index][0] === 'luck' && !starterDisplay)
    return 'Look for a Luck % on props in the shop. Save them on your desk to help you find rarer packs. Your best three neighbors count!';
  return steps[index][3];
}

function speak() {
  stopGuideVoice();
  if (!voice) return;
  readGuide(steps[index][0], lessonText(), message => {
    guide.querySelector('.guide-message').textContent = message;
  });
}

function render() {
  const [id, title, label] = steps[index];
  const current = chapters.filter(([, first]) => index >= first).length - 1;
  guide.dataset.lesson = id;
  guide.innerHTML = `<header><span>Practice tour</span>
    <button type="button" data-practice="skip">Skip tour</button></header>
    <div class="guide-tabs" role="group" aria-label="Choose a chapter">
      ${chapters.map(([name, first], i) => `<button type="button" data-chapter="${first}"
        aria-pressed="${i === current}">${name}</button>`).join('')}
    </div>
    <div class="guide-meter" style="--done:${100 * (index + 1) / steps.length}%"></div>
    <div class="practice-stage">${scene(id,label)}</div>
    <div class="guide-copy" aria-live="polite" aria-atomic="true">
      <small>Step ${index+1} of ${steps.length} · Free practice</small>
      <h2 tabindex="-1">${title}</h2><p>${lessonText()}</p>
    </div>
    <div class="guide-actions">
      <button type="button" data-practice="back" aria-label="Previous step" ${index ? '' : 'disabled'}>‹</button>
      ${label ? `<button type="button" data-practice="next">${label} ›</button>` :
        '<strong role="status">Tap your answer above</strong>'}
    </div>
    <footer>
      <button type="button" data-practice="voice" aria-pressed="${voice}">Voice ${voice ? 'on' : 'off'}</button>
      <span class="guide-message" role="status"></span>
      <button type="button" data-practice="repeat">↻ Listen</button>
    </footer>`;
  guide.scrollTop = 0;
  if (!guide.open) guide.showModal();
  guide.querySelector('h2').focus({preventScroll:true});
  remember();
  speak();
}

export function showGuide(journey, play) {
  starterDisplay = !!journey.starterKit;
  startGame = play;
  render();
}

function closeGuide(finished) {
  stopGuideVoice();
  if (finished) index = 0;
  dismissed = true;
  remember();
  guide.close();
  guide.replaceChildren();
  document.querySelector('.guide-invite')?.remove();
  if (finished) startGame();
  else document.querySelector('.desk-dock [data-act=settings]')?.focus({preventScroll:true});
}

function advance(choice) {
  const id = steps[index][0];
  if (id === 'ball') ball = ballStyles.find(b => b.id === choice) || ballStyles[0];
  const sound = {ball:'prize', tear:'foil', flip:'card', place:'badge', ready:'level'}[id];
  if (sound) cue(sound, {volume:.48});
  if (index === steps.length - 1) return closeGuide(true);
  index++;
  render();
}

guide.addEventListener('cancel', e => {
  e.preventDefault();
  closeGuide(false);
});
guide.addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button) return;
  const {chapter, answer, practice, practiceBall} = button.dataset;
  unlock();
  if (chapter !== undefined) {
    index = Number(chapter);
    render();
  } else if (answer) {
    if (answer === '5') {
      cue('correct');
      advance();
    } else {
      cue('retry');
      guide.querySelector('.guide-actions strong').textContent = 'Count up from 2. Try again!';
    }
  } else if (practice === 'next' || practiceBall) advance(practiceBall);
  else if (practice === 'skip') closeGuide(false);
  else if (practice === 'back' && index > 0) {
    index--;
    render();
  } else if (practice === 'voice' || practice === 'repeat') {
    voice = practice === 'repeat' || !voice;
    const toggle = guide.querySelector('[data-practice=voice]');
    toggle.setAttribute('aria-pressed', String(voice));
    toggle.textContent = voice ? 'Voice on' : 'Voice off';
    guide.querySelector('.guide-message').textContent = '';
    remember();
    speak();
  } else if (practice === 'drag' && (!button.hasAttribute('data-moved') || e.detail === 0)) {
    position(button, button.offsetLeft < button.parentNode.clientWidth / 2 ? .72 : .25, .55);
  }
});

// The lamp stays inside the practice desk. Tapping or using arrow keys also works.
function position(button, x, y) {
  const desk = button.parentNode;
  const clamp = (n, edge) => 100 * Math.max(edge, Math.min(1-edge, n)) + '%';
  button.style.left = clamp(x, button.offsetWidth / 2 / desk.clientWidth);
  button.style.top = clamp(y, button.offsetHeight / 2 / desk.clientHeight);
}
guide.addEventListener('keydown', e => {
  if (e.target.dataset.practice !== 'drag') return;
  const offset = {ArrowLeft:[-1,0], ArrowRight:[1,0], ArrowUp:[0,-1], ArrowDown:[0,1]}[e.key];
  if (!offset) return;
  e.preventDefault();
  const el = e.target, desk = el.parentNode;
  position(el, el.offsetLeft / desk.clientWidth + offset[0] * .08,
    el.offsetTop / desk.clientHeight + offset[1] * .08);
});
guide.addEventListener('pointerdown', e => {
  const button = e.target.closest('button');
  if (!e.isPrimary || e.button !== 0 || !button) return;
  const drag = button.dataset.practice === 'drag';
  if (!drag && !(button.matches('.practice-picture') && ['tear','binder'].includes(steps[index][0]))) return;
  button.removeAttribute('data-moved');
  button.setPointerCapture(e.pointerId);
  button.onpointermove = event => {
    if (event.pointerId !== e.pointerId) return;
    const dx = Math.abs(event.clientX - e.clientX);
    if (!drag) {
      const slide = Math.max(-72, Math.min(72, event.clientX-e.clientX));
      button.firstElementChild.style.translate = slide + 'px';
      return;
    }
    if (dx + Math.abs(event.clientY - e.clientY) < 4) return;
    button.dataset.moved = 'true';
    const rect = button.parentNode.getBoundingClientRect();
    position(button, (event.clientX-rect.left)/rect.width, (event.clientY-rect.top)/rect.height);
  };
  button.onlostpointercapture = () => {
    button.onpointermove = null;
    if (!drag) button.firstElementChild.style.translate = '';
  };
});
