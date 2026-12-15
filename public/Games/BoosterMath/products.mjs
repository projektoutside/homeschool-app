import { escapeText, photoIds, setById } from './library.mjs';
import { packagingPreview } from './packaging.mjs';

// Keep outer packaging separate from the single pack opened inside it.
export function productKey(product, setId) {
  const shared = 'product:' + product.id;
  const scoped = shared + ':' + setId;
  const pack = 'pack:' + setId;
  if (product.id === 'booster' && photoIds.has(pack)) return pack;
  if (photoIds.has(scoped)) return scoped;
  if (photoIds.has(shared)) return shared;
  return product.id === 'booster' ? pack : scoped;
}

export function productArt(product, setId, full = false) {
  const key = productKey(product, setId);
  const photo = photoIds.has(key)
    ? `<local-photo data-id="${escapeText(key)}" data-size="${full ? 'full' : 'thumb'}" data-label="${escapeText(product.name)}"></local-photo>`
    : '';
  return `<span class="product-art">
    ${packagingPreview(product.id, setId, setById[setId]?.code)}
    ${photo}
  </span>`;
}
