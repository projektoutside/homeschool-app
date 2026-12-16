// The shared SVG artwork is built once. The figure and badge come from the
// supplied collector desk. These are desk previews, separate from product photos.
import { escapeText, setById } from './library.mjs';

const colors = {
  cherry: ['#ffbf50', '#fa2449', '#6a104b', '#1c102d'],
  surf: ['#61fffb', '#087dff', '#183896', '#081739'],
  storm: ['#fff6a4', '#ffae0a', '#71451a', '#14121e'],
  aura: ['#ffbcff', '#da34ff', '#6020ae', '#180d48'],
  jade: ['#e7ff91', '#17dec2', '#046d7e', '#10273f'],
};

const use = (id, x = 0, y = 0, scale = 1) =>
  `<use href="#bm-${id}" transform="translate(${x} ${y}) scale(${scale})"/>`;
const paint = id => `url(#bm-${id})`;
const group = (id, body) => `<g id="bm-${id}">${body}</g>`;
const rect = (w, h, fill, x = 0, y = 0, r = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}" fill="${fill}"/>`;
function gradient(id, stops, direction = 'x2="1" y2="1"') {
  return `<linearGradient id="bm-${id}" ${direction}>${stops.map((color, i) =>
    `<stop offset="${i / (stops.length - 1)}" stop-color="${color}"/>`
  ).join('')}</linearGradient>`;
}
function word(text, x, y, size, fill = '#fff6cb') {
  return `<text x="${x}" y="${y}" text-anchor="middle" font-family="Arial, sans-serif"
    font-size="${size}" font-weight="900" letter-spacing=".4" fill="${fill}">${text}</text>`;
}

function materials() {
  const metal = ['#722e13','#ffca4f','#fffed3','#efb640','#ae540f','#ffe66f','#ffffcd'];
  const palettes = Object.entries(colors).map(([id, [light, mid, low, ink]]) =>
    gradient(id, [ink, low, mid, light, mid, low, ink], 'x1="0" y1=".2" x2="1" y2=".72"') +
    gradient(id + '-side', [low, ink, low], 'x2="0" y2="1"')
  );
  return `${palettes.join('')}
    ${gradient('gold', metal)}
    ${gradient('pearlescent', ['#86ceff','#faf6ff','#cbb0ff','#ffffff','#6ff1ff','#ffc1e6','#fff2ad'])}
    ${gradient('steel', ['#47506c','#fff','#818499','#dce9ff','#5d6277','#fff','#292b47'])}
    ${gradient('shade', ['#050423b0','#ffffff53','#ffffff00','#00032430','#00032488'])}
    ${gradient('glass', ['#ffffff00','#ffffff06','#ffffff42','#ffffff04','#ffffff00','#ffffff35','#ffffff02'], 'x1=".08" y1="0" x2=".94" y2=".35"')}
    ${gradient('folds', ['#050325ae','#ffffff80','#1006316b','#ffffff30','#ffffff00','#ffffff00','#ffffff14','#04042866','#ffffff88','#11052790'], 'x2="1" y2="0"')}
    ${gradient('ink', ['#272948','#070618','#251238'])}
    <pattern id="bm-crimp" width="3" height="5" patternUnits="userSpaceOnUse">
      <path d="M0 0V5" stroke="#010421" stroke-width="1.6"/><path d="M1 0V5" stroke="#fff" opacity=".68"/>
    </pattern>
    <pattern id="bm-foil" width="23" height="17" patternUnits="userSpaceOnUse">
      <path d="M0 0H23L9 8Z M9 8L23 17H0Z" fill="#fff" opacity=".14"/>
      <path d="M0 0L9 8L0 17Z" fill="#101853" opacity=".14"/>
    </pattern>
    <clipPath id="bm-figure-cut"><path d="M7 0Q25 12 32 29Q49 22 62 31Q78 18 102 18Q93 35 68 39Q76 60 65 69L69 85L65 95Q77 108 67 118L69 122L53 122L48 116L29 116L27 121L12 120L15 114Q2 102 15 88L22 69Q11 60 22 35Q7 25 7 0Z M12 86L7 103L1 99L6 89L4 84L13 65L16 72Z"/></clipPath>
    ${group('figure', `<image href="art/collector-room.png" x="-936" y="-622" width="1086" height="1448" clip-path="url(#bm-figure-cut)"/>`)}
    ${group('ball', '<image href="art/badge.svg" width="64" height="64"/>')}
    ${group('spark', '<path d="M0 -10Q1 -1 8 0Q1 1 0 10Q-1 1 -8 0Q-1 -1 0 -10" fill="white"/>')}
    ${group('rays', Array.from({length: 18}, (_,i) =>
      `<path d="M-4 -32L-7 -${i % 2 ? 84 : 59}L4 -39Z" transform="rotate(${20*i})" fill="#fff" opacity=".52"/>`
    ).join(''))}
    ${group('coin', `<circle r="27" cx="28" cy="28" fill="${paint('gold')}" stroke="#fef6c5"/>
      <circle r="23" cx="28" cy="28" fill="none" stroke="#693b02" stroke-width="1.4"/>
      ${use('ball',8,8,.625)}${use('spark',11,12,.65)}`)}
    ${group('promo', `${rect(70,96,paint('gold'),0,0,4)}${rect(64,90,paint('surf'),3,3,2)}
      ${rect(56,54,paint('ink'),7,12)}${use('rays',35,39,.32)}${use('figure',14,13,.41)}
      ${rect(54,4,'#fffbb3',8,5)}${rect(54,19,'#fffae7',8,69,2)}
      <path d="M12 74H56M12 79H48M12 84H51" stroke="#807894" stroke-width="2"/>
      ${rect(70,96,paint('glass'),0,0,4)}`)}
  `;
}

function foil(tone) {
  const film = `var(--pack-film,${paint(tone)})`;
  const crimp = y => rect(138,15,film,1,y) + rect(138,15,paint('crimp'),1,y);
  return group('foil-' + tone, `
    ${rect(134,222,film,3,9,5)}${rect(134,222,paint('foil'),3,9,5)}
    ${use('rays',69,117,.8)}
    <path d="M5 17L45 76L26 57L65 109L4 72M136 49L93 97L124 80L76 132L136 103M4 195L49 133L27 154L33 133L4 151" fill="${paint('pearlescent')}" opacity=".77"/>
    <path d="M3 166L33 153L103 168L137 136V222H3Z" fill="${paint('ink')}" opacity=".92"/>
    <path d="M5 174L52 154L89 167L136 145" fill="none" stroke="${paint('gold')}" stroke-width="4"/>
    ${use('figure',18,49,1)}
    <g transform="translate(70 40) skewX(-9)">
      <path d="M-61 -15H60L52 8L0 16L-55 9Z" fill="#110d37" stroke="${paint('gold')}" stroke-width="2"/>
      ${word('BOOSTER',0,5,20,paint('gold'))}
    </g>
    <path d="M17 174L70 166L123 174L115 195L70 200L25 195Z" fill="#221139" stroke="${paint('gold')}" stroke-width="2"/>
    <g style="display:var(--foil-title,initial)">${word('COLLECTOR',70,189,14,paint('pearlescent'))}</g>
    ${use('spark',27,88,.85)}${use('spark',107,125,.6)}${use('spark',122,37,.73)}
    ${crimp(1)}${crimp(224)}
    <path d="M1 16H139M1 224H139" stroke="#fff8d7" opacity=".77"/>
    <g opacity=".7">${rect(134,218,paint('folds'),3,11,4)}</g>
    ${rect(134,218,paint('glass'),3,11,4)}
  `);
}

// Project three faces in the same coordinates so the edges meet at any size.
function carton(w, h, depth, tone, face, top, spine) {
  const x = (320 - w + depth) / 2;
  const y = (240 - h + depth * .38 + w * .065) / 2;
  return `<g transform="translate(${x} ${y})" stroke-linejoin="round">
    <g transform="matrix(1 -.065 -1 -.38 0 0)">
      ${rect(w,depth,paint(tone))}${top || rect(w,depth,paint('foil'))}
      ${rect(w,depth,'#ffffff35')}
    </g>
    <g transform="matrix(1 .38 0 1 ${-depth} ${-depth*.38})">
      ${rect(depth,h,paint(tone + '-side'))}
      ${spine || use('ball',depth*.12,h*.48-depth*.38,depth*.76/64)}
      ${rect(depth,h,paint('shade'))}
    </g>
    <g transform="skewY(-3.72)">
      ${rect(w,h,paint(tone))}${face}
      ${rect(w,h,paint('glass'))}
      <rect width="${w}" height="${h}" fill="none" stroke="#fff6ce" opacity=".65" stroke-width="1.4"/>
    </g>
  </g>`;
}

function windowBox(tone, premium) {
  const w = premium ? 266 : 244, h = premium ? 150 : 136;
  return carton(w,h,28,tone,`
    ${rect(w,h,paint('foil'))}
    ${rect(w-20,h-37,paint('gold'),10,10,9)}
    ${rect(w-25,h-42,paint('ink'),12.5,12.5,7)}
    ${[0,1,2,3].map((n) => use('foil-'+(n%2?'surf':'cherry'),17+n*(premium?46:40),15,premium ? .43 : .38)).join('')}
    ${premium ? use('promo',w-89,14,1.08)+use('coin',w-56,h-66,.78) : use('figure',w-93,15,.75)}
    ${use('promo',52,h-97,.73)}
    ${rect(w-25,h-42,paint('glass'),12.5,12.5,7)}
    <path d="M0 ${h-38}L46 ${h-27}H${w-53}L${w} ${h-43}V${h}H0Z" fill="${paint('ink')}"/>
    ${word(premium ? 'PREMIUM COLLECTION' : 'COLLECTION', w/2,h-9,14,paint('gold'))}
    ${use('ball',8,h-42,.58)}${use('spark',w-13,11)}
  `);
}

function hanger(blister) {
  const w = blister ? 254 : 137;
  const h = blister ? 206 : 232;
  const x = w/2;
  return `<g transform="translate(${160-x} ${(240-h)/2})">
    <path d="M8 0H${w-8}Q${w} 0 ${w} 8V${h-8}Q${w} ${h} ${w-8} ${h}H8Q0 ${h} 0 ${h-8}V8Q0 0 8 0
      M${x-20} 12h14a6 5 0 0 1 12 0h14a3 3 0 0 1 0 6h-40a3 3 0 0 1 0 -6Z"
      fill-rule="evenodd" fill="${paint(blister?'jade':'surf')}" stroke="#daf6ff"/>
    ${rect(w,h-24,paint('foil'),0,24,6)}
    ${rect(w-12,h-33,paint('ink'),6,26,8)}
    ${blister ? `${['surf','cherry','aura'].map((id,i)=>use('foil-'+id,12+i*77,34,.54)).join('')}
      ${use('promo',87,77,1.1)}${use('coin',185,133,1)}
      ${rect(w-16,h-38,paint('glass'),8,28,8)}` : `
      ${use('foil-surf',13,30,.79)}
      <path d="M0 92L31 148L16 140L56 204H0M137 62L103 123L118 114L83 202H137" fill="${paint('surf')}"/>
      ${use('ball',49,179,.6)}`}
    <rect x="8" y="28" width="${w-16}" height="${h-38}" rx="7" fill="none" stroke="${paint('pearlescent')}" stroke-width="2.7"/>
    ${use('spark',10,32)}
  </g>`;
}

function tin() {
  const edge = 'M37 0H135L172 36V152L135 189H37L0 152V36Z';
  return `<g transform="translate(60 29) skewY(-5)">
    ${[21,16,13,8,3].map((n,i)=>`<path d="${edge}" fill="${i%2?'#081233':paint('steel')}" transform="translate(${n} ${n*.91})"/>`).join('')}
    <path d="${edge}" fill="${paint('jade')}" stroke="${paint('steel')}" stroke-width="6"/>
    <path d="${edge}" fill="${paint('foil')}" stroke="#fff" stroke-width="1.2"/>
    ${use('rays',86,100,1.05)}
    <circle cx="86" cy="90" r="64" fill="#071c3c" stroke="${paint('gold')}" stroke-width="5"/>
    ${use('promo',47,36,1.12)}
    ${use('ball',62,136,.75)}${use('spark',29,54)}
    <path d="${edge}" fill="${paint('glass')}"/>
  </g>`;
}

function displayBox() {
  // Open display with rows of sealed foil packs behind the lip.
  const row = (x,y) => ['cherry','surf','aura'].map((tone,i)=>
    use('foil-'+tone,x+i*63,y-i*4,.45)).join('');
  return `<g transform="translate(8 7)">
    <path d="M29 152V42L55 18L200 8L227 24V145Z" fill="${paint('surf')}" stroke="#fffeba" stroke-width="2"/>
    ${use('figure',79,5,.84)}
    ${row(32,72)}${row(58,83)}${row(82,96)}
    <path d="M27 92L80 139V224L27 186Z" fill="${paint('surf-side')}" stroke="#90cfff"/>
    ${use('ball',34,142,.59)}
    <g transform="translate(80 138) skewY(-3.72)">
      <path d="M0 0L32 20H163L195 0V86H0Z" fill="${paint('surf')}" stroke="${paint('gold')}" stroke-width="2.5"/>
      ${rect(195,65,paint('foil'),0,21)}
      ${use('ball',71,7,.86)}
      ${word('BOOSTER BOX',98,77,16)}
    </g>
  </g>`;
}

function sealedProducts() {
  const bundle = carton(114,184,65,'surf',`
    ${rect(114,184,paint('foil'))}${use('rays',57,88,.66)}${use('figure',6,22,1)}
    ${rect(114,30,paint('ink'),0,145)}${word('BUNDLE',57,166,17,paint('gold'))}
  `);
  const trainer = carton(191,161,76,'storm',`
    ${rect(191,161,paint('ink'))}${rect(191,161,paint('foil'))}
    <circle cx="97" cy="79" r="66" stroke="${paint('gold')}" stroke-width="3" fill="#0e0e20"/>
    ${use('rays',97,81,.82)}${use('figure',42,8,1.08)}
    ${rect(191,22,paint('gold'),0,134)}${word('ELITE TRAINER BOX',96,150,14,'#140e21')}
    ${use('spark',42,39)}${use('spark',159,93,.7)}
  `,rect(191,76,paint('ink'))+rect(191,76,paint('foil')));
  const ultra = carton(251,125,51,'aura',`
    ${rect(251,125,paint('pearlescent'))}${rect(251,125,paint('foil'))}
    <path d="M0 0H125L43 125H0M251 0H227L117 125H251" fill="${paint('aura')}" opacity=".9"/>
    <path d="M0 12H251M0 17H251M0 103H251M0 108H251" stroke="${paint('gold')}" stroke-width="2"/>
    ${use('rays',126,53,.66)}${use('ball',91,17,1.08)}
    ${rect(197,26,paint('ink'),27,86,4)}
    ${word('ULTRA-PREMIUM',125,105,16,paint('gold'))}
    ${use('spark',103,24)}${use('spark',218,88,.85)}
  `,rect(251,51,paint('pearlescent'))+rect(251,51,paint('foil')));
  const seal = (w,h) => rect(w,h,paint('ink'))+rect(w,3,paint('gold'))+rect(w,3,paint('gold'),0,h-3);
  const shipping = carton(193,144,96,'storm',`
    ${rect(193,144,'#c8905c')}${rect(193,144,paint('shade'))}${seal(193,32)}
    ${rect(193,17,paint('ink'),0,127)}
    ${use('ball',67,36,.85)}${word('BOOSTER CASE',96,106,16,'#351e1d')}
    ${word('6 BOXES',96,121,10,'#351e1d')}
  `,rect(193,96,'#e8bc87')+`<g transform="translate(0 31)">${seal(193,33)}</g>`,
  `${rect(96,144,'#91613b')}${rect(96,31,paint('ink'))}${rect(66,54,'#fffbe5',17,61)}
    ${rect(52,23,paint('crimp'),24,83)}${word('↑ ↑',50,79,18,'#110c17')}`);
  return group('bundle',bundle)+group('trainer',trainer)+group('ultra',ultra)+group('case',shipping);
}

function keepsakes() {
  const sleeve = `<clipPath id="bm-sleeve-cut">${rect(140,193,'white',90,22,8)}</clipPath>
    <image href="art/card-back.png" x="84" y="10" width="152" height="221.5" clip-path="url(#bm-sleeve-cut)"/>`;
  const die = `<path d="M0 25L40 0L104 14L65 41Z" fill="${paint('aura')}" stroke="#faeaff"/>
    <path d="M65 41L104 14V87L65 115Z" fill="${paint('aura-side')}" stroke="#ce81ff"/>
    <path d="M0 25L65 41V115L0 99Z" fill="${paint('aura')}" stroke="#fff"/>
    <g fill="#fff"><circle cx="17" cy="47" r="7"/><circle cx="47" cy="54" r="7"/>
      <circle cx="17" cy="85" r="7"/><circle cx="47" cy="92" r="7"/>
      <ellipse cx="85" cy="64" rx="6" ry="10"/><ellipse cx="51" cy="21" rx="10" ry="5"/></g>`;
  return [
    group('Promo',use('promo',90,24,2)),
    group('Jumbo',use('promo',76,5,2.4)),
    group('Coin',use('coin',48,8,4)),
    group('Dice',`<g transform="translate(60 14) scale(1.9)">${die}</g>`),
    group('Sleeves',use('sleeve-back',-14,12)+use('sleeve-back')),
    group('sleeve-back',sleeve),
    group('Playmat',`<clipPath id="bm-mat-edge"><path d="M0 56L42 0H242L280 56Z"/></clipPath>
      <g transform="translate(20 40) scale(1 2.8)" clip-path="url(#bm-mat-edge)">
      <image href="art/collector-room.png" x="-68" y="-395" width="416" height="724" preserveAspectRatio="none"/></g>`),
  ].join('');
}

export function installPackaging() {
  if (document.getElementById('desk-packaging')) return;
  document.body.insertAdjacentHTML('afterbegin', `<svg id="desk-packaging" width="0" height="0"
    style="position:absolute;pointer-events:none" aria-hidden="true" focusable="false">
    <defs>
      ${materials()}${Object.keys(colors).map(foil).join('')}
      ${group('sleeved', hanger(false))}${group('blister', hanger(true))}
      ${group('tin',tin())}${group('display',displayBox())}
      ${group('collection',windowBox('cherry',false))}
      ${group('premium',windowBox('aura',true))}
      ${sealedProducts()}${keepsakes()}
    </defs>
  </svg>`);
}

export function packagingPreview(type, setId = '') {
  const isPack = type === 'booster';
  const set = setById[setId];
  const themes = Object.keys(colors);
  const seed = Array.from(setId).reduce((sum,c) => sum + c.charCodeAt(0),0);
  const tone = themes[seed % themes.length];
  // Foils visible inside a sleeve, blister or box inherit the loose pack's color.
  const film = set ? `style="--pack-film:${paint(tone)}"` : '';
  let content = use(isPack ? 'foil-' + tone : type);
  if (isPack && set) {
    const title = set.name.toUpperCase();
    const badge = set.lang === 'ja' ? 'JP' : set.lang.toUpperCase();
    const caption = badge + ' · ' + set.code.toUpperCase();
    content += word(escapeText(title),70,188,Math.min(14, 130 / title.length),paint('pearlescent'));
    content += word(escapeText(caption),70,216,Math.min(12, 162 / caption.length));
  }
  return `<svg class="desk-package" data-shape="${type}" data-pack-set="${escapeText(setId)}" ${film} aria-hidden="true" focusable="false"
    viewBox="0 0 ${isPack ? 140 : 320} 240">${content}</svg>`;
}
