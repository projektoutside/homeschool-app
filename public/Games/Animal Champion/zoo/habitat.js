// Heights are measured from the top of each illustrated habitat.
const placements = {
  beaver: [77, 17], raccoon: [67, 15], skunk: [83, 13], moose: [72, 25], woodpecker: [33, 10],
  puffin: [23, 12], 'sea-otter': [46, 16], lobster: [86, 13], seahorse: [69, 9], walrus: [61, 22],
  swan: [53, 18], heron: [64, 19], shoebill: [78, 21], kingfisher: [32, 10], dragonfly: [45, 8],
  butterfly: [40, 9], bee: [50, 7], ladybug: [82, 7], saiga: [73, 20], 'secretary-bird': [64, 21],
};
const airborne = new Set(['puffin', 'woodpecker', 'kingfisher', 'dragonfly', 'butterfly', 'bee']);
const aquatic = new Set(['sea-otter', 'swan', 'walrus', 'seahorse']);
export const HABITATS = ['Woodland', 'Coast', 'Wetlands', 'Grassland'];
export const habitatBonus = (count) => count === 5 ? 20 : count >= 3 ? 8 : 0;
export function attendance(residents) {
  return residents.reduce((sum, item) => sum + item.visitors, 0)
    + HABITATS.reduce((sum, name) => sum + habitatBonus(residents.filter(item => item.habitat === name).length), 0);
}

export class Habitat {
  constructor(stage, animals, visitors, onMeet, paused) {
    this.stage = stage;
    this.paused = paused;
    this.elapsed = 0;
    this.last = null;
    this.actors = animals.map((animal, i) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'zoo-creature';
      node.setAttribute('aria-label', 'Meet ' + animal.name);
      const sprite = document.createElement('span');
      sprite.style.backgroundImage = 'url("zoo/art/' + animal.id + '.webp")';
      node.append(sprite);
      stage.append(node);
      const [height, size] = placements[animal.id];
      node.style.setProperty('--size', size + '%');
      node.style.zIndex = String(Math.round(height));
      const x = animals.length === 1 ? 47 : 16 + i * 68 / (animals.length - 1);
      const actor = { animal, node, sprite, x, height, goal: x < 50 ? 78 : 23, phase: i * 1.7, time: 0,
        speed: airborne.has(animal.id) ? 7 : aquatic.has(animal.id) ? 3.5 : 4, rest: 0, react: 0, face: 1 };
      node.onpointerenter = e => { actor.hovered = e.pointerType === 'mouse'; };
      node.onpointerleave = () => { actor.hovered = false; };
      node.onfocus = () => { actor.focused = node.matches(':focus-visible'); };
      node.onblur = () => { actor.focused = false; };
      node.onclick = () => {
        actor.react = 1.2;
        actor.rest = 0;
        actor.goal = actor.x > 48 ? actor.x - 10 : actor.x + 10;
        onMeet(animal);
      };
      return actor;
    });
    this.boardwalk = document.createElement('div');
    this.boardwalk.className = 'zoo-boardwalk';
    this.boardwalk.ariaHidden = 'true';
    const groups = Math.min(14, Math.ceil(Math.sqrt(visitors) * 0.75));
    for (let i = 0; i < groups; i++) {
      const guest = document.createElement('i');
      const duration = 22 + i % 4;
      guest.style.setProperty('--delay', (-duration * (i + 0.45) / groups) + 's');
      guest.style.setProperty('--duration', duration + 's');
      this.boardwalk.append(guest);
    }
    stage.append(this.boardwalk);
    stage.onclick = (event) => {
      if (event.target === stage) {
        const box = stage.getBoundingClientRect();
        this.call((event.clientX - box.left) * 100 / box.width);
      }
    };
    this.tick = this.tick.bind(this);
    this.draw(0);
    this.setPaused(paused);
  }

  call(position = 50) {
    this.marker?.remove();
    const marker = document.createElement('span');
    marker.className = 'gather-marker';
    marker.style.left = Math.max(14, Math.min(86, position)) + '%';
    marker.ariaHidden = 'true';
    this.stage.append(marker);
    this.marker = marker;
    this.actors.forEach((actor, i) => {
      actor.goal = Math.max(14, Math.min(86, position + (i - (this.actors.length - 1) / 2) * 8));
      actor.rest = 0;
      actor.react = 2;
      if (this.paused) actor.x = actor.goal;
    });
    if (this.paused) this.draw(0);
  }

  setPaused(value) {
    this.paused = value;
    this.stage.dataset.paused = String(value);
    cancelAnimationFrame(this.frame);
    this.last = null;
    if (!value) this.frame = requestAnimationFrame(this.tick);
  }

  tick(now) {
    const dt = this.last == null ? 0 : Math.min((now - this.last) / 1000, 0.08);
    this.last = now;
    this.draw(dt);
    this.frame = requestAnimationFrame(this.tick);
  }

  draw(dt) {
    this.elapsed += dt;
    this.actors.forEach(actor => {
      const { animal, node, sprite } = actor;
      actor.react = Math.max(0, actor.react - dt);
      actor.rest = Math.max(0, actor.rest - dt);
      const distance = actor.goal - actor.x;
      if (Math.abs(distance) < 0.3 && !actor.rest) {
        actor.goal = actor.x < 50 ? 60 + Math.random() * 23 : 17 + Math.random() * 23;
        actor.rest = 1 + Math.random() * 2;
      }
      if (!actor.rest && !actor.hovered && !actor.focused) {
        actor.face = actor.goal >= actor.x ? 1 : -1;
        actor.x += actor.face * Math.min(Math.abs(actor.goal - actor.x), dt * actor.speed * (actor.react ? 2.8 : 1));
      }
      const flying = airborne.has(animal.id);
      if (flying || !actor.rest) actor.time += dt * (actor.react ? 10 : flying ? 7 : 4.5);
      const drift = flying ? Math.sin(this.elapsed * 1.9 + actor.phase) * 4 :
        aquatic.has(animal.id) ? Math.sin(this.elapsed * 1.1 + actor.phase) * 1.3 : 0;
      node.style.left = actor.x + '%';
      node.style.top = (actor.height + drift) + '%';
      sprite.style.transform = 'scaleX(' + actor.face + ')';
      sprite.style.backgroundPositionX = (Math.floor(actor.time) % 4 * 100 / 3) + '%';
    });
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.stage.onclick = null;
  }
}
