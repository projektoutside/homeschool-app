import { btn, escapeText } from './ui.mjs';

import {
  cards,
  sets,
  setById,
  normalize,
  photoIds,
  languages,
} from './library.mjs';
import { maxPhotoBytes, planPhotos } from './photo-library.mjs';
let storage, catalog;
// File references last for this tab only. They never go into a game save.
const folderPhotos = new Map();
const pageSize = 24;
function loadCatalog() {
  if (!catalog) {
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
export async function refreshPhotos() {
  const ids = await keys('photos');
  photoIds.clear();
  for (const id of ids) {
    folderPhotos.delete(id);
    photoIds.add(id);
  }
  for (const id of folderPhotos.keys()) photoIds.add(id);
}
// Photo files stay in the browser, separate from portable game saves.
async function access(store, mode, action) {
  if (!storage)
    storage = new Promise((resolve, reject) => {
      const req = indexedDB.open('booster-math-print-binder', 1);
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
async function rasterFile(file) {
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
export async function uploadPhoto(id, file) {
  const raster = await rasterFile(file);
  const type = raster.type;
  const src = URL.createObjectURL(raster);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    if (img.naturalWidth * img.naturalHeight > 32000000)
      throw Error('Photo too large');
    // WebKit can decode the file but fail to persist a Blob in IndexedDB.
    const bytes = await raster.arrayBuffer();
    await access('photos', 'readwrite', (t) => t.put({ type, bytes }, id));
    folderPhotos.delete(id);
    photoIds.add(id);
  } finally {
    URL.revokeObjectURL(src);
  }
}
class LocalPhoto extends HTMLElement {
  async connectedCallback() {
    try {
      const id = this.dataset.id;
      const ref = folderPhotos.get(id);
      let blob;
      if (ref) blob = await rasterFile(ref);
      else {
        const file = await access('photos', 'readonly', (t) => t.get(id));
        if (!file) return;
        blob = new Blob([file.bytes], { type: file.type });
      }
      if (!this.isConnected) return;
      const img = new Image();
      img.alt = this.dataset.label;
      img.loading = 'lazy';
      this.url = URL.createObjectURL(blob);
      img.onerror = () => this.unavailable();
      img.src = this.url;
      this.replaceChildren(img);
    } catch {
      this.unavailable();
    }
  }
  unavailable() {
    if (!this.isConnected) return;
    const id = this.dataset.id;
    if (folderPhotos.delete(id)) photoIds.delete(id);
    this.replaceChildren();
    if (this.closest('print-binder')) this.textContent = 'Photo unavailable';
    else this.remove();
  }
  disconnectedCallback() {
    if (this.url) URL.revokeObjectURL(this.url);
  }
}
function photo(c) {
  return `<local-photo data-id="${escapeText(c.id)}" data-label="${escapeText(c.name + ' · ' + c.set.name + ' #' + c.num)}"></local-photo>`;
}
const accept = 'accept="image/jpeg,image/png,image/webp"';
export async function removePhoto(id) {
  if (!folderPhotos.delete(id))
    await access('photos', 'readwrite', (t) => t.delete(id));
  photoIds.delete(id);
}
const count = (n) => n.toLocaleString('en-US');
const filters = [
  ['all', 'All cards'],
  ['owned', 'Owned'],
  ['missing', 'Missing'],
  ['photos', 'Photos'],
];
const view = { lang: 'en', search: '', set: '', filter: 'all', page: 0 };

class PrintBinder extends HTMLElement {
  async connectedCallback() {
    this.innerHTML = '<p role="status">Opening catalog…</p>';
    try {
      this.data = await loadCatalog();
      const [owned] = await Promise.all([keys('owned'), refreshPhotos()]);
      if (!this.isConnected) return;
      this.owned = new Set(owned);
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
      if (this.dataset.lang !== view.lang)
        Object.assign(view, {
          lang: this.dataset.lang,
          set: '',
          search: '',
          page: 0,
        });
      this.render();
    } catch {
      this.innerHTML =
        '<p role="alert">Cannot load the catalog. Check your connection and allow local storage, then reopen My Cards.</p>';
    }
  }
  render() {
    const list = sets.filter((set) => set.lang === view.lang);
    const date = list[0].date;
    const entries = this.data.entries.filter((c) => c.set.lang === view.lang);
    const gaps = list
      .filter((s) => s.gap)
      .map((s) => [s.name, s.cards.length, s.gap]);
    this.innerHTML = `<div class="print-title"><div><small>${languages[view.lang]} · Physical cards</small><h1>Pokémon TCG</h1><p>${count(entries.length)} listings · ${list.length} sets</p></div>${btn('‹ My Cards', 'collection')}</div>
    <div class="print-tabs">${Object.entries(languages)
      .map(
        ([id, title]) =>
          `<button type="button" data-lang="${id}" aria-pressed="${id === view.lang}">${title}</button>`,
      )
      .join('')}</div><div class="print-tools">
    <label>Find a card<input type="search" maxlength="90" placeholder="Name, set, or #number" value="${escapeText(view.search)}"></label>
    <label>Set<select><option value="">All sets</option>${list.map((set) => `<option value="${escapeText(set.id)}" ${view.set === set.id ? 'selected' : ''}>${escapeText(set.name)} · ${escapeText(set.id)}</option>`).join('')}</select></label>
    </div>
    <div class="print-tabs">${filters.map(([id, title]) => `<button type="button" data-filter="${id}" aria-pressed="${view.filter === id}">${title}</button>`).join('')}</div>
    <div class="folder-tools">
      <button type="button" class="gold" data-folder>Choose folder</button>
      <button type="button" data-batch>Add files</button>
      <input type="file" hidden multiple webkitdirectory data-folder-input ${accept}>
    </div>
    <details class="print-help"><summary>How to match cards and packaging</summary>
     <p>Choose a folder with a subfolder for each set. Use the set code or name. Inside it, use the card number or a unique card name.</p>
     <p><b>Example folder</b> · base1<br>4.jpg · card 4<br>pack.jpg · wrapper<br>sleeve.jpg · card back<br>box.jpg · Booster Box</p>
     <p>Japanese sets use a prefix, as in ja_S12a/001.jpg. For other boxes use product-trainer.jpg, product-ultra.jpg or product-bundle.jpg inside the set folder.</p>
     <p>For loose files, use IDs such as base1-4.jpg, ja_S12a-001.jpg, pack-base1.jpg or sleeve-base1.jpg. Tap a card to add one photo manually. Use JPG, PNG or WebP up to 12 MB each.</p>
     <p>Packs favor your photos. Checklist marks track physical cards separately from game rewards. Photos and checklist marks stay in this browser, separate from player saves. Anyone using this browser profile can see them.</p>
     <input type="file" hidden multiple data-file-input ${accept}>
    </details>
    <p class="import-note" role="status"></p>
    <div class="print-summary" aria-live="polite"></div>
    <div class="print-list"></div>
    <div class="print-pages"></div>
    <details class="print-help"><summary>About this catalog · ${escapeText(date)}</summary>
    <p>TCGdex snapshot. Sets without listings are omitted. One listing per card number. Some variants share a number. Digital Pocket sets are excluded. These counts differ from the reported totals.</p>
    <ul>${gaps.map(([name, num, total]) => `<li>${escapeText(name)} · ${num} of ${total}</li>`).join('')}</ul>
    <p>TCGdex · MIT license · © 2021 TCGdex</p></details>`;
    this.querySelector('input[type=search]').oninput = (e) => {
      view.search = e.target.value;
      this.update(0);
    };
    this.querySelector('select').onchange = (e) => {
      view.set = e.target.value;
      this.update(0);
    };
    const folder = this.querySelector('[data-folder-input]');
    this.querySelector('[data-folder]').hidden = !('webkitdirectory' in folder);
    folder.onchange = (e) => this.chooseFolder(e.target);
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
      const { filter, entry, step, batch } = b.dataset;
      if (b.dataset.lang) {
        Object.assign(view, {
          lang: b.dataset.lang,
          set: '',
          search: '',
          page: 0,
        });
        this.render();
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
  update(page) {
    const terms = normalize(view.search).trim().split(/\s+/);
    const list = this.data.entries.filter(
      (c) =>
        c.set.lang === view.lang &&
        (!view.set || c.set.id === view.set) &&
        (view.filter === 'all' ||
          (view.filter === 'photos'
            ? this.photos.has(c.id)
            : this.owned.has(c.id) === (view.filter === 'owned'))) &&
        terms.every((term) =>
          term.startsWith('#')
            ? c.search.split(' ').includes(term)
            : c.search.includes(term),
        ),
    );
    const pages = Math.ceil(list.length / pageSize);
    view.page = Math.max(0, Math.min(page, pages - 1));
    const start = view.page * pageSize;
    this.querySelector('.print-summary').textContent =
      `${count(list.length)} matches · ${count(this.owned.size)} owned overall`;
    this.querySelector('.print-list').classList.toggle(
      'photo-grid',
      view.filter === 'photos',
    );
    this.querySelector('.print-list').innerHTML =
      list
        .slice(start, start + pageSize)
        .map(
          (c) =>
            `<button type="button" data-entry="${escapeText(c.id)}">${view.filter === 'photos' ? photo(c) : ''}<span class="print-num">#${escapeText(c.num)}</span><span><b>${escapeText(c.name)}</b><small>${escapeText(c.set.name)}</small></span><span class="print-status">${view.filter !== 'photos' && this.photos.has(c.id) ? 'Photo ' : ''}${this.owned.has(c.id) ? '✓ Owned' : '›'}</span></button>`,
        )
        .join('') || '<p>No matches. Try a different name, set or filter.</p>';
    this.querySelector('.print-pages').innerHTML =
      pages > 1
        ? `<button type="button" data-step="-1" ${!view.page ? 'disabled' : ''}>‹ Prev</button><span>${view.page + 1} / ${pages}</span><button type="button" data-step="1" ${view.page + 1 === pages ? 'disabled' : ''}>Next ›</button>`
        : '';
  }
  chooseFolder(input) {
    const files = Array.from(input.files);
    input.value = '';
    if (!files.length) return;
    const plan = planPhotos(files, this.data.byId, this.photos);
    const dialog = document.createElement('dialog');
    dialog.className = 'print-detail folder-review';
    const total = plan.matches.size;
    dialog.innerHTML = `<h2>${count(total)} matched</h2>
    <p>${count(plan.cards)} cards · ${count(total - plan.cards)} packaging photos</p>
    <small>${count(plan.saved)} already added · ${count(plan.skipped - plan.saved)} unmatched, conflicting or too large</small>
    ${
      total
        ? `<p>Use files directly from this folder until you reload, or save copies in this browser. Your originals stay untouched.</p>
    <button type="button" class="gold" data-use>Use until reload</button>
    <button type="button" data-save>Save copies · ${plan.bytes < 1048576 ? 'under 1' : count(Math.ceil(plan.bytes / 1048576))} MB</button>`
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
    this.update(view.page);
  }
  showCard(c) {
    const dialog = document.createElement('dialog');
    dialog.className = 'print-detail';
    this.append(dialog);
    const { id } = c;
    dialog.onclose = () => {
      dialog.remove();
      this.update(view.page);
      [...this.querySelectorAll('[data-entry]')]
        .find((el) => el.dataset.entry === id)
        ?.focus({ preventScroll: true });
    };
    const render = () => {
      dialog.innerHTML = `<small>${escapeText(c.set.name)} · #${escapeText(c.num)}</small>
       <h2>${escapeText(c.name)}</h2>
       <p>Card ID · ${escapeText(id)}</p>
       ${this.photos.has(id) ? photo(c) : ''}
       <button type="button" data-own aria-pressed="${this.owned.has(id)}">${this.owned.has(id) ? '✓ Owned · Unmark' : 'Mark as owned'}</button>
       ${this.photos.has(id) ? '<button type="button" data-remove>Remove photo</button>' : `<button type="button" data-photo>Add my photo</button><input type="file" hidden ${accept}><small>Visible in this browser on the matching card in your packs and binder. Separate from your save.</small>`}
       <p role="status"></p><button type="button" data-close>Close</button>`;
      const save = async (edit) => {
        dialog.querySelectorAll('button').forEach((b) => (b.disabled = true));
        try {
          await edit();
          render();
        } catch {
          dialog
            .querySelectorAll('button')
            .forEach((b) => (b.disabled = false));
          dialog.querySelector('[role=status]').textContent =
            'Could not save. Check browser space or try a JPG, PNG or WebP up to 12 MB.';
        }
      };
      dialog.querySelector('[data-close]').onclick = () => dialog.close();
      dialog.querySelector('[data-own]').onclick = () =>
        save(async () => {
          const owned = this.owned.has(id);
          await access('owned', 'readwrite', (t) =>
            owned ? t.delete(id) : t.put(true, id),
          );
          if (owned) this.owned.delete(id);
          else this.owned.add(id);
        });
      if (this.photos.has(id)) {
        const remove = dialog.querySelector('[data-remove]');
        remove.onclick = () => {
          remove.textContent = 'Confirm removal';
          remove.onclick = () =>
            save(async () => {
              await removePhoto(id);
            });
        };
      } else {
        const input = dialog.querySelector('input');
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
    dialog.showModal();
  }
}

customElements.define('local-photo', LocalPhoto);
customElements.define('print-binder', PrintBinder);
