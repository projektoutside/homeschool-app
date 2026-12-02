const art = (name) => new URL('./art/' + name + '.webp', import.meta.url).href;
const imageCache = new Map();
function image(url) {
    if (!imageCache.has(url)) {
        if (imageCache.size >= 6) imageCache.delete(imageCache.keys().next().value);
        const im = new Image();
        im.src = url;
        imageCache.set(
            url,
            im
                .decode()
                .then(() => im)
                .catch((e) => {
                    imageCache.delete(url);
                    throw e;
                }),
        );
    }
    return imageCache.get(url);
}
const materials = new Map();
const rendering = new Map();
const pigments = {
    lagoon: [35, 166, 163], ivory: [227, 213, 169], graphite: [94, 108, 121],
    tangerine: [239, 109, 38], orchid: [159, 77, 204], lime: [135, 201, 55],
};
const pearlHighlight = [24, 13, 47];
async function material(id, build) {
    const key = [id, build.paint, build.finish].join('|');
    if (materials.has(key)) return materials.get(key);
    if (!rendering.has(key)) {
        rendering.set(
            key,
            renderMaterial(id, build, key).finally(() => rendering.delete(key)),
        );
    }
    return rendering.get(key);
}
async function renderMaterial(id, build, key) {
    const [mask, stock] = await Promise.all([image(art(id + '/paint')), image(art(id + '/body'))]);
    const c = document.createElement('canvas');
    c.width = mask.width;
    c.height = mask.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(stock, 0, 0);
    const base = ctx.getImageData(0, 0, c.width, c.height).data;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.drawImage(mask, 0, 0);
    const pixels = ctx.getImageData(0, 0, c.width, c.height),
        v = pixels.data;
    for (let i = 0; i < v.length; i += 4) {
        if (!v[i + 3]) continue;
        const brightness = v[i] / 255;
        const pigment = pigments[build.paint];
        for (let j = 0; j < 3; j++) {
            const value = pigment
                ? pigment[j] * brightness * (1.03 + brightness * 0.12) + 32 * brightness ** 4
                : base[i + j];
            if (build.finish === 'satin') v[i + j] = 14 + value * 0.82;
            else if (build.finish === 'pearl') v[i + j] = value * 0.93 + pearlHighlight[j] * brightness ** 2;
            else v[i + j] = value;
        }
    }
    ctx.putImageData(pixels, 0, 0);
    const url = await new Promise((resolve, reject) =>
        c.toBlob(
            (blob) =>
                blob ? resolve(URL.createObjectURL(blob)) : reject(Error('Paint preview unavailable')),
            'image/png',
        ),
    );
    materials.set(key, url);
    if (materials.size > 20) {
        const oldest = materials.keys().next().value;
        URL.revokeObjectURL(materials.get(oldest));
        materials.delete(oldest);
    }
    return url;
}
function part(parent, src, x, y, w, h, cls = '') {
    const im = new Image();
    im.alt = '';
    im.draggable = false;
    im.className = cls;
    im.style.cssText =
        'left:' + x / 12 + '%;top:' + y / 5.4 + '%;width:' + w / 12 + '%;height:' + h / 5.4 + '%';
    im.src = src;
    parent.append(im);
    return im;
}
export const rimImage = (car, part, axle = 0) => art(part ? part.art || part.id : car.id + '/rim' + axle);

export function vehicle(car, rig, build, catalog) {
    const rim = catalog.parts.find(p => p.slot === 'rims' && p.id === build?.rims);
    build ??= {};
    const node = document.createElement('div');
    node.className = 'ck-car';
    node.setAttribute('role', 'img');
    node.setAttribute('aria-label', car.year + ' ' + car.name);
    const shadow = document.createElement('div');
    shadow.className = 'ck-shadow';
    node.append(shadow);
    for (const [i, [x, y, r, rr]] of rig.wheels.entries()) {
        part(
            node,
            art(car.id + '/tire' + i),
            x - r,
            y - r,
            2 * r + 1,
            2 * r + 1,
            build.tires ? 'ck-track-tire' : '',
        );
        part(node, rimImage(car, rim, i), x - rr, y - rr, 2 * rr + 1, 2 * rr + 1, 'ck-rim');
    }
    const body = document.createElement('div');
    body.className = 'ck-body';
    if (build.stance) body.style.top = '1.45%';
    node.append(body);
    part(body, art(car.id + '/body'), 0, 0, 1200, 540);
    if (build.paint || build.finish) {
        const layer = document.createElement('img');
        layer.className = 'ck-paint';
        layer.alt = '';
        body.append(layer);
        material(car.id, build)
            .then((url) => {
                layer.src = url;
            })
            .catch(() => {
                layer.remove();
            });
    }
    if (build.wing)
        part(
            body,
            art(rig.factoryWing ? car.id + '/carbon-wing' : car.class === 'Everyday' ? 'lip' : 'wing'),
            ...rig.wing,
        );
    if (build.bumper) part(body, art('splitter'), ...rig.splitter);
    if (build.skirts) part(body, art('skirt'), ...rig.skirt);
    return node;
}
