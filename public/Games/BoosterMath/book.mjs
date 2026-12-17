// Keep the same window while the old and new sheets move past the spine.
export async function turnPage(grid, html, settings) {
  const current = grid.querySelector('.book-leaf');
  const template = document.createElement('template');
  template.innerHTML = html;
  const next = template.content.querySelector('.book-leaf');
  if (!current || !next) {
    grid.replaceChildren(template.content);
    return;
  }
  const stage = current.parentElement;
  const from = Number(current.dataset.index);
  const to = Number(next.dataset.index);
  const direction = Math.sign(to - from);
  const pager = grid.querySelector('.album-pages');
  const focused = grid.contains(document.activeElement);
  const controls = template.content.querySelector('.album-pages');
  pager.replaceWith(controls);
  if (focused) {
    const target = controls.querySelector(direction > 0 ? '.page-next' : '.page-back');
    (target.disabled ? controls.querySelector('button:enabled') : target)?.focus({ preventScroll: true });
  }

  const reduce = settings.motion === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !current.animate || !direction) {
    current.replaceWith(next);
    return;
  }
  current.inert = true;
  next.inert = true;
  stage.append(next);
  const flip = Math.min(from, to) % 2 === 1 && settings.quality !== 'light';
  stage.dataset.turn = flip ? 'flip' : 'slide';
  const motion = { duration: flip ? 680 : 420, easing: 'cubic-bezier(.42,0,.2,1)', fill: 'both' };
  const across = sign => 'translateX(' + sign * 100 + '%)';
  const layers = [];
  const behind = leaf => {
    const layer = leaf.querySelector('template').content.firstElementChild.cloneNode(true);
    layers.push(layer);
    stage.prepend(layer);
    return layer;
  };
  // During a turn the camera follows the hinge to the opposite edge.
  // The reverse face takes over edge-on, so the card text never mirrors.
  const fold = (sign, incoming) => {
    const frame = (offset, degrees, shade) => ({
      offset: incoming ? 1 - offset : offset,
      transform: 'translateX(' + sign * 100 * offset + '%) rotateY(' + -sign * degrees + 'deg)',
      filter: 'brightness(' + shade + ')',
      opacity: offset >= .5 ? 0 : 1,
    });
    const frames = [frame(0, 0, 1), frame(.28, 43, .87), frame(.49, 88, .55), frame(.5, 90, .48), frame(1, 90, .48)];
    return incoming ? frames.reverse() : frames;
  };
  const animations = flip ? [
    behind(current).animate({ transform: [across(-direction), across(0)] }, motion),
    behind(next).animate({ transform: [across(0), across(direction)] }, motion),
    current.animate(fold(direction, false), motion),
    next.animate(fold(-direction, true), motion),
  ] : [
    current.animate({ transform: [across(0), across(-direction)] }, motion),
    next.animate({ transform: [across(direction), across(0)] }, motion),
  ];
  try {
    await Promise.allSettled(animations.map(a => a.finished));
  } finally {
    current.remove();
    for (const layer of layers) layer.remove();
    next.inert = false;
    for (const a of animations) a.cancel();
    delete stage.dataset.turn;
  }
}

export function animatePlacement(main, move, settings) {
  if (settings.motion === 'reduced' || settings.quality === 'light' ||
      matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cells = main.querySelectorAll('.book-leaf .album > *');
  const target = cells[move.target % cells.length];
  if (!target?.animate) return;
  const source = Math.floor(move.source / cells.length) === Math.floor(move.target / cells.length)
    ? cells[move.source % cells.length] : null;
  const land = (cell, start) => {
    const card = cell.querySelector('.book-art');
    const from = start?.getBoundingClientRect();
    const to = cell.getBoundingClientRect();
    const offset = from ? `translate(${from.x - to.x}px,${from.y - to.y}px)` : 'translateY(-8px)';
    card.animate([
      { transform:offset + ' scale(.92)' },
      { transform:'scale(1.04)', offset:.8 },
      { transform:'none' },
    ], { duration:320, easing:'cubic-bezier(.22,.7,.28,1)' });
    card.closest('.album-card').classList.add('landed');
  };
  land(target, source);
  if (source && move.swapped) land(source, target);
}

export function bindPageGestures(main, dialog) {
  const step = forward => main.querySelector(forward ? '.page-next' : '.page-back')?.click();
  let drag;
  let swiped = false;
  // A fast horizontal flick can otherwise make Chrome swallow the next tap.
  const preventFling = e => {
    if (drag && swiped && e.touches.length === 1 && e.cancelable) e.preventDefault();
  };
  main.addEventListener('dragstart', e => {
    if (e.target.closest('.book-window')) e.preventDefault();
  });
  main.addEventListener('pointerdown', e => {
    const stage = e.target.closest('.book-window');
    swiped = false;
    drag = stage && e.isPrimary && e.button === 0 && !stage.dataset.turn
      ? { stage, x: e.clientX, y: e.clientY, id: e.pointerId } : null;
    if (drag && e.pointerType === 'touch')
      stage.addEventListener('touchmove', preventFling, { passive: false });
  });
  main.addEventListener('pointermove', e => {
    if (!drag || e.pointerId !== drag.id || swiped) return;
    const dx = Math.abs(e.clientX - drag.x);
    if (dx > 10 && dx > Math.abs(e.clientY - drag.y)) {
      swiped = true;
      drag.stage.setPointerCapture(e.pointerId);
    }
  });
  main.addEventListener('pointercancel', () => { drag = null; });
  main.addEventListener('pointerup', e => {
    if (!drag || e.pointerId !== drag.id) return;
    const { stage, x, y } = drag;
    drag = null;
    const dx = e.clientX - x;
    if (!stage.isConnected || Math.abs(dx) < 34 || Math.abs(dx) < 1.25 * Math.abs(e.clientY - y)) return;
    swiped = true;
    step(dx > 0);
  });
  main.addEventListener('click', e => {
    // Ignore the browser's synthetic tap after a drag, including at either end.
    if (swiped && e.detail && e.target.closest('.book-window')) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
  document.addEventListener('keydown', e => {
    if (dialog.open || e.altKey || e.metaKey || e.ctrlKey || e.repeat ||
        e.target.closest('input,select,textarea,[contenteditable]') || !main.querySelector('.book-window')) return;
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    step(e.key === 'ArrowRight');
  });
}
