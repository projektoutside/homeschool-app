import { playButton } from './play-button.mjs';

// The supplied portrait is an atlas. Coordinates are in its original 1086 × 1448 space.
export const walls = [
  { id: 'studio', name: 'Studio', paint: 'linear-gradient(135deg,#40393f,#1c233c)' },
  { id: 'lagoon', name: 'Lagoon', paint: 'radial-gradient(ellipse at 65% 100%,#15dccc,#0b5369 54%,#071530)' },
  { id: 'sunset', name: 'Sunset', paint: 'linear-gradient(165deg,#260e46,#962a60 58%,#ffb04a)' },
  { id: 'cosmos', name: 'Space', paint: 'radial-gradient(ellipse at 65% 110%,#518cfe,#4f2c8f 42%,#110e2c 85%)' },
];

export function crop([x, y, w, h]) {
  return `background-size:${108600 / w}% ${144800 / h}%;background-position:${w === 1086 ? 0 : (100 * x) / (1086 - w)}% ${h === 1448 ? 0 : (100 * y) / (1448 - h)}%`;
}

function shape(rect, path) {
  const [x, y, w, h] = rect;
  if (!path) return '';
  if (path === 'circle') return 'circle(49.8%)';
  const points = path.split(' ').map((pair) => {
    const [u, v] = pair.split(',').map(Number);
    return `${100 * (u - x) / w}% ${100 * (v - y) / h}%`;
  });
  return 'polygon(' + points.join(',') + ')';
}

export function sprite(rect, path, cls = '') {
  return `<i aria-hidden="true" class="room-sprite ${cls}" style="${crop(rect)};${path ? 'clip-path:' + shape(rect, path) : ''}"></i>`;
}

// The supplied PNG has dark patches in its transparent margins.
const jobsShape = shape([0, 0, 1536, 1024],
  '320,225 330,180 367,131 417,113 512,104 542,114 600,108 624,70 669,40 710,28 765,28 811,46 853,90 902,87 922,74 1009,65 1058,76 1090,105 1104,148 1111,204 1098,226 1132,371 1162,391 1181,425 1214,462 1239,517 1246,587 1260,605 1258,678 1244,693 1338,824 1236,967 288,967 192,824 300,686 393,684 383,615 394,598 352,342 335,326');
const jobsArt = `<img class="jobs-art" src="art/jobs.png" alt="" draggable="false" style="clip-path:${jobsShape}">`;

export function pieceArt(item, scope) {
  if (item.id === 'play') return playButton(scope);
  if (item.id === 'jobs') return '<span class="job-fire" aria-hidden="true"></span>' + jobsArt;
  return sprite(item.rect, item.path) + (item.plate || '');
}

// Fixed menu buttons use the portrait's anchors.
export const shortcuts = [
  { id: 'shop', name: 'Poke Shop', action: 'shop', rect: [58,56,204,177],
    path: '58,206 76,182 88,180 80,140 68,144 68,127 86,86 134,84 138,72 145,63 158,57 170,57 184,62 194,72 199,83 217,83 242,119 241,134 228,136 227,180 244,183 261,205 245,231 78,232' },
  { id: 'jobs', name: 'Jobs', action: 'jobs', rect: [417,89,251,195] },
  { id: 'binder', name: 'Binder', action: 'my-binder', rect: [73,951,230,223],
    plate: '<span class="binder-plate" aria-hidden="true">Binder</span>',
    path: '74,1144 96,1116 144,1114 135,1099 119,1071 98,1055 98,1026 85,1001 95,977 110,971 118,971 125,963 205,951 219,958 240,989 246,1008 269,1059 265,1072 262,1096 238,1114 280,1116 301,1142 280,1171 96,1172' },
  { id: 'play', name: 'Play', action: 'play', rect: [409,941,266,247] },
  { id: 'dex', name: 'Pokedex · Card Gallery', action: 'prints', rect: [789,943,227,231],
    path: '790,1145 810,1117 850,1115 820,1078 822,1063 843,1040 849,1001 865,971 880,964 884,950 895,944 979,959 998,972 1002,991 985,1048 977,1079 949,1115 990,1116 1014,1144 994,1171 809,1172' },
];

// Coordinates are the initial center and baseline in the room's 1086 × 1448 space.
export const luckyProps = [
  ['star', 'Star Lamp', 90, 2, 344, 780, '#ffd55a'],
  ['sprout', 'Jade Sprout', 180, 2, 482, 780, '#68ffbe'],
  ['robot', 'Pocket Bot', 320, 3, 621, 780, '#57dfff'],
  ['planet', 'Saturn', 480, 3, 233, 898, '#b9a0ff'],
  ['ruby', 'Ruby Prism', 700, 4, 833, 900, '#ff6f86'],
  ['arcade', 'Mini Arcade', 1000, 4, 400, 920, '#58ebf8'],
  ['moon', 'Moon Light', 1450, 4, 586, 926, '#87bcff'],
  ['rocket', 'Rocket', 2100, 5, 101, 909, '#ff9550'],
  ['castle', 'Ice Castle', 3000, 5, 974, 908, '#72efff'],
  ['trophy', 'Sun Cup', 4200, 6, 750, 946, '#ffe174'],
].map(([id,name,cost,luck,x,y,color], index) =>
  ({id, name, cost, luck, color, index, rect:[x - 72, y - 144, 144, 144]}));

const classic = [
  { id: 'mat', cost: 160, luck: 2, name: 'Playmat', rect: [177,790,732,113],
    path: '177,898 183,888 284,791 798,791 901,885 908,899 904,902 182,902' },
  { id: 'plant', cost: 95, luck: 1, name: 'Plant', rect: [758,598,159,163],
    path: '817,747 817,688 826,681 794,652 763,646 794,647 772,633 812,646 793,627 770,626 793,623 814,636 791,611 819,636 812,615 834,646 828,611 843,642 839,609 851,604 853,628 869,599 860,630 886,605 875,636 904,614 878,646 901,637 884,659 914,648 882,673 895,681 892,749 887,755 865,759 840,758' },
  { id: 'lamp', cost: 240, luck: 2, name: 'Lamp', rect: [32,608,143,168],
    path: '33,686 36,663 45,644 60,627 78,616 102,609 124,610 143,619 158,634 170,655 174,678 169,703 156,725 144,734 162,739 166,765 152,773 107,776 52,772 41,764 43,739 64,733 51,724 40,707' },
  { id: 'pencils', cost: 60, luck: 1, name: 'Pencil cup', rect: [174,601,107,161],
    path: '191,748 190,671 200,668 176,606 183,612 211,668 222,669 210,603 216,611 232,671 241,666 252,606 259,617 247,668 273,613 277,618 258,665 269,666 268,749 261,756 234,760 205,758' },
  { id: 'stack', cost: 120, luck: 1, name: 'Card stack', rect: [696,700,150,77],
    path: '697,765 698,704 800,701 844,714 844,772 721,776' },
  { id: 'figure', cost: 0, luck: 3, name: 'Pikachu display', rect: [903,606,163,171],
    path: '907,732 910,609 1032,607 1064,619 1061,757 1060,773 921,776 905,757' },
];

export const lightning = {
  id:'lightning', name:'Lightning Bolt', cost:1000, color:'#ffdb39', rect:[722,613,164,164],
};

export const ornaments = [
  lightning,
  ...luckyProps,
  ...classic.map((item, i) => ({ ...item, classic: true, index: luckyProps.length + i })),
];
export const display = ornaments.find(item => item.id === 'figure');
export const starterProps = () => ({ [display.id]: { x: 0.5, size: 1.2 } });

const counters = [
  ['bank', 'round packs', 838, 60, 81],
  ['cards', 'cards collected', 840, 146, 79],
  ['gems', 'gems', 843, 230, 78],
  ['badges', 'badges', 844, 316, 78],
].map(([id, name, x, y, d]) => ({
  id, name, rect: [x,y,1044-x,d], ball: [x,y,d,d],
}));

// Lay out the fixed buttons first so props can stay clear of their tap targets.
export const furniture = [...shortcuts, ...counters, ...ornaments];

const navPieces = { collection: 'binder', jobs: 'jobs' };
export function navArt(page) {
  if (page === 'home') return '<img class="nav-art" src="art/home.svg" alt="" draggable="false">';
  if (page === 'packs') return `<span class="nav-art packs-emblem" aria-hidden="true">
    ${['sv03', 'sv05', 'sv08'].map(id =>
      `<img src="assets/library/packaging/pack/${id}.thumb.webp" alt="" draggable="false">`).join('')}
  </span>`;
  const item = furniture.find(({id}) => id === navPieces[page]);
  // Crop the nameplate so the navigation can keep its own readable labels.
  const [x, y, w, h] = item.rect;
  if (item.id === 'jobs') return `<span class="nav-art jobs-emblem">${jobsArt}</span>`;
  const height = item.id === 'binder' ? 162 : h;
  return `<span class="nav-art" style="aspect-ratio:${w}/${height}">${sprite([x,y,w,height], item.path)}</span>`;
}

export function roomBackground() {
  return `<div class="room-backdrop" aria-hidden="true">
    <div class="room-wall">
      ${sprite([288,302,503,298], null, 'wall-grain')}
      <div class="wall-paper"></div><div class="room-ambience"></div>
      ${sprite([0,0,651,151], '0,0 651,0 651,82 589,89 422,98 417,144 265,145 247,82 198,80 181,54 154,52 121,80 78,75 36,148 0,149','room-shelf')}
      ${sprite([0,0,178,609], '0,0 178,0 142,53 102,80 75,78 61,126 56,197 44,214 68,254 59,303 73,325 63,354 54,381 70,414 50,439 57,467 40,485 49,517 34,569 13,591 0,607','room-vine')}
    </div>
    <div class="room-wood">
      ${sprite([290,927,87,281], null, 'wood-grain')}
      ${sprite([0,796,173,134], null, 'wood-left')}
      ${sprite([1026,803,60,399], null, 'wood-right')}
      <div class="wood-light"></div>
    </div>
    ${sprite([0,1208,1086,240], null, 'room-chair')}
  </div>`;
}
