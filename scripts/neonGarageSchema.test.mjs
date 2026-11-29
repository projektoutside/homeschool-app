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
    await db.exec('reset role');
    await db.exec(migration);
    await identify('00000000-0000-4000-8000-000000000002');
    assert.equal((await state()).balance, 0);
    assert.deepEqual((await db.query('select user_id from public.user_points_events')).rows, []);
    await assert.rejects(db.query('select * from wallet_private.players'), /permission denied/);
    await identify(player);
    assert.equal((await state()).balance, 10);
    await db.exec('reset role; set role anonymous');
    await assert.rejects(state(), /permission denied/);
  } finally {
    await db.close();
  }
});
