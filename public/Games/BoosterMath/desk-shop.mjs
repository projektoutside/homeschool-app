import { furniture, ornaments, sprite, walls } from './desk-art.mjs';
import { ballStyles, boosterTier, productFor } from './catalog.mjs';
import { productArt } from './products.mjs';

export function ballArt(id) {
  const style = ballStyles.find(b => b.id === id);
  return sprite(furniture.find(item => item.id === style.counter).ball, 'circle');
}

const prop = id => {
  const item = ornaments.find(p => p.id === id);
  return `<span class="shop-object" data-object="${id}" style="aspect-ratio:${item.rect[2]}/${item.rect[3]}">${sprite(item.rect, item.path)}</span>`;
};

export function totalPoints(xp) {
  const score = xp.toLocaleString('en-US');
  return `<div class="desk-points" role="status" aria-atomic="true">
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path fill="#ffb51d" stroke="#fff095" stroke-width="1.8" stroke-linejoin="round" d="M16 2 20.4 11 30 12.5 23 19.5 24.5 29 16 24.5 7.5 29 9 19.5 2 12.5 11.6 11Z"/>
      <path fill="#fff291" d="M16 2V16L2 12.5 11.6 11ZM30 12.5 16 16 24.5 29 23 19.5Z"/>
      <path fill="#f68b0b" d="M16 16 16 24.5 7.5 29Z"/>
    </svg>
    <span>Total Points</span><b style="--digits:${score.length}">${score}</b>
  </div>`;
}

function tile(name, action, art, tone, selected = false) {
  return `<button type="button" class="shop-tile" ${action} style="--tint:${tone}"${selected ? ' aria-pressed="true"' : ''}>
    <span class="shop-art" aria-hidden="true">${art}</span>
    <span class="shop-name">${name}</span>
  </button>`;
}

function categories(setId) {
  const props = `<span class="shop-props">${prop('plant')}${prop('pencils')}</span>`;
  const paper = '<span class="shop-landscape"><i></i></span>';
  const balls = `<span class="shop-balls">${ballArt('blue')}${ballArt('yellow')}${ballArt('red')}</span>`;
  return [
    tile('Props', 'data-shop="props"', props, '#30d496'),
    tile('Wallpaper', 'data-shop="wallpaper"', paper, '#af84ff'),
    tile('Poke Balls', 'data-shop="balls"', balls, '#ff6560'),
    tile('Card Packs', 'data-act="products"', productArt(productFor('booster'), boosterTier(setId) ? setId : 'sv08'), '#53bdff'),
    '<button type="button" class="point-shop" data-act="market">★ Point shop</button>',
  ].join('');
}

export function shopView(page, layout, set, photo) {
  let title, hint, tiles, extra = '';
  switch (page) {
    case 'props':
      title = 'Props';
      hint = 'Pick a prop to place on your desk.';
      tiles = ornaments.map(({id, name}) =>
        tile(name, `data-prop-choice="${id}"`, prop(id), '#42daa8')).join('');
      extra = '<button type="button" data-desk="showcase">Card display</button>';
      break;
    case 'wallpaper':
      title = 'Wallpaper';
      hint = 'Pick a background to try.';
      tiles = walls.map(({id, name, paint}) =>
        tile(name, `data-paper-choice="${id}"`, `<span class="shop-paper" data-sample="${id}" style="background-image:${paint}"></span>`, '#ba91ff', layout.wall === id)).join('');
      if (photo) tiles += tile('My photo', 'data-paper-choice="photo"', `<span class="shop-paper" style="background-image:url('${photo}')"></span>`, '#ba91ff', layout.wall === 'photo');
      extra = '<button type="button" data-desk="shop-photo">Choose a photo…</button>';
      break;
    case 'balls':
      title = 'Poke Balls';
      hint = 'Pick a ball for your desk lamp.';
      tiles = ballStyles.map(({id, name}, i) =>
        tile(name, `data-ball-choice="${id}"`, ballArt(id), ['#ff6555','#56bfff','#ffce47','#bd84ff'][i], (layout.items.lamp?.ball || 'red') === id)).join('');
      break;
    default:
      title = 'Poke Shop';
      tiles = categories(set);
  }
  return `<div class="shop-header">
    ${page ? '<button type="button" data-desk="shop-back" aria-label="Back to shop">‹</button>' : ''}
    <h2 id="shop-title">${title}</h2>
    <button type="button" data-desk="close" aria-label="Close shop">×</button>
  </div>
  ${hint ? '<p>' + hint + '</p>' : ''}
  <div class="shop-grid">${tiles}</div>${extra}`;
}
