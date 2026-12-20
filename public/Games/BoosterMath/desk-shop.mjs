import { furniture, lightning, ornaments, sprite, walls } from './desk-art.mjs';
import { ballStyles, boosterTier, productFor } from './catalog.mjs';
import { productArt } from './products.mjs';
import { luckyProps, deskLuck, ownsProp, offer, packChances } from './luck.mjs';
import { propArt } from './prop-art.mjs';
import { ballInventory } from './ball-cooldowns.mjs';
import { cashText } from './card-market.mjs';
import { energyRules, extraBolts, lightningMinutes, maxEnergy, upgradeCosts } from './energy.mjs';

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
  <p>Starting a job or trying again costs 1 bolt. Resuming is free.</p>
  <p>You get 1 bolt back every ${interval / 60000} minutes, even when the game is closed.</p>
  ${active ? `<strong>Lightning Bolt · +${extraBolts} max energy</strong>` :
    journey.lightning ? '<p>Place your Lightning Bolt on the desk to turn it on.</p>' : ''}
</section>`;
}

export function ballArt(id) {
  const style = ballStyles.find(b => b.id === id);
  return sprite(furniture.find(item => item.id === style.counter).ball, 'circle');
}

const prop = id => {
  const item = ornaments.find(p => p.id === id);
  return `<span class="shop-object" data-object="${id}" style="aspect-ratio:${item.rect[2]}/${item.rect[3]}">${sprite(item.rect, item.path)}</span>`;
};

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
  const props = '<span class="shop-twins">' + propArt(luckyProps[0],'title') + propArt(luckyProps[2],'title') + '</span>';
  const paper = '<span class="shop-landscape"><i></i></span>';
  const balls = `<span class="shop-balls">${ballArt('blue')}${ballArt('yellow')}${ballArt('red')}</span>`;
  return [
    tile('Props', 'data-shop="props"', props, '#55edc4','Luck &amp; energy'),
    tile('Wallpaper', 'data-shop="wallpaper"', paper, '#cb9eff','Free room styles'),
    tile('Poke Balls', 'data-shop="balls"', balls, '#ff8985','Summon a pack'),
    tile('Card Packs', 'data-act="products"', productArt(productFor('booster'), boosterTier(setId) ? setId : 'sv08'), '#72caff','Cash + points'),
  ].join('');
}

function lightningShelf(j, items) {
  const owned = !!j.lightning;
  const level = j.lightning?.level ?? 0;
  const price = upgradeCosts[level];
  const action = owned ? 'data-prop-choice="lightning"' : 'data-act="shop-offer/lightning"';
  const note = owned ? items.lightning?.hidden ? 'Place on desk' : 'On desk · Edit' : points(lightning.cost) + ' points';
  const steps = upgradeCosts.map((_, i) => `<i${i < level ? ' class="lit"' : ''}></i>`).join('');
  return `<section class="bolt-shelf">
    <button type="button" class="bolt-item" ${action}>
      ${propArt(lightning, 'shop')}
      <span><b>Lightning Bolt</b>
        <span>+${extraBolts} max energy</span>
        <small>${note} ›</small>
      </span>
    </button>
    ${owned ? `<div class="bolt-upgrades">
      <div><b>${lightningMinutes(level)} min / bolt</b>
        <span class="bolt-steps" aria-hidden="true">${steps}</span>
        <small>Level ${level}/${upgradeCosts.length}</small>
      </div>
      ${price ? `<button type="button" data-act="upgrade-lightning">Upgrade · ${points(price)}</button>` :
        '<b class="bolt-max">Max level</b>'}
    </div>` : ''}
  </section>`;
}

function propShelf(j, items) {
  return ornaments.map(item => {
    if (item === lightning) return lightningShelf(j, items);
    const {id, name, color, luck, cost} = item;
    const owned = ownsProp(j, item);
    const active = !items[id]?.hidden;
    const action = owned ? `data-prop-choice="${id}"` : `data-act="shop-offer/${id}"`;
    const note = owned ? active ? 'On desk · Edit' : 'Place on desk' : points(cost);
    const badge = item.classic && !j.starterKit ? '' : `<span class="luck-tag">+${luck}% Luck</span>`;
    return tile(name, action, badge + (item.classic ? prop(id) : propArt(item,'shop')), color || '#79caff', note);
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
  const art = item.classic ? prop(id) : kind === 'ball' ? ballArt(id) : propArt(item,'preview');
  let text;
  if (kind === 'upgrade') {
    const level = j.lightning.level;
    text = `<b>Level ${level + 1} · ${lightningMinutes(level)} → ${lightningMinutes(level + 1)} minutes</b><br>
      Get each bolt 1 minute sooner while this prop is on your desk.`;
  } else if (id === lightning.id) {
    text = `Save it on your desk for +${extraBolts} max energy. The first time fills you up to ${maxEnergy + extraBolts}/${maxEnergy + extraBolts}!
      Upgrade it ${upgradeCosts.length} times to refill every ${lightningMinutes(upgradeCosts.length)} minutes.`;
  } else text = kind === 'prop' ? `+${item.luck}% Luck. Place it with other lucky props, then save your desk.` :
    `<span data-ball-wait="${id}"></span>`;
  const chances = kind === 'ball' ? packChances(ballStyles.find(b => b.id === id), deskLuck(j.charms).total) : [];
  return `<div class="reward-preview"><div class="shop-art">${art}</div><h2>${name}</h2><p>${text}</p>
    ${chances.map(t => `<div class="row" style="color:${t.color}">${t.name}<b>${t.chance}%</b></div>`).join('')}
    <strong data-offer-cost>${points(j.points)} · ${affordable ? points(j.points-cost) + ' left after buying' : points(cost-j.points) + ' more needed'}</strong></div>`;
}

export function shopView(page, layout, set, photo, j) {
  const score = deskLuck(j.charms);
  let title, hint, tiles, extra = '';
  switch (page) {
    case 'props':
      title = 'Props';
      hint = 'Save props on your desk to power them up. Your best 3 lucky neighbors count.';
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
      if (ownsProp(j, ornaments.find(p => p.id === 'lamp')))
        extra = '<button type="button" data-shop="lamps">Change lamp color · Free</button>';
      break;
    case 'lamps':
      title = 'Desk lamp';
      hint = 'Try a color for free. Your ball count stays the same.';
      tiles = ballStyles.map(({id, name, glow}) =>
        tile(name, `data-ball-choice="${id}"`, ballArt(id), glow, '', (layout.items.lamp?.ball || 'red') === id)).join('');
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
