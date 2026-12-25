import { saveKey } from './save-slot.mjs';
import { wantLimit } from './league-rules.mjs';
import { firstId, firstName } from './base-first.mjs';
import { btn, escapeText, flipButton } from './ui.mjs';
import { basePhotoPreview, cardFace, cardSourceText } from './collectibles.mjs';
import { loadPriceIndex, marketLine, sortByPrice } from './card-market.mjs';
import { cardSizes, glyph } from './card-views.mjs';

import {
  cards,
  isLeaguePrint,
  sets,
  setById,
  normalize,
  photoIds,
  languages,
  bundledAssets,
  bundledChoice,
} from './library.mjs';
import { planPhotos, rasterFile } from './photo-library.mjs';
import { frameBooster, packLabel, productArt } from './products.mjs';
import { boosterTier, productFor } from './catalog.mjs';
import {
  cardImageUrls,
  rarityInfo,
  cardMeta,
  setMeta,
  variantText,
  catalogStatus,
} from './tcgdex.mjs';
let storage, catalog;
// File references last for this tab only. They never go into a game save.
const folderPhotos = new Map();
let savedPhotos = new Set();
let choicesLoaded = false;
const pageSize = 24;
const choiceKey = saveKey('design-choice');
export function loadCatalog() {
  if (!catalog || catalog.entries.length !== cards.length) {
    const entries = cards.map((c) => {
      const set = setById[c.series];
      const search = normalize(
        [
          c.name,
          set.name,
          c.id,
          '#' + c.num,
          '#' + c.num.replace(/^0+(?=\d)/, ''),
        ].join(' '),
      );
      return { ...c, set, search };
    });
    catalog = {
      entries,
      byId: new Map(entries.map((c) => [c.id.toLowerCase(), c])),
    };
  }
  return catalog;
}
export function matchesPrint(card, terms) {
  return terms.every(term => term.startsWith('#')
    ? card.search.split(' ').includes(term)
    : card.search.includes(term));
}
function loadChoices() {
  if (choicesLoaded) return;
  choicesLoaded = true;
  try {
    const stored = JSON.parse(localStorage.getItem(choiceKey) || '{}');
    for (const [id, index] of Object.entries(stored))
      if (Number.isInteger(index) && index >= 0) bundledChoice.set(id, index);
  } catch {
    // A fresh choice list is fine when local storage is unavailable.
  }
}
function saveChoices() {
  try {
    localStorage.setItem(choiceKey, JSON.stringify(Object.fromEntries(bundledChoice)));
  } catch {
    // Design switching still works for this session without storage.
  }
}
function chosenBundledAsset(id) {
  const list = bundledAssets.get(id);
  if (!list?.length) return null;
  const index = Math.min(bundledChoice.get(id) ?? 0, list.length - 1);
  return list[index] || list[0];
}
export function cycleBundledVariant(id) {
  const list = bundledAssets.get(id);
  if (!list || list.length < 2) return 0;
  loadChoices();
  const next = ((bundledChoice.get(id) ?? 0) + 1) % list.length;
  bundledChoice.set(id, next);
  saveChoices();
  return next;
}
async function loadBundled() {
  try {
    const response = await fetch(new URL('asset-library.json', import.meta.url));
    if (!response.ok) return;
    const data = await response.json();
    loadChoices();
    bundledAssets.clear();
    const grouped = new Map();
    for (const asset of data.assets ?? []) {
      if (
        typeof asset?.id === 'string' &&
        typeof asset?.file === 'string' &&
        asset.id &&
        asset.file
      ) {
        if (!grouped.has(asset.id)) grouped.set(asset.id, []);
        grouped.get(asset.id).push(asset);
      }
    }
    for (const [id, list] of grouped) {
      list.sort((a, b) =>
        String(a.variant || '').localeCompare(String(b.variant || ''), undefined, {
          numeric: true,
        }),
      );
      bundledAssets.set(id, list);
      if (!savedPhotos.has(id)) photoIds.add(id);
    }
  } catch {
    // Neutral sleeves and placeholder packaging work without a bundled library.
  }
}
export async function resetGallery() {
  await Promise.all(['owned','photos'].map(name => access(name,'readwrite',store=>store.clear())));
  bundledChoice.clear();
  folderPhotos.clear();
  await refreshPhotos();
}

export async function refreshPhotos() {
  const ids = await keys('photos');
  savedPhotos = new Set(ids);
  photoIds.clear();
  for (const id of ids) {
    folderPhotos.delete(id);
    photoIds.add(id);
  }
  await loadBundled();
  for (const id of folderPhotos.keys()) photoIds.add(id);
}
export function isBundledPhoto(id) {
  return bundledAssets.has(id);
}
export function bundledPhotoUrl(id) {
  const asset = chosenBundledAsset(id);
  return asset ? new URL(asset.file, import.meta.url).href : '';
}
// Photo files stay in the browser, separate from portable game saves.
async function access(store, mode, action) {
  if (!storage)
    storage = new Promise((resolve, reject) => {
      const req = indexedDB.open(saveKey('photos'), 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore('photos');
        req.result.createObjectStore('owned');
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => resolve(req.result);
    }).catch((err) => {
      storage = null;
      throw err;
    });
  const db = await storage;
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = action(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onabort = () => reject(tx.error);
  });
}
const keys = (store) => access(store, 'readonly', (t) => t.getAllKeys());
async function makeThumb(img) {
  const max = 360;
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  if (scale >= 1) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) =>
      canvas.toBlob(resolve, 'image/webp', 0.82),
    );
    if (!blob) return null;
    return { type: blob.type || 'image/webp', bytes: await blob.arrayBuffer() };
  } catch {
    return null;
  }
}
export async function uploadPhoto(id, file) {
  const raster = await rasterFile(file);
  const type = raster.type;
  const src = URL.createObjectURL(raster);
  let record;
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    if (img.naturalWidth * img.naturalHeight > 32000000)
      throw Error('Photo too large');
    // WebKit can decode the file but fail to persist a Blob in IndexedDB.
    const bytes = await raster.arrayBuffer();
    const thumb = await makeThumb(img);
    record = thumb
      ? { type, bytes, thumbType: thumb.type, thumbBytes: thumb.bytes }
      : { type, bytes };
  } finally {
    URL.revokeObjectURL(src);
  }
  await access('photos', 'readwrite', (t) => t.put(record, id));
  folderPhotos.delete(id);
  savedPhotos.add(id);
  photoIds.add(id);
}
class LocalPhoto extends HTMLElement {
  async connectedCallback() {
    const id = this.dataset.id;
    const full = this.dataset.size === 'full';
    try {
      // Public desks and trades can use installed artwork, never a private override.
      if (this.hasAttribute('data-bundled-only')) return this.showBundled(id, full);
      const ref = folderPhotos.get(id);
      let blob;
      if (ref) blob = await rasterFile(ref);
      else {
        const file = await access('photos', 'readonly', (t) => t.get(id));
        if (file) {
          // Draw lightweight thumbnails in grids and full quality on demand.
          if (!full && file.thumbBytes)
            blob = new Blob([file.thumbBytes], {
              type: file.thumbType || 'image/webp',
            });
          else blob = new Blob([file.bytes], { type: file.type });
        }
      }
      if (!this.isConnected) return;
      if (blob) {
        this.show(URL.createObjectURL(blob), true);
        return;
      }
      this.showBundled(id, full);
    } catch {
      this.unavailable();
    }
  }
  showBundled(id, full) {
    const bundled = chosenBundledAsset(id);
    if (!bundled) return this.unavailable();
    this.show(
      new URL((!full && bundled.thumb) || bundled.file, import.meta.url).href,
      false,
      bundled,
    );
  }
  show(url, revoke, bundled) {
    const img = new Image();
    if (bundled?.kind === 'pack') {
      // Generated thumbnails retain the original crop. Standalone photos have their own framing.
      frameBooster(img, url.endsWith('.thumb.webp') ? bundled.file : url, bundled.variant);
    }
    img.alt = this.dataset.label || '';
    const featured = this.closest('.summon-prize, .opening, .display-card');
    img.loading = featured ? 'eager' : 'lazy';
    img.decoding = featured ? 'sync' : 'async';
    if (revoke) this.url = url;
    img.onerror = () => {
      if (bundled?.thumb && url !== new URL(bundled.file, import.meta.url).href)
        this.showBundled(this.dataset.id, true);
      else this.unavailable();
    };
    img.src = url;
    this.replaceChildren(img);
  }
  unavailable() {
    if (!this.isConnected) return;
    if (this.hasAttribute('data-bundled-only')) return this.remove();
    const id = this.dataset.id;
    const folder = folderPhotos.delete(id);
    if (folder || !bundledAssets.has(id)) photoIds.delete(id);
    if (!folder && bundledAssets.has(id)) {
      // Missing/corrupt bundled image: recover to the neutral placeholder.
      bundledAssets.delete(id);
      photoIds.delete(id);
      window.dispatchEvent(
        new CustomEvent('booster-art-missing', { detail: id }),
      );
    }
    this.replaceChildren();
    this.remove();
  }
  disconnectedCallback() {
    if (this.url) URL.revokeObjectURL(this.url);
  }
}
const accept = 'accept="image/jpeg,image/png,image/webp"';
export async function removePhoto(id) {
  if (!folderPhotos.delete(id))
    await access('photos', 'readwrite', (t) => t.delete(id));
  savedPhotos.delete(id);
  if (bundledAssets.has(id)) photoIds.add(id);
  else photoIds.delete(id);
}
const count = (n) => n.toLocaleString('en-US');
const filters = [
  ['all', 'All cards'],
  ['owned', 'Unlocked'],
  ['missing', 'Missing'],
  ['home', 'At home'],
  ['photos', 'My photos'],
];
const orders = [
  ['default', 'Default'],
  ['high', 'Highest price'],
  ['low', 'Lowest price'],
];
const newView = lang => ({ lang, search: '', set: '', filter: 'all', order: 'default', page: 0 });
const galleryView = newView('en');
let priceBook;
const gallerySize = cardSizes(saveKey('gallery-size'));
const badge = `<svg class="gallery-badge" viewBox="0 0 64 60" aria-hidden="true">
  <g stroke-width="2.5" stroke-linejoin="round">
    <rect x="7" y="11" width="32" height="42" rx="6" fill="#6870ff" stroke="#babaff" transform="rotate(-17 23 32)"/>
    <rect x="20" y="9" width="32" height="44" rx="6" fill="#3962ce" stroke="#87fff2" transform="rotate(10 36 31)"/>
    <path d="m36 17 3 9 9 3-8 5 1 9-8-5-8 3 2-9-5-7 9 1z" fill="#ffbf36" stroke="#fff2ae"/>
  </g>
  <path fill="#fff8bd" d="m55 0 2.4 7L64 9l-6.6 2L55 18l-2-7-7-2 7-2zM10 43l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/>
</svg>`;

function tile(c, owned, sorted, wanted, fresh) {
  const label = [c.name, '#' + c.num, c.set.name, owned ? 'Unlocked' : 'Missing',fresh && owned && 'New',wanted && 'Wanted']
    .filter(Boolean)
    .join(', ');
  return `<button type="button" data-entry="${escapeText(c.id)}" data-collected="${owned}" aria-label="${escapeText(label)}" aria-haspopup="dialog">
    ${cardFace(c)}
    ${fresh && owned ? '<span class="new-badge" aria-hidden="true">New</span>' : ''}
    ${owned ? '<span class="gallery-check">' + glyph('check') + '</span>' : ''}
    <b>${wanted?'<span class="want-heart" aria-hidden="true">♥ </span>':''}${escapeText(c.name)}</b>
    <small><span>#${escapeText(c.num)}</span> · ${escapeText(c.set.name)}</small>
    ${marketLine(c, 'tile', sorted)}
  </button>`;
}

function facts(rows) {
  return rows
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([name, value]) => `<div><dt>${name}</dt><dd>${escapeText(value)}</dd></div>`)
    .join('');
}

class PrintBinder extends HTMLElement {
  collection = {};
  wants = [];
  async connectedCallback() {
    const dex = this.dataset.dex;
    this.pack = boosterTier(dex) ? setById[dex] : null;
    const view = this.view = dex ? newView(this.pack?.lang || this.dataset.lang) : galleryView;
    this.innerHTML = '<p role="status">Opening catalog…</p>';
    try {
      this.data = await loadCatalog();
      const [owned] = await Promise.all([keys('owned'), refreshPhotos()]);
      if (!this.isConnected) return;
      this.atHome = new Set(owned);
      this.photos = photoIds;
      if (this.dataset.card) {
        const card = this.data.byId.get(this.dataset.card.toLowerCase());
        if (card) {
          Object.assign(view, {
            lang: card.set.lang,
            search: card.id,
            set: card.series,
            page: 0,
            filter: 'all',
          });
          this.render();
          this.showCard(card);
          return;
        }
      }
      if (this.dataset.set)
        Object.assign(view, {
          lang: this.dataset.lang,
          set: this.dataset.set,
          search: '',
          filter: 'all',
          page: 0,
        });
      if (!this.pack && this.dataset.lang !== view.lang)
        Object.assign(view, {
          lang: this.dataset.lang,
          set: '',
          search: '',
          page: 0,
        });
      this.render();
    } catch {
      this.innerHTML =
        '<p role="alert">Cannot load the catalog. Check your connection and allow local storage, then reopen Binder.</p>';
    }
  }
  render() {
    const { view, pack } = this;
    const list = sets.filter((set) => set.lang === view.lang);
    const date = list[0].date;
    const optionsOpen =
      this.dataset.set || this.querySelector('[data-options]')?.getAttribute('aria-expanded') === 'true';
    const gaps = list
      .filter((s) => s.gap)
      .map((s) => [s.name, s.cards.length, s.gap]);
    const status = catalogStatus();
    this.dataset.size = gallerySize.value;
    const back = btn('‹ Packs', 'back-to-packs');
    if(this.dataset.dex==='wants') {
      this.innerHTML=`<div class="dex-heading">${back}<h1>My Want Cards</h1></div>
        <p class="want-intro"></p>
        <div class="print-list"></div>`;
      this.update(0);
      this.onclick=e=>{
        const id=e.target.closest('[data-entry]')?.dataset.entry;
        if(id)this.showCard(this.data.byId.get(id.toLowerCase()));
      };
      return;
    }
    const heading = this.dataset.dex ? `<div class="dex-heading">
      ${back}
      ${pack ? productArt(productFor('booster'), pack.id) : ''}
      <h1>${pack ? packLabel(pack.id) : 'All cards'}</h1>
    </div>` : '';
    this.innerHTML = heading + `<div class="print-tools">
      <div class="print-title">
        ${this.dataset.dex ? '' : badge}<div>${this.dataset.dex ? '' : '<h1><span>Card </span>Gallery</h1>'}
          <p class="print-summary" aria-live="polite"></p>
          <p class="mini-page"></p>
        </div>
      </div>
      <button type="button" class="search-toggle" aria-expanded="false" aria-controls="gallery-search" aria-label="Find a card" title="Find a card">${glyph('search')}</button>
      <label class="search-box">${glyph('search')}<input id="gallery-search" aria-label="Find a card" type="search" maxlength="90" placeholder="Search" value="${escapeText(view.search)}"></label>
      ${pack ? '' : `<select aria-label="Card set"><option value="">All sets</option>${list.map((set) => `<option value="${escapeText(set.id)}" ${view.set === set.id ? 'selected' : ''}>${escapeText(set.name)} · ${escapeText(set.id)}</option>`).join('')}</select>`}
      <button type="button" data-options aria-expanded="${!!optionsOpen}" aria-controls="gallery-filters" aria-label="Filters" title="Filters">${glyph('filters')}<span>Filters</span></button>
      ${gallerySize.controls()}
      <div class="print-pages"></div>
      <div class="gallery-options" id="gallery-filters" ${optionsOpen ? '' : 'hidden'}>
          <p class="filter-count"></p>
          <div class="price-sort">
            <div class="print-tabs" role="group" aria-label="Sort cards">
              ${orders.map(([id, title]) => `<button type="button" data-order="${id}" aria-pressed="${view.order === id}">${title}</button>`).join('')}
            </div>
            <p role="status" class="price-note"></p>
          </div>
          ${pack ? '' : `<div class="print-tabs" role="group" aria-label="Language">${Object.entries(languages)
            .map(([id, title]) =>
              `<button type="button" data-lang="${id}" aria-pressed="${id === view.lang}">${title}</button>`)
            .join('')}</div>`}
          <div class="print-tabs" role="group" aria-label="Show cards">${filters.map(([id, title]) => `<button type="button" data-filter="${id}" aria-pressed="${view.filter === id}">${title}</button>`).join('')}</div>
    <details class="print-help"><summary>Add your own photos</summary>
      <div data-first-tools hidden>
        <p><b>${firstName}</b> · <span data-first-count></span></p>
        <p>Number your photos 001 through 102. Use JPG, PNG or WebP. Choose the edition shown in your photos.</p>
        <div class="folder-tools">
          <button type="button" data-first-batch>Add 1st Edition scans</button>
          <input type="file" hidden multiple data-first-input ${accept}>
          <button type="button" data-base-batch>Add Base Set photos</button>
          <input type="file" hidden multiple data-base-input ${accept}>
        </div>
        <p data-previews></p>
      </div>
      <div class="folder-tools">
        <button type="button" data-folder>Choose folder</button>
        <button type="button" data-batch>Add files</button>
        <input type="file" hidden multiple webkitdirectory data-folder-input ${accept}>
      </div>
     <p>Choose a folder with a subfolder for each set. Use the set code or name. Inside it, use the card number or a unique card name.</p>
     <p><b>Example folder</b> · base1<br>4.jpg · card 4<br>pack.jpg · wrapper<br>sleeve.jpg · card back<br>box.jpg · Booster Box</p>
     <p>Japanese sets use a prefix, as in ja_S12a/001.jpg. For other boxes use product-trainer.jpg, product-ultra.jpg or product-bundle.jpg inside the set folder.</p>
     <p>For loose files, use IDs such as base1-4.jpg, ja_S12a-001.jpg, pack-base1.jpg or sleeve-base1.jpg. Tap a card to add one photo manually. Use JPG, PNG or WebP up to 12 MB each.</p>
     <p>Packs favor your photos. Checklist marks track physical cards separately from game rewards. Photos and checklist marks stay in this browser, separate from player saves. Anyone using this browser profile can see them.</p>
     <input type="file" hidden multiple data-file-input ${accept}>
    </details>
      </div>
    </div>
    <p class="import-note" role="status"></p>
    <div class="print-list"></div>
    <div class="print-pages bottom-pages"></div>
    ${this.dataset.dex ? back : btn('‹ Binder', 'my-binder', 'gallery-return')}
    <p class="print-sync" data-tcgdex-status>TCGdex · ${count(status.detailsCount)} cards · ${count(status.imageCount)} card images${status.syncedAt ? ' · synced ' + escapeText(status.syncedAt.slice(0, 10)) : ''}</p>
    <details class="print-about"><summary>About this catalog · ${escapeText(date)}</summary>
    <p>Each card number has one listing. A card can have several finishes. Sets without listings and digital Pocket sets are excluded. These counts differ from the reported totals.</p>
    <ul>${gaps.map(([name, num, total]) => `<li>${escapeText(name)} · ${num} of ${total}</li>`).join('')}</ul>
    <p>TCGdex · MIT license · © 2021 TCGdex</p></details>`;
    const options = this.querySelector('[data-options]');
    const panel = this.querySelector('.gallery-options');
    options.onclick = () => {
      panel.hidden = !panel.hidden;
      options.setAttribute('aria-expanded', String(!panel.hidden));
    };
    const input = this.querySelector('input[type=search]');
    const toggle = this.querySelector('.search-toggle');
    const setSearch = (open) => {
      const label = open ? 'Close search' : 'Find a card';
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', label);
      toggle.title = label;
      toggle.innerHTML = glyph(open ? 'close' : 'search');
      (open ? input : toggle).focus({ preventScroll: true });
    };
    toggle.onclick = () => setSearch(toggle.getAttribute('aria-expanded') !== 'true');
    input.onkeydown = (event) => {
      if (toggle.getAttribute('aria-expanded') === 'true' &&
          (event.key === 'Escape' || event.key === 'Enter')) {
        event.preventDefault();
        setSearch(false);
      }
    };
    input.oninput = () => {
      view.search = input.value;
      this.update(0);
    };
    if (!pack) this.querySelector('select').onchange = (e) => {
      view.set = e.target.value;
      this.update(0);
    };
    const folder = this.querySelector('[data-folder-input]');
    this.querySelector('[data-folder]').hidden = !('webkitdirectory' in folder);
    folder.onchange = (e) => this.chooseFolder(e.target);
    const scans = this.querySelector('[data-first-input]');
    this.querySelector('[data-first-batch]').onclick = () => scans.click();
    scans.onchange = () => this.chooseFolder(scans, firstId);
    const base = this.querySelector('[data-base-input]');
    this.querySelector('[data-base-batch]').onclick = () => base.click();
    base.onchange = () => this.chooseFolder(base, 'base1');
    this.querySelector('[data-file-input]').onchange = (e) => {
      const input = e.target;
      const files = Array.from(input.files);
      input.value = '';
      if (files.length)
        this.addBatch(planPhotos(files, this.data.byId, this.photos));
    };
    this.onclick = (e) => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      const { filter, entry, step, batch, sizeChoice, order } = b.dataset;
      if (order) return this.changeOrder(order);
      if (sizeChoice) return gallerySize.choose(b, this);
      if (b.dataset.lang) {
        Object.assign(view, {
          lang: b.dataset.lang,
          set: '',
          search: '',
          page: 0,
        });
        this.render();
        this.querySelector('[data-lang][aria-pressed=true]').focus({
          preventScroll: true,
        });
        return;
      }
      if (filter) {
        view.filter = filter;
        this.querySelectorAll('[data-filter]').forEach((el) =>
          el.setAttribute('aria-pressed', String(el === b)),
        );
        this.update(0);
      } else if (entry) this.showCard(this.data.byId.get(entry.toLowerCase()));
      else if (step) {
        this.update(view.page + Number(step));
        this.closest('main').scrollTop = 0;
        this.querySelector('[data-entry]')?.focus({ preventScroll: true });
      } else if (batch !== undefined)
        this.querySelector('[data-file-input]').click();
      else if (b.hasAttribute('data-folder')) folder.click();
    };
    if (this.dataset.set) {
      this.querySelector('.print-help').open = true;
      delete this.dataset.set;
    }
    this.update(view.page);
  }
  async changeOrder(order) {
    const { view } = this;
    const request = this.orderRequest = {};
    if (order !== 'default' && view.order === 'default') {
      this.querySelector('.price-note').textContent = 'Loading prices…';
      try {
        this.loadingPrices ??= loadPriceIndex();
        const book = await this.loadingPrices;
        if (!this.isConnected || request !== this.orderRequest) return;
        priceBook = book;
      } catch {
        if (this.isConnected && request === this.orderRequest)
          this.querySelector('.price-note').textContent = 'Prices unavailable. Try again later.';
        return;
      } finally {
        this.loadingPrices = null;
      }
    }
    view.order = order;
    this.querySelectorAll('[data-order]').forEach(el =>
      el.setAttribute('aria-pressed', String(el.dataset.order === order)));
    this.update(0);
  }
  update(page) {
    const { view, pack } = this;
    if(this.dataset.dex==='wants') {
      this.results=this.wants.map(id=>this.data.byId.get(id.toLowerCase())).filter(Boolean);
      this.querySelector('.want-intro').textContent=this.results.some(c=>!isLeaguePrint(c.id))
        ? 'New prints stay on this device until they join the league catalog. Tap a card to see if it’s shared.'
        : 'Players can see your list on the leaderboard. Cards leave this list when you collect them.';
      this.querySelector('.print-list').innerHTML=this.results.map(c=>tile(c,!!this.collection[c.id],false,true,this.newCards?.[c.id])).join('') ||
        '<div class="gallery-empty"><h2>No Want Cards yet</h2><p>Open an unowned card in the Pokédex and tap Want Card.</p>'+btn('Browse all cards','browse-pack/all')+'</div>';
      return;
    }
    const firstTools = this.querySelector('[data-first-tools]');
    firstTools.hidden = (pack?.id || view.set) !== firstId;
    if (!firstTools.hidden) {
      const cards = setById[firstId].cards;
      const present = cards.filter(card => this.photos.has(card.id)).length;
      firstTools.querySelector('[data-first-count]').textContent = present + ' of ' + cards.length + ' scans';
      const previews = cards.filter(card => basePhotoPreview(card)).length;
      firstTools.querySelector('[data-previews]').textContent =
        (previews ? previews + (previews === 1 ? ' preview. ' : ' previews. ') : '') +
        'Missing scans can show your Base Set photos with a 1st Edition label. Prices and collections stay separate.';
    }
    const terms = normalize(view.search).trim().split(/\s+/);
    // A pack checklist uses the same print IDs as the draw, even after a filter reset.
    const pool = pack
      ? pack.cards.map(c => this.data.byId.get(c.id.toLowerCase()))
      : this.data.entries;
    const list = pool.filter(
      (c) =>
        c.set.lang === view.lang &&
        (!view.set || c.set.id === view.set) &&
        (view.filter === 'all' ||
          (view.filter === 'photos' && this.photos.has(c.id)) ||
          (view.filter === 'home' && this.atHome.has(c.id)) ||
          (view.filter === 'owned' && this.collection[c.id]) ||
          (view.filter === 'missing' && !this.collection[c.id])) &&
        matchesPrint(c, terms),
    );
    const sorted = view.order !== 'default';
    if (sorted) sortByPrice(list, view.order, priceBook.index);
    this.querySelector('.price-note').textContent = sorted
      ? priceBook.date + ' · Ranked in USD · No price last'
      : '';
    this.results = list;
    const pages = Math.ceil(list.length / pageSize);
    view.page = Math.max(0, Math.min(page, pages - 1));
    const start = view.page * pageSize;
    const filter = filters.find(([id]) => id === view.filter);
    const total = count(list.length) + (list.length === 1 ? ' card' : ' cards');
    this.querySelector('.print-summary').textContent = total;
    this.querySelector('.mini-page').textContent =
      pages > 1 ? (view.page + 1) + ' / ' + pages : '';
    this.querySelector('.filter-count').textContent = [
      total,
      view.lang === 'ja' && languages.ja,
      view.filter !== 'all' && filter[1],
    ].filter(Boolean).join(' · ');
    this.querySelector('.search-toggle').classList.toggle('filtered', !!view.search);
    this.querySelector('[data-options]').classList.toggle(
      'filtered',
      !!view.set || view.lang !== 'en' || view.filter !== 'all' || sorted,
    );
    const grid = this.querySelector('.print-list');
    grid.classList.toggle('photo-grid', view.filter === 'photos');
    grid.innerHTML = list
      .slice(start, start + pageSize)
      .map((c) => tile(c, !!this.collection[c.id], sorted, this.wants.includes(c.id), this.newCards?.[c.id]))
      .join('') || `<div class="gallery-empty">
        ${badge}<h2>${view.filter === 'photos' ? 'No matching photos' : 'No cards found'}</h2>
        <p>${view.filter === 'photos' ? 'Open Filters to add photos.' : 'Try another name or look at all cards.'}</p>
        <button type="button" data-reset>${pack ? 'Show this whole pack' : 'Show all cards'}</button></div>`;
    const reset = grid.querySelector('[data-reset]');
    if (reset) reset.onclick = () => {
      this.orderRequest = null;
      Object.assign(view, { filter: 'all', order: 'default', page: 0, search: '', set: '' });
      this.render();
      this.closest('main').scrollTop = 0;
      const search = this.querySelector('input[type=search]');
      (search.offsetWidth ? search : this.querySelector('.search-toggle')).focus();
    };
    const pager = pages > 1
      ? `<button type="button" aria-label="Previous page" data-step="-1" ${view.page === 0 ? 'disabled' : ''}>${glyph('back')}</button>
        <span>${view.page + 1} / ${pages}</span>
        <button type="button" aria-label="Next page" data-step="1" ${view.page + 1 === pages ? 'disabled' : ''}>${glyph('next')}</button>`
      : '';
    for (const el of this.querySelectorAll('.print-pages')) el.innerHTML = pager;
  }
  chooseFolder(input, numberedSet) {
    const files = Array.from(input.files);
    input.value = '';
    if (!files.length) return;
    const plan = planPhotos(files, this.data.byId, this.photos, numberedSet);
    const dialog = document.createElement('dialog');
    dialog.className = 'print-detail folder-review';
    const total = plan.matches.size;
    dialog.innerHTML = `<h2>${count(total)} matched</h2>
    <p>${numberedSet ? escapeText(setById[numberedSet].name) : count(plan.cards)+' cards · '+count(total - plan.cards)+' packaging photos'}</p>
    ${numberedSet === 'base1' ? '<p>These photos go into the regular Base Set. Matching 1st Edition cards without scans will also show them with a label.</p>' : ''}
    <small>${count(plan.saved)} already added · ${count(plan.skipped - plan.saved)} unmatched, conflicting or too large</small>
    ${
      total
        ? `<p>${numberedSet?'Numbers select the card. Confirm these scans show the correct edition. ':''}Use these files until you reload, or save copies in this browser. Your originals stay untouched.</p>
    <button type="button" class="gold" data-use>Use until reload</button>
    <button type="button" data-save>Save copies · ${plan.bytes < 1048576 ? 'under 1' : count(Math.ceil(plan.bytes / 1048576))} MB</button>`
        : numberedSet ? '<p>Use numbered files such as 004.jpg. Existing scans are kept.</p>'
        : '<p>Try a set folder like base1 with 4.jpg, pack.jpg, sleeve.jpg or box.jpg inside. Existing photos are kept.</p>'
    }
    <button type="button" data-cancel>Cancel</button>`;
    this.append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.querySelector('[data-cancel]').onclick = () => dialog.close();
    if (total) {
      dialog.querySelector('[data-use]').onclick = () => {
        for (const [id, file] of plan.matches) {
          folderPhotos.set(id, file);
          photoIds.add(id);
        }
        dialog.close();
        this.querySelector('.import-note').textContent =
          count(total) + ' linked until reload. Photos open as you play.';
        this.update(0);
      };
      dialog.querySelector('[data-save]').onclick = () => {
        dialog.close();
        this.addBatch(plan);
      };
    }
    dialog.showModal();
  }
  async addBatch({ matches, skipped }) {
    const dialog = document.createElement('dialog');
    dialog.className = 'print-detail';
    dialog.innerHTML =
      '<h2>Saving photos</h2><progress aria-label="Files checked"></progress><p role="status"></p><button type="button">Stop</button>';
    const meter = dialog.querySelector('progress');
    const status = dialog.querySelector('p');
    this.append(dialog);
    let added = 0,
      processed = 0,
      stop = '';
    const cancel = () => {
      stop = 'Stopped. ';
    };
    dialog.querySelector('button').onclick = cancel;
    dialog.oncancel = (e) => {
      e.preventDefault();
      cancel();
    };
    if (matches.size) {
      meter.max = matches.size;
      meter.value = 0;
      dialog.showModal();
    }
    for (const [id, file] of matches) {
      if (!this.isConnected) return;
      if (stop) break;
      try {
        if (!this.photos.has(id)) {
          await uploadPhoto(id, file);
          added++;
        }
      } catch (err) {
        if (err.name === 'QuotaExceededError') stop = 'Storage full. ';
      }
      processed++;
      if (
        processed === 1 ||
        processed % 10 === 0 ||
        processed === matches.size
      ) {
        meter.value = processed;
        status.textContent =
          count(processed) + ' of ' + count(matches.size) + ' checked';
      }
    }
    dialog.close();
    dialog.remove();
    const omitted = skipped + matches.size - added;
    this.querySelector('.import-note').textContent =
      stop +
      count(added) +
      ' added · ' +
      count(omitted) +
      ' skipped.' +
      (stop
        ? ' Choose the folder again to resume.'
        : omitted
          ? ' Check file names, formats and duplicates.'
          : '');
    this.update(this.view.page);
  }
  showCard(c) {
    const { view } = this;
    const dialog = document.createElement('dialog');
    dialog.className = 'print-detail gallery-dialog';
    dialog.setAttribute('aria-labelledby', 'gallery-name');
    this.append(dialog);
    const list = this.results;
    let index = list.indexOf(c);
    let edited = false;
    dialog.onclose = () => {
      dialog.remove();
      const page = Math.floor(index / pageSize);
      if (edited || page !== view.page) this.update(page);
      const buttons = [...this.querySelectorAll('[data-entry]')];
      const target =
        buttons.find((el) => el.dataset.entry === list[index].id) ||
        buttons[index % pageSize] ||
        buttons.at(-1) ||
        this.querySelector('input[type=search], [data-act="back-to-packs"]');
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest' });
    };
    const step = (dir) => {
      if (dialog.hasAttribute('aria-busy') || !list[index + dir]) return;
      index += dir;
      render();
      const next = dialog.querySelector('[data-move="' + dir + '"]:enabled');
      (next || dialog.querySelector('[data-close]')).focus({ preventScroll: true });
    };
    dialog.onkeydown = (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        step(event.key === 'ArrowLeft' ? -1 : 1);
      }
    };
    const render = () => {
      const c = list[index];
      const { id } = c;
      const saved = savedPhotos.has(id);
      const bundled = bundledAssets.has(id);
      const designs = bundledAssets.get(id)?.length || 0;
      const has = this.photos.has(id);
      const source = bundled
        ? saved
          ? 'Bundled asset library image, replaced by your own copy.'
          : 'From the bundled asset library' +
            (designs > 1 ? ' (' + designs + ' supplied designs).' : '.')
        : 'Visible in this browser on the matching card in packs and your collection. Separate from your save.';
      const remove = saved || (has && !bundled);
      const add = !saved && (bundled || !has);
      const rarity = rarityInfo(c);
      const meta = cardMeta(c);
      const setInfo = setMeta(c.set);
      const preview = basePhotoPreview(c);
      const hasArt = has || preview || cardImageUrls(c);
      const stage = meta?.stage && String(meta.stage).replace(/^Stage(\d)$/, 'Stage $1');
      const mainFacts = facts([
        ['Rarity', rarity?.label || 'Unrated'],
        ['Stage', stage],
        ['Artist', meta?.illustrator],
      ]);
      const extraFacts = facts([
        ['Language', languages[c.set.lang]],
        ['Released', setInfo?.releaseDate],
        ['Card ID', id],
        ['Category', meta?.category],
        ['Finishes', variantText(c)],
        ['Set size', c.set.cards.length + ' cards'],
        ['Set code', setInfo?.booster?.code || c.set.code],
      ]);
      const type = meta?.types?.join(' / ') || meta?.category;
      const hp = meta?.hp;
      const owned = this.atHome.has(id);
      const collected = this.collection[id];
      if (collected && this.newCards?.[id]) {
        delete this.newCards[id];
        this.markSeen?.(id);
        edited = true;
      }
      const wanted=this.wants.includes(id);
      const full=!wanted && this.wants.length>=wantLimit;
      const canWant=(!collected || collected===true) && this.changeWant;
      dialog.innerHTML = `<div class="viewer-head">
        <h2 id="gallery-name" aria-live="polite">${escapeText(c.name)}</h2>
        ${flipButton()}
        <button type="button" aria-label="Close" data-close autofocus>${glyph('close')}</button>
      </div>
      <div class="viewer-body">
        <button class="viewer-art" type="button" data-collected="${!!collected}" aria-label="Enlarge card" aria-pressed="false" ${hasArt ? '' : 'disabled'}>
          ${cardFace(c, true)}${hasArt ? glyph('zoom') : ''}
        </button>
        <div class="viewer-info">
          <div class="viewer-overview">
            <p class="viewer-set"><span>#${escapeText(c.num)}</span> ${escapeText(c.set.name)}</p>
            <div class="viewer-stats">
              <span>${collected === true ? 'Unlocked · Not owned' : collected ? 'Owned ×' + collected.count : 'Not collected yet'}</span>
              ${type ? '<span>' + escapeText(type) + '</span>' : ''}
              ${hp != null ? '<span>' + escapeText(hp) + ' HP</span>' : ''}
            </div>
          </div>
          ${canWant?`<div class="want-choice">
            <button type="button" data-want aria-pressed="${wanted}" ${full?'disabled':''}>
              ${wanted?'♥ Remove Want Card':'♡ Want Card'} · ${this.wants.length}/${wantLimit}</button>
            <small>${full?'List full. Remove one in My Want Cards first.':isLeaguePrint(id)?'Visible to players on your leaderboard page.':'Saved on this device until this card joins the league catalog.'}</small>
          </div>`:''}
          ${marketLine(c, 'detail', view.order !== 'default')}
          <dl class="print-facts">${mainFacts}</dl>
          <details class="viewer-extra">
            <summary>More details</summary>
            <dl class="print-facts">${extraFacts}</dl>
            <small>${has ? source : preview ? cardSourceText(c) : hasArt ? 'Card image from TCGdex' : 'No image available'}</small>
            <small>Photos and checkmarks stay on this device, separate from game rewards.</small>
            ${remove ? '<button type="button" data-remove>Remove photo</button>' : ''}
            ${add ? `<button type="button" data-photo>${has ? 'Replace with my photo' : 'Add my photo'}</button><input type="file" hidden ${accept}>` : ''}
          </details>
          <button type="button" data-own aria-pressed="${owned}">${owned ? glyph('check') : ''} I have this card at home</button>
          <p role="status"></p>
        </div>
      </div>
      ${list.length > 1 ? `<div class="viewer-pages">
        <button type="button" data-move="-1" ${!index ? 'disabled' : ''}>${glyph('back')} Back</button>
        <span>${count(index + 1)} / ${count(list.length)}</span>
        <button type="button" data-move="1" ${index === list.length - 1 ? 'disabled' : ''}>Next ${glyph('next')}</button>
      </div>` : ''}`;
      const art = dialog.querySelector('.viewer-art');
      const extra = dialog.querySelector('.viewer-extra');
      extra.ontoggle = () => {
        if (extra.open && extra.isConnected)
          extra.scrollIntoView({ block: 'nearest' });
      };
      art.onclick = () => {
        const enlarged = art.getAttribute('aria-pressed') !== 'true';
        art.setAttribute('aria-pressed', String(enlarged));
        art.setAttribute('aria-label', enlarged ? 'Show details' : 'Enlarge card');
        dialog.querySelector('.viewer-body').scrollTop = 0;
      };
      for (const b of dialog.querySelectorAll('[data-move]'))
        b.onclick = () => step(Number(b.dataset.move));
      const save = async (edit, photoEdit = true) => {
        dialog.setAttribute('aria-busy', 'true');
        const buttons = dialog.querySelectorAll('button:enabled');
        buttons.forEach((b) => (b.disabled = true));
        try {
          await edit();
          edited = true;
          render();
          const details = dialog.querySelector('.viewer-extra');
          details.open = photoEdit;
          const target = photoEdit
            ? details.querySelector('summary')
            : dialog.querySelector('[data-own]');
          target.focus();
        } catch {
          buttons.forEach((b) => (b.disabled = false));
          dialog.querySelector('[role=status]').textContent =
            'Could not save. Check browser space or try a JPG, PNG or WebP up to 12 MB.';
        } finally {
          dialog.removeAttribute('aria-busy');
        }
      };
      dialog.querySelector('[data-close]').onclick = () => dialog.close();
      const wantButton=dialog.querySelector('[data-want]');
      if(wantButton)wantButton.onclick=async()=>{
        if(dialog.ariaBusy==='true')return;
        dialog.setAttribute('aria-busy','true');
        wantButton.disabled=true;
        try {
          this.wants=await this.changeWant(id,!wanted);
          edited=true;
          if(!dialog.isConnected)return;
          if(this.dataset.dex==='wants' && wanted)dialog.close();
          else {
            render();
            dialog.querySelector('[data-want]')?.focus({preventScroll:true});
          }
        } catch {
          wantButton.disabled=false;
          dialog.querySelector('[role=status]').textContent='Could not save your Want Cards. Try again.';
        } finally { dialog.removeAttribute('aria-busy'); }
      };
      dialog.querySelector('[data-own]').onclick = () =>
        save(async () => {
          await access('owned', 'readwrite', (t) =>
            owned ? t.delete(id) : t.put(true, id),
          );
          if (owned) this.atHome.delete(id);
          else this.atHome.add(id);
        }, false);
      const removeButton = dialog.querySelector('[data-remove]');
      if (removeButton) {
        removeButton.onclick = () => {
          removeButton.textContent = 'Confirm removal';
          removeButton.onclick = () =>
            save(async () => {
              await removePhoto(id);
            });
        };
      }
      const input = dialog.querySelector('input[type=file]');
      if (input) {
        dialog.querySelector('[data-photo]').onclick = () => input.click();
        input.onchange = () => {
          const [file] = input.files;
          input.value = '';
          if (file)
            save(async () => {
              await uploadPhoto(id, file);
            });
        };
      }
    };
    render();
    if (this.dataset.card) dialog.querySelector('.viewer-extra').open = true;
    dialog.showModal();
  }
}

customElements.define('local-photo', LocalPhoto);
customElements.define('print-binder', PrintBinder);
