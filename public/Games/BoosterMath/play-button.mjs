export function playButton(scope) {
  return `<svg class="play-button" viewBox="0 0 250 112" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="@brass" x2="0" y2="1">
        <stop stop-color="#fffbd5"/><stop offset=".18" stop-color="#ffcb49"/>
        <stop offset=".51" stop-color="#a85404"/><stop offset=".82" stop-color="#ffe06b"/>
        <stop offset="1" stop-color="#f4930f"/>
      </linearGradient>
      <linearGradient id="@jade" x2="0" y2="1">
        <stop stop-color="#dcff9e"/><stop offset=".14" stop-color="#91f52d"/>
        <stop offset=".46" stop-color="#32c213"/><stop offset=".78" stop-color="#008628"/>
        <stop offset="1" stop-color="#33d711"/>
      </linearGradient>
      <linearGradient id="@gloss" x2="0" y2="1">
        <stop stop-color="white" stop-opacity=".8"/><stop offset="1" stop-color="#e9ffb8" stop-opacity=".07"/>
      </linearGradient>
      <radialGradient id="@light"><stop stop-color="white"/><stop offset="1" stop-color="#ffff7d" stop-opacity="0"/></radialGradient>
      <g id="@label">
        <path d="M40 36 Q40 30 46 33 L73 49 Q78 52 73 56 L46 72 Q40 75 40 69Z"/>
        <text x="0" y="70" text-anchor="middle" transform="translate(158) skewX(-10)"
          font-family="Fredoka, sans-serif" font-weight="600" font-size="62" letter-spacing="1">Play</text>
      </g>
    </defs>
    <rect x="1" y="4" width="248" height="107" rx="32" fill="#592706" stroke="#ffcf45" stroke-width="2"/>
    <rect x="2" y="1" width="246" height="105" rx="31" fill="url(#@brass)" stroke="#fff6b3" stroke-width="2"/>
    <rect x="8" y="7" width="234" height="93" rx="25" fill="#003f19" stroke="#5d3410" stroke-width="3"/>
    <g class="play-cap">
      <rect x="11" y="10" width="228" height="81" rx="22" fill="url(#@jade)" stroke="#d9ff8f" stroke-width="3"/>
      <path d="M16 37Q16 15 37 15H214Q233 15 234 33V46Q182 37 116 47T16 46Z" fill="url(#@gloss)"/>
      <path d="M20 28Q24 17 40 17H114M209 17Q231 17 231 35" fill="none" stroke="white" stroke-width="3" stroke-linecap="round"/>
      <path d="M30 84Q106 91 219 84" fill="none" stroke="#aeff6a" stroke-width="2"/>
      <g stroke-linejoin="round" paint-order="stroke">
        <use href="#@label" y="5" fill="#003a14" stroke="#003a14" stroke-width="6"/>
        <use href="#@label" fill="#ffffed" stroke="#00601a" stroke-width="4"/>
      </g>
    </g>
    <g class="play-glint" fill="white">
      <circle cx="33" cy="10" r="20" fill="url(#@light)"/>
      <path d="M33 -4Q34 9 47 10Q34 11 33 24Q32 11 19 10Q32 9 33 -4Z"/>
    </g>
  </svg>`.replaceAll('@', 'bm-play-' + scope + '-');
}
