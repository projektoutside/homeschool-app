export const HABITATS = ['Woodland', 'Coast', 'Wetlands', 'Grassland'];

// A reserve can have several exhibits. Only explicitly grouped species share a scene.
export function exhibitNeighbors(featured, residents, map) {
  if (!featured.key) return [featured];
  const species = map?.sharedExhibits?.find(group => group.includes(featured.species)) ?? [featured.species];
  return residents.filter(animal => animal.map === featured.map && species.includes(animal.species));
}

export function rateZoo(residents, maps = []) {
  const routes = new Map();
  const regions = new Set();
  let appeal = 0, variety = 0, behaviors = 0, reserves = 0;
  const seen = new Set();
  for (const animal of residents) {
    const reserve = maps.find(m => m.id === animal.map && m.species.includes(animal.id));
    const key = reserve?.id ?? animal.habitat;
    const route = routes.get(key) ?? {count:0, species:new Set(), behaviors:new Set(), reserve:Boolean(reserve)};
    route.count++;
    route.species.add(animal.id);
    route.behaviors.add(animal.behavior);
    routes.set(key, route);
    regions.add(animal.habitat);
    appeal += seen.has(animal.id) ? Math.max(2, Math.floor(animal.visitors / 2)) : animal.visitors;
    seen.add(animal.id);
  }
  for (const route of routes.values()) {
    variety += 2 * Math.min(3, route.species.size - 1);
    behaviors += 3 * Math.min(3, route.behaviors.size - 1);
    if (route.reserve) reserves += 4 + 3 * route.count;
  }
  const trails = 2 * Math.max(0, regions.size - 1);
  const visitors = appeal + variety + behaviors + reserves + trails;
  const stars = [1,24,60,110,170].filter(min => visitors >= min).length;
  return {visitors, stars, appeal, variety, behaviors, reserves, trails};
}

// A shared UTC day pattern and a rising/falling crowd wave stay consistent across reloads.
export function visitorForecast(typical, now = Date.now()) {
  if (!typical) return 0;
  const day = Math.floor(now / 86400000);
  const phase = (Math.floor(now / 8000) + day) % 12;
  const wave = [0,3,6,9,6,3,0,-3,-6,-9,-6,-3][phase];
  const demand = [-3,1,0,4,6,2,-2][day % 7] + wave;
  const change = Math.max(Math.floor((typical * Math.abs(demand) + 50) / 100), Math.abs(demand) >= 6 ? 1 : 0);
  return Math.max(1, typical + Math.sign(demand) * change);
}

export function destinations(animal, owned, maps) {
  const eligible = maps.filter(map => owned.includes(map.id) && map.species.includes(animal.id));
  return [...eligible.map(map => map.id), ...(animal.starter ? ['home'] : [])];
}

export function exhibitResidents(copies, catalog) {
  const species = new Map(catalog.map(a => [a.id,a]));
  return copies.filter(c => !c.removed && c.map && species.has(c.species))
    .map(c => ({...species.get(c.species), ...c}));
}

export function applyZoo(state, animals, maps, command = {}, now = Date.now()) {
  const {action='list', itemId, mapId, copyId, requestId, quantity=1} = command;
  state.discovered ??= [];
  if (!state.copies) {
    state.copies = animals.filter(a => state.owned.includes(a.id)).map(a => ({
      key:'legacy-'+a.id, species:a.id, number:1, price:a.price, map:state.placements?.[a.id] ?? 'home',
    }));
    state.owned = state.owned.filter(id => maps.some(m => m.id === id));
    delete state.placements;
  }
  function unlock() {
    const score = rateZoo(exhibitResidents(state.copies, animals), maps);
    const live = visitorForecast(score.visitors, now);
    for (const map of maps) if (live >= map.threshold && !state.owned.includes(map.id)) state.owned.push(map.id);
  }
  unlock();
  const copy = state.copies.find(c => c.key === copyId);
  const animal = animals.find(a => a.id === (action === 'buy' ? itemId : copy?.species));
  let reason;
  if (action === 'buy') {
    if (!animal || !Number.isInteger(quantity) || quantity < 1 || quantity > 10 ||
        !/^[a-f0-9-]{36}$/i.test(requestId ?? '')) reason = 'invalid';
    else if (!state.copies.some(c => c.key === requestId + ':1')) {
      if (!state.discovered.includes(animal.id)) reason = 'guess_required';
      else if (!destinations(animal,state.owned,maps).length) reason = 'habitat_required';
      else if (state.totalPoints < animal.price * quantity) reason = 'insufficient_points';
      else {
        let number = state.copies.reduce((n,c) => c.species === animal.id ? Math.max(n,c.number) : n, 0);
        state.totalPoints -= animal.price * quantity;
        for (let i=1; i<=quantity; i++) state.copies.push({
          key:requestId+':'+i, species:animal.id, number:++number, price:animal.price, map:null,
        });
      }
    }
  } else if (action === 'place') {
    if (!copy || copy.removed || !animal) reason = 'invalid';
    else if (copy.map && copy.map !== mapId) reason = 'already_placed';
    else if (!copy.map && !destinations(animal,state.owned,maps).includes(mapId)) reason = 'habitat_required';
    else copy.map = mapId;
  } else if (action === 'remove') {
    if (!copy) reason = 'invalid';
    else if (!copy.removed) {
      copy.removed = true;
      state.totalPoints += Math.floor(copy.price / 2);
    }
  } else if (action !== 'list') reason = 'invalid';
  if (!reason && (action === 'place' || action === 'remove')) unlock();
  return {...state, sampledAt:now, accepted:!reason, reason:reason ?? null};
}

let inventory;
export function loadInventory() {
  const read = async file => {
    const response = await fetch(new URL(file, import.meta.url));
    if (!response.ok) throw Error('Zoo catalog unavailable.');
    return response.json();
  };
  return inventory ??= Promise.all([read('catalog.json'), read('maps.json')])
    .then(([animals, maps]) => ({animals, maps}))
    .catch(error => { inventory = null; throw error; });
}

const homeArt = {walrus:'home-ice', seahorse:'home-grass', shoebill:'home-marsh', saiga:'home-steppe',
  'secretary-bird':'grassland'};
export function backdrop(animal, map) {
  return map?.art ?? homeArt[animal.id] ?? animal.habitat.toLowerCase();
}
