import { productFor } from './catalog.mjs';
import { normalize, sets } from './library.mjs';

export const maxPhotoBytes = 12 * 1024 * 1024;

// Only use unique aliases. A name on several printings isn't a safe match.
function index(map, alias, value) {
  const key = normalize(alias);
  if (map.has(key) && map.get(key) !== value) map.set(key, null);
  else map.set(key, value);
}
const byFolder = new Map();
const bySet = new Map();
for (const set of sets) {
  index(byFolder, set.id, set);
  index(byFolder, set.name, set);
  index(byFolder, set.lang + '/' + set.name, set);
  index(byFolder, set.lang + '/' + set.code, set);
  index(byFolder, set.lang + '/' + set.id, set);
}
function inSet(set, stem) {
  if (stem === 'pack') return 'pack:' + set.id;
  if (stem === 'sleeve' || stem === 'sleeves') return 'sleeve:' + set.id;
  if (stem === 'box') return 'product:display:' + set.id;
  if (stem.startsWith('product-') && productFor(stem.slice(8)))
    return 'product:' + stem.slice(8) + ':' + set.id;
  if (!bySet.has(set.id)) {
    const aliases = new Map();
    for (const card of set.cards) {
      index(aliases, card.num, card.id);
      // Windows filenames must keep "?" encoded as %3F.
      index(aliases, card.id.slice(set.id.length + 1), card.id);
      index(aliases, card.num.replace(/^0+(?=\d)/, ''), card.id);
      index(aliases, card.name, card.id);
    }
    bySet.set(set.id, aliases);
  }
  const aliases = bySet.get(set.id);
  const numeric = stem.match(/^#?0*(\d+)(?:\s+-\s+.*)?$/);
  return aliases.get(numeric ? numeric[1] : normalize(stem));
}
function match(file, byId) {
  const path = (file.webkitRelativePath || file.name).split('/');
  const stem = path
    .pop()
    .replace(/\.[^.]+$/, '')
    .toLowerCase();
  const folder = normalize(path.at(-1) || '');
  const lang = path.at(-2)?.toLowerCase();
  const scoped = lang === 'en' || lang === 'ja';
  const set = byFolder.get(scoped ? lang + '/' + folder : folder);
  const exact = byId.get(stem);
  if (exact) {
    if (set && exact.series !== set.id) return;
    if (scoped && exact.set.lang !== lang) return;
    return exact.id;
  }
  if (set) return inSet(set, stem);
  if (scoped) return;
  const cover = stem.match(/^(pack|sleeve|box)-(.+)$/);
  if (cover) {
    const target = byFolder.get(normalize(cover[2]));
    if (target) return inSet(target, cover[1]);
  }
  if (stem.startsWith('product-') && productFor(stem.slice(8)))
    return 'product:' + stem.slice(8);
}

// Plan from filenames and file sizes. No pixels are read until the player chooses.
export function planPhotos(files, byId, existing) {
  const matches = new Map();
  const conflicts = new Set();
  let saved = 0;
  for (const file of files) {
    if (
      !/\.(jpe?g|png|webp)$/i.test(file.name) ||
      file.size > maxPhotoBytes ||
      !file.size
    )
      continue;
    const id = match(file, byId);
    if (!id) continue;
    if (existing.has(id)) {
      saved++;
      continue;
    }
    if (matches.has(id)) conflicts.add(id);
    matches.set(id, file);
  }
  for (const id of conflicts) matches.delete(id);
  let bytes = 0,
    cards = 0;
  for (const [id, file] of matches) {
    bytes += file.size;
    if (!id.includes(':')) cards++;
  }
  return { matches, bytes, cards, saved, skipped: files.length - matches.size };
}
