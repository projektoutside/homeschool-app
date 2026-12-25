import { furniture, display, ornaments, sprite, walls } from './desk-art.mjs';
import { ballStyles, boosterTier, productFor } from './catalog.mjs';
import { productArt } from './products.mjs';
import { deskLuck, offer, ownsProp, packChances, propFor } from './luck.mjs';
import { portrait } from './companion.mjs';
import { ballInventory } from './ball-cooldowns.mjs';
import { cashText } from './card-market.mjs';
import { refillPrices, energyRules, extraBolts, lightningMinutes, maxEnergy, upgradeCosts } from './energy.mjs';

const bolt = `<svg class="energy-bolt" viewBox="0 0 34 40" aria-hidden="true">
  <path d="M17 3 4 23h11l-4 15 20-24H20l7-11Z" fill="#ea7810" stroke="#ff990f" stroke-width="3" stroke-linejoin="round"/>
  <path d="M16 2 3 22h12l-4 15 19-24H19l7-11Z" fill="#ffce23" stroke="#fff6a0" stroke-width="2" stroke-linejoin="round"/>
  <path d="M16 2 3 22l13-6 10-14Z" fill="#fff78a"/>
  <path d="M15 22 30 13 11 37Z" fill="#ffab12"/>
  <path d="M3 22 16 2h10l-9 3Z" fill="white"/>
</svg>`;

export const energyMeter = `<button type="button" class="desk-energy" data-act="energy" aria-haspopup="dialog">
  ${bolt}<b data-bolt-count></b><span data-refill></span>
</button>`;

export function energyInfo(journey) {
  const {capacity, interval, active} = energyRules(journey);
  return `<section class="energy-info">
  <h2>Energy</h2>
  <div>${bolt}<b data-bolt-count></b></div>
  <div class="energy-cells" aria-hidden="true">${'<i></i>'.repeat(capacity)}</div>
  <strong data-refill></strong>
  <div class="energy-shop">
    <b>${points(journey.points)} points</b>
    <div>${Object.entries(refillPrices).map(([kind,cost])=>
      `<button type="button" data-act="refill-energy/${kind}" data-refill-kind="${kind}" disabled>
        ${kind==='one'?'+1 bolt':'Fill to '+capacity}<span>${points(cost)} points</span></button>`).join('')}</div>
  </div>
  <p>Starting a job or trying again costs 1 bolt. Resuming is free.</p>
  <p>You get 1 bolt back every ${interval / 60000} minutes, even when the game is closed.</p>
  ${active ? `<strong>Pikachu · +${extraBolts} max energy</strong>` : ''}
</section>`;
}

export function ballArt(id) {
  const style = ballStyles.find(b => b.id === id);
  return sprite(furniture.find(item => item.id === style.counter).ball, 'circle');
}

export function totalPoints(balance) {
  const score = balance.toLocaleString('en-US');
  return `<div class="desk-points" role="status" aria-atomic="true">
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path fill="#ffb51d" stroke="#fff095" stroke-width="1.8" stroke-linejoin="round" d="M16 2 20.4 11 30 12.5 23 19.5 24.5 29 16 24.5 7.5 29 9 19.5 2 12.5 11.6 11Z"/>
      <path fill="#fff291" d="M16 2V16L2 12.5 11.6 11ZM30 12.5 16 16 24.5 29 23 19.5Z"/>
      <path fill="#f68b0b" d="M16 16 16 24.5 7.5 29Z"/>
    </svg>
    <span>Total Points</span><b style="--digits:${score.length}">${score}</b>
  </div>`;
}

const points = n => '★ ' + n.toLocaleString('en-US');
function tile(name, action, art, tone, note = '', selected = false) {
  return `<button type="button" class="shop-tile" ${action} aria-label="${name}" style="--tint:${tone}"${selected ? ' aria-pressed="true"' : ''}>
    <span class="shop-art" aria-hidden="true">${art}</span>
    <span class="shop-caption"><span class="shop-name">${name}</span>${note && '<small>' + note + '</small>'}</span>
  </button>`;
}

function categories(setId) {
  const props = portrait(display);
  const paper = '<span class="shop-landscape"><i></i></span>';
  const balls = `<span class="shop-balls">${ballArt('blue')}${ballArt('yellow')}${ballArt('red')}</span>`;
  return [
    tile('Props', 'data-shop="props"', props, '#55edc4','Luck &amp; energy'),
    tile('Wallpaper', 'data-shop="wallpaper"', paper, '#cb9eff','Free room styles'),
    tile('Poke Balls', 'data-shop="balls"', balls, '#ff8985','Summon a pack'),
    tile('Card Packs', 'data-act="products"', productArt(productFor('booster'), boosterTier(setId) ? setId : 'sv08'), '#72caff','Cash or points'),
  ].join('');
}

function propShelf(j, items) {
  const level = j.lightning?.level ?? 0;
  const price = upgradeCosts[level];
  const steps = upgradeCosts.map((_, i) => `<i${i < level ? ' class="lit"' : ''}></i>`).join('');
  return ornaments.map(item => {
    if (item.cost) {
      const owned = ownsProp(j, item);
      const action = owned ? `data-prop-choice="${item.id}"` : `data-act="shop-offer/${item.id}"`;
      const label = owned ? (items[item.id]?.hidden ? 'Show again' : 'Edit') : 'Buy · ' + points(item.cost);
      return `<section class="bolt-shelf sky-shelf" data-companion="${item.id}">
        <button type="button" class="bolt-item" ${action}>
          ${portrait(item)}
          <span><b>${item.name}</b><span>+${item.luck}% Luck</span><small>${label} ›</small></span>
        </button>
      </section>`;
    }
    const note = items[item.id]?.hidden ? 'Place on desk' : 'On desk · Edit';
    return `<section class="bolt-shelf">
      <button type="button" class="bolt-item" data-prop-choice="${item.id}">
        ${portrait(item)}
        <span><b>${item.name}</b><span>+${item.luck}% Luck</span><small>${note} ›</small></span>
      </button>
      <div class="bolt-upgrades">
        ${!j.lightning ? `<b>⚡ Attack &amp; +${extraBolts} energy</b><small>${j.pikachuPackClaimed ? 'Free pack claimed' : '+1 First Edition pack'}</small>
          <button type="button" data-act="shop-offer/lightning">Unlock · ${points(offer('lightning').cost)}</button>`
        : `<div><b>⚡ +${extraBolts} max energy</b><b>${lightningMinutes(level)} min / bolt</b>
          <span class="bolt-steps" aria-hidden="true">${steps}</span>
          <small>Level ${level}/${upgradeCosts.length}</small></div>
          ${price ? `<button type="button" data-act="upgrade-lightning">Upgrade · ${points(price)}</button>` :
            '<b class="bolt-max">Max level</b>'}`}
      </div>
    </section>`;
  }).join('');
}

function ballShelf(j) {
  const inventory = ballInventory(j);
  const {total} = deskLuck(j.charms);
  return ballStyles.map(ball => {
    const {id, name, glow} = ball;
    const odds = packChances(ball,total);
    const note = odds.length === 1 ? 'Always Mythical' : odds[0].name + ' or better';
    return tile(name, `data-act="shop-offer/${id}"`,
      ballArt(id) + `<span class="luck-tag" data-ball-stock="${id}">×${inventory[id]}</span>`, glow, note + '<br>' + points(offer(id).cost));
  }).join('');
}

export function rewardPreview(item, j) {
  const {id, kind, name, cost} = item;
  const affordable = j.points >= cost;
  const prop = kind === 'prop' ? propFor(id) : display;
  const art = kind === 'ball' ? ballArt(id) : portrait(prop);
  let text;
  if (kind === 'prop') {
    text = `<b class="unlock-cost">★ ${cost.toLocaleString('en-US')} points</b>
      Get <b>+${prop.luck}% Luck</b> while ${name} is on display.<br>Tap ${name} for ${prop.move}!`;
  } else if (kind === 'upgrade') {
    const level = j.lightning.level;
    text = `<b>Level ${level + 1} · ${lightningMinutes(level)} → ${lightningMinutes(level + 1)} minutes</b><br>
      Get each energy bolt 1 minute sooner, even when Pikachu is put away.`;
  } else if (kind === 'power') {
    const max = maxEnergy + extraBolts;
    text = `<b class="unlock-cost">★ ${cost.toLocaleString('en-US')} points</b>
      Tap Pikachu for a lightning attack!<br><b>+${extraBolts} max energy</b> · Start at ${max}/${max}.<br>
      ${j.pikachuPackClaimed ? 'You already received your free pack for this game.' :
        '<b>1 sealed 1999 1st Edition Base Set pack</b><br>Once per game. You can’t gift or trade this pack.'}`;
  } else text = `<span data-ball-wait="${id}"></span>`;
  const chances = kind === 'ball' ? packChances(ballStyles.find(b => b.id === id), deskLuck(j.charms).total) : [];
  return `<div class="reward-preview"><div class="shop-art">${art}</div><h2>${kind === 'upgrade' ? 'Upgrade Pikachu' : name}</h2><p>${text}</p>
    ${chances.map(t => `<div class="row" style="color:${t.color}">${t.name}<b>${t.chance}%</b></div>`).join('')}
    <strong data-offer-cost>${points(j.points)} · ${affordable ? points(j.points-cost) + ' left after buying' : points(cost-j.points) + ' more needed'}</strong></div>`;
}

export function shopView(page, layout, set, photo, j) {
  const score = deskLuck(j.charms);
  let title, hint, tiles, extra = '';
  switch (page) {
    case 'props':
      title = 'Props';
      hint = 'Show your props to add their Luck together!';
      tiles = propShelf(j, layout.items);
      extra = '<button type="button" data-desk="showcase">Card display</button>';
      break;
    case 'wallpaper':
      title = 'Wallpaper';
      hint = 'Try a look for free. Tap Save to keep it.';
      tiles = walls.map(({id, name, paint}) =>
        tile(name, `data-paper-choice="${id}"`, `<span class="shop-paper" data-sample="${id}" style="background-image:${paint}"></span>`, '#ba91ff','',layout.wall === id)).join('');
      if (photo) tiles += tile('My photo', 'data-paper-choice="photo"', `<span class="shop-paper" style="background-image:url('${photo}')"></span>`, '#ba91ff','',layout.wall === 'photo');
      extra = '<button type="button" data-desk="shop-photo">Choose a photo…</button>';
      break;
    case 'balls':
      title = 'Poke Balls';
      hint = 'Hold one of each. Wait for a free refill or buy one now.';
      tiles = ballShelf(j);
      break;
    default:
      title = 'Poke Shop';
      tiles = categories(set);
      extra = '<div class="duo shop-more"><button type="button" data-act="jobs">Earn points</button><button type="button" data-act="market">More prizes ›</button></div>';
  }
  return `<div class="shop-header">
    ${page ? '<button type="button" data-desk="shop-back" aria-label="Back to shop">‹</button>' : ''}
    <h2 id="shop-title">${title}</h2>
    <button type="button" data-desk="close" aria-label="Close shop">×</button>
  </div>
  <div class="shop-wallet"><b>${points(j.points)} points</b><b class="pack-cash">Cash ${cashText(j.cashCents)}</b><span>✦ Luck ${score.total}%</span></div>
  ${hint ? '<p>' + hint + '</p>' : ''}
  <div class="shop-grid">${tiles}</div>${extra}`;
}
