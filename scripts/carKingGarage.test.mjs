import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { position, splitTimes } from '../public/Games/CarKingFinal/garage/race.mjs';
import {
    initialGarage,
    transact,
    finishAt,
    performance,
    lane,
    compatible,
} from '../public/Games/CarKingFinal/garage/model.mjs';
const read = (file) => readFile(new URL('../' + file, import.meta.url), 'utf8');
const catalog = JSON.parse(await read('public/Games/CarKingFinal/garage/catalog.json'));
test('both lanes cross every timing beam at the reported split with all driver styles', () => {
    for (const car of catalog.cars) {
        for (const driver of catalog.drivers) {
            const lane = {
                rt: 185,
                et: car.et * 1000,
                trap: 228 * Math.cbrt(car.hp / car.weight),
                launchFactor: driver.launchFactor,
            };
            const splits = splitTimes(lane, car);
            for (const split of splits) {
                const point = position(lane, car, split.ms + lane.rt, 0);
                assert.ok(Math.abs(point.feet - split.feet) < 0.2);
                assert.ok(point.speed > 0 && split.ms < lane.et);
            }
            const final = position(lane, car, lane.rt + lane.et, 0);
            assert.equal(final.feet, 1320);
        }
        assert.ok(performance(car, { engine: 'competition' }).et < performance(car, { engine: 'power' }).et);
        assert.ok(performance(car, { tires: 'slick' }).et < performance(car, { tires: 'sport' }).et);
    }
});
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
test('a saved race from before driver licenses settles once and upgrades improve measured ET', () => {
    for (const car of catalog.cars) {
        const stock = lane(car, {}, () => 0.5);
        const tuned = lane(car, { engine: 'competition', tires: 'slick' }, () => 0.5);
        assert.ok(tuned.et < stock.et && tuned.trap > stock.trap, car.name);
    }
    const stock = lane(catalog.cars[0], {}, () => 0.5);
    const race = {
        id: 'legacy-saved-race',
        start: 1000,
        player: stock,
        rival: { ...stock, car: 'flex', rt: stock.rt + 10 },
    };
    const state = { ...initialGarage(), selected: 'prius', owned: ['prius'], race };
    const command = { action: 'finish', id: race.id };
    const result = transact(catalog, state, 15, command, finishAt(race));
    assert.equal(result.state.career.rep, 3);
    assert.equal(result.balance, 27);
    const retry = transact(catalog, result.state, result.balance, command, finishAt(race) + 100);
    assert.equal(retry.balance, result.balance);
    assert.deepEqual(retry.state.career, result.state.career);
});
test('savings goals cost nothing and staged upgrades improve the same car on the same run', () => {
    const car = catalog.cars.find(c => c.id === 'wrx');
    const apply = (state, balance, action, carId) => transact(catalog, state, balance, { action, carId });
    const pin = apply(initialGarage(), 910, 'goal', car.id);
    assert.equal(pin.balance, 910);
    assert.equal(apply(pin.state, 910, 'goal', '').state.goal, undefined);
    assert.throws(() => apply(pin.state, 0, 'buy', car.id), /Insufficient/);
    assert.equal(pin.state.goal, car.id);
    const bought = apply(pin.state, 910, 'buy', car.id);
    assert.equal(bought.state.goal, undefined);
    assert.throws(() => apply(bought.state, 0, 'goal', car.id), /unowned/);
    for (const [slot, first, second] of [['weight','lightweight','raceweight'], ['gearbox','shift','closeratio'], ['turbo','boost','intercooler']]) {
        const run = (build) => lane(car, build, () => 0.5);
        assert.ok(run({[slot]:second}).et < run({[slot]:first}).et);
        assert.ok(run({[slot]:first}).et < run({}).et);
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
        assert.deepEqual(r.player.build, s.builds[car.id]);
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
test('cup medals pay only improvements and ghosts preserve the fastest recorded build', () => {
    let saved = transact(catalog, initialGarage(), 500, {action:'buy',carId:'prius'}).state;
    const cup = catalog.cups.find(c => c.id === 'home');
    const prizes = [];
    // Repeat Bronze, then earn Silver and Gold. A later Bronze keeps the Gold trophy.
    for (const stars of [[0,0,0],[0,0,0],[1,1,1],[2,2,2],[0,0,0]]) {
        for (const [i, score] of stars.entries()) {
            const id = 'heat-' + prizes.length;
            const staged = transact(catalog, saved, 1000, {action:'race',carId:'prius',cupId:cup.id,id}, 1000, () => .5).state;
            const r = staged.race;
            r.player.et = r.target + (score === 2 ? -100 : 100);
            r.rival.et = r.player.et + (score ? 1000 : -1000);
            saved = transact(catalog, staged, 1000, {action:'finish',id}, finishAt(r)).state;
            assert.equal(saved.cups.home.heats[i].stars, score);
            assert.ok(saved.ghosts.prius.et <= r.player.et);
            prizes.push(saved.last.cupPrize);
        }
    }
    assert.deepEqual(prizes.filter(Boolean), [40,40,60]);
    assert.equal(saved.cups.home.best, 3);
    assert.equal(saved.cups.home.heats.length, 3);
    assert.equal(saved.ghosts.prius.et, saved.records.prius);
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
                    JSON.stringify({ action, catalogRevision: '2', id: 'garage-test-01', carId: 'prius', ...extra }),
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
        // Cross a license threshold while the daily race purse is already exhausted.
        const legacy = { ...finished.state, daily: 60, career: { rep: 7, starts: 7, wins: 0, recent: [] } };
        await db.exec('reset role');
        await db.query('update public.car_king_garages set state=$1', [JSON.stringify(legacy)]);
        await db.exec('set role authenticated');
        await assert.rejects(cmd('race', { id: 'wrong-car-class', cupId: 'alpine' }), /ineligible/);
        await assert.rejects(cmd('race', { id: 'unknown-cup-id', cupId: 'missing-event' }), /ineligible/);
        let recent = [];
        let prizes = 0;
        for (let i = 0; i < 10; i++) {
            const id = 'career-run-' + i;
            const staged = await cmd('race', { id, cupId: 'home', target: 999999, medal: 3 });
            assert.equal(staged.state.race.heat, (i % 3) + 1);
            assert.equal(staged.state.race.target, Math.round(catalog.cars[0].et * 10 * catalog.cups[0].targets[i % 3]));
            const race = staged.state.race;
            assert.ok(!recent.some((e) => e.driver === race.driver || e.car === race.rival.car));
            const profile = catalog.drivers.find((d) => d.id === race.driver);
            assert.equal(race.rival.launchFactor, profile.launchFactor);
            if (i) assert.ok(race.rival.build.tires);
            recent = [{ driver: race.driver, car: race.rival.car }, ...recent].slice(0, 2);
            await db.exec(
                "reset role;update public.car_king_garages set state=jsonb_set(state,'{race,start}','0');set role authenticated",
            );
            const result = await cmd('finish', { id });
            const local = transact(
                catalog,
                staged.state,
                staged.balance,
                { action: 'finish', id },
                finishAt(race) + 1,
            );
            assert.deepEqual(result.state.career, local.state.career);
            assert.deepEqual(result.state.cups, local.state.cups);
            assert.deepEqual(result.state.ghosts, local.state.ghosts);
            assert.equal(result.state.last.cupPrize, local.state.last.cupPrize);
            assert.equal(result.balance, local.balance);
            const duplicate = await cmd('finish', {id});
            assert.deepEqual(duplicate.state.cups, result.state.cups);
            assert.equal(duplicate.balance, result.balance);
            assert.equal(result.state.last.prize, local.state.last.prize);
            assert.equal(result.balance, staged.balance + result.state.last.prize + result.state.last.cupPrize);
            if (result.state.last.prize === 100) prizes++;
        }
        assert.equal(prizes, 1);
        // A retired car stays usable on an existing save, including its pending races.
        const returningGarage = { ...initialGarage(), owned: ['zoe', 'zoe.lagoon'], selected: 'zoe',
            builds: { zoe: { paint: 'lagoon' } }, records: { zoe: 16123 } };
        await assert.rejects(cmd('buy', { carId: 'zoe' }), /Unknown car/);
        assert.throws(() => transact(catalog, initialGarage(), 9999, { action: 'buy', carId: 'zoe' }), /Unknown car/);
        await db.exec('reset role');
        await db.query('update public.car_king_garages set state=$1 where user_id=$2', [
            JSON.stringify(returningGarage), '00000000-0000-4000-8000-000000000011',
        ]);
        await db.exec('set role authenticated');
        const legacyCommand = { action: 'race', carId: 'zoe', id: 'returning-owner', cupId: 'home' };
        const localRace = transact(catalog, returningGarage, 500, legacyCommand).state;
        const cloudRace = (await cmd('race', legacyCommand)).state;
        const activeIds = new Set(catalog.cars.map(car => car.id));
        for (const state of [localRace, cloudRace]) {
            assert.deepEqual(state.records, returningGarage.records);
            assert.equal(state.race.player.car, 'zoe');
            assert.equal(state.race.player.build.paint, 'lagoon');
            assert.ok(activeIds.has(state.race.rival.car));
        }
        const returningBalance = (await cmd('state')).balance;
        const corolla = catalog.cars.find(car => car.id === 'corolla');
        const bought = await cmd('buy', { carId: corolla.id });
        assert.equal(bought.balance, returningBalance - corolla.price);
        assert.ok(bought.state.owned.includes(corolla.id));
        await assert.rejects(cmd('state', { catalogRevision: '' }), /updated Homeschool Hub/);
        assert.deepEqual(bought.state.records, returningGarage.records);
        const rim = catalog.parts.find(p => p.id === 'rim-rally-six');
        const order = { carId: corolla.id, partId: rim.id };
        const equipped = await cmd('buy', order);
        assert.equal(equipped.balance, bought.balance - rim.price);
        assert.equal(equipped.state.builds.corolla.rims, rim.id);
        assert.equal(performance(corolla, equipped.state.builds.corolla).et, corolla.et);
        assert.equal((await cmd('buy', order)).balance, equipped.balance);
        await db.exec("set request.jwt.claim.sub='00000000-0000-4000-8000-000000000012'");
        assert.deepEqual((await cmd('state')).state.owned, []);
        await assert.rejects(db.query('select * from public.car_king_garages'), /permission denied/);
        await db.exec('reset role; set role anon');
        await assert.rejects(cmd('state'), /permission denied/);
    } finally {
        await db.close();
    }
});
