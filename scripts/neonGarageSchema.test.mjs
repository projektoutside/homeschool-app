import assert from 'node:assert/strict';
import test from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { neonGarageSchema } from './neonGarageSchema.mjs';

test('Neon migration preserves external player ownership and balances on replay', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anonymous; create role authenticated; create schema auth;
      create function auth.user_id() returns text language sql stable as $$
        select current_setting('test.external_player', true)
      $$;`);
    const migration = await neonGarageSchema();
    await db.exec(migration);
    const identify = async id => {
      await db.exec('set role authenticated');
      await db.query("select set_config('test.external_player', $1, false)", [id]);
    };
    const state = async () => (await db.query(
      `select public.car_king_garage('{"action":"state"}') as garage`,
    )).rows[0].garage;

    const player = '00000000-0000-4000-8000-000000000001';
    await identify(player);
    await db.query("select * from public.apply_game_points_event('math-car-king','quiz','answer',10)");
    assert.equal((await state()).balance, 10);
    const command = async (action, carId, extra = {}) => (await db.query(
      'select public.car_king_garage($1::jsonb) as garage',
      [JSON.stringify({action, carId, id: 'garage-save-test', ...extra})],
    )).rows[0].garage;
    // This player already owns a customized car and has a completed run when the catalog changes.
    await db.query("select * from public.apply_game_points_event('math-car-king','quiz','saved-points',1800)");
    await command('buy', 'prius');
    await command('buy', 'prius', {partId: 'lagoon'});
    await command('race', 'prius');
    await db.exec("reset role; update public.car_king_garages set state=jsonb_set(state,'{race,start}','0')");
    await identify(player);
    const before = await command('finish', 'prius');
    await db.exec('reset role');
    await db.exec(migration);
    await identify('00000000-0000-4000-8000-000000000002');
    assert.equal((await state()).balance, 0);
    assert.deepEqual((await db.query('select user_id from public.user_points_events')).rows, []);
    await assert.rejects(db.query('select * from wallet_private.players'), /permission denied/);
    await identify(player);
    const restored = await state();
    assert.equal(restored.balance, before.balance);
    assert.deepEqual(restored.state, before.state);
    await assert.rejects(command('goal', 'prius'), /unowned/);
    await assert.rejects(command('goal', 'unknown'), /unowned/);
    const pinned = await command('goal', 'wrx');
    assert.equal(pinned.state.goal, 'wrx');
    assert.equal(pinned.balance, before.balance);
    const bought = await command('buy', 'wrx');
    assert.equal(bought.balance, before.balance - 910);
    assert.equal(bought.state.goal, undefined);
    const built = await command('buy', 'wrx', {partId: 'lightweight'});
    assert.equal(built.balance, bought.balance - 100);
    assert.equal(built.state.builds.wrx.weight, 'lightweight');
    assert.equal((await command('buy', 'wrx', {partId: 'lightweight'})).balance, built.balance);
    const newRun = await command('race', 'wrx', {id: 'club-saved-run', cupId: 'harbor'});
    assert.equal(newRun.state.race.player.build.weight, 'lightweight');
    await db.exec("reset role; update public.car_king_garages set state=jsonb_set(state,'{race,start}','0') where state->>'selected'='wrx'");
    await identify(player);
    const raced = await command('finish', 'wrx', {id: 'club-saved-run'});
    assert.equal(raced.state.records.wrx, raced.state.last.player.et);
    assert.deepEqual(raced.state.ghosts.wrx, raced.state.last.player);
    assert.equal(raced.state.cups.harbor.heats.length, 1);
    assert.equal(raced.state.records.prius, before.state.records.prius);
    assert.deepEqual(raced.state.builds.prius, before.state.builds.prius);
    await db.exec('reset role; set role anonymous');
    await assert.rejects(state(), /permission denied/);
    await identify(player);
    assert.deepEqual((await state()).state, raced.state);
    assert.equal((await state()).balance, raced.balance);
    await db.exec('reset role; set role anonymous');
    await assert.rejects(state(), /permission denied/);
  } finally {
    await db.close();
  }
});
