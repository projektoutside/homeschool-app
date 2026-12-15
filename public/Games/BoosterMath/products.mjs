import { photoIds } from './library.mjs';

// The shelf and product viewer share the same packaging at different scales.
const repeat = (count, draw) =>
  Array.from({ length: count }, (_, i) => draw(i)).join('');
const rect = (x, y, w, h, fill, rx = 0) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}"/>`;
const path = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const group = (transform, body) => `<g transform="${transform}">${body}</g>`;
const label = (value, x, y, size, color = 'white', outline = 'none') =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="middle" fill="${color}" stroke="${outline}" stroke-width="${size * 0.16}" paint-order="stroke" stroke-linejoin="round">${value}</text>`;
const facets = (name, x, y, w, h) => {
  const tint =
    {
      ember: '#ff514f',
      violet: '#dc66ff',
      storm: '#ffcb37',
      ocean: '#13dbff',
      forest: '#25ffab',
      cosmic: '#9c8bff',
    }[name.split('-')[0]] || '#c78dff';
  return group(
    'translate(' + x + ' ' + y + ') scale(' + w / 100 + ' ' + h / 100 + ')',
    rect(0, 0, 100, 100, '#131449') +
      repeat(12, (i) =>
        group(
          'rotate(' + i * 30 + ' 50 50)',
          path('M50 2 61 34 50 50 39 34Z', i % 2 ? tint : '#fff5') +
            path('M50 2 39 34 50 50Z', '#15144082'),
        ),
      ) +
      path('M50 21 72 50 50 79 28 50Z', '#fff') +
      path('M50 29 65 50 50 71 35 50Z', tint),
  );
};
const star = (x, y, r, fill = 'white') =>
  group(
    `translate(${x} ${y}) scale(${r / 10})`,
    path('M0 -12Q1 -1 10 0Q1 1 0 12Q-1 1 -10 0Q-1 -1 0 -12', fill),
  );
const mark = (x, y, scale = 1) =>
  group(
    `translate(${x} ${y}) rotate(-4) scale(${scale})`,
    label('BOOSTER', 0, 0, 28, '#ffec56', '#192b82') +
      label('M A T H', 0, 17, 19, 'white', '#192b82'),
  );
function gradient(id, stops, axis = 'x2="100%" y2="35%"') {
  return `<linearGradient id="${id}" ${axis}>${stops.map((color, i) => `<stop offset="${i / (stops.length - 1)}" stop-color="${color}"/>`).join('')}</linearGradient>`;
}
export function productKey(p, setId) {
  const product = 'product:' + p.id;
  const scoped = product + ':' + setId;
  return photoIds.has(scoped) ? scoped : product;
}
export function productArt(p, setId) {
  const key = productKey(p, setId);
  if (photoIds.has(key))
    return (
      '<local-photo class="product-art" data-id="' +
      key +
      '" data-label="' +
      p.name +
      '"></local-photo>'
    );
  const url = (name) => `url(#${p.id}-${name})`;
  const metal = url('metal'),
    light = url('light'),
    spectrum = url('spectrum'),
    heat = url('heat'),
    pearl = url('pearl');
  const defs = `<defs>
 <pattern id="${p.id}-ridges" width="4" height="14" patternUnits="userSpaceOnUse"><rect width="2" height="14" fill="#12164a60"/></pattern>
 <clipPath id="${p.id}-jewel"><path d="M160 33L213 66V122L157 157L103 122V66Z"/></clipPath>
 ${gradient(p.id + '-metal', ['#8c91a1', '#fff', '#bacdef', '#fefefe', '#65697b', '#eee'])}
 ${gradient(p.id + '-light', ['#fff6', '#fff0', '#fff0', '#fff5', '#fff0', '#0001', '#fff4'], 'x2="90%" y2="50%"')}
 ${gradient(p.id + '-spectrum', ['#fe2544', '#ffa223', '#ffe248', '#66fc97', '#0edafa', '#7459ff', '#fb419c'])}
 ${gradient(p.id + '-heat', ['#821329', '#ff5021', '#ffb139', '#fffbd3', '#f42b21'])}
 ${gradient(p.id + '-pearl', ['#eefaff', '#fff', '#ffece8', '#efdafb', '#fff'])}
 </defs>`;
  const seam = (y) =>
    rect(0, y, 146, 14, metal) + rect(0, y, 146, 14, url('ridges'));
  function foil(set, neon = false) {
    const edge = neon ? '#13152e' : '#c81135',
      accent = neon ? '#f60678' : '#ffcb38';
    return (
      rect(0, 0, 146, 258, edge) +
      facets(set + '-5', 2, 14, 142, 225) +
      path(
        'M0 0H146V52L82 23L0 83ZM0 258V186L94 220L146 180V258Z',
        neon ? spectrum : pearl,
      ) +
      path('M0 0L39 30L0 61ZM146 0V66L116 22ZM0 209L146 179V242H0Z', edge) +
      path('M0 189L146 177L146 187L0 222Z', accent) +
      path('M0 200L146 182V229L0 241Z', '#151432') +
      mark(73, 45, 0.95) +
      star(25, 97, 10) +
      star(118, 162, 7) +
      group(
        'rotate(-6 73 213)',
        label(
          'COLLECTOR',
          73,
          214,
          18,
          neon ? '#a6fbfa' : '#fff3ce',
          '#601f62',
        ),
      ) +
      label('10 CARDS', 73, 237, 10) +
      seam(0) +
      seam(244) +
      rect(0, 0, 146, 258, light)
    );
  }
  const mini = (set, x, y, k, angle = 0) =>
    group(`translate(${x} ${y}) rotate(${angle}) scale(${k})`, foil(set, true));
  const promo = (art, x, y, k) =>
    group(
      `translate(${x} ${y}) scale(${k})`,
      rect(0, 0, 90, 126, metal, 6) +
        facets(art, 4, 4, 82, 117) +
        rect(4, 91, 82, 30, '#091334dd') +
        label('★ PROMO ★', 45, 111, 13, '#ffe487') +
        rect(0, 0, 90, 126, light, 6),
    );
  function box(face, side = '#334887', top = metal) {
    return group(
      'translate(57 58) skewY(-5)',
      path('M0 0L-35 -22L-35 157L0 180Z', side) +
        path('M0 0L-35 -22H279L314 0Z', top) +
        rect(0, 0, 314, 180, '#122041') +
        face +
        rect(0, 0, 314, 180, light) +
        path('M0 0H314V2H2V179H0Z', '#ffffff99'),
    );
  }
  function windowBox(premium) {
    const trim = premium ? spectrum : heat;
    const frame = premium
      ? 'M15 92Q30 20 157 20Q284 20 299 92V130L266 153H46L15 130Z'
      : 'M20 38L48 23H290L300 46V130L276 150H26L13 122Z';
    return box(
      rect(0, 0, 314, 180, trim) +
        path('M0 12H314V168H0Z', '#161631') +
        path(frame, trim) +
        rect(26, 36, 262, 106, '#131227', 12) +
        repeat(4, (i) =>
          mini(['storm', 'violet', 'ember', 'ocean'][i], 32 + i * 65, 39, 0.39),
        ) +
        (premium
          ? repeat(5, (i) =>
              promo(
                ['cosmic', 'forest', 'violet', 'ember', 'ocean'][i] + '-4',
                38 + i * 47,
                60 - (i % 2) * 13,
                0.56,
              ),
            )
          : promo('ember-3', 64, 58, 0.59) + promo('ember-5', 161, 29, 0.96)) +
        path(frame, light) +
        mark(48, 21, 0.58) +
        label(
          premium ? 'PREMIUM COLLECTION' : 'COLLECTION BOX',
          157,
          164,
          18,
          '#fff',
          '#181229',
        ),
      premium ? '#3669a7' : '#97151d',
      trim,
    );
  }
  function display() {
    return group(
      'translate(12 0)',
      path('M80 131V35H154L172 10H246L266 35H350V164Z', heat) +
        facets('storm-5', 156, 16, 100, 107) +
        mark(113, 55, 0.66) +
        path('M25 256L82 206L350 183V80L25 122Z', '#202144') +
        repeat(3, (i) =>
          mini(
            ['ocean', 'storm', 'ember'][i],
            44 + 95 * i,
            101 - i * 12,
            0.61,
            -3,
          ),
        ) +
        path('M26 172L107 183L170 222L241 170L311 155V258L26 283Z', spectrum) +
        path('M311 155L350 80V205L311 258Z', '#176fbb') +
        group(
          'translate(28 201) skewY(-5)',
          facets('storm-2', 0, 0, 139, 78) +
            facets('ocean-5', 139, 0, 142, 78) +
            rect(0, 0, 281, 78, light) +
            mark(67, 44, 0.85) +
            label('36 PACKS', 213, 58, 25, '#fff36a', '#232556'),
        ) +
        star(170, 211, 16),
    );
  }
  function design() {
    switch (p.id) {
      case 'booster':
        return group('translate(112 29) rotate(-6 73 129)', foil('ember'));
      case 'sleeved':
        return group(
          'translate(109 5) rotate(4 90 145)',
          path(
            'M0 25L24 0H156L180 25V70L166 86V250L180 270V290H0V267L14 248V86L0 70Z',
            spectrum,
          ) +
            path(
              'M0 25L25 0H74L14 53ZM180 25L156 0H108L177 68ZM0 290L24 247L91 290H180L160 236V290Z',
              '#1d1631',
            ) +
            rect(57, 10, 66, 13, '#0b1339', 7) +
            group('translate(17 28)', foil('violet', true)) +
            path('M0 43L18 58L66 28ZM180 270L107 283L180 290Z', '#ff0c5a'),
        );
      case 'blister':
        return group(
          'translate(44 25) rotate(-3 155 120)',
          rect(0, 0, 310, 245, '#141120', 12) +
            path('M0 0H310L0 160Z', heat) +
            path('M310 27L0 190V232L310 84Z', spectrum) +
            rect(114, 8, 82, 15, '#091137', 8) +
            repeat(3, (i) => mini(p.sets[i], 14 + i * 95, 48, 0.62)) +
            promo('violet-4', 98, 33, 1.25) +
            rect(6, 29, 298, 191, light, 18) +
            '<rect x="6" y="29" width="298" height="191" rx="18" stroke="#fffb" stroke-width="3" fill="none"/>' +
            mark(53, 26, 0.72) +
            label('3 BOOSTERS + PROMO', 155, 237, 16, '#ffd577'),
        );
      case 'bundle':
        return box(
          facets('storm-5', 0, 0, 158, 90) +
            facets('ember-5', 158, 0, 156, 90) +
            facets('ocean-5', 0, 90, 158, 90) +
            facets('ocean-1', 158, 90, 156, 90) +
            path('M0 0H314V31H0ZM0 155H314V180H0Z', '#0d1123') +
            path('M0 0H124L87 52H0ZM314 180H268L314 145Z', '#ed213a') +
            mark(48, 21, 0.69) +
            label('BOOSTER BUNDLE', 217, 22, 17) +
            label('6 BOOSTER PACKS', 157, 173, 15) +
            group(
              'rotate(-8 158 98)',
              label('BOOSTER', 158, 94, 28, '#ffef33', '#102563') +
                label('MATH', 158, 123, 36, '#ffe128', '#102563'),
            ),
          '#f9b61a',
        );
      case 'trainer':
        return box(
          rect(0, 0, 314, 180, pearl) +
            repeat(26, (i) =>
              group(
                `rotate(${i * 14} 160 100)`,
                path('M160 100L154 30L166 30Z', spectrum),
              ),
            ) +
            `<g clip-path="${url('jewel')}">${facets('violet-5', 103, 33, 110, 124)}</g>` +
            repeat(7, (i) =>
              group(
                `translate(${160 + 94 * Math.cos(Math.PI + (i * Math.PI) / 6)} ${98 - 72 * Math.sin((i * Math.PI) / 6)}) rotate(45)`,
                rect(
                  -12,
                  -12,
                  24,
                  24,
                  [
                    '#ff6c38',
                    '#15c9fa',
                    '#ffda31',
                    '#ae57ff',
                    '#71dd78',
                    '#ff449a',
                    '#0aacfb',
                  ][i],
                  3,
                ) + rect(-7, -7, 14, 14, light),
              ),
            ) +
            rect(0, 155, 314, 25, '#17223a') +
            label('ELITE TRAINER BOX', 157, 173, 17) +
            mark(44, 24, 0.6),
          '#ccd1e8',
          pearl,
        );
      case 'display':
        return display();
      case 'collection':
        return windowBox(false);
      case 'premium':
        return windowBox(true);
      case 'ultra':
        return box(
          rect(0, 0, 314, 180, pearl) +
            repeat(8, (i) =>
              group(
                `translate(${i * 21} 0)`,
                path('M0 178L124 0H127L3 178Z', '#bdbaca42'),
              ),
            ) +
            '<filter id="silver-print"><feColorMatrix type="saturate" values="0"/></filter><g filter="url(#silver-print)" opacity=".78">' +
            facets('cosmic-5', 18, 12, 129, 144) +
            '</g>' +
            star(142, 41, 24, '#bf924e') +
            mark(230, 56, 1) +
            rect(152, 96, 156, 31, '#a27536') +
            label('ULTRA-PREMIUM', 230, 117, 17) +
            label('COLLECTION', 230, 145, 17, '#675130') +
            rect(0, 166, 314, 14, metal),
          '#a4a2aa',
          pearl,
        );
      case 'tin':
        return group(
          'translate(100 18) rotate(-8 104 130)',
          rect(1, 10, 208, 258, '#424562', 64) +
            rect(0, 0, 208, 258, metal, 60) +
            rect(7, 7, 194, 244, pearl, 54) +
            path('M7 126V66Q7 7 66 7H142Q201 7 201 66V126Z', '#cf0d36') +
            rect(7, 107, 194, 26, '#192448') +
            mark(104, 56, 1.1) +
            group(
              'translate(104 135) rotate(45)',
              rect(-41, -41, 82, 82, metal, 17) +
                rect(-34, -34, 68, 68, '#1e2a59', 12),
            ) +
            star(104, 135, 29, '#ffe385') +
            label('TIN • 02', 104, 220, 21, '#192448') +
            rect(0, 0, 208, 258, light, 60),
        );
      case 'case':
        return group(
          'translate(0 14)',
          path('M16 63L221 10L374 63L166 125Z', '#f0d2a1') +
            path('M16 63L166 125V259L16 186Z', '#ad7744') +
            path('M166 125L374 63V195L166 259Z', '#d4a46b') +
            path('M72 86L280 31L313 42L108 101V144L72 127Z', '#f9e8cd') +
            group(
              'translate(30 130) skewY(24)',
              label('6 ×', 61, 37, 62, 'white', '#312738'),
            ) +
            group(
              'translate(186 137) skewY(-16)',
              rect(0, 0, 145, 80, '#fff6e9') +
                label('216 PACKS', 72, 29, 21, '#32281d') +
                repeat(25, (i) =>
                  rect(13 + 4.8 * i, 41, 1 + ((i * 7) % 3), 25, '#18171b'),
                ),
            ) +
            group('translate(198 -14) scale(.48)', display()),
        );
    }
  }
  return `<svg class="product-art" viewBox="0 0 400 300" aria-hidden="true" focusable="false">${defs}${design()}</svg>`;
}
