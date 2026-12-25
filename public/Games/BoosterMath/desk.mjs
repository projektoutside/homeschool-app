import { saveKey } from './save-slot.mjs';
import { furniture, ornaments, pieceArt, shortcuts, sprite, roomBackground, starterProps, walls } from './desk-art.mjs';
import { trophyCase, caseBounds, makeRoom, lightCase } from './trophy-case.mjs';
import { showcase } from './collectibles.mjs';
import { escapeText } from './library.mjs';
import { ballStyles } from './catalog.mjs';
import { rasterFile } from './photo-library.mjs';
import { shopView, totalPoints, energyMeter } from './desk-shop.mjs';
import { upgradeCosts } from './energy.mjs';
import { portrait } from './companion.mjs';
import { counterBall } from './counter-balls.mjs';
import { cardBalances } from './card-market.mjs';
import { ballWait, refillClock } from './ball-cooldowns.mjs';
import { deskLuck, ownsProp, packChances } from './luck.mjs';
import { installPackaging } from './packaging.mjs';

const key = saveKey('layout');
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const defaults = () => ({ wall: 'studio', items: {} });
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
  } catch { /* A damaged layout never blocks the player's game. */ }
  return result;
}

// The wallpaper is local to this browser and is never included in player exports.
async function wallStore(file, clear = false) {
  // Keep the bytes for WebKit versions that can't persist a Blob.
  const photo = file && { type: file.type, bytes: await file.arrayBuffer() };
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(saveKey('walls'), 1);
    request.onupgradeneeded = () => request.result.createObjectStore('images');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('images', file || clear ? 'readwrite' : 'readonly');
      const store = tx.objectStore('images');
      const call = clear ? store.clear() : photo ? store.put(photo, 'wall') : store.get('wall');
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
}

export async function resetRoom() {
  saved = defaults();
  draft = undefined;
  if (savedUrl) URL.revokeObjectURL(savedUrl);
  savedUrl = '';
  paint(saved);
  await wallStore(null,true);
}

export function setUpRoom() {
  saved = readLayout();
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

function piece(item) {
  const { id, name, action, ball } = item;
  const style = ball && ballStyles.find(b => b.counter === id);
  const label = ball ? style.name : name;
  const group = ball ? 'counter' : menus.has(id) ? 'shortcut' : 'prop';
  const command = group === 'prop' ? '' : `data-act="${ball ? 'summon/' + style.id : action}"`;
  const art = group === 'prop' ? portrait(item, true) : ball
    ? `<span class="ball-count">${counterBall(id)}<b aria-hidden="true"></b></span>`
    : pieceArt(item, 'desk');
  return `<button type="button" class="room-piece ${group}" data-piece="${id}" ${command} aria-label="${label}" title="${label}">
    <span class="piece-art">${art}</span>
    ${ball ? '<span class="ball-clock" aria-hidden="true">&nbsp;</span>' : ''}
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
}

// Only touch counter text while the player is arranging props or browsing the shop.
export function updateBallCounters(desk, journey, now) {
  const {total} = deskLuck(journey.charms);
  for (const ball of ballStyles) {
    const button = desk.items.get(ball.counter);
    const wait = ballWait(journey, ball.id, now);
    const clock = button.querySelector('.ball-clock');
    const time = wait ? refillClock(wait) : 'Ready';
    if (clock.textContent !== time) clock.textContent = time;
    const value = button.querySelector('.ball-count b');
    const count = wait ? '×0' : '×1';
    if (value.textContent !== count) value.textContent = count;
    button.toggleAttribute('data-empty', !!wait);
    const label = wait
      ? `${ball.name} · Free refill in ${time} · View in shop`
      : `Summon · ${ball.name} · 1 left · ${packChances(ball,total).map(t => t.chance + '% ' + t.name).join(' · ')}`;
    if (button.title !== label) {
      button.title = label;
      button.setAttribute('aria-label', label);
    }
  }
}

function deskDock(s) {
  return `<div class="desk-dock">
    <div class="desk-controls">
      <button type="button" data-desk="arrange" aria-label="Edit desk"><img src="art/edit-desk.svg" alt="" draggable="false"></button>
      <button type="button" data-act="settings" aria-label="Settings"><img src="art/settings.svg" alt="" draggable="false"></button>
    </div>
    ${cardBalances(s)}
  </div>`;
}

export function deskHome(s) {
  return `<collector-desk aria-label="Booster Math desk">
    ${deskDock(s)}
    <div class="desk-plane">
      ${totalPoints(s.journey.points)}
      ${energyMeter}
      <button type="button" class="companion-upgrade" data-act="upgrade-lightning" hidden>
        <svg viewBox="0 0 20 22" width="15" height="17" fill="none" stroke="currentColor" stroke-width="3.6"
          stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 10 7-7 7 7M3 19l7-7 7 7"/></svg>
        Upgrade
      </button>
      ${trophyCase(s)}
      <button class="luck-readout" type="button" data-desk="luck"></button>
      <div class="luck-preview" role="status" hidden></div>
      ${furniture.filter(item => !movable.has(item.id) || ownsProp(s.journey, item))
        .map(piece).join('')}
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
    <dialog data-window="showcase" aria-label="Card display">
      <h2>Card display</h2>
      <div class="desk-display">${showcase(s)}</div>
      <p>Star a card in your Binder to feature it in this preview.</p>
      <button type="button" data-act="show-trophy">Choose desk card</button>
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
// Keep the whole flight path in an open part of the wall, including on rotation.
function flightBox(boxes, trophy, pos, w, h) {
  const shop = boxes.get('shop'), jobs = boxes.get('jobs'), balls = boxes.get('bank');
  let left = w * .06, right = balls.x - balls.w / 2 - 8;
  let top = Math.max(jobs.y + jobs.h / 2, shop.y + shop.h / 2) + 3;
  let bottom = Math.min(h * .49, trophy.top - 3);
  if (w >= h * .88 && bottom - top < Math.min(h * .21, 158)) {
    left = shop.x + shop.w / 2 + 4;
    right = Math.min(jobs.x - jobs.w / 2, (w - trophy.w) / 2) - 6;
    top = Math.max(49, h * .065);
    bottom = h * .435;
  }
  const league = boxes.get('league');
  if (league && top < league.y + league.h/2 && right > league.x + league.w/2 + 65)
    left = Math.max(left,league.x + league.w/2 + 4);
  const size = Math.max(44, Math.min(Math.min(w * .37, 180) * (pos.size ?? 1),
    (right - left) * .59, bottom - top));
  const pad = size / 2 + Math.min(size * .2, (right-left-size) * .25);
  const x = clamp((pos.x ?? .44) * w, left + pad, right - pad);
  const range = Math.max(0, Math.min(size * .59, x - left - size/2, right - x - size/2));
  const y = clamp((pos.y ?? (top + bottom) / (2 * h)) * h, top + size / 2, bottom - size / 2);
  return {x, y, w:size, h:size, range};
}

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
    y = (top + height) * sy - ph / 2;
  } else if (inRow) {
    if (short) x = ({ binder: .19, play: .5, dex: .81 })[id] * w;
    if (id === 'play') {
      // Keep a full thumb target even when landscape leaves little vertical space.
      x = w / 2;
      pw = clamp(pw, Math.min(94, w * .33), 192);
      ph = Math.max(44, pw * height / width);
    }
    y = h * .78;
  } else if (short) {
    const positions = {
      shop: [.105,.17], league:[.105,.39], jobs: [.49,.17],
      bank: [.895,.055], cards: [.895,.14], gems: [.895,.225], badges: [.895,.31],
    };
    x = positions[id][0] * w;
    y = positions[id][1] * h;
  } else if (wide) {
    if (id === 'shop') y = .095 * h;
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
    this.trophy = this.querySelector('.desk-trophy');
    lightCase(this.trophy);
    this.points = this.querySelector('.desk-points');
    this.energy = this.querySelector('.desk-energy');
    this.upgrade = this.querySelector('.companion-upgrade');
    this.luckLabel = this.querySelector('.luck-readout');
    this.luckPreview = this.querySelector('.luck-preview');
    this.shop = this.querySelector('[data-window=shop]');
    this.dock = this.querySelector('.desk-dock');
    this.arrange = this.dock.querySelector('[data-desk=arrange]');
    this.editor = this.querySelector('.desk-edit-bar');
    this.styleBox = this.querySelector('[data-window=style]');
    this.selected = draft?.selected ?? 'figure';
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
    shop.querySelector('.shop-grid button').focus({ preventScroll: true });
  }
  previewChoice({propChoice, paperChoice}) {
    if (this.shop.open) this.shop.close();
    if (propChoice && !this.items.has(propChoice)) return;
    if (propChoice) this.selected = propChoice;
    if (!this.editing) this.edit(true);
    if (paperChoice) {
      this.changeWall(paperChoice);
    } else if (propChoice) {
      if (this.hidden(propChoice)) {
        this.remember();
        this.item().hidden = false;
      }
      this.place();
      this.items.get(this.selected).focus({ preventScroll: true });
    } else {
      this.controls();
      this.styleBox.showModal();
      this.styleBox.querySelector('[type=file]').click();
      return;
    }
    this.tip(propChoice ? 'Drag, then tap Save' : 'Tap Save to keep it');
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
    const items = {...owned};
    for (const id of movable) {
      if (owned[id]) items[id] = this.layout.items[id] ?? {hidden:true};
    }
    return items;
  }
  showLuck() {
    const charms = this.journey?.charms;
    const {total} = deskLuck(charms && {seed:charms.seed, items:this.charmItems()});
    const badge = this.boxes.get('badges');
    if (!badge) return;
    const label = this.luckLabel;
    label.style.left = badge.x + 'px';
    label.style.top = (badge.y + badge.h / 2 + this.clockHeight) + 'px';
    const text = '✦ Luck ' + total + '%';
    if (label.textContent !== text) label.textContent = text;
    const preview = this.luckPreview;
    preview.hidden = !this.editing || !charms;
    if (!preview.hidden) {
      const name = names.get(this.selected).name;
      const line = this.hidden(this.selected)
        ? 'Save to put ' + name + ' away'
        : name + ' · Total Luck ' + total + '%' + (this.journey.lightning ? ' · +2 max energy' : '');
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
    // Reserve a line beneath every counter, including on short landscape screens.
    if (!moving) this.clockHeight = this.items.get('bank').querySelector('.ball-clock').offsetHeight;
    let nextCounterTop = w / h > 1.25 && h < 520 ? 3 : this.energy.offsetTop + this.energy.offsetHeight + 4;
    for (const [id, el] of this.items) {
      if (moving && id !== this.selected) continue;
      const prop = movable.has(id);
      const pos = prop ? this.layout.items[id] || {} : {};
      el.hidden = this.hidden(id);
      if (id === 'figure') {
        const power = this.journey?.lightning;
        this.upgrade.hidden = !power || !upgradeCosts[power.level] || el.hidden || this.editing;
        if (power || this.editing) delete el.dataset.act;
        else el.dataset.act = 'unlock-pikachu';
        const label = this.editing ? 'Move Pikachu' : power ? 'Pikachu · Lightning attack' : 'Unlock Pikachu';
        el.setAttribute('aria-label',label);
        el.title=label;
      }
      if (el.hidden) continue;
      const item = names.get(id);
      const box = item.flying ? flightBox(this.boxes, this.caseBox, pos, w, h)
        : placement(item, pos, w, h, this.dockSpace);
      if (item.move) {
        if (item.flying) el.querySelector('desk-companion').flightRange = box.range;
        el.title = this.editing ? 'Move ' + item.name : item.name + ' · ' + item.move;
        el.setAttribute('aria-label', el.title);
      }
      if (names.get(id).ball) {
        box.y = Math.max(box.y, nextCounterTop + box.h / 2);
        nextCounterTop = box.y + box.h / 2 + this.clockHeight + 3;
      }
      if (id === 'shop') {
        box.y = Math.max(box.y, this.points.offsetTop + this.points.offsetHeight + 4 + box.h / 2);
      }
      if (id === 'league') {
        const shop = this.boxes.get('shop');
        box.y = shop.y + shop.h / 2 + Math.min(12,h*.012) + box.h / 2;
        box.x = Math.max(box.w/2+3,shop.x);
      }
      if (id === 'play') {
        this.caseBox = caseBounds(box, this.boxes.get('jobs'), w, h, false, this.trophy.querySelector('.case-plaque').textContent.length);
        const frame = this.caseBox;
        this.trophy.style.width = frame.w + 'px';
        this.trophy.style.top = frame.top + 'px';
        this.trophy.inert = this.editing;
      }
      if (prop && !item.flying) {
        const cup = this.boxes.get('league');
        const right = cup.x + cup.w / 2 + 3;
        const bottom = cup.y + cup.h / 2 + 3;
        if (box.x - box.w/2 < right && box.y - box.h/2 < bottom) {
          if (right + box.w < (w - this.caseBox.w)/2) box.x = right + box.w/2;
          else box.y = bottom + box.h/2;
        }
        makeRoom(box, this.caseBox, w);
        const last = this.boxes.get('badges');
        const start = last.y + last.h / 2 + this.clockHeight + this.luckLabel.offsetHeight;
        if (item.cost && pos.x == null && pos.y == null) {
          const front = this.boxes.get('dex');
          const end = front.y - front.h/2 - 5;
          const side = w/2 - this.caseBox.w/2;
          const first = id === 'squirtle';
          if (side > box.w*2.2) {
            const left = w - side + 6;
            const right = last.x - Math.max(last.w,this.luckLabel.offsetWidth)/2 - 6;
            const cell = (right-left)/2;
            box.w = box.h = Math.min(box.w,Math.max(44,cell-4));
            box.x = left+cell*(first ? .5 : 1.5);
            box.y = Math.min(h*.55, end-box.h/2);
          } else {
            const space = Math.max(44,(end-start-8)/2);
            box.w = box.h = Math.min(box.w,space);
            box.x = w-side/2;
            box.y = end - box.h/2 - (first && !this.hidden('bulbasaur') && this.layout.items.bulbasaur ? space+4 : 0);
          }
        }
        if (Math.abs(box.x - last.x) < (box.w + Math.max(last.w, this.luckLabel.offsetWidth)) / 2)
          box.y = Math.max(box.y, start + box.h / 2 + 3);
        const below = id === 'figure' && !this.upgrade.hidden ? this.upgrade.offsetHeight : 0;
        for (const button of bottomRow) {
          const target = this.boxes.get(button);
          if (Math.abs(box.x - target.x) < (box.w + target.w) / 2)
            box.y = Math.min(box.y, target.y - (box.h + target.h) / 2 - 2 - below);
        }
      }
      if (id === 'figure' && !this.upgrade.hidden) {
        const half=this.upgrade.offsetWidth/2;
        const side=(w-this.caseBox.w)/2;
        const left=box.x<=w/2;
        const center=left ? Math.min(box.x,side-half-4) : Math.max(box.x,w-side+half+4);
        this.upgrade.style.left=clamp(center,half+1,w-half-1)+'px';
        this.upgrade.style.top=(box.y+box.h*.435)+'px';
        this.upgrade.setAttribute('aria-label','Upgrade Pikachu for '+upgradeCosts[this.journey.lightning.level]+' points');
      }
      this.boxes.set(id, box);
      const active = this.editing && id === this.selected;
      el.classList.toggle('picked', active);
      el.style.left = (box.x - box.w / 2) + 'px';
      el.style.top = (box.y - box.h / 2) + 'px';
      el.style.width = box.w + 'px';
      el.style.height = box.h + 'px';
      el.style.zIndex = !prop ? 2100 : active ? 2000 : 2 + (pos.order || 0);
    }
    this.showLuck();
    if (moving) return;
    paint(this.layout, this.pendingUrl || savedUrl);
  }
  edit(on, history = []) {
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
    this.uploadVersion = null;
    this.discardPhoto();
    this.layout = clone(saved);
    Object.assign(this.layout.items, clone(this.journey.charms?.items || {}));
    this.edit(false);
    this.tip('Changes cancelled');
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
          updateBallCounters(this, this.journey, Date.now());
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
      if (!this.editing && b.dataset.act) return;
      e.stopPropagation();
      if (this.editing) {
        this.selected = b.dataset.piece;
        this.place();
      } else b.querySelector('desk-companion').activate();
      return;
    }
    if (this.drag && !this.drag.el.hasPointerCapture(this.drag.pointer)) this.interruptDrag();
    if (this.drag || this.saving) {
      e.stopPropagation();
      return;
    }
    if (b.dataset.shop) return this.openShop(b.dataset.shop);
    if (b.dataset.propChoice || b.dataset.paperChoice || b.dataset.desk === 'shop-photo')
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
        this.layout.items = starterProps();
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
