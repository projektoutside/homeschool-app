import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { backdrop, canPlace } from '../public/Games/Animal Champion/zoo/exhibits.js';
import { ANIMAL_DATABASE } from '../public/Games/Animal Champion/js/animal-data.js';
import { HABITATS, attendance } from '../public/Games/Animal Champion/zoo/habitat.js';

const zoo = new URL('../public/Games/Animal Champion/zoo/', import.meta.url);
const catalog = JSON.parse(await readFile(new URL('catalog.json', zoo), 'utf8'));

test('each collectible has a quiz identity and a four-frame transparent movement strip', async () => {
  assert.equal(new Set(catalog.map(item => item.id)).size, 20);
  const reviewed = JSON.parse(await readFile(new URL('./zoo-reviewed-art.json', import.meta.url), 'utf8'));
  for (const item of catalog) {
    assert.ok(ANIMAL_DATABASE.some(animal => animal.id === item.id));
    const image = await readFile(new URL('art/' + item.id + '.webp', zoo));
    const format = image.toString('ascii', 12, 16);
    assert.ok(['VP8X','VP8L'].includes(format));
    assert.equal(createHash('sha256').update(image).digest('hex'), reviewed[item.id], 'Review ' + item.id + ' with scripts/checkZooArt.py');
    const lossless = format === 'VP8L';
    const bits = lossless ? image.readUInt32LE(21) : 0;
    assert.ok(lossless ? (bits >>> 28) & 1 : image[20] & 0x10, item.id + ' must have alpha');
    assert.equal(lossless ? (bits & 0x3fff) + 1 : image.readUIntLE(24, 3) + 1, 1024);
    assert.equal(lossless ? ((bits >>> 14) & 0x3fff) + 1 : image.readUIntLE(27, 3) + 1, 256);
  }
});

test('every species has a free exhibit and a compatible expansion within attainable visitor milestones', async () => {
  const maps = JSON.parse(await readFile(new URL('maps.json', zoo), 'utf8'));
  assert.equal(new Set(maps.map(map => map.id)).size, maps.length);
  for (const map of maps) {
    assert.ok(map.threshold > 0 && map.threshold <= attendance(catalog));
    assert.ok(map.price > 0 && map.species.length);
    for (const id of map.species) assert.ok(catalog.some(a => a.id === id && a.habitat === map.habitat));
    assert.ok((await readFile(new URL('art/' + map.art + '.webp', zoo))).length > 1000);
  }
  for (const animal of catalog) {
    const map = maps.find(m => m.species.includes(animal.id));
    assert.ok(map);
    assert.ok((await readFile(new URL('art/' + backdrop(animal) + '.webp', zoo))).length > 1000);
    assert.ok(canPlace([animal.id, map.id], animal.id, map.id, maps));
    assert.ok(canPlace([animal.id], animal.id, 'home', maps));
    assert.equal(canPlace([animal.id], animal.id, map.id, maps), false);
    assert.equal(canPlace([map.id], animal.id, map.id, maps), false);
  }
  assert.equal(canPlace(['moose','map-fjord'], 'moose', 'map-fjord', maps), false);
});

test('attendance increases with rarity and awards each three- and five-species habitat bonus once', () => {
  assert.equal(attendance([]), 0);
  for (const habitat of HABITATS) {
    const residents = catalog.filter(item => item.habitat === habitat);
    assert.equal(residents.length, 5);
    let baseVisitors = 0;
    residents.forEach((item, index) => {
      baseVisitors += item.visitors;
      const expectedBonus = [0, 0, 8, 8, 20][index];
      assert.equal(attendance(residents.slice(0, index + 1)), baseVisitors + expectedBonus);
    });
  }
  assert.equal(attendance(catalog), 234);
  assert.ok(catalog.find(item => item.id === 'shoebill').visitors > catalog.find(item => item.id === 'swan').visitors);
});
