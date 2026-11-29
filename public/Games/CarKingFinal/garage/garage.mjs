import { compatible, finishAt, loadCatalog, performance } from './model.mjs';
import { garageAction } from './wallet.mjs';
import { vehicle } from './vehicle.mjs';
import { animateRace } from './race.mjs';

const dialog = document.querySelector('#ck-garage');
const esc = (s) =>
    String(s ?? '').replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
const pts = (n) => Number(n).toLocaleString() + ' pts';
const action = (key, label, primary = false, attrs = '') =>
    '<button type="button" data-do="' +
    key +
    '" ' +
    attrs +
    ' class="' +
    (primary ? 'ck-primary' : 'ck-button') +
    '">' +
    esc(label) +
    '</button>';
const info = (label, value) => '<div><dt>' + esc(label) + '</dt><dd>' + esc(value) + '</dd></div>';
const title = (label, name) => '<small>' + esc(label) + '</small><h2>' + esc(name) + '</h2>';
const slots = {
    paint: 'Paint',
    finish: 'Finish',
    rims: 'Rims',
    tires: 'Tires',
    wing: 'Spoiler',
    bumper: 'Bumper',
    skirts: 'Side skirts',
    stance: 'Suspension',
    engine: 'Power',
    gearbox: 'Transmission',
    turbo: 'Turbo',
};
const stockNames = {
    paint: 'Factory paint',
    finish: 'Factory gloss',
    rims: 'Factory rims',
    tires: 'Street tires',
    wing: 'Factory aero',
    bumper: 'Factory bumper',
    skirts: 'Factory sills',
    stance: 'Factory height',
    engine: 'Factory tune',
    gearbox: 'Factory shifts',
    turbo: 'Factory boost',
};
let catalog,
    rigs,
    state,
    balance = 0,
    view = 'garage',
    focusCar = '',
    filter = 'All',
    selectedSlot = 'paint',
    preview = '',
    confirm = null,
    busy = false,
    epoch = 0,
    clockOffset = 0,
    stopRace,
    opener,
    userStamp = '',
    alertText = '';
const carById = (id) => catalog.cars.find((c) => c.id === id);
const owns = (id, part) => state.owned.includes(part ? id + '.' + part : id);
const current = () => carById(focusCar) || carById(state.selected) || catalog.cars[0];
const installed = () => state.builds[current().id] || {};
function demoBuild() {
    const build = { ...installed() };
    if (preview === 'stock') delete build[selectedSlot];
    else if (preview) build[selectedSlot] = preview;
    return build;
}
function cleanup() {
    stopRace?.();
    stopRace = null;
}
function browse(next, id) {
    cleanup();
    view = next;
    confirm = null;
    alertText = '';
    preview = '';
    if (id) focusCar = id;
    if (next === 'garage') focusCar = state.selected || '';
    if (next === 'market' && !id) {
        filter = 'All';
        focusCar = (catalog.cars.find((c) => !owns(c.id)) || catalog.cars[0]).id;
    }
    if (next === 'tune') selectedSlot = 'engine';
    if (next === 'custom') selectedSlot = 'paint';
    render();
}
function closeGarage() {
    epoch++;
    cleanup();
    busy = false;
    dialog.close();
    dialog.replaceChildren();
    opener?.focus();
    if (window.game?.currentScreen === 'startScreen' && window.game.soundEnabled) window.game.playMenuMusic();
}
function quiz() {
    closeGarage();
    if (window.game?.currentScreen !== 'startScreen') {
        window.game?.resetGame();
        window.game?.showStartScreen();
    }
    const start = document.getElementById('startScreen');
    start.classList.add('menu-revealed');
    start.querySelector('.menu-panel').setAttribute('aria-hidden', 'false');
    document.getElementById('startBtn').click();
}
const account = () => {
    const ctx = window.LAHSPointsBridge?.getState();
    return (ctx?.userId || '') + '|' + (ctx?.sessionId || '');
};
async function sync(actionName, data = {}, next) {
    if (busy) return;
    const ticket = epoch;
    busy = true;
    dialog.setAttribute('aria-busy', 'true');
    try {
        const result = await garageAction(actionName, data);
        if (ticket !== epoch || !dialog.open) return;
        state = result.state;
        balance = result.balance;
        clockOffset = result.now ? result.now - Date.now() : 0;
        alertText = '';
        confirm = null;
        if (next) next();
        else render();
    } catch (e) {
        if (ticket !== epoch || !dialog.open) return;
        alertText = e.message || 'Garage unavailable';
        confirm = null;
        if (view === 'racing') view = 'race';
        if (state) render();
        else fallback();
    } finally {
        if (ticket === epoch) {
            busy = false;
            dialog.removeAttribute('aria-busy');
        }
    }
}
function fallback() {
    dialog.innerHTML =
        '<div class="ck-offline">' +
        title('Car King', 'My Garage') +
        '<p role="alert">' +
        esc(alertText || 'Opening your garage…') +
        '</p>' +
        action('retry', 'Retry', true) +
        action('close', 'Back to game') +
        '</div>';
}
async function openGarage(event) {
    if (dialog.open) return;
    const ticket = ++epoch;
    opener = event?.currentTarget || opener;
    userStamp = account();
    view = 'garage';
    state = null;
    busy = false;
    alertText = '';
    confirm = null;
    cleanup();
    window.game?.stopMenuMusic();
    dialog.showModal();
    fallback();
    try {
        const [data, anchors] = await Promise.all([
            loadCatalog(),
            rigs ||
                fetch(new URL('rigs.json', import.meta.url)).then((r) => {
                    if (!r.ok) throw Error('Vehicle artwork unavailable');
                    return r.json();
                }),
        ]);
        if (ticket !== epoch) return;
        catalog = data;
        rigs = anchors;
        await sync('state', {}, () => {
            userStamp = account();
            browse('garage');
        });
    } catch (e) {
        if (ticket === epoch) {
            alertText = e.message;
            fallback();
        }
    }
}
function picker(cars, market = false) {
    return (
        '<div class="ck-list" aria-label="' +
        (market ? 'Marketplace inventory' : 'Owned vehicles') +
        '">' +
        cars
            .map(
                (c) =>
                    '<button type="button" data-do="pick" data-id="' +
                    c.id +
                    '" aria-pressed="' +
                    (current().id === c.id) +
                    '"><img loading="lazy" decoding="async" src="./garage/art/' +
                    c.id +
                    '/stock.webp" alt=""><span><strong>' +
                    esc(c.name) +
                    '</strong><small>' +
                    c.year +
                    ' · ' +
                    c.rarity +
                    '</small></span><b>' +
                    esc(market && !owns(c.id) ? pts(c.price) : 'Owned') +
                    '</b></button>',
            )
            .join('') +
        '</div>'
    );
}
function bay(c, cl = '') {
    return (
        '<div class="ck-bay ' +
        cl +
        '"><div class="ck-stage-title">' +
        title(c.year + ' / ' + c.rarity, c.name) +
        '</div><div class="ck-display" data-vehicle></div></div>'
    );
}
function garage() {
    const list = catalog.cars.filter((c) => owns(c.id));
    if (!list.length)
        return (
            '<div class="ck-layout"><section class="ck-key"><div>' +
            title('Car King showroom', 'My Garage') +
            '</div></section><section class="ck-panel">' +
            title('Collection · 0 cars', 'Your first car') +
            '<img class="ck-starter" src="./garage/art/prius/stock.webp" alt="Silver Toyota Prius"><p>The 2023 Prius costs 120 points. Each correct guess earns 10.</p>' +
            action('market', 'Shop for Cars', true) +
            action('quiz', 'Play Car King') +
            '</section></div>'
        );
    return (
        '<div class="ck-layout">' +
        bay(current()) +
        '<section class="ck-panel">' +
        title('My Garage · ' + list.length + ' of ' + catalog.cars.length, 'Collection') +
        action('market', 'Shop for Cars', true) +
        picker(list) +
        '<dl class="ck-spec">' +
        info('Installed power', performance(current(), installed()).hp + ' hp') +
        info(
            'Best quarter mile',
            state.records[current().id]
                ? (state.records[current().id] / 1000).toFixed(3) + ' s'
                : 'First run pending',
        ) +
        '</dl>' +
        '<div class="ck-buttons">' +
        action('inspect', 'Inspect') +
        action('custom', 'Customize') +
        action('race', state.race ? 'Resume race' : 'Race', true) +
        '</div></section></div>'
    );
}
function market() {
    const c = current(),
        has = owns(c.id);
    return (
        '<div class="ck-layout">' +
        (c.id === 'e208'
            ? '<div class="ck-forecourt"><div class="ck-stage-title">' +
              title('2020 / Electric hatchback', 'Peugeot e-208') +
              '</div></div>'
            : bay(c, 'ck-market-bay')) +
        '<section class="ck-panel">' +
        title('Marketplace', 'Shop for Cars') +
        '<label class="ck-field">Vehicle class<select id="ck-filter">' +
        ['All', 'Everyday', 'Supercar']
            .map((v) => '<option ' + (v === filter ? 'selected' : '') + '>' + v + '</option>')
            .join('') +
        '</select></label>' +
        picker(
            catalog.cars.filter((x) => filter === 'All' || x.class === filter),
            true,
        ) +
        '<div class="ck-buyline"><span>' +
        esc(c.name) +
        '</span><b>' +
        esc(has ? 'Owned' : pts(c.price)) +
        '</b></div>' +
        '<small>' +
        esc(c.engine + ' · ' + c.hp + ' hp · ' + c.drive + ' · ~' + c.et.toFixed(1) + ' s quarter mile') +
        '</small>' +
        action(has ? 'choose' : 'buyCar', has ? 'Select in garage' : 'Review purchase', true) +
        '</section></div>'
    );
}
function inspect() {
    const c = current(),
        p = performance(c, installed());
    return (
        '<div class="ck-layout">' +
        bay(c) +
        '<section class="ck-panel">' +
        title(c.year + ' / ' + c.trim, 'Vehicle inspection') +
        '<dl class="ck-spec">' +
        info('Power', p.hp + ' hp') +
        info('Torque', p.torque + ' lb-ft') +
        info('Weight', p.mass.toLocaleString() + ' lb') +
        info('Drivetrain', c.drive) +
        info('Powertrain', c.engine) +
        info('Estimated ¼ mile', p.et.toFixed(2) + ' s') +
        info(
            'Personal best',
            state.records[c.id] ? (state.records[c.id] / 1000).toFixed(3) + ' s' : 'First run pending',
        ) +
        '</dl><div class="ck-buttons">' +
        action('custom', 'Customize') +
        action('tune', 'Performance') +
        action('race', 'Race', true) +
        '</div></section></div>'
    );
}
function workbench() {
    const c = current(),
        tune = view === 'tune',
        build = installed(),
        before = performance(c, build),
        after = performance(c, demoBuild());
    const all = catalog.parts.filter(
        (p) => compatible(c, p) && ['engine', 'gearbox', 'turbo'].includes(p.slot) === tune,
    );
    const choices = all.filter((p) => p.slot === selectedSlot),
        key = preview || build[selectedSlot] || 'stock';
    const part = choices.find((p) => p.id === key),
        already = key === 'stock' || owns(c.id, key),
        active = (build[selectedSlot] || 'stock') === key;
    return (
        '<div class="ck-layout">' +
        bay(c) +
        '<section class="ck-panel">' +
        title(c.name, tune ? 'Performance' : 'Customize') +
        '<div class="ck-buttons ck-modes">' +
        action(tune ? 'custom' : 'tune', tune ? 'Appearance' : 'Performance upgrades') +
        '</div><label class="ck-field">Component<select id="ck-slot">' +
        [...new Set(all.map((p) => p.slot))]
            .map(
                (slot) =>
                    '<option value="' +
                    slot +
                    '" ' +
                    (slot === selectedSlot ? 'selected' : '') +
                    '>' +
                    slots[slot] +
                    '</option>',
            )
            .join('') +
        '</select></label><div class="ck-choices">' +
        [{ id: 'stock', name: stockNames[selectedSlot] }, ...choices]
            .map(
                (p) =>
                    '<button type="button" data-do="preview" data-id="' +
                    p.id +
                    '" aria-pressed="' +
                    (p.id === key) +
                    '"><span>' +
                    esc(p.name) +
                    '</span><b>' +
                    ((build[selectedSlot] || 'stock') === p.id
                        ? 'Installed'
                        : p.id === 'stock' || owns(c.id, p.id)
                          ? 'Owned'
                          : pts(p.price)) +
                    '</b></button>',
            )
            .join('') +
        '</div><dl class="ck-spec">' +
        info('Power', after.hp + ' hp') +
        info('Est. quarter mile', before.et.toFixed(2) + ' → ' + after.et.toFixed(2) + ' s') +
        '</dl>' +
        action(
            'install',
            active ? 'Installed' : already ? 'Apply to car' : 'Review · ' + pts(part.price),
            true,
            active ? 'disabled' : '',
        ) +
        '</section></div>'
    );
}
function raceSetup() {
    const c = state.race ? carById(state.race.player.car) : current();
    return (
        '<div class="ck-layout">' +
        bay(c, 'ck-strip-bay') +
        '<section class="ck-panel">' +
        title('Drag strip', 'Quarter mile') +
        '<p>' +
        esc(c.name) +
        ' runs against a nearby competitor in its class. The lights, launch and shifts are automatic.</p><dl class="ck-spec">' +
        info('Distance', '1,320 ft') +
        info('Win / finish', '12 / 4 pts') +
        info('Daily reward limit', '60 pts') +
        info(
            'Personal best',
            state.records[c.id] ? (state.records[c.id] / 1000).toFixed(3) + ' s' : 'First run pending',
        ) +
        '</dl>' +
        action('startRace', state.race ? 'Resume race' : 'Stage car', true) +
        (state.last ? action('results', 'Last timeslip') : '') +
        '</section></div>'
    );
}
function racing() {
    const r = state.race;
    return (
        '<section class="ck-track"><div class="ck-plane ck-distance"></div><div class="ck-plane ck-wall"></div><div class="ck-plane ck-road"></div><div class="ck-race-top"><div>' +
        title('Drag strip / automatic', 'Quarter mile') +
        '<strong role="status" data-cue>Staging</strong></div><div><b data-feet></b><progress max="1320" value="0" aria-label="Race distance"></progress></div></div><div class="ck-lights"><img src="./garage/art/tree-unlit.webp" alt=""><img class="ck-lamp" alt=""></div><div class="ck-far"></div><div class="ck-near"></div><div class="ck-race-bottom"><div><small>Your lane</small><strong>' +
        esc(carById(r.player.car).name) +
        '</strong><b data-live></b></div><div><small>Opponent</small><strong>' +
        esc(carById(r.rival.car).name) +
        '</strong></div></div></section>'
    );
}
function results() {
    const r = state.last,
        p = r.player,
        q = r.rival;
    const ms = (n) => (n / 1000).toFixed(3) + ' s',
        margin = Math.abs(p.rt + p.et - q.rt - q.et);
    return (
        '<div class="ck-layout">' +
        bay(carById(p.car), 'ck-strip-bay') +
        '<section class="ck-panel ck-slip">' +
        title(
            'Official timeslip / ¼ mile',
            margin === 0 ? 'Dead heat' : r.won ? 'You won' : 'Opponent wins',
        ) +
        '<p>' +
        ms(margin) +
        ' finish margin · +' +
        r.reward +
        ' pts</p><table><thead><tr><th>Lane</th><th>You</th><th>Opponent</th></tr></thead><tbody>' +
        [
            ['Reaction', ms(p.rt), ms(q.rt)],
            ['Elapsed', ms(p.et), ms(q.et)],
            ['Trap', p.trap + ' mph', q.trap + ' mph'],
            ['Total', ms(p.rt + p.et), ms(q.rt + q.et)],
        ]
            .map((row) => '<tr>' + row.map((v) => '<td>' + esc(v) + '</td>').join('') + '</tr>')
            .join('') +
        '</tbody></table><p><b>' +
        (r.pb ? 'New personal best' : 'Personal best') +
        '</b> · ' +
        ms(state.records[p.car]) +
        '</p><div class="ck-buttons">' +
        action('garage', 'My Garage') +
        action('race', 'Race again', true) +
        '</div></section></div>'
    );
}
function render() {
    if (!dialog.open) return;
    cleanup();
    const focus = document.activeElement;
    const lastKey = focus?.dataset.do,
        lastId = focus?.dataset.id;
    const c = current(),
        sections = {
            garage,
            market,
            inspect,
            custom: workbench,
            tune: workbench,
            race: raceSetup,
            racing,
            results,
        };
    const label = {
        garage: 'My Garage',
        market: 'Marketplace',
        inspect: 'Inspection',
        custom: 'Customization',
        tune: 'Performance',
        race: 'Quarter mile',
        racing: 'Race day',
        results: 'Timeslip',
    }[view];
    dialog.innerHTML =
        '<div class="ck-shell"><header class="ck-header"><button type="button" class="ck-back" data-do="' +
        (view === 'garage' ? 'close' : 'garage') +
        '" aria-label="' +
        (view === 'garage' ? 'Back to Car King' : 'Back to My Garage') +
        '">‹</button><strong>CAR KING</strong><span>' +
        label +
        '</span><b>' +
        pts(balance) +
        '</b></header>' +
        (alertText ? '<div role="alert" class="ck-error">' + esc(alertText) + '</div>' : '') +
        sections[view]() +
        '</div>';
    const mount = dialog.querySelector('[data-vehicle]');
    if (mount) {
        const stageCar =
            view === 'results'
                ? carById(state.last.player.car)
                : view === 'race' && state.race
                  ? carById(state.race.player.car)
                  : c;
        const build =
            view === 'results'
                ? state.last.player.build
                : view === 'race' && state.race
                  ? state.race.player.build
                  : ['custom', 'tune'].includes(view)
                    ? demoBuild()
                    : state.builds[stageCar.id] || {};
        mount.append(vehicle(stageCar, rigs[stageCar.id], build));
    }
    if (view === 'racing')
        stopRace = animateRace(dialog, state.race, catalog, rigs, clockOffset, () =>
            sync('finish', { id: state.race.id }, () => browse('results')),
        );
    if (confirm) {
        const { name, price } = confirm,
            short = price > balance;
        dialog.querySelector('.ck-shell').inert = true;
        const box = document.createElement('div');
        box.className = 'ck-confirm';
        box.setAttribute('role', 'alertdialog');
        box.setAttribute('aria-label', 'Confirm purchase');
        box.innerHTML =
            '<section>' +
            title('Purchase review', name) +
            '<dl class="ck-spec">' +
            info('Price', pts(price)) +
            info(short ? 'Points needed' : 'Balance after purchase', pts(Math.abs(balance - price))) +
            '</dl><div class="ck-buttons">' +
            action('cancel', 'Cancel') +
            action(short ? 'quiz' : 'confirmBuy', short ? 'Earn points' : 'Buy · ' + pts(price), true) +
            '</div></section>';
        dialog.append(box);
        box.querySelector('button').focus();
    } else {
        const target = [...dialog.querySelectorAll('[data-do]')].find(
            (el) => el.dataset.do === lastKey && el.dataset.id === lastId,
        );
        (target || dialog.querySelector('.ck-back'))?.focus({ preventScroll: true });
    }
}
dialog.addEventListener('click', (e) => {
    const el = e.target.closest('[data-do]');
    if (!el || busy) return;
    const cmd = el.dataset.do,
        id = el.dataset.id;
    if (cmd === 'close') {
        closeGarage();
        return;
    }
    if (cmd === 'retry') {
        closeGarage();
        openGarage();
        return;
    }
    if (cmd === 'quiz') {
        quiz();
        return;
    }
    if (cmd === 'cancel') {
        confirm = null;
        render();
        return;
    }
    const c = current();
    if (cmd === 'pick') {
        if (view === 'market') {
            focusCar = id;
            render();
        } else sync('select', { carId: id }, () => browse('garage'));
        return;
    }
    if (cmd === 'choose') {
        sync('select', { carId: c.id }, () => browse('garage'));
        return;
    }
    if (cmd === 'preview') {
        preview = id;
        render();
        return;
    }
    if (cmd === 'buyCar') {
        confirm = { name: c.name, price: c.price, carId: c.id };
        render();
        return;
    }
    if (cmd === 'install') {
        const part = catalog.parts.find((p) => p.id === preview);
        if (!part || owns(c.id, part.id))
            sync('equip', { carId: c.id, partId: part?.id || '', slot: selectedSlot }, () => {
                preview = '';
                render();
            });
        else {
            confirm = { name: part.name, price: part.price, carId: c.id, partId: part.id };
            render();
        }
        return;
    }
    if (cmd === 'confirmBuy' && confirm) {
        const { carId, partId } = confirm;
        sync('buy', { carId, ...(partId ? { partId } : {}) }, () => {
            if (partId) {
                preview = '';
                render();
            } else browse('garage');
        });
        return;
    }
    if (cmd === 'startRace') {
        if (state.race) {
            if (Date.now() + clockOffset >= finishAt(state.race))
                sync('finish', { id: state.race.id }, () => browse('results'));
            else browse('racing');
        } else sync('race', { carId: c.id }, () => browse('racing'));
        return;
    }
    if (['market', 'inspect', 'custom', 'tune', 'race', 'garage', 'results'].includes(cmd)) browse(cmd);
});
dialog.addEventListener('change', (e) => {
    if (e.target.id === 'ck-filter') {
        filter = e.target.value;
        focusCar = catalog.cars.find((c) => filter === 'All' || c.class === filter).id;
        render();
        dialog.querySelector('#ck-filter').focus();
    }
    if (e.target.id === 'ck-slot') {
        selectedSlot = e.target.value;
        preview = '';
        render();
        dialog.querySelector('#ck-slot').focus();
    }
});
dialog.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (confirm) {
        confirm = null;
        render();
    } else closeGarage();
});
for (const id of ['garageBtn', 'garageResultsBtn'])
    document.getElementById(id).addEventListener('click', openGarage);
window.LAHSPointsBridge?.onContextChange((ctx) => {
    if (!dialog.open || !state) return;
    if (userStamp !== account()) {
        closeGarage();
        return;
    }
    balance = ctx.totalPoints;
    const wallet = dialog.querySelector('.ck-header>b');
    if (wallet) wallet.textContent = pts(balance);
});
