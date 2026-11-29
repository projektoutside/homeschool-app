import { ANIMAL_DATABASE } from '../js/animal-data.js';
import { VOICE_LIBRARY } from '../js/voice-manifest.js';
import { Habitat } from './habitat.js';
import { HABITATS, attendance, backdrop, loadInventory } from './exhibits.js';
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
      this.owned = new Set(state.owned);
      this.placements = state.placements ?? {};
      this.balance = state.totalPoints;
      this.ready = true;
      this.status.textContent = '';
      this.render();
    } catch (error) {
      if (epoch !== this.epoch) return;
      this.status.textContent = error.message || 'Your zoo could not load.';
      this.content.innerHTML = '<button class="zoo-action" data-reload>Reload zoo</button>';
    }
  }

  close() {
    this.epoch++;
    this.ready = false;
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

  updateTotals() {
    this.screen.querySelector('#zooCount').textContent = String(this.residents.length);
    this.screen.querySelector('#zooVisitors').textContent = number.format(attendance(this.residents));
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
    const milestone = residents.length < 3 ? 'Welcome 3 species for 8 extra visitors per day.' :
      residents.length < 5 ? 'Welcome all 5 species to raise the habitat bonus to 20.' : 'Habitat complete · 20 extra visitors per day.';
    if (this.view === 'maps') {
      this.renderMaps();
      return;
    }
    if (this.view === 'adopt') {
      const cards = selection.map(item => {
        const owned = this.owned.has(item.id);
        const adoption = owned ? 'In your zoo' : `Adopt · ${item.price} pts`;
        return `<article class="adoption-card">
          <img src="${item.images[0]}" alt="${item.name}">
          <div>
            <small>${rarity[item.difficulty]} · +${item.visitors} visitors/day</small>
            <h4>${item.name}</h4>
            <button type="button" data-preview="${item.id}">${owned ? 'Visit animal' : 'Meet animal'}</button>
            <button class="zoo-action" type="button" data-buy="${item.id}" ${owned ? 'disabled' : ''}>${adoption}</button>
          </div>
        </article>`;
      });
      this.content.innerHTML = `<div class="zoo-market" tabindex="0" aria-label="Animal adoption catalog">
        <div class="market-heading"><h3>${this.habitat} adoptions</h3><p>${milestone}</p></div>
        <div class="animal-shelf">${cards.join('')}</div>
      </div>`;
      return;
    }
    const guest = selection.find(item => item.id === this.preview && !this.owned.has(item.id)) ?? (!residents.length ? selection[0] : null);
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
        <p class="habitat-progress">Tap ${featured.name} to say hello. ${milestone}</p>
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
    this.scene = new Habitat(stage, [featured], attendance(this.residents), (item, reaction) => {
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
      '<button class="zoo-action" data-buy="' + item.id + '" type="button">Adopt · ' + item.price + ' pts</button>';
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
    if (data.buy) { this.buy(data.buy); return; }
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
    const visitors = attendance(this.residents);
    const cards = this.maps.filter(map => map.habitat === this.habitat).map(map => {
      const owned = this.owned.has(map.id);
      const remaining = Math.max(0, map.threshold - visitors);
      const eligible = map.species.map(id => names.get(id));
      const here = eligible.filter(a => this.owned.has(a.id) && this.placements[a.id] === map.id);
      const expanded = owned && this.manage === map.id;
      const button = owned ? `<button class="zoo-action" data-manage="${map.id}" aria-expanded="${expanded}">Manage exhibits · ${here.length}</button>` :
        `<button class="zoo-action" data-buy="${map.id}" ${remaining ? 'disabled' : ''}>${remaining ? 'Unlock at ' + map.threshold + ' visitors/day' : 'Buy map · ' + map.price + ' pts'}</button>`;
      const placements = expanded ? `<div class="map-placements">${eligible.map(a => {
        const placed = here.includes(a);
        return `<div><strong>${a.name}</strong>${placed ? `<button data-preview="${a.id}">Visit exhibit</button><button data-place="${a.id}" data-map="home">Return home</button>` :
          this.owned.has(a.id) ? `<button data-place="${a.id}" data-map="${map.id}">Place here</button>` : '<span>Adopt first</span>'}</div>`;
      }).join('')}</div>` : '';
      return `<article class="adoption-card map-card"><img src="zoo/art/${map.art}.webp" alt="">
        <div><small>${owned ? 'Owned' : remaining ? remaining + ' more visitors/day · ' + map.price + ' pts' : 'Milestone reached'}</small>
        <h4>${map.name}</h4><p>${eligible.map(a => a.name).join(' · ')}</p>${button}${placements}</div></article>`;
    });
    this.content.innerHTML = `<div class="zoo-market" tabindex="0" aria-label="Habitat map shop">
      <div class="market-heading"><h3>${this.habitat} maps</h3><p>Grow daily visitors to unlock maps. Buy one with points, then place each resident in a separate exhibit.</p></div>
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
      this.placements = result.placements;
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

  async buy(id) {
    const item = [...this.catalog, ...this.maps].find(entry => entry.id === id);
    if (!item || this.owned.has(id) || this.busy) return;
    const epoch = this.epoch;
    this.busy = true;
    this.status.textContent = 'Checking your points…';
    try {
      const result = await zooWallet('buy', item);
      if (epoch !== this.epoch) return;
      if (Number.isFinite(result.totalPoints)) this.balance = result.totalPoints;
      this.updateTotals();
      if (!result.accepted) {
        this.status.textContent = result.reason === 'insufficient_points' ?
          'You need ' + Math.max(0, item.price - this.balance) + ' more points. Each correct quiz answer earns 10.' :
          result.reason === 'visitor_gate' ? 'Grow your daily visitors to unlock this map.' : 'Purchase unavailable. Reopen your zoo to check your wallet.';
        return;
      }
      this.owned.add(id);
      if (item.species) {
        this.manage = id;
        this.render();
        this.content.querySelector('[data-manage="' + id + '"]')?.focus();
        this.status.textContent = item.name + ' is yours. Choose a resident to place in its own exhibit.';
        return;
      }
      this.preview = null;
      this.selected = id;
      this.habitat = item.habitat;
      this.view = 'visit';
      this.render();
      this.content.querySelector('[data-call]')?.focus();
      this.status.textContent = item.name + ' is home! Your zoo now attracts ' + attendance(this.residents) + ' visitors per day.';
      this.audio.playSequence([VOICE_LIBRARY.animals[id]]);
    } catch (error) {
      if (epoch === this.epoch) this.status.textContent = error.message || 'Reopen the zoo to check this adoption.';
    } finally {
      if (epoch === this.epoch) this.busy = false;
    }
  }
}
