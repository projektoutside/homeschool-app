export const HABITATS = ['Woodland', 'Coast', 'Wetlands', 'Grassland'];
export const habitatBonus = count => count >= 5 ? 20 : count >= 3 ? 8 : 0;
export function attendance(residents) {
  return residents.reduce((sum, animal) => sum + animal.visitors, 0) +
    HABITATS.reduce((sum, region) => sum + habitatBonus(residents.filter(animal => animal.habitat === region).length), 0);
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
