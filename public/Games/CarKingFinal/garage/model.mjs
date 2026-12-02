// Race tuning is dimensionless relative to the stock trim's quarter-mile calibration.
export const initialGarage = () => ({
    owned: [],
    builds: {},
    selected: '',
    records: {},
    race: null,
    last: null,
    day: '',
    daily: 0,
});
let catalogPromise;
export function loadCatalog() {
    catalogPromise ??= fetch(new URL('./catalog.json', import.meta.url))
        .then((response) => {
            if (!response.ok) throw Error('Car catalog unavailable');
            return response.json();
        })
        .catch((error) => {
            catalogPromise = undefined;
            throw error;
        });
    return catalogPromise;
}
// Saved races can reference a retired opponent even when the player never owned it.
export function findCar(catalog, id) {
    return catalog.cars.find(c => c.id === id) || catalog.retiredCars?.find(c => c.id === id);
}
export function compatible(car, part) {
    if (part.slot === 'turbo') return car.engine.includes('Turbo');
    if (part.slot === 'gearbox')
        return car.engine !== 'Electric' && !['regera', 'prius', 'sienna'].includes(car.id);
    return true;
}
export function performance(car, build = {}) {
    const powerFactor = build.engine === 'competition' ? 1.105 : build.engine ? 1.045 : 1;
    const boostFactor = build.turbo === 'intercooler' ? 1.09 : build.turbo ? 1.055 : 1;
    const hp = Math.round(car.hp * powerFactor * boostFactor);
    const torque = Math.round((car.torque * hp) / car.hp);
    const weightFactor = build.weight === 'raceweight' ? 0.953 : build.weight === 'lightweight' ? 0.982 : 1;
    const mass = Math.round(car.weight * weightFactor) + (build.wing ? 6 : 0) + (build.bumper ? 3 : 0) + (build.skirts ? 4 : 0);
    const stockGrip = ['AWD', '4WD'].includes(car.drive) ? 1.09 : car.drive === 'FWD' ? 0.98 : 1.02;
    const grip = stockGrip +
        (build.tires === 'slick' ? 0.14 : build.tires ? 0.085 : 0) +
        (build.stance ? 0.024 : 0);
    const shiftGain = build.gearbox === 'closeratio' ? 0.19 : build.gearbox ? 0.1 : 0;
    const et =
        car.et * Math.cbrt(mass / hp / (car.weight / car.hp)) -
        (grip - stockGrip) * 1.7 -
        shiftGain;
    return { hp, torque, mass, grip, et };
}
export function lane(car, build, random = Math.random) {
    const p = performance(car, build);
    const launchLoad = Math.min(1.65, Math.max(0.72, (8 * p.torque) / p.mass));
    const tractionVariation = ((random() - 0.45) * 0.24 * launchLoad) / p.grip;
    const shiftVariation =
        (random() - 0.5) * (car.engine === 'Electric' || car.id === 'regera' ? 0.018 : 0.095);
    const et = Math.round((p.et + tractionVariation + shiftVariation) * 1000);
    const trap = Math.round(2280 * Math.cbrt(p.hp / p.mass) * (1 + (random() - 0.5) * 0.022)) / 10;
    return { car: car.id, build: { ...build }, rt: 145 + Math.round(random() * 165), et, trap };
}
export const licenseFor = (catalog, rep = 0) => catalog.licenses.filter((l) => rep >= l.rep).at(-1);

export function startRace(catalog, car, build, id, now, career = {}, random = Math.random) {
    const rep = career.rep || 0;
    const recent = career.recent || [];
    const pick = (list) => list[Math.floor(random() * list.length)];
    const driver = pick(catalog.drivers.filter((d) => !recent.some((entry) => entry.driver === d.id)));
    // A stock-weighted target lets a faster player build keep its advantage.
    const player = lane(car, build, random);
    const target = car.et * 0.7 + (player.et / 1000) * 0.3 + (rep < 8 ? 0.5 : 0);
    const rivals = catalog.cars
        .filter(
            (c) => c.id !== car.id && !recent.some((entry) => entry.car === c.id) &&
                (c.class === car.class || Math.abs(c.et - target) <= 0.75),
        )
        .sort((a, b) => Math.abs(a.et - target) - Math.abs(b.et - target) || a.id.localeCompare(b.id))
        .slice(0, 4);
    const rivalBuild = { paint: driver.paint };
    if (rep >= 8) rivalBuild.tires = 'sport';
    if (rep >= 24) rivalBuild.engine = 'power';
    if (rep >= 56) rivalBuild.tires = 'slick';
    const rival = lane(pick(rivals), rivalBuild, random);
    rival.rt += driver.rtMs;
    rival.et += driver.etMs;
    rival.launchFactor = driver.launchFactor;
    return { id, start: now + 2500, player, rival, driver: driver.id };
}
export const finishAt = (r) => r.start + Math.max(r.player.et + r.player.rt, r.rival.et + r.rival.rt);
export function nextHeat(cup, progress) {
    return (progress?.heats?.length || 0) % cup.targets.length;
}
function settleCup(cup, progress, race, won) {
    const previous = progress?.best || 0;
    const stars = Number(won) + Number(race.player.et <= race.target);
    const heats = [...(race.heat === 1 ? [] : progress.heats), {
        car: race.player.car, rival: race.rival.car, driver: race.driver, et: race.player.et, target: race.target, won, stars,
    }];
    const total = heats.reduce((sum, heat) => sum + heat.stars, 0);
    const medal = heats.length < cup.targets.length ? 0 : total >= 5 ? 3 : total >= 3 ? 2 : 1;
    const best = Math.max(previous, medal);
    return { progress: { heats, best }, stars, medal, prize: cup.prizes[best] - cup.prizes[previous] };
}
export function transact(
    catalog,
    state,
    balance,
    { action, carId, partId, slot, id, cupId },
    now = Date.now(),
    random = Math.random,
) {
    const s = structuredClone(state);
    const available = catalog.cars.find((c) => c.id === carId);
    const car = available || (s.owned.includes(carId) && catalog.retiredCars?.find((c) => c.id === carId));
    const part = catalog.parts.find((p) => p.id === partId);
    let delta = 0;
    if (action === 'state') return { state: s, balance, delta };
    if (action === 'quiz') return { state: s, balance: balance + 10, delta: 10 };
    if (action === 'goal') {
        if (carId && (!car || s.owned.includes(carId))) throw Error('Choose an unowned car');
        if (carId) s.goal = carId;
        else delete s.goal;
        return { state: s, balance, delta };
    }
    if (action === 'finish') {
        if (s.last?.id === id) return { state: s, balance, delta };
        if (!s.race || s.race.id !== id || now < finishAt(s.race)) throw Error('Race still pending');
        const r = s.race,
            p = r.player,
            other = r.rival;
        const day = new Date(now).toISOString().slice(0, 10);
        if (s.day !== day) {
            s.day = day;
            s.daily = 0;
        }
        const won = p.et + p.rt < other.et + other.rt;
        delta = Math.min(60 - s.daily, won ? 12 : 4);
        s.daily += delta;
        const previous = s.records[p.car] || 0;
        const career = s.career || { rep: 0, wins: 0, starts: 0, recent: [] };
        const repGain = won ? 3 : 1;
        const rep = career.rep + repGain;
        const prize = catalog.licenses.find((l) => career.rep < l.rep && rep >= l.rep)?.prize || 0;
        s.career = {
            rep,
            wins: career.wins + Number(won),
            starts: career.starts + 1,
            recent: [{ car: other.car, driver: r.driver || '' }, ...career.recent].slice(0, 2),
        };
        delta += prize;
        s.last = { ...r, won, reward: delta, prize, repGain, previous, pb: !previous || p.et < previous };
        if (r.cupId) {
            const cup = catalog.cups.find(c => c.id === r.cupId);
            const result = settleCup(cup, s.cups?.[cup.id], r, won);
            (s.cups ||= {})[cup.id] = result.progress;
            delta += result.prize;
            Object.assign(s.last, { stars: result.stars, medal: result.medal, cupPrize: result.prize, reward: delta });
        }
        if (!s.ghosts?.[p.car] || p.et < s.ghosts[p.car].et) (s.ghosts ||= {})[p.car] = structuredClone(p);
        s.records[p.car] = previous ? Math.min(previous, p.et) : p.et;
        s.race = null;
    } else {
        if (!car) throw Error('Unknown car');
        const key = partId ? car.id + '.' + partId : car.id;
        if (action === 'buy' && !partId) {
            if (!s.owned.includes(key)) delta = -car.price;
        } else if (!s.owned.includes(car.id)) throw Error('Buy this car first');
        if (partId && (!part || !compatible(car, part))) throw Error('Part does not fit');
        const build = (s.builds[car.id] ||= {});
        if (action === 'buy') {
            if (!s.owned.includes(key)) {
                delta = -(part ? part.price : car.price);
                if (balance + delta < 0) throw Error('Insufficient points');
                s.owned.push(key);
            }
            if (!part && s.goal === car.id) delete s.goal;
            if (part) build[part.slot] = part.id;
            s.selected = car.id;
        } else if (action === 'equip') {
            if (
                !catalog.parts.some((p) => p.slot === slot) ||
                (part && (part.slot !== slot || !s.owned.includes(key)))
            )
                throw Error('Part unavailable');
            if (part) build[slot] = part.id;
            else delete build[slot];
        } else if (action === 'select') s.selected = car.id;
        else if (action === 'race') {
            if (!s.race && s.last?.id !== id) {
                const cup = cupId && catalog.cups.find(c => c.id === cupId);
                if (cupId && (!cup || car.class !== cup.class)) throw Error('Car is ineligible for this cup');
                s.race = startRace(catalog, car, build, id, now, s.career, random);
                if (cup) {
                    const heat = nextHeat(cup, s.cups?.[cup.id]);
                    Object.assign(s.race, { cupId, heat: heat + 1, target: Math.round(car.et * 10 * cup.targets[heat]) });
                }
            }
        } else throw Error('Unknown action');
    }
    return { state: s, balance: balance + delta, delta };
}
export async function localGarage(key, catalog, command) {
    const update = () => {
        const raw = JSON.parse(localStorage.getItem(key) || 'null') || {
            version: 1,
            serverTotalPoints: 0,
            pendingEvents: [],
        };
        const balance = raw.serverTotalPoints + raw.pendingEvents.reduce((sum, e) => sum + e.points, 0);
        const result = transact(catalog, raw.garage || initialGarage(), balance, command);
        if (command.action !== 'state') {
            raw.garage = result.state;
            if (result.delta)
                raw.pendingEvents.push({
                    gameId: 'math-car-king',
                    sessionId: 'garage-v1',
                    eventId: command.id,
                    points: result.delta,
                    occurredAt: new Date().toISOString(),
                    label: 'My Garage',
                    meta: {},
                });
            localStorage.setItem(key, JSON.stringify(raw));
        }
        return { state: result.state, balance: result.balance };
    };
    if (navigator.locks) return navigator.locks.request(key, update);
    if (command.action !== 'state')
        throw Error('Secure browser storage is required. Open the game over HTTPS or localhost.');
    return update();
}
