import {
  cardById,
  setById,
  collected,
  escapeText,
  photoIds,
} from './library.mjs';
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
const schemes = [
  ['#ffdf75', '#ff622c', '#6b113b'],
  ['#8dfffc', '#028cef', '#29147e'],
  ['#f8e1ff', '#fa49ab', '#5710ae'],
  ['#a4ffdb', '#0fa295', '#092e6a'],
  ['#feffe5', '#cb99ff', '#4134b6'],
  ['#fffac8', '#ffb519', '#a14524'],
];
function theme(set, offset = 0) {
  const hash = [...set.id].reduce(
    (n, k) => ((n * 13) % 131) + k.charCodeAt(0),
    0,
  );
  const [foil, hot, ink] = schemes[(hash + offset) % schemes.length];
  return '--foil:' + foil + ';--hot:' + hot + ';--ink:' + ink;
}
const prism = `<svg viewBox="0 0 200 200" class="prism" aria-hidden="true" fill="none">
<g stroke="currentColor"><circle cx="100" cy="100" r="84" stroke-width=".7"/><circle cx="100" cy="100" r="90" stroke-dasharray="1 5.28" stroke-width="5"/>
<path d="M100 9 179 145 21 145Z M100 191 21 55 179 55Z" opacity=".65"/>
<path fill="var(--ink)" d="m100 23 18 43 48-4-30 38 30 38-48-4-18 43-18-43-48 4 30-38-30-38 48 4Z"/></g>
<path fill="var(--hot)" stroke="white" stroke-width="2" d="M100 23 148 100 100 177 52 100Z"/>
<path fill="#fff" d="M100 23 52 100 86 78Z M100 23 114 78 148 100Z M86 78H114L100 52Z"/>
<path fill="currentColor" d="M52 100 86 78 100 100Z M148 100 114 78 100 100Z M86 122 100 177 114 122Z"/>
<path fill="var(--ink)" d="M52 100H100L86 122Z M148 100 100 100 114 122Z M86 78H114L100 100Z"/>
<path stroke="white" stroke-width=".9" d="M100 23 86 78 100 100 114 78Z M52 100 86 122 100 100 114 122 148 100Z M86 122 100 177 114 122Z"/>
<path fill="white" d="M100 70Q103 97 128 100Q103 103 100 130Q97 103 72 100Q97 97 100 70 M41 106Q43 120 55 122Q43 124 41 138Q39 124 27 122Q39 120 41 106 M150 42Q152 62 173 64Q152 66 150 86Q148 66 129 64Q148 62 150 42"/></svg>`;
export function cardFace(c, big = false) {
  const set = setById[c.series];
  const variant = [...c.num].reduce((n, k) => n + k.charCodeAt(0), 0);
  return `<div class="card-face ${big ? 'big' : ''}" style="${theme(set, variant)}">
    <div class="sleeve"><b>${escapeText(set.code.toUpperCase())} · ${set.lang === 'ja' ? 'JP' : set.lang.toUpperCase()}</b>${prism}<strong>#${escapeText(c.num)}</strong><small>${escapeText(set.name)}</small></div>
    ${photoIds.has(c.id) ? '<local-photo data-id="' + escapeText(c.id) + '" data-label="' + escapeText(set.name + ' #' + c.num) + '"></local-photo>' : ''}
    <div class="card-foil"></div></div>`;
}
export function packImage(set, klass = '', product) {
  const size = product ? 10 : 5;
  const cover = 'pack:' + set.id;
  const label = escapeText(set.name);
  return `<div class="pack ${klass}" style="${theme(set)}" role="img" aria-label="${escapeText(set.name)} · ${size} cards">
   <div class="wrapper"><b>BOOSTER MATH</b>${prism}<strong>${escapeText(set.code.toUpperCase())}</strong>
   <small>${set.lang === 'ja' ? 'JP' : 'EN'} · ${size} CARDS</small>${photoIds.has(cover) ? '<local-photo data-id="' + cover + '" data-label="' + label + '"></local-photo>' : ''}</div><div class="seam"></div></div>`;
}
export function setStrip(set, s) {
  const count = collected(s, set);
  return (
    '<div class="set-strip"><span>' +
    (count === set.cards.length ? 'Set complete' : escapeText(set.name)) +
    ' <strong>' +
    count +
    ' / ' +
    set.cards.length +
    '</strong></span><progress aria-label="Set progress" value="' +
    count +
    '" max="' +
    set.cards.length +
    '"></progress></div>'
  );
}
export function showcase(s) {
  const set = setById[s.selected];
  const ids = [
    ...new Set(
      [...s.favorites].reverse().concat(
        [...photoIds],
        Object.keys(s.owned).reverse(),
        set.cards.slice(0, 3).map((c) => c.id),
      ),
    ),
  ].filter((id) => cardById[id] && cardById[id].series !== 'archive');
  const [center, left = center, right = center] = ids;
  return (
    '<div class="showcase" data-tilt aria-hidden="true"><div class="orbit"></div>' +
    [left, right, center]
      .map((id, i) =>
        id &&
        !(i === 2 && photoIds.has('pack:' + set.id) && !s.favorites.length)
          ? cardFace(cardById[id], true)
          : packImage(set),
      )
      .join('') +
    '<div class="glints"></div></div>'
  );
}
export function revealTrack(v) {
  return `<div class="reveal-track" aria-hidden="true">${v.items
    .map(
      (_, i) =>
        `<i class="${i < v.index || (i === v.index && v.flipped) ? 'seen' : i === v.index ? 'next' : ''}"></i>`,
    )
    .join('')}</div>`;
}
