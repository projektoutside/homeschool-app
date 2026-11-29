import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { destinations, exhibitResidents, rateZoo, visitorForecast } from '../public/Games/Animal Champion/zoo/exhibits.js';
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
    const maps = JSON.parse(await readFile(new URL('../public/Games/Animal Champion/zoo/maps.json', import.meta.url)));
    const sqlCatalog = (await db.query('select * from public.animal_zoo_catalog()')).rows;
    for (const row of [...catalog,...maps]) {
      const actual = sqlCatalog.find(a => a.id === row.id);
      assert.deepEqual(actual,{id:row.id,habitat:row.habitat,price:row.price ?? 0,visitors:row.visitors ?? 0,
        threshold:row.threshold ?? 0,species:row.species ?? null});
    }
    const cmd = async (action, {item=null,map=null,copy=null,request=randomUUID(),quantity=1}={}) =>
      (await db.query('select public.animal_zoo_inventory($1,$2,$3,$4,$5,$6) as state',[action,item,map,copy,request,quantity])).rows[0].state;
    const guess = (id,metadata,outcome='correct') => db.query(
      'select * from public.apply_game_points_event($1,$2,$3,$4,$5)',
      ['animal-champion','quiz','round:'+id+':'+outcome,outcome==='correct' ? 10 : 1,JSON.stringify(metadata)]);
    for (const session of ['your-zoo-v1','your-zoo-v2']) {
      await assert.rejects(db.query('select * from public.apply_game_points_event($1,$2,$3,$4)',
        ['animal-champion',session,'moose',100]), /inventory transaction/);
    }
    await assert.rejects(db.query("select public.animal_zoo_placements('moose','home')"),/Use the inventory/);
    assert.equal((await db.query("select public.animal_zoo_command('buy','moose',null) as s")).rows[0].s.reason,'update_required');
    const order = {item:'moose',quantity:3,request:randomUUID()};
    assert.equal((await cmd('buy',{item:'map-birch'})).reason,'invalid');
    await guess('moose',{animalId:'moose'},'wrong');
    assert.equal((await cmd('buy',order)).reason,'guess_required');
    await guess('moose',{animalName:'Moose'});
    assert.equal((await cmd('buy',order)).reason,'insufficient_points');
    await guess('skunk',{animalId:'skunk'});
    await guess('seahorse',{animalId:'seahorse'});
    await apply('zoo-fixture',2500);
    assert.equal((await cmd('buy',{item:'seahorse'})).reason,'habitat_required');
    const before = (await cmd('list')).totalPoints;
    let state = await cmd('buy',order);
    assert.equal(state.totalPoints,before-240);
    assert.equal((await cmd('buy',order)).totalPoints,state.totalPoints);
    assert.equal(state.typicalVisitors,0);
    const [a,b,c] = state.copies;
    assert.deepEqual(state.copies.map(x=>x.number),[1,2,3]);
    assert.equal((await cmd('place',{copy:a.key,map:'map-fjord'})).reason,'habitat_required');
    const skunk = (await cmd('buy',{item:'skunk'})).copies.find(x=>x.species==='skunk');
    await cmd('place',{copy:skunk.key,map:'home'});
    for (const resident of [a,b,c]) {
      const map = resident===c ? 'map-birch' : 'home';
      state = await cmd('place',{copy:resident.key,map});
      assert.equal(state.accepted,true,JSON.stringify(state));
      assert.equal(state.typicalVisitors,rateZoo(exhibitResidents(state.copies,catalog),maps).visitors);
      assert.equal(state.visitors,visitorForecast(state.typicalVisitors,state.sampledAt));
    }
    assert.ok(state.owned.includes('map-birch'));
    assert.equal((await cmd('place',{copy:c.key,map:'home'})).reason,'already_placed');
    const peak = state.typicalVisitors;
    state = await cmd('remove',{copy:c.key});
    assert.equal(state.totalPoints,before-220);
    assert.equal(state.copies.length,3);
    assert.ok(state.typicalVisitors<peak);
    assert.equal((await cmd('remove',{copy:c.key})).totalPoints,state.totalPoints);
    assert.equal((await cmd('buy',order)).totalPoints,state.totalPoints);
    assert.equal((await cmd('place',{copy:c.key,map:'map-birch'})).reason,'invalid');
    await db.exec("reset role");
    await db.query("insert into public.user_points_events(user_id,game_id,session_id,event_id,points,metadata) values($1,'animal-champion','your-zoo-v1','beaver',-17,$2)",[USER_A,JSON.stringify({zoo_map:'map-birch'})]);
    await db.exec("set role authenticated");
    const migrated = (await cmd('list')).copies.find(x=>x.key==='legacy-beaver');
    assert.equal(migrated.map,'map-birch'); assert.equal(migrated.price,17);
    assert.equal((await cmd('remove',{copy:migrated.key})).totalPoints,state.totalPoints+8);
    for (const item of catalog) await guess(item.id,{animalId:item.id});
    state = await cmd('list');
    for (let pass=0; pass<4 && state.owned.length<maps.length; pass++) {
      for (const item of catalog) {
        if (state.copies.some(c=>c.species===item.id)) continue;
        const [map] = destinations(item,state.owned,maps);
        if (!map) continue;
        state = await cmd('buy',{item:item.id});
        assert.ok(state.accepted);
        const copy = state.copies.find(c=>c.species===item.id);
        state = await cmd('place',{copy:copy.key,map});
        assert.ok(state.accepted);
        assert.equal(state.typicalVisitors,rateZoo(exhibitResidents(state.copies,catalog),maps).visitors);
        assert.equal(state.visitors,visitorForecast(state.typicalVisitors,state.sampledAt));
      }
    }
    assert.equal(state.owned.length,maps.length);
    await db.query(`select set_config('request.jwt.claim.sub', '${USER_B}', false)`);
    assert.equal((await cmd('list')).copies.length,0);
    assert.equal((await cmd('remove',{copy:a.key})).reason,'invalid');
    assert.equal((await cmd('place',{copy:a.key,map:'home'})).reason,'invalid');
    assert.equal((await db.query('select count(*)::int as count from public.user_points_events')).rows[0].count, 0);
    assert.equal((await apply('first', 7)).rows[0].total_points, 7);

    await db.exec('reset role; set role anon;');
    await assert.rejects(apply('anonymous', 1), /permission denied/);
    await assert.rejects(cmd('list'), /permission denied/);
  } finally {
    await db.close();
  }
});
