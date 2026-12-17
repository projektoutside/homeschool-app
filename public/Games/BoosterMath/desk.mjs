import { saveKey } from './save-slot.mjs';
import { furniture, ornaments, pieceArt, shortcuts, sprite, roomBackground, starterProps, walls } from './desk-art.mjs';
import { icon, showcase } from './collectibles.mjs';
import { escapeText, setById } from './library.mjs';
import { ballStyles, boosterTier, productFor, rules } from './catalog.mjs';
import { rasterFile } from './photo-library.mjs';
import { ballArt, shopView, totalPoints, energyMeter } from './desk-shop.mjs';
import {avatarArt,jar} from './adventure-view.mjs';
import { counterBall } from './counter-balls.mjs';
import { cardBalances } from './card-market.mjs';
import { ballInventory } from './vault.mjs';
import { readyQuests } from './progress.mjs';
import { deskLuck, ownsProp, packChances } from './luck.mjs';
import { propArt } from './prop-art.mjs';
import { installPackaging } from './packaging.mjs';
import { prizeArt, readyProducts } from './products.mjs';

const key = saveKey('layout');
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const defaults = () => ({ wall: 'studio', light: true, items: {} });
const names = new Map(furniture.map((item) => [item.id, item]));
const movable = new Set(ornaments.map(({ id }) => id));
const menus = new Set(shortcuts.map(({ id }) => id));
const bottomRow = ['binder', 'play', 'dex'];
const rowHeight = Math.max(...bottomRow.map(id => names.get(id).rect[3]));
const clone = (layout) => JSON.parse(JSON.stringify(layout));

function readLayout() {
  const result = defaults();
  try {
    const data = JSON.parse(localStorage.getItem(key));
    if (walls.some((w) => w.id === data?.wall) || data?.wall === 'photo')
      result.wall = data.wall;
    result.light = data?.light !== false;
    // Older layouts could also contain positions and sizes for menu buttons.
    for (const { id, classic } of ornaments) {
      if (!classic) continue;
      const pos = data?.items?.[id];
      if (!pos) continue;
      const item = result.items[id] = {};
      for (const field of ['x', 'y', 'size', 'order']) {
        if (Number.isFinite(pos[field])) item[field] = clamp(pos[field], 0, 1000);
      }
      if (pos.hidden === true) item.hidden = true;
      if (id === 'lamp' && ballStyles.some(b => b.id === pos.ball)) item.ball = pos.ball;
    }
  } catch { /* A damaged layout never blocks the player's game. */ }
  return result;
}

// The wallpaper is local to this browser and is never included in player exports.
async function wallStore(file) {
  // Keep the bytes for WebKit versions that can't persist a Blob.
  const photo = file && { type: file.type, bytes: await file.arrayBuffer() };
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(saveKey('walls'), 1);
    request.onupgradeneeded = () => request.result.createObjectStore('images');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('images', file ? 'readwrite' : 'readonly');
      const store = tx.objectStore('images');
      const call = photo ? store.put(photo, 'wall') : store.get('wall');
      tx.oncomplete = () => resolve(call.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}

let saved = readLayout();
let draft;
let savedUrl = '';
let background;
function paint(layout, photo = savedUrl) {
  const wall = walls.find((w) => w.id === layout.wall);
  background.dataset.wall = wall?.id || (photo ? 'photo' : 'studio');
  background.style.setProperty('--paint', wall?.paint || (photo ? `url("${photo}")` : walls[0].paint));
  document.getElementById('shell').dataset.lamp = layout.light ? 'on' : 'off';
}

export function setUpRoom() {
  installPackaging();
  document.querySelector('#shell').insertAdjacentHTML('afterbegin', roomBackground());
  background = document.querySelector('.room-backdrop');
  paint(saved);
  wallStore().then((photo) => {
    if (!photo?.bytes) return;
    savedUrl = URL.createObjectURL(new Blob([photo.bytes], {type: photo.type}));
    if (!document.querySelector('collector-desk[editing]')) paint(saved);
  }).catch(() => {});
}

const arrows = `<svg class="symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 5 3-3 3 3M5 9l-3 3 3 3m10 4-3 3-3-3m10-4 3-3-3-3M12 2v20M2 12h20"/></svg>`;
const person = `<svg viewBox="0 0 24 24" class="symbol" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 6 0 0 1 16 0v2Z"/></svg>`;

// Animate only the moving layer. The prop's hit area and saved position stay put.
function propEffect({ id, rect, path }) {
  const layer = ['plant', 'pencils', 'stack'].includes(id) ? sprite(rect, path) : '';
  return `<span aria-hidden="true" class="prop-fx">${layer}</span>`;
}

const reactions = {
  plant: { transform: ['rotate(0)', 'rotate(12deg)', 'rotate(-8deg)', 'rotate(4deg)', 'rotate(-2deg)', 'rotate(0)'] },
  pencils: { transform: ['rotate(0)', 'rotate(-10deg)', 'rotate(6deg)', 'rotate(-4deg)', 'rotate(0)'] },
  lamp: { opacity: [0, 1, .65, 0], transform: ['scale(.6)', 'scale(1.3)'] },
  mat: { opacity: [0, 1, .8, 0], transform: ['scale(.2)', 'scale(2.9)'] },
  stack: { transform: ['none', 'translate(-13%, -15%) rotate(-5deg)', 'translate(8%, -9%) rotate(3deg)', 'none'] },
  figure: { backgroundPosition: ['140% 50%', '-40% 50%'], opacity: [0, 1, 1, 0] },
};

function animateProp(button) {
  const { motion, quality } = button.closest('#shell').dataset;
  if (quality === 'light' || motion === 'reduced' ||
      (motion === 'system' && matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
  const layer = button.querySelector('.prop-fx');
  const id = button.dataset.piece;
  for (const running of layer.getAnimations()) running.cancel();
  layer.animate(reactions[id] ?? {
    transform:['none','translateY(-14%) rotate(-9deg)','translateY(-9%) rotate(7deg)','none'],
    filter:['none','brightness(1.6) drop-shadow(0 0 7px #ffff95)','none'],
  }, {
    duration: id === 'pencils' ? 470 : 720,
    easing: 'ease-out',
  });
}

function piece(item, resume, rewards) {
  const { id, name, action, ball } = item;
  const style = ball && ballStyles.find(b => b.counter === id);
  const label = ball ? style.name : id === 'play' && resume ? 'Play · Resume' : name;
  const group = ball ? 'counter' : menus.has(id) ? 'shortcut' : 'prop';
  const command = group === 'prop' ? '' : `data-act="${ball ? 'summon/' + style.id : action}"`;
  const art = item.luck && !item.classic ? '<span class="prop-fx">' + propArt(item,'room') + '</span>' : ball
    ? `<span class="ball-count">${counterBall(id)}<b aria-hidden="true"></b></span>`
    : pieceArt(item, 'desk');
  return `<button type="button" class="room-piece ${group}" data-piece="${id}" ${command} aria-label="${label}" title="${label}">
    <span class="piece-art">${art}${item.classic ? propEffect(item) : ''}</span>
    ${id === 'quests' && rewards ? '<span class="quest-ready">' + rewards + '</span>' : ''}
  </button>`;
}

// Refresh in place so spending a ball keeps the current desk edit and focus.
export function updateDeskInventory(s, storeProps) {
  const desk = document.querySelector('collector-desk');
  if (!desk) return;
  desk.journey = s.journey;
  const points = desk.points.querySelector('b');
  points.textContent = s.journey.points.toLocaleString('en-US');
  points.style.setProperty('--digits', points.textContent.length);
  // Keep the live desk, draft, focus and drag handlers when a purchase completes.
  for (const prop of ornaments) {
    if (!s.journey.charms?.items[prop.id] || desk.items.has(prop.id)) continue;
    desk.layout.items[prop.id] = clone(s.journey.charms.items[prop.id]);
    desk.plane.insertAdjacentHTML('beforeend', piece(prop));
    desk.items.set(prop.id, desk.plane.lastElementChild);
    desk.styleBox.querySelector('select').add(new Option(prop.name, prop.id));
  }
  if (storeProps) {
    desk.storeProps = storeProps;
    if (!desk.editing) Object.assign(desk.layout.items, clone(s.journey.charms?.items || {}));
  }
  desk.place();
  const {total} = deskLuck(s.journey.charms);
  const inventory = ballInventory(s.journey);
  for (const ball of ballStyles) {
    const button = desk.querySelector(`[data-piece="${ball.counter}"]`);
    const count = inventory[ball.id];
    const value = button.querySelector('.ball-count b');
    value.textContent = count > 9999 ? '9999+' : '×' + count;
    value.style.setProperty('--length', value.textContent.length);
    button.toggleAttribute('data-empty', !count);
    button.title = count
      ? `Summon · ${ball.name} · ${count} left · ${packChances(ball,total).map(t => t.chance + '% ' + t.name).join(' · ')}`
      : `${ball.name} · 0 left · How to earn more`;
    button.setAttribute('aria-label', button.title);
  }
}

function deskDock(s) {
  return `<div class="desk-dock">
    <div class="desk-controls">
      <button type="button" data-act="profile" title="Player profile">${s.journey.equipped.avatar?avatarArt(s.journey.equipped.avatar):person}<span>${escapeText(s.name)}</span></button>
      <button type="button" data-desk="arrange">${arrows} Edit desk</button>
      <button type="button" data-act="settings" aria-label="Settings" title="Settings">${icon('settings')}</button>
    </div>
    ${cardBalances(s)}
  </div>`;
}

function stashTile({ pack, product, left, action }) {
  const set = setById[pack];
  const round = product === 'round';
  const item = productFor(round ? 'booster' : product);
  const tier = item.id === 'booster' && boosterTier(pack);
  const quantity = left > 1 ? `<b>${left} left</b>` : '';
  return `<button type="button" data-act="${escapeText(action)}" style="--tint:${tier ? tier.color : item.color}">
    <span class="stash-art prize-art">${prizeArt(item, pack)}${quantity}</span>
    <span class="stash-label">${escapeText(set.name)}${set.lang === 'ja' ? ' · JP' : ''}<small>${tier ? tier.name + ' pack' : item.name}</small></span>
    <strong>Open ${round ? rules.packSize : rules.collectorSize} cards ›</strong></button>`;
}

export function showStash(s, page = 0) {
  const dialog = document.querySelector('[data-window=stats]');
  const list = dialog.querySelector('.summon-list');
  // Keep the saved index for each prize even when a newer single pack is first.
  const rows = [], singles = [];
  s.summons.forEach((item, i) => {
    const group = productFor(item.product).count > 1 ? rows : singles;
    group.push({ ...item, action: 'open-summon/' + i });
  });
  // Shelf unlocks share the shelf's remaining packs and selected set.
  for (const item of readyProducts(s)) {
    if (item.count === 1) continue;
    rows.push({
      pack: s.selected, product: item.id, left: item.count - (s.productOpens[item.id] ?? 0),
      action: 'stash-product/' + item.id,
    });
  }
  rows.push(...singles);
  const rounds = new Map();
  for (const { id } of s.packs) rounds.set(id, (rounds.get(id) || 0) + 1);
  for (const [pack, left] of rounds)
    rows.push({ pack, left, product: 'round', action: 'stash-open/' + pack });

  const batch = 12;
  const last = Math.max(0, Math.ceil(rows.length / batch) - 1);
  page = clamp(page, 0, last);
  list.innerHTML = rows.slice(page * batch, (page + 1) * batch).map(stashTile).join('');
  dialog.querySelector('.stash-pages').innerHTML = last ? `
    <button type="button" data-act="stash-page/${page - 1}" ${!page ? 'disabled' : ''}>‹ Back</button>
    <span>${page + 1} / ${last + 1}</span>
    <button type="button" data-act="stash-page/${page + 1}" ${page === last ? 'disabled' : ''}>Next ›</button>` : '';
  if (!dialog.open) dialog.showModal();
  else list.firstElementChild?.focus({ preventScroll: true });
  dialog.scrollTop = list.scrollTop = 0;
}

export function deskHome(s) {
  return `<collector-desk aria-label="Booster Math desk">
    ${deskDock(s)}
    <div class="desk-plane">
      ${totalPoints(s.journey.points)}
      ${energyMeter}
      <button class="luck-readout" type="button" data-desk="luck"></button>
      <div class="luck-preview" role="status" hidden></div>
      ${s.journey.equipped.decor?jar():''}
      ${furniture.filter(item => !item.luck || ownsProp(s.journey, item))
        .map((item) => piece(item, s.session || s.reveal || s.journey.run, item.id === 'quests' && readyQuests(s))).join('')}
    </div>
    <div class="desk-edit-bar" hidden>
      <button type="button" data-desk="cancel">Cancel</button>
      <button type="button" data-desk="undo">Undo</button>
      <button type="button" data-desk="style">Style</button>
      <button type="button" data-desk="reset">Reset</button>
      <button type="button" data-desk="save">Save</button>
    </div>
    <div class="desk-tip" role="status"></div>
    <dialog data-window="shop" data-set="${escapeText(s.selected)}" aria-labelledby="shop-title"></dialog>
    <dialog data-window="stats" aria-label="My stash">
      <div class="stash-title"><h2>My stash</h2><button type="button" data-desk="close" aria-label="Close">×</button></div>
      <div class="summon-list" role="group" aria-label="Unopened packs"></div>
      <div class="stash-pages"></div>
    </dialog>
    <dialog data-window="showcase" aria-label="Card display">
      <h2>Card display</h2>
      <div class="desk-display">${showcase(s)}</div>
      <p>Star a card in your Binder to put it on display.</p>
      <button type="button" data-act="my-binder">Binder</button>
      <button type="button" data-desk="close">Close</button>
    </dialog>
    <dialog data-window="style" aria-label="Style my desk">
      <h2>Style my desk</h2>
      <p>Wallpaper</p>
      <div class="wall-choices">${walls.map((wall) =>
        `<button type="button" data-wall-choice="${wall.id}" style="--sample:${wall.paint}">${wall.name}</button>`).join('')}
        <button type="button" data-wall-choice="photo" hidden>My photo</button>
      </div>
      <button type="button" data-desk="upload">Choose a wallpaper…</button>
      <input type="file" accept="image/jpeg,image/png,image/webp" hidden>
      <small data-file-note>Stays on this device · JPG, PNG or WebP</small>
      <label>Desk item<select aria-label="Desk item">${ornaments.filter(p => ownsProp(s.journey, p)).map(({id,name}) =>
        `<option value="${id}">${name}</option>`).join('')}</select></label>
      <label class="lamp-setting"><input type="checkbox" data-lamp-switch> Lamp on</label>
      <label>Size <output></output><input aria-label="Item size" type="range" min="75" max="130" step="5"></label>
      <div class="duo">
        <button type="button" data-desk="hide">Hide item</button>
        <button type="button" data-desk="restore">Put back</button>
      </div>
      <button type="button" data-desk="close">Done</button>
    </dialog>
  </collector-desk>`;
}

// Default anchors follow the reference. Keep circular objects round as the room widens.
function placement(item, pos, w, h, dockSpace) {
  const { id, rect, ball } = item;
  const [left, top, width, height] = rect;
  const prop = movable.has(id);
  const wide = w / h > 1.25;
  const short = wide && h < 520;
  const inRow = bottomRow.includes(id);
  const k = clamp(pos.size ?? 1, .75, 1.3);
  const sx = w / 1086, sy = h / 1448;
  const unit = Math.min(sx * 1.32, sy * (short ? 1.48 : wide ? 1.2 : 1));
  let scale = prop ? Math.min(sx, sy * (wide ? 1.4 : 1.15)) : unit;
  if (ball) scale = Math.min(scale, sy * (short ? 1.27 : 1.02));
  if (short && inRow) scale = sy * 1.2;
  let pw = width * scale * k;
  let ph = height * scale * k;
  let x = (left + width / 2) * sx;
  let y = (top + height / 2) * sy;
  if (prop) {
    if (id === 'mat') {
      pw = Math.min(width * sx, 7.6 * height * sy) * k;
      ph = height * Math.min(sy, sx * 1.32) * k;
      y = .584 * h;
    } else {
      y = (top + height) * sy - ph / 2;
    }
  } else if (inRow) {
    if (short) x = ({ binder: .19, play: .5, dex: .81 })[id] * w;
    y = h * .78;
  } else if (short) {
    const positions = {
      shop: [.105,.17], stash: [.29,.17], quests: [.49,.17],
      bank: [.895,.055], cards: [.895,.14], gems: [.895,.225], badges: [.895,.31],
    };
    x = positions[id][0] * w;
    y = positions[id][1] * h;
  } else if (wide) {
    if (id === 'shop') y = .095 * h;
    if (id === 'stash') y = .24 * h;
  }
  // Keep the three buttons level when a short screen brings the dock up.
  const boundary = h - Math.max(inRow && short ? 48 : 52, h * .115, dockSpace);
  const xmin = pw / 2 + 3, xmax = w - xmin;
  const ymin = prop ? h * .51 - ph / 2 : ph / 2 + 3;
  const ymax = boundary - (inRow ? rowHeight * scale : ph) / 2;
  if (pos.x != null) x = pos.x * w;
  if (pos.y != null) y = pos.y * h;
  return { x: clamp(x, xmin, xmax), y: clamp(y, ymin, ymax), w: pw, h: ph };
}

class CollectorDesk extends HTMLElement {
  connectedCallback() {
    this.layout = draft?.layout ?? clone(saved);
    this.items = new Map([...this.querySelectorAll('[data-piece]')].map((el) => [el.dataset.piece, el]));
    this.plane = this.querySelector('.desk-plane');
    this.points = this.querySelector('.desk-points');
    this.energy = this.querySelector('.desk-energy');
    this.luckLabel = this.querySelector('.luck-readout');
    this.luckPreview = this.querySelector('.luck-preview');
    this.shop = this.querySelector('[data-window=shop]');
    this.dock = this.querySelector('.desk-dock');
    this.arrange = this.dock.querySelector('[data-desk=arrange]');
    this.editor = this.querySelector('.desk-edit-bar');
    this.styleBox = this.querySelector('[data-window=style]');
    this.selected = draft?.selected ?? (this.items.has('lamp') ? 'lamp' : 'figure');
    this.history = [];
    this.resize = new ResizeObserver(() => this.place());
    this.resize.observe(this.plane);
    this.resize.observe(this.dock);
    if (draft) {
      this.pendingFile = draft.photo;
      if (this.pendingFile) this.pendingUrl = URL.createObjectURL(this.pendingFile);
      this.edit(true, draft.history);
      draft = null;
    } else this.place();
    this.onclick = (e) => this.clickDesk(e);
    this.onkeydown = (e) => this.keyDesk(e);
    this.plane.onpointerdown = (e) => this.grab(e);
    this.plane.onpointermove = (e) => this.move(e);
    this.plane.onpointerup = (e) => this.drop(e);
    this.plane.onpointercancel = (e) => this.drop(e, true);
    this.plane.onlostpointercapture = (e) => this.drop(e, true);
    this.interruptDrag = () => {
      if (this.drag) this.drop({pointerId:this.drag.pointer}, true);
    };
    window.addEventListener('blur', this.interruptDrag);
    document.addEventListener('visibilitychange', this.interruptDrag);
    this.styleBox.querySelector('select').onchange = (e) => {
      this.selected = e.target.value;
      this.controls();
      this.place();
    };
    this.styleBox.querySelector('[data-lamp-switch]').onchange = (e) => {
      this.remember();
      this.layout.light = e.target.checked;
      this.place();
    };
    const size = this.styleBox.querySelector('[type=range]');
    size.oninput = () => {
      if (!this.scaling) this.remember();
      this.scaling = true;
      this.item().size = Number(size.value) / 100;
      this.controls();
      this.place();
    };
    size.onchange = () => { this.scaling = false; };
    this.styleBox.querySelector('[type=file]').onchange = (e) => this.upload(e.target);
    this.styleBox.onclose = () => this.tip('Drag a desk prop to move it');
  }
  openShop(page = '') {
    const shop = this.shop;
    shop.dataset.category = page;
    shop.innerHTML = shopView(page, this.layout, shop.dataset.set, this.pendingUrl || savedUrl, this.journey);
    if (!shop.open) shop.showModal();
    shop.scrollTop = 0;
    shop.querySelector('.shop-tile').focus({ preventScroll: true });
  }
  previewChoice({propChoice, paperChoice, ballChoice}, purchased = false) {
    if (this.shop.open) this.shop.close();
    if (purchased) this.purchase = propChoice;
    if ((propChoice && !this.items.has(propChoice)) || (ballChoice && !this.items.has('lamp'))) return;
    if (propChoice || ballChoice) this.selected = propChoice || 'lamp';
    if (!this.editing) this.edit(true);
    if (paperChoice) {
      this.changeWall(paperChoice);
    } else if (propChoice || ballChoice) {
      if (ballChoice || this.hidden(this.selected)) {
        this.remember();
        this.item().hidden = false;
        if (ballChoice) this.item().ball = ballChoice;
      }
      this.place();
      this.items.get(this.selected).focus({ preventScroll: true });
    } else {
      this.controls();
      this.styleBox.showModal();
      this.styleBox.querySelector('[type=file]').click();
      return;
    }
    this.tip(purchased ? '' : propChoice ? 'Drag your prop, then tap Save' : 'Tap Save to keep it');
  }
  disconnectedCallback() {
    window.removeEventListener('blur', this.interruptDrag);
    document.removeEventListener('visibilitychange', this.interruptDrag);
    this.resize.disconnect();
    clearTimeout(this.timer);
    // Navigation stays available while editing. Only Save writes the changes.
    if (this.editing && this.history.length) {
      draft = { layout: this.layout, history: this.history, selected: this.selected, photo: this.pendingFile };
    }
    this.discardPhoto();
    paint(saved);
  }
  item() {
    return this.layout.items[this.selected] ??= {};
  }
  hidden(id) {
    const pos = this.layout.items[id];
    return pos ? !!pos.hidden : !!this.journey?.charms?.items[id];
  }
  charmItems() {
    const owned = this.journey?.charms?.items || {};
    return Object.fromEntries(Object.keys(owned).map(id => [id, this.layout.items[id] ?? {hidden:true}]));
  }
  showLuck() {
    const charms = this.journey?.charms;
    const {total, group, bonus} = deskLuck(charms && {seed:charms.seed, items:this.charmItems()});
    const badge = this.boxes.get('badges');
    if (!badge) return;
    const label = this.luckLabel;
    label.style.left = badge.x + 'px';
    label.style.top = (badge.y + badge.h / 2) + 'px';
    const text = '✦ Luck ' + total + '%';
    if (label.textContent !== text) label.textContent = text;
    const preview = this.luckPreview;
    preview.hidden = !this.editing || !charms;
    if (!preview.hidden) {
      const detail = group.map(p => p.name).join(' + ') || 'Add lucky props in the shop';
      const line = this.purchase && !this.hidden(this.purchase)
        ? names.get(this.purchase).name + ' is yours! Drag it, then tap Save.'
        : 'Preview · ' + detail + (bonus ? ' · Mix +' + bonus + '%' : '');
      if (preview.textContent !== line) preview.textContent = line;
    }
  }
  tip(text) {
    clearTimeout(this.timer);
    this.querySelector('.desk-tip').textContent = text;
    this.timer = setTimeout(() => {
      this.querySelector('.desk-tip').textContent = '';
    }, 2500);
  }
  remember() {
    this.history.push(clone(this.layout));
    if (this.history.length > 40) this.history.shift();
    this.editor.querySelector('[data-desk=undo]').disabled = false;
  }
  place(moving = false) {
    const { clientWidth: w, clientHeight: h } = this.plane;
    if (!w || !h) return;
    if (!moving) {
      this.boxes = new Map();
      this.dockSpace = this.plane.getBoundingClientRect().bottom - this.dock.getBoundingClientRect().top + 5;
    }
    let counterShift = 0;
    for (const [id, el] of this.items) {
      if (moving && id !== this.selected) continue;
      const prop = movable.has(id);
      const pos = prop ? this.layout.items[id] || {} : {};
      el.hidden = this.hidden(id);
      if (el.hidden) continue;
      const box = placement(names.get(id), pos, w, h, this.dockSpace);
      if (id === 'bank' && !(w / h > 1.25 && h < 520)) {
        const top = this.energy.offsetTop + this.energy.offsetHeight + 4;
        counterShift = Math.max(0, top - (box.y - box.h / 2));
      }
      if (names.get(id).ball) box.y += counterShift;
      if (id === 'shop') {
        box.y = Math.max(box.y, this.points.offsetTop + this.points.offsetHeight + 4 + box.h / 2);
      }
      if (id === 'stash' && !(w / h > 1.25 && h < 520)) {
        const shop = this.boxes.get('shop');
        box.y = Math.max(box.y, shop.y + (shop.h + box.h) / 2 + 5);
      }
      if (prop) {
        for (const button of bottomRow) {
          const target = this.boxes.get(button);
          if (Math.abs(box.x - target.x) < (box.w + target.w) / 2)
            box.y = Math.min(box.y, target.y - (box.h + target.h) / 2 - 2);
        }
      }
      this.boxes.set(id, box);
      const active = this.editing && id === this.selected;
      el.classList.toggle('picked', active);
      el.style.left = (box.x - box.w / 2) + 'px';
      el.style.top = (box.y - box.h / 2) + 'px';
      el.style.width = box.w + 'px';
      el.style.height = box.h + 'px';
      el.style.zIndex = !prop ? 2100 : active ? 2000 : id === 'mat' ? 1 : 2 + (pos.order || 0);
      if (id === 'lamp') {
        const ball = pos.ball || 'red';
        if (el.dataset.ball !== ball) {
          el.dataset.ball = ball;
          el.querySelector('.lamp-ball')?.remove();
          if (ball !== 'red') el.querySelector('.prop-fx').insertAdjacentHTML(
            'beforebegin', `<span class="lamp-ball">${ballArt(ball)}</span>`,
          );
        }
        background.style.setProperty('--lamp-x', (100 * box.x / w) + '%');
      }
    }
    this.showLuck();
    if (moving) return;
    background.classList.toggle('no-lamp', !this.items.has('lamp') || this.hidden('lamp'));
    paint(this.layout, this.pendingUrl || savedUrl);
  }
  edit(on, history = []) {
    if (!on) this.purchase = null;
    if (on) for (const fx of this.querySelectorAll('.prop-fx')) {
      for (const running of fx.getAnimations()) running.cancel();
    }
    this.editing = on;
    this.toggleAttribute('editing', on);
    this.editor.hidden = !on;
    this.dock.inert = on;
    this.history = history;
    this.editor.querySelector('[data-desk=undo]').disabled = !history.length;
    this.place();
    if (on) {
      this.tip('Drag the outlined desk props');
      this.editor.querySelector('[data-desk=style]').focus({ preventScroll: true });
    } else {
      this.arrange.focus({ preventScroll: true });
    }
  }
  grab(e) {
    const el = e.target.closest('.room-piece.prop');
    if (!this.editing || !el || this.drag || this.saving || !e.isPrimary || e.button !== 0) return;
    this.selected = el.dataset.piece;
    this.place();
    const box = this.boxes.get(this.selected);
    try { el.setPointerCapture(e.pointerId); } catch { return; }
    this.drag = { pointer: e.pointerId, x: e.clientX, y: e.clientY, box, el };
    el.focus({ preventScroll: true });
    e.preventDefault();
  }
  move(e) {
    const d = this.drag;
    if (!d || d.pointer !== e.pointerId) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 3) return;
    if (!d.moved) {
      this.remember();
      d.moved = true;
      this.tip('');
      this.item().order = Math.min(1000, 1 + Math.max(0, ...Object.values(this.layout.items).map((it) => it.order || 0)));
    }
    this.position(d.box.x + dx, d.box.y + dy);
  }
  position(x, y) {
    const item = this.item();
    item.x = clamp(x / this.plane.clientWidth, 0, 1);
    item.y = clamp(y / this.plane.clientHeight, 0, 1);
    this.place(true);
    const box = this.boxes.get(this.selected);
    item.x = box.x / this.plane.clientWidth;
    item.y = box.y / this.plane.clientHeight;
  }
  drop(e, cancel = false) {
    if (!this.drag || this.drag.pointer !== e.pointerId) return;
    const { moved, el } = this.drag;
    this.drag = null;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    if (moved && cancel) this.undo();
    else this.place();
  }
  keyDesk(e) {
    if (!this.editing || this.saving || this.querySelector('dialog[open]')) return;
    if (e.key === 'Escape') {
      if (this.drag) return this.drop({pointerId:this.drag.pointer}, true);
      return this.cancel();
    }
    if (this.drag) return;
    const el = e.target.closest('.room-piece.prop');
    if (!el) return;
    const dir = { ArrowLeft: [-1,0], ArrowRight: [1,0], ArrowUp: [0,-1], ArrowDown: [0,1] }[e.key];
    if (!dir) return;
    e.preventDefault();
    this.selected = el.dataset.piece;
    const box = this.boxes.get(this.selected);
    const step = e.shiftKey ? 16 : 4;
    this.place();
    this.remember();
    this.position(box.x + step * dir[0], box.y + step * dir[1]);
  }
  undo() {
    if (this.history.length) this.layout = this.history.pop();
    this.editor.querySelector('[data-desk=undo]').disabled = !this.history.length;
    this.place();
  }
  controls() {
    const panel = this.styleBox;
    const item = this.layout.items[this.selected] || {};
    panel.querySelector('select').value = this.selected;
    panel.querySelector('.lamp-setting').hidden = this.selected !== 'lamp';
    panel.querySelector('[data-lamp-switch]').checked = this.layout.light;
    const percent = Math.round(100 * (item.size ?? 1));
    panel.querySelector('output').textContent = percent + '%';
    panel.querySelector('[type=range]').value = percent;
    const hide = panel.querySelector('[data-desk=hide]');
    hide.textContent = this.hidden(this.selected) ? 'Show item' : 'Hide item';
    panel.querySelectorAll('[data-wall-choice]').forEach((b) => {
      const id = b.dataset.wallChoice;
      b.setAttribute('aria-pressed', String(this.layout.wall === id));
      if (id === 'photo') {
        b.hidden = !(this.pendingUrl || savedUrl);
        if (!b.hidden) b.style.setProperty('--sample', 'url("' + (this.pendingUrl || savedUrl) + '")');
      }
    });
  }
  discardPhoto() {
    if (this.pendingUrl) URL.revokeObjectURL(this.pendingUrl);
    this.pendingUrl = this.pendingFile = null;
  }
  async upload(input) {
    const file = input.files[0];
    input.value = '';
    if (!file) return;
    const note = this.styleBox.querySelector('[data-file-note]');
    const version = this.uploadVersion = Symbol();
    let url;
    try {
      const blob = await rasterFile(file);
      const img = new Image();
      img.src = url = URL.createObjectURL(blob);
      await img.decode();
      if (img.naturalWidth * img.naturalHeight > 32000000) throw Error('Too large');
      if (!this.isConnected || !this.editing || version !== this.uploadVersion) return;
      this.discardPhoto();
      this.pendingUrl = url;
      this.pendingFile = blob;
      url = null;
      this.changeWall('photo');
      note.textContent = 'Preview ready. Use Save to keep it on this device.';
    } catch {
      note.textContent = 'Try a smaller JPG, PNG or WebP up to 12 MB.';
    } finally {
      if (url) URL.revokeObjectURL(url);
    }
  }
  changeWall(id) {
    this.remember();
    this.layout.wall = id;
    this.place();
    this.controls();
  }
  cancel() {
    const purchase = this.purchase;
    this.uploadVersion = null;
    this.discardPhoto();
    this.layout = clone(saved);
    Object.assign(this.layout.items, clone(this.journey.charms?.items || {}));
    this.edit(false);
    this.tip(purchase ? 'Still yours! Find it in Shop › Props.' : 'Changes cancelled');
  }
  async save() {
    if (this.saving) return;
    this.saving = true;
    const button = this.editor.querySelector('[data-desk=save]');
    button.disabled = true;
    button.textContent = 'Saving…';
    this.uploadVersion = null;
    try {
      if (this.layout.wall === 'photo' && this.pendingFile) {
        await wallStore(this.pendingFile);
        if (savedUrl) URL.revokeObjectURL(savedUrl);
        savedUrl = this.pendingUrl;
        this.pendingUrl = null;
      }
      this.discardPhoto();
      if (this.journey.charms) {
        const items = this.charmItems();
        if (JSON.stringify(items) !== JSON.stringify(this.journey.charms.items)) {
          this.journey = await this.storeProps(clone(items));
          if (!this.isConnected) return;
          updateDeskInventory({journey:this.journey});
        }
      }
      const changedWall=saved.wall!==this.layout.wall || this.layout.wall==='photo';
      saved = clone(this.layout);
      for (const id of Object.keys(this.journey.charms?.items || {})) delete saved.items[id];
      this.edit(false);
      localStorage.setItem(key, JSON.stringify(saved));
      if(changedWall) window.dispatchEvent(new Event('booster-wall-changed'));
      this.tip('Desk saved');
    } catch {
      this.tip(this.editing ? 'Could not save your desk. Try again.' : 'Kept for this visit only');
    } finally {
      this.saving = false;
      button.textContent = 'Save';
      button.disabled = false;
    }
  }
  clickDesk(e) {
    const b = e.target.closest('button');
    if (!b) return;
    if (movable.has(b.dataset.piece)) {
      e.stopPropagation();
      if (this.editing) {
        this.selected = b.dataset.piece;
        this.place();
      } else animateProp(b);
      return;
    }
    if (this.drag && !this.drag.el.hasPointerCapture(this.drag.pointer)) this.interruptDrag();
    if (this.drag || this.saving) {
      e.stopPropagation();
      return;
    }
    if (b.dataset.shop) return this.openShop(b.dataset.shop);
    if (b.dataset.propChoice || b.dataset.ballChoice || b.dataset.paperChoice || b.dataset.desk === 'shop-photo')
      return this.previewChoice(b.dataset);
    if (b.dataset.wallChoice) return this.changeWall(b.dataset.wallChoice);
    const command = b.dataset.desk;
    switch (command) {
      case 'arrange':
        this.edit(true);
        break;
      case 'luck':
        this.openShop('props');
        break;
      case 'shop-back':
        this.openShop();
        break;
      case 'showcase':
        b.closest('dialog').close();
        this.querySelector('[data-window=showcase]').showModal();
        break;
      case 'style':
        this.controls();
        this.styleBox.showModal();
        break;
      case 'hide':
      case 'restore':
        this.remember();
        if (command === 'hide') {
          const hidden = this.hidden(this.selected);
          this.item().hidden = !hidden;
        } else this.layout.items[this.selected] = {};
        this.place();
        this.controls();
        break;
      case 'upload':
        this.styleBox.querySelector('[type=file]').click();
        break;
      case 'close':
        b.closest('dialog').close();
        break;
      case 'cancel':
        this.cancel();
        break;
      case 'undo':
        this.undo();
        break;
      case 'reset':
        this.remember();
        this.layout = defaults();
        if (this.journey.starterKit) this.layout.items = starterProps();
        for (const id of Object.keys(this.journey.charms?.items || {}))
          this.layout.items[id] ??= {hidden:true};
        this.place();
        this.tip('Default desk · Undo to go back');
        break;
      case 'save':
        this.save();
        break;
    }
  }
}

customElements.define('collector-desk', CollectorDesk);
