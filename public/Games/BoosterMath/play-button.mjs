// The two instances can be visible together when the practice tour is open.
export function playButton(scope) {
  return `<svg class="play-button" viewBox="0 0 266 247" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient id="@brass">
        <stop stop-color="#593211"/><stop offset=".09" stop-color="#ffc13b"/>
        <stop offset=".18" stop-color="#8d4109"/><stop offset=".31" stop-color="#ffc95b"/>
        <stop offset=".4" stop-color="#fff8be"/><stop offset=".52" stop-color="#d17812"/>
        <stop offset=".72" stop-color="#7b360b"/><stop offset=".9" stop-color="#ffbe39"/>
        <stop offset="1" stop-color="#603011"/>
      </linearGradient>
      <linearGradient id="@bevel" x1=".15" y1="0" x2=".83" y2="1">
        <stop stop-color="#ffb325"/><stop offset=".12" stop-color="#fffac8"/>
        <stop offset=".23" stop-color="#ffd460"/><stop offset=".43" stop-color="#b15c09"/>
        <stop offset=".55" stop-color="#fff696"/><stop offset=".72" stop-color="#ffb31c"/>
        <stop offset=".86" stop-color="#fff7b7"/><stop offset="1" stop-color="#eb7f04"/>
      </linearGradient>
      <linearGradient id="@edge" x2="0" y2="1">
        <stop stop-color="#fffed2"/><stop offset=".42" stop-color="#beff4b"/>
        <stop offset=".68" stop-color="#16ef6a"/><stop offset="1" stop-color="#dcff38"/>
      </linearGradient>
      <linearGradient id="@rim">
        <stop stop-color="#7bff41"/><stop offset=".09" stop-color="#f8ffce"/>
        <stop offset=".19" stop-color="#5beb31"/><stop offset=".39" stop-color="#caff23"/>
        <stop offset=".53" stop-color="#fffec7"/><stop offset=".7" stop-color="#a1ff15"/>
        <stop offset=".91" stop-color="#22c843"/><stop offset="1" stop-color="#d6ff72"/>
      </linearGradient>
      <radialGradient id="@glass" cx=".4" cy=".12" r=".92">
        <stop stop-color="#c9ff35"/><stop offset=".2" stop-color="#82fc11"/>
        <stop offset=".45" stop-color="#1bbe22"/><stop offset=".71" stop-color="#007435"/>
        <stop offset=".88" stop-color="#00682b"/><stop offset="1" stop-color="#003e1d"/>
      </radialGradient>
      <radialGradient id="@bounce" cx=".54" cy="1.06" r=".57">
        <stop stop-color="#fbff91"/><stop offset=".25" stop-color="#a1ff0c"/>
        <stop offset=".48" stop-color="#23fa23" stop-opacity=".89"/>
        <stop offset="1" stop-color="#16dc40" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="@curve">
        <stop offset=".76" stop-color="#003b0a" stop-opacity="0"/>
        <stop offset=".94" stop-color="#004208" stop-opacity=".38"/>
        <stop offset="1" stop-color="#94ff49" stop-opacity=".68"/>
      </radialGradient>
      <linearGradient id="@reflection" x2=".12" y2="1">
        <stop stop-color="#fff" stop-opacity=".79"/>
        <stop offset=".43" stop-color="#f8ffce" stop-opacity=".27"/>
        <stop offset="1" stop-color="#ccffef" stop-opacity=".08"/>
      </linearGradient>
      <radialGradient id="@light">
        <stop stop-color="white"/><stop offset=".28" stop-color="#fffed1" stop-opacity=".65"/>
        <stop offset="1" stop-color="#faff88" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="@letters" x2="0" y2="1">
        <stop stop-color="white"/><stop offset=".65" stop-color="#fffffb"/>
        <stop offset="1" stop-color="#fff4a0"/>
      </linearGradient>
      <text id="@label" text-anchor="middle" y="135" transform="translate(155) skewX(-11)"
        font-family="Fredoka, sans-serif" font-weight="600" font-size="76" letter-spacing="2.5">Play</text>
    </defs>
    <ellipse cx="133" cy="130" rx="131" ry="116" fill="#301a0b"/>
    <ellipse cx="133" cy="126" rx="131" ry="116" fill="url(#@brass)"/>
    <ellipse cx="133" cy="120" rx="131" ry="116" fill="#682d04"/>
    <ellipse cx="133" cy="117" rx="131" ry="115" fill="url(#@bevel)" stroke="#fff4ac" stroke-width="2"/>
    <ellipse cx="133" cy="117" rx="123" ry="107" fill="#082719" stroke="#613006" stroke-width="2"/>
    <ellipse cx="133" cy="117" rx="118" ry="103" fill="#003a1b" stroke="url(#@rim)" stroke-width="4"/>
    <ellipse cx="141" cy="221" rx="57" ry="10" fill="url(#@light)"/>
    <g class="play-cap">
      <ellipse cx="133" cy="120" rx="110" ry="96" fill="#001e11"/>
      <ellipse cx="133" cy="115" rx="110" ry="96" fill="url(#@rim)" opacity=".57"/>
      <ellipse cx="133" cy="108" rx="109" ry="96" fill="url(#@glass)" stroke="url(#@edge)" stroke-width="3"/>
      <ellipse cx="133" cy="108" rx="109" ry="96" fill="url(#@bounce)"/>
      <ellipse cx="133" cy="108" rx="109" ry="96" fill="url(#@curve)"/>
      <path d="M38 95 C43 55 81 19 133 19 C179 19 211 44 225 75 Q143 49 38 95Z" fill="url(#@reflection)"/>
      <path d="M43 92 C48 59 81 29 116 27 C81 38 61 62 43 92Z" fill="white" opacity=".87"/>
      <path d="M195 43 Q223 61 230 93 Q221 65 195 43Z" fill="#e5ffe6" opacity=".8"/>
      <path d="M50 156 Q123 235 216 154 C184 206 90 211 50 156Z" fill="url(#@reflection)"/>
      <ellipse cx="79" cy="43" rx="33" ry="24" fill="url(#@light)"/>
      <ellipse cx="78" cy="44" rx="16" ry="6" transform="rotate(-32 78 44)" fill="white"/>
      <ellipse cx="142" cy="191" rx="49" ry="10" fill="url(#@light)" opacity=".84"/>
      <path d="M107 190 Q145 196 176 186 Q152 199 107 190Z" fill="#fcffbb" opacity=".88"/>
      <g stroke-linejoin="round" paint-order="stroke">
        <use href="#@label" y="6" fill="#003716" stroke="#003716" stroke-width="6"/>
        <use href="#@label" y="3" fill="#c4c879" stroke="#01491a" stroke-width="5"/>
        <use href="#@label" fill="url(#@letters)" stroke="#ffffe4" stroke-width="1.6"/>
      </g>
    </g>
    <g class="play-glint" fill="#fff">
      <circle cx="49" cy="29" r="19" fill="url(#@light)"/>
      <path d="M49 14Q50 28 64 29Q50 30 49 44Q48 30 34 29Q48 28 49 14Z"/>
    </g>
  </svg>`.replaceAll('@', 'bm-play-' + scope + '-');
}
