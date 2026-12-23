import { productFor } from './catalog.mjs';
import { normalize, sets } from './library.mjs';

export const maxPhotoBytes = 12 * 1024 * 1024;

export async function rasterFile(file) {
  if (file.size > maxPhotoBytes) throw Error('Photo too large');
  // WebKit may leave File.type blank. Only accept raster formats we can decode.
  const signature = new DataView(await file.slice(0, 12).arrayBuffer());
  if (signature.byteLength < 12) throw Error('Incomplete image');
  let type;
  if (signature.getUint16(0) === 0xffd8) type = 'image/jpeg';
  else if (
    signature.getUint32(0) === 0x89504e47 &&
    signature.getUint32(4) === 0x0d0a1a0a
  )
    type = 'image/png';
  else if (
    signature.getUint32(0) === 0x52494646 &&
    signature.getUint32(8) === 0x57454250
  )
    type = 'image/webp';
  else throw Error('Invalid image');
  return file.slice(0, file.size, type);
}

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
// Packaging slots beyond the eleven shelf products.
export const extraNames = {
  promo: 'promo',
  jumbo: 'jumbo',
  dice: 'dice',
  coin: 'coin',
  playmat: 'playmat',
};
const slug = (value) =>
  String(value)
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, '-')
    .replace(/[^a-z0-9.-]/g, '');
const variantSuffixes = [
  [/(?:^|[\s_-])(1st(?:\s*edition)?|first(?:\s*edition)?)$/i, '1st-edition'],
  [/(?:^|[\s_-])(shadowless)$/i, 'shadowless'],
  [/(?:^|[\s_-])(reverse(?:\s*holo)?)$/i, 'reverse-holo'],
  [/(?:^|[\s_-])(non[\s-]*holo|nonholo)$/i, 'non-holo'],
  [/(?:^|[\s_-])(poke\s*ball|pokeball)$/i, 'pokeball'],
  [/(?:^|[\s_-])(master\s*ball|masterball)$/i, 'masterball'],
  [/(?:^|[\s_-])(cosmos(?:\s*holo)?)$/i, 'cosmos'],
  [/(?:^|[\s_-])(starlight)$/i, 'starlight'],
  [/(?:^|[\s_-])(stamped)$/i, 'stamped'],
  [/(?:^|[\s_-])(holo\s*foil|holofoil|holo)$/i, 'holo'],
  [/(?:^|[\s_-])(foil)$/i, 'foil'],
  [/(?:^|[\s_-])(alternate(?:\s*art)?|alt(?:\s*art)?)$/i, 'alternate'],
  [/(?:^|[\s_-])(promo)$/i, 'promo'],
  [/(?:^|[\s_-])(jumbo)$/i, 'jumbo'],
];
export function canonicalVariant(value) {
  const text = String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_]+/g, ' ');
  if (!text) return '';
  if (/^(v?\d+|design\s*\d+|[a-z])$/.test(text)) return slug(text);
  for (const [pattern, canonical] of variantSuffixes) {
    const probe = ' ' + text;
    if (pattern.test(probe)) return canonical;
  }
  for (const [pattern, canonical] of [
    [/\b1st\s*edition\b|\bfirst\s*edition\b|\b1st\b/, '1st-edition'],
    [/\bshadowless\b/, 'shadowless'],
    [/\breverse\s*holo\b|\breverse\b/, 'reverse-holo'],
    [/\bnon[\s-]*holo\b|\bnonholo\b/, 'non-holo'],
    [/\bpoke\s*ball\b|\bpokeball\b/, 'pokeball'],
    [/\bmaster\s*ball\b|\bmasterball\b/, 'masterball'],
    [/\bcosmos\s*holo\b|\bcosmos\b/, 'cosmos'],
    [/\bstarlight\b/, 'starlight'],
    [/\bstamped\b/, 'stamped'],
    [/\bholo\s*foil\b|\bholofoil\b|\bholo\b/, 'holo'],
    [/\bfoil\b/, 'foil'],
    [/\balternate\b|\balt\s*art\b|\balt\b/, 'alternate'],
    [/\bpromo\b/, 'promo'],
    [/\bjumbo\b/, 'jumbo'],
  ])
    if (pattern.test(text)) return canonical;
  return '';
}
function splitVariant(stem) {
  const paren = stem.match(/^(.*?)[\s_-]*[\(\[]([^\)\]]+)[\)\]]\s*$/);
  if (paren) {
    const variant = canonicalVariant(paren[2]);
    if (variant && paren[1].trim()) return { base: paren[1].trim(), variant };
  }
  for (const [pattern, canonical] of variantSuffixes) {
    const match = stem.match(pattern);
    if (match) {
      const base = stem.slice(0, match.index).replace(/[\s_-]+$/, '').trim();
      if (base) return { base, variant: canonical };
    }
  }
  return null;
}
function packagingKind(stem) {
  if (stem === 'pack') return { slot: 'pack', variant: '' };
  if (stem === 'sleeve' || stem === 'sleeves')
    return { slot: 'sleeve', variant: '' };
  if (stem === 'box') return { slot: 'product:display', variant: '' };
  if (Object.hasOwn(extraNames, stem))
    return { slot: 'extra:' + extraNames[stem], variant: '' };
  if (stem.startsWith('product-')) {
    const id = stem.slice(8);
    if (productFor(id)) return { slot: 'product:' + id, variant: '' };
    if (Object.hasOwn(extraNames, id))
      return { slot: 'extra:' + extraNames[id], variant: '' };
  }
  return null;
}
function packagingWithVariant(stem) {
  let match = stem.match(/^(pack|sleeve|sleeves|box)[-_ ](.+)$/i);
  if (match) {
    const base = match[1].toLowerCase() === 'sleeves' ? 'sleeve' : match[1].toLowerCase();
    return {
      slot: base === 'box' ? 'product:display' : base,
      variant: canonicalVariant(match[2]) || slug(match[2]) || 'alternate',
    };
  }
  match = stem.match(/^(product-[a-z0-9]+)[-_ ](.+)$/i);
  if (match) {
    const kind = packagingKind(match[1].toLowerCase());
    if (kind?.slot && (kind.slot.startsWith('product:') || kind.slot.startsWith('extra:')))
      return {
        slot: kind.slot,
        variant: canonicalVariant(match[2]) || slug(match[2]) || 'alternate',
      };
  }
  match = stem.match(/^(promo|jumbo|dice|coin|playmat)[-_ ](.+)$/i);
  if (match)
    return {
      slot: 'extra:' + extraNames[match[1].toLowerCase()],
      variant: canonicalVariant(match[2]) || slug(match[2]) || 'alternate',
    };
  return null;
}
function inSetSlot(stem, setId) {
  const exact = packagingKind(stem) || packagingWithVariant(stem);
  return exact ? { id: exact.slot + ':' + setId, variant: exact.variant } : null;
}
function cardAliases(set) {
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
  return bySet.get(set.id);
}
function inSetCard(set, stem) {
  const aliases = cardAliases(set);
  const numeric = stem.match(/^#?0*(\d+)(?:\s+-\s+.*)?$/);
  return aliases.get(numeric ? numeric[1] : normalize(stem));
}
// Files may sit in nested folders. Find the nearest language folder and the
// deepest ancestor folder that names a known set.
function folderContext(path) {
  let lang = null;
  for (let i = path.length - 1; i >= 0; i--) {
    const low = path[i].toLowerCase();
    if (low === 'en' || low === 'ja') {
      lang = low;
      break;
    }
  }
  let set = null;
  for (let i = path.length - 1; i >= 0; i--) {
    const folder = normalize(path[i]);
    const scoped = lang && byFolder.get(lang + '/' + folder);
    const plain = byFolder.get(folder);
    if (scoped || plain) {
      set = scoped || plain;
      break;
    }
  }
  return { lang, set };
}
function setWithVariant(target) {
  const direct = byFolder.get(normalize(target));
  if (direct) return { set: direct, variant: '' };
  for (let i = target.length - 1; i > 0; i--) {
    if (!/[-_ ]/.test(target[i])) continue;
    const set = byFolder.get(normalize(target.slice(0, i)));
    if (set) {
      const rest = target.slice(i + 1).trim();
      return {
        set,
        variant: canonicalVariant(rest) || slug(rest) || 'alternate',
      };
    }
  }
  return null;
}
function looseMatch(stem) {
  const cover = stem.match(/^(pack|sleeve|box)-(.+)$/);
  if (cover) {
    const found = setWithVariant(cover[2]);
    if (found) {
      const slot = cover[1] === 'box' ? 'product:display' : cover[1];
      return { id: slot + ':' + found.set.id, variant: found.variant };
    }
  }
  const exact = packagingKind(stem);
  if (exact) return { id: exact.slot, variant: exact.variant };
  const variant = packagingWithVariant(stem);
  if (variant) return { id: variant.slot, variant: variant.variant };
  return null;
}
function baseMatch(parts, stem, byId) {
  const { lang, set } = folderContext(parts);
  const exact = byId.get(stem);
  if (exact) {
    if (lang && exact.set?.lang && exact.set.lang !== lang) return null;
    if (set && exact.series !== set.id) return null;
    return { id: exact.id, variant: '' };
  }
  if (set) {
    if (lang && set.lang !== lang) return null;
    const slot = inSetSlot(stem, set.id);
    if (slot) return slot;
    const card = inSetCard(set, stem);
    return card ? { id: card, variant: '' } : null;
  }
  if (lang) return null;
  return looseMatch(stem);
}
function matchDetailed(file, byId) {
  const path = (file.webkitRelativePath || file.name).split('/');
  const stem = path
    .pop()
    .replace(/\.[^.]+$/, '')
    .toLowerCase();
  const direct = baseMatch(path, stem, byId);
  if (direct) return direct;
  const split = splitVariant(stem);
  if (split) {
    const base = baseMatch(path, split.base, byId);
    if (base) return { id: base.id, variant: split.variant };
  }
  return null;
}
export const matchPhotoDetailed = matchDetailed;
export function matchPhoto(file, byId) {
  return matchDetailed(file, byId)?.id;
}

// Plan from filenames and file sizes. No pixels are read until the player chooses.
export function planPhotos(files, byId, existing, numberedSet) {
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
    // Bare numbers are meaningful only when the player explicitly picks a set.
    const number = numberedSet && file.name.match(/^#?0*(\d+)\.(?:jpe?g|png|webp)$/i);
    const id = number ? byId.get(numberedSet + '-' + number[1])?.id : matchPhoto(file, byId);
    if (numberedSet && !id?.startsWith(numberedSet + '-')) continue;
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
