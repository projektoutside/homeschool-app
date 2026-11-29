
// Travel is in body lengths per second. Depth is a fraction of the illustrated terrain.
const profiles = {
  walk: {speed:.53, stride:.48, depth:[.64,.79], size:.29, response:'pauses and looks your way'},
  fly: {speed:.95, stride:.50, depth:[.20,.55], size:.19, response:'banks into a sweeping turn'},
  hover: {speed:.85, stride:.26, depth:[.27,.59], size:.14, response:'loops up and hovers nearby'},
  swim: {speed:.47, stride:.58, depth:[.59,.76], size:.28, response:'dives and rises again'},
  float: {speed:.45, stride:.56, depth:[.44,.54], size:.27, response:'paddles closer'},
  wade: {speed:.36, stride:.38, depth:[.63,.77], size:.28, response:'raises its head and takes a careful step'},
  crawl: {speed:.45, stride:.29, depth:[.77,.83], size:.18, response:'pauses and scuttles ahead'},
};
const types = {woodpecker:'fly', puffin:'fly', kingfisher:'fly', bee:'hover', dragonfly:'hover', butterfly:'hover',
  lobster:'crawl', ladybug:'crawl', seahorse:'swim', walrus:'swim', 'sea-otter':'float', swan:'float',
  shoebill:'wade', heron:'wade'};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const between = (start, end) => start + Math.random() * (end - start);
const lerp = (from, to, t) => from + (to - from) * t;

export class Habitat {
  constructor(stage, animals, visitors, onMeet, paused) {
    this.stage = stage;
    this.paused = paused;
    this.last = null;
    this.elapsed = 0;
    this.actors = animals.map((animal, index) => {
      const type = types[animal.id] ?? 'walk';
      const profile = profiles[type];
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'zoo-creature';
      const shared = animals.length > 1;
      node.setAttribute('aria-label', 'Meet ' + animal.name + (shared ? ' #' + animal.number : ''));
      const sprite = document.createElement('span');
      sprite.style.backgroundImage = 'url("zoo/art/' + animal.id + '.webp")';
      node.append(sprite);
      if (shared) {
        const tag = document.createElement('small');
        tag.className = 'resident-number';
        tag.textContent = '#' + animal.number;
        tag.setAttribute('aria-hidden','true');
        node.append(tag);
      }
      stage.append(node);
      const face = index % 2 ? -1 : 1;
      const actor = {animal, profile, type, node, sprite, x:face > 0 ? .22 : .78,
        goal:face > 0 ? .91 : .09, depth:lerp(...profile.depth, index / animals.length),
        targetDepth:between(...profile.depth), speed:0, phase:index * .37, face, rest:0, reaction:0};
      node.onclick = () => {
        this.aim(actor, actor.x < .5 ? actor.x + .21 : actor.x - .21);
        actor.reaction = 1.55;
        if (type === 'walk' || type === 'wade') actor.rest = .52;
        node.dataset.reacting = 'true';
        onMeet(animal, profile.response);
        this.draw(0);
      };
      return actor;
    });
    this.boardwalk = document.createElement('div');
    this.boardwalk.className = 'zoo-boardwalk';
    this.boardwalk.ariaHidden = 'true';
    this.setVisitors(visitors);
    stage.append(this.boardwalk);
    stage.onclick = (event) => {
      if (event.target === stage) {
        const box = stage.getBoundingClientRect();
        this.call((event.clientX - box.left) / box.width);
      }
    };

    this.resize = new ResizeObserver(() => this.measure());
    this.resize.observe(stage);
    this.tick = this.tick.bind(this);
    this.measure();
    this.setPaused(paused);
  }

  setVisitors(visitors) {
    const groups = Math.min(14, Math.ceil(Math.sqrt(visitors) * 0.75));
    while (this.boardwalk.childElementCount > groups) this.boardwalk.lastElementChild.remove();
    for (let i = this.boardwalk.childElementCount; i < groups; i++) {
      const guest = document.createElement('i');
      const duration = 22 + i % 4;
      guest.style.setProperty('--delay', (-duration * (i + 0.45) / groups) + 's');
      guest.style.setProperty('--duration', duration + 's');
      this.boardwalk.append(guest);
    }
  }

  measure() {
    this.width = this.stage.clientWidth;
    this.height = this.stage.clientHeight;
    const guest = this.boardwalk.firstElementChild;
    this.floor = this.height - this.boardwalk.offsetHeight - (guest?.offsetHeight ?? 0) - 4;
    const flies = actor => actor.type === 'fly' || actor.type === 'hover';
    const mixed = new Set(this.actors.map(a => a.animal.species)).size > 1;
    const fliers = this.actors.filter(flies);
    // A flying neighbor can cross above a walker without taking its tap target.
    const layers = mixed && fliers.length && fliers.length < this.actors.length
      ? [fliers, this.actors.filter(a => !flies(a))] : [this.actors];
    for (const actor of this.actors) {
      const layer = layers.find(group => group.includes(actor));
      const laneWidth = this.width / layer.length;
      const split = this.floor * .40;
      actor.ceiling = layers.length > 1 && !flies(actor) ? split : 0;
      actor.floor = layers.length > 1 && flies(actor) ? split : this.floor;
      const fraction = actor.animal.id === 'moose' ? .35 : actor.profile.size;
      actor.size = Math.max(1, Math.min(Math.max(45, this.width * fraction), this.height * .52, this.width * .38, this.floor - 8, 290));
      if (this.actors.length > 1) actor.size = Math.min(actor.size, Math.max(44, laneWidth * .56));
      actor.size = Math.min(actor.size, Math.max(1, (actor.floor - actor.ceiling - 4) / 1.25));
      actor.startX = laneWidth * layer.indexOf(actor) + actor.size / 2 + 8;
      actor.travel = Math.max(1, laneWidth - actor.size - 16);
      actor.node.style.width = actor.size + 'px';
    }
    this.draw(0);
  }

  aim(actor, x) {
    actor.goal = clamp(x, 0, 1);
    actor.targetDepth = between(...actor.profile.depth);
    actor.rest = 0;
  }

  call(position = .5, copyKey) {
    this.marker?.remove();
    const marker = document.createElement('span');
    marker.className = 'gather-marker';
    marker.ariaHidden = 'true';
    this.stage.append(marker);
    this.marker = marker;
    for (const actor of this.actors) {
      if (copyKey && actor.animal.key !== copyKey) continue;
      this.aim(actor, (position * this.width - actor.startX) / actor.travel);
      marker.style.left = (copyKey ? actor.startX + actor.goal * actor.travel : clamp(position * this.width, 8, this.width - 8)) + 'px';
      marker.style.top = Math.min(this.floor - 3, actor.targetDepth * this.height) + 'px';
      if (this.paused) actor.x = actor.goal;
    }
    this.draw(0);
  }

  setPaused(value) {
    this.paused = value;
    this.stage.dataset.paused = String(value);
    cancelAnimationFrame(this.frame);
    this.last = null;
    if (!value) this.frame = requestAnimationFrame(this.tick);
  }

  tick(now) {
    const dt = this.last == null ? 0 : Math.min((now - this.last) / 1000, .08);
    this.last = now;
    this.draw(dt);
    this.frame = requestAnimationFrame(this.tick);
  }

  draw(dt) {
    this.elapsed += dt;
    for (const a of this.actors) {
      const {profile, type, node, sprite, size} = a;
      const flying = type === 'fly' || type === 'hover';
      const swimming = type === 'swim' || type === 'float';
      const range = a.travel;
      const distance = (a.goal - a.x) * range;
      a.reaction = Math.max(0, a.reaction - dt);
      a.rest = Math.max(0, a.rest - dt);
      if (Math.abs(distance) < 1 && !a.rest && dt) {
        this.aim(a, a.x < .5 ? between(.60,.98) : between(.02,.40));
        a.rest = flying ? between(.10,.45) : between(.6,1.8);
      }
      const targetSpeed = a.rest ? 0 : Math.min(size * profile.speed * (a.reaction ? 1.55 : 1), Math.abs(distance) * 3 + 5);
      a.speed = lerp(a.speed, targetSpeed, 1 - Math.exp(-dt * 4));
      const step = Math.min(Math.abs(distance), a.speed * dt);
      if (step > 0 && !a.rest) {
        a.face = Math.sign(distance);
        a.x += a.face * step / range;
        a.phase += step / (size * profile.stride);
        a.depth = lerp(a.depth, a.targetDepth, 1 - Math.exp(-dt * .9));
      }
      if (flying) a.phase += dt * (type === 'hover' ? 2.8 : .45);
      else if (swimming) a.phase += dt * .23;
      const beat = Math.sin(a.phase * Math.PI * 2);
      const response = a.reaction ? Math.sin(Math.PI * (1 - a.reaction / 1.55)) : 0;
      let angle = 0, lift = 0;
      if (flying) {
        lift = (type === 'hover' ? .035 : .054) * Math.sin(this.elapsed * 1.6) - response * .17;
        angle = 6 * Math.cos(this.elapsed * 1.6) - response * 18;
      } else if (swimming) {
        lift = Math.sin(this.elapsed * 2) * .012 + response * (type === 'swim' ? .14 : .035);
        angle = beat * 2 + response * (type === 'swim' ? 14 : 5);
      } else {
        lift = -Math.abs(beat) * size / this.height * .022 - response * .018;
        angle = -response * 5;
      }
      const scale = .9 + .08 * (a.depth - profile.depth[0]) / Math.max(.01, profile.depth[1] - profile.depth[0]);
      // Include the rotated square's full footprint, the boardwalk, and visitors' heads.
      const half = size / 2;
      const radians = angle * Math.PI / 180;
      const extent = half * scale * (Math.abs(Math.cos(radians)) + Math.abs(Math.sin(radians)));
      const x = clamp(a.startX + a.x * range, extent + 2, this.width - extent - 2);
      const y = clamp((a.depth + lift) * this.height - (flying ? 0 : half * .52), a.ceiling + extent + 2, a.floor - extent);
      node.style.left = x + 'px';
      node.style.top = y + 'px';
      node.dataset.reacting = String(a.reaction > 0);
      sprite.style.transform = `scale(${scale * a.face},${scale}) rotate(${angle}deg)`;
      sprite.style.backgroundPositionX = ((Math.floor(a.phase * 4) % 4) * 100 / 3) + '%';
    }
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.resize.disconnect();
    this.stage.onclick = null;
  }
}
