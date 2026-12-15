import {
  series,
  cards,
  cardById,
  levels,
  modes,
  levelOf,
  rarities,
  challenges,
  rules,
  products,
  productFor,
  packAt,
} from './catalog.mjs';
import { productArt } from './products.mjs';
import { badges, quests } from './progress.mjs';
import { currentQuestion } from './math.mjs';
import {
  icon,
  cardFace,
  packImage,
  setStrip,
  setCards,
  showcase,
  featured,
  revealTrack,
} from './collectibles.mjs';
export const escapeText = (v) =>
  String(v).replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ],
  );
export const btn = (label, action, style = '', extra = '') =>
  `<button type="button" data-act="${action}" class="${style}" ${extra}>${label}</button>`;
const heading = (title, kicker = '', sub = '') =>
  `<div class="heading">${kicker ? '<small>' + kicker + '</small>' : ''}<h1>${title}</h1>${sub ? '<p>' + sub + '</p>' : ''}</div>`;
const progress = (a, b, label) =>
  `<progress aria-label="${label}" value="${Math.min(a, b)}" max="${b}"></progress>`;
const row = (left, right = '') =>
  `<div class="row"><span>${left}</span><strong>${right}</strong></div>`;
const options = (values, selected) =>
  values
    .map(
      ([value, name]) =>
        `<option value="${escapeText(value)}" ${String(value) === String(selected) ? 'selected' : ''}>${escapeText(name)}</option>`,
    )
    .join('');
const select = (title, id, entries, current) =>
  `<label>${title}<select data-field="${id}">${options(entries, current)}</select></label>`;
const unique = (s) => Object.keys(s.owned).length;
const avatar = (i) => series[i].id + '-5';
const mastery = (s, k) => s.stats[k].solved;
export function hud(s) {
  return (
    btn(
      `<img src="art/${avatar(s.avatar)}.webp" alt=""><span><b>${escapeText(s.name)}</b><small>Level ${levelOf(s.xp)} · ${s.xp % 100}/100 XP</small>${progress(s.xp % 100, 100, 'Level progress')}</span>`,
      'profile',
      'player',
    ) +
    `<span class="currency" aria-label="${s.streak} answer streak">${icon('streak')} ${s.streak}</span><span class="currency gem" aria-label="${s.gems} gems">${icon('gem')} ${s.gems}</span>` +
    btn(icon('settings'), 'settings', 'gear', 'aria-label="Settings"')
  );
}
export function navigation(page, s) {
  if (page === 'prints') page = 'collection';
  if (page === 'products' || page === 'product') page = 'packs';
  return [
    ['home', 'Home'],
    ['packs', 'Packs'],
    ['collection', 'My Cards'],
    ['map', 'Map'],
    ['quests', 'Quests'],
  ]
    .map(([id, name]) =>
      btn(
        `${icon(id)}${name}${id === 'packs' && s.packs.length ? '<span class="ready">' + s.packs.length + '</span>' : ''}`,
        id,
        page === id ? 'active' : '',
        page === id ? 'aria-current="page"' : '',
      ),
    )
    .join('');
}
function tile(label, action, icon, tail = '', style = '') {
  return btn(
    `<b aria-hidden="true">${icon}</b><span>${label}${tail ? '<small>' + tail + '</small>' : ''}</span>`,
    action,
    'tile ' + style,
  );
}
function entry(s, u) {
  const active = s.reveal
    ? 'Resume opening'
    : s.session
      ? 'Resume round'
      : 'Play';
  return `<div class="home-scene">
    <div class="home-art">${showcase(s)}
      ${btn(icon('collection') + ' My Cards <strong>' + unique(s) + ' / ' + cards.length + '</strong>', 'collection', 'binder-link')}
    </div>
    <div class="home-controls">
      <small class="eyebrow">${icon('cosmic')} Elemental Series ${icon('cosmic')}</small>
      <h1 class="logo">Booster <i>Math</i></h1>
      <p>${s.reveal ? 'Your cards are ready to reveal.' : s.session ? 'Pick up where you left off.' : 'Solve five. Open a pack. Collect all 36.'}</p>
      ${btn(icon('play') + active, 'play', 'gold play')}
      ${tile('Practice', 'practice', icon('practice'))}
      ${tile('Challenges', 'challenges', icon('quests'))}
    </div></div>`;
}
function modeScreen(s, u) {
  return (
    heading(
      u.style === 'practice' ? 'Practice studio' : 'Choose your math',
      u.style === 'practice' ? 'Unlimited practice' : 'Learning arena',
    ) +
    `<div class="tiles">${Object.entries(modes)
      .map(([id, [label, icon, color]]) =>
        btn(
          `<b style="color:${color}">${icon}</b><span>${label}<small>${mastery(s, id)} solved</small></span>`,
          'mode/' + id,
          'tile',
        ),
      )
      .join('')}</div>` +
    (u.style === 'practice'
      ? btn('Practice my weakest skill', 'weak', 'wide')
      : '')
  );
}
function difficulty(s, u) {
  return (
    heading('Choose difficulty', modes[u.mode][0]) +
    `<div class="stack">${levels.map((name, i) => btn(`<span>${name}</span><small>${['Small numbers', 'Build fluency', 'Larger numbers', 'Complex problems', 'Advanced problems'][i]}</small>`, 'depth/' + i, 'choice ' + (i === s.settings.difficulty ? 'chosen' : ''))).join('')}</div>`
  );
}
const readyProducts = (s) =>
  products.filter(
    (p) => s.solved >= p.unlock && (s.productOpens[p.id] ?? 0) < p.count,
  );
function shelfLink(s) {
  const ready = readyProducts(s).length;
  return btn(
    icon('packs') +
      ' Collector Shelf <strong>' +
      (ready ? ready + ' ready' : products.length + ' items') +
      '</strong>',
    'products',
    'shelf-link',
  );
}
function productShelf(s) {
  const next = products.find((p) => p.unlock > s.solved);
  return `<div class="shelf-header"><div><small>${s.solved} solved · ${readyProducts(s).length} ready</small><h1>Collector Shelf</h1></div>${btn('‹ Packs', 'packs')}</div>
 ${next ? `<div class="next-unlock">${next.unlock - s.solved} more to unlock ${next.name}${progress(s.solved, next.unlock, 'Next product')}</div>` : '<p>All 11 rewards unlocked!</p>'}
 <div class="product-grid">${products
   .map((p, i) => {
     const opened = s.productOpens[p.id] ?? 0,
       locked = s.solved < p.unlock;
     const status = locked
       ? 'Solve ' + p.unlock
       : opened === p.count
         ? 'Collected'
         : opened
           ? p.count - opened + ' left'
           : 'Ready!';
     return btn(
       `<span>${String(i + 1).padStart(2, '0')} · ${p.tier}</span>${productArt(p)}<b>${p.name}</b><small>${status}</small>`,
       'product/' + p.id,
       'product-tile ' + (locked ? 'locked' : ''),
       `style="--accent:${p.color}"`,
     );
   })
   .join('')}</div>`;
}
function keepsake(p, kind) {
  const id = p.sets[0],
    art = id + (kind === 'Promo' ? '-4' : '-5');
  if (kind === 'Coin') return icon(id);
  if (kind === 'Dice') return '⚄';
  return `<img alt="" src="art/${art}.webp">`;
}
export function inspectExtra(s, id, n) {
  const p = productFor(id),
    kind = p?.extras[n];
  if (!kind) return '';
  return `<small>${p.name} · ${s.productOpens[id] ? 'Collected' : 'Preview'}</small><h2>${kind}${['Jumbo', 'Promo'].includes(kind) ? ' card' : ''}</h2><div class="inspect-extra"><span class="souvenir ${kind}">${keepsake(p, kind)}</span></div>`;
}
function productDetail(s, id) {
  const p = productFor(id),
    opened = s.productOpens[id] ?? 0;
  const locked = s.solved < p.unlock,
    empty = opened === p.count;
  const index = products.indexOf(p);
  const set = series.find((x) => x.id === packAt(p, opened));
  const contents =
    p.count === 1
      ? '1 pack · 10 cards'
      : id === 'case'
        ? '6 boxes · 216 packs · 10 cards per pack'
        : p.count + ' packs · 10 cards each';
  return `<div class="product-view" style="--accent:${p.color}">
 <div class="shelf-header">${btn('‹ Shelf', 'products')}<small>${p.tier} · ${index + 1} / ${products.length}</small></div>
 <div class="product-stage" data-tilt>${btn('‹', 'product/' + products.at(index - 1).id, 'arrow', 'aria-label="Previous item"')}${productArt(p)}${btn('›', 'product/' + products[(index + 1) % products.length].id, 'arrow', 'aria-label="Next item"')}</div>
 <section><h1>${p.name}</h1><p>${id === 'tin' ? 'Mini Tin · ' : id === 'display' ? 'Booster Display · ' : ''}${contents}</p>
 ${p.extras.length ? `<div class="souvenirs"><small>${opened ? 'Your keepsakes' : 'Keepsakes with the first pack'}</small><div>${p.extras.map((kind, n) => btn(`<span class="souvenir ${kind}">${keepsake(p, kind)}</span>${kind}`, 'extra/' + n)).join('')}</div></div>` : ''}
 ${
   locked
     ? `<b>${s.solved} / ${p.unlock} questions solved</b>${progress(s.solved, p.unlock, 'Unlock progress')}`
     : empty
       ? '<b>All cards saved to My Cards!</b>'
       : `<b>${set.name} · Pack ${opened + 1} of ${p.count}</b>${progress(opened, p.count, 'Opened packs')}`
 }
 ${s.reveal ? btn('Resume opening', 'resume', 'gold wide') : locked ? btn(s.session ? 'Resume round' : 'Play to unlock', 'play', 'gold wide') : empty ? btn('My Cards', 'collection', 'gold wide') : btn(opened ? 'Open next pack' : p.count > 1 ? 'Open first pack' : 'Open pack', 'open-product/' + id, 'gold wide')}
 </section></div>`;
}
function packsScreen(s, u) {
  const set = series[u.pack],
    bank = s.packs.filter((p) => p.id === set.id).length;
  const neighbors = [-1, 1].map(
    (n) => series[(u.pack + n + series.length) % series.length],
  );
  return (
    heading(set.name, 'Elemental boosters · ' + (u.pack + 1) + ' / 6') +
    `<div class="carousel scene-art" data-series="${set.id}" data-swipe="packs"><div class="side-packs" aria-hidden="true">${neighbors.map((p) => packImage(p)).join('')}</div>${btn('‹', 'prev-pack', 'arrow', 'aria-label="Previous series"')}${packImage(set)}${btn('›', 'next-pack', 'arrow', 'aria-label="Next series"')}</div><div class="panel">${setStrip(set, s)}${row('Earned packs', bank)}${s.solved < set.unlock ? '<p>Unlock after ' + set.unlock + ' solved questions · ' + s.solved + ' so far.</p>' : '<p>5 cards per pack. ' + (setCards(set).every((c) => s.owned[c.id]) ? 'Set complete!' : 'One new card guaranteed.') + '</p>'}</div>` +
    (s.reveal
      ? btn('Resume opening', 'resume', 'gold wide')
      : bank
        ? btn('Open earned pack', 'bank-open', 'gold wide')
        : '') +
    btn(
      s.session
        ? 'Resume round'
        : u.selecting
          ? 'Start round'
          : 'Earn this pack',
      s.session ? 'resume' : u.selecting ? 'start' : 'earn',
      bank ? 'wide' : 'gold wide',
      s.solved < set.unlock ? 'disabled' : '',
    ) +
    '<div class="pack-actions">' +
    shelfLink(s) +
    btn('Pack odds', 'odds', 'link') +
    '</div>'
  );
}
function crystals(q, combined = false) {
  if (q.kind === 'fraction') {
    const total = q.model.at(-1),
      lit = q.model.slice(0, -1).reduce((a, b) => a + b, 0);
    return `<div class="crystals" aria-label="${lit} of ${total} equal parts shaded">${Array.from({ length: total }, (_, i) => btn('◆', 'count', 'crystal ' + (i < lit ? '' : 'empty'), 'aria-label="Piece ' + (i + 1) + ' ' + (i < lit ? 'shaded' : 'unshaded') + '" aria-pressed="false"')).join('')}</div>`;
  }
  const canGroup = ['add', 'sub', 'mul', 'div'].includes(q.kind);
  const groups =
    combined && canGroup
      ? [q.kind === 'div' ? q.model.length * q.model[0] : Number(q.answer)]
      : q.kind === 'sub'
        ? [q.model[0]]
        : q.model;
  const regroup = canGroup
    ? btn(
        combined
          ? 'Show original groups'
          : q.kind === 'sub'
            ? 'Take away crossed pieces'
            : 'Combine groups',
        'combine',
        'wide',
      )
    : '';
  if (
    ['multi', 'pattern', 'missing'].includes(q.kind) ||
    groups.reduce((a, b) => a + b, 0) > 30
  ) {
    let blocks = groups.map((n) => String(n));
    if (q.kind === 'missing') blocks = [q.model[0], '+', '□', '=', q.model[1]];
    if (q.kind === 'sub') blocks = [q.model[0], '−', -q.model[1]];
    if (q.kind === 'add') blocks = [q.model[0], '+', q.model[1]];
    if (q.kind === 'multi')
      blocks = ['(' + q.model[0] + ' × ' + q.model[1] + ')', '+', q.model[2]];
    if (q.kind === 'pattern') blocks = [...groups, '?'];
    if (combined && canGroup) blocks = groups;
    return (
      '<div class="count-groups">' +
      blocks
        .map((n) => '<strong class="model-block">' + n + '</strong>')
        .join('') +
      '</div><p>' +
      q.hint +
      '</p>' +
      regroup
    );
  }
  return (
    '<div class="count-groups">' +
    groups
      .map(
        (n, j) =>
          `<div class="crystals" aria-label="Group ${j + 1}">${n === 0 ? '0' : Array.from({ length: n }, (_, i) => btn('◆', 'count', 'crystal ' + (!combined && q.kind === 'sub' && i >= n + q.model[1] ? 'removed' : ''), 'aria-label="Count piece ' + (i + 1) + '" aria-pressed="false"')).join('')}</div>`,
      )
      .join('') +
    '</div>' +
    regroup
  );
}
function round(s, u) {
  const r = s.session,
    q = currentQuestion(r),
    set = series.find((x) => x.id === r.pack),
    ok = r.feedback === 'correct',
    retry = r.feedback === 'retry';
  return `<div class="round-head"><small>${modes[r.mode][0]} · ${levels[r.depth]}</small><b>${r.style === 'practice' ? 'Practice' : 'Pack charge'} · ${r.done}/${r.goal}</b>${progress(r.done, r.goal, 'Round progress')}</div>
    <div class="round-art scene-art" data-series="${set.id}">${r.style === 'practice' ? cardFace(featured(series[s.avatar]), true) : packImage(set)}</div><section class="equation"><small>${ok ? 'Correct · +10 XP' : retry ? 'Try another way' : r.style === 'timed' ? 'Pace goal · ' + r.pace + ' seconds' : 'Math challenge'}</small><h1>${q.expression}${q.expression.includes('?') || q.kind === 'missing' ? '' : ' = ?'}</h1></section>
    ${q.kind === 'fraction' && r.depth === 0 ? crystals(q) : ''}
    ${
      ok
        ? `<div class="panel success" role="status"><b>${q.answer} is correct</b><p>${q.explanation}</p></div>${s.settings.autoAdvance ? '' : btn(r.done === r.goal ? 'Finish round' : 'Next question', 'advance/' + q.seed, 'gold wide')}`
        : `<div class="answers">${q.options.map((v, i) => btn(v, 'answer/' + i, 'answer', 'data-seed="' + q.seed + '"' + (r.tried?.includes(v) ? ' disabled' : ''))).join('')}</div>${retry ? '<div class="panel" role="status"><b>Try another answer</b><p>' + q.hint + '</p>' + (u.solution ? '<p>' + q.explanation + '</p>' : btn('Show solution', 'solution', 'link')) + '</div>' : ''}`
    }
    <div class="duo">${s.settings.hints ? btn('Hint', 'hint', 'link') : ''}${btn('Visual model', 'model', 'link')}</div>${u.hint ? '<p class="panel">' + q.hint + '</p>' : ''}${u.model ? '<div class="panel">' + crystals(q, u.combine) + '</div>' : ''}`;
}
function unlocked(s, u) {
  const set = series.find((x) => x.id === u.reward?.pack) || series[0];
  const unlocked = readyProducts(s).find(
    (p) => p.unlock > s.solved - u.reward.goal && !s.productOpens[p.id],
  );
  return (
    heading(
      u.reward?.style === 'practice' ? 'Practice complete' : 'Booster unlocked',
      set.name,
    ) +
    `<div class="reward-art scene-art" data-series="${set.id}">${u.reward?.style === 'practice' ? cardFace(featured(series[s.avatar]), true) : packImage(set)}</div><div class="panel">${row('Questions solved', u.reward?.goal || 5)}${row('First try', u.reward?.first ?? 0)}${row('Round XP', (u.reward?.goal || 5) * rules.answerXP + (u.reward?.bonus || 0))}</div>` +
    (unlocked
      ? btn(
          icon('packs') + ' New · ' + unlocked.name,
          'product/' + unlocked.id,
          'shelf-link',
        )
      : '') +
    (u.reward?.style === 'practice'
      ? btn('Keep practicing', 'practice', 'gold wide')
      : btn('Open pack', 'reward-open', 'gold wide')) +
    btn(
      u.reward?.style === 'practice' ? 'Home' : 'Save for later',
      'home',
      'wide',
    )
  );
}
function reveal(s) {
  const v = s.reveal,
    product = productFor(v.product),
    set = series.find((x) => x.id === v.pack),
    item = v.items[v.index],
    c = cardById[item.id];
  if (v.phase === 'opening')
    return (
      heading(
        'Break the seal',
        set.name,
        product
          ? product.name +
              ' · ' +
              s.productOpens[v.product] +
              ' / ' +
              product.count
          : 'Swipe across the foil seam or tap below.',
      ) +
      `<div class="opening scene-art" data-series="${set.id}" data-swipe="tear">${packImage(set, 'tearable', product)}<div class="rising-back">${icon('cosmic')}</div></div>` +
      btn('Tear open', 'tear', 'gold wide') +
      btn('Skip to results', 'all', 'link')
    );
  if (v.phase === 'results')
    return (
      heading(
        'Pack results',
        set.name,
        v.items.length + ' cards saved to your album.',
      ) +
      `<div class="results" data-series="${set.id}">${v.items.map((i) => '<div>' + cardFace(cardById[i.id]) + '<small class="' + (i.isNew ? 'new' : '') + '">' + (i.isNew ? 'New!' : 'Duplicate') + '</small></div>').join('')}</div>${setStrip(set, s)}${product ? '' : row('Round XP', v.xp)}` +
      `<photo-bonus data-opened="${s.opened}" data-size="${v.items.length}"></photo-bonus>` +
      (product
        ? btn('Back to ' + product.name, 'results-product', 'wide')
        : '') +
      btn('My Cards', 'results-album', 'gold wide') +
      btn('Continue learning', 'results-play', 'wide') +
      (s.packs.length ? btn('Open another earned pack', 'another', 'wide') : '')
    );
  return (
    heading(
      v.flipped ? c.name : 'Card reveal',
      set.name + ' · ' + (v.index + 1) + ' / ' + v.items.length,
    ) +
    `${revealTrack(v)}<div data-series="${set.id}" class="reveal-stage ${v.flipped && c.rarity === 'Legendary' ? 'legendary' : ''}" data-swipe="flip">${btn(v.flipped ? cardFace(c, true) : `<div class="card-back"><span>${icon(set.id)}</span><b>Booster Math</b><small>${set.name}</small></div>`, v.flipped ? 'next-card' : 'flip', 'display-card', 'aria-label="' + (v.flipped ? 'Next card' : 'Flip card') + '"')}</div>` +
    (v.flipped
      ? `<p class="center pull">${item.isNew ? 'New discovery' : 'Duplicate'} · ${c.rarity}</p>`
      : '') +
    btn(
      v.flipped
        ? v.index === v.items.length - 1
          ? 'View results'
          : 'Next card'
        : 'Flip card',
      v.flipped ? 'next-card' : 'flip',
      'gold wide',
    ) +
    btn('Reveal all', 'all', 'link')
  );
}
export function albumGrid(s, u) {
  const filtered = cards.filter(
    (c) =>
      (!u.search || c.name.toLowerCase().includes(u.search.toLowerCase())) &&
      (!u.set || c.series === u.set) &&
      (!u.element || c.element === u.element) &&
      (!u.rarity || c.rarity === u.rarity) &&
      (!u.favs || s.favorites.includes(c.id)) &&
      (!u.ownedOnly || s.owned[c.id]),
  );
  if (u.sort === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name));
  if (u.sort === 'rarity')
    filtered.sort(
      (a, b) => rarities.indexOf(b.rarity) - rarities.indexOf(a.rarity),
    );
  return (
    filtered
      .map((c) =>
        btn(
          cardFace(c) +
            `<small>${s.favorites.includes(c.id) ? icon('star') : ''}${s.owned[c.id] ? 'Owned ×' + s.owned[c.id].count : 'Undiscovered'}</small>`,
          'card/' + c.id,
          'album-card ' + (s.owned[c.id] ? '' : 'unowned'),
        ),
      )
      .join('') || '<p>No matching cards.</p>'
  );
}
function collection(s, u) {
  return (
    heading(
      'My Cards',
      'Collector’s binder',
      unique(s) +
        ' / 36 discovered · ' +
        Math.round((unique(s) / 36) * 100) +
        '% · ' +
        Object.values(s.owned).reduce((n, c) => n + c.count, 0) +
        ' total',
    ) +
    btn(
      icon('collection') +
        '<span>Pokémon TCG catalog</span><strong>Browse ›</strong>',
      'prints',
      'shelf-link print-link',
    ) +
    `<div class="binder-index">${series.map((set) => btn(setStrip(set, s, true), 'shelf/' + set.id, '', 'title="' + set.name + '" aria-pressed="' + (u.set === set.id) + '"')).join('')}</div><div class="panel album-search"><label>Search creatures<input data-field="search" type="search" maxlength="50" value="${escapeText(u.search || '')}"></label><details ${u.filters ? 'open' : ''}><summary>Album filters</summary><div class="filters">${select('Series', 'set', [['', 'All series'], ...series.map((x) => [x.id, x.name])], u.set)}${select('Rarity', 'rarity', [['', 'All rarities'], ...rarities.map((x) => [x, x])], u.rarity)}${select('Element', 'element', [['', 'All elements'], ...series.map((x) => [x.element, x.element])], u.element)}${select(
      'Sort',
      'sort',
      [
        ['number', 'Card number'],
        ['name', 'Name'],
        ['rarity', 'Rarity'],
      ],
      u.sort,
    )}${check('Favorites', 'favs', u.favs)}${check('Owned only', 'ownedOnly', u.ownedOnly)}</div></details></div><div class="album" id="grid">${albumGrid(s, u)}</div>`
  );
}
const check = (name, id, value) =>
  `<label class="tick"><input type="checkbox" data-field="${id}" ${value ? 'checked' : ''}>${name}</label>`;
function detail(s, u) {
  const c = cardById[u.card],
    own = s.owned[c.id];
  return (
    heading(c.name, series.find((x) => x.id === c.series).name) +
    `<div class="detail-art ${u.zoom ? 'zoom' : ''}" data-series="${c.series}" data-tilt>${cardFace(c, true)}</div><div class="panel"><p>${c.description}</p>${row(own ? 'First collected' : 'Collection', own ? own.date : 'Undiscovered')}${row('Copies', own?.count || 0)}</div><div class="duo">${btn(u.zoom ? 'Zoom out' : 'Zoom in', 'zoom')}${btn(s.favorites.includes(c.id) ? 'Unfavorite' : 'Favorite', 'favorite', '', own ? '' : 'disabled')}</div>` +
    btn('Back to album', 'collection', 'wide')
  );
}
function map(s) {
  return (
    heading(
      'Adventure map',
      'Learning regions',
      s.stage + ' of 18 stages complete',
    ) +
    `<div class="trail">${series.map((set, i) => `<section class="region" data-series="${set.id}" style="--scene:url('art/${set.id}-5.webp')"><small>${icon(set.id)} Region ${i + 1}</small><h2>${set.region}</h2><div class="stages">${[0, 1, 2].map((n) => btn((i * 3 + n < s.stage ? '✓ ' : '') + 'Stage ' + (n + 1), 'stage/' + (i * 3 + n), '', i * 3 + n > s.stage ? 'disabled' : '')).join('')}</div></section>`).join('')}</div>`
  );
}
function questsView(s) {
  return (
    heading('Daily quests', 'Optional objectives', s.daily.date) +
    quests
      .map(
        ([id, label, goal]) =>
          `<div class="panel quest">${icon('quests')}${row(label, Math.min(s.daily[id], goal) + ' / ' + goal)}${progress(s.daily[id], goal, label)}${btn(s.daily.claimed.includes(id) ? 'Claimed' : 'Claim 15 XP + 3 gems', 'claim/' + id, 'wide', s.daily[id] < goal || s.daily.claimed.includes(id) ? 'disabled' : '')}</div>`,
      )
      .join('') +
    btn('Achievements', 'achievements', 'wide')
  );
}
function achievementView(s) {
  return (
    heading(
      'Achievements',
      'Milestones',
      s.badges.length + ' of ' + badges.length + ' earned',
    ) +
    badges
      .map(
        ([id, name]) =>
          `<div class="medal" data-earned="${s.badges.includes(id)}">${icon(s.badges.includes(id) ? 'star' : 'gem')} <span>${name}</span><small>${s.badges.includes(id) ? 'Earned' : 'Locked'}</small></div>`,
      )
      .join('')
  );
}
function dashboard(s) {
  const recent = s.history.slice(-10),
    prior = s.history.slice(-20, -10),
    rate = (a) =>
      a.length
        ? Math.round((a.filter((v) => v.first).length / a.length) * 100)
        : 0;
  return (
    heading('Learning dashboard', 'Player record') +
    `<div class="panel">${row('Correct submissions', s.solved)}${row('Answer attempts', s.attempts)}${row('Accuracy', s.attempts ? Math.round((s.solved / s.attempts) * 100) + '%' : '—')}${row('Latest first-try rate', recent.length ? rate(recent) + '%' : '—')}${row('Previous ten', prior.length ? rate(prior) + '%' : '—')}</div><div class="panel">${Object.entries(
      modes,
    )
      .map(
        ([id, [name]]) =>
          row(
            name,
            s.stats[id].first + ' / ' + s.stats[id].solved + ' first try',
          ) +
          progress(s.stats[id].first, Math.max(1, s.stats[id].solved), name),
      )
      .join('')}</div>` +
    btn('Practice my weakest skill', 'weak', 'gold wide') +
    btn('Achievements', 'achievements', 'wide')
  );
}
function profile(s) {
  return (
    heading('Player profile', 'Collector pass') +
    `<div class="panel"><label>Display name<input id="nickname" maxlength="24" value="${escapeText(s.name)}" autocomplete="off"></label>${btn('Save name', 'name', 'wide')}<h2>Avatar</h2><div class="avatars">${series.map((set, i) => btn('<img src="art/' + avatar(i) + '.webp" alt="' + set.names[5] + '">', 'avatar/' + i, i === s.avatar ? 'chosen' : '', 'aria-pressed="' + (i === s.avatar) + '"')).join('')}</div>${row('Level ' + levelOf(s.xp), s.xp + ' XP')}${row('Creatures discovered', unique(s))}${row('Questions solved', s.solved)}</div>` +
    btn('Learning dashboard', 'dashboard', 'gold wide') +
    btn('Achievements', 'achievements', 'wide')
  );
}
function settings(s) {
  const t = s.settings;
  return (
    heading('Settings', 'Play preferences') +
    `<div class="panel stack">${['music', 'sound'].map((k) => `<label>${k === 'music' ? 'Music volume' : 'Effects volume'}<input data-field="${k}" type="range" min="0" max="100" value="${t[k]}"></label>`).join('')}${select(
      'Preferred difficulty',
      'difficulty',
      levels.map((v, i) => [i, v]),
      t.difficulty,
    )}${select(
      'Motion',
      'motion',
      [
        ['system', 'Follow device'],
        ['reduced', 'Reduced motion'],
        ['full', 'Full motion'],
      ],
      t.motion,
    )}${select(
      'Animation quality',
      'quality',
      [
        ['full', 'Full'],
        ['light', 'Light'],
      ],
      t.quality,
    )}${check('Holographic lighting', 'holo', t.holo)}${check('Show hint button', 'hints', t.hints) + check('Automatically move to the next question', 'autoAdvance', t.autoAdvance)}${check('High contrast', 'contrast', t.contrast)}</div><div class="duo">${btn('Export save', 'export')}${btn('Import save', 'import')}</div>` +
    btn('Player profile', 'profile', 'wide') +
    btn('Reset progress', 'reset', 'link') +
    (window.parent !== window ? btn('Exit to Games', 'exit', 'wide') : '')
  );
}
export function screen(s, u) {
  switch (u.page) {
    case 'home':
      return entry(s, u);
    case 'modes':
      return modeScreen(s, u);
    case 'difficulty':
      return difficulty(s, u);
    case 'packs':
      return packsScreen(s, u);
    case 'products':
      return productShelf(s);
    case 'product':
      return productDetail(s, u.product);
    case 'round':
      return round(s, u);
    case 'unlocked':
      return unlocked(s, u);
    case 'reveal':
      return reveal(s);
    case 'prints':
      return '<print-binder></print-binder>';
    case 'collection':
      return collection(s, u);
    case 'detail':
      return detail(s, u);
    case 'map':
      return map(s);
    case 'quests':
      return questsView(s);
    case 'achievements':
      return achievementView(s);
    case 'dashboard':
      return dashboard(s);
    case 'profile':
      return profile(s);
    case 'settings':
      return settings(s);
    case 'challenges':
      return (
        heading(
          'Challenges',
          'Skill trials',
          'Personal best · ' + s.best + ' / 10 first try',
        ) +
        challenges
          .map(([id, name, desc]) =>
            tile(name, 'challenge/' + id, icon('quests'), desc),
          )
          .join('') +
        select(
          'Pace goal',
          'pace',
          [
            [60, '1 minute'],
            [120, '2 minutes'],
            [300, '5 minutes'],
          ],
          u.pace,
        )
      );
  }
}
