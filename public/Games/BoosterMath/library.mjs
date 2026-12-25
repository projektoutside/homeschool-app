import { firstSet } from './base-first.mjs';

// The offline catalogs contain print identifiers and names only.
async function load(language) {
  const url = new URL('tcg-' + language + '.json', import.meta.url);
  const data =
    typeof document === 'undefined'
      ? JSON.parse(
          await (await import('node:fs/promises')).readFile(url, 'utf8'),
        )
      : await (await fetch(url)).json();
  if (language === 'en') data.sets.push(firstSet(data.sets.find(set => set.id === 'base1')));
  return data.sets.map(({ id, name, cards }) => {
    const key = language === 'ja' ? 'ja_' + id : id;
    const entries = cards.map(([number, title]) => ({
      id: key + '-' + number,
      series: key,
      num: decodeURIComponent(number),
      name: title,
    }));
    return {
      id: key,
      code: id,
      lang: language,
      name,
      cards: entries,
      date: data.date,
      gap: data.gaps.find(
        ([title, n]) => title === name && n === entries.length,
      )?.[2],
    };
  });
}
export const languages = { en: 'English', ja: '日本語' };
async function loadSets() {
  try {
    const records = await Promise.all(Object.keys(languages).map(load));
    if (records.some((list) => !list.length)) throw Error('Empty catalog');
    return records.flat();
  } catch (error) {
    if (typeof document !== 'undefined')
      document.getElementById('main').textContent =
        'Could not open the card catalog. Reconnect and reload to play. Your save is unchanged.';
    throw error;
  }
}
export const sets = await loadSets();
export const cards = sets.flatMap((set) => set.cards);
// Live updates append prints that the league's bundled catalog may not know yet.
export const bundledCardCount = cards.length;
const bundledSets = new Set(sets.map(set => set.id));
export const isLeagueSet = id => bundledSets.has(id);
export const setById = Object.fromEntries(sets.map((set) => [set.id, set]));
export const cardById = Object.fromEntries(
  cards.map((card) => [card.id, card]),
);
export function isLeaguePrint(id) {
  const index = cards.indexOf(cardById[id]);
  return index >= 0 && index < bundledCardCount;
}
export { defaultSet } from './season.mjs';
export const photoIds = new Set();
// Bundled asset-library designs per photo slot (ordered by variant) and the
// selected design index for slots with more than one supplied design.
export const bundledAssets = new Map();
export const bundledChoice = new Map();
export const normalize = (value) =>
  value
    .normalize('NFKD')
    .replace(/\p{Mark}/gu, '')
    .toLowerCase();
export const escapeText = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );

// Old saves can contain an unfinished reveal, copies and favorites.
// Preserve their original keys in a separate binder, outside the draw pool.
export const oldPacks = {
  ember: 'base1',
  violet: 'sv08.5',
  storm: 'sv08',
  ocean: 'sv03.5',
  forest: 'swsh7',
  cosmic: 'swsh12.5',
};
const archive = Object.keys(oldPacks).flatMap((key, i) =>
  Array.from({ length: 6 }, (_, j) => ({
    id: key + '-' + j,
    series: 'archive',
    num: String(i * 6 + j + 1),
    name: 'Saved slot ' + (i * 6 + j + 1),
  })),
);
setById.archive = {
  id: 'archive',
  name: 'Past rewards',
  lang: '',
  code: 'BM',
  cards: archive,
};
for (const card of archive) cardById[card.id] = card;
export const collected = (s, set) =>
  set.cards.reduce((n, c) => n + Number(!!s.owned[c.id]), 0);

// Only discoveries without a current copy need extra space in the save.
export const unlocked = (s, id) => !!s.owned[id] || s.settings.dexHistory?.[id] === true;
export const unlockedCount = (s, set) =>
  set.cards.reduce((n, c) => n + Number(unlocked(s, c.id)), 0);
