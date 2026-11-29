export const HABITATS = ['Woodland', 'Coast', 'Wetlands', 'Grassland'];

// Each map is a visitor route through separate species exhibits.
export function rateZoo(residents, placements = {}, maps = []) {
  const routes = new Map();
  const regions = new Set();
  let appeal = 0, variety = 0, behaviors = 0, reserves = 0;
  for (const animal of new Map(residents.map(a => [a.id, a])).values()) {
    const reserve = maps.find(m => m.id === placements[animal.id] && m.species.includes(animal.id));
    const key = reserve?.id ?? animal.habitat;
    const route = routes.get(key) ?? {count:0, behaviors:new Set(), reserve:Boolean(reserve)};
    route.count++;
    route.behaviors.add(animal.behavior);
    routes.set(key, route);
    regions.add(animal.habitat);
    appeal += animal.visitors;
  }
  for (const route of routes.values()) {
    variety += 2 * Math.min(3, route.count - 1);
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

export function applyZoo(state, animals, maps, action = 'list', id, requestedMap, now = Date.now()) {
  state.placements ??= {};
  state.discovered ??= [];
  const unlock = () => {
    const residents = animals.filter(a => state.owned.includes(a.id));
    const {visitors} = rateZoo(residents, state.placements, maps);
    for (const map of maps) if (visitorForecast(visitors, now) >= map.threshold && !state.owned.includes(map.id)) state.owned.push(map.id);
  };
  unlock();
  const animal = animals.find(a => a.id === id);
  let reason;
  if (action === 'buy') {
    if (!animal) reason = 'invalid';
    else if (!state.owned.includes(id)) {
      const available = destinations(animal, state.owned, maps);
      const map = requestedMap || available[0];
      if (!state.discovered.includes(id)) reason = 'guess_required';
      else if (!available.includes(map)) reason = 'habitat_required';
      else if (state.totalPoints < animal.price) reason = 'insufficient_points';
      else {
        state.totalPoints -= animal.price;
        state.owned.push(id);
        state.placements[id] = map;
      }
    }
  } else if (action === 'place') {
    if (animal && canPlace(state.owned, id, requestedMap, maps)) state.placements[id] = requestedMap;
    else reason = 'invalid';
  } else if (action !== 'list') reason = 'invalid';
  if (!reason && action !== 'list') unlock();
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

export function canPlace(owned, animal, map, maps) {
  return owned.includes(animal) && !animal.startsWith('map-') && (map === 'home' ||
    (owned.includes(map) && maps.some(item => item.id === map && item.species.includes(animal))));
}

const homeArt = {walrus:'home-ice', seahorse:'home-grass', shoebill:'home-marsh', saiga:'home-steppe',
  'secretary-bird':'grassland'};
export function backdrop(animal, map) {
  return map?.art ?? homeArt[animal.id] ?? animal.habitat.toLowerCase();
}
