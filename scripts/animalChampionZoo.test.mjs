import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { applyZoo, backdrop, canPlace, rateZoo, visitorForecast } from '../public/Games/Animal Champion/zoo/exhibits.js';
import { ANIMAL_DATABASE } from '../public/Games/Animal Champion/js/animal-data.js';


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
    assert.ok(map.threshold > 0 && map.threshold <= rateZoo(catalog).visitors);
    assert.ok(map.price === undefined && map.species.length);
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

test('guessing, visitor milestones, compatible adoption and exhibit variety drive progression', async () => {
  const maps = JSON.parse(await readFile(new URL('maps.json', zoo)));
  const state = {totalPoints:0, owned:[], discovered:[]};
  const run = (action,id,map) => applyZoo(state,catalog,maps,action,id,map,8000);
  assert.equal(run('buy','beaver').reason,'guess_required');
  state.discovered.push('beaver','skunk','moose','seahorse');
  assert.equal(run('buy','beaver').reason,'insufficient_points');
  state.totalPoints = 3000;
  assert.equal(run('buy','seahorse').reason,'habitat_required');
  assert.equal(run('buy','map-birch').reason,'invalid');
  run('buy','beaver'); run('buy','skunk');
  const score = () => rateZoo(catalog.filter(a => state.owned.includes(a.id)),state.placements,maps);
  assert.equal(score().visitors,11);
  assert.ok(!state.owned.includes('map-birch'));
  run('buy','moose');
  assert.ok(state.owned.includes('map-birch'));
  const balance = state.totalPoints, old = score().visitors;
  assert.ok(run('place','moose','map-birch').accepted);
  assert.ok(score().visitors > old);
  assert.equal(run('place','beaver','map-aurora').reason,'invalid');
  assert.equal(run('buy','moose').totalPoints,balance);
  const unlocked = new Set(state.owned);
  run('place','moose','home');
  for (const id of unlocked) assert.ok(state.owned.includes(id));
  state.discovered = catalog.map(a => a.id);
  for (let pass=0; pass<catalog.length; pass++) {
    for (const a of catalog) run('buy',a.id);
    for (const a of catalog) {
      const reserve = maps.find(m => state.owned.includes(m.id) && m.species.includes(a.id));
      if (reserve) run('place',a.id,reserve.id);
    }
  }
  assert.equal(state.owned.length,catalog.length+maps.length);
  assert.equal(score().stars,5);
});

test('attendance changes over time, survives reloads and never fabricates visitors for an empty zoo', () => {
  const samples = Array.from({length:12}, (_,i)=>visitorForecast(120,8000*i));
  assert.ok(new Set(samples).size >= 6);
  assert.ok(Math.min(...samples)<120 && Math.max(...samples)>120);
  assert.equal(visitorForecast(0,32000),0);
  assert.equal(visitorForecast(120,8000),visitorForecast(120,15999));
  assert.notEqual(visitorForecast(120,8000),visitorForecast(120,86408000));
});

test('a visitor surge opens a map permanently without touching points', async () => {
  const maps = JSON.parse(await readFile(new URL('maps.json',zoo)));
  const state = {owned:['beaver','skunk'],totalPoints:0};
  applyZoo(state,catalog,maps,'list',null,null,8000);
  assert.ok(!state.owned.includes('map-birch'));
  applyZoo(state,catalog,maps,'list',null,null,24000);
  assert.ok(state.owned.includes('map-birch'));
  applyZoo(state,catalog,maps,'list',null,null,72000);
  assert.ok(state.owned.includes('map-birch'));
  assert.equal(state.totalPoints,0);
});
