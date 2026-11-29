import { ANIMAL_DATABASE } from '../js/animal-data.js';
import { VOICE_LIBRARY } from '../js/voice-manifest.js';
import { Habitat } from './habitat.js';
import { HABITATS, rateZoo, visitorForecast, destinations, backdrop, loadInventory } from './exhibits.js';
import { zooWallet } from './wallet.js';

const names = new Map(ANIMAL_DATABASE.map(animal => [animal.id, animal]));
const rarity = { easy: 'Familiar', hard: 'Uncommon', expert: 'Rare' };
const number = new Intl.NumberFormat();
const fact = (id) => VOICE_LIBRARY.animals[id].script.replace(/^\[[^\]]+\]\s*/, '');

export class YourZoo {
  constructor(screen, audio) {
    this.screen = screen;
    this.audio = audio;
    this.content = screen.querySelector('#zooContent');
    this.status = screen.querySelector('#zooStatus');
    this.habitat = 'Woodland';
    this.view = 'visit';
    this.owned = new Set();
    this.discovered = new Set();
    this.placements = {};
    this.epoch = 0;
    this.paused = matchMedia('(prefers-reduced-motion: reduce)').matches;
    screen.querySelector('#zooHabitats').innerHTML = HABITATS.map(name =>
      '<button type="button" data-habitat="' + name + '">' + name + '</button>').join('');
    this.events = new AbortController();
    screen.addEventListener('click', event => this.click(event), { signal: this.events.signal });
  }

  async open() {
    this.close();
    const epoch = this.epoch;
    this.ready = false;
    this.owned.clear();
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
    this.epoch++;
    this.ready = false;
    clearInterval(this.crowdTimer);
    this.checkingCrowd = false;
    this.nextCrowdCheck = 0;
    this.busy = false;
    this.preview = null;
    this.scene?.destroy();
    this.scene = null;
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  destroy() {
    this.close();
    this.events.abort();
  }

  get residents() { return (this.catalog ?? []).filter(item => this.owned.has(item.id)); }

  applyState(state) {
    this.owned = new Set(state.owned);
    this.discovered = new Set(state.discovered);
    this.placements = state.placements ?? {};
    this.balance = state.totalPoints;
    this.clockOffset = Number.isFinite(state.sampledAt) ? state.sampledAt - Date.now() : 0;
  }

  get rating() { return rateZoo(this.residents, this.placements, this.maps); }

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
      // A concurrent adoption or move owns its newer balance and placements.
      for (const map of opened) this.owned.add(map.id);
      if (opened.length) {
        if (this.view !== 'visit') this.render();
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
      <p>Each reserve draws 4 visitors when occupied and 3 per resident. Each route rewards up to three additional species (+2 each) and behaviors (+3 each).</p></details>`;
  }

  adoptionButton(item, mapId) {
    if (this.owned.has(item.id)) return '<button disabled>In your zoo</button>';
    if (!this.discovered.has(item.id)) return '<button disabled>Guess correctly in ' + item.difficulty + '</button>';
    const options = destinations(item, [...this.owned], this.maps);
    const target = mapId ?? options[0];
    if (!options.includes(target)) {
      const required = this.maps.filter(map => map.species.includes(item.id)).map(map => map.name).join(' or ');
      return '<button disabled>Open ' + required + '</button>';
    }
    const name = this.maps.find(map => map.id === target)?.name ?? item.habitat + ' trail';
    return `<button class="zoo-action" data-buy="${item.id}" data-map="${target}">Adopt in ${name} · ${item.price} pts</button>`;
  }

  updateTotals() {
    this.screen.querySelector('#zooCount').textContent = String(this.residents.length);
    this.screen.querySelector('#zooVisitors').textContent = number.format(this.liveVisitors);
    this.screen.querySelector('#zooBalance').textContent = this.balance == null ? '…' : number.format(this.balance);
  }

  render() {
    this.scene?.destroy();
    this.scene = null;
    this.updateTotals();
    const selection = this.catalog.filter(item => item.habitat === this.habitat);
    const residents = selection.filter(item => this.owned.has(item.id));
    this.screen.querySelectorAll('[data-habitat]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.habitat === this.habitat)));
    this.screen.querySelectorAll('[data-view]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.view === this.view)));
    const milestone = this.ratingDetails();
    if (this.view === 'maps') {
      this.renderMaps();
      return;
    }
    if (this.view === 'adopt') {
      const cards = selection.map(item => {
        const owned = this.owned.has(item.id);
        return `<article class="adoption-card">
          <img src="${item.images[0]}" alt="${item.name}">
          <div>
            <small>${item.behavior} · ${rarity[item.difficulty]} · +${item.visitors} visitors/day</small>
            <h4>${item.name}</h4>
            ${owned || this.discovered.has(item.id) ? `<button type="button" data-preview="${item.id}">${owned ? 'Visit animal' : 'Meet animal'}</button>` : ''}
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
    const known = selection.filter(item => this.discovered.has(item.id) && !this.owned.has(item.id));
    const guest = known.find(item => item.id === this.preview) ?? (!residents.length ? known[0] : null);
    if (!guest && !residents.length) {
      this.content.innerHTML = `<div class="empty-exhibit" style="background-image:url('zoo/art/${this.habitat.toLowerCase()}.webp')">
        <div><h3>${this.habitat} trail</h3><p>Guess a ${this.habitat.toLowerCase()} species correctly in Animal Champion to unlock its adoption.</p>
        <button class="zoo-action" data-view="adopt">See species</button></div></div>`;
      return;
    }
    const featured = guest ?? residents.find(item => item.id === this.selected) ?? residents[0];
    const map = this.maps.find(m => m.id === this.placements[featured.id] && this.owned.has(m.id) && m.species.includes(featured.id));
    const exhibitName = map?.name ?? this.habitat + ' trail';
    const selectable = guest ? [...residents, guest] : residents;
    this.content.innerHTML = `<div class="habitat-visit">
      <div class="habitat-window">
        <div class="exhibit-heading"><div class="habitat-sign"><span>${featured.name} exhibit</span><h3>${exhibitName}</h3></div>
          <button class="motion-control" type="button" data-pause>${this.paused ? 'Play motion' : 'Pause motion'}</button>
        </div>
        <div class="habitat-stage" role="group" aria-label="${featured.name} habitat" data-land="${this.habitat.toLowerCase()}"></div>
      </div>
      <div class="keeper-panel">
        <label class="exhibit-picker">Exhibit
          <select aria-label="Choose an animal exhibit">${selectable.map(item =>
            `<option value="${item.id}" ${item.id === featured.id ? 'selected' : ''}>${item.name}</option>`).join('')}</select>
        </label>
        <div class="keeper-info">
          <small id="zooResidentLabel"></small>
          <h4 id="zooFeatured"></h4>
          <p id="zooFact"></p>
        </div>
        <div class="keeper-actions"></div>
        <p class="habitat-progress">Tap ${featured.name} to say hello.</p>${milestone}
      </div>
    </div>`;
    const stage = this.content.querySelector('.habitat-stage');
    stage.style.backgroundImage = 'url("zoo/art/' + backdrop(featured, map) + '.webp")';
    this.content.querySelector('select').onchange = event => {
      this.selected = event.target.value;
      this.preview = this.owned.has(this.selected) ? null : this.selected;
      this.render();
      this.content.querySelector('select').focus();
    };
    this.scene = new Habitat(stage, [featured], this.liveVisitors, (item, reaction) => {
      this.feature(item, true);
      this.status.textContent = item.name + ' ' + reaction + '.';
    }, this.paused, backdrop(featured, map));
    this.feature(featured, false);
  }

  feature(item, speak) {
    this.selected = item.id;
    const owned = this.owned.has(item.id);
    this.content.querySelector('#zooResidentLabel').textContent = owned ? 'Zoo resident' : 'Visiting animal · preview';
    this.content.querySelector('#zooFeatured').textContent = item.name;
    this.content.querySelector('#zooFact').textContent = fact(item.id).split('! ').slice(1).join('! ') || fact(item.id);
    this.content.querySelector('.keeper-actions').innerHTML = owned ?
      '<button class="zoo-action" data-call type="button">Call ' + item.name + ' over</button>' +
      '<button data-view="maps" type="button">Habitat maps</button>' :
      this.adoptionButton(item);
    if (speak) this.audio.playSequence([VOICE_LIBRARY.animals[item.id]]);
  }

  click(event) {
    const button = event.target.closest('button');
    if (!button || !this.screen.contains(button) || button.id === 'zooBack') return;
    const data = button.dataset;
    if ('reload' in data) { this.open(); return; }
    if (!this.ready || this.busy) return;
    if (data.place) { this.place(data.place, data.map); return; }
    if (data.manage) {
      this.manage = this.manage === data.manage ? null : data.manage;
      this.render();
      this.content.querySelector('[data-manage="' + data.manage + '"]')?.focus();
      return;
    }
    if (data.buy) { this.buy(data.buy, data.map); return; }
    if ('pause' in data) {
      this.paused = !this.paused;
      this.scene.setPaused(this.paused);
      button.textContent = this.paused ? 'Play motion' : 'Pause motion';
      return;
    }
    if ('call' in data) {
      this.scene.call();
      this.status.textContent = 'Your animals are gathering at the viewing spot.';
      return;
    }
    if (!data.view && !data.habitat && !data.preview) return;
    this.audio.cancel();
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
      const here = eligible.filter(a => this.owned.has(a.id) && this.placements[a.id] === map.id);
      const expanded = owned && this.manage === map.id;
      const route = rateZoo(this.residents.filter(a => this.placements[a.id] === map.id), this.placements, this.maps);
      const button = owned ? `<button class="zoo-action" data-manage="${map.id}" aria-expanded="${expanded}">Manage exhibits · ${here.length}</button>` :
        `<button disabled>Opens at ${map.threshold} visitors/day</button>`;
      const placements = expanded ? `<div class="map-placements">${eligible.map(a => {
        const placed = here.includes(a);
        return `<div><strong>${a.name}</strong>${placed ? `<button data-preview="${a.id}">Visit exhibit</button><button data-place="${a.id}" data-map="home">Return home</button>` :
          this.owned.has(a.id) ? `<button data-place="${a.id}" data-map="${map.id}">Place here</button>` : this.adoptionButton(this.catalog.find(item => item.id === a.id), map.id)}</div>`;
      }).join('')}</div>` : '';
      return `<article class="adoption-card map-card"><img src="zoo/art/${map.art}.webp" alt="">
        <div><small ${owned ? '' : 'data-shortfall="' + map.threshold + '"'}>${owned ? 'Open · ' + route.visitors + ' typical visitors/day' : remaining + ' more visitors/day'}</small>
        <h4>${map.name}</h4><p>${eligible.map(a => a.name).join(' · ')}</p>${button}${placements}</div></article>`;
    });
    this.content.innerHTML = `<div class="zoo-market" tabindex="0" aria-label="Habitat map shop">
      <div class="market-heading"><h3>${this.habitat} maps</h3><p>Maps open permanently at visitor milestones. Choose a map to place or adopt compatible animals.</p>${this.ratingDetails()}</div>
      <div class="map-shelf">${cards.join('')}</div></div>`;
  }

  async place(id, mapId) {
    const item = this.catalog.find(entry => entry.id === id);
    if (!item || this.busy) return;
    const epoch = this.epoch;
    this.busy = true;
    try {
      const result = await zooWallet('place', item, mapId);
      if (epoch !== this.epoch) return;
      if (!result.accepted) throw Error('This exhibit is unavailable. Reopen your zoo to check ownership.');
      this.applyState(result);
      this.selected = id;
      this.preview = null;
      this.view = 'visit';
      this.render();
      this.content.querySelector('[data-call]')?.focus();
      this.status.textContent = item.name + ' moved to ' + (this.maps.find(map => map.id === mapId)?.name ?? 'its home exhibit') + '.';
    } catch (error) {
      if (epoch === this.epoch) this.status.textContent = error.message;
    } finally {
      if (epoch === this.epoch) this.busy = false;
    }
  }

  async buy(id, mapId) {
    const item = this.catalog.find(entry => entry.id === id);
    if (!item || this.owned.has(id) || this.busy) return;
    const epoch = this.epoch;
    this.busy = true;
    this.status.textContent = 'Checking your points…';
    try {
      const result = await zooWallet('buy', item, mapId);
      if (epoch !== this.epoch) return;
      if (Number.isFinite(result.totalPoints)) this.balance = result.totalPoints;
      this.updateTotals();
      if (!result.accepted) {
        this.status.textContent = result.reason === 'insufficient_points' ?
          'You need ' + Math.max(0, item.price - this.balance) + ' more points. Each correct quiz answer earns 10.' :
          result.reason === 'guess_required' ? 'Guess this animal correctly in a quiz first.' : result.reason === 'habitat_required' ? 'Open a suitable habitat map first.' : 'Purchase unavailable. Reopen your zoo to check your wallet.';
        return;
      }
      this.applyState(result);
      this.preview = null;
      this.selected = id;
      this.habitat = item.habitat;
      this.view = 'visit';
      this.render();
      this.content.querySelector('[data-call]')?.focus();
      this.status.textContent = item.name + ' is home! Your zoo now attracts ' + this.liveVisitors + ' visitors per day.';
      this.audio.playSequence([VOICE_LIBRARY.animals[id]]);
    } catch (error) {
      if (epoch === this.epoch) this.status.textContent = error.message || 'Reopen the zoo to check this adoption.';
    } finally {
      if (epoch === this.epoch) this.busy = false;
    }
  }
}
