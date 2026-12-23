import { firstId, firstName, firstNumbers, firstPrint } from './base-first.mjs';

// Official TCGdex catalog metadata and image URLs.
// Snapshots are produced incrementally by scripts/boosterMath.sync.mjs; the
// runtime falls back to neutral sleeve placeholders when metadata or images
// are unavailable offline.
async function loadMeta(lang) {
  const empty = {
    version: 0,
    language: lang,
    cards: {},
    sets: {},
    detailsCount: 0,
    imageCount: 0,
    imageMissing: 0,
  };
  try {
    const url = new URL('tcgdex-meta-' + lang + '.json', import.meta.url);
    const data =
      typeof document === 'undefined'
        ? JSON.parse(
            await (await import('node:fs/promises')).readFile(url, 'utf8'),
          )
        : await (await fetch(url)).json();
    if (!data || typeof data !== 'object') return empty;
    return {
      ...empty,
      ...data,
      cards: data.cards && typeof data.cards === 'object' ? data.cards : {},
      sets: data.sets && typeof data.sets === 'object' ? data.sets : {},
    };
  } catch {
    return empty;
  }
}
export const tcgdex = {
  en: await loadMeta('en'),
  ja: await loadMeta('ja'),
};

function addFirstEdition(meta) {
  const base = meta.sets.base1;
  if (!base) return;
  const prints = firstNumbers.map(num => firstPrint(meta.cards['base1-' + num]));
  if (prints.some((print, i) => print?.localId !== firstNumbers[i])) return;
  const total = prints.length;
  const holo = prints.filter(c => c.variants.includes('holo')).length;
  meta.sets[firstId] = {
    id: firstId, name: firstName, releaseDate: base.releaseDate, serie: base.serie,
    total, official: total, cardCount: {firstEd: total, normal: total - holo, holo, reverse: 0, total, official: total},
  };
  for (const print of prints) meta.cards[firstId + '-' + print.localId] = print;
  meta.setCount++;
  meta.cardCount += total;
  meta.detailsCount += total;
  meta.imageMissing += total;
}
addFirstEdition(tcgdex.en);

const languageOf = (id) => (String(id).startsWith('ja_') ? 'ja' : 'en');
export function cardIdOf(cardOrId) {
  return typeof cardOrId === 'string' ? cardOrId : cardOrId?.id || '';
}
export function cardMeta(cardOrId) {
  const id = cardIdOf(cardOrId);
  if (!id) return null;
  return tcgdex[languageOf(id)]?.cards?.[id] || null;
}
export function setMeta(setOrId) {
  if (!setOrId) return null;
  if (typeof setOrId === 'string') {
    const lang = languageOf(setOrId);
    const code = lang === 'ja' ? setOrId.replace(/^ja_/, '') : setOrId;
    return tcgdex[lang]?.sets?.[code] || null;
  }
  const lang = setOrId.lang || languageOf(setOrId.id || setOrId.code || '');
  const code = setOrId.code || String(setOrId.id || '').replace(/^ja_/, '');
  return tcgdex[lang]?.sets?.[code] || null;
}
export function cardImageUrls(cardOrId) {
  const id = cardIdOf(cardOrId);
  if (!id) return null;
  const meta = cardMeta(id);
  if (!meta?.image) return null;
  return {
    low: meta.low || meta.image + '/low.webp',
    high: meta.high || meta.image + '/high.webp',
    image: meta.image,
  };
}
export function retryCardImages() {
  for (const photo of document.querySelectorAll('catalog-photo[data-unavailable]'))
    photo.load();
}
export function rarityInfo(cardOrId) {
  const raw = cardMeta(cardOrId)?.rarity;
  if (!raw || /^none$/i.test(String(raw).trim())) return null;
  const lower = String(raw).toLowerCase();
  let tier = 'rare';
  if (lower === 'common') tier = 'common';
  else if (lower === 'uncommon') tier = 'uncommon';
  else if (
    /(ultra|secret|hyper|illustration|special|shiny|radiant|ace spec|amazing|double rare|holo rare v|vmax|vstar|full art|rainbow|gold|legend|promo|classic collection|black white|crown|futuristic|four diamond)/.test(
      lower,
    )
  )
    tier = 'ultra';
  else if (/rare/.test(lower)) tier = 'rare';
  else tier = 'other';
  const short = { common: 'C', uncommon: 'U', rare: 'R', ultra: 'UR', other: '★' }[
    tier
  ];
  return { label: String(raw), tier, short };
}
export const variantLabels = {
  firstEdition: 'First Edition',
  holo: 'Holo',
  normal: 'Normal',
  reverse: 'Reverse',
  wPromo: 'Promo',
};
export function variantList(cardOrId) {
  const meta = cardMeta(cardOrId);
  if (!meta?.variants?.length) return [];
  return meta.variants.map((variant) => variantLabels[variant] || variant);
}
export function variantText(cardOrId) {
  const list = variantList(cardOrId);
  return list.length ? list.join(' · ') : '';
}
export function printDescription(cardOrId) {
  const meta = cardMeta(cardOrId);
  if (!meta?.prints?.length) return '';
  return meta.prints
    .map((print) =>
      String(print)
        .split('|')
        .map((part) =>
          part
            .replace(/^foil:/, '')
            .replace(/^stamp:/, '')
            .replace(/^size:/, ''),
        )
        .join(' '),
    )
    .join(', ');
}
export function cardLanguage(cardOrId) {
  return languageOf(cardIdOf(cardOrId));
}
export function catalogStatus() {
  const syncedAt = [tcgdex.en.syncedAt, tcgdex.ja.syncedAt]
    .filter(Boolean)
    .sort()
    .at(-1);
  return {
    syncedAt: syncedAt || '',
    detailsCount: (tcgdex.en.detailsCount || 0) + (tcgdex.ja.detailsCount || 0),
    imageCount: (tcgdex.en.imageCount || 0) + (tcgdex.ja.imageCount || 0),
    imageMissing:
      (tcgdex.en.imageMissing || 0) + (tcgdex.ja.imageMissing || 0),
    cardCount: (tcgdex.en.cardCount || 0) + (tcgdex.ja.cardCount || 0),
  };
}
export function setImageCoverage(set) {
  let count = 0;
  for (const card of set.cards) if (cardImageUrls(card.id)) count++;
  return { withImages: count, total: set.cards.length };
}

export let CatalogPhoto = null;
if (typeof HTMLElement !== 'undefined') {
  CatalogPhoto = class extends HTMLElement {
    connectedCallback() {
      if (!this.firstChild) this.load();
    }
    load() {
      const urls = cardImageUrls(this.dataset.id);
      if (!urls) return;
      delete this.dataset.unavailable;
      const full = this.dataset.size === 'full';
      const first = full ? urls.high : urls.low;
      const alternate = full ? urls.low : urls.high;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.alt = this.dataset.label || '';
      img.loading = full ? 'eager' : 'lazy';
      img.decoding = 'async';
      img.draggable = false;
      img.className = 'catalog-image';
      img.width = full ? 600 : 245;
      img.height = full ? 825 : 337;
      img.addEventListener('load', () => {
        this.dataset.loaded = 'true';
      });
      img.addEventListener('error', () => {
        // A failed thumbnail must not disable the full-size card or redraw the binder.
        if (img.src === first && first !== alternate) {
          img.src = alternate;
          return;
        }
        this.dataset.unavailable = 'true';
        this.replaceChildren();
      });
      img.src = first;
      this.replaceChildren(img);
    }
  };
  if (
    typeof customElements !== 'undefined' &&
    !customElements.get('catalog-photo')
  )
    customElements.define('catalog-photo', CatalogPhoto);
}
