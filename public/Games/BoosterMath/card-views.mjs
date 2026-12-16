import { saveKey } from './save-slot.mjs';
const sizes = ['large', 'medium', 'small'];
function sizeButton(size, index, current) {
  const side = index + 1;
  const unit = 24 / side;
  const cells = Array.from({ length: side * side }, (_, n) =>
    `<rect x="${(n % side) * unit + 1}" y="${Math.floor(n / side) * unit + 1}" width="${unit - 2}" height="${unit - 2}" rx="${3 / side}"/>`,
  ).join('');
  const label = size[0].toUpperCase() + size.slice(1) + ' cards';
  return `<button type="button" data-size-choice="${size}" aria-label="${label}" title="${label}" aria-pressed="${current === size}">
    <svg class="symbol" aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">${cells}</svg></button>`;
}
const glyphs = {
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM15 15l6 6',
  filters: 'M3 7h3m6 0h9M3 17h9m6 0h3M12 7a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm6 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  back: 'm15 5-7 7 7 7',
  next: 'm9 5 7 7-7 7',
  close: 'M6 6l12 12M6 18 18 6',
  zoom: 'M8 3H3v5m13-5h5v5M8 21H3v-5m13 5h5v-5',
  check: 'm4 12 5 5L20 6',
};
export const glyph = (name) =>
  `<svg class="symbol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${glyphs[name]}"/></svg>`;

export function cardSizes(key) {
  let selected = 'medium';
  try {
    const saved = localStorage.getItem(key);
    if (sizes.includes(saved)) selected = saved;
  } catch {
    // The view still works for this session without browser storage.
  }
  return {
    get value() { return selected; },
    controls() {
      return `<div class="size-switch" role="group" aria-label="Card size">
        ${sizes.map((size, index) => sizeButton(size, index, selected)).join('')}
      </div>`;
    },
    choose(button, grid) {
      const size = button.dataset.sizeChoice;
      if (!sizes.includes(size)) return;
      selected = size;
      grid.dataset.size = size;
      for (const choice of button.parentElement.querySelectorAll('[data-size-choice]'))
        choice.setAttribute('aria-pressed', String(choice === button));
      try {
        localStorage.setItem(key, size);
      } catch {
        // Remember the choice in memory when storage is unavailable.
      }
    },
  };
}

export const albumSize = cardSizes(saveKey('album-size'));
