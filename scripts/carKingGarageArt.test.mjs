import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
const game = new URL('../public/Games/CarKingFinal/', import.meta.url);
const load = (path, encoding) => readFile(new URL(path, game), encoding);
const json = async (path) => JSON.parse(await load(path, 'utf8'));
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
test('all dated quiz models use reviewed artwork, wheel anchors and the approved visual direction', async () => {
    const [{ cars, parts, retiredCars = [] }, rigs, lock] = await Promise.all(
        ['catalog', 'rigs', 'style-lock'].map((name) => json('garage/' + name + '.json')),
    );
    const ctx = { window: {} };
    runInNewContext(await load('js/car-data.js', 'utf8'), ctx);
    const quiz = [];
    for (const entry of ctx.window.CAR_DATABASE) {
        if (entry.modelYear) {
            quiz.push(entry);
            assert.ok((await load(entry.voice)).length > 0, entry.name);
            const image = entry.images[0];
            if (image.startsWith('garage/quiz/')) {
                const car = cars.find(c => c.year === entry.modelYear && c.name === entry.name);
                assert.equal(image, 'garage/quiz/' + car.id + '.webp');
                assert.equal(digest(await load(image)), lock.cars[car.id].quiz);
            }
        }
        if (entry.garageVariant) {
            const variant = entry.garageVariant;
            const car = cars.find((c) => c.year === variant.modelYear && c.name === variant.name);
            assert.ok(car, variant.name);
            assert.equal(variant.image, 'garage/quiz/' + car.id + '.webp');
            assert.ok(entry.images.includes(variant.image));
            assert.equal(digest(await load(variant.image)), lock.cars[car.id].quiz);
            assert.ok((await load(entry.voice)).length > 0, entry.name);
            quiz.push(variant);
        }
    }
    const key = (c) => c.year + ' ' + c.name;
    assert.deepEqual(
        cars.map(key).sort(),
        Array.from(quiz, (c) => key({ year: c.modelYear, name: c.name })).sort(),
    );
    assert.ok(cars.every((c) => Number.isInteger(c.year) && c.year >= 2010));
    assert.equal(lock.direction, 'approved-anime-realism-v1');
    assert.equal(lock.reference, digest(await load('garage/art/approved-reference.webp')));
    assert.equal(
        lock.registration,
        digest((await load('garage/rigs.json', 'utf8')).replaceAll('\r\n', '\n')),
    );
    const allCars = [...cars, ...retiredCars];
    assert.deepEqual(Object.keys(rigs).sort(), allCars.map((c) => c.id).sort());
    assert.deepEqual(Object.keys(lock.cars).sort(), Object.keys(rigs).sort());
    async function verifyFiles(prefix, expected) {
        const names = (await readdir(new URL(prefix, game))).filter((n) => n.endsWith('.webp')).sort();
        assert.deepEqual(names, Object.keys(expected).sort());
        for (const name of names)
            assert.equal(
                digest(await load(prefix + name)),
                expected[name],
                prefix + name + ' differs from reviewed artwork',
            );
    }
    await verifyFiles('garage/art/', lock.sharedArt);
    const wheelFaces = parts.filter(part => part.slot === 'rims').map(part => {
        const file = (part.art || part.id) + '.webp';
        assert.ok(lock.sharedArt[file], file + ' must be reviewed before sale');
        return lock.sharedArt[file];
    });
    assert.equal(new Set(wheelFaces).size, wheelFaces.length, 'Each aftermarket rim needs its own artwork');
    for (const car of allCars) {
        const record = lock.cars[car.id];
        assert.equal(record.year, car.year);
        assert.equal(record.model, car.name);
        const layers = ['body', 'paint', 'rim0', 'rim1', 'stock', 'tire0', 'tire1'];
        if (rigs[car.id].factoryWing) layers.push('carbon-wing');
        assert.deepEqual(
            Object.keys(record.files).sort(),
            layers.sort().map((n) => n + '.webp'),
        );
        await verifyFiles('garage/art/' + car.id + '/', record.files);
    }
});
