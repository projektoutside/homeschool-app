import { productArt } from './products.mjs';
import { cards, series, rarities, cardById } from './catalog.mjs';

const paths = {
  home: 'M3 11 12 3l9 8v10h-6v-7H9v7H3z',
  packs: 'M5 2h14v20H5zM5 5h14M5 19h14M12 8l3 4-3 4-3-4z',
  collection:
    'M3 3h18v18H3zM7 3v18M14 7l1.6 3.4L19 12l-3.4 1.6L14 17l-1.6-3.4L9 12l3.4-1.6z',
  map: 'm2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17m6-14v17',
  quests:
    'M7 3h10v6a5 5 0 0 1-10 0zM7 6H3q0 7 6 7m8-7h4q0 7-6 7m-3 2v4m-5 2h10',
  settings:
    'M3 6h5m5 0h8M3 18h9m5 0h4M3 12h1m5 0h12M13 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M9 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0m8 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  gem: 'M2 9l5-6h10l5 6-10 12zM2 9h20M8 9l4-6 4 6-4 12z',
  streak: 'M14 2 4 14h7l-1 8 10-13h-7z',
  play: 'M6 3v18l15-9z',
  star: 'M12 1l3.2 7.2L23 9l-5.8 5.3 1.6 7.7-6.8-4-6.8 4 1.6-7.7L1 9l7.8-.8z',
  practice: 'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1zM12 6v14',
  ember: 'M12 2q1 6-3 9L7 7Q0 17 12 22q10-1 7-12l-2 3Q18 5 12 2Z',
  violet: 'M12 1 4 9l8 14 8-14zM4 9h16M12 1v22',
  storm: 'M14 2 4 14h7l-1 8 10-13h-7z',
  ocean: 'M12 2Q5 11 5 15a7 7 0 0 0 14 0q0-4-7-13zM9 15q0 3 3 3',
  forest: 'M21 3Q1 2 5 18 22 22 21 3ZM3 21l12-12',
  cosmic: 'M12 1Q11 11 1 12q10 1 11 11 1-10 11-11Q13 11 12 1Z',
};
export function icon(id) {
  return `<svg class="symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[id]}"/></svg>`;
}
export const setCards = (set) => cards.filter((c) => c.series === set.id);
export const featured = (set) => setCards(set).at(-1);
const number = (n) => String(n).padStart(3, '0');
const finishes = ['Satin', 'Silver', 'Holo', 'Prism', 'Gold'];
export function cardFace(c, big = false) {
  const tier = rarities.indexOf(c.rarity);
  const set = series.find((x) => x.id === c.series);
  return `<div class="card-face ${big ? 'big' : ''}" data-series="${set.id}" data-tier="${tier}">
    <img src="${c.art}" alt="" loading="${big ? 'eager' : 'lazy'}" draggable="false">
    <div class="card-foil"></div>
    <div class="card-stamp">${icon(set.id)}<span>${c.element}</span></div>
    <div class="card-info">
      <strong>${c.name}</strong>
      <div class="card-rarity"><span>${c.rarity}</span><span class="stars" aria-hidden="true">${'✦'.repeat(tier + 1)}</span></div>
      <div class="card-print"><span>${set.name} · ${finishes[tier]}</span><b>${number(c.number)}/${number(cards.length)}</b></div>
    </div>
  </div>`;
}

export function packImage(set, klass = '', product) {
  if (product)
    return `<div class="pack collector-foil ${klass}" data-series="${set.id}" role="img" aria-label="${set.name} · 10 cards"><div class="wrapper">${productArt(product, set.id)}</div><div class="seam"></div></div>`;
  return `<div class="pack ${klass}" data-series="${set.id}" role="img" aria-label="${set.name} sealed booster">
    <div class="wrapper"><img src="${featured(set).art}" alt="" draggable="false">
      <b>Booster <i>Math</i></b>
      <strong>${set.name}</strong><small>5 CARDS</small>
    </div><div class="seam"></div>
  </div>`;
}

export function setStrip(set, s, compact = false) {
  const list = setCards(set);
  const count = list.filter((c) => s.owned[c.id]).length;
  return `<div class="set-strip" data-series="${set.id}">
    <span>${icon(set.id)} ${compact ? set.element : count === list.length ? 'Set complete' : set.element + ' set'} <strong>${count}/${list.length}</strong></span>
    <div class="pockets" aria-hidden="true">${list.map((c) => `<i class="${s.owned[c.id] ? 'filled' : ''}"></i>`).join('')}</div>
  </div>`;
}

export function showcase(s) {
  const favorites = s.favorites
    .map((id) => cardById[id])
    .filter(Boolean)
    .reverse();
  const covers = [series[s.avatar], series[3], series[1], ...series].map(
    featured,
  );
  const [center, left, right] = [...new Set([...favorites, ...covers])];
  return `<div class="showcase" data-tilt aria-hidden="true">
    <div class="orbit"></div>
    ${[left, right, center].map((c) => cardFace(c, true)).join('')}
    <div class="glints"></div>
  </div>`;
}

export function revealTrack(v) {
  return `<div class="reveal-track" aria-hidden="true">${v.items
    .map(
      (_, i) =>
        `<i class="${i < v.index || (i === v.index && v.flipped) ? 'seen' : i === v.index ? 'next' : ''}"></i>`,
    )
    .join('')}</div>`;
}
