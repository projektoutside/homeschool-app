import { tiers } from './run-rules.mjs';

// Original enamel emblems in a 100 × 100 viewBox, lit from the upper left.
const marks = [
  'M61 25A27 27 0 1 0 73 62A23 23 0 0 1 61 25Z',
  'M50 26 57 43 75 50 57 57 50 74 43 57 25 50 43 43Z',
  'M50 24 57 41 76 42 61 54 66 73 50 62 34 73 39 54 24 42 43 41Z',
  'M30 42 43 38 50 24 57 38 70 42 62 55 64 70 50 64 36 70 38 55Z',
  'M50 21 56 35 72 28 65 44 79 50 65 56 72 72 56 65 50 79 44 65 28 72 35 56 21 50 35 44 28 28 44 35Z',
  'M30 39 41 43 50 23 59 43 70 39 65 55 50 76 35 55Z',
  'M50 22C45 34 31 48 31 56A19 19 0 0 0 69 56C69 48 55 34 50 22Z',
  'M24 45Q34 32 47 44T75 42V54Q63 65 50 54T24 57ZM35 63Q50 71 65 62Q51 82 35 63Z',
  'M23 59C45 63 35 21 72 34C51 40 60 58 76 53Q55 85 23 59Z',
  'M49 23 69 38 72 60 50 76 28 60 31 38Z',
  'M25 33Q51 29 50 57Q52 30 75 33Q72 49 59 56L50 74 41 56Q27 48 25 33Z',
  'M47 73V49H36L26 30 41 39H46L50 21 54 39H59L74 30 64 49H53V73Z',
  'M48 71V58Q26 60 26 38Q44 37 50 51Q52 28 74 27Q74 52 53 57V71Z',
  'M50 35C34 9 12 43 40 49C13 57 37 81 50 60C63 81 87 57 60 49C88 43 66 9 50 35Z',
  'M50 33 54 42C85 12 84 59 55 50C78 48 76 78 54 56L50 76 46 56C24 78 22 48 45 50C16 59 15 12 46 42Z',
  'M50 66C16 68 28 36 28 36L41 43 50 25 59 43 72 36Q80 68 50 66Z',
  'M50 23 58 36 73 35 66 49 75 62 59 62 50 77 41 62 25 62 34 49 27 35 42 36Z',
  'M50 21 67 42H60L74 61H55V74H45V61H26L40 42H33Z',
];
export const crown = 'M28 36 42 46 50 28 58 46 72 36 67 61H33ZM34 65H66V71H34Z';
let seq = 0;
export function sphere(ball, trim = '') {
  const id = 'orb' + ++seq,
    fill = (name) => 'url(#' + id + name + ')';
  const tier = ball?.tier ?? 0,
    set = ball?.set ?? 0;
  const tint = ball ? tiers[tier].tint : '#616195';
  const core = ball?.secret
    ? '#ffd4ff'
    : ['#5251af', '#0387ae', '#118a63'][set];
  const mark = ball?.op ? crown : marks[set * 6 + tier];
  const sign = ball?.op ? ['+', '−', '×', '÷'][Number(ball.id.at(-1))] : '';
  const points = Array.from(
    { length: 6 + tier * 2 },
    (_, i) =>
      `<path d="M50 5l2 5-2 3-2-3z" transform="rotate(${(i * 360) / (6 + 2 * tier)} 50 50)"/>`,
  ).join('');
  return `<span class="gem-orb ${ball ? '' : 'unknown'} ${ball?.secret ? 'ghost' : ''} ${trim}" style="--hue:${tint}" aria-hidden="true">
    <svg viewBox="-7 -7 114 114" fill="none">
    <defs><radialGradient id="${id}rim" cx=".34" cy=".2" r=".82"><stop stop-color="white"/><stop offset=".22" stop-color="${tint}"/><stop offset=".68" stop-color="${core}"/><stop offset=".92" stop-color="#100b30"/><stop offset="1" stop-color="${tint}"/></radialGradient>
    <radialGradient id="${id}gem" cx=".65" cy=".88" r=".78"><stop stop-color="${tint}"/><stop offset=".62" stop-color="${core}"/><stop offset="1" stop-color="#11102f"/></radialGradient>
    <linearGradient id="${id}gloss" x2=".25" y2="1"><stop stop-color="white" stop-opacity=".94"/><stop offset="1" stop-color="white" stop-opacity="0"/></linearGradient>
    <linearGradient id="${id}gold" x2=".13" y2="1"><stop stop-color="#fffbd0"/><stop offset=".35" stop-color="#ffbd49"/><stop offset=".49" stop-color="#a8501b"/><stop offset=".55" stop-color="#fff4ac"/><stop offset="1" stop-color="#e77d28"/></linearGradient></defs>
    <circle cx="50" cy="50" r="48" fill="${fill('rim')}" stroke="${ball ? tint : '#c3d7ff'}" stroke-width="2"/>
    ${
      ball
        ? `<g fill="${fill('gold')}">${points}</g>
    <circle cx="50" cy="50" r="35" fill="${fill('gem')}" stroke="${fill('gold')}" stroke-width="4"/>
    <circle cx="50" cy="50" r="31" stroke="${tint}" opacity=".7"/>
    <path d="${mark}" stroke="#321a49" stroke-width="2.2" stroke-linejoin="round" fill="${fill('gold')}"/>
    ${sign ? `<text x="50" y="59" font-size="18" text-anchor="middle" fill="#311645">${sign}</text>` : ''}
    ${tier > 2 ? '<path d="M75 15l3 8 7 3-7 2-3 9-2-9-8-2 8-3Z" fill="white"/>' : ''}`
        : '<circle cx="50" cy="50" r="46" fill="#100d2a"/><text x="50" y="70" fill="#dbe5ff" text-anchor="middle" font-size="58">?</text>'
    }
    <path d="M9 45C9 11 54 -10 81 21Q56 17 30 41C24 46 10 51 9 45Z" fill="${fill('gloss')}"/>
    <ellipse cx="27" cy="21" rx="10" ry="4" fill="white" opacity=".9" transform="rotate(-35 27 21)"/>
    <path d="M36 90Q73 100 91 60" stroke="${tint}" stroke-width="2.4" stroke-linecap="round"/>
    ${trim ? `<ellipse cx="50" cy="50" rx="56" ry="47" stroke="${fill('gold')}" stroke-width="3" transform="rotate(-32 50 50)"/>` : ''}
    ${trim === 'royal' ? `<path d="${crown}" transform="translate(20 -22) scale(.6)" fill="${fill('gold')}" stroke="#6b351b" stroke-width="2"/>` : ''}
    </svg></span>`;
}
