// Small inline vector sculptures. Local paint IDs let each scene light its own copy.
const star = 'M60 10 74 37 105 42 83 65 88 96 60 82 32 96 37 65 15 42 46 37Z';
const bolt = 'M57 7H91L66 39H94L38 94 51 58H25Z';
const sparks = 'M34 31 13 49 22 51 13 72 37 52M93 60 106 54 99 70 110 69 83 87';
const pedestal = `<path fill="url(#rim)" d="M22 96h76v10c0 13-76 13-76 0Z"/>
  <ellipse cx="60" cy="96" rx="38" ry="9" fill="url(#base)" stroke="url(#gold)" stroke-width="2"/>
  <path d="M24 104q33 14 72 0" fill="none" stroke="@light" stroke-width="2"/>`;
const figures = {
  lightning: `<defs><radialGradient id="@aura">
      <stop stop-color="#ffffac"/><stop offset=".55" stop-color="#ffab24" stop-opacity=".6"/>
      <stop offset="1" stop-color="#ff8400" stop-opacity="0"/></radialGradient></defs>
    <ellipse cx="60" cy="52" rx="59" ry="54" fill="url(#aura)"/>
    <path d="${sparks}"
      stroke="#22baff" stroke-width="5" fill="none" stroke-linejoin="round"/>
    <path d="${sparks}"
      stroke="#eaffff" stroke-width="2" fill="none"/>
    ${pedestal}
    <ellipse cx="60" cy="96" rx="28" ry="5" fill="#187be6" stroke="#75f7ff" stroke-width="2"/>
    <ellipse cx="60" cy="95" rx="18" ry="3" fill="#fffed8"/>
    <g stroke-linejoin="round">
      <path d="${bolt}" transform="translate(3 4)" fill="#c95303" stroke="#7d3006" stroke-width="6"/>
      <path d="${bolt}" fill="url(#gold)" stroke="#ffae14" stroke-width="5"/>
      <path d="${bolt}" fill="@light" stroke="#fff7a3" stroke-width="2.6"/>
    </g>
    <path d="M57 7H91L67 16 25 58Z" fill="#fffde7"/>
    <path d="M91 7 66 39 55 44 67 16Z M51 58 60 52 38 94Z" fill="#f18b08"/>
    <path d="M25 58 55 44 94 39 60 52Z" fill="#ffffbf"/>
    <path d="M94 39 38 94 60 52Z" fill="#ffad10"/>
    <path d="M35 8 38 19 48 22 38 24 35 36 32 24 22 22 32 19Z M83 67 85 74 92 76 85 78 83 86 81 78 74 76 81 74Z" fill="white"/>`,
  star: `${pedestal}<path d="M60 71v27" stroke="url(#gold)" stroke-width="10"/>
    <path d="${star}" fill="url(#gold)" stroke="#b9530e" stroke-linejoin="round" stroke-width="7"/>
    <path d="${star}" fill="url(#shine)" stroke="#fff7a7" stroke-linejoin="round" stroke-width="4"/>
    <path d="M21 44 60 55 60 14 47 39Z M60 55 85 90 80 64 99 45Z" fill="white" opacity=".45"/>
    <circle cx="60" cy="54" r="8" fill="#fffde7"/>`,
  sprout: `<path d="M61 81Q63 53 72 29" fill="none" stroke="url(#gold)" stroke-width="7"/>
    <path fill="url(#shine)" stroke="#086e63" stroke-width="2" d="M61 62Q11 69 10 25Q62 22 61 62M65 51Q57 7 104 6Q112 48 65 51M61 73Q76 38 109 53Q100 80 61 73"/>
    <path d="M22 34 59 60M68 44 94 15M68 70 97 57" stroke="#d4ff9a" stroke-width="3"/>
    <path d="M23 74H97L87 105Q60 121 33 105Z" fill="url(#rim)" stroke="#ffc677" stroke-width="2"/>
    <ellipse cx="60" cy="75" rx="37" ry="7" fill="#391b34" stroke="url(#gold)" stroke-width="5"/>
    <path d="m60 85 9 10-9 10-9-10Z" fill="url(#shine)"/>`,
  robot: `<path d="M60 28V13" stroke="#ffa747" stroke-width="4"/><circle cx="60" cy="10" r="6" fill="url(#gold)"/>
    <rect x="33" y="59" width="54" height="42" rx="16" fill="url(#shine)" stroke="#0f4866" stroke-width="3"/>
    <path d="M23 76 14 90M97 76 106 90" stroke="url(#gold)" stroke-linecap="round" stroke-width="15"/>
    <rect x="16" y="21" width="88" height="51" rx="19" fill="url(#shine)" stroke="#d4fdff" stroke-width="2"/>
    <rect x="23" y="31" width="74" height="33" rx="15" fill="url(#base)"/>
    <path d="M39 45v7M81 45v7M55 53q5 7 10 0" fill="none" stroke-linecap="round" stroke="#74ffff" stroke-width="6"/>
    <circle cx="60" cy="85" r="7" fill="url(#gold)"/>
    <rect x="25" y="97" width="31" height="14" rx="7" fill="url(#rim)"/><rect x="64" y="97" width="31" height="14" rx="7" fill="url(#rim)"/>`,
  planet: `${pedestal}<path d="M60 95V74" stroke="url(#gold)" stroke-width="8"/>
    <g transform="rotate(-24 60 52)"><ellipse cx="60" cy="52" rx="59" ry="14" stroke="url(#gold)" fill="none" stroke-width="5"/>
    <circle cx="60" cy="52" r="41" fill="url(#shine)" stroke="#ffc2ff" stroke-width="2"/>
    <path d="M22 38Q54 57 99 39M32 79Q63 88 90 77" stroke="#fff7" stroke-width="7" fill="none"/>
    <path d="M2 51c0 23 116 23 116 0" fill="none" stroke="url(#gold)" stroke-width="8"/></g>
    <circle cx="98" cy="18" r="8" fill="url(#gold)"/>`,
  ruby: `${pedestal}<path d="M56 93 21 49 37 22 67 9 98 39 93 70Z" fill="url(#shine)" stroke="#ff9e8a" stroke-width="3"/>
    <path d="M56 93 44 40 67 9 75 46Z" fill="#ff154d"/><path d="M56 93 75 46 98 39Z" fill="#8b093c"/>
    <path d="M21 49 37 22 67 9 44 40Z M75 46 67 9 98 39Z" fill="#ffb6be"/>
    <path d="M21 49 44 40 75 46 98 39M56 91 44 40 65 12" fill="none" stroke="#fff7bd" stroke-width="2"/>
    <path d="M44 18 47 37 62 40 47 43 44 60 41 43 24 40 41 37Z" fill="white"/>`,
  arcade: `<path d="M23 10 91 7 104 15 100 103 83 114 18 108 14 69 26 59Z" fill="url(#rim)" stroke="#43cddd" stroke-width="2"/>
    <path d="M18 9 88 13 85 31 16 26Z M14 69 85 73 84 86 15 81Z" fill="url(#shine)"/>
    <path d="M22 29 81 33 79 66 25 62Z" fill="#0a1545" stroke="#da62e6" stroke-width="3"/>
    <path d="m28 56 13-14 9 10 7-5 15 14Z" fill="#38ddee"/><circle cx="63" cy="42" r="6" fill="#ffb433"/>
    <path d="M33 18 71 21M32 74v-9" stroke="#fffe9a" stroke-width="4"/><circle cx="32" cy="64" r="6" fill="#fe2066"/>
    <path d="M57 76h4M70 77h4" stroke="#fa2163" stroke-linecap="round" stroke-width="6"/>
    <rect x="40" y="90" width="20" height="10" rx="3" fill="url(#gold)"/>`,
  moon: `${pedestal}<path d="M73 8C11 0 0 90 58 96Q97 98 106 60C63 89 30 29 73 8" fill="url(#shine)" stroke="#ecfaff" stroke-width="3"/>
    <path d="${star}" transform="translate(55 14) scale(.44)" fill="url(#gold)" stroke="#fff8ab" stroke-width="4"/>
    <path d="M33 43Q27 70 53 84" stroke="#ebffff" stroke-width="4" stroke-linecap="round" fill="none"/>`,
  rocket: `<path d="M40 55Q6 69 16 110L47 85H73L104 110Q111 67 80 55" fill="url(#shine)" stroke="#802626" stroke-width="3"/>
    <path d="M42 96H78L72 108H48Z" fill="url(#gold)"/>
    <path d="M60 4Q21 39 39 95H81Q99 39 60 4" fill="url(#silver)" stroke="#fff0bb" stroke-width="2"/>
    <path d="M39 36Q44 18 60 4Q76 18 81 36ZM38 85H82L80 96H40Z" fill="url(#shine)"/>
    <circle cx="60" cy="57" r="16" fill="url(#base)" stroke="url(#gold)" stroke-width="5"/>
    <path d="M52 56L60 49" stroke="#68eaff" stroke-width="6" stroke-linecap="round"/>`,
  castle: `${pedestal}<path d="M26 59H94V94H26Z" fill="url(#base)"/>
    ${[27,93,60].map((x,i)=>`<g transform="translate(${x},${i===2?0:19})"><path d="M-13 39H13V${i===2?99:74}H-13Z" fill="url(#shine)" stroke="#d8ffff" stroke-width="2"/>
      <path d="M0 6 18 42H-18Z" fill="url(#gold)" stroke="#ffea9e" stroke-width="2"/>
      <path d="M0 50v12" stroke="#224387" stroke-width="6"/></g>`).join('')}
    <path d="M52 98V82a8 8 0 0 1 16 0V98Z" fill="url(#base)"/>`,
  trophy: `${pedestal}<path d="M35 26H8Q9 60 43 61M85 26H112Q111 60 77 61" stroke="url(#gold)" stroke-width="8" fill="none"/>
    <path d="M29 22H91Q86 63 66 70V84L82 94H38L54 84V70Q34 63 29 22Z" fill="url(#gold)" stroke="#ffce5d" stroke-width="2"/>
    <ellipse cx="60" cy="21" rx="32" ry="8" fill="#8c3307" stroke="#ffef83" stroke-width="4"/>
    <path d="${star}" transform="translate(42 30) scale(.3)" fill="#fffdac" stroke="#ee790c" stroke-width="4"/>
    <path d="M81 4 84 18 99 22 84 25 81 39 77 25 64 22 77 18Z" fill="white"/>`,
};

export function propArt({id, color}, scene) {
  const prefix = scene + '-' + id + '-';
  const metal = (name, colors) => `<linearGradient id="${prefix}${name}">${colors.map((c,i) =>
    `<stop offset="${i/(colors.length-1)}" stop-color="${c}"/>`).join('')}</linearGradient>`;
  return `<svg viewBox="0 0 120 120" class="charm-art" aria-hidden="true">
    <defs>${metal('gold',['#c26505','#fff7ae','#ffb91c','#ba4c06','#ffdf53'])}
    ${metal('silver',['#7183a3','#fff','#b8e6ff','#32578d'])}
    ${metal('rim',['#120e28','#667492','#182347','#080b24','#535a89'])}
    ${metal('base',['#25315d','#060925','#394779'])}
    <radialGradient id="${prefix}shine" cx="32%" cy="22%" r="85%">
    <stop stop-color="#fff"/><stop offset=".34" stop-color="${color}"/><stop offset="1" stop-color="#232357"/>
    </radialGradient></defs>
    <ellipse cx="60" cy="109" rx="43" ry="8" fill="#0d072978"/>
    ${figures[id].replaceAll('url(#', 'url(#'+prefix).replace('@aura',prefix+'aura').replaceAll('@light',color)}</svg>`;
}
