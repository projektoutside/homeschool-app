import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { rateZoo, visitorForecast } from '../public/Games/Animal Champion/zoo/exhibits.js';
import { PGlite } from '@electric-sql/pglite';

const schemaPath = fileURLToPath(new URL('../supabase/schema.sql', import.meta.url));
const POINTS_SECTION = '-- Per-user cumulative points totals and idempotent game point events';
const USER_A = '00000000-0000-4000-8000-000000000001';
const USER_B = '00000000-0000-4000-8000-000000000002';

test('points RPC owns writes, is idempotent, and isolates users', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      insert into auth.users (id) values ('${USER_A}'), ('${USER_B}');
    `);

    const schema = await readFile(schemaPath, 'utf8');
    const pointsIndex = schema.indexOf(POINTS_SECTION);
    assert.ok(pointsIndex >= 0, 'points schema section exists');
    await db.exec(schema.slice(pointsIndex));
    await db.exec(`
      grant usage on schema public to anon, authenticated;
      grant select on public.user_points_totals, public.user_points_events to authenticated;
      set role authenticated;
      select set_config('request.jwt.claim.sub', '${USER_A}', false);
    `);

    await assert.rejects(
      db.query(`insert into public.user_points_totals (user_id, total_points) values ('${USER_A}', 500)`),
      /permission denied/,
    );
    await assert.rejects(
      db.query(`insert into public.user_points_events (user_id, game_id, session_id, event_id, points) values ('${USER_A}', 'game', 'session', 'direct', 500)`),
      /permission denied/,
    );

    const apply = (eventId, points) => db.query(
      'select * from public.apply_game_points_event($1, $2, $3, $4)',
      ['game', 'session', eventId, points],
    );
    assert.deepEqual((await apply('first', 10)).rows[0], {
      accepted: true, total_points: 10, reason: null,
    });
    assert.deepEqual((await apply('first', 10)).rows[0], {
      accepted: false, total_points: 10, reason: 'duplicate',
    });
    assert.deepEqual((await apply('too-much', -11)).rows[0], {
      accepted: false, total_points: 10, reason: 'insufficient_points',
    });
    assert.equal((await db.query('select count(*)::int as count from public.user_points_events')).rows[0].count, 1);

    const buy = (item, price) => db.query(
      'select * from public.apply_game_points_event($1, $2, $3, $4)',
      ['word-puzzle-game', 'word-shop-v1', item, -price],
    );
    assert.deepEqual((await buy('block-wood', 9)).rows[0], {
      accepted: true, total_points: 1, reason: null,
    });
    assert.deepEqual((await buy('block-wood', 9)).rows[0], {
      accepted: false, total_points: 1, reason: 'duplicate',
    });
    assert.equal((await buy('border-rainbow', 2)).rows[0].reason, 'insufficient_points');
    const inventory = await db.query(
      "select event_id, points from public.user_points_events where session_id = 'word-shop-v1' and points < 0",
    );
    assert.deepEqual(inventory.rows, [{ event_id: 'block-wood', points: -9 }]);

    const catalog = JSON.parse(await readFile(new URL('../public/Games/Animal Champion/zoo/catalog.json', import.meta.url), 'utf8'));
    const adopt = (id, delta) => db.query(
      'select * from public.apply_game_points_event($1,$2,$3,$4)', ['animal-champion', 'your-zoo-v1', id, delta],
    );
    const maps = JSON.parse(await readFile(new URL('../public/Games/Animal Champion/zoo/maps.json', import.meta.url)));
    const sqlCatalog = (await db.query('select * from public.animal_zoo_catalog()')).rows;
    for (const row of [...catalog,...maps]) {
      const actual = sqlCatalog.find(a => a.id === row.id);
      assert.deepEqual(actual,{id:row.id,habitat:row.habitat,price:row.price ?? 0,visitors:row.visitors ?? 0,
        threshold:row.threshold ?? 0,species:row.species ?? null});
    }
    const cmd = async (action,animal=null,map=null) =>
      (await db.query('select public.animal_zoo_command($1,$2,$3) as state',[action,animal,map])).rows[0].state;
    const guess = (id, metadata, outcome='correct') => db.query(
      'select * from public.apply_game_points_event($1,$2,$3,$4,$5)',
      ['animal-champion','quiz','round:'+id+':'+outcome,outcome==='correct' ? 10 : 1,JSON.stringify(metadata)]);
    const place = (animal=null,map=null) => db.query('select public.animal_zoo_placements($1,$2) as placements',[animal,map]);
    assert.equal((await cmd('buy','map-birch')).reason,'invalid');
    await assert.rejects(adopt('map-birch',-40),/Invalid zoo adoption/);
    await assert.rejects(adopt('map-birch',0),/Invalid zoo adoption/);
    await assert.rejects(adopt('beaver',-1),/Invalid zoo adoption/);
    await assert.rejects(adopt('beaver',-20),/guess_required/);
    await guess('beaver',{animalId:'beaver'},'wrong');
    assert.equal((await cmd('buy','beaver')).reason,'guess_required');
    await guess('beaver',{animalName:'Beaver'});
    assert.equal((await cmd('buy','beaver')).reason,'insufficient_points');
    await apply('zoo-fixture',2500);
    for (const a of catalog) if (a.id!=='beaver') await guess(a.id,{animalId:a.id});
    assert.equal((await cmd('buy','seahorse')).reason,'habitat_required');
    await cmd('buy','beaver'); await cmd('buy','skunk');
    let state = await cmd('list');
    assert.equal(state.typicalVisitors,11);
    assert.equal(state.visitors,visitorForecast(11,state.sampledAt));
    const before = state.totalPoints;
    state = await cmd('buy','moose');
    assert.equal(state.totalPoints,before-80); assert.ok(state.owned.includes('map-birch'));
    state = await cmd('place','moose','map-birch');
    assert.equal(state.placements.moose,'map-birch');
    assert.equal(state.totalPoints,before-80);
    assert.equal((await cmd('buy','moose')).totalPoints,state.totalPoints);
    assert.equal((await cmd('place','moose','map-fjord')).reason,'invalid');
    assert.equal((await cmd('buy','raccoon','map-fjord')).reason,'habitat_required');
    state = await cmd('buy','raccoon');
    assert.equal(state.placements.raccoon,'map-birch');
    for (let pass=0; pass<4 && state.owned.length<28; pass++) {
      for (const a of catalog) {
        state = await cmd('buy',a.id);
        const map = maps.find(m => state.owned.includes(m.id) && m.species.includes(a.id));
        if (map && state.owned.includes(a.id)) state = await cmd('place',a.id,map.id);
        assert.equal(state.visitors,visitorForecast(state.typicalVisitors,state.sampledAt));
        assert.equal(state.typicalVisitors,rateZoo(catalog.filter(x => state.owned.includes(x.id)),state.placements,maps).visitors);
      }
    }
    assert.equal(state.owned.length,28);
    assert.equal((await place()).rows[0].placements.moose,'map-birch');
    await db.query(`select set_config('request.jwt.claim.sub', '${USER_B}', false)`);
    assert.deepEqual((await place()).rows[0].placements, {});
    assert.deepEqual((await cmd('list')).discovered, []);
    await assert.rejects(place('moose','map-birch'), /Invalid zoo placement/);
    assert.equal((await db.query('select count(*)::int as count from public.user_points_events')).rows[0].count, 0);
    assert.equal((await apply('first', 7)).rows[0].total_points, 7);

    await db.exec('reset role; set role anon;');
    await assert.rejects(apply('anonymous', 1), /permission denied/);
  } finally {
    await db.close();
  }
});
