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
export function compatible(car, part) {
    if (part.slot === 'turbo') return car.engine.includes('Turbo');
    if (part.slot === 'gearbox')
        return car.engine !== 'Electric' && car.id !== 'regera' && car.id !== 'prius';
    return true;
}
export function performance(car, build = {}) {
    const hp = Math.round(car.hp * (build.engine ? 1.045 : 1) * (build.turbo ? 1.055 : 1));
    const torque = Math.round((car.torque * hp) / car.hp);
    const mass = car.weight + (build.wing ? 6 : 0) + (build.bumper ? 3 : 0) + (build.skirts ? 4 : 0);
    const grip =
        (car.drive === 'AWD' ? 1.09 : car.drive === 'RWD' ? 1.02 : 0.98) +
        (build.tires ? 0.085 : 0) +
        (build.stance ? 0.024 : 0);
    const stockGrip = car.drive === 'AWD' ? 1.09 : car.drive === 'RWD' ? 1.02 : 0.98;
    const et =
        car.et * Math.cbrt(mass / hp / (car.weight / car.hp)) -
        (grip - stockGrip) * 1.7 -
        (build.gearbox ? 0.1 : 0);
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
export function startRace(cars, car, build, id, now, random = Math.random) {
    const target = performance(car, build).et;
    const rivals = cars
        .filter((c) => c.id !== car.id && c.class === car.class)
        .sort((a, b) => Math.abs(a.et - target) - Math.abs(b.et - target))
        .slice(0, 3);
    const rival = rivals[Math.floor(random() * rivals.length)];
    return { id, start: now + 2500, player: lane(car, build, random), rival: lane(rival, {}, random) };
}
export const finishAt = (r) => r.start + Math.max(r.player.et + r.player.rt, r.rival.et + r.rival.rt);
export function transact(
    catalog,
    state,
    balance,
    { action, carId, partId, slot, id },
    now = Date.now(),
    random = Math.random,
) {
    const s = structuredClone(state);
    const car = catalog.cars.find((c) => c.id === carId);
    const part = catalog.parts.find((p) => p.id === partId);
    let delta = 0;
    if (action === 'state') return { state: s, balance, delta };
    if (action === 'quiz') return { state: s, balance: balance + 10, delta: 10 };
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
        s.last = { ...r, won, reward: delta, pb: !previous || p.et < previous };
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
            if (!s.race && s.last?.id !== id) s.race = startRace(catalog.cars, car, build, id, now, random);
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
