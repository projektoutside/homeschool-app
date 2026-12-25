import { productKey, packageLayers } from './products.mjs';
import { productFor, rules } from './catalog.mjs';
import { firstId } from './base-first.mjs';
import {
  cardById,
  setById,
  collected,
  escapeText,
  bundledAssets,
  photoIds,
} from './library.mjs';
import {
  cardImageUrls,
  cardMeta,
  rarityInfo,
  setMeta,
  setImageCoverage,
} from './tcgdex.mjs';
// Supplied card images and official TCGdex card images are the only artwork
// rendered here. Keep names and numbers legible even without artwork.
const paths = {
  sell: 'M12 2v20M17.5 6.8C16.4 5.6 14.6 5 12 5c-3.2 0-5.3 1.4-5.3 3.5 0 5 10.6 2 10.6 7 0 2.1-2.1 3.5-5.3 3.5-2.4 0-4.5-.7-6-2.2',
  move: 'M12 2v20M8 6l4-4 4 4M8 18l4 4 4-4M2 12h20M6 8l-4 4 4 4m12-8 4 4-4 4',
  home: 'M3 11 12 3l9 8v10h-6v-7H9v7H3z',
  packs: 'M5 2h14v20H5zM5 5h14M5 19h14M12 8l3 4-3 4-3-4z',
  collection:
    'M3 3h18v18H3zM7 3v18M14 7l1.6 3.4L19 12l-3.4 1.6L14 17l-1.6-3.4L9 12l3.4-1.6z',
  jobs:
    'M7 3h10v6a5 5 0 0 1-10 0zM7 6H3q0 7 6 7m8-7h4q0 7-6 7m-3 2v4m-5 2h10',
  settings:
    'M3 6h5m5 0h8M3 18h9m5 0h4M3 12h1m5 0h12M13 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M9 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0m8 6a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0',
  lock: 'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3M12 14v3',
  play: 'M6 3v18l15-9z',
  star: 'M12 1l3.2 7.2L23 9l-5.8 5.3 1.6 7.7-6.8-4-6.8 4 1.6-7.7L1 9l7.8-.8z',
  practice: 'M3 5q5-2 9 1 4-3 9-1v14q-5-2-9 1-4-3-9-1zM12 6v14',
  add: 'M12 2q1 6-3 9L7 7Q0 17 12 22q10-1 7-12l-2 3Q18 5 12 2Z',
  sub: 'M12 1 4 9l8 14 8-14zM4 9h16M12 1v22',
  mul: 'M14 2 4 14h7l-1 8 10-13h-7z',
  div: 'M12 2Q5 11 5 15a7 7 0 0 0 14 0q0-4-7-13zM9 15q0 3 3 3',
  fraction: 'M21 3Q1 2 5 18 22 22 21 3ZM3 21l12-12',
  mixed: 'M12 1Q11 11 1 12q10 1 11 11 1-10 11-11Q13 11 12 1Z',
};
export function icon(id) {
  return `<svg class="symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${paths[id] ?? paths.star}"/></svg>`;
}
// Neutral per-set accent palettes behind numbered sleeves and wrappers.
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
// Edition-specific display until the player supplies a scan for this exact print.
const typeColors = {
  Fire: '#ff642e', Water: '#2396ff', Lightning: '#ffbe24', Grass: '#38be78',
  Psychic: '#be70fd', Fighting: '#dd6944', Trainer: '#5e83ed', Colorless: '#90a4c3',
};
function firstSleeve(card) {
  const info = cardMeta(card);
  const type = info?.types?.[0] ?? (info?.category === 'Energy'
    ? card.name.split(' ').at(-2) : info?.category);
  return `<div class="sleeve first-print" style="--type-color:${typeColors[type] ?? '#5483db'}">
    <b>BASE SET · 1999</b>
    <div class="edition-seal">1<sup>st</sup><span>EDITION</span></div>
    <span class="offline-name">${escapeText(card.name)}</span>
    <small>${escapeText(type ?? 'EN')}${info?.hp ? ' · ' + Number(info.hp) + ' HP' : ''}</small>
    <strong>${escapeText(card.num)} / 102</strong>
  </div>`;
}
// Only the displayed photo can come from a different printing. Never alias a
// collection key, market quote, pack pool, trade signal or saved photo.
export function basePhotoPreview(c, catalogOnly = false) {
  if (c.series !== firstId) return null;
  const photos = catalogOnly ? bundledAssets : photoIds;
  const regular = 'base1-' + c.num;
  return !photos.has(c.id) && photos.has(regular) ? regular : null;
}
export function cardFace(c, big = false, back = false, {catalogOnly = false, holo = false, trackTrade = !catalogOnly} = {}) {
  const set = setById[c.series];
  const preview = basePhotoPreview(c, catalogOnly);
  const photo = !!preview || (catalogOnly ? bundledAssets : photoIds).has(c.id);
  const remote = photo ? null : cardImageUrls(c);
  const tag = photo ? 'local-photo' : 'catalog-photo';
  const label = set.name + ' #' + c.num + (preview ? ' · Base Set photo with an edition label' : '');
  const rarity = rarityInfo(c);
  const lang =
    set.lang === 'ja' ? 'JP' : set.lang ? set.lang.toUpperCase() : 'LEGACY';
  const art = photo ? 'photo' : remote ? 'tcgdex' : c.series === firstId ? 'edition' : 'missing';
  return `<div class="card-face ${big ? 'big ' : ''}${photo ? 'has-photo ' : ''}${remote ? 'has-tcgdex ' : ''}${art === 'missing' ? 'missing-art' : ''}" style="${theme(set)}" data-art="${art}"${back ? ' data-back' : holo ? ' data-foil="holo"' : ''}${rarity ? ' data-rarity="' + escapeText(rarity.label) + '"' : ''}>
    ${c.series === firstId ? firstSleeve(c) : `<div class="sleeve"><b>${escapeText(set.code.toUpperCase())} · ${lang}</b><span class="offline-name">${escapeText(c.name)}</span><strong>#${escapeText(c.num)}</strong><small>${escapeText(set.name)}</small></div>`}
    ${photo || remote ? `<${tag}${photo && catalogOnly?' data-bundled-only':''} data-id="${escapeText(preview || c.id)}" data-size="${big?'full':'thumb'}" data-label="${escapeText(label)}"></${tag}>` : ''}
    ${preview ? '<span class="edition-ribbon" aria-hidden="true">1st <span>Edition</span></span>' : ''}
    <div class="card-foil"></div>${rarity ? `<span class="rarity-chip rarity-${rarity.tier}" title="Rarity: ${escapeText(rarity.label)}" aria-label="Rarity: ${escapeText(rarity.label)}"><i aria-hidden="true">${rarity.short}</i><b>${escapeText(rarity.label)}</b></span>` : ''}
    ${trackTrade && globalThis.customElements?.get('trade-signal') ? '<trade-signal data-print="'+escapeText(c.id)+'"></trade-signal>' : ''}</div>`;
}
export function rarityLabel(cardOrId) {
  return rarityInfo(cardOrId)?.label || '';
}
export function cardSourceText(c, big = false) {
  if (photoIds.has(c.id)) return big ? 'Supplied card image · full resolution' : 'Supplied card image';
  if (basePhotoPreview(c)) return 'Base Set photo · 1st Edition label';
  const remote = cardImageUrls(c);
  if (remote)
    return big
      ? 'Official TCGdex card image · 600 × 825 WebP · full resolution'
      : 'Official TCGdex card image';
  return 'Card details only';
}
export function setMetaLine(set) {
  const meta = setMeta(set);
  if (!meta) return '';
  const bits = [];
  if (meta.releaseDate) bits.push(meta.releaseDate);
  if (meta.serie?.name) bits.push(meta.serie.name);
  if (meta.total || meta.official)
    bits.push(
      (meta.official ?? meta.total ?? 0) +
        ' official · ' +
        (meta.total ?? 0) +
        ' listed',
    );
  if (meta.booster?.code) bits.push('Booster code ' + meta.booster.code);
  return bits.length
    ? `<small class="set-meta" data-set-meta="${escapeText(meta.id || set.code)}">${escapeText(bits.join(' · '))}</small>`
    : '';
}
export function setCoverageLine(set) {
  if (set.id === firstId) {
    const supplied = set.cards.filter(c => photoIds.has(c.id)).length;
    const previews = set.cards.filter(c => basePhotoPreview(c)).length;
    return `<small class="set-coverage">${supplied} / ${set.cards.length} supplied scans${previews ? ' · ' + previews + ' Base Set previews' : ''}</small>`;
  }
  const coverage = setImageCoverage(set);
  if (!coverage.total) return '';
  return `<small class="set-coverage">${coverage.withImages} / ${coverage.total} official card images</small>`;
}
export function packImage(set, klass = '', product) {
  const size = product ? rules.collectorSize : rules.packSize;
  const booster = productFor('booster');
  const label = escapeText(set.name);
  const photo = photoIds.has(productKey(booster, set.id));
  return `<div class="pack ${klass}${photo ? ' has-photo' : ''}" style="${theme(set)}" role="img" aria-label="${label} · ${size} cards">
    <div class="wrapper">
      ${packageLayers(booster, set.id, true)}
    </div>
  </div>`;
}
export function setStrip(set, s) {
  const count = collected(s, set);
  const total = set.cards.length;
  const percent = total ? Math.round((count / total) * 100) : 0;
  return (
    '<div class="set-strip"><span>' +
    (count === total ? 'Set complete' : escapeText(set.name)) +
    ' <strong>' +
    count +
    ' / ' +
    total +
    '</strong><em class="set-pct">' +
    percent +
    '%</em></span><progress aria-label="Set progress" value="' +
    count +
    '" max="' +
    total +
    '"></progress>' +
    setMetaLine(set) +
    setCoverageLine(set) +
    '</div>'
  );
}
export function showcase(s) {
  const set = setById[s.selected];
  const ids = [
    ...new Set(
      [...s.favorites].reverse().concat(
        Object.keys(s.owned).reverse().filter(id => cardById[id]?.series === set.id),
        set.cards.filter(c => photoIds.has(c.id)).map(c => c.id),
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
    '</div>'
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
