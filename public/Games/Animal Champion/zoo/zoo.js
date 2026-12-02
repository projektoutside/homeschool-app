import { ANIMAL_DATABASE } from '../js/animal-data.js';
import { VOICE_LIBRARY } from '../js/voice-manifest.js';
import { Habitat } from './habitat.js';
import { ZooTour } from './tour.js';
import { HABITATS, rateZoo, exhibitResidents, exhibitNeighbors, visitorForecast, destinations, backdrop, loadInventory } from './exhibits.js';
import { zooWallet } from './wallet.js';

const names = new Map(ANIMAL_DATABASE.map(animal => [animal.id, animal]));
const rarity = { easy: 'Familiar', hard: 'Uncommon', expert: 'Rare' };
const number = new Intl.NumberFormat();
const fact = (id) => VOICE_LIBRARY.animals[id].script.replace(/^\[[^\]]+\]\s*/, '');

export class YourZoo {
  constructor(screen, audio, toggleSound) {
    this.screen = screen;
    this.audio = audio;
    this.content = screen.querySelector('#zooContent');
    this.status = screen.querySelector('#zooStatus');
    this.habitat = 'Woodland';
    this.view = 'visit';
    this.owned = new Set();
    this.copies = [];
    this.discovered = new Set();
    this.pendingOrder = null;
    this.epoch = 0;
    this.paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
    screen.querySelector('#zooHabitats').innerHTML = HABITATS.map(name =>
      '<button type="button" data-habitat="' + name + '">' + name + '</button>').join('');
    this.events = new AbortController();
    this.tour = new ZooTour(this, toggleSound);
    screen.addEventListener('change', event => {
      if (!event.target.matches('[data-quantity]')) return;
      const buy = event.target.parentElement.parentElement.querySelector('[data-buy]');
      buy.textContent = 'Buy · ' + Number(buy.dataset.price) * Number(event.target.value) + ' pts';
    }, {signal:this.events.signal});
    screen.addEventListener('click', event => this.click(event), { signal: this.events.signal });
  }

  async open() {
    this.close();
    const epoch = this.epoch;
    this.ready = false;
    this.owned.clear();
    this.pendingOrder = null;
    this.copies = [];
    this.balance = null;
    this.status.textContent = 'Opening your zoo…';
    this.content.replaceChildren();
    this.updateTotals();
    this.screen.querySelector('#zooTitle').focus();
    try {
      if (!this.catalog) {
        const {animals, maps} = await loadInventory();
        this.maps = maps;
        this.catalog = animals.map(item => ({...names.get(item.id), ...item}));
      }
      const bridge = window.LAHSPointsBridge;
      if (epoch !== this.epoch) return;
      if (parent !== window && bridge) {
        const initial = bridge.getState();
        const identity = (initial.userId || '') + '/' + (initial.sessionId || '');
        this.unsubscribe = bridge.onContextChange(ctx => {
          const key = (ctx.userId || '') + '/' + (ctx.sessionId || '');
          if (identity && identity !== key) { queueMicrotask(() => { if (epoch === this.epoch) this.open(); }); }

          if (this.ready) { this.balance = ctx.totalPoints; this.updateTotals(); }
        });
      }
      const state = await zooWallet('list');
      if (epoch !== this.epoch) return;
      if (!state.accepted) throw Error('Your points could not be loaded.');
      this.applyState(state);
      this.ready = true;
      this.status.textContent = '';
      this.render();
      this.crowdTimer = setInterval(() => this.updateCrowd(), 2000);
    } catch (error) {
      if (epoch !== this.epoch) return;
      this.status.textContent = error.message || 'Your zoo could not load.';
      this.content.innerHTML = '<button class="zoo-action" data-reload>Reload zoo</button>';
    }
  }

  close() {
    this.tour.close();
    this.epoch++;
    this.ready = false;
    clearInterval(this.crowdTimer);
    this.checkingCrowd = false;
    this.nextCrowdCheck = 0;
    this.busy = false;
    this.preview = null;
    this.removing = false;
    this.dialog?.close();
    this.scene?.destroy();
    this.scene = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  destroy() {
    this.close();
    this.events.abort();
  }

  get residents() { return exhibitResidents(this.copies, this.catalog ?? []); }

  location(copy) {
    if (!copy.map) return 'In inventory';
    return this.maps.find(m => m.id === copy.map)?.name ?? this.catalog.find(a => a.id === copy.species).habitat + ' trail';
  }

  applyState(state) {
    this.owned = new Set(state.owned);
    this.discovered = new Set(state.discovered);
    this.copies = state.copies.filter(c => !c.removed);
    this.balance = state.totalPoints;
    this.clockOffset = Number.isFinite(state.sampledAt) ? state.sampledAt - Date.now() : 0;
  }

  get rating() { return rateZoo(this.residents, this.maps); }

  get liveVisitors() { return visitorForecast(this.rating.visitors, Date.now() + (this.clockOffset ?? 0)); }

  async updateCrowd() {
    if (!this.ready || document.hidden || this.busy || this.checkingCrowd) return;
    const live = this.liveVisitors;
    this.screen.querySelector('#zooVisitors').textContent = number.format(live);
    this.scene?.setVisitors(live);
    this.content.querySelectorAll('[data-shortfall]').forEach(label => {
      label.textContent = Math.max(0, Number(label.dataset.shortfall) - live) + ' more visitors/day';
    });
    if (Date.now() < this.nextCrowdCheck || !this.maps.some(map => !this.owned.has(map.id) && live >= map.threshold)) return;
    const epoch = this.epoch;
    this.checkingCrowd = true;
    try {
      const state = await zooWallet('list');
      if (epoch !== this.epoch || !state.accepted || this.busy) return;
      const opened = this.maps.filter(map => !this.owned.has(map.id) && state.owned.includes(map.id));
      // Only merge the grants; a newer transaction may already have changed the inventory.
      for (const map of opened) this.owned.add(map.id);
      if (opened.length) {
        if (this.view === 'maps') this.render();
        for (const locked of this.content.querySelectorAll('[data-needs-map]')) {
          const animal = this.catalog.find(a => a.id === locked.dataset.needsMap);
          if (destinations(animal,[...this.owned],this.maps).length) locked.outerHTML = this.adoptionButton(animal);
        }
        for (const select of this.content.querySelectorAll('[data-destination]')) {
          for (const map of opened.filter(m => m.species.includes(select.dataset.destination))) {
            select.add(new Option(map.name,map.id));
          }
        }
        this.status.textContent = 'Now open: ' + opened.map(map => map.name).join(', ') + '.';
      }
    } catch { if (epoch === this.epoch) this.nextCrowdCheck = Date.now() + 15000; }
    finally { if (epoch === this.epoch) this.checkingCrowd = false; }
  }

  ratingDetails() {
    const r = this.rating;
    return `<details class="zoo-rating"><summary>Zoo rating · ${r.stars} / 5 stars</summary>
      <p>Typical attendance is ${r.visitors}/day. Daily demand and passing crowds change the live forecast.</p><p>Visitor appeal: ${r.appeal} from residents, ${r.variety} from species variety,
      ${r.behaviors} from different behaviors on each route, ${r.reserves} from occupied reserves and ${r.trails} from exploring multiple regions.</p>
      <p>A second animal of the same species earns half its individual appeal (at least 2 visitors). Each reserve draws 4 visitors when occupied and 3 per resident. Each route rewards up to three additional species (+2 each) and behaviors (+3 each).</p></details>`;
  }

  adoptionButton(item) {
    if (!this.discovered.has(item.id)) return '<button disabled>Guess correctly in ' + item.difficulty + '</button>';
    const options = destinations(item, [...this.owned], this.maps);
    if (!options.length) {
      const required = this.maps.filter(map => map.species.includes(item.id)).map(map => map.name).join(' or ');
      return '<button disabled data-needs-map="' + item.id + '">Open ' + required + '</button>';
    }
    return `<div class="purchase-row"><label>Qty <select data-quantity aria-label="Quantity of ${item.name}">${Array.from({length:10}, (_,i) => i+1).map(n => '<option>'+n+'</option>').join('')}</select></label>
      <button class="zoo-action" data-buy="${item.id}" data-price="${item.price}">Buy · ${item.price} pts</button></div>`;
  }

  updateTotals() {
    this.screen.querySelector('#zooCount').textContent = String(this.copies.length);
    this.screen.querySelector('#zooVisitors').textContent = number.format(this.liveVisitors);
    this.screen.querySelector('#zooBalance').textContent = this.balance == null ? '…' : number.format(this.balance);
  }

  render() {
    this.scene?.destroy();
    this.scene = null;
    this.updateTotals();
    const selection = this.catalog.filter(item => item.habitat === this.habitat);
    const residents = this.residents.filter(item => item.habitat === this.habitat);
    this.screen.querySelector('#zooHabitats').hidden = this.view === 'inventory';
    this.screen.querySelectorAll('[data-habitat]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.habitat === this.habitat)));
    this.screen.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === this.view)));
    const milestone = this.ratingDetails();
    if (this.view === 'inventory') { this.renderInventory(); return; }
    if (this.view === 'maps') {
      this.renderMaps();
      return;
    }
    if (this.view === 'adopt') {
      const cards = selection.map(item => {
        const placed = residents.find(c => c.species === item.id);
        return `<article class="adoption-card">
          <img src="${item.images[0]}" alt="${item.name}">
          <div>
            <small>${item.behavior} · ${rarity[item.difficulty]} · ${item.visitors} base appeal</small>
            <h4>${item.name}</h4>
            ${placed ? `<button data-visit="${placed.key}">Visit animal</button>` : this.discovered.has(item.id) ? `<button data-preview="${item.id}">Meet animal</button>` : ''}
            ${this.adoptionButton(item)}
          </div>
        </article>`;
      });
      this.content.innerHTML = `<div class="zoo-market" tabindex="0" aria-label="Animal adoption catalog">
        <div class="market-heading"><h3>${this.habitat} adoptions</h3><p>Identify a species in a quiz to adopt it in a suitable exhibit.</p>${milestone}</div>
        <div class="animal-shelf">${cards.join('')}</div>
      </div>`;
      return;
    }
    const known = selection.filter(item => this.discovered.has(item.id) && !residents.some(c => c.species === item.id));
    const guest = known.find(item => item.id === this.preview);
    if (!guest && !residents.length) {
      this.content.innerHTML = `<div class="empty-exhibit" style="background-image:url('zoo/art/${this.habitat.toLowerCase()}.webp')">
        <div><h3>${this.habitat} trail</h3><p>Place an animal from your inventory to open an exhibit here.</p>
        <button class="zoo-action" data-view="inventory">Open inventory</button> <button data-view="adopt">See species</button></div></div>`;
      return;
    }
    const featured = guest ?? residents.find(item => item.key === this.selected) ?? residents[0];
    const map = this.maps.find(m => m.id === featured.map && this.owned.has(m.id) && m.species.includes(featured.id));
    const exhibitName = map?.name ?? this.habitat + ' trail';
    const pen = exhibitNeighbors(featured, residents, map);
    // Frame a small group so even a large collection keeps individually tappable residents.
    const groupSize = 4;
    const start = Math.floor(pen.indexOf(featured) / groupSize) * groupSize;
    const inView = pen.slice(start, start + groupSize);
    const mixed = inView.some(animal => animal.species !== featured.species);
    const selectable = guest ? [...residents, guest] : residents;
    this.content.innerHTML = `<div class="habitat-visit">
      <div class="habitat-window">
        <div class="exhibit-heading"><div class="habitat-sign"><span>${mixed ? 'Shared ' + this.habitat.toLowerCase() + ' exhibit' : featured.name + ' exhibit'}</span><h3>${exhibitName}</h3></div>
          <button class="motion-control" type="button" data-pause>${this.paused ? 'Play motion' : 'Pause motion'}</button>
        </div>
        <div class="habitat-stage" role="group" aria-label="${mixed ? exhibitName + ' animals' : featured.name + ' habitat'}" data-land="${this.habitat.toLowerCase()}"></div>
      </div>
      <div class="keeper-panel">
        <label class="exhibit-picker">Exhibit
          <select aria-label="Choose an animal exhibit">${selectable.map(item =>
            `<option value="${item.key ?? item.id}" ${item === featured ? 'selected' : ''}>${item.name}${item.key ? ' #' + item.number : ''}</option>`).join('')}</select>
        </label>
        <div class="keeper-info">
          <small id="zooResidentLabel"></small>
          <h4 id="zooFeatured"></h4>
          <p id="zooFact"></p>
        </div>
        <div class="keeper-actions"></div>
        <p class="habitat-progress">${pen.length > inView.length ? inView.length + ' of ' + pen.length + ' in view. ' : ''}${pen.length > 1 ? 'Tap an animal to say hello.' : 'Tap ' + featured.name + ' to say hello.'}</p>${milestone}
      </div>
    </div>`;
    const stage = this.content.querySelector('.habitat-stage');
    stage.style.backgroundImage = 'url("zoo/art/' + backdrop(featured, map) + '.webp")';
    this.content.querySelector('select').onchange = event => {
      this.selected = event.target.value;
      const neighbor = inView.find(item => item.key === this.selected);
      if (neighbor) {
        this.feature(neighbor, false);
        return;
      }
      this.preview = residents.some(c => c.key === this.selected) ? null : this.selected;
      this.render();
      this.content.querySelector('select').focus();
    };
    this.scene = new Habitat(stage, inView, this.liveVisitors, (item, reaction) => {
      this.feature(item, true);
      this.status.textContent = this.content.querySelector('#zooFeatured').textContent + ' ' + reaction + '.';
    }, this.paused);
    this.feature(featured, false);
  }

  feature(item, speak) {
    this.selected = item.key ?? item.id;
    this.content.querySelector('.exhibit-picker select').value = this.selected;
    const owned = Boolean(item.key);
    const name = this.scene.actors.length > 1 ? item.name + ' #' + item.number : item.name;
    this.content.querySelector('#zooResidentLabel').textContent = owned ? 'Zoo resident #' + item.number : 'Visiting animal · preview';
    this.content.querySelector('#zooFeatured').textContent = name;
    this.content.querySelector('#zooFact').textContent = fact(item.id).split('! ').slice(1).join('! ') || fact(item.id);
    this.content.querySelector('.keeper-actions').innerHTML = owned ?
      '<button class="zoo-action" data-call type="button">Call ' + name + ' over</button>' +
      '<button data-view="inventory" type="button">Inventory</button>' :
      this.adoptionButton(item);
    if (speak) this.audio.playSequence([VOICE_LIBRARY.animals[item.id]]);
  }

  click(event) {
    const button = event.target.closest('button');
    if (!button || !this.screen.contains(button) || button.id === 'zooBack') return;
    const data = button.dataset;
    if ('reload' in data) { this.open(); return; }
    if (button.id === 'zooTourOpen') { this.tour.open(); return; }
    if (!this.ready || this.busy) return;
    if ('removeMode' in data) {
      this.removing = !this.removing;
      this.renderInventory();
      this.content.querySelector('[data-remove-mode]')?.focus();
      return;
    }
    if (data.remove) { this.confirmRemoval(data.remove,button); return; }
    if (data.visit) { this.visit(data.visit); return; }
    if (data.place) { this.mutate('place',{copyId:data.place,mapId:button.parentElement.querySelector('select').value}); return; }
    if (data.manage) {
      this.manage = this.manage === data.manage ? null : data.manage;
      this.render();
      this.content.querySelector('[data-manage="' + data.manage + '"]')?.focus();
      return;
    }
    if (data.buy) { this.mutate('buy',{itemId:data.buy,quantity:Number(button.parentElement.querySelector('select').value)}); return; }
    if ('pause' in data) {
      this.paused = !this.paused;
      this.scene.setPaused(this.paused);
      button.textContent = this.paused ? 'Play motion' : 'Pause motion';
      return;
    }
    if ('call' in data) {
      this.scene.call(.5, this.selected);
      this.status.textContent = this.content.querySelector('#zooFeatured').textContent + ' is coming closer.';
      return;
    }
    if (!data.view && !data.habitat && !data.preview) return;
    this.audio.cancel();
    this.removing = false;
    this.preview = data.preview ?? null;
    this.selected = data.preview ?? null;
    this.view = data.preview ? 'visit' : data.view ?? this.view;
    this.habitat = data.habitat ?? this.habitat;
    this.status.textContent = '';
    this.render();
    if (data.preview) {
      this.content.querySelector('.zoo-creature[aria-label="Meet ' + names.get(data.preview).name + '"]')?.focus();
    }
  }

  renderMaps() {
    const visitors = this.liveVisitors;
    const cards = this.maps.filter(map => map.habitat === this.habitat).map(map => {
      const owned = this.owned.has(map.id);
      const remaining = Math.max(0, map.threshold - visitors);
      const eligible = map.species.map(id => names.get(id));
      const here = this.residents.filter(a => a.map === map.id);
      const expanded = owned && this.manage === map.id;
      const route = rateZoo(here, this.maps);
      const button = owned ? `<button class="zoo-action" data-manage="${map.id}" aria-expanded="${expanded}">Manage exhibits · ${here.length}</button>` :
        `<button disabled>Opens at ${map.threshold} visitors/day</button>`;
      const placements = expanded ? `<div class="map-placements">${here.map(c => `<div><strong>${c.name} #${c.number}</strong><button data-visit="${c.key}">Visit exhibit</button></div>`).join('')}
        <button data-view="inventory">Place from inventory</button></div>` : '';
      return `<article class="adoption-card map-card"><img src="zoo/art/${map.art}.webp" alt="">
        <div><small ${owned ? '' : 'data-shortfall="' + map.threshold + '"'}>${owned ? 'Open · ' + route.visitors + ' typical visitors/day' : remaining + ' more visitors/day'}</small>
        <h4>${map.name}</h4><p>${eligible.map(a => a.name).join(' · ')}</p>${button}${placements}</div></article>`;
    });
    this.content.innerHTML = `<div class="zoo-market" tabindex="0" aria-label="Habitat map shop">
      <div class="market-heading"><h3>${this.habitat} maps</h3><p>Maps open permanently at visitor milestones. Manage permanent exhibits from your inventory.</p>${this.ratingDetails()}</div>
      <div class="map-shelf">${cards.join('')}</div></div>`;
  }

  visit(key) {
    const copy = this.residents.find(c => c.key === key);
    if (!copy) return;
    this.selected = key;
    this.preview = null;
    this.habitat = copy.habitat;
    this.view = 'visit';
    this.removing = false;
    this.render();
  }

  renderInventory() {
    const placed = this.residents.length;
    const cards = this.catalog.flatMap(animal => {
      const group = this.copies.filter(c => c.species === animal.id);
      if (!group.length) return [];
      const ready = group.filter(c => !c.map).length;
      const destinationsForCopy = destinations(animal,[...this.owned],this.maps);
      const options = destinationsForCopy.map(id => `<option value="${id}">${this.maps.find(m => m.id === id)?.name ?? animal.habitat + ' trail'}</option>`).join('');
      return [`<details class="stock-card" ${this.expanded === animal.id || this.removing ? 'open' : ''}>
        <summary><img src="${animal.images[0]}" alt=""><span><strong>${animal.name}</strong><small>${ready} ready · ${group.length-ready} placed</small></span><b aria-label="${group.length} owned">×${group.length}</b></summary>
        <ul>${group.map(c => `<li><div><strong>${animal.name} #${c.number}</strong><small>${this.location(c)}</small></div>
          ${this.removing ? `<button data-remove="${c.key}">Select for removal</button>` :
            c.map ? `<button data-visit="${c.key}">Visit</button>` :
            `<div class="place-copy"><select data-destination="${animal.id}" aria-label="Destination for ${animal.name} #${c.number}">${options}</select><button class="zoo-action" data-place="${c.key}">Place permanently</button></div>`}</li>`).join('')}</ul></details>`];
    });
    this.content.innerHTML = `<div class="zoo-market inventory-panel"><div class="stock-heading"><div><h3>Animal inventory</h3>
      <p>${this.copies.length-placed} ready to place · ${placed} in exhibits</p></div>
      ${this.copies.length ? `<button class="stock-remove" data-remove-mode aria-pressed="${this.removing}">${this.removing ? 'Cancel removal' : 'Remove an animal'}</button>` : ''}</div>
      ${this.removing ? '<p>Select the individual animal you want to trade.</p>' : ''}
      ${cards.length ? '<div class="stock-grid">'+cards.join('')+'</div>' : '<p>Buy an animal, then choose its permanent exhibit to start attracting visitors.</p><button class="zoo-action" data-view="adopt">Browse animals</button>'}</div>`;
  }

  confirmRemoval(key, trigger) {
    const copy = this.copies.find(c => c.key === key);
    if (!copy || this.dialog?.open) return;
    const name = names.get(copy.species).name + ' #' + copy.number;
    const dialog = document.createElement('dialog');
    this.dialog = dialog;
    dialog.className = 'zoo-confirm';
    dialog.setAttribute('aria-labelledby','tradeTitle');
    dialog.setAttribute('aria-describedby','tradeDetail');
    dialog.innerHTML = `<h3 id="tradeTitle">Remove ${name}?</h3><p id="tradeDetail">Are you sure? This permanently removes ${name} from ${copy.map ? this.location(copy) : 'your inventory'}. You receive ${Math.floor(copy.price/2)} points, half the ${copy.price} paid.</p>
      <div><button class="zoo-action" autofocus>Keep animal</button><button class="stock-remove">Remove for ${Math.floor(copy.price/2)} pts</button></div>`;
    this.screen.append(dialog);
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (this.dialog === dialog) this.dialog = null;
      if (trigger.isConnected) trigger.focus();
    }, {once:true});
    dialog.querySelector('.zoo-action').onclick = () => dialog.close();
    dialog.querySelector('.stock-remove').onclick = () => {
      dialog.close();
      this.mutate('remove',{copyId:key});
    };
    dialog.showModal();
  }

  async mutate(action, options) {
    if (this.busy) return;
    const epoch = this.epoch;
    const previous = this.rating.visitors;
    const copy = this.copies.find(c => c.key === options.copyId);
    const animal = this.catalog.find(a => a.id === (options.itemId ?? copy?.species));
    if (!animal) return;
    this.busy = true;
    try {
      if (action === 'buy') {
        const intent = animal.id + '/' + options.quantity;
        if (this.pendingOrder?.intent !== intent) this.pendingOrder = {intent, requestId:crypto.randomUUID()};
        options.requestId = this.pendingOrder.requestId;
      }
      const result = await zooWallet(action, animal, options);
      if (epoch !== this.epoch) return;
      if (result.accepted || result.reason !== 'wallet_sync') this.pendingOrder = null;
      if (!result.accepted) {
        const messages = {insufficient_points:'You need more points for this purchase.', guess_required:'Guess this species correctly first.',
          wallet_sync:'Your wallet is connecting. Try again in a moment.', habitat_required:'Choose an open, compatible habitat.', already_placed:'This animal already has a permanent exhibit.'};
        this.status.textContent = messages[result.reason] ?? 'The inventory changed. Reopen Your Zoo to refresh.';
        return;
      }
      this.applyState(result);
      this.expanded = animal.id;
      this.removing = false;
      if (action === 'place') this.visit(copy.key);
      else { this.view = 'inventory'; this.render(); }
      const now = Date.now() + this.clockOffset;
      const effect = this.rating.visitors === previous ? '' : ` Visitors/day: ${visitorForecast(previous, now)} → ${visitorForecast(this.rating.visitors, now)}.`;
      this.status.textContent = action === 'buy' ? options.quantity + ' × ' + animal.name + ' added to inventory.' :
        action === 'place' ? animal.name + ' #' + copy.number + ' placed permanently.' + effect :
        animal.name + ' #' + copy.number + ' removed. +' + Math.floor(copy.price/2) + ' points.' + effect;
      (this.content.querySelector('[data-call]') ?? this.content.querySelector('details[open] summary') ?? this.content.querySelector('button'))?.focus();
    } catch (error) {
      if (epoch === this.epoch) this.status.textContent = error.message || 'Reopen your zoo to check your inventory.';
    } finally {
      if (epoch === this.epoch) this.busy = false;
    }
  }
}
