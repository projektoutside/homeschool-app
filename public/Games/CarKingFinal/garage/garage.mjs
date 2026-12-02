import { compatible, findCar, finishAt, lane, licenseFor, loadCatalog, nextHeat, performance, startRace } from './model.mjs';
import { garageAction } from './wallet.mjs';
import { rimImage, vehicle } from './vehicle.mjs';
import { animateRace, splitTimes } from './race.mjs';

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
    weight: 'Weight reduction',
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
    weight: 'Factory panels',
};
const tuningSlots = new Set(['engine', 'gearbox', 'turbo', 'weight']);
let catalog,
    rigs,
    state,
    balance = 0,
    view = 'garage',
    focusCar = '',
    filter = 'All',
    cupId = 'home',
    selectedSlot = 'paint',
    preview = '',
    confirm = null,
    busy = false,
    epoch = 0,
    clockOffset = 0,
    stopRace,
    screening,
    opener,
    userStamp = '',
    alertText = '';
const carById = (id) => findCar(catalog, id);
const owns = (id, part) => state.owned.includes(part ? id + '.' + part : id);
const collectionCars = () => [...catalog.cars, ...(catalog.retiredCars || []).filter(c => owns(c.id))];
const current = () => carById(focusCar) || carById(state.selected) || catalog.cars[0];
const installed = () => state.builds[current().id] || {};
function demoBuild() {
    const build = { ...installed() };
    if (preview === 'stock') delete build[selectedSlot];
    else if (preview) build[selectedSlot] = preview;
    return build;
}
function displayBuild(car) {
    if (view === 'results') return (screening?.race || state.last).player.build || {};
    if (view === 'race' && state.race) return state.race.player.build || {};
    if (view === 'custom' || view === 'tune') return demoBuild();
    return state.builds[car.id] || {};
}
const estimate = (car, build = state.builds[car.id]) => performance(car, build).et.toFixed(2) + ' s';
const estimateLabel = (car, build) => 'Est. ¼ mile · ' + estimate(car, build);

function compareWithSelected(car) {
    const selected = carById(state.selected);
    if (!selected || selected.id === car.id) return '';
    const gap = Math.round(performance(car, state.builds[car.id]).et * 100)
        - Math.round(performance(selected, state.builds[selected.id]).et * 100);
    const difference = gap ? (Math.abs(gap) / 100).toFixed(2) + ' s ' + (gap < 0 ? 'quicker than' : 'slower than')
        : 'Same estimated time as';
    return '<p class="ck-comparison">' + esc(difference + ' your ' + selected.name) + '</p>';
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
    screening = null;
    busy = false;
    dialog.removeAttribute('aria-busy');
    dialog.close();
    dialog.replaceChildren();
    opener?.focus();
    if (window.game?.currentScreen === 'startScreen' && window.game.soundEnabled) window.game.playMenuMusic();
}
function quiz() {
    closeGarage();
    if (window.game?.currentScreen !== 'startScreen') {
        window.game?.resetGame();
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
    let result;
    try {
        result = await garageAction(actionName, data);
    } catch (e) {
        if (ticket !== epoch || !dialog.open) return;
        alertText = e.message || 'Garage unavailable';
        confirm = null;
        if (view === 'racing') view = 'race';
        if (state) render();
        else fallback();
        return;
    } finally {
        if (ticket === epoch) {
            busy = false;
            dialog.removeAttribute('aria-busy');
        }
    }
    if (ticket !== epoch || !dialog.open) return;
    state = result.state;
    balance = result.balance;
    clockOffset = result.now ? result.now - Date.now() : 0;
    alertText = '';
    confirm = null;
    if (next) next();
    else render();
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
    const destination = opener?.id === 'stripBtn' ? 'race' : 'garage';
    userStamp = account();
    view = 'garage';
    state = null;
    busy = false;
    alertText = '';
    confirm = null;
    cleanup();
    window.game?.cancelPendingStart();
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
            focusCar = state.selected || '';
            const spotted = catalog.cars.find(c =>
                c.year === Number(opener?.dataset.marketYear) && c.name === opener?.dataset.marketName);
            if (spotted) {
                filter = spotted.class;
                browse('market', spotted.id);
            } else browse(destination);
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
                    c.rarity + ' · ' + estimateLabel(c) +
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
        '<span class="ck-et">' + estimateLabel(c, displayBuild(c)) + '</span>' +
        '</div><div class="ck-display" data-vehicle></div></div>'
    );
}
function savingsGoal() {
    const goal = catalog.cars.find(c => c.id === state.goal);
    if (!goal || owns(goal.id)) return '';
    const gap = Math.max(0, goal.price - balance);
    return '<section class="ck-license" aria-label="Savings goal"><div><strong>' +
        esc(goal.name) + '</strong><span>Savings goal · ' + estimateLabel(goal) + '</span></div>' +
        '<progress aria-label="Points saved" max="' + goal.price + '" value="' + Math.min(balance, goal.price) +
        '"></progress><small>' + (gap ? pts(gap) + ' to go · ' + Math.ceil(gap / 10) + ' correct guesses' : 'Ready to buy') +
        '</small>' + action('seeGoal', 'View car') + '</section>';
}
function timeTrial(car) {
    const record = state.records[car.id];
    const targets = [{ name: 'Bronze', factor: 1 }, { name: 'Silver', factor: .975 }, { name: 'Gold', factor: .95 }];
    const nextIndex = targets.findIndex(t => !record || record > Math.round(car.et * t.factor * 1000));
    if (nextIndex < 0) return 'Gold earned';
    const next = targets[nextIndex];
    const earned = nextIndex ? targets[nextIndex - 1].name + ' earned · ' : '';
    return earned + next.name + ' at ' + (Math.round(car.et * next.factor * 1000) / 1000).toFixed(3) + ' s';
}
function garage() {
    const collection = collectionCars();
    const list = collection.filter((c) => owns(c.id));
    if (!list.length)
        return (
            '<div class="ck-layout"><section class="ck-key"><div>' +
            title('Car King showroom', 'My Garage') +
            '</div></section><section class="ck-panel">' +
            title('Collection · 0 cars', 'Your first car') +
            '<img class="ck-starter" src="./garage/art/prius/stock.webp" alt="Silver Toyota Prius"><p>The 2023 Prius costs 120 points. Each correct guess earns 10.</p>' +
            '<strong>' + estimateLabel(carById('prius')) + '</strong>' +
            savingsGoal() +
            action('market', 'Shop for Cars', true) +
            action('quiz', 'Play Car King') +
            '</section></div>'
        );
    return (
        '<div class="ck-layout">' +
        bay(current()) +
        '<section class="ck-panel">' +
        title('My Garage · ' + list.length + ' of ' + collection.length, 'Collection') +
        action('market', 'Shop for Cars', true) +
        savingsGoal() +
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
        action('openCups', 'Championship cups') +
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
        bay(c, 'ck-market-bay') +
        '<section class="ck-panel">' +
        title('Marketplace', 'Shop for Cars') +
        '<label class="ck-field">Vehicle class<select id="ck-filter">' +
        ['All', ...new Set(catalog.cars.map((car) => car.class))]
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
        esc(c.engine + ' · ' + performance(c, installed()).hp + ' hp · ' + c.drive) +
        '</small>' +
        compareWithSelected(c) +
        '<div class="ck-buttons">' +
        action(has ? 'choose' : 'buyCar', has ? 'Select in garage' : 'Review purchase', true) +
        (has ? '' : action('pinGoal', state.goal === c.id ? 'Remove savings goal' : 'Save for this car')) +
        '</div>' +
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
        (p) => compatible(c, p) && tuningSlots.has(p.slot) === tune,
    );
    const choices = all.filter((p) => p.slot === selectedSlot),
        key = preview || build[selectedSlot] || 'stock';
    const rims = selectedSlot === 'rims';
    if (rims) choices.sort((a, b) => a.price - b.price);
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
        '</select></label><div data-work-slot="' + esc(selectedSlot) + '" class="ck-choices' + (rims ? ' ck-rim-shelf' : '') + '">' +
        [{ id: 'stock', name: stockNames[selectedSlot] }, ...choices]
            .map(
                (p) =>
                    '<button type="button" data-do="preview" data-id="' +
                    p.id +
                    '" aria-pressed="' +
                    (p.id === key) +
                    '">' +
                    (rims ? '<img src="' + esc(rimImage(c, p.id === 'stock' ? null : p)) + '" alt="">' : '') +
                    '<span>' + esc(p.name) +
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
        (selectedSlot === 'weight' ? info('Weight', before.mass + ' → ' + after.mass + ' lb') : '') +
        info('Est. quarter mile', (before.et !== after.et ? before.et.toFixed(2) + ' → ' : '') + after.et.toFixed(2) + ' s') +
        (after.et < before.et
            ? info('Estimated gain', (before.et - after.et).toFixed(3) + ' s quicker')
            : '') +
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
const driverOf = (r) => catalog.drivers.find((d) => d.id === r.driver);
const nearName = (r) => r.exhibitionDriver || 'You';

function licensePanel() {
    const { rep = 0, wins = 0, starts = 0 } = state.career || {};
    const license = licenseFor(catalog, rep);
    const next = catalog.licenses.find((l) => l.rep > rep);
    return `<section class="ck-license" aria-label="Racing license"><div><strong>${esc(license.name)} license</strong>
        <span>${wins} wins / ${starts} starts</span></div>${
            next
                ? `<progress aria-label="Reputation toward ${esc(next.name)}" max="${next.rep - license.rep}" value="${rep - license.rep}"></progress>
        <small>${rep} / ${next.rep} rep · ${esc(next.name)} pays ${pts(next.prize)}</small>`
                : `<small>${rep} rep · Highest license earned</small>`
        }</section>`;
}
function nextUpgrade(car) {
    const build = state.builds[car.id] || {};
    const baseline = performance(car, build).et;
    return catalog.parts
        .filter((part) => compatible(car, part) && !owns(car.id, part.id))
        .map((part) => ({ part, gain: baseline - performance(car, { ...build, [part.slot]: part.id }).et }))
        .filter((option) => option.gain > 0.001)
        .sort(
            (a, b) =>
                Number(b.part.price <= balance) - Number(a.part.price <= balance) ||
                b.gain / b.part.price - a.gain / a.part.price,
        )[0];
}
const medals = ['Unranked', 'Bronze', 'Silver', 'Gold'];
function openCup(id) {
    const cup = catalog.cups.find(item => item.id === id) || catalog.cups[0];
    cupId = cup.id;
    const candidates = collectionCars().filter(c => c.class === cup.class);
    const car = candidates.find(c => c.id === state.selected && owns(c.id)) ||
        candidates.find(c => owns(c.id)) || candidates[0];
    browse('cups', car.id);
}
function cups() {
    const cup = catalog.cups.find(c => c.id === cupId);
    const progress = state.cups?.[cupId];
    const heats = progress?.heats || [];
    const index = nextHeat(cup, progress);
    const c = current();
    const entries = collectionCars().filter(item => item.class === cup.class && owns(item.id));
    const target = (Math.round(c.et * 10 * cup.targets[index]) / 1000).toFixed(3);
    const tickets = catalog.cups.map(item => {
        const rank = state.cups?.[item.id]?.best || 0;
        return `<button type="button" class="ck-ticket" data-do="cup" data-id="${item.id}" aria-pressed="${item.id === cupId}">
            <img src="./garage/art/${item.art}.webp" alt=""><span><strong>${esc(item.name)}</strong><small>${esc(item.class)} · ${medals[rank]}</small></span></button>`;
    }).join('');
    const rounds = cup.targets.map((_,i) => {
        const h = heats[i];
        return `<li><span>Heat ${i+1}</span><strong>${h ? (h.et / 1000).toFixed(3) + ' s' : '—'}</strong><small>${h ? h.stars+' / 2 stars' : 'To race'}</small></li>`;
    }).join('');
    return `<div class="ck-layout ck-cup-layout"><section class="ck-bay ck-venue-${cup.id}">
        <div class="ck-stage-title">${title(cup.venue, cup.name)}</div><div class="ck-display" data-vehicle></div>
        <div class="ck-entry-name">${esc(c.year+' '+c.name)} · ${estimateLabel(c)}</div></section><section class="ck-panel ck-cup-panel">
        <div class="ck-tickets" aria-label="Championship cups">${tickets}</div>
        <h3>${progress?.best ? medals[progress.best]+' trophy' : 'Three-heat championship'}</h3>
        <p>Earn a star for a win and another for meeting the time target. Finish all three heats for Bronze, earn 3 stars for Silver or 5 for Gold.</p>
        <ol class="ck-heat-board" aria-label="Heat results">${rounds}</ol>
        <small>Medal purse · Bronze ${pts(cup.prizes[1])} / Silver ${pts(cup.prizes[2])} / Gold ${pts(cup.prizes[3])}. A better medal pays the difference.</small>
        ${entries.length ? `<label class="ck-field">Race entry<select id="ck-entry">${entries.map(car=>`<option value="${car.id}" ${car.id===c.id?'selected':''}>${esc(car.year+' '+car.name)} · ${estimateLabel(car)}</option>`).join('')}</select></label>` : ''}
        ${state.race ? action('resumeOfficial','Resume active race',true) : entries.length ?
            action('cupRace',(heats.length === cup.targets.length ? 'New series' : 'Stage heat '+(index+1))+' · '+target+' s target',true) :
            action('cupShop','Shop '+cup.class.toLowerCase()+' cars',true)}</section></div>`;
}
function raceSetup() {
    const c = state.race ? carById(state.race.player.car) : current();
    const owned = owns(c.id);
    const upgrade = owned && !state.race && nextUpgrade(c);
    return (
        '<div class="ck-layout">' +
        bay(c, 'ck-strip-bay') +
        '<section class="ck-panel">' +
        title('Car King drag strip', 'Quarter mile') +
        licensePanel() +
        (owned
            ? '<p>Stage your car. Both drivers launch and shift automatically.</p>'
            : '<p>Watch an exhibition or buy your first car to race for points.</p>') +
        '<dl class="ck-spec">' +
        (owned ? info('Time trial', timeTrial(c)) : '') +
        info('Win / finish', '3 / 1 rep · 12 / 4 pts') +
        info(
            'Daily race purse',
            pts(
                Math.max(
                    0,
                    60 -
                        (state.day === new Date(Date.now() + clockOffset).toISOString().slice(0, 10)
                            ? state.daily
                            : 0),
                ),
            ) + ' left',
        ) +
        info(
            'Personal best',
            state.records[c.id] ? (state.records[c.id] / 1000).toFixed(3) + ' s' : 'First run pending',
        ) +
        '</dl>' +
        (owned
            ? action('startRace', state.race ? 'Resume race' : 'Stage car', true)
            : action('market', 'Shop for Cars', true)) +
        (upgrade
            ? action(
                  'suggest',
                  upgrade.part.name +
                      ' · ' +
                      upgrade.gain.toFixed(2) +
                      ' s quicker · ' +
                      pts(upgrade.part.price),
                  false,
                  'data-id="' + upgrade.part.id + '"',
              )
            : '') +
        action('openCups', 'Championship cups') +
        (owned && state.ghosts?.[c.id] && !state.race ? action('ghost',
            'Race your ghost · ' + (state.ghosts[c.id].et / 1000).toFixed(3) + ' s') : '') +
        action('exhibition', 'Watch exhibition') +
        (state.last ? action('results', 'Last timeslip') : '') +
        '</section></div>'
    );
}
function racing() {
    const r = screening?.race || state.race;
    const rival = driverOf(r);
    const cup = catalog.cups.find(item => item.id === r.cupId);
    return (
        '<section class="ck-track ck-venue-' + (cup?.id || 'home') + (r.ghost ? ' ck-ghost' : '') + '"><div class="ck-plane ck-distance"></div><div class="ck-plane ck-wall"></div><div class="ck-plane ck-road"></div><div class="ck-race-top"><div>' +
        title(cup ? cup.venue + ' · Heat ' + r.heat + ' / 3' : screening?.label || 'Race day', cup?.name || 'Quarter mile') +
        '<strong role="status" data-cue>Staging</strong></div><div class="ck-timing"><small>Elapsed</small><b data-clock>0.000 s</b><span data-feet>0 / 1,320 ft</span></div></div>' +
        '<div class="ck-lights"><img src="./garage/art/tree-unlit.webp" alt=""><img class="ck-lamp" alt=""></div><div class="ck-far"></div><div class="ck-near"></div>' +
        '<div class="ck-broadcast"><div class="ck-call"><strong data-gap>On the line</strong><span data-split>Standing start</span></div>' +
        [
            [r.player, nearName(r), 'near'],
            [r.rival, r.ghost ? 'Your ghost' : rival?.name || 'Rival', 'far'],
        ]
            .map(
                ([lane, name, key]) =>
                    `<div class="ck-channel ck-channel-${key}"><span class="ck-lane-num">${key === 'near' ? '01' : '02'}</span>
             <div class="ck-driver"><strong>${esc(name)}</strong><small>${esc(carById(lane.car).name)}</small><small class="ck-lane-estimate">${estimateLabel(carById(lane.car), lane.build || {})}</small></div>
             <div class="ck-speed"><b data-speed="${key}">0</b> mph</div><small data-gear="${key}">Staged</small>
             <progress data-lane="${key}" value="0" max="1320" aria-label="${esc(name)} distance"></progress></div>`,
            )
            .join('') +
        '</div></section>'
    );
}
function results() {
    const r = screening?.race || state.last,
        p = r.player,
        q = r.rival;
    const ms = (n) => (n / 1000).toFixed(3) + ' s',
        margin = Math.abs(p.rt + p.et - q.rt - q.et);
    const driver = r.ghost ? 'Your ghost' : driverOf(r)?.name || 'Opponent';
    const exhibition = Boolean(r.exhibitionDriver || r.ghost);
    const winner = p.rt + p.et < q.rt + q.et;
    const nearSplits = splitTimes(p, carById(p.car)),
        farSplits = splitTimes(q, carById(q.car));
    return (
        '<div class="ck-layout">' +
        bay(carById(p.car), 'ck-strip-bay ck-venue-' + (r.cupId || 'home')) +
        '<section class="ck-panel ck-slip">' +
        title(
            r.ghost ? 'Ghost practice / ¼ mile' : exhibition ? 'Exhibition timeslip' : 'Official timeslip / ¼ mile',
            margin === 0
                ? 'Dead heat'
                : winner
                  ? exhibition
                      ? (r.ghost ? 'You won' : nearName(r) + ' wins')
                      : 'You won'
                  : driver + ' wins',
        ) +
        '<p>' +
        ms(margin) +
        ' finish margin' +
        (exhibition ? '' : ' · +' + r.reward + ' pts' + (r.repGain ? ' · +' + r.repGain + ' rep' : '')) +
        '</p>' +
        (r.prize
            ? '<strong class="ck-license-award">' +
              esc(licenseFor(catalog, state.career.rep).name) +
              ' license earned · ' +
              pts(r.prize) +
              ' prize included</strong>'
            : '') +
        (r.cupId ? '<div class="ck-cup-result"><strong>' + esc(catalog.cups.find(c => c.id === r.cupId).name) +
            ' · ' + (r.medal ? medals[r.medal] + ' finish' : 'Heat ' + r.heat + ' complete') + '</strong><span>' +
            r.stars + ' / 2 stars · Target ' + ms(r.target) + (r.cupPrize ? ' · Medal prize +' + pts(r.cupPrize) : '') + '</span></div>' : '') +
        '<table><thead><tr><th>Timing</th><th>' +
        esc(nearName(r)) +
        '</th><th>' +
        esc(driver) +
        '</th></tr></thead><tbody>' +
        [
            ['Reaction', ms(p.rt), ms(q.rt)],
            ...nearSplits.map((s, i) => [s.label, ms(s.ms), ms(farSplits[i].ms)]),
            ['Est. ¼ mile', estimate(carById(p.car), p.build || {}), estimate(carById(q.car), q.build || {})],
            ['Elapsed', ms(p.et), ms(q.et)],
            ['Trap', p.trap + ' mph', q.trap + ' mph'],
            ['Total', ms(p.rt + p.et), ms(q.rt + q.et)],
        ]
            .map((row) => '<tr>' + row.map((v) => '<td>' + esc(v) + '</td>').join('') + '</tr>')
            .join('') +
        '</tbody></table>' +
        (exhibition
            ? ''
            : '<p><b>' +
              (r.pb ? 'New personal best' : 'Personal best') +
              '</b> · ' +
              ms(state.records[p.car]) +
              (r.pb && r.previous ? ' · ' + ms(r.previous - p.et) + ' quicker' : '') +
              '</p><p><b>Time trial</b> · ' + esc(timeTrial(carById(p.car))) + '</p>') +
        '<div class="ck-buttons">' +
        action('replay', 'Watch replay') +
        (exhibition && !r.ghost ? action('market', 'Shop for Cars') : action('tune', 'Upgrade car')) +
        (r.cupId ? action('openCups', r.heat < 3 ? 'Next championship heat' : 'Cup standings', true, 'data-id="'+r.cupId+'"')
            : action('race', exhibition ? 'Back to strip' : 'Race again', true)) +
        '</div></section></div>'
    );
}
function render() {
    if (!dialog.open) return;
    cleanup();
    const shelfTop = dialog.querySelector('.ck-rim-shelf')?.scrollTop || 0;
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
            cups, race: raceSetup,
            racing,
            results,
        };
    const label = {
        garage: 'My Garage',
        market: 'Marketplace',
        inspect: 'Inspection',
        custom: 'Customization',
        tune: 'Performance',
        cups: 'Championships', race: 'Quarter mile',
        racing: 'Race day',
        results: 'Timeslip',
    }[view];
    dialog.innerHTML =
        '<div class="ck-shell"><header class="ck-header"><button type="button" class="ck-back" data-do="' +
        (view === 'garage' ? 'close' : 'garage') +
        '" aria-label="' +
        (view === 'garage' ? 'Back to Car King' : 'Back to My Garage') +
        '"></button><strong>CAR KING</strong><span>' +
        label +
        '</span><b>' +
        pts(balance) +
        '</b></header>' +
        (alertText ? '<div role="alert" class="ck-error">' + esc(alertText) + '</div>' : '') +
        sections[view]() +
        '</div>';
    const shelf = dialog.querySelector('.ck-rim-shelf');
    if (shelf) shelf.scrollTop = shelfTop;
    const list = dialog.querySelector('.ck-list');
    const selected = list?.querySelector('[aria-pressed="true"]');
    if (selected) {
        const row = selected.getBoundingClientRect();
        const box = list.getBoundingClientRect();
        if (row.bottom > box.bottom) list.scrollTop += row.bottom - box.bottom;
        else if (row.top < box.top) list.scrollTop -= box.top - row.top;
    }
    const mount = dialog.querySelector('[data-vehicle]');
    if (mount) {
        const stageCar =
            view === 'results'
                ? carById((screening?.race || state.last).player.car)
                : view === 'race' && state.race
                  ? carById(state.race.player.car)
                  : c;
        mount.append(vehicle(stageCar, rigs[stageCar.id], displayBuild(stageCar), catalog));
    }
    if (view === 'racing')
        stopRace = animateRace(
            dialog,
            screening?.race || state.race,
            catalog,
            rigs,
            screening ? 0 : clockOffset,
            () => {
                if (screening) browse('results');
                else sync('finish', { id: state.race.id }, () => browse('results', state.last.player.car));
            },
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
            info('Est. quarter mile', estimate(c, confirm.partId ? demoBuild() : {})) +
            info('Price', pts(price)) +
            info(short ? 'Points needed' : 'Balance after purchase', pts(Math.abs(balance - price))) +
            '</dl>' + (confirm.partId ? '' : compareWithSelected(c)) + '<div class="ck-buttons">' +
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
    if (cmd === 'replay') {
        const race = screening?.race || state.last;
        screening = { label: 'Replay', race: { ...race, start: Date.now() + 2500 } };
        browse('racing');
        return;
    }
    if (cmd === 'exhibition') {
        const pick = (list) => list[Math.floor(Math.random() * list.length)];
        const race = startRace(catalog, pick(catalog.cars), {}, 'exhibition', Date.now(), state.career);
        race.exhibitionDriver = pick(catalog.drivers.filter((d) => d.id !== race.driver)).name;
        screening = { race, label: 'Exhibition' };
        browse('racing');
        return;
    }
    if (cmd !== 'results') screening = null;
    if (cmd === 'suggest') {
        const part = catalog.parts.find((p) => p.id === id);
        selectedSlot = part.slot;
        view = tuningSlots.has(part.slot) ? 'tune' : 'custom';
        preview = id;
        render();
        return;
    }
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
    if (cmd === 'ghost' && !state.race && state.ghosts?.[c.id]) {
        const practice = { ghost: true, id: 'ghost', start: Date.now() + 2500,
            player: lane(c, installed()), rival: structuredClone(state.ghosts[c.id]) };
        screening = { race: practice, label: 'Ghost practice' };
        browse('racing');
        return;
    }
    if (cmd === 'cup' || cmd === 'openCups') {
        openCup(id || state.race?.cupId || catalog.cups.find(item => item.class === c.class)?.id);
        return;
    }
    if (cmd === 'cupShop') {
        filter = c.class;
        browse('market', c.id);
        return;
    }
    if (cmd === 'resumeOfficial') {
        browse('race', state.race.player.car);
        return;
    }
    if (cmd === 'cupRace') {
        sync('race', {carId: c.id, cupId}, () => browse('racing'));
        return;
    }
    if (cmd === 'pinGoal') {
        sync('goal', { carId: state.goal === c.id ? '' : c.id });
        return;
    }
    if (cmd === 'seeGoal') {
        filter = carById(state.goal).class;
        browse('market', state.goal);
        return;
    }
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
                sync('finish', { id: state.race.id }, () => browse('results', state.last.player.car));
            else browse('racing');
        } else sync('race', { carId: c.id }, () => browse('racing'));
        return;
    }
    if (cmd === 'results') browse('results', state.last.player.car);
    else if (['market', 'inspect', 'custom', 'tune', 'race', 'garage'].includes(cmd)) browse(cmd);
});
dialog.addEventListener('change', (e) => {
    if (e.target.id === 'ck-entry') {
        focusCar = e.target.value;
        render();
        dialog.querySelector('#ck-entry').focus();
    }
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
for (const id of ['garageBtn', 'garageResultsBtn', 'stripBtn'])
    document.getElementById(id).addEventListener('click', openGarage);
document.getElementById('spotterRecap').addEventListener('click', e => {
    const button = e.target.closest('[data-market-year]');
    if (button) openGarage({currentTarget: button});
});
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
