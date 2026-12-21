import { cardById, escapeText, setById } from './library.mjs';
import { cardFace } from './collectibles.mjs';

export function caseBounds(play, jobs, width, height, mat, titleLength) {
  const gap = Math.max(7, height * .018);
  const minTop = jobs.y + jobs.h / 2 + gap;
  const caption = titleLength > 22 ? 28 : titleLength && height < 540 ? 12 : 0;
  const bottom = Math.min(height * (mat ? .556 : .728), play.y - play.h / 2 - gap - caption);
  const h = Math.min(395, width * .60, height * .33, Math.max(60, bottom - minTop));
  return { top: bottom - h, bottom, w: h * 220 / 324 };
}

// Keep saved coordinates intact when the room changes shape.
export function makeRoom(box, frame, width) {
  const gap = Math.min(10, width * .018);
  if (box.y + box.h / 2 < frame.top || box.y - box.h / 2 > frame.bottom) return;
  const side = (width - frame.w) / 2 - gap;
  if (box.w > side - 4) {
    box.h *= (side - 4) / box.w;
    box.w = side - 4;
  }
  if (box.x <= width / 2) box.x = Math.min(box.x, side - box.w / 2);
  else box.x = Math.max(box.x, width - side + box.w / 2);
}

// Keep the hit area still. Only the glass and the light reflected in it tilt.
export function lightCase(button) {
  const glass = button.querySelector('.case-glass');
  button.onpointermove = e => {
    const r = button.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width;
    const y = (e.clientY - r.top) / r.height;
    glass.style.setProperty('--yaw', (x - .5) * 18 + 'deg');
    glass.style.setProperty('--pitch', (.5 - y) * 13 + 'deg');
    glass.style.setProperty('--light', (1 - x) * 100 + '%');
  };
  button.onpointerleave = button.onpointercancel = () => glass.removeAttribute('style');
}

export function trophyCase(s, visit = null) {
  const card = cardById[s.settings.trophyCard];
  const label = card ? 'Enlarge display card · ' + card.name : 'Choose a display card';
  const trigger = `<button type="button" class="desk-trophy" data-act="${card ? 'enlarge-trophy' : 'show-trophy'}" aria-haspopup="dialog"
    aria-label="${escapeText(label)}" title="${escapeText(label)}">`;
  return `${visit ? '<div class="desk-trophy">' : trigger}
    <span class="case-pool" aria-hidden="true"></span>
    <span class="case-glass" aria-hidden="true">
    <span class="case-glow"><i></i><i></i></span>
    <span class="case-slot" aria-hidden="true">${card ? cardFace(card, true, false, {catalogOnly:!!visit, holo:!visit && s.owned[card.id]?.holo}) :
      `<svg viewBox="0 0 120 140" stroke-linejoin="round">
        <defs>
          <linearGradient id="cup" x2="1" y2=".2">
            <stop stop-color="#ab4305"/><stop offset=".16" stop-color="#ff9d02"/>
            <stop offset=".31" stop-color="#fffed1"/><stop offset=".42" stop-color="#ffdb48"/>
            <stop offset=".72" stop-color="#f59006"/><stop offset="1" stop-color="#9f2605"/>
          </linearGradient>
          <linearGradient id="lip" x2="0" y2="1">
            <stop stop-color="#fffcd7"/><stop offset=".45" stop-color="#ffcf41"/>
            <stop offset=".83" stop-color="#9f4108"/><stop offset="1" stop-color="#ffb11e"/>
          </linearGradient>
        </defs>
        <path d="M35 35H10q1 38 35 39m40-39h25q-1 38-35 39" fill="none" stroke="url(#lip)" stroke-width="8"/>
        <g stroke="#ffe894" stroke-width="1.3">
          <path d="M53 79q4 25-16 28h46Q63 104 67 79" fill="url(#cup)"/>
          <path d="M25 25h70Q94 83 60 89Q26 83 25 25Z" fill="url(#cup)"/>
          <rect x="22" y="19" width="76" height="9" rx="4" fill="url(#lip)"/>
          <path d="M36 105h48l7 10H29Z" fill="url(#cup)"/>
          <rect x="25" y="114" width="70" height="7" rx="3" fill="url(#lip)"/>
        </g>
        <path d="M60 33 67 46 82 48 71 59 74 74 60 67 46 74 49 59 38 48 53 46Z" stroke="#fff5a7" stroke-width="2" fill="#a0420b"/>
        <path d="M60 47v15M53 54h14" stroke="white" stroke-width="5" stroke-linecap="round"/>
        <path fill="white" d="m30 6 2 13 10 2-10 2-2 12-2-12-11-2 11-2zm60 76 2 10 8 2-8 2-2 10-2-10-8-2 8-2z"/>
      </svg>`}</span>
    <span class="case-plaque">${card ? escapeText(card.name) : visit ? 'Trophy case' : 'Add card'}</span></span>
    ${card ? visit ? '<span class="case-value">' + escapeText(visit) + '</span>' : '<span class="case-value" data-trophy-value>…</span>' : ''}
  ${visit ? '</div>' : '</button>'}`;
}

export function trophyView(card, holo) {
  return `<section class="trophy-view">
    <header><h2>${escapeText(card.name)}</h2><strong data-trophy-value>…</strong></header>
    <div class="card-lightbox">${cardFace(card, true, false, {holo})}</div>
  </section>`;
}

export function trophyPicker(root, s) {
  const current = s.settings.trophyCard;
  const ids = Object.keys(s.owned).filter(id => cardById[id] && s.owned[id].count > 0).reverse();
  if (ids.includes(current)) {
    ids.splice(ids.indexOf(current), 1);
    ids.unshift(current);
  }
  root.innerHTML = `<h2>Choose a card</h2>
    <input type="search" aria-label="Find an owned card" placeholder="Name, set or number" autocomplete="off">
    <div class="case-choices" role="group" aria-label="Your cards"></div>
    ${current ? '<button type="button" data-act="display-card">Clear display</button>' : ''}`;
  const grid = root.querySelector('.case-choices');
  const search = root.querySelector('input');
  let matches, offset;
  function append() {
    const batch = matches.slice(offset, offset + 24);
    offset += batch.length;
    grid.insertAdjacentHTML('beforeend', batch.map(id => {
      const card = cardById[id];
      const detail = escapeText(setById[card.series].name + ' #' + card.num);
      const name = escapeText(card.name);
      return `<button type="button" data-act="display-card" data-card="${escapeText(id)}"
        aria-label="${name} · ${detail}" aria-pressed="${current === id}">
        ${cardFace(card, false, false, {holo:s.owned[card.id]?.holo})}<b>${name}</b><small>${detail}</small></button>`;
    }).join(''));
    if (offset < matches.length) {
      grid.insertAdjacentHTML('beforeend', '<button class="case-more" type="button">Show more cards</button>');
      grid.lastElementChild.onclick = e => {
        const previous = e.currentTarget.previousElementSibling;
        e.currentTarget.remove();
        append();
        previous.nextElementSibling.focus({preventScroll:true});
      };
    }
  }
  function filter() {
    const query = search.value.trim().toLowerCase();
    matches = !query ? ids : ids.filter(id => {
      const c = cardById[id];
      return (c.name + ' ' + setById[c.series].name + ' #' + c.num).toLowerCase().includes(query);
    });
    offset = 0;
    grid.innerHTML = matches.length ? '' : '<p>No matching cards.</p>';
    grid.scrollTop = 0;
    append();
  }
  search.oninput = filter;
  filter();
}
