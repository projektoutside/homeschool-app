import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { ANIMAL_DATABASE } from '../public/Games/Animal Champion/js/animal-data.js';
import { HABITATS, attendance } from '../public/Games/Animal Champion/zoo/habitat.js';

const zoo = new URL('../public/Games/Animal Champion/zoo/', import.meta.url);
const catalog = JSON.parse(await readFile(new URL('catalog.json', zoo), 'utf8'));

test('each collectible has a quiz identity and a four-frame transparent movement strip', async () => {
  assert.equal(new Set(catalog.map(item => item.id)).size, 20);
  for (const item of catalog) {
    assert.ok(ANIMAL_DATABASE.some(animal => animal.id === item.id));
    const image = await readFile(new URL('art/' + item.id + '.webp', zoo));
    assert.equal(image.toString('ascii', 8, 16), 'WEBPVP8X');
    assert.ok(image[20] & 0x10, item.id + ' must have alpha');
    assert.equal(image.readUIntLE(24, 3) + 1, 1024);
    assert.equal(image.readUIntLE(27, 3) + 1, 256);
  }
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
