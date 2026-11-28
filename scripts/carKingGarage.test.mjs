import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { position } from '../public/Games/CarKingFinal/garage/race.mjs';
import {
    initialGarage,
    transact,
    finishAt,
    performance,
    compatible,
} from '../public/Games/CarKingFinal/garage/model.mjs';
const read = (file) => readFile(new URL('../' + file, import.meta.url), 'utf8');
const catalog = JSON.parse(await read('public/Games/CarKingFinal/garage/catalog.json'));
test('race animation reaches 60 mph, full distance and trap speed on each trim', () => {
    for (const car of catalog.cars) {
        const state = transact(catalog, initialGarage(), 10000, { action: 'buy', carId: car.id }).state;
        const race = transact(
            catalog,
            state,
            0,
            { action: 'race', carId: car.id, id: 'test-race' },
            0,
            () => 0.5,
        ).state.race;
        const lane = race.player;
        const green = race.start + lane.rt;
        assert.equal(position(lane, car, green, race.start).feet, 0);
        assert.equal(position(lane, car, green + (car.sixty * lane.et) / car.et, race.start).speed, 60);
        let previous = -1;
        for (let i = 0; i <= 100; i++) {
            const where = position(lane, car, green + (lane.et * i) / 100, race.start);
            assert.ok(where.feet >= previous, car.name);
            previous = where.feet;
        }
        const finish = position(lane, car, green + lane.et, race.start);
        assert.ok(Math.abs(finish.feet - 1320) < 0.001);
        assert.equal(finish.speed, Math.round(lane.trap));
    }
});
test('every garage model has a plausible race, legal upgrades, fixed ownership prices and persistent records', () => {
    for (const car of catalog.cars) {
        let s = initialGarage(),
            balance = 20000,
            now = 100000;
        const doIt = (action, extra = {}) => {
            const res = transact(
                catalog,
                s,
                balance,
                { action, carId: car.id, id: 'test-race-id', ...extra },
                now,
                () => 0.5,
            );
            s = res.state;
            balance = res.balance;
            return res;
        };
        assert.throws(() => doIt('race'), /Buy this car/);
        assert.throws(() => transact(catalog, s, 0, { action: 'buy', carId: car.id }), /Insufficient/);
        doIt('buy');
        doIt('buy');
        assert.equal(balance, 20000 - car.price);
        for (const p of catalog.parts) {
            if (!compatible(car, p)) {
                assert.throws(() => doIt('buy', { partId: p.id }), /fit/);
                continue;
            }
            doIt('buy', { partId: p.id });
            const b = balance;
            doIt('buy', { partId: p.id });
            assert.equal(balance, b);
            doIt('equip', { slot: p.slot, partId: '' });
            doIt('equip', { slot: p.slot, partId: p.id });
        }
        assert.ok(performance(car, s.builds[car.id]).et < car.et);
        doIt('race');
        const r = s.race;
        assert.notEqual(r.rival.car, car.id);
        assert.equal(r.player.build.paint, 'graphite');
        doIt('race', { id: 'second-start' });
        assert.deepEqual(s.race, r);
        assert.throws(() => doIt('finish'), /pending/);
        now = finishAt(r) + 1;
        doIt('finish');
        assert.equal(s.records[car.id], r.player.et);
        const b = balance;
        doIt('finish');
        assert.equal(balance, b);
        for (let i = 0; i < 18; i++) {
            const id = 'another-race-' + i;
            doIt('race', { id });
            now = finishAt(s.race) + 1;
            doIt('finish', { id });
        }
        assert.equal(s.daily, 60);
    }
});
test('authenticated garage transactions own prices, results and wallet changes in PostgreSQL', async () => {
    const db = new PGlite();
    try {
        await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);
        create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
        insert into auth.users values ('00000000-0000-4000-8000-000000000011'),('00000000-0000-4000-8000-000000000012');`);
        const schema = await read('supabase/schema.sql');
        await db.exec(schema.slice(schema.indexOf('-- Per-user cumulative points totals')));
        await db.exec(await read('supabase/car-king-garage.sql'));
        assert.deepEqual((await db.query('select public.car_king_catalog() as c')).rows[0].c, catalog);
        await db.exec(
            "set role authenticated;set request.jwt.claim.sub='00000000-0000-4000-8000-000000000011'",
        );
        const cmd = async (action, extra = {}) =>
            (
                await db.query('select public.car_king_garage($1::jsonb) as r', [
                    JSON.stringify({ action, id: 'garage-test-01', carId: 'prius', ...extra }),
                ])
            ).rows[0].r;
        await assert.rejects(cmd('buy', { price: 0 }), /Insufficient/);
        await assert.rejects(
            db.query("select * from public.apply_game_points_event('math-car-king','garage-v1','bogus',120)"),
            /garage transaction/,
        );
        await db.query(
            "select * from public.apply_game_points_event('math-car-king','test-quiz','test-earn',600)",
        );
        assert.equal((await cmd('buy')).balance, 480);
        assert.equal((await cmd('buy')).balance, 480);
        await assert.rejects(cmd('buy', { partId: 'boost' }), /fit/);
        await assert.rejects(cmd('equip', { slot: 'paint', partId: 'lagoon' }), /unavailable/);
        assert.equal((await cmd('buy', { partId: 'lagoon' })).balance, 410);
        const r = (await cmd('race')).state.race;
        assert.equal(r.player.car, 'prius');
        assert.notEqual(r.rival.car, 'prius');
        await assert.rejects(cmd('finish'), /pending/);
        await db.exec(
            "reset role;update public.car_king_garages set state=jsonb_set(state,'{race,start}','0');set role authenticated",
        );
        const finished = await cmd('finish');
        assert.ok(finished.state.last.reward >= 4);
        assert.equal((await cmd('finish')).balance, finished.balance);
        await db.exec("set request.jwt.claim.sub='00000000-0000-4000-8000-000000000012'");
        assert.deepEqual((await cmd('state')).state.owned, []);
        await assert.rejects(db.query('select * from public.car_king_garages'), /permission denied/);
        await db.exec('reset role; set role anon');
        await assert.rejects(cmd('state'), /permission denied/);
    } finally {
        await db.close();
    }
});
