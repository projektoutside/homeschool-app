import { vehicle } from './vehicle.mjs';
import { finishAt } from './model.mjs';

export function position(lane, car, now, start) {
    const duration = lane.et / 1000,
        t = Math.min(duration, Math.max(0, (now - start - lane.rt) / 1000));
    if (t === duration) return { feet: 1320, speed: Math.round(lane.trap), time: duration };
    const sixty = (car.sixty * duration * (lane.launchFactor ?? 1)) / car.et,
        launchSpeed = 60 * 0.44704,
        launchDistance = 0.5 * launchSpeed * sixty;
    if (t <= sixty)
        return {
            feet: (launchDistance * (t / sixty) ** 2) / 0.3048,
            speed: Math.round((60 * t) / sixty),
            time: t,
        };
    // Hermite interpolation meets the 60 mph split and finish trap with continuous velocity.
    const span = duration - sixty,
        u = (t - sixty) / span,
        dist = 402.336 - launchDistance;
    const a = span * launchSpeed,
        b = 3 * dist - 2 * a - span * lane.trap * 0.44704,
        c = dist - a - b;
    const metres = launchDistance + u * (a + u * (b + u * c));
    return {
        feet: metres / 0.3048,
        speed: Math.round((a + 2 * b * u + 3 * c * u * u) / span / 0.44704),
        time: t,
    };
}
// Beam times use the same distance curve as the animation, measured from rollout.
export function splitTimes(lane, car) {
    return [
        [60, '60 ft'],
        [330, '330 ft'],
        [660, '⅛ mile'],
        [1000, '1,000 ft'],
    ].map(([feet, label]) => {
        let lo = 0,
            hi = lane.et;
        for (let i = 0; i < 18; i++) {
            const mid = (lo + hi) / 2;
            if (position(lane, car, mid + lane.rt, 0).feet < feet) lo = mid;
            else hi = mid;
        }
        return { feet, label, ms: Math.round(hi) };
    });
}

function gearLabel(car, speed) {
    if (car.id === 'prius') return 'e-CVT';
    if (car.engine === 'Electric' || car.id === 'regera') return 'Direct drive';
    return 'Gear ' + Math.min(7, 1 + Math.floor(speed / 23));
}

export function animateRace(screen, r, catalog, rigs, clockOffset, onFinish) {
    const scene = screen.querySelector('.ck-track');
    const near = scene.querySelector('.ck-near'),
        far = scene.querySelector('.ck-far');
    for (const [anchor, lane] of [
        [near, r.player],
        [far, r.rival],
    ]) {
        const car = catalog.cars.find((c) => c.id === lane.car);
        anchor.append(vehicle(car, rigs[car.id], lane.build));
    }
    const lights = scene.querySelector('.ck-lights'),
        status = scene.querySelector('[data-cue]'),
        sky = scene.querySelector('.ck-distance'),
        wall = scene.querySelector('.ck-wall'),
        road = scene.querySelector('.ck-road');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const hud = (attr) => scene.querySelector('[data-' + attr + ']');
    const clockText = hud('clock'),
        feetText = hud('feet'),
        gapText = hud('gap'),
        splitText = hud('split');
    const channels = ['near', 'far'].map((key) => ({
        speed: hud('speed="' + key + '"'),
        gear: hud('gear="' + key + '"'),
        distance: hud('lane="' + key + '"'),
    }));
    const finishLine = document.createElement('div');
    finishLine.className = 'ck-finish-line';
    finishLine.hidden = true;
    scene.insertBefore(finishLine, lights);
    let layout;
    function measure() {
        const laneLayout = (node, lane) => {
            const width = node.offsetWidth;
            const rig = rigs[lane.car];
            const nose = lane.build.bumper ? Math.max(rig.nose, rig.splitter[0] + rig.splitter[2]) : rig.nose;
            return {
                width,
                scale: width / 26,
                nose: (width * nose) / 1200,
                ground: node.offsetTop + (width * 495) / 1200,
            };
        };
        layout = {
            width: scene.clientWidth,
            near: laneLayout(near, r.player),
            far: laneLayout(far, r.rival),
        };
    }
    const observer = new ResizeObserver(measure);
    observer.observe(scene);
    measure();
    const wheels = [...scene.querySelectorAll('.ck-rim')];
    let frame,
        timer,
        closed = false,
        finished = false,
        lastLabel = '',
        lastHud = 0;
    const car = catalog.cars.find((c) => c.id === r.player.car),
        rival = catalog.cars.find((c) => c.id === r.rival.car);
    const splits = splitTimes(r.player, car);
    const driver = catalog.drivers.find((d) => d.id === r.driver);
    const rivalName = r.ghost ? 'Your ghost' : driver?.name || 'Rival';
    const sign = document.createElement('div');
    sign.className = 'ck-beam-sign';
    sign.setAttribute('aria-hidden', 'true');
    scene.insertBefore(sign, far);
    const markers = [...splits, { feet: 1320, label: 'Finish' }];
    function tick() {
        if (closed || finished || document.hidden) return;
        const now = Date.now() + clockOffset,
            clock = now - r.start;
        const p = position(r.player, car, now, r.start),
            q = position(r.rival, rival, now, r.start);
        const cue =
            clock < -1500
                ? 'Staging'
                : clock < -1000
                  ? '3'
                  : clock < -500
                    ? '2'
                    : clock < 0
                      ? '1'
                      : clock < 750
                        ? 'GO'
                        : now >= finishAt(r)
                          ? 'Finish'
                          : 'Racing';
        if (cue !== lastLabel) {
            lastLabel = cue;
            status.textContent = cue;
            const phase = { 3: 'amber-1', 2: 'amber-2', 1: 'amber-3', GO: 'go', Racing: 'go', Finish: 'go' }[
                cue
            ];
            lights.dataset.phase = phase || 'staged';
            lights.querySelector('.ck-lamp').src = './garage/art/tree-' + (phase || 'staged') + '.webp';
        }
        if (!reduced.matches) {
            const rollout = (lane) =>
                ((Math.max(0, clock - lane.rt - lane.et) / 1000) * lane.trap * 5280) / 3600;
            const playerFeet = p.feet + rollout(r.player),
                rivalFeet = q.feet + rollout(r.rival);
            const camera = (playerFeet + rivalFeet) / 2;
            const nearOffset = (playerFeet - camera) * layout.near.scale - layout.near.nose;
            const farOffset = (rivalFeet - camera) * layout.far.scale - layout.far.nose;
            const left = Math.min(nearOffset, farOffset);
            const right = Math.max(nearOffset + layout.near.width, farOffset + layout.far.width);
            const margin = layout.width * 0.035;
            const zoom = Math.min(1, (layout.width - 2 * margin) / (right - left));
            const center = Math.max(
                margin - left * zoom,
                Math.min(layout.width * 0.69, layout.width - margin - right * zoom),
            );
            const project = (feet, lane) => center + (feet - camera) * lane.scale * zoom;
            const marker = markers.find((m) => m.feet >= camera - 55);
            const signX = marker ? project(marker.feet, layout.far) : -150;
            sign.hidden = !marker || signX < -130 || signX > layout.width;
            if (!sign.hidden) {
                if (sign.textContent !== marker.label) sign.textContent = marker.label;
                sign.style.transform = 'translateX(' + signX + 'px)';
            }
            near.style.left = far.style.left = '0';
            near.style.transform =
                'translateX(' +
                (project(playerFeet, layout.near) - layout.near.nose * zoom) +
                'px) scale(' +
                zoom +
                ')';
            far.style.transform =
                'translateX(' +
                (project(rivalFeet, layout.far) - layout.far.nose * zoom) +
                'px) scale(' +
                zoom +
                ')';
            if (Math.max(playerFeet, rivalFeet) > 1230) {
                const x1 = project(1320, layout.far),
                    x2 = project(1320, layout.near);
                const y1 = layout.far.ground,
                    y2 = layout.near.ground;
                finishLine.style.clipPath = `polygon(${x1}px ${y1 - 7}px,${x1 + 9}px ${y1 - 7}px,${x2 + 12}px ${y2 + 8}px,${x2}px ${y2 + 8}px)`;
                finishLine.hidden = false;
            } else finishLine.hidden = true;
            const roadTravel = camera * layout.near.scale * zoom;
            sky.style.backgroundPositionX = -roadTravel * 0.012 + 'px';
            wall.style.backgroundPositionX = -roadTravel * 0.22 + 'px';
            road.style.backgroundPositionX = -roadTravel * 0.8 + 'px';
            const startLineTravel = project(0, layout.far) - layout.width * 0.69;
            lights.style.transform = 'translateX(' + startLineTravel + 'px)';
            for (let i = 0; i < wheels.length; i++)
                wheels[i].style.transform = 'rotate(' + (((i < 2 ? q.feet : p.feet) * 48) % 360) + 'deg)';
        }
        if (now - lastHud > 65) {
            const beam = splits.filter((s) => p.feet >= s.feet).at(-1);
            const lead = p.feet - q.feet;
            const nearName = r.exhibitionDriver || 'You';
            const crossing = clock >= Math.min(r.player.rt + r.player.et, r.rival.rt + r.rival.et);
            gapText.textContent = crossing
                ? 'Finish line'
                : clock < 0
                  ? 'On the line'
                  : Math.abs(lead) < 1
                    ? 'Side by side'
                    : (lead > 0 ? nearName : rivalName) + ' +' + Math.round(Math.abs(lead)) + ' ft';
            splitText.textContent = beam
                ? beam.label + ' split · ' + (beam.ms / 1000).toFixed(3) + ' s'
                : clock > r.player.rt
                  ? 'Reaction · ' + (r.player.rt / 1000).toFixed(3) + ' s'
                  : driver?.style || 'Standing start';
            feetText.textContent = Math.round(p.feet) + ' / 1,320 ft';
            clockText.textContent = p.time.toFixed(3) + ' s';
            [p, q].forEach((pos, i) => {
                channels[i].speed.textContent = pos.speed;
                channels[i].distance.value = pos.feet;
                channels[i].gear.textContent = gearLabel(i ? rival : car, pos.speed);
            });
            lastHud = now;
        }
        if (now >= finishAt(r) + 650) {
            finished = true;
            onFinish();
            return;
        }
        if (reduced.matches) timer = setTimeout(tick, 115);
        else frame = requestAnimationFrame(tick);
    }
    function resume() {
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        if (!document.hidden) tick();
    }
    document.addEventListener('visibilitychange', resume);
    tick();
    return () => {
        closed = true;
        observer.disconnect();
        cancelAnimationFrame(frame);
        clearTimeout(timer);
        document.removeEventListener('visibilitychange', resume);
    };
}
