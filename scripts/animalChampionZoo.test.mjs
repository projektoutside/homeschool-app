import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import { applyZoo, backdrop, destinations, exhibitNeighbors, exhibitResidents, rateZoo, visitorForecast } from '../public/Games/Animal Champion/zoo/exhibits.js';
import { ANIMAL_DATABASE } from '../public/Games/Animal Champion/js/animal-data.js';


const zoo = new URL('../public/Games/Animal Champion/zoo/', import.meta.url);
const catalog = JSON.parse(await readFile(new URL('catalog.json', zoo), 'utf8'));

test('reserve neighbors share only their designated exhibit and placement', async () => {
  const maps = JSON.parse(await readFile(new URL('maps.json',zoo)));
  for (const map of maps) {
    const groups = (map.sharedExhibits ?? []).flat();
    assert.equal(new Set(groups).size,groups.length);
    assert.ok(groups.every(species => map.species.includes(species)));
    const residents = map.species.map(species=>({key:species,species,map:map.id}));
    for (const animal of residents) {
      const group = map.sharedExhibits?.find(g=>g.includes(animal.species)) ?? [animal.species];
      assert.deepEqual(exhibitNeighbors(animal,[...residents,{...animal,map:'home'}],map),residents.filter(c=>group.includes(c.species)));
    }
  }
  const birch = maps.find(m=>m.id==='map-birch');
  assert.deepEqual(new Set(birch.sharedExhibits[0]),new Set(['beaver','moose','woodpecker']));
  assert.equal(maps.find(m=>m.id==='map-fjord').sharedExhibits,undefined);
});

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
    assert.ok(destinations(animal,[map.id],maps).includes(map.id));
    assert.deepEqual(destinations(animal,[],maps),animal.starter ? ['home'] : []);
  }
});

test('individual purchases, fixed exhibits and half-price trades survive reloads and retries', async () => {
  const maps = JSON.parse(await readFile(new URL('maps.json',zoo)));
  const state = {owned:[], totalPoints:0, discovered:[]};
  const run = (action, options={}) => applyZoo(state,catalog,maps,{action,requestId:randomUUID(),...options},8000);
  const score = () => rateZoo(exhibitResidents(state.copies,catalog),maps);
  const itemId = 'moose', requestId = randomUUID(), buy = {requestId,itemId,quantity:3};
  assert.equal(run('buy',buy).reason,'guess_required');
  state.discovered.push(itemId,'seahorse');
  state.totalPoints = 239;
  assert.equal(run('buy',buy).reason,'insufficient_points');
  assert.equal(state.totalPoints,239);
  assert.equal(state.copies.length,0);
  state.totalPoints = 1000;
  assert.equal(run('buy',{itemId:'seahorse'}).reason,'habitat_required');
  assert.equal(run('buy',{itemId:'map-birch'}).reason,'invalid');
  assert.equal(run('buy',buy).totalPoints,760);
  assert.equal(run('buy',buy).totalPoints,760);
  assert.deepEqual(state.copies.map(c=>c.number),[1,2,3]);
  assert.equal(score().visitors,0);
  const [first,second,third] = state.copies;
  const place = (c,mapId) => run('place',{copyId:c.key,mapId});
  assert.equal(place(first,'map-fjord').reason,'habitat_required');
  assert.ok(place(first,'home').accepted);
  const single = score();
  assert.ok(single.visitors>0);
  assert.ok(place(second,'home').accepted);
  assert.ok(score().visitors>single.visitors);
  assert.equal(score().variety,single.variety);
  assert.ok(score().appeal<single.appeal*2);
  state.discovered.push('beaver');
  run('buy',{itemId:'beaver'});
  place(state.copies.at(-1),'home');
  assert.ok(state.owned.includes('map-birch'));
  assert.ok(place(third,'map-birch').accepted);
  assert.ok(place(third,'map-birch').accepted);
  assert.equal(place(third,'home').reason,'already_placed');
  const peak = score().visitors;
  first.price = 61; // A historical price differs from the current catalog.
  assert.equal(run('remove',{copyId:first.key}).totalPoints,770);
  assert.ok(score().visitors<peak);
  assert.equal(run('remove',{copyId:first.key}).totalPoints,770);
  assert.equal(run('buy',buy).totalPoints,770);
  assert.equal(place(first,'home').reason,'invalid');
  assert.equal(third.map,'map-birch');
  run('buy',{itemId});
  assert.equal(state.copies.at(-1).number,4);
  const saved = JSON.parse(JSON.stringify(state));
  assert.deepEqual(applyZoo(saved,catalog,maps,{},8000).copies,state.copies);
});

test('legacy residents retain their home and all visitor milestones remain reachable', async () => {
  const maps = JSON.parse(await readFile(new URL('maps.json',zoo)));
  const state = {owned:['moose','map-birch'], placements:{moose:'map-birch'}, totalPoints:10000,discovered:catalog.map(a=>a.id)};
  const run = command => applyZoo(state,catalog,maps,command,8000);
  assert.equal(run({}).copies[0].map,'map-birch');
  assert.deepEqual(state.owned,['map-birch']);
  for (let pass=0;pass<4;pass++) {
    for (const a of catalog) {
      if (state.copies.some(c=>c.species===a.id)) continue;
      const [mapId] = destinations(a,state.owned,maps);
      if (!mapId) continue;
      const requestId = randomUUID();
      assert.ok(run({action:'buy',itemId:a.id,requestId}).accepted);
      assert.ok(run({action:'place',copyId:requestId+':1',mapId}).accepted);
    }
  }
  assert.equal(state.copies.length,catalog.length);
  assert.equal(state.owned.length,maps.length);
  assert.equal(rateZoo(exhibitResidents(state.copies,catalog),maps).stars,5);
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
  applyZoo(state,catalog,maps,{},8000);
  assert.ok(!state.owned.includes('map-birch'));
  applyZoo(state,catalog,maps,{},24000);
  assert.ok(state.owned.includes('map-birch'));
  applyZoo(state,catalog,maps,{},72000);
  assert.ok(state.owned.includes('map-birch'));
  assert.equal(state.totalPoints,0);
});
