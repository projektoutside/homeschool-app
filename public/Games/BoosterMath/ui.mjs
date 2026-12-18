import {
  series,
  levels,
  modes,
  levelOf,
  challenges,
  rules,
  products,
  productFor,
  ballStyles,
  boosterTier,
  boosterTiers,
} from './catalog.mjs';
import { counterBall } from './counter-balls.mjs';
import { productArt, productKey, readyProducts, prizeArt } from './products.mjs';
import { levelsPerMap } from './run-rules.mjs';
import { deskLuck, offer, packChances, packPriceDate } from './luck.mjs';
import { packagingPreview } from './packaging.mjs';
import { albumSize, glyph } from './card-views.mjs';
import { deskHome } from './desk.mjs';
import { navArt } from './desk-art.mjs';
import { badges, quests, commonExtras, extraCopies, saleTiers, binderPages, pocketsPerPage, canRemovePage } from './progress.mjs';
import {weeklyView, bonusDesign} from './adventure-view.mjs';
import { cardBalances, cashText, marketLine } from './card-market.mjs';
import { finishFor, isShowcase } from './card-reveal.mjs';
import { currentQuestion } from './math.mjs';
import {
  icon,
  cardFace,
  packImage,
  setStrip,
  revealTrack,
  cardSourceText,
  rarityLabel,
} from './collectibles.mjs';
import {
  setById,
  cardById,
  sets,
  photoIds,
  escapeText,
  languages,
  normalize,
  collected,
  bundledAssets,
  bundledChoice,
} from './library.mjs';
import {
  cardMeta,
  setMeta,
  rarityInfo,
  variantText,
  printDescription,
  catalogStatus,
} from './tcgdex.mjs';
export { escapeText };
export const btn = (label, action, style = '', extra = '') =>
  `<button type="button" data-act="${action}" class="${style}" ${extra}>${label}</button>`;
export const flipButton = (back = false) =>
  btn('Flip', 'turn-card', 'turn-card', `aria-label="Flip card" aria-pressed="${back}"`);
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
const avatar = (i) =>
  '<i class="medallion" data-series="' +
  series[i].id +
  '">' +
  icon(series[i].id) +
  '</i>';
const mastery = (s, k) => s.stats[k].solved;
export function navigation(page, s) {
  if (page === 'prints' || page === 'my-binder') page = 'collection';
  if (page === 'products' || page === 'product') page = 'packs';
  return [
    ['home', 'Home'],
    ['packs', 'Packs'],
    ['collection', 'Binder'],
    ['map', 'Map'],
    ['quests', 'Quests'],
  ]
    .map(([id, name]) =>
      btn(
        `${navArt(id)}${name}${id === 'packs' && s.packs.length ? '<span class="ready">' + s.packs.length + '</span>' : ''}`,
        id === 'collection' ? 'my-binder' : id,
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
const subjects = new Map([
  ['math', 'Math'],
  ['ela', 'ELA'],
  ['science', 'Science'],
  ['social', 'Social Studies'],
]);

function campus(s) {
  const resume = s.session || (s.reveal && s.reveal.phase !== 'results') || s.journey.run;
  return `<section class="campus" aria-labelledby="campus-title">
    <h1 id="campus-title">Choose Your Gym</h1>
    <div class="campus-art">
      ${Array.from(subjects, ([id, label]) => btn(
        `<span class="campus-master" aria-hidden="true"></span><span class="campus-sign"><b>${label}</b></span>`,
        'subject/' + id,
        'campus-building',
        `data-subject="${id}"` + (id === 'math' && resume ? ' aria-description="Resume your game"' : ''),
      )).join('')}
    </div>
    ${btn(glyph('back') + 'Home', 'home', 'campus-home')}
  </section>`;
}

export function subjectPreview(id) {
  const name = subjects.get(id);
  if (!name) throw new Error('Unknown subject');
  return `<div class="campus-soon" data-subject="${id}">
    <div class="campus-portrait" aria-hidden="true"><span class="campus-master"></span></div>
    <strong>${name}</strong>
    <h2>Coming Soon!</h2>
  </div>`;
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
      : '<div class="desk-extras">' +
        btn(icon('practice') + ' Practice', 'practice') +
        btn(icon('quests') + ' Challenges', 'challenges') +
        '</div>')
  );
}
function difficulty(s, u) {
  return (
    heading('Choose difficulty', modes[u.mode][0]) +
    `<div class="stack">${levels.map((name, i) => btn(`<span>${name}</span><small>${['Small numbers', 'Build fluency', 'Larger numbers', 'Complex problems', 'Advanced problems'][i]}</small>`, 'depth/' + i, 'choice ' + (i === s.settings.difficulty ? 'chosen' : ''))).join('')}</div>`
  );
}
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
function packGallery(s, dex = false) {
  const title = dex
    ? `<div class="shelf-header"><div><h1>Pokédex</h1><p>Pick a pack to see its cards.</p></div>
        ${btn('All cards ›', 'browse-pack/all')}</div>`
    : `<div class="shelf-header"><div><h1>Card Packs</h1><p class="pack-wallet"><span>★ ${s.journey.points.toLocaleString('en-US')} points</span><span class="pack-cash">Cash ${cashText(s.journey.cashCents)}</span></p></div>${btn('‹ Shop', 'shop')}</div>
       <div class="pack-guide">${btn('Ball odds', 'pack-odds')}${btn('Collector shelf ›', 'show-shelf')}</div>`;
  const luck = deskLuck(s.journey.charms).total;
  const groups = boosterTiers.map(tier => {
    const odds = dex ? '' : ballStyles.filter(ball => tier.odds[ball.id]).map(ball =>
      `<span title="${ball.name}">${counterBall(ball.counter, 'packs-' + tier.name)}${packChances(ball,luck).find(t => t.name === tier.name).chance}%</span>`
    ).join('');
    const tiles = tier.sets.map(id => {
      const set = setById[id];
      const name = escapeText(set.name);
      const art = productArt(productFor('booster'), id) + '<b>' + name + '</b>';
      if (dex) {
        const have = collected(s, set);
        const total = set.cards.length;
        return btn(art + `<small>${have === total ? '✓ ' : ''}${have} / ${total}</small>`,
          'browse-pack/' + id, 'pack-option', `aria-label="${name} · ${have} of ${total} collected"`);
      }
      const item = offer(id);
      return btn(art + packPrice(item), 'preview-booster/' + id, 'pack-option',
        `aria-label="${name} · ${tier.name} · ${cashText(item.cashCents)} cash plus ${item.cost} points" aria-pressed="${s.selected === id}"`);
    });
    return `<section style="--accent:${tier.color}">
      <h2>${tier.name}${odds ? '<small>' + odds + '</small>' : ''}</h2>
      <div>${tiles.join('')}</div></section>`;
  });
  return title + `<div class="pack-gallery">${groups.join('')}</div>`;
}
export function packPrice(item) {
  return `<span class="pack-price"><span class="pack-cash">${cashText(item.cashCents)}</span><span>+ ★ ${item.cost.toLocaleString('en-US')}</span></span>`;
}

export function packCheckout(item, j, hasCards) {
  const cash = j.cashCents - item.cashCents;
  const points = j.points - item.cost;
  const tip = cash < 0
    ? hasCards ? 'Sell cards in Binder to earn green cash.' : 'Open a pack, then sell cards in Binder to earn cash.'
    : points < 0 ? 'Play math or claim quests for points.' : 'Only green cash and points are spent.';
  return inspectBooster(item.id) + `<div class="pack-checkout">
    <b>10 cards · Goes to Stash</b>
    <div class="pack-budget">
      <div class="pack-cash">Cash ${cashText(item.cashCents)}
        <small>${cashText(Math.abs(cash))} ${cash < 0 ? 'more needed' : 'left after'}</small></div>
      <div>★ ${item.cost.toLocaleString('en-US')} points
        <small>${Math.abs(points).toLocaleString('en-US')} ${points < 0 ? 'more needed' : 'left after'}</small></div>
    </div>
    <p>${tip}</p>
  </div>`;
}

export function inspectBooster(id) {
  const tier = boosterTier(id);
  return `<div class="package-viewer pack-preview">
    <h2>${escapeText(setById[id].name)}</h2>
    ${productArt(productFor('booster'), id, true)}
    <small>${tier.name} · US market · ${packPriceDate}</small>
  </div>`;
}
function productShelf(s, u) {
  if (u.shopShelf && !u.showShelf) return packGallery(s);
  const next = products.find((p) => p.unlock > s.solved);
  return `<div class="shelf-header"><div><small>${s.solved} solved · ${readyProducts(s).length} ready</small><h1>Collector Shelf</h1></div>${u.shopShelf ? btn('‹ Card Packs', 'show-boosters') : btn('‹ Packs', 'packs')}</div>
 ${next ? `<div class="next-unlock">${next.unlock - s.solved} more to unlock ${next.name}${progress(s.solved, next.unlock, 'Next product')}</div>` : '<p>All 11 rewards unlocked!</p>'}
 <div class="product-grid">${products
   .map((p) => {
     const tier = p.id === 'booster' && boosterTier(s.selected);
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
       `<span>${tier ? tier.name : p.tier}</span>${productArt(p, s.selected)}<b>${p.name}</b>
        <span class="pack-status"><span class="pack-count">${p.count} ${p.count === 1 ? 'pack' : 'packs'}</span><small>${status}</small></span>`,
       'product/' + p.id,
       'product-tile ' + (locked ? 'locked' : ''),
       `style="--accent:${tier ? tier.color : p.color}"`,
     );
   })
   .join('')}</div>`;
}
function cardBack(setId, style = 'card-back') {
  const id = 'sleeve:' + setId;
  const sleeve = photoIds.has(id)
    ? `<local-photo data-id="${escapeText(id)}" data-size="full" data-label="Card sleeve"></local-photo>`
    : '';
  return `<div class="${style}" aria-hidden="true">${sleeve}</div>`;
}
const extraSlots = {
  Promo: 'promo',
  Jumbo: 'jumbo',
  Dice: 'dice',
  Coin: 'coin',
  Playmat: 'playmat',
};
function extraPhoto(kind, setId) {
  const slot = extraSlots[kind];
  if (!slot) return '';
  const scoped = 'extra:' + slot + ':' + setId;
  return photoIds.has(scoped)
    ? scoped
    : photoIds.has('extra:' + slot)
      ? 'extra:' + slot
      : '';
}
function suppliedDesignCount(id) {
  return bundledAssets.get(id)?.length || 0;
}
function variantButton(id, label) {
  const count = suppliedDesignCount(id);
  if (count < 2) return '';
  const chosen = Math.min(bundledChoice.get(id) ?? 0, count - 1) + 1;
  return btn(label + ' ' + chosen + ' / ' + count, 'variant/' + id, 'link');
}
function keepsake(p, kind, setId) {
  const slot =
    kind === 'Sleeves'
      ? photoIds.has('sleeve:' + setId)
        ? 'sleeve:' + setId
        : ''
      : extraPhoto(kind, setId);
  if (slot)
    return `<local-photo data-id="${slot}" data-size="full" data-label="${kind}"></local-photo>`;
  return packagingPreview(kind);
}
export function inspectExtra(s, id, n) {
  const p = productFor(id),
    kind = p?.extras[n];
  if (!kind) return '';
  const slot =
    kind === 'Sleeves' ? 'sleeve:' + s.selected : extraPhoto(kind, s.selected);
  const source =
    slot && photoIds.has(slot)
      ? 'Your supplied photo'
      : 'Desk preview';
  return `<small>${p.name} · ${s.productOpens[id] ? 'Collected' : 'Preview'}</small><h2>${kind}${['Jumbo', 'Promo'].includes(kind) ? ' card' : ''}</h2><div class="inspect-extra"><span class="souvenir ${kind}">${keepsake(p, kind, s.selected)}</span></div><small class="extra-source">${source}</small>`;
}
function coverButton(id, label) {
  return btn(
    (photoIds.has(id) ? 'Change ' : 'Add ') + label,
    'cover/' + id,
    'link',
  );
}
export function inspectProduct(s, id) {
  const product = productFor(id);
  if (!product) return '';
  return `<div class="package-viewer" data-tilt>
    <h2>${product.name}</h2>
    ${productArt(product, s.selected, true)}
    <small>${escapeText(setById[s.selected].name)} · ${photoIds.has(productKey(product, s.selected)) ? 'Your photo' : 'Desk preview'}</small>
  </div>`;
}
function productDetail(s, id) {
  const p = productFor(id),
    opened = s.productOpens[id] ?? 0;
  const locked = s.solved < p.unlock,
    empty = opened === p.count;
  const index = products.indexOf(p);
  const tier = id === 'booster' && boosterTier(s.selected);
  const set = setById[s.selected];
  const contents =
    p.count === 1
      ? '1 pack · 10 cards'
      : id === 'case'
        ? '6 boxes · 216 packs · 10 cards per pack'
        : p.count + ' packs · 10 cards each';
  return `<div class="product-view" style="--accent:${tier ? tier.color : p.color}">
 <div class="shelf-header">${btn('‹ Shelf', 'products')}<small>${tier ? tier.name : p.tier} · ${index + 1} / ${products.length}</small></div>
 <div class="product-stage" data-tilt>
   ${btn('‹', 'product/' + products.at(index - 1).id, 'arrow', 'aria-label="Previous item"')}
   ${productArt(p, s.selected, true)}
   ${btn('<span aria-hidden="true">⤢</span>', 'inspect-product', 'package-zoom', 'aria-label="Enlarge product"')}
   ${btn('›', 'product/' + products[(index + 1) % products.length].id, 'arrow', 'aria-label="Next item"')}
 </div>
 <section><h1>${p.name}</h1><p>${contents}</p>
 <div class="photo-actions">
   <small class="art-source">${photoIds.has(productKey(p, s.selected)) ? 'Your supplied packaging image' : 'Desk preview · ' + escapeText(set.name)}</small>
   ${coverButton(productKey(p, s.selected), id === 'booster' ? 'pack art' : 'photo')}
   ${variantButton(productKey(p, s.selected), 'Packaging design')}
 </div>
 ${p.extras.length ? `<div class="souvenirs"><small>${opened ? 'Your keepsakes' : 'Keepsakes with the first pack'}</small><div>${p.extras.map((kind, n) => btn(`<span class="souvenir ${kind}">${keepsake(p, kind, s.selected)}</span>${kind}`, 'extra/' + n)).join('')}</div></div>` : ''}
 ${
   locked
     ? `<b>${s.solved} / ${p.unlock} questions solved</b>${progress(s.solved, p.unlock, 'Unlock progress')}`
     : empty
       ? '<b>Pack added to your collection!</b>'
       : `<b>${escapeText(set.name)} · Pack ${opened + 1} of ${p.count}</b>${progress(opened, p.count, 'Opened packs')}`
 }
 ${s.reveal ? btn('Resume opening', 'resume', 'gold wide') : locked ? btn(s.session ? 'Resume round' : 'Play to unlock', 'play', 'gold wide') : empty ? btn('Binder', 'my-binder', 'gold wide') : btn(opened ? 'Open next pack' : p.count > 1 ? 'Open first pack' : 'Open pack', 'open-product/' + id, 'gold wide')}
 </section></div>`;
}
function setChoices(s, set) {
  const list = sets.filter((x) => x.lang === set.lang);
  return list.map((x) => [
    x.id,
    x.name + ' · ' + x.code + (s.packs.some((p) => p.id === x.id) ? ' ✓' : ''),
  ]);
}
function picker(s) {
  const set = setById[s.selected];
  return `<div class="set-picker">${select('Language', 'language', Object.entries(languages), set.lang)}${select(
    'Card set',
    'selected',
    setChoices(s, set),
    set.id,
  )}</div>`;
}
function packsScreen(s, u) {
  const set = setById[s.selected],
    list = sets.filter((x) => x.lang === set.lang),
    index = list.indexOf(set);
  const bank = s.packs.filter((p) => p.id === set.id).length;
  const other = s.packs.find((p) => p.id !== set.id);
  const neighbors = [-1, 1].map(
    (n) => list[(index + n + list.length) % list.length],
  );
  const scans = set.cards.filter((c) => photoIds.has(c.id)).length;
  const wrapper = productKey(productFor('booster'), set.id);
  return (
    heading(
      u.selecting ? 'Choose your pack' : 'Booster packs',
      list.length + ' sets · ' + languages[set.lang],
    ) +
    picker(s) +
    `<div class="carousel scene-art" data-swipe="packs"><div class="side-packs" aria-hidden="true">${neighbors.map((p) => packImage(p)).join('')}</div>${btn('‹', 'prev-pack', 'arrow', 'aria-label="Previous set"')}${packImage(set)}${btn('›', 'next-pack', 'arrow', 'aria-label="Next set"')}</div>
 <div class="panel set-summary">${setStrip(set, s)}<div class="cover-actions">${coverButton(wrapper, 'pack art')}${variantButton(wrapper, 'Pack design')}${coverButton('sleeve:' + set.id, 'sleeve')}${variantButton('sleeve:' + set.id, 'Sleeve design')}${scans ? check('Photos only (' + scans + ')', 'photosOnly', s.settings.photosOnly) : btn('Card photos', 'set-photos', 'link')}</div>${set.gap ? '<small>' + set.cards.length + ' of ' + set.gap + ' listed</small>' : ''}</div>` +
    (s.reveal
      ? btn('Resume opening', 'resume', 'gold wide')
      : bank
        ? btn('Open earned pack · ' + bank, 'bank-open', 'gold wide')
        : '') +
    (!s.reveal
      ? btn(
          s.session
            ? 'Resume round'
            : u.selecting
              ? 'Start round'
              : 'Earn this pack',
          s.session ? 'resume' : u.selecting ? 'start' : 'earn',
          bank ? 'wide' : 'gold wide',
        )
      : '') +
    (other && !s.reveal
      ? btn(
          'Go to saved pack · ' + escapeText(setById[other.id].name),
          'saved-pack',
          'wide',
        )
      : '') +
    '<div class="pack-actions">' +
    shelfLink(s) +
    btn('Pack rules', 'odds', 'link') +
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
    set = setById[r.pack],
    ok = r.feedback === 'correct',
    retry = r.feedback === 'retry';
  return `<div class="round-head"><small>${modes[r.mode][0]} · ${levels[r.depth]}</small><b>${r.style === 'practice' ? 'Practice' : 'Pack charge'} · ${r.done}/${r.goal}</b>${progress(r.done, r.goal, 'Round progress')}</div>
    <div class="round-art scene-art" data-series="${set.id}">${r.style === 'practice' ? cardFace(set.cards[0], true) : packImage(set)}</div><section class="equation"><small>${ok ? 'Correct · +' + rules.answerPoints + ' points' : retry ? 'Try another way' : r.style === 'timed' ? 'Pace goal · ' + r.pace + ' seconds' : 'Math challenge'}</small><h1>${q.expression}${q.expression.includes('?') || q.kind === 'missing' ? '' : ' = ?'}</h1></section>
    ${q.kind === 'fraction' && r.depth === 0 ? crystals(q) : ''}
    ${
      ok
        ? `<div class="panel success" role="status"><b>${q.answer} is correct</b><p>${q.explanation}</p></div>${s.settings.autoAdvance ? '' : btn(r.done === r.goal ? 'Finish round' : 'Next question', 'advance/' + q.seed, 'gold wide')}`
        : `<div class="answers">${q.options.map((v, i) => btn(v, 'answer/' + i, 'answer', 'data-seed="' + q.seed + '"' + (r.tried?.includes(v) ? ' disabled' : ''))).join('')}</div>${retry ? '<div class="panel" role="status"><b>Try another answer</b><p>' + q.hint + '</p>' + (u.solution ? '<p>' + q.explanation + '</p>' : btn('Show solution', 'solution', 'link')) + '</div>' : ''}`
    }
    <div class="duo">${s.settings.hints ? btn('Hint', 'hint', 'link') : ''}${btn('Visual model', 'model', 'link')}</div>${u.hint ? '<p class="panel">' + q.hint + '</p>' : ''}${u.model ? '<div class="panel">' + crystals(q, u.combine) + '</div>' : ''}`;
}
function unlocked(s, u) {
  const set = setById[u.reward?.pack ?? s.selected];
  const unlocked = readyProducts(s).find(
    (p) => p.unlock > s.solved - u.reward.goal && !s.productOpens[p.id],
  );
  return (
    heading(
      u.reward?.style === 'practice' ? 'Practice complete' : 'Booster unlocked',
      escapeText(set.name),
    ) +
    `<div class="reward-art scene-art" data-series="${set.id}">${u.reward?.style === 'practice' ? cardFace(set.cards[0], true) : packImage(set)}</div><div class="panel">${row('Questions solved', u.reward?.goal || 5)}${row('First try', u.reward?.first ?? 0)}${row('Round points', (u.reward?.goal || 5) * rules.answerPoints + (u.reward?.bonus || 0))}</div>` +
    (u.reward?.gift ? '<p>' + bonusDesign(u.reward.gift) + '</p>' : '') +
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
function packResults(v, set) {
  const sold = v.items.filter(i => i.tossed).length;
  const count = v.items.length;
  const summary = [sold ? `${count - sold} kept · ${sold} sold · +${sold} pts` : count + ' cards',
    v.completed && 'Set complete! +' + rules.completionPoints + ' points'].filter(Boolean);
  return `<section class="pack-board" data-count="${count}">
    <header><div><small>Pack results</small><h1>${escapeText(set.name)}</h1></div>
      <strong>${summary.join(' · ')}</strong></header>
    <div class="result-stage">
      <div class="results" data-series="${set.id}">${v.items.map(i => {
        const card = cardById[i.id];
        const kind = finishFor(card.id);
        const status = i.tossed ? 'Sold +1' : i.isNew ? 'New!' : 'Duplicate';
        return `<div class="result-slot" data-finish="${kind}" data-id="${escapeText(i.id)}">
          <div class="result-origin"><div class="result-flight"><div class="result-turn">
            ${cardFace(card, isShowcase(kind))}
          </div></div></div>
          <div class="result-info"><small class="${i.tossed ? 'sold' : i.isNew ? 'new' : ''}">${status}</small>${marketLine(card)}</div>
        </div>`;
      }).join('')}</div>
      <template class="result-back">${cardBack(set.id)}</template>
    </div>
    <footer>
      ${btn(icon('collection') + 'Binder', 'results-album', 'gold')}
      ${btn(icon('home') + 'Home', 'results-home')}
    </footer>
  </section>`;
}
function reveal(s) {
  const v = s.reveal,
    product = productFor(v.product),
    set = setById[v.pack],
    item = v.items[v.index],
    c = cardById[item.id];
  if (v.phase === 'opening')
    return (
      heading('Break the seal', escapeText(set.name)) + revealTrack(v) +
      `<div class="opening scene-art" data-series="${set.id}" data-swipe="tear">
        ${cardBack(set.id, 'rising-back')}${packImage(set, 'tearable', product)}
        <span class="seam-guide" aria-hidden="true"><i></i>Swipe to tear<i></i></span>
      </div>` +
      '<div class="pull waiting">' + (v.summoned || !product
        ? 'Booster Pack · ' + v.items.length + ' cards'
        : product.name + ' · ' + s.productOpens[v.product] + ' / ' + product.count) + '</div>' +
      btn('Tear open', 'tear', 'gold wide') +
      btn('Skip to results', 'all', 'link')
    );
  if (v.phase === 'results') return packResults(v, set);
  const card = v.flipped ? cardFace(c, true) : cardBack(set.id);
  const last = v.index === v.items.length - 1;
  return (
    heading(
      'Card ' + (v.index + 1) + ' of ' + v.items.length,
      escapeText(set.name),
    ) +
    `${revealTrack(v)}<div data-series="${set.id}" class="reveal-stage ${v.flipped && item.isNew ? 'discovery' : ''}" data-swipe="flip">
      ${btn('<span class="card-spin">' + card + '</span>', v.flipped ? 'next-card' : 'flip', 'display-card', 'aria-label="' + (v.flipped ? last ? 'View results' : 'Next card' : 'Flip card') + '"')}
    </div>` +
    (v.flipped
      ? `<div class="pull" role="status"><strong>${escapeText(rarityLabel(c) || 'Unrated')}</strong>
         <span>${item.isNew ? 'New discovery' : item.tossed ? 'Sold +1' : 'Duplicate'} · #${escapeText(c.num)}</span>
         ${marketLine(c, 'pull')}<small>${escapeText(cardSourceText(c))}</small></div>`
      : '<div class="pull waiting">Tap the card or swipe to flip</div>') +
    btn(
      v.flipped
        ? last
          ? 'View results'
          : 'Next card'
        : 'Flip card',
      v.flipped ? 'next-card' : 'flip',
      'gold wide',
    ) +
    (last && v.flipped ? '' : btn('Skip to results', 'all', 'link'))
  );
}
const check = (name, id, value) =>
  `<label class="tick"><input type="checkbox" data-field="${id}" ${value ? 'checked' : ''}>${name}</label>`;
const albumSet = (s, u) => setById[u.archive ? 'archive' : u.albumSet || s.selected];
export function albumGrid(s, u) {
  const set = albumSet(s, u);
  const query = normalize(u.search || '').trim();
  const setTerms = normalize(
    set.name +
      ' ' +
      set.code +
      ' ' +
      set.lang +
      (set.lang === 'ja' ? ' japanese jp 日本語' : ' english'),
  );
  const filtered = set.cards.filter(
    (c) =>
      (!query ||
        normalize(c.name + ' #' + c.num + ' ' + c.id + ' ' + setTerms).includes(
          query,
        )) &&
      (!u.favs || s.favorites.includes(c.id)) &&
      (!u.ownedOnly || s.owned[c.id]) &&
      (!u.missingOnly || !s.owned[c.id]) &&
      (!u.duplicates || s.owned[c.id]?.count > 1) &&
      (!u.archive || s.owned[c.id]),
  );
  if (u.sort === 'name') filtered.sort((a, b) => a.name.localeCompare(b.name));
  else if (!u.sort || u.sort === 'owned')
    filtered.sort((a, b) => Number(!!s.owned[b.id]) - Number(!!s.owned[a.id]));
  return cardGrid(s, u, filtered);
}
function cardGrid(s, u, filtered, binder = false) {
  if (!filtered.length && !binder) return '<p class="empty-pocket">No matching cards.</p>';
  const perPage = pocketsPerPage;
  const savedPage = binder && (!u.binderTab || u.binderTab === 'saved');
  const arranging = savedPage && u.arranging;
  const picking = binder && u.pickSlot != null;
  const scrolling = binder && u.binderTab === 'all';
  const saved = !scrolling && new Set(s.settings.binderCards);
  const showActions = binder && !arranging && !picking;
  const hasCards = savedPage && Object.keys(s.owned).length > 0;
  const last = Math.max(0, Math.ceil(filtered.length / perPage) - 1);
  const page = Math.min((binder ? u.binderPage : u.albumPage) || 0, last);
  const paging = binder ? 'binder-page/' : 'album-page/';
  const cards = scrolling ? filtered : filtered.slice(page * perPage, (page + 1) * perPage);
  if (savedPage) while (cards.length < perPage) cards.push(null);
  const grid = cards
    .map((c, index) => {
      const slot = page * perPage + index;
      if (!c) {
        if (!hasCards) return '<div class="empty-slot" aria-hidden="true"></div>';
        const locked = arranging && !u.moving;
        return btn('<span>+</span>' + (!index && !arranging ? 'Add card' : ''),
          (arranging ? 'place/' : 'pick-slot/') + slot, 'empty-slot add-slot',
          'aria-label="' + (arranging && u.moving ? 'Move to empty pocket ' : 'Empty pocket ') + (index + 1) + '" ' + (locked ? 'disabled' : ''));
      }
      const own = s.owned[c.id];
      const rarity = rarityLabel(c);
      const favorite = s.favorites.includes(c.id);
      const kept = saved && saved.has(c.id);
      const card = btn(
        '<div class="book-art">' + cardFace(c) + '</div>' +
          '<span class="catalog-name">' +
          escapeText(c.name) +
          '</span>' +
          (showActions || scrolling ? '' : marketLine(c)) +
          `<small data-copies="${own?.count > 1 ? '×' + own.count : ''}">${favorite ? icon('star') : ''}${own ? 'Owned ×' + own.count : 'Missing'}</small>`,
        arranging ? 'place/' + slot : (picking ? 'choose-print/' : 'card/') + escapeText(c.id),
        'album-card ' + (own ? '' : 'unowned') + (arranging && u.moving === c.id ? ' moving' : '') +
          (kept ? ' kept' : ''),
        'aria-label="' +
          escapeText(
            '#' +
              c.num +
              ' · ' +
              c.name +
              (own ? ' · ' + own.count + (own.count === 1 ? ' copy' : ' copies') : ' · missing') +
              (favorite ? ' · Favorite' : '') +
              (kept ? ' · In binder' : '') +
              (rarity ? ' · ' + rarity : '') +
              (arranging && u.moving ? (u.moving === c.id ? ' · Cancel move' : ' · Swap here') : ''),
          ) +
          '"',
      );
      if (!showActions) return card;
      const action = (key, label) => btn(icon(key), key + '-card/' + escapeText(c.id), 'pocket-action ' + key,
        'aria-label="' + label + ' ' + escapeText(c.name) + '" title="' + label + '"' +
        (key === 'sell' ? ' aria-haspopup="dialog"' : ''));
      return `<div class="pocket">${card}
        ${action('sell', 'Sell')}${marketLine(c, 'pocket')}${action('move', 'Move')}
      </div>`;
    })
    .join('');
  if (scrolling) return grid;
  const side = page % 2 ? 'right' : 'left';
  const empty = '<div class="empty-slot" aria-hidden="true"></div>'.repeat(perPage - cards.length);
  // The facing sheet stays inert until a turn exposes it behind the moving page.
  const facing = (page % 2 ? page - 1 : page + 1) * perPage;
  const behind = filtered.slice(facing, facing + perPage);
  return `<div class="book-window" role="group" aria-label="Card binder. Swipe right to go forward, left to go back.">
      <section class="book-leaf${arranging && u.moving ? ' choosing' : ''}" data-side="${side}" data-index="${page}" aria-label="Page ${page + 1}">
        <div class="rings" aria-hidden="true"><i></i><i></i><i></i></div>
        <div class="album">${grid}${empty}</div>
        <template>
          <div class="facing-page" inert>
            ${behind.map(c => c ? `<div class="book-art ${s.owned[c.id] ? '' : 'unowned'}">${cardFace(c)}</div>` : '<div class="empty-slot"></div>').join('')}
          </div>
        </template>
      </section>
    </div>
    <div class="album-pages">
      ${btn(glyph('back') + 'Back', paging + (page - 1), 'page-back', page ? 'aria-label="Previous page"' : 'disabled')}
      ${btn(savedPage ? '↻' : '↻ Retry images', 'retry-images', 'retry-images', 'aria-label="Retry images" title="Retry images"')}
      ${savedPage ? btn((page + 1) + ' / ' + (last + 1) + ' ▾', 'page-picker', 'pick-page',
        'aria-label="Choose page · ' + (page + 1) + ' of ' + (last + 1) + '" aria-haspopup="dialog"') :
        `<span role="status" aria-atomic="true"><i class="spread" data-side="${side}" aria-hidden="true"></i>
          ${page + 1} / ${last + 1}</span>`}
      ${btn((page % 2 ? 'Flip' : 'Next') + glyph('next'), paging + (page + 1), 'page-next',
        page < last ? 'aria-label="Next page"' : 'disabled')}
    </div>`;
}
function binderData(s, u) {
  const saved = s.settings.binderCards.filter(Boolean);
  const picked = new Set(saved);
  const owned = Object.keys(s.owned).reverse().filter(id => !picked.has(id));
  const ids = u.packPicks?.length
    ? [...new Set([...u.packPicks.filter(id => Object.hasOwn(s.owned, id) && !picked.has(id)), ...owned])]
    : owned;
  const extras = commonExtras(s);
  const count = extras.reduce((sum, row) => sum + row.count, 0);
  const tab = u.binderTab || 'saved';
  const shown = tab === 'stars' ? s.favorites : tab === 'extras' ? extras.map(row => row.id)
    : tab === 'all' ? ids : s.settings.binderCards;
  return { ids, saved, count, tab, shown };
}

function binderChoice(card, saved) {
  const action = saved ? 'Remove from binder' : 'Add to binder';
  return btn(action, 'keep/' + escapeText(card.id), 'binder-choice detail',
    `aria-pressed="${saved}" aria-label="${action} · ${escapeText(card.name)}" title="${action}"`);
}

const batchSize = 48;
function collectionTiles(s, u, ids) {
  return cardGrid(s, u, ids.map(id => cardById[id]), true);
}

// Only mount more images and price observers as the player approaches them.
export function bindCollection(grid, s, u) {
  grid.scrollTop = u.collectionScroll || 0;
  let shown;
  const loadMore = () => {
    if (!grid.isConnected || grid.scrollHeight - grid.scrollTop > grid.clientHeight * 2) return;
    shown ??= binderData(s, u).shown;
    const offset = grid.childElementCount;
    if (offset >= shown.length) return;
    const next = shown.slice(offset, offset + batchSize);
    grid.insertAdjacentHTML('beforeend', collectionTiles(s, u, next));
    u.collectionLimit = grid.childElementCount;
  };
  grid.addEventListener('scroll', () => {
    if (!grid.isConnected) return;
    u.collectionScroll = grid.scrollTop;
    loadMore();
  }, { passive: true });
  grid.addEventListener('focusin', loadMore);
  loadMore();
}

export function binderGrid(s, u, { ids, tab, shown, saved } = binderData(s, u)) {
  if (tab === 'all' && shown.length)
    return collectionTiles(s, u, shown.slice(0, u.collectionLimit || batchSize));
  if (shown.length || tab === 'saved')
    return cardGrid(s, u, shown.map(id => id ? cardById[id] : null), true);
  if (tab === 'all' && saved.length)
    return `<div class="binder-empty">${icon('collection')}<p>All your cards are in your binder.</p>
      ${btn('View saved cards', u.pickSlot != null ? 'cancel-pick' : 'binder-tab/saved', 'gold')}</div>`;
  const text = tab === 'stars' ? 'Open a card and tap its star to protect it.'
    : tab === 'extras' ? 'No extra Commons to sell.' : 'Open a pack to find your first cards.';
  return `<div class="binder-empty">${icon(tab === 'stars' ? 'star' : 'collection')}
    <p>${text}</p>
    ${ids.length ? btn('Show all cards', 'binder-tab/all') : saved.length
      ? btn('View saved cards', 'binder-tab/saved') : btn('Find a pack', 'packs', 'gold')}
  </div>`;
}

function myBinder(s, u) {
  const data = binderData(s, u);
  const { ids, tab, count, saved } = data;
  const score = s.journey.points.toLocaleString('en-US');
  const tabs = [['saved', 'Saved', saved.length], ['all', 'All cards', ids.length],
    ['stars', 'Stars', s.favorites.length], ['extras', 'Extras', count]];
  const auto = s.settings.autoSellTiers.length > 0 || s.settings.autoToss || s.settings.autoSellCents > 0;
  const picking = u.pickSlot != null;
  const arranging = u.arranging && tab === 'saved';
  const tabsBar = `<div class="binder-tabs" role="group" aria-label="Binder pages">
      ${tabs.map(([key, label, n]) => btn(label + '<small>' + n + '</small>', 'binder-tab/' + key, '', 'aria-pressed="' + (tab === key) + '"')).join('')}
    </div>`;
  const autoButton = btn('Auto Sell <span>' + (auto ? 'On' : 'Off') + '</span>', 'auto-sell', 'auto-sell',
    'aria-haspopup="dialog" data-enabled="' + auto + '" aria-label="Auto Sell · ' + (auto ? 'On' : 'Off') + '"');
  const addPage = btn('+ Page', 'new-page', 'new-page', 'aria-label="Add a new binder page"');
  let tools;
  if (arranging && u.moving) {
    const card = cardById[u.moving];
    const savedCard = saved.includes(card.id);
    tools = `<div class="binder-rule move-rule">
      <span class="held-card" aria-hidden="true">${cardFace(card)}</span>
      <b>${escapeText(card.name)}</b>${addPage}${btn('Cancel', 'cancel-move')}
    </div>
    <p class="binder-tip" role="status">${savedCard ? 'Tap a pocket to move or a card to swap.' : 'Tap a pocket. Replaced cards stay in All cards.'}</p>`;
  } else if (arranging) {
    tools = `<div class="binder-rule">
      ${btn('Undo', 'undo-move', '', u.lastMove ? '' : 'disabled')}${addPage}
      ${btn('Done', 'arrange-done', 'gold')}
    </div>
    <p class="binder-tip" role="status">Tap a card to move it. Swipe or tap the page number.</p>`;
  } else if (picking) {
    tools = `<div class="binder-rule"><b>Pick a card for page ${Math.floor(u.pickSlot / pocketsPerPage) + 1}</b>
      ${btn('Cancel', 'cancel-pick')}</div>`;
  } else {
    const help = !ids.length && (tab === 'all' || !saved.length) ? btn('Find packs', s.summons.length ? 'stash' : 'packs', 'gold')
      : tab === 'saved' && (saved.length || u.lastMove) ? (u.lastMove ? btn('Undo', 'undo-move') : btn('Arrange', 'arrange-binder')) + addPage
      : tab === 'extras' && count ? btn('Sell ' + count + ' extra Common' + (count === 1 ? '' : 's') + ' · +' + count, 'review-extras', 'gold')
      : tab === 'all' ? btn(icon('settings') + ' Sell matches', 'sell-many/matches', 'sell-matches',
          'aria-haspopup="dialog" title="Use your Auto Sell settings"') +
          btn(icon('sell') + ' Sell all', 'sell-many/all', 'sell-all', 'aria-haspopup="dialog"')
      : tab === 'saved' ? '<b>Tap a pocket to add a card.</b>'
      : tab === 'extras' ? '<b>Extra Commons · 1 point each</b>'
      : `<span class="pocket-key">${icon('sell')} Sell ${icon('move')} Move</span>`;
    const retry = tab === 'all' && ids.length ? btn('↻', 'retry-images', 'retry-stream', 'aria-label="Retry images"') : '';
    tools = tabsBar + `<div class="binder-rule binder-actions">${help}${retry}</div>`;
  }
  return `<div class="binder-tools">
    <div class="binder-totals">
      <div>Score<strong class="${score.length > 8 ? 'long-total' : ''}">${score}</strong></div>
      ${cardBalances(s)}
    </div>
    <div class="binder-heading">
      <h1>${picking ? 'All cards' : 'Binder'}</h1>
      <span id="sale-receipt" role="status"></span>
      ${arranging || picking ? '' : btn(icon('collection') + ' Sets', 'collection', 'binder-sets', 'aria-label="Browse card sets"') + autoButton}
    </div>
    ${tools}
    </div>
    <div id="grid" data-size="large" ${tab === 'all' && data.shown.length
      ? 'class="card-stream" role="region" aria-label="All cards" tabindex="0"' : ''}>${binderGrid(s, u, data)}</div>`;
}

export function pagePicker(s, u) {
  const slots = s.settings.binderCards;
  return `<section class="page-picker"><h2>Go to a page</h2>
    <div class="page-map">${Array.from({length:binderPages(slots)}, (_, index) => {
      const cells = Array.from({length:pocketsPerPage}, (_, pos) => {
        const id = slots[index * pocketsPerPage + pos];
        return '<i class="' + (id ? id === u.moving ? 'moving' : 'filled' : '') + '"></i>';
      }).join('');
      return btn('<span aria-hidden="true">' + cells + '</span>Page ' + (index + 1),
        'binder-page/' + index, '', 'aria-current="' + (u.binderPage === index ? 'page' : 'false') + '"');
    }).join('')}</div>
    ${btn('+ New page', 'new-page', 'wide gold')}
    ${!u.moving && canRemovePage(slots, u.binderPage) ? btn('Remove empty page ' + (u.binderPage + 1), 'remove-empty-page', 'wide') : ''}
  </section>`;
}

export function autoSellOptions(settings) {
  const price = settings.autoSellCents;
  const byTier = settings.autoSellTiers.length > 0;
  const mode = price ? (byTier ? 'both' : 'price') : 'rarity';
  const choices = byTier ? settings.autoSellTiers : ['common'];
  return `<section class="sale-options">
    <h2>Auto Sell</h2>
    ${settings.autoToss ? '<p>Now selling extra Commons only. Changing this also sells first copies.</p>' : ''}
    <p>Get <b>1 point</b> plus the card’s starting price in game cash, even for your first copy. Unpriced cards earn just the point.</p>
    <div role="radiogroup" aria-label="Sell by" class="sale-modes">
      ${['Rarity','Price','Both'].map(label => `<label><input type="radio" name="sale-mode" value="${label.toLowerCase()}"
        ${mode === label.toLowerCase() ? 'checked' : ''}><span>${label}</span></label>`).join('')}
    </div>
    <div class="price-rule">
      <label>Sell below (USD) <span>$<input type="text" inputmode="decimal" autocomplete="off" data-sell-price
        aria-label="Sell below in US dollars" placeholder="0.50" value="${price ? (price / 100).toFixed(2) : ''}"></span></label>
      <p class="any-price">Any rarity below your limit.</p>
      <p class="both-price">Only the rarities below, and only under your price.</p>
      <small>Uses the highest Pokédex price in US dollars. No price? You keep the card.</small>
    </div>
    <fieldset class="sale-rarities"><legend>Sell these rarities</legend>
      ${Object.entries(saleTiers).map(([tier, name]) =>
        `<label><input type="checkbox" data-sell-tier="${tier}" ${choices.includes(tier) ? 'checked' : ''}>
          <span class="sale-dot ${tier}"></span>${name}${tier === 'common' ? ' · Weak' : ''}</label>`).join('')}
    </fieldset>
    <p class="ultra-note">Ultra Rare+ includes special cards like illustration and secret rares.</p>
    <p>These settings apply to new pulls. Use Sell matches in All cards to review cards you already have. Saved and starred cards stay safe.</p>
    ${byTier || price || settings.autoToss ? btn('Turn off Auto Sell', 'stop-selling', 'wide') : ''}
  </section>`;
}

export function bulkPreview(settings, quote) {
  const { mode, protectedCount } = quote;
  const matches = mode === 'matches';
  const rule = settings.autoToss ? 'Extra Commons only' : [
    settings.autoSellTiers.map(key => saleTiers[key]).join(', '),
    settings.autoSellCents ? 'Under ' + cashText(settings.autoSellCents) : '',
  ].filter(Boolean).join(' · ');
  return `<section class="bulk-review">
    <h2>${matches ? 'Sell matches?' : 'Sell all cards?'}</h2>
    ${matches ? '<p>Auto Sell · ' + rule + '</p>' : ''}
    ${protectedCount && !matches ? `<label><input type="checkbox" data-include-protected>
      Include starred cards (${protectedCount})</label>` : ''}
    <div class="bulk-summary" aria-live="polite">${bulkSummary(quote)}</div>
  </section>`;
}

export function bulkSummary({ mode, rows, count, cents, unpriced, openingCount, lastCopies }) {
  const groups = new Map();
  for (const item of rows) {
    const name = saleTiers[rarityInfo(item.id)?.tier] || 'Other';
    groups.set(name, (groups.get(name) || 0) + item.count);
  }
  return `${mode === 'everything' ? '<p class="sale-warning">Starred cards in All cards will sell too. Your binder stays safe.</p>'
      : '<p>Saved and starred cards stay safe.</p>'}
    ${openingCount ? '<p>Cards in an unfinished pack stay safe.</p>' : ''}
    <div class="bulk-total">
      ${count ? `<b>${count.toLocaleString('en-US')} ${count === 1 ? 'card' : 'cards'}</b>
        <strong>+${cashText(cents)}</strong><span>+${count.toLocaleString('en-US')} ${count === 1 ? 'point' : 'points'}</span>`
        : mode === 'matches' ? 'No cards match your rules.' : 'No unprotected cards to sell.'}
    </div>
    ${count ? `<div class="sale-breakdown">${[...groups].map(([key, n]) => row(key, n)).join('')}</div>
      ${unpriced ? '<p>Points only for ' + unpriced + ' without a price.</p>' : ''}
      <small>${lastCopies ? 'You’ll sell your last copy of ' + lastCopies + (lastCopies === 1 ? ' card. ' : ' cards. ') : ''}Sales can’t be undone.</small>` : ''}`;
}

export function salePreview(s, id) {
  const card = cardById[id];
  const count = s.owned[id].count;
  const warning = count > 1 ? 'You’ll keep ' + (count - 1) + (count === 2 ? ' copy.' : ' copies.')
    : 'This is your last copy. It will leave your collection.';
  return `<section class="sell-preview">
    <h2>Sell one card?</h2>
    ${cardFace(card)}
    <strong>${escapeText(card.name)}</strong>
    <small>${escapeText(setById[card.series].name + ' · #' + card.num)}</small>
    <p>${s.favorites.includes(id) ? '★ This is a favorite. ' : ''}${warning}</p>
    <small>Sales can’t be undone.</small>
  </section>`;
}
export function tossPreview(rows, cents) {
  const count = rows.reduce((n, row) => n + row.count, 0);
  return `<h2>Sell ${count} extra ${count === 1 ? 'copy' : 'copies'}?</h2>
    <p>Keep at least one of each card. Get <b>+${count} ${count === 1 ? 'point' : 'points'} · +${cashText(cents)}</b>. This can’t be undone.</p>
    <div class="toss-preview">${rows.map(({ id, count }) => {
      const c = cardById[id];
      return `<div><span>${escapeText(c.name)}<small>${escapeText(setById[c.series].name + ' · #' + c.num)}</small></span><b>×${count}</b></div>`;
    }).join('')}</div>`;
}

function collection(s, u) {
  const set = albumSet(s, u);
  const status = catalogStatus();
  const owned = collected(s, set);
  const extra = set.cards.reduce((n, c) => n + (s.owned[c.id]?.count || 0), 0) - owned;
  const archived = setById.archive.cards.some((c) => s.owned[c.id]);
  const started = sets.filter((set) => set.cards.some((c) => s.owned[c.id]));
  const binders = (started.length > 1 && !u.archive
      ? select(
          'Started sets',
          'binder',
          [
            ['', 'Go to a started set'],
            ...started.map((x) => [
              x.id,
              x.lang.toUpperCase() +
                ' · ' +
                x.name +
                ' · ' +
                collected(s, x) +
                '/' +
                x.cards.length,
            ]),
          ],
          set.id,
        )
      : '') +
    (archived && !u.archive
      ? btn('Past rewards', 'archive', 'wide')
      : '');
  const controls = u.archive ? btn('‹ Back to sets', 'archive', 'album-back') : `
    <label class="album-language" title="${languages[set.lang]}">
      <span aria-hidden="true">${set.lang === 'ja' ? 'JP' : 'EN'}</span>
      <select data-field="language" aria-label="Language">${options(Object.entries(languages), set.lang)}</select>
    </label>
    <label class="album-set" title="${escapeText(set.name)}">
      <span aria-hidden="true">${escapeText(set.name)}</span>
      <strong>${owned}/${set.cards.length}</strong>
      ${progress(owned, set.cards.length, 'Set progress')}
      <select data-field="selected" aria-label="Card set">${options(setChoices(s, set), set.id)}</select>
    </label>`;
  return (
    `<section class="album-tools" aria-label="Card set controls">
      <div class="album-top">
        <div><h1>Sets</h1><small>${unique(s).toLocaleString('en-US')} collected</small></div>
        ${btn('Binder', 'my-binder', 'album-gallery', 'aria-label="Binder"')}
        ${btn('Gallery', 'prints', 'album-catalog', 'aria-label="Browse all in Card Gallery"')}
        ${albumSize.controls()}
      </div>
      <div class="album-pick">
        ${controls}
        <label class="album-find" title="Find in this set">
          ${glyph('search')}
          <input data-field="search" aria-label="Find in this set" type="search" maxlength="60" placeholder="Name or number" value="${escapeText(u.search || '')}">
        </label>
      </div>
      <details class="album-options" ${u.filters ? 'open' : ''}>
        <summary aria-label="Album filters" title="Album filters and set details">${glyph('filters')}<span>Filters</span></summary>
        <div class="panel">
          <div class="filters">
            ${select('Sort', 'sort', [
              ['owned', 'Collected first'],
              ['number', 'Card number'],
              ['name', 'Name'],
            ], u.sort)}
            ${check('Favorites', 'favs', u.favs)}
            ${check('Owned only', 'ownedOnly', u.ownedOnly)}
            ${check('Missing only', 'missingOnly', u.missingOnly)}
            ${check('Duplicates', 'duplicates', u.duplicates)}
          </div>
          ${binders}
          <div>${setStrip(set, s)}
            <small>${started.length} ${started.length === 1 ? 'set' : 'sets'} started · ${extra} extra ${extra === 1 ? 'copy' : 'copies'}${set.gap ? ' · ' + set.cards.length + ' of ' + set.gap + ' listed' : ''}</small>
          </div>
          <div class="tcgdex-panel"><small class="tcgdex-status" data-tcgdex-status>TCGdex catalog · ${status.detailsCount.toLocaleString('en-US')} cards synced${status.imageCount ? ' · ' + status.imageCount.toLocaleString('en-US') + ' official images' : ''}${status.syncedAt ? ' · synced ' + escapeText(status.syncedAt.slice(0, 10)) : ''}</small>${btn('Check TCGdex updates', 'tcgdex-sync', 'link')}</div>
        </div>
      </details>
    </section>
    <div id="grid" data-size="${albumSize.value}">${albumGrid(s, u)}</div>`
  );
}
export function cardFacts(s, u) {
  const c = cardById[u.card],
    set = setById[c.series],
    own = s.owned[c.id];
  const meta = cardMeta(c);
  const setInfo = setMeta(set);
  const rarity = rarityInfo(c);
  const info = [
    row(
      'Rarity',
      meta
        ? rarity
          ? `<span class="rarity-value rarity-${rarity.tier}">${escapeText(rarity.label)}</span>`
          : 'Unspecified'
        : 'Not synced',
    ),
    row('Card ID', escapeText(c.id)),
    row('Artwork', escapeText(cardSourceText(c, true))),
    meta?.category ? row('Category', escapeText(meta.category)) : '',
    meta?.hp !== undefined && meta?.hp !== null
      ? row('HP', escapeText(meta.hp))
      : '',
    meta?.types?.length ? row('Type', escapeText(meta.types.join(' / '))) : '',
    meta?.illustrator
      ? row('Illustrator', escapeText(meta.illustrator))
      : '',
    meta?.stage || meta?.suffix
      ? row(
          'Stage',
          escapeText([meta.stage, meta.suffix].filter(Boolean).join(' ')),
        )
      : '',
    meta?.legal
      ? row(
          'Legal',
          [meta.legal.standard ? 'Standard' : '', meta.legal.expanded ? 'Expanded' : '']
            .filter(Boolean)
            .join(' · ') || 'Not legal',
        )
      : '',
    row(own ? 'First collected' : 'Collection', own ? own.date : 'Missing'),
    row('Copies', own?.count || 0),
  ];
  const prints = [
    row('Set', escapeText(set.name)),
    meta
      ? row(
          'Print variants',
          meta.variants?.length ? escapeText(variantText(c)) : 'None listed',
        )
      : '',
    meta?.prints?.length
      ? row(
          'Printings',
          escapeText(meta.prints.length + ' · ' + printDescription(c)),
        )
      : '',
    setInfo?.releaseDate
      ? row('Release date', escapeText(setInfo.releaseDate))
      : '',
    languages[set.lang] ? row('Language', escapeText(languages[set.lang])) : '',
    setInfo
      ? row(
          'Set total',
          escapeText(
            (setInfo.official ?? setInfo.total ?? 0) +
              ' official · ' +
              (setInfo.total ?? 0) +
              ' listed',
          ),
        )
      : '',
    setInfo?.booster?.code
      ? row('Booster code', escapeText(setInfo.booster.code))
      : '',
  ];
  const sections = [['Card', info.join('')], ['Set & prints', prints.join('')], ['Value', marketLine(c, 'detail')]];
  return `<div class="card-facts"><h2>${escapeText(c.name)} · #${escapeText(c.num)}</h2>
    ${sections.map(([title, content], i) =>
      `<label><input type="radio" name="facts" value="${i}" ${i ? '' : 'checked'}>${title}</label>
       <div class="panel">${content}</div>`).join('')}</div>`;
}
function detail(s, u) {
  const c = cardById[u.card];
  const set = setById[c.series];
  const own = s.owned[c.id];
  const meta = cardMeta(c);
  const rarity = rarityInfo(c);
  const starred = s.favorites.includes(c.id);
  const saved = s.settings.binderCards.includes(c.id);
  const stats = [meta?.hp != null ? meta.hp + ' HP' : '', meta?.types?.join(' / ') || meta?.category];
  const back = u.fromBinder ? 'binder-return' : 'collection';
  return `<article class="card-reader">
    <header>
      ${btn(glyph('back'), back, 'reader-back', 'aria-label="Back to ' + (u.fromBinder ? 'Binder' : 'Sets') + '"')}
      <div><h1>${escapeText(c.name)}</h1><small>${escapeText(set.name)} · #${escapeText(c.num)}</small></div>
      ${flipButton(u.showBack)}
      ${btn(icon('star'), 'favorite', 'protect', 'aria-pressed="' + starred + '" aria-label="Favorite" ' + (own ? '' : 'disabled'))}
    </header>
    ${btn(cardFace(c, true, u.showBack), 'zoom', 'detail-art' + (saved ? ' kept' : '') + (u.zoom ? ' zoom' : ''),
      'data-tilt aria-label="Zoom ' + (u.zoom ? 'out' : 'in') + '" aria-pressed="' + u.zoom + '"')}
    <div class="reader-info">
      <div class="reader-stats">
        <div>
          <strong class="rarity-${rarity?.tier || 'other'}">${escapeText(rarity?.label || 'Unrated')}</strong>
          <small>${escapeText(stats.filter(Boolean).join(' · '))}</small>
        </div>
        <div>
          ${marketLine(c, 'pull')}
          <small>${own ? own.count + (own.count === 1 ? ' copy' : ' copies') : 'Missing'}</small>
        </div>
      </div>
      <div class="reader-actions">
        ${btn('Details', 'card-info', 'gold')}
        ${btn(glyph('zoom') + 'Full view', 'inspect-card')}
        ${set.id === 'archive' ? '' : btn(photoIds.has(c.id) ? 'Edit image' : 'Add image', 'photo')}
      </div>
      ${own ? `<div class="reader-actions">${binderChoice(c, saved)}
        ${extraCopies(s, c.id) ? btn('Sell extra · +1', 'toss-one') : ''}</div>` : ''}
    </div>
  </article>`;
}
export function fullInspect(s, u) {
  const c = cardById[u.card],
    set = setById[c.series],
    meta = cardMeta(c),
    rarity = rarityInfo(c);
  const details = [
    rarity?.label,
    meta?.hp !== undefined && meta?.hp !== null ? meta.hp + ' HP' : '',
    meta?.types?.join(' / '),
    meta?.illustrator,
    meta?.variants?.length ? variantText(c) : '',
  ]
    .filter(Boolean)
    .join(' · ');
  return `<div class="inspection">
    <div><small>${escapeText(set.name)} · #${escapeText(c.num)}</small><h2>${escapeText(c.name)}</h2></div>
    <div class="card-lightbox">${cardFace(c, true, u.showBack)}</div>
    <div><p>${u.showBack ? 'Card back' : escapeText(cardSourceText(c, true))}</p>${details ? `<p class="lightbox-meta">${escapeText(details)}</p>` : ''}</div>
  </div>`;
}
function map(s) {
  return (
    heading(
      'Adventure map',
      'Learning regions',
      s.stage + ' of 18 stages complete',
    ) +
    `<div class="trail">${series.map((set, i) => `<section class="region" data-series="${set.id}"><small>${icon(set.id)} Region ${i + 1}</small><h2>${set.region}</h2><div class="stages">${[0, 1, 2].map((n) => btn((i * 3 + n < s.stage ? '✓ ' : '') + 'Stage ' + (n + 1), 'stage/' + (i * 3 + n), '', i * 3 + n > s.stage ? 'disabled' : '')).join('')}</div></section>`).join('')}</div>`
  );
}
function dailyQuests(s) {
  const { leo } = s.daily;
  const level = Math.min((s.journey.gymWins?.length ?? 0) + 1, levelsPerMap);
  const resume = s.session || s.journey.run || (s.reveal && s.reveal.phase !== 'results');
  const claimed = leo && leo !== 'ready';
  const prize = claimed && productFor(leo.product);
  const next = resume ? 'Resume game' : level === levelsPerMap ? 'Challenge Leo' : 'Play level ' + level;
  const action = claimed ? btn('Open Stash', 'stash') : leo
    ? btn('Claim bundle', 'claim/leo', 'gold') : btn(next, 'quest-leo', 'gold');
  return `<div class="leo-daily">
    ${claimed ? '<span class="prize-art">' + prizeArt(prize, leo.pack) + '</span>' : '<span class="campus-master"></span>'}
    <div><small>${claimed ? 'Won today' : leo ? 'You did it!' : 'Level 7 • Gym leader'}</small>
    <h2>${claimed ? prize.name : 'Beat Master Leo'}</h2>
    <p>${claimed ? prize.count + ' packs' : leo ? 'Your bonus is ready!' : 'Win a mystery bundle!'}</p>${action}</div>
  </div><div class="daily-list">${quests.map(([id, label, goal], i) => {
    const count = Math.min(s.daily[id], goal);
    const done = s.daily.claimed.includes(id);
    const reward = count === goal;
    return `<div class="daily-task" data-task="${id}">
      <span aria-hidden="true">${['★','+','−'][i]}</span>
      <div><b>${label}</b><small>+${rules.questPoints} points</small>
      <div>${progress(count, goal, label)} ${count}/${goal}</div></div>
      ${done ? btn('✓ Done', '', '', 'disabled') : reward ? btn('Claim','claim/' + id,'gold')
        : btn(resume ? 'Resume' : 'Play', 'quest-play/' + id)}
    </div>`;
  }).join('')}</div>`;
}
function questsView(s, u) {
  const today = !u.weekly;
  const done = Number(!!s.daily.leo) + quests.filter(([id,,goal]) => s.daily[id] >= goal).length;
  return `<div class="quest-heading"><h1>Quests</h1><b>${done} / 4 done today</b></div>
    <div class="duo quest-switch">${btn('Today', 'quest-tab/day', today ? 'gold' : '', `aria-pressed="${today}"`)}
    ${btn('This week', 'quest-tab/week', today ? '' : 'gold', `aria-pressed="${!today}"`)}</div>
    ${today ? dailyQuests(s) : weeklyView(s)}
    <div class="duo quest-more">${btn('Challenges', 'challenges') + btn('Achievements', 'achievements')}</div>`;
}
function achievementView(s) {
  return (
    heading(
      'Achievements',
      'Milestones',
      s.badges.length + ' of ' + badges.length + ' earned',
    ) +
    '<div class="duo">' + btn('My progress','journey','gold') + btn('My balls','vault') + '</div>' +
    badges
      .map(
        ([id, name]) =>
          `<div class="medal" data-earned="${s.badges.includes(id)}">${icon(s.badges.includes(id) ? 'star' : 'lock')} <span>${name}</span><small>${s.badges.includes(id) ? 'Earned' : 'Locked'}</small></div>`,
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
    `<div class="panel"><label>Display name<input id="nickname" maxlength="24" value="${escapeText(s.name)}" autocomplete="off"></label>${btn('Save name', 'name', 'wide')}<h2>Avatar</h2><div class="avatars">${series.map((set, i) => btn(avatar(i) + '<span class="symbol-label">' + (i + 1) + '</span>', 'avatar/' + i, i === s.avatar ? 'chosen' : '', 'aria-pressed="' + (i === s.avatar) + '"')).join('')}</div>${row('Level ' + levelOf(s.journey.lifetimePoints), s.journey.lifetimePoints.toLocaleString('en-US') + ' points earned')}${row('Distinct cards', unique(s))}${row('Questions solved', s.solved)}</div>` +
    btn('Learning dashboard', 'dashboard', 'gold wide') +
    btn('Achievements', 'achievements', 'wide')
  );
}
function settings(s) {
  const t = s.settings;
  return (
    heading('Settings', 'Play preferences') +
    btn('How to play · Practice tour', 'guide', 'wide gold') +
    `<div class="panel stack">${Object.entries({
      homeMusic: 'Home music · Breath and Wood',
      music: 'Game music volume',
      sound: 'Effects volume',
    }).map(([k, label]) => `<label>${label}<input data-field="${k}" type="range" min="0" max="100" value="${t[k]}"></label>`).join('')}${select(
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
    )}${check('Holographic lighting', 'holo', t.holo)}${check('Vibration', 'haptics', t.haptics)}${check('Show hint button', 'hints', t.hints) + check('Automatically move to the next question', 'autoAdvance', t.autoAdvance)}${check('High contrast', 'contrast', t.contrast)}</div><div class="duo">${btn('Export save', 'export')}${btn('Import save', 'import')}</div>` +
    (() => {
      const status = catalogStatus();
      return `<div class="tcgdex-panel"><small class="tcgdex-status" data-tcgdex-status>TCGdex catalog · ${status.detailsCount.toLocaleString('en-US')} cards synced · ${status.imageCount.toLocaleString('en-US')} official images${status.syncedAt ? ' · ' + escapeText(status.syncedAt.slice(0, 10)) : ''}</small>${btn('Check TCGdex updates', 'tcgdex-sync', 'link')}</div>`;
    })() +
    btn('Player profile', 'profile', 'wide') +
    btn('Reset progress', 'reset', 'link') +
    (window.parent !== window ? btn('Exit to Games', 'exit', 'wide') : '')
  );
}
export function screen(s, u) {
  switch (u.page) {
    case 'home':
      return deskHome(s);
    case 'campus':
      return campus(s);
    case 'modes':
      return modeScreen(s, u);
    case 'difficulty':
      return difficulty(s, u);
    case 'packs':
      return packsScreen(s, u);
    case 'products':
      return productShelf(s, u);
    case 'product':
      return productDetail(s, u.product);
    case 'round':
      return round(s, u);
    case 'unlocked':
      return unlocked(s, u);
    case 'reveal':
      return reveal(s);
    case 'prints':
      if (u.dex === 'packs') return `<div class="dex-packs">${packGallery(s, true)}</div>`;
      return (
        '<print-binder data-dex="' + escapeText(u.dex || '') + '" data-lang="' +
        setById[s.selected].lang +
        '" data-set="' +
        escapeText(u.photoSet || '') +
        '" data-card="' +
        escapeText(u.photo || '') +
        '"></print-binder>'
      );
    case 'collection':
      return collection(s, u);
    case 'my-binder':
      return myBinder(s, u);
    case 'detail':
      return detail(s, u);
    case 'map':
      return map(s);
    case 'quests':
      return questsView(s, u);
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
