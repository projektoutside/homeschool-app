import { escapeText, photoIds, setById } from './library.mjs';
import { packagingPreview } from './packaging.mjs';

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
