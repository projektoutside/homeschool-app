// Scalable versions of the four desk counters in the supplied room artwork.
const shells = {
  bank:   ['#ff967a', '#ff3745', '#ee032a', '#8c0027', '#450b32'],
  cards:  ['#72faff', '#1faaff', '#0660fa', '#1726ac', '#151453'],
  gems:   ['#9797ab', '#48485a', '#242332', '#100e1d', '#070615'],
  badges: ['#fba0ff', '#cb50ff', '#8d20eb', '#5511a6', '#2c115d'],
};

const markings = {
  bank: '',
  cards: `
    <path fill="url(#@accent)" stroke="#650d39" stroke-width="2"
      d="M13 22 Q15 38 39 52 L49 38 Q31 23 33 10 Z
         M115 22 Q113 38 89 52 L79 38 Q97 23 95 10 Z"/>
    <path fill="#ff9b98" d="M33 14 Q32 24 49 38 L45 39 Q30 26 30 18 Z
      M95 14 Q96 24 79 38 L85 37 Q99 24 98 18 Z"/>`,
  gems: `
    <path fill="url(#@gold)" stroke="#251121" stroke-width="2"
      d="M23 65 Q23 17 32 1 H96 Q105 17 105 65 L85 67 Q86 28 80 16
         Q64 12 48 16 Q42 28 43 67 Z"/>
    <path fill="#fffaa8" d="M26 59 Q28 17 40 8 Q32 24 31 59 Z M85 59 Q86 27 80 16 Q90 31 90 59 Z"/>`,
  badges: `
    <g fill="url(#@accent)" stroke="#730d70" stroke-width="2">
      <ellipse cx="26" cy="26" rx="13" ry="28" transform="rotate(44 26 26)"/>
      <ellipse cx="102" cy="26" rx="13" ry="28" transform="rotate(-44 102 26)"/>
    </g>
    <path d="M43 50 51 20 64 36 77 20 85 50 H77 L74 36 64 48 54 36 51 50Z"
      fill="white" stroke="#602098" stroke-width="1.5" stroke-linejoin="round" paint-order="stroke"/>`,
};

export function counterBall(id, scope = 'counter') {
  const [light, bright, mid, shadow, edge] = shells[id];
  const accent = id === 'badges' ? '#ff2d99' : '#ff223a';
  const svg = `<svg viewBox="0 0 128 128" aria-hidden="true" focusable="false">
    <defs>
      <clipPath id="@sphere"><circle cx="64" cy="64" r="58"/></clipPath>
      <radialGradient id="@shell" gradientUnits="userSpaceOnUse" cx="40" cy="28" r="83">
        <stop stop-color="${light}"/><stop offset=".22" stop-color="${bright}"/>
        <stop offset=".54" stop-color="${mid}"/><stop offset=".92" stop-color="${shadow}"/>
        <stop offset="1" stop-color="${edge}"/>
      </radialGradient>
      <linearGradient id="@accent" x2=".35" y2="1">
        <stop stop-color="#ffacd7"/><stop offset=".45" stop-color="${accent}"/>
        <stop offset="1" stop-color="#bb0237"/>
      </linearGradient>
      <linearGradient id="@gold" x2=".6" y2="1">
        <stop stop-color="#ffad04"/><stop offset=".28" stop-color="#fffdbc"/>
        <stop offset=".6" stop-color="#ffea16"/><stop offset=".82" stop-color="#ffba05"/>
        <stop offset="1" stop-color="#ff8524"/>
      </linearGradient>
      <radialGradient id="@pearl" gradientUnits="userSpaceOnUse" cx="39" cy="77" r="74">
        <stop stop-color="white"/><stop offset=".37" stop-color="#fff7f7"/>
        <stop offset=".62" stop-color="#ecd7f4"/><stop offset=".87" stop-color="#9985bf"/>
        <stop offset="1" stop-color="#664285"/>
      </radialGradient>
      <radialGradient id="@depth" cx=".41" cy=".37" r=".63">
        <stop offset=".44" stop-color="#26093f" stop-opacity="0"/>
        <stop offset=".84" stop-color="#240940" stop-opacity=".26"/>
        <stop offset="1" stop-color="#f77dff" stop-opacity=".55"/>
      </radialGradient>
      <radialGradient id="@shine">
        <stop stop-color="white"/><stop offset=".36" stop-color="white" stop-opacity=".54"/>
        <stop offset="1" stop-color="white" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="@cast">
        <stop offset=".57" stop-color="#260930" stop-opacity=".45"/>
        <stop offset="1" stop-color="#260930" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="@rim" x2=".24" y2="1">
        <stop stop-color="#ffefff"/><stop offset=".3" stop-color="#ffffff" stop-opacity="0"/>
        <stop offset=".61" stop-color="#c7baff" stop-opacity=".25"/>
        <stop offset="1" stop-color="#f7dffe" stop-opacity=".94"/>
      </linearGradient>
      <linearGradient id="@key" x2=".35" y2="1">
        <stop stop-color="#fff"/><stop offset=".6" stop-color="#fff4fc"/>
        <stop offset="1" stop-color="#bca5d2"/>
      </linearGradient>
    </defs>
    <circle cx="64" cy="64" r="63" fill="url(#@gold)"/>
    <circle cx="64" cy="64" r="61" fill="#100a1b"/>
    <g clip-path="url(#@sphere)">
      <circle cx="64" cy="64" r="58" fill="url(#@shell)"/>
      ${markings[id]}
      <path d="M7 59 Q12 23 43 12 Q21 29 24 61Z" fill="#fff" opacity=".12"/>
      <path d="M115 34 Q115 50 85 66 L124 64Z" fill="#180b3f" opacity=".15"/>
      <path d="M4 62 Q64 81 124 62 V125 H4Z" fill="url(#@pearl)"/>
      <path d="M4 67 Q64 85 124 67" stroke="#311541" opacity=".29" stroke-width="7" fill="none"/>
      <path d="M4 55 Q64 74 124 55 V68 Q64 87 4 68Z" fill="#100b1b"/>
      <path d="M4 57 Q64 76 124 57" stroke="#fff" opacity=".22" stroke-width="2" fill="none"/>
      <circle cx="64" cy="64" r="58" fill="url(#@depth)"/>
      <circle cx="64" cy="64" r="55.5" fill="none" stroke="url(#@rim)" stroke-width="3.5"/>
      <path d="M114 43 Q127 79 94 108 Q119 78 114 43Z" fill="#b9ccff" opacity=".65"/>
      <path fill="white" d="M50 11 Q86 1 107 34 Q86 10 50 11Z"/>
      <circle cx="36" cy="28" r="21" fill="url(#@shine)"/>
      <ellipse cx="36" cy="27" rx="8.5" ry="5.5" transform="rotate(-38 36 27)" fill="white"/>
      <circle cx="23" cy="38" r="2.6" fill="#fff"/>
      <path d="M14 80 Q23 104 49 113 Q23 109 14 80Z" fill="white"/>
    </g>
    <circle cx="66" cy="77" r="26" fill="url(#@cast)"/>
    <circle cx="64" cy="71" r="20.5" fill="#100b1b"/>
    <circle cx="64" cy="71" r="14.5" fill="url(#@key)"/>
    <circle cx="64" cy="71" r="10" fill="url(#@key)" stroke="#b094bc" stroke-width="1.5"/>
    <ellipse cx="61" cy="67" rx="5" ry="3" fill="white"/>
  </svg>`;
  // Each gradient and clip path is scoped to its own counter.
  return svg.replaceAll('@', scope + '-' + id + '-');
}
