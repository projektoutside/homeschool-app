import {
  series,
  modes,
  levels,
  rules,
  levelOf,
  productFor,
} from './catalog.mjs';
import { productKey } from './products.mjs';
import { refreshPhotos, uploadPhoto, removePhoto } from './print-binder.mjs';
import { sets, setById, photoIds, defaultSet } from './library.mjs';
import { currentQuestion } from './math.mjs';
import {
  start,
  answer,
  advance,
  openPack,
  openProduct,
  claimQuest,
  fresh,
  migrate,
} from './progress.mjs';
import { transaction } from './store.mjs';
import {
  hud,
  navigation,
  screen,
  albumGrid,
  btn,
  inspectExtra,
} from './ui.mjs';
import { cue, configure, unlock } from './audio.mjs';
const $ = (id) => document.getElementById(id),
  main = $('main'),
  dialog = $('dialog');
let state,
  busy = false,
  noticeTimer,
  openingTimer,
  paceTimer,
  advanceTimer,
  hostPaused = false,
  confirmAction;
const u = {
  page: 'home',
  mode: 'add',
  depth: 0,
  style: 'learn',

  pace: 120,
  stage: null,
  selecting: false,
};
const channel =
  typeof BroadcastChannel === 'function'
    ? new BroadcastChannel('booster-math-changes')
    : null;
function notify(text) {
  clearTimeout(noticeTimer);
  $('notice').textContent = text;
  noticeTimer = setTimeout(() => ($('notice').textContent = ''), 3200);
}
function route(page) {
  u.page = page;
  main.scrollTop = 0;
  draw();
  main.focus({ preventScroll: true });
}
function resume() {
  route(state.reveal ? 'reveal' : state.session ? 'round' : 'home');
}
function scheduleAdvance() {
  clearTimeout(advanceTimer);
  const r = state?.session;
  if (
    u.page !== 'round' ||
    !state.settings.autoAdvance ||
    r?.feedback !== 'correct' ||
    hostPaused ||
    document.hidden ||
    dialog.open
  )
    return;
  advanceTimer = setTimeout(() => {
    if (busy) scheduleAdvance();
    else run('advance/' + r.seed);
  }, 1250);
}
function draw() {
  if (
    (u.page === 'round' && !state.session) ||
    (u.page === 'reveal' && !state.reveal)
  )
    u.page = 'home';
  const root = $('shell');
  root.dataset.page = u.page;
  root.dataset.motion = state.settings.motion;
  root.dataset.quality = state.settings.quality;
  root.dataset.holo = state.settings.holo;
  root.dataset.contrast = state.settings.contrast;
  $('hud').innerHTML = hud(state);
  $('nav').innerHTML = navigation(u.page, state);
  main.innerHTML = screen(state, u);
  configure(state.settings);
  scheduleAdvance();
  clearInterval(paceTimer);
  if (u.page === 'round' && state.session?.style === 'timed') {
    const label = main.querySelector('.round-head small'),
      r = state.session;
    const update = () => {
      const left = Math.max(
        0,
        r.pace - Math.floor((Date.now() - r.started) / 1000),
      );
      label.textContent = left
        ? 'Pace goal · ' +
          Math.floor(left / 60) +
          ':' +
          String(left % 60).padStart(2, '0')
        : 'Keep going at your pace';
    };
    update();
    paceTimer = setInterval(update, 1000);
  }
}
async function sync() {
  const data = await transaction();
  state = data.state;
  draw();
  if (data.recovered)
    notify(
      'Recovered a new profile. The unreadable save was kept on this device.',
    );
}
let pendingSave = Promise.resolve();
function change(edit) {
  const result = pendingSave.then(() => persist(edit));
  pendingSave = result.catch(() => {});
  return result;
}
async function persist(edit) {
  const oldBadge = state.badges.length,
    oldLevel = levelOf(state.xp);
  const r = await transaction(edit, state.revision);
  state = r.state;
  if (r.conflict) {
    resume();
    notify('Progress changed in another tab. Your latest round is ready.');
    throw Error('conflict');
  }
  channel?.postMessage('updated');
  if (levelOf(state.xp) > oldLevel) {
    cue('level');
    notify('Level ' + levelOf(state.xp) + ' reached!');
  } else if (state.badges.length > oldBadge) {
    cue('badge');
    notify('Achievement earned · +15 XP');
  }
  return r.result;
}
channel?.addEventListener('message', () => {
  if (!busy) sync().catch(() => notify('Could not refresh progress.'));
});
function modal(html, confirm) {
  confirmAction = confirm;
  $('dialog-body').innerHTML =
    html + (confirm ? btn('Confirm', 'confirm', 'gold wide') : '');
  dialog.showModal();
}
function begin(style, mode = 'add') {
  if (state.reveal) return resume();
  const proceed = () => {
    Object.assign(u, {
      style,
      mode,
      stage: null,
      selecting: false,
      depth: state.settings.difficulty,
    });
    route('modes');
  };
  if (state.session) {
    modal(
      '<h2>Start a different round?</h2><p>Your earned XP and cards are saved. This will end the current round.</p>',
      async () => {
        await change((s) => {
          s.session = null;
        });
        proceed();
      },
    );
    return;
  }
  proceed();
}
async function launch() {
  await change((s) => start(s, { ...u, pack: s.selected }));
  resume();
}
async function takePack(id) {
  await change((s) => openPack(s, id, Math.random, photoIds));
  resume();
}
function resetAlbum() {
  Object.assign(u, {
    archive: false,
    albumPage: 0,
    search: '',
    ownedOnly: false,
    favs: false,
    duplicates: false,
    filters: false,
  });
}
async function chooseSet(id) {
  if (!sets.some((set) => set.id === id)) return;
  await change((s) => {
    s.selected = id;
  });
  resetAlbum();
  draw();
}
function cleanHelp() {
  Object.assign(u, {
    hint: false,
    model: false,
    solution: false,
    combine: false,
  });
}
const pages = [
  'home',
  'products',
  'prints',
  'collection',
  'map',
  'quests',
  'profile',
  'dashboard',
  'achievements',
  'settings',
  'challenges',
];
async function act(action, button) {
  const [key, arg] = action.split('/');
  const n = Number(arg);
  if (key === 'count') {
    button.setAttribute(
      'aria-pressed',
      button.getAttribute('aria-pressed') !== 'true',
    );
    return;
  }
  if (key === 'confirm') {
    const fn = confirmAction;
    dialog.close();
    await fn?.();
    return;
  }
  if (pages.includes(key)) {
    if (key === 'prints') {
      u.photo = null;
      u.photoSet = null;
    }
    route(key);
    return;
  }
  switch (key) {
    case 'archive': {
      const show = !u.archive;
      resetAlbum();
      u.archive = show;
      route('collection');
      break;
    }
    case 'set-photos':
      u.photo = null;
      u.photoSet = state.selected;
      route('prints');
      break;
    case 'cover': {
      if (
        arg !== 'pack:' + state.selected &&
        arg !== 'sleeve:' + state.selected &&
        (!productFor(u.product) ||
          arg !== productKey(productFor(u.product), state.selected))
      )
        break;
      const exists = photoIds.has(arg);
      modal(
        '<h2>' +
          (arg.startsWith('pack:')
            ? 'Pack art'
            : arg.startsWith('sleeve:')
              ? 'Card sleeve'
              : 'Box photo') +
          '</h2><p>Use your own JPG, PNG or WebP up to 12 MB. Photos stay in this browser, separate from save files.</p><label>' +
          (exists ? 'Replace photo' : 'Add photo') +
          '<input id="cover-file" type="file" accept="image/jpeg,image/png,image/webp"></label><p role="status"></p>' +
          (exists ? btn('Remove photo', 'remove-cover/' + arg, 'wide') : ''),
      );
      $('cover-file').onchange = async (e) => {
        const [file] = e.target.files;
        if (!file) return;
        const status = dialog.querySelector('[role=status]');
        e.target.disabled = true;
        try {
          await uploadPhoto(arg, file);
          if (dialog.contains(status)) dialog.close();
          draw();
        } catch {
          status.textContent =
            'Could not save. Check the file type and free space.';
          e.target.disabled = false;
          e.target.value = '';
        }
      };
      break;
    }
    case 'remove-cover':
      dialog.close();
      modal(
        '<h2>Remove this photo?</h2><p>Your source file stays untouched.</p>',
        async () => {
          await removePhoto(arg);
          draw();
        },
      );
      break;
    case 'photo':
      u.photoSet = null;
      u.photo = u.card;
      route('prints');
      break;
    case 'album-page':
      u.albumPage = n;
      route('collection');
      break;
    case 'saved-pack':
      await chooseSet(state.packs.find((p) => p.id !== state.selected).id);
      break;
    case 'play':
      if (state.session || state.reveal) resume();
      else begin('learn');
      break;
    case 'resume':
      resume();
      break;
    case 'practice':
      begin('practice');
      break;
    case 'weak': {
      if (state.session || state.reveal) {
        begin('practice');
        break;
      }
      u.style = 'practice';
      u.stage = null;
      cleanHelp();
      u.mode = Object.keys(modes).sort((a, b) => {
        const score = (id) => {
          const v = state.stats[id];
          return v.attempts ? v.first / v.attempts : -1;
        };
        return score(a) - score(b);
      })[0];
      route('difficulty');
      break;
    }
    case 'challenge':
      begin(arg, arg === 'mix' ? 'mixed' : 'add');
      if (arg === 'mix' && !state.session && !state.reveal) route('difficulty');
      break;
    case 'mode':
      u.mode = arg;
      route('difficulty');
      break;
    case 'depth':
      u.depth = n;
      if (u.style === 'practice') {
        await launch();
      } else {
        u.selecting = true;
        route('packs');
      }
      break;
    case 'product':
      if (productFor(arg)) {
        u.product = arg;
        route('product');
      }
      break;
    case 'extra':
      modal(inspectExtra(state, u.product, n));
      break;
    case 'open-product':
      await change((s) => openProduct(s, arg, Math.random, photoIds));
      resume();
      break;
    case 'packs':
      u.selecting = false;
      route('packs');
      break;
    case 'prev-pack':
    case 'next-pack': {
      const list = sets.filter(
        (set) => set.lang === setById[state.selected].lang,
      );
      const index = list.findIndex((set) => set.id === state.selected);
      await chooseSet(
        list[
          (index + (key === 'prev-pack' ? -1 : 1) + list.length) % list.length
        ].id,
      );
      break;
    }
    case 'earn':
      begin('learn');
      break;
    case 'start':
      cleanHelp();
      await launch();
      break;
    case 'odds':
      modal(
        '<h2>Inside each pack</h2><p>Round packs have five cards. Collector Shelf packs have ten. Each pack starts with a missing card if possible. Your photos come first among eligible cards. The other slots use numbered sleeves. With Photos only on, packs use just the photos in the set and can repeat if there are too few. Sets with no photos use sleeves.</p><p>Complete a set for 100 XP. These are game rules, separate from printed booster odds. All packs are earned by learning.</p>',
      );
      break;
    case 'answer': {
      const r = state.session;
      if (!r || r.seed !== Number(button.dataset.seed)) break;
      const q = currentQuestion(r);
      const correct = await change((s) => answer(s, q.seed, q.options[n]));
      cue(correct ? 'correct' : 'retry');
      draw();
      (
        main.querySelector(
          correct ? '[data-act^="advance/"]' : '.answer:enabled',
        ) || main
      ).focus({ preventScroll: true });
      break;
    }
    case 'advance': {
      if (
        u.page !== 'round' ||
        state.session?.seed !== n ||
        state.session.feedback !== 'correct'
      )
        break;
      const reward = await change((s) =>
        s.session?.seed === n ? advance(s) : undefined,
      );
      cleanHelp();
      if (reward) {
        u.reward = reward;
        cue('badge');
        route('unlocked');
      } else route('round');
      break;
    }
    case 'hint':
    case 'model':
    case 'combine':
    case 'solution':
      u[key] = !u[key];
      draw();
      if (u[key]) main.lastElementChild?.scrollIntoView({ block: 'nearest' });
      break;
    case 'bank-open':
      await takePack(state.selected);
      break;
    case 'reward-open':
      await takePack(u.reward.pack);
      break;
    case 'tear': {
      if (!state.reveal || state.reveal.phase !== 'opening' || openingTimer)
        break;
      cue('foil');
      main.querySelector('.opening')?.classList.add('torn');
      openingTimer = setTimeout(
        () => {
          openingTimer = null;
          if (u.page === 'reveal' && state.reveal?.phase === 'opening')
            run('finish-tear');
        },
        matchMedia('(prefers-reduced-motion: reduce)').matches ||
          state.settings.motion === 'reduced'
          ? 0
          : 620,
      );
      break;
    }
    case 'finish-tear':
      await change((s) => {
        if (s.reveal?.phase === 'opening') s.reveal.phase = 'reveal';
      });
      draw();
      break;
    case 'flip':
      await change((s) => {
        if (s.reveal?.phase === 'reveal') s.reveal.flipped = true;
      });
      cue(state.reveal.items[state.reveal.index].isNew ? 'rare' : 'flip');
      draw();
      break;
    case 'next-card':
      await change((s) => {
        const v = s.reveal;
        if (!v?.flipped) return;
        if (v.index === v.items.length - 1) v.phase = 'results';
        else {
          v.index++;
          v.flipped = false;
        }
      });
      draw();
      break;
    case 'all':
      await change((s) => {
        if (s.reveal) s.reveal.phase = 'results';
      });
      draw();
      break;
    case 'results-product':
    case 'results-album':
    case 'results-play':
    case 'another':
      if (key === 'results-product') u.product = state.reveal.product;
      await change((s) => {
        if (s.reveal?.phase === 'results') {
          if (key === 'results-album') {
            resetAlbum();
            if (s.reveal.pack === 'archive') u.archive = true;
            else s.selected = s.reveal.pack;
          }
          s.reveal = null;
        }
      });
      if (key === 'results-product') route('product');
      else if (key === 'another') await takePack(state.packs[0].id);
      else if (key === 'results-play') {
        if (state.session) resume();
        else begin('learn');
      } else route('collection');
      break;
    case 'card':
      u.card = arg;
      u.zoom = false;
      route('detail');
      break;
    case 'zoom':
      u.zoom = !u.zoom;
      draw();
      break;
    case 'favorite':
      await change((s) => {
        if (s.owned[u.card])
          s.favorites = s.favorites.includes(u.card)
            ? s.favorites.filter((id) => id !== u.card)
            : [...s.favorites, u.card];
      });
      draw();
      break;
    case 'stage': {
      if (state.session || state.reveal) {
        resume();
        break;
      }
      const i = Math.floor(n / 3);
      Object.assign(u, {
        style: 'adventure',
        stage: n,
        mode: series[i].mode,
        depth: Math.min(4, Math.floor(n / 4)),
      });
      cleanHelp();
      await launch();
      break;
    }
    case 'claim':
      await change((s) => claimQuest(s, arg));
      cue('badge');
      draw();
      break;
    case 'avatar':
      await change((s) => {
        s.avatar = n;
      });
      draw();
      break;
    case 'name': {
      const value = $('nickname').value.trim().slice(0, 24);
      if (!value) {
        notify('Enter a display name.');
        break;
      }
      await change((s) => {
        s.name = value;
      });
      draw();
      notify('Name saved');
      break;
    }
    case 'export': {
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(state, null, 2)], {
          type: 'application/json',
        }),
      );
      const a = document.createElement('a');
      a.href = url;
      a.download = 'booster-math-save.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      break;
    }
    case 'import':
      $('import').click();
      break;
    case 'reset':
      modal(
        '<h2>Reset this player?</h2><p>This clears cards, packs and learning progress on this device.</p>',
        async () => {
          await change((s) =>
            Object.assign(s, fresh(), { revision: s.revision }),
          );
          resetAlbum();
          route('home');
        },
      );
      break;
    case 'exit':
      if (window.parent !== window)
        window.parent.postMessage(
          {
            type: 'LAHS_GAME_EXIT_TO_HOME',
            source: 'booster-math',
            gameId: 'booster-math',
            tab: 'games',
          },
          location.origin,
        );
      break;
  }
}
async function run(action, button) {
  if (busy) return;
  busy = true;
  $('shell').setAttribute('aria-busy', 'true');
  try {
    const key = action.split('/')[0];
    if (key !== 'advance' && key !== 'finish-tear') unlock();
    if (
      !['answer', 'flip', 'tear', 'claim', 'advance', 'finish-tear'].includes(
        key,
      )
    )
      cue('tap');
    await act(action, button);
  } catch (e) {
    if (e.message !== 'conflict')
      notify('Action could not be saved. Please retry.');
  } finally {
    busy = false;
    $('shell').setAttribute('aria-busy', 'false');
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b && !b.disabled) run(b.dataset.act, b);
});
document.addEventListener('input', (e) => {
  if (e.target.dataset.field === 'search') {
    u.search = e.target.value;
    u.albumPage = 0;
    $('grid').innerHTML = albumGrid(state, u);
  }
});
document.addEventListener('change', async (e) => {
  const el = e.target,
    id = el.dataset.field;
  if (el.id === 'import') {
    try {
      const file = el.files[0];
      if (!file) return;
      if (file.size > 8e6) throw Error('Save file is too large.');
      const imported = migrate(JSON.parse(await file.text()));
      modal(
        '<h2>Import this player?</h2><p>This replaces the current local profile with the selected save.</p>',
        async () => {
          await change((s) =>
            Object.assign(s, imported, { revision: s.revision }),
          );
          resume();
          notify('Save imported');
        },
      );
    } catch {
      notify('Choose a valid Booster Math save file.');
    } finally {
      el.value = '';
    }
    return;
  }
  if (!id) return;
  const value = el.type === 'checkbox' ? el.checked : el.value;
  if (Object.hasOwn(state.settings, id)) {
    try {
      await change((s) => {
        s.settings[id] = ['sound', 'music', 'difficulty'].includes(id)
          ? Number(value)
          : value;
      });
      configure(state.settings);
      draw();
      main
        .querySelector('[data-field="' + id + '"]')
        ?.focus({ preventScroll: true });
    } catch {
      draw();
    }
    return;
  }
  if (['language', 'selected', 'binder'].includes(id)) {
    try {
      await chooseSet(
        id === 'language'
          ? value === 'en'
            ? defaultSet
            : sets.find((set) => set.lang === value).id
          : value,
      );
      main
        .querySelector('[data-field="' + id + '"]')
        ?.focus({ preventScroll: true });
    } catch {
      draw();
    }
    return;
  }
  if (id === 'pace') u.pace = Number(value);
  else if (id !== 'search') {
    u[id] = value;
    u.albumPage = 0;
    u.filters = true;
    if ($('grid')) $('grid').innerHTML = albumGrid(state, u);
  }
});
let gesture;
main.addEventListener('dragstart', (e) => {
  if (e.target.closest('[data-swipe]')) e.preventDefault();
});
main.addEventListener('pointerdown', (e) => {
  const zone = e.target.closest('[data-swipe]');
  if (zone)
    gesture = {
      x: e.clientX,
      y: e.clientY,
      id: e.pointerId,
      kind: zone.dataset.swipe,
      zone,
    };
});
main.addEventListener('pointercancel', () => {
  gesture = null;
});
main.addEventListener('pointerup', (e) => {
  if (!gesture || gesture.id !== e.pointerId) return;
  const { kind, x, y, zone } = gesture;
  gesture = null;
  if (
    Math.abs(e.clientX - x) < 35 ||
    Math.abs(e.clientX - x) < Math.abs(e.clientY - y)
  )
    return;
  if (
    kind === 'tear' &&
    y > zone.querySelector('.pack').getBoundingClientRect().top + 65
  )
    return;
  // A swipe may synthesize a click on the same card.
  zone.addEventListener('click', (ev) => ev.stopPropagation(), {
    once: true,
    capture: true,
    signal: AbortSignal.timeout(300),
  });
  run(
    kind === 'packs'
      ? e.clientX < x
        ? 'next-pack'
        : 'prev-pack'
      : kind === 'tear'
        ? 'tear'
        : state.reveal?.flipped
          ? 'next-card'
          : 'flip',
  );
});
main.addEventListener('pointermove', (e) => {
  const el = e.target.closest('[data-tilt],.pack,.display-card');
  if (
    !el ||
    state.settings.motion === 'reduced' ||
    (state.settings.motion === 'system' &&
      matchMedia('(prefers-reduced-motion: reduce)').matches) ||
    state.settings.quality === 'light'
  )
    return;
  const r = el.getBoundingClientRect();
  el.style.setProperty(
    '--shine-y',
    Math.round(((e.clientY - r.top) / r.height) * 100) + '%',
  );
  el.style.setProperty(
    '--pitch',
    6 - ((e.clientY - r.top) / r.height) * 12 + 'deg',
  );
  el.style.setProperty(
    '--shine',
    Math.round(((e.clientX - r.left) / r.width) * 100) + '%',
  );
  el.style.setProperty(
    '--tilt',
    ((e.clientX - r.left) / r.width) * 12 - 6 + 'deg',
  );
});
document.addEventListener('visibilitychange', () => {
  document.body.classList.toggle('asleep', document.hidden);
  if (state) scheduleAdvance();
});
window.addEventListener('message', (e) => {
  if (
    window.parent === window ||
    e.source !== window.parent ||
    e.origin !== location.origin ||
    e.data?.type !== 'LAHS_HOST_LIFECYCLE'
  )
    return;
  hostPaused = e.data.phase !== 'resume';
  if (state) scheduleAdvance();
});
dialog.addEventListener('close', () => {
  if (state) scheduleAdvance();
});
try {
  await refreshPhotos().catch(() =>
    notify('Photos unavailable. Showing numbered sleeves.'),
  );
  await sync();
  if (state.reveal || state.session) resume();
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol))
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .catch(() => {});
} catch {
  main.textContent =
    'Your browser could not open local storage. Allow site storage and reload to play.';
}
