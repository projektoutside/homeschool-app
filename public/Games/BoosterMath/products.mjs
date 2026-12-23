import { escapeText, photoIds, setById } from './library.mjs';
import { shopOnly, availablePacks } from './base-first.mjs';
import { packagingPreview } from './packaging.mjs';
import { boosterTier, productFor, rules } from './catalog.mjs';

export function packLabel(id) {
  const name = escapeText(setById[id].name);
  const tier = boosterTier(id);
  return tier ? `<span class="pack-name" style="color:${tier.color}">${name}</span>` : name;
}

// Show matching wrappers as one stack, keeping five-card practice packs separate.
// The first matching source is the one spent by the existing pack-opening flow.
export function binderPacks(s) {
  const stacks = new Map();
  function add(pack, cards, count, action, master) {
    const key = pack + '/' + cards + (master ? '/master' : '');
    const stack = stacks.get(key);
    if (stack) stack.count += count;
    else stacks.set(key, { pack, cards, count, action, ...(master && {master}) });
  }
  s.summons.forEach((item, i) => {
    const left = availablePacks(item);
    if (left) add(item.pack, rules.collectorSize, left, 'open-summon/' + i, item.master);
  });
  for (const {id} of s.packs) if (!shopOnly(id)) add(id, rules.packSize, 1, 'open-earned/' + id);
  return [...stacks.values()];
}

// Visible wrapper edges in the supplied photos, as percentages of the original.
// Leave custom uploads untouched, even when they share the same set ID.
const wrappers = {
  'sv03.png': [23.3, 0.2, 77.4, 99.8],
  'sv02.png': [23.2, 5, 73.6, 95],
  'sv05.png': [22.8, 0, 77.2, 100],
  'sv07.jpg': [22.8, 2.2, 77.2, 97.8],
  'sv09.png': [22.8, 0, 77.3, 100],
  'sv06.jpg': [24.3, 2.6, 75.6, 97.2],
  'sv08.png': [26.8, 7.4, 73.2, 92.6],
  'swsh11.png': [21.3, 2.8, 73.8, 96.4],
  'me02.jpg': [27.3, 8, 72.8, 92],
  'sv10.jpg': [24.1, 3.5, 75.9, 96.2],
  'me02.5.png': [0, 0, 100, 100],
  'sv03.5.jpg': [24.8, 3.5, 75.2, 96.5],
  'me06.png': [25.7, 5, 74.3, 95],
  'swsh7.jpg': [26.3, 6.3, 73.7, 93.8],
  'sv08.5.png': [22.7, 0, 77.2, 100],
  '30th.jpg': [23.9, 0.8, 76, 96.8],
  'base1st.jpg': [0, 0, 100, 100],
};
// Match Charizard, Blastoise and Venusaur in both photos, despite their different order.
const sheets = {
  'base1st-wrappers.png': { width:1600, height:911, frames:[[36,36,524,876],[554,35,1038,875],[1068,35,1564,876]] },
  'base1-wrappers.png': { width:1400, height:790, frames:[[483,21,916,777],[952,10,1391,769],[12,17,446,778]] },
};
export function boosterFrame(file, variant = 1) {
  const name=file.split('/').at(-1);
  const sheet=sheets[name];
  if(!sheet) return wrappers[name];
  const [l,t,r,b]=sheet.frames[variant-1] ?? sheet.frames[0];
  return [100*l/sheet.width,100*t/sheet.height,100*r/sheet.width,100*b/sheet.height];
}
export function frameBooster(img, file, variant) {
  const bounds = boosterFrame(file,variant);
  if (!bounds) return;
  if (variant) img.dataset.design = variant;
  const [left, top, right, bottom] = bounds;
  const height = bottom - top;
  const inset = (right - left) * 0.022;
  const a = top + height * 0.07, b = top + height * 0.17;
  const c = bottom - height * 0.17, d = bottom - height * 0.07;
  const edge = (x, inner) => [[x, top], [x, a], [inner, b], [inner, c], [x, d], [x, bottom]];
  const outline = [...edge(left, left + inset), ...edge(right, right - inset).reverse()];
  img.className = 'framed-pack';
  img.style.setProperty('--fit', 100 / height);
  img.style.transform = `translate(${-(left + right) / 2}%, ${-(top + bottom) / 2}%)`;
  img.style.clipPath = `polygon(${outline.map(([x,y]) => x + '% ' + y + '%').join(',')})`;
}

// Keep outer packaging separate from the single pack opened inside it.
export function productKey(product, setId) {
  const scoped = 'product:' + product.id + ':' + setId;
  const pack = 'pack:' + setId;
  // An unlabelled product photo may belong to a different set or language.
  if (product.id !== 'booster') return scoped;
  return photoIds.has(pack) || !photoIds.has(scoped) ? pack : scoped;
}

export function packageLayers(product, setId, full = false) {
  const set = setById[setId];
  const key = productKey(product, setId);
  const photo = photoIds.has(key)
    ? `<local-photo data-id="${escapeText(key)}" data-size="${full ? 'full' : 'thumb'}" data-label="${escapeText(set.name + ' · ' + product.name)}"></local-photo>`
    : '';
  return packagingPreview(product.id, setId) + photo;
}

export function productArt(product, setId, full = false) {
  return `<span class="product-art">${packageLayers(product, setId, full)}</span>`;
}

export function prizeArt(product, setId) {
  const outer = productArt(product, setId);
  const booster = productFor('booster');
  if (product.count === 1 || !photoIds.has(productKey(booster, setId))) return outer;
  return outer + productArt(booster, setId);
}
