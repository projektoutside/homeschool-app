import { vehicle } from './vehicle.mjs';
import { finishAt } from './model.mjs';

export function position(lane, car, now, start) {
    const duration = lane.et / 1000,
        t = Math.min(duration, Math.max(0, (now - start - lane.rt) / 1000));
    if (t === duration) return { feet: 1320, speed: Math.round(lane.trap), time: duration };
    const sixty = (car.sixty * duration) / car.et,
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
        stats = scene.querySelector('[data-live]'),
        progress = scene.querySelector('progress'),
        sky = scene.querySelector('.ck-distance'),
        wall = scene.querySelector('.ck-wall'),
        road = scene.querySelector('.ck-road');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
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
                scale: width / 26,
                nose: (width * nose) / 1200,
                ground: node.offsetTop + (width * 495) / 1200,
            };
        };
        layout = {
            startX: scene.clientWidth * 0.72,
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
        lastLabel = '',
        lastHud = 0;
    const car = catalog.cars.find((c) => c.id === r.player.car),
        rival = catalog.cars.find((c) => c.id === r.rival.car);
    function tick() {
        if (closed || document.hidden) return;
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
                        : 'Quarter mile';
        if (cue !== lastLabel) {
            lastLabel = cue;
            status.textContent = cue;
            const phase = { 3: 'amber-1', 2: 'amber-2', 1: 'amber-3', GO: 'go', 'Quarter mile': 'go' }[cue];
            lights.dataset.phase = phase || 'staged';
            lights.querySelector('.ck-lamp').src = './garage/art/tree-' + (phase || 'staged') + '.webp';
        }
        if (!reduced.matches) {
            const camera = Math.max(0, p.feet - 3 * (1 - Math.exp(-p.feet / 18)));
            const project = (feet, lane) => layout.startX + (feet - camera) * lane.scale;
            const rollout = (lane) =>
                ((Math.max(0, clock - lane.rt - lane.et) / 1000) * lane.trap * 5280) / 3600;
            near.style.left = far.style.left = '0';
            near.style.transform =
                'translateX(' + (project(p.feet + rollout(r.player), layout.near) - layout.near.nose) + 'px)';
            far.style.transform =
                'translateX(' + (project(q.feet + rollout(r.rival), layout.far) - layout.far.nose) + 'px)';
            if (camera > 1270) {
                const x1 = project(1320, layout.far),
                    x2 = project(1320, layout.near);
                const y1 = layout.far.ground,
                    y2 = layout.near.ground;
                finishLine.style.clipPath = `polygon(${x1}px ${y1 - 7}px,${x1 + 9}px ${y1 - 7}px,${x2 + 12}px ${y2 + 8}px,${x2}px ${y2 + 8}px)`;
                finishLine.hidden = false;
            } else finishLine.hidden = true;
            sky.style.backgroundPositionX = -(p.feet * 0.07) + 'px';
            wall.style.backgroundPositionX = -(p.feet * 1.4) + 'px';
            road.style.backgroundPositionX = -(p.feet * 4.8) + 'px';
            lights.style.transform = 'translateX(' + -p.feet * 4.8 + 'px)';
            for (let i = 0; i < wheels.length; i++)
                wheels[i].style.transform = 'rotate(' + (((i < 2 ? q.feet : p.feet) * 48) % 360) + 'deg)';
        }
        if (now - lastHud > 65) {
            const gear =
                car.id === 'prius'
                    ? 'e-CVT'
                    : car.engine === 'Electric' || car.id === 'regera'
                      ? 'Direct drive'
                      : 'Gear ' + Math.min(7, 1 + Math.floor(p.speed / 23));
            stats.textContent = p.time.toFixed(2) + ' s   ·   ' + p.speed + ' mph   ·   ' + gear;
            progress.value = p.feet;
            scene.querySelector('[data-feet]').textContent = Math.round(p.feet) + ' / 1,320 ft';
            lastHud = now;
        }
        if (now >= finishAt(r) + 80) {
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
