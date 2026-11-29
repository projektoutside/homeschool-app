import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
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
    for (const row of [...catalog, ...maps]) {
      assert.deepEqual(sqlCatalog.find(entry => entry.id === row.id), {id:row.id, habitat:row.habitat,
        price:row.price, visitors:row.visitors ?? 0, threshold:row.threshold ?? 0, species:row.species ?? null});
    }
    const place = (animal = null, map = null) => db.query('select public.animal_zoo_placements($1,$2) as placements', [animal,map]);
    await assert.rejects(adopt('map-birch', -40), /visitor milestone/);
    await assert.rejects(place('moose','home'), /not owned/);
    await assert.rejects(adopt('beaver', -1), /Invalid zoo adoption/);
    await assert.rejects(adopt('unknown', -10), /Invalid zoo adoption/);
    await assert.rejects(adopt('beaver', 20), /Invalid zoo adoption/);
    assert.equal((await adopt('beaver', -20)).rows[0].reason, 'insufficient_points');
    const budget = catalog.reduce((sum, item) => sum + item.price, 0);
    await apply('zoo-fixture', budget);
    // Four familiar animals in two regions reach exactly 12 visitors without a habitat bonus.
    const first = ['beaver','skunk','butterfly','bee'];
    for (const id of first) {
      const item = catalog.find(a => a.id === id);
      assert.equal((await adopt(id, -item.price)).rows[0].accepted, true);
      if (id !== 'bee') await assert.rejects(adopt('map-birch', -40), /visitor milestone/);
    }
    await apply('threshold-fixture', 40);
    assert.equal((await adopt('map-birch', -40)).rows[0].accepted, true);
    for (const item of catalog.filter(a => !first.includes(a.id))) {
      assert.equal((await adopt(item.id, -item.price)).rows[0].accepted, true, item.id);
    }
    assert.deepEqual((await adopt('beaver', -20)).rows[0], { accepted: false, total_points: 1, reason: 'duplicate' });

    assert.equal((await adopt('map-fjord', -65)).rows[0].reason, 'insufficient_points');
    await assert.rejects(place('puffin','map-fjord'), /Invalid zoo placement/);
    assert.equal((await adopt('map-birch', -40)).rows[0].reason, 'duplicate');
    await assert.rejects(place('walrus','map-birch'), /Invalid zoo placement/);
    assert.deepEqual((await place('moose','map-birch')).rows[0].placements, {moose:'map-birch'});
    assert.deepEqual((await place()).rows[0].placements, {moose:'map-birch'});
    await db.query(`select set_config('request.jwt.claim.sub', '${USER_B}', false)`);
    assert.deepEqual((await place()).rows[0].placements, {});
    await assert.rejects(place('moose','map-birch'), /Invalid zoo placement/);
    assert.equal((await db.query('select count(*)::int as count from public.user_points_events')).rows[0].count, 0);
    assert.equal((await apply('first', 7)).rows[0].total_points, 7);

    await db.exec('reset role; set role anon;');
    await assert.rejects(apply('anonymous', 1), /permission denied/);
  } finally {
    await db.close();
  }
});
