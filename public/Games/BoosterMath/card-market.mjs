import { saveKey } from './save-slot.mjs';
import { escapeText } from './library.mjs';
import { cardLanguage, rarityInfo } from './tcgdex.mjs';
import { firstQuotes } from './base-first-prices.mjs';

const day = 86400000;
const storageKey = saveKey('market');
const maxEntries = 600;
const prices = new Map();
const inFlight = new Map();
const queue = new Set();
const money = (n) => Number.isFinite(n) && n > 0;
const finishName = (key) =>
  key.replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase());

// Use actual market quotes, never listing highs, lows or a price inferred from rarity.
export function marketQuote(pricing) {
  const us = pricing?.tcgplayer;
  if (us?.unit === 'USD') {
    const entries = Object.entries(us)
      .filter(
        ([key, item]) =>
          /^[a-z0-9 _-]{1,60}$/i.test(key) && money(item?.marketPrice),
      )
      .map(([key, item]) => [finishName(key), item.marketPrice]);
    if (entries.length) return { unit: 'USD', updated: us.updated, entries };
  }
  const eu = pricing?.cardmarket;
  if (eu?.unit === 'EUR') {
    const entries = [
      ['Standard', eu.trend],
      ['Holo', eu['trend-holo']],
    ].filter(([, n]) => money(n));
    if (entries.length) return { unit: 'EUR', updated: eu.updated, entries };
  }
  return null;
}

const formats = Object.fromEntries(
  ['USD', 'EUR'].map((currency) => [
    currency,
    new Intl.NumberFormat('en-US', { style: 'currency', currency }),
  ]),
);
export const cashText = cents => formats.USD.format(cents / 100);

export function cardBalances(s) {
  const cash = cashText(s.journey.cashCents);
  const value = Object.keys(s.owned).length ? '…' : cashText(0);
  return `<div class="cash" title="In-game cash earned from selling cards">Cash<strong class="${cash.length > 9 ? 'long-total' : ''}">${cash}</strong></div>
    <div class="card-value">Card value<strong id="card-value">${value}</strong></div>`;
}

export function priceText(quote) {
  if (!quote) return 'No price';
  const amounts = quote.entries.map(([, value]) => value);
  const format = formats[quote.unit].format;
  const low = format(Math.min(...amounts)),
    high = format(Math.max(...amounts));
  return low === high ? low : low + '–' + high;
}

// Cards have no saved finish. Value each copy at the displayed starting price.
function indexedQuote(quote, usdPerEuro) {
  const rate = quote.unit === 'EUR' ? usdPerEuro : 1;
  const values = quote.entries.map(([, n]) => n * rate);
  return { quote, high: Math.max(...values), low: Math.min(...values) };
}

// The provider's base1 rows mix printings. Keep stamped USD quotes separate even offline.
const editionPrices = new Map([...firstQuotes].map(([id, quote]) => [id, indexedQuote(quote, 1)]));

// Compare ranges in one currency, but keep the original quotes for display.
export function buildPriceIndex({ date, usdPerEuro, quotes }, recent = prices) {
  const asOf = Date.parse(date);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(asOf) ||
      !money(usdPerEuro) || !quotes || !Object.keys(quotes).length)
    throw Error('Invalid price list');
  const index = new Map(editionPrices);
  for (const [id, row] of Object.entries(quotes)) {
    if (editionPrices.has(id)) continue;
    const saved = recent.get(id);
    let quote;
    if (saved && saved.time > asOf) quote = saved.quote;
    else if (row) {
      const [unit, ...entries] = row;
      if (!Object.hasOwn(formats, unit) || !entries.length ||
          !entries.every(([name, n]) => typeof name === 'string' && money(n)))
        throw Error('Invalid market quote');
      quote = { unit, entries, listDate: date };
    }
    if (quote) index.set(id, indexedQuote(quote, usdPerEuro));
  }
  return index;
}

export function sortByPrice(cards, order, index) {
  const descending = order === 'high';
  cards.sort((a, b) => {
    const left = index.get(a.id), right = index.get(b.id);
    if (!left || !right) return Number(!!right) - Number(!!left);
    return descending ? right.high - left.high : left.low - right.low;
  });
}

// Share one local list for the whole collection. Live quotes refresh individual entries.
let priceList, loading, ranked;
export const marketUpdates = new EventTarget();
async function readPriceList() {
  const response = await fetch(new URL('market-prices.json', import.meta.url), {signal:AbortSignal.timeout?.(6000)});
  if (!response.ok) throw Error('Price list unavailable');
  const data = await response.json();
  priceList = { index: buildPriceIndex(data), usdPerEuro: data.usdPerEuro, date: data.date };
  return priceList.index;
}

export const marketReady = () => !!priceList;
export function loadMarket() {
  return loading ??= readPriceList().catch(error => {
    loading = null;
    throw error;
  });
}

// Without the local exchange rate only USD quotes can contribute to a cash total.
export function availablePrices() {
  if (priceList) return priceList.index;
  const cached = new Map(editionPrices);
  for (const [id, { quote }] of prices)
    if (quote?.unit === 'USD' && !editionPrices.has(id)) cached.set(id, indexedQuote(quote, 1));
  return cached;
}

// Freeze the quotes used to rank a gallery so pages and details agree even
// while previously visible cards finish their live requests.
export async function loadPriceIndex() {
  ranked = new Map(await loadMarket());
  const date = new Date(priceList.date).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
  return { index: ranked, date };
}

function readCache() {
  try {
    const rows = JSON.parse(localStorage.getItem(storageKey) || '[]');
    for (const [id, saved] of rows.slice(-maxEntries)) {
      const q = saved.quote;
      if (
        typeof id !== 'string' ||
        !Number.isFinite(saved.time) ||
        saved.time > Date.now()
      )
        continue;
      if (
        q !== null &&
        (!Object.hasOwn(formats, q.unit) ||
          !Array.isArray(q.entries) ||
          !q.entries.length ||
          !q.entries.every(([name, n]) => typeof name === 'string' && money(n)))
      )
        continue;
      prices.set(id, saved);
    }
  } catch {
    /* The game also works without a persistent price cache. */
  }
}

let saveTimer;
function savePrices() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  try {
    localStorage.setItem(storageKey, JSON.stringify([...prices]));
  } catch {
    /* Keep the in-memory copy when storage is full. */
  }
}

function remember(id, quote) {
  prices.delete(id);
  prices.set(id, { quote, time: Date.now() });
  if (prices.size > maxEntries) prices.delete(prices.keys().next().value);
  if (priceList) {
    if (quote) priceList.index.set(id, indexedQuote(quote, priceList.usdPerEuro));
    else priceList.index.delete(id);
  }
  marketUpdates.dispatchEvent(new Event('change'));
  clearTimeout(saveTimer);
  saveTimer = setTimeout(savePrices, 250);
}

export function priceRequest(id) {
  if (firstQuotes.has(id)) return null;
  const lang = cardLanguage(id);
  // Some provider IDs contain a literal escape sequence, such as exu-%3F.
  const code = id.replace(/^ja_/, '');
  return {
    code,
    url:
      'https://api.tcgdex.net/v2/' +
      lang +
      '/cards/' +
      encodeURIComponent(code),
  };
}

let retryAfter = 0;
async function fetchQuote(id) {
  if (navigator.onLine === false || Date.now() < retryAfter)
    throw Error('Unavailable');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8500);
  try {
    const { url, code } = priceRequest(id);
    const response = await fetch(url, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (response.status === 429)
      retryAfter =
        Date.now() + (Number(response.headers.get('Retry-After')) || 60) * 1000;
    if (!response.ok) throw Error('Unavailable');
    const raw = await response.json();
    if (raw?.id !== code) throw Error('Mismatched card');
    const quote = marketQuote(raw.pricing);
    remember(id, quote);
    return quote;
  } finally {
    clearTimeout(timer);
  }
}

// Share requests for duplicate cards. Skip queued tiles when the player scrolls away.
function pump() {
  for (const el of queue) {
    const id = el.dataset.card;
    let task = inFlight.get(id);
    if (!task && inFlight.size >= 4) continue;
    queue.delete(el);
    if (!task) {
      task = fetchQuote(id).finally(() => {
        inFlight.delete(id);
        pump();
      });
      inFlight.set(id, task);
    }
    task.then(
      (quote) => el.show(quote),
      () => el.show(priceList?.index.get(id)?.quote ?? prices.get(id)?.quote, true),
    );
  }
}

function requestPrice(el) {
  const edition = firstQuotes.get(el.dataset.card);
  if (edition) return el.show(edition);
  const row = prices.get(el.dataset.card);
  if (row || priceList) el.show(priceList ? priceList.index.get(el.dataset.card)?.quote : row.quote);
  if (!row || Date.now() - row.time >= day) {
    queue.add(el);
    pump();
  }
}

export function marketLine(c, view = 'tile', useRanking = false) {
  if (c.series === 'archive') return '';
  const rarity = rarityInfo(c);
  const rank =
    view === 'tile'
      ? '<span class="card-rank rarity-' +
        (rarity?.tier || 'other') +
        '">' +
        escapeText(rarity?.label || 'Unrated') +
        '</span>'
      : '';
  return (
    '<card-market ' + (useRanking ? 'data-ranked ' : '') + 'data-card="' +
    escapeText(c.id) +
    '" data-view="' +
    view +
    '">' +
    rank +
    '<span class="quote">' + (view === 'pocket' ? '…' : 'Checking…') + '</span></card-market>'
  );
}

if (typeof customElements !== 'undefined') {
  readCache();
  window.addEventListener('pagehide', savePrices);
  const observer =
    typeof IntersectionObserver === 'undefined'
      ? null
      : new IntersectionObserver((entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) requestPrice(entry.target);
            else queue.delete(entry.target);
          }
        });
  customElements.define(
    'card-market',
    class extends HTMLElement {
      connectedCallback() {
        if (this.hasAttribute('data-ranked'))
          return this.show(ranked.get(this.dataset.card)?.quote);
        if (observer) observer.observe(this);
        else requestPrice(this);
      }
      disconnectedCallback() {
        observer?.unobserve(this);
        queue.delete(this);
      }
      show(quote, failed = false) {
        if (!this.isConnected) return;
        const value = this.querySelector('.quote');
        const missing = failed ? 'Unavailable' : 'No price';
        const text = quote ? priceText(quote) : missing;
        const source = quote?.source ?? (quote?.unit === 'USD'
          ? 'TCGplayer market · USD'
          : 'Cardmarket trend · EUR');
        const date = quote?.listDate
          ? 'Price list ' + quote.listDate
          : quote?.updated?.match?.(/^\d{4}-\d{2}-\d{2}/)?.[0];
        const note = [
          source,
          date,
          (failed || navigator.onLine === false) && 'Saved price',
        ]
          .filter(Boolean)
          .join(' · ');
        this.toggleAttribute('data-priced', !!quote);
        if (this.dataset.view === 'detail') {
          value.innerHTML =
            '<strong>Estimated value</strong>' +
            (quote
              ? quote.entries
                  .map(
                    ([name, n]) =>
                      '<span class="quote-row"><span>' +
                      escapeText(name) +
                      '</span><b>' +
                      formats[quote.unit].format(n) +
                      '</b></span>',
                  )
                  .join('') +
                '<small>' +
                escapeText(note) +
                '</small><small>' + (quote.source ? '' : 'Via TCGdex. ') + 'Prices vary by printing and condition.</small>'
              : failed
                ? '<span>Price unavailable. Check your connection.</span>'
                : '<span>No market price listed.</span>');
        } else {
          const pocket = this.dataset.view === 'pocket';
          if (pocket) {
            value.textContent = quote ? text.replace(/–.+$/, '+') : '—';
            this.classList.toggle('long-price', value.textContent.length > 8);
          } else {
            value.textContent = text;
          }
          this.title = quote ? text + ' · ' + note : missing;
          const card = pocket ? this.parentElement.querySelector('.album-card') : this.closest('button');
          card?.setAttribute(
            'aria-description',
            [this.querySelector('.card-rank')?.textContent, this.title]
              .filter(Boolean)
              .join(' · '),
          );
        }
      }
    },
  );
}
