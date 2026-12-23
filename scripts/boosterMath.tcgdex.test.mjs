import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  marketQuote,
  priceRequest,
  priceText,
  marketLine,
  buildPriceIndex,
  sortByPrice,
} from '../public/Games/BoosterMath/card-market.mjs';
import {
  catalogStatus,
  cardImageUrls,
  cardMeta,
  printDescription,
  rarityInfo,
  setImageCoverage,
  setMeta,
  variantText,
} from '../public/Games/BoosterMath/tcgdex.mjs';
import {
  cards,
  setById,
  sets,
} from '../public/Games/BoosterMath/library.mjs';

test('quotes use real market prices by finish and keep separate currencies', () => {
  const tcgplayer = {
    unit: 'USD',
    updated: '2026-12-15T00:00:00Z',
    normal: {marketPrice: 2.5, lowPrice: .08, highPrice: 1000},
    'reverse-holofoil': {marketPrice: 1.25},
    holofoil: {marketPrice: null, midPrice: 20},
  };
  const cardmarket = { unit: 'EUR', trend: .03, 'trend-holo': 0 };
  const quote = marketQuote({tcgplayer,cardmarket});
  assert.equal(quote.updated, tcgplayer.updated);
  assert.deepEqual(quote.entries, [['Normal', 2.5], ['Reverse holofoil', 1.25]]);
  assert.equal(priceText(quote), '$1.25–$2.50');
  assert.equal(priceText(marketQuote({cardmarket})), '€0.03');
  assert.equal(marketQuote({tcgplayer: {unit:'USD', normal:{lowPrice: 5}}}), null);
  assert.equal(marketQuote({cardmarket:{unit:'EUR',trend:-1}}), null);
  assert.equal(priceText(marketQuote(null)), 'No price');
  assert.equal(marketLine({series:'archive'}), '');
});
test('price order compares ranges numerically, converts euros and puts missing prices last', () => {
  const date = '2026-01-01';
  const book = buildPriceIndex({ date, usdPerEuro: 1.2, quotes: {
    a: ['USD', ['Normal', 2], ['Holo', 100]],
    b: ['USD', ['Normal', 10]],
    c: ['EUR', ['Standard', 9]],
    d: null,
    e: ['USD', ['Normal', 10]],
    f: ['USD', ['Normal', 220]],
  } }, new Map([
    ['a', { time: Date.parse(date) - 1, quote: null }],
    ['f', { time: Date.parse(date) + 1, quote: { unit: 'USD', entries: [['Standard', 1]] } }],
  ]));
  const ids = order => {
    const rows = ['d', 'a', 'b', 'c', 'e', 'f', 'unlisted'].map(id => ({ id }));
    sortByPrice(rows, order, book);
    return rows.map(({ id }) => id);
  };
  assert.deepEqual(ids('high'), ['a', 'c', 'b', 'e', 'f', 'd', 'unlisted']);
  assert.deepEqual(ids('low'), ['f', 'a', 'b', 'e', 'c', 'd', 'unlisted']);
  assert.equal(priceText(book.get('c').quote), '€9.00');
  assert.throws(() => buildPriceIndex({ date, usdPerEuro: 0, quotes: { a: null } }));
});
test('every card can request its own language and print, including encoded IDs', () => {
  const synced = cards.filter(c => c.series !== 'base1st');
  const urls = new Set(synced.map((c) => priceRequest(c.id).url));
  assert.equal(urls.size, synced.length);
  assert.equal(priceRequest('base1st-4'), null);
  assert.ok(urls.has('https://api.tcgdex.net/v2/en/cards/base1-4'));
  assert.ok(urls.has('https://api.tcgdex.net/v2/ja/cards/SV1S-001'));
  assert.ok(urls.has('https://api.tcgdex.net/v2/en/cards/exu-%253F'));
});
test('offline price list covers the entire catalog before pagination', async () => {
  const url = new URL('../public/Games/BoosterMath/market-prices.json', import.meta.url);
  const data = JSON.parse(await readFile(url, 'utf8'));
  const synced = cards.filter(c => c.series !== 'base1st');
  assert.equal(Object.keys(data.quotes).length, synced.length);
  assert.ok(synced.every(c => Object.hasOwn(data.quotes, c.id)));
  const index = buildPriceIndex(data);
  assert.ok(setById.base1st.cards.every(c => index.get(c.id)?.low > 0));
  assert.equal(index.get('base1st-4').low, 7125.25);
  assert.ok(setById.base1st.cards.every(c => index.get(c.id).quote.entries.length === 1 &&
    index.get(c.id).quote.entries[0][0].startsWith('1st Edition')));
  for (const japanese of [true, false]) {
    const group = cards.filter(c => c.id.startsWith('ja_') === japanese);
    const priced = group.filter(c => index.has(c.id)).length;
    assert.ok(priced > 24);
    for (const order of ['high', 'low']) {
      const rows = [...group];
      sortByPrice(rows, order, index);
      assert.ok(rows.slice(priced).every(c => !index.has(c.id)));
      for (let i = 1; i < priced; i++) {
        const previous = index.get(rows[i - 1].id)[order];
        const current = index.get(rows[i].id)[order];
        assert.ok(order === 'high' ? previous >= current : previous <= current);
      }
    }
  }
});
test('runtime metadata covers every catalog record with synced facts', () => {
  assert.equal(cards.length, 34902);
  assert.equal(sets.length, 327);
  assert.ok(setById.archive);
  const catalogSets = sets.filter((set) => set.id !== 'archive');
  assert.equal(catalogSets.length, 327);
  const ids = new Set();
  let detailed = 0;
  let withImages = 0;
  for (const card of cards) {
    assert.equal(ids.has(card.id), false, 'duplicate card id ' + card.id);
    ids.add(card.id);
    const meta = cardMeta(card);
    assert.ok(meta, 'missing metadata for ' + card.id);
    detailed++;
    if (meta.image) {
      withImages++;
      const urls = cardImageUrls(card);
      assert.ok(urls, 'missing image URL for ' + card.id);
      assert.equal(urls.image, meta.image);
      assert.equal(urls.low, meta.image + '/low.webp');
      assert.equal(urls.high, meta.image + '/high.webp');
      assert.match(urls.image, /^https:\/\/assets\.tcgdex\.net\//);
    } else {
      assert.equal(cardImageUrls(card), null);
    }
  }
  assert.equal(detailed, 34902);
  assert.equal(withImages, 23820);
  const status = catalogStatus();
  assert.equal(status.cardCount, 34902);
  assert.equal(status.detailsCount, 34902);
  assert.equal(status.imageCount, 23820);
  assert.equal(status.imageMissing, 11082);
  assert.ok(status.syncedAt);
  for (const set of catalogSets) {
    const meta = setMeta(set);
    assert.ok(meta, 'missing set metadata for ' + set.id);
    assert.ok(meta.releaseDate, 'missing release date for ' + set.id);
    assert.equal(typeof meta.total, 'number');
    const coverage = setImageCoverage(set);
    assert.equal(coverage.total, set.cards.length);
    assert.ok(coverage.withImages <= coverage.total);
  }
  assert.equal(setImageCoverage(setById.base1).withImages, 102);
  assert.equal(setImageCoverage(setById['ja_S12a']).withImages, 254);
});

test('runtime helpers expose accurate rarity, variants, images and booster codes', () => {
  const charizard = cardMeta('base1-4');
  assert.equal(charizard.rarity, 'Rare');
  assert.equal(charizard.hp, 120);
  assert.deepEqual(charizard.types, ['Fire']);
  assert.equal(charizard.illustrator, 'Mitsuhiro Arita');
  assert.deepEqual(charizard.variants, ['firstEdition', 'holo']);
  assert.deepEqual(rarityInfo('base1-4'), {
    label: 'Rare',
    tier: 'rare',
    short: 'R',
  });
  assert.equal(variantText('base1-4'), 'First Edition · Holo');
  assert.match(printDescription('base1-4'), /holo unlimited/);
  assert.match(printDescription('base1-4'), /1st-edition/);
  assert.equal(cardImageUrls('base1-4').high, 'https://assets.tcgdex.net/en/base/base1/4/high.webp');
  assert.deepEqual(cardImageUrls('ja_S12a-001'), {
    low: 'https://assets.tcgdex.net/ja/S/S12a/001/low.webp',
    high: 'https://assets.tcgdex.net/ja/S/S12a/001/high.webp',
    image: 'https://assets.tcgdex.net/ja/S/S12a/001',
  });
  // Cards whose TCGdex record has no image must stay missing.
  assert.equal(cardImageUrls('30th-c-001'), null);
  assert.equal(cardMeta('30th-c-001').image, undefined);
  // "None" rarity is not presented as an invented rarity tier.
  assert.equal(rarityInfo('30th-c-001'), null);
  assert.equal(rarityInfo('ja_S12a-001'), null);
  assert.deepEqual(setMeta({ id: 'base1', code: 'base1', lang: 'en' }), {
    id: 'base1',
    name: 'Base Set',
    releaseDate: '1999-01-09',
    serie: { id: 'base', name: 'Base' },
    cardCount: {
      firstEd: 103,
      holo: 64,
      normal: 351,
      official: 102,
      reverse: 0,
      total: 102,
    },
    total: 102,
    official: 102,
    logo: 'https://assets.tcgdex.net/en/base/base1/logo',
    tcgOnline: 'BS',
    abbreviation: { official: 'BS' },
    legal: { expanded: false, standard: false },
    booster: {
      label: 'Base Set Booster',
      code: 'BS',
      source: 'TCGdex set code (API v2 has no booster-pack endpoint)',
    },
  });
  const jaSet = setMeta(setById['ja_S12a']);
  assert.equal(jaSet.releaseDate, '2022-12-02');
  assert.equal(jaSet.booster, undefined);
  assert.equal(jaSet.total, 258);
  assert.equal(jaSet.official, 172);
});
