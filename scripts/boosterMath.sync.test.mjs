import assert from 'node:assert/strict';
import test from 'node:test';
import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  boosterInfo,
  fetchJsonWithRetry,
  mergeCatalog,
  renderSyncReport,
  runSync,
  slimCardDetail,
} from './boosterMath.sync.mjs';

const response = (data, status = 200, headers = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: { get: (key) => headers[key.toLowerCase()] ?? null },
  text: async () => (typeof data === 'string' ? data : JSON.stringify(data)),
});
const baseDetail = (id, name, extra = {}) => {
  const set = id.slice(0, id.lastIndexOf('-'));
  const localId = id.slice(id.lastIndexOf('-') + 1);
  const ja = id.startsWith('S12a');
  return {
    id,
    localId,
    name,
    category: 'Pokemon',
    rarity: 'Common',
    hp: 60,
    types: ['Grass'],
    illustrator: 'Artist',
    stage: 'Basic',
    variants: {
      normal: true,
      reverse: true,
      holo: false,
      firstEdition: false,
      wPromo: false,
    },
    variants_detailed: [
      { type: 'normal', size: 'standard', pricing: { tcgplayer: { lowPrice: 1 } } },
      { type: 'reverse', size: 'standard', foil: 'pokeball', pricing: { cardmarket: { avg: 5 } } },
      { type: 'normal', size: 'standard' },
    ],
    legal: { standard: true, expanded: true },
    updated: '2026-01-01T00:00:00Z',
    set: { id: set, name: set },
    image: ja
      ? 'https://assets.tcgdex.net/ja/S/S12a/001'
      : 'https://assets.tcgdex.net/en/' + set + '/' + set + '/' + localId,
    ...extra,
  };
};

function mockApi() {
  const state = {
    calls: [],
    detailCalls: new Map(),
    failIds: new Set(),
    retryOnce: new Set(['base1-2']),
    extraBaseCards: [],
    includeNewSet: true,
  };
  const details = {
    'base1-1': baseDetail('base1-1', 'Bulbasaur', {
      rarity: 'Common',
      illustrator: 'Mitsuhiro Arita',
    }),
    'base1-2': baseDetail('base1-2', 'Ivysaur', {
      rarity: 'Uncommon',
      illustrator: 'Ken Sugimori',
      image: undefined,
      hp: 80,
    }),
    'new1-001': baseDetail('new1-001', 'Newmon', {
      rarity: 'Rare',
      hp: 90,
      types: ['Fire'],
      variants: {
        normal: true,
        reverse: false,
        holo: true,
        firstEdition: false,
        wPromo: false,
      },
      variants_detailed: [{ type: 'holo', size: 'standard' }],
      set: { id: 'new1', name: 'New Set' },
      image: 'https://assets.tcgdex.net/en/new1/new1/001',
    }),
    'S12a-001': baseDetail('S12a-001', 'パラス', {
      rarity: 'None',
      hp: 70,
      illustrator: 'Mizue',
    }),
  };
  const fetchImpl = async (url) => {
    const parsed = new URL(url);
    const endpoint = parsed.pathname.replace('/v2', '');
    state.calls.push(endpoint);
    if (endpoint === '/en/series/tcgp')
      return response({ sets: [{ id: 'A1' }] });
    if (endpoint === '/en/sets') {
      const sets = [
        { id: 'A1', name: 'Pocket Set', cardCount: { total: 1, official: 1 } },
        {
          id: 'base1',
          name: 'Base Set',
          cardCount: {
            total: 2 + state.extraBaseCards.length,
            official: 2 + state.extraBaseCards.length,
          },
          logo: 'logo-base1',
        },
        { id: 'empty', name: 'Empty Set', cardCount: { total: 10, official: 10 } },
      ];
      if (state.includeNewSet)
        sets.push({
          id: 'new1',
          name: 'New Set',
          cardCount: { total: 1, official: 1 },
        });
      return response(sets);
    }
    if (endpoint === '/en/cards') {
      const cards = [
        {
          id: 'A1-1',
          localId: '1',
          name: 'Pocketmon',
          image: 'https://assets.tcgdex.net/en/pocket/1/1',
        },
        {
          id: 'base1-1',
          localId: '1',
          name: 'Bulbasaur',
          image: 'https://assets.tcgdex.net/en/base1/base1/1',
        },
        { id: 'base1-2', localId: '2', name: 'Ivysaur' },
        ...state.extraBaseCards,
      ];
      if (state.includeNewSet)
        cards.push({
          id: 'new1-001',
          localId: '001',
          name: 'Newmon',
          image: 'https://assets.tcgdex.net/en/new1/new1/001',
        });
      return response(cards);
    }
    if (endpoint === '/ja/sets')
      return response([
        {
          id: 'S12a',
          name: 'VSTARユニバース',
          cardCount: { total: 1, official: 1 },
        },
      ]);
    if (endpoint === '/ja/cards')
      return response([
        {
          id: 'S12a-001',
          localId: '001',
          name: 'パラス',
          image: 'https://assets.tcgdex.net/ja/S/S12a/001',
        },
      ]);
    let match = endpoint.match(/^\/(en|ja)\/sets\/(.+)$/);
    if (match) {
      const id = decodeURIComponent(match[2]);
      const map = {
        base1: {
          id: 'base1',
          name: 'Base Set',
          releaseDate: '1999-01-09',
          serie: { id: 'base', name: 'Base' },
          cardCount: { total: 102, official: 102 },
          logo: 'https://assets.tcgdex.net/en/base/base1/logo',
          tcgOnline: 'BS',
          abbreviation: { official: 'BS' },
          cards: [],
        },
        new1: {
          id: 'new1',
          name: 'New Set',
          releaseDate: '2026-02-01',
          serie: { id: 'sv', name: 'Scarlet & Violet' },
          cardCount: { total: 1, official: 1 },
          cards: [],
        },
        empty: {
          id: 'empty',
          name: 'Empty Set',
          releaseDate: '2026-03-01',
          cardCount: { total: 10, official: 10 },
          cards: [],
        },
        S12a: {
          id: 'S12a',
          name: 'VSTARユニバース',
          releaseDate: '2022-12-02',
          serie: { id: 'S', name: '剣と盾' },
          cardCount: { total: 258, official: 172 },
          cards: [],
        },
      };
      return response(map[id] || { id, name: id, cards: [] });
    }
    match = endpoint.match(/^\/(en|ja)\/cards\/(.+)$/);
    if (match) {
      const id = decodeURIComponent(match[2]);
      state.detailCalls.set(id, (state.detailCalls.get(id) || 0) + 1);
      if (state.retryOnce.has(id)) {
        state.retryOnce.delete(id);
        return response({ error: 'temporary' }, 503);
      }
      if (state.failIds.has(id)) return response({ error: 'persistent' }, 500);
      if (!details[id]) return response({ error: 'not found' }, 404);
      return response(details[id]);
    }
    return response({ error: 'unknown ' + endpoint }, 404);
  };
  return { state, fetchImpl, details };
}

async function tempSetup() {
  const root = await mkdtemp(path.join(tmpdir(), 'booster-sync-'));
  const gameDir = path.join(root, 'game');
  const cacheDir = path.join(root, 'cache');
  const reportDir = path.join(root, 'report');
  await mkdir(gameDir, { recursive: true });
  await writeFile(
    path.join(gameDir, 'tcg-en.json'),
    JSON.stringify({
      date: '2026-01-01',
      gaps: [],
      sets: [
        {
          id: 'base1',
          name: 'Base Set',
          cards: [
            ['1', 'Bulbasaur'],
            ['2', 'Ivysaur'],
          ],
        },
      ],
    }),
  );
  await writeFile(
    path.join(gameDir, 'tcg-ja.json'),
    JSON.stringify({
      date: '2026-01-01',
      gaps: [],
      sets: [
        {
          id: 'S12a',
          name: 'VSTARユニバース',
          cards: [['001', 'パラス']],
        },
      ],
    }),
  );
  return { root, gameDir, cacheDir, reportDir };
}

test('retries transient API failures and reports final failures', async () => {
  const waits = [];
  let calls = 0;
  const flaky = async () => {
    calls++;
    if (calls === 1) return response({ error: 'server' }, 500);
    if (calls === 2) return response({ error: 'rate' }, 429, { 'retry-after': '0' });
    return response({ ok: true });
  };
  const result = await fetchJsonWithRetry('https://api.tcgdex.net/v2/en/sets', {
    fetchImpl: flaky,
    retries: 3,
    sleep: async (ms) => waits.push(ms),
    retryDelayMs: 10,
  });
  assert.deepEqual(result.data, { ok: true });
  assert.equal(result.attempts, 3);
  assert.ok(waits.length >= 2);
  let failCalls = 0;
  await assert.rejects(
    fetchJsonWithRetry('https://api.tcgdex.net/v2/en/cards/x', {
      fetchImpl: async () => {
        failCalls++;
        return response({ error: 'down' }, 502);
      },
      retries: 2,
      sleep: async () => {},
      retryDelayMs: 1,
    }),
    /HTTP 502/,
  );
  assert.equal(failCalls, 3);
});

test('slims card details, removes pricing and dedupes variants', () => {
  const slim = slimCardDetail({
    id: 'base1-1',
    localId: '1',
    name: 'Bulbasaur',
    category: 'Pokemon',
    rarity: 'Common',
    hp: 60,
    types: ['Grass'],
    illustrator: 'Mitsuhiro Arita',
    stage: 'Basic',
    suffix: null,
    variants: {
      normal: true,
      reverse: true,
      holo: false,
      firstEdition: false,
      wPromo: false,
    },
    variants_detailed: [
      { type: 'normal', size: 'standard', pricing: { tcgplayer: { lowPrice: 999 } } },
      { type: 'reverse', size: 'standard', foil: 'pokeball', pricing: { cardmarket: { avg: 5 } } },
      { type: 'normal', size: 'standard' },
    ],
    legal: { standard: true, expanded: true },
    updated: '2026-01-01T00:00:00Z',
    set: { id: 'base1', name: 'Base Set' },
    image: 'https://assets.tcgdex.net/en/base/base1/1',
  });
  assert.deepEqual(slim.variants, ['normal', 'reverse']);
  assert.deepEqual(slim.prints, ['normal', 'reverse|foil:pokeball']);
  assert.equal(JSON.stringify(slim).includes('pricing'), false);
  assert.equal(slim.image, 'https://assets.tcgdex.net/en/base/base1/1');
  assert.deepEqual(boosterInfo({ id: 'base1', name: 'Base Set', tcgOnline: 'BS' }), {
    label: 'Base Set Booster',
    code: 'BS',
    source: 'TCGdex set code (API v2 has no booster-pack endpoint)',
  });
  assert.equal(boosterInfo({ id: 'S12a', name: 'VSTARユニバース' }), null);
});

test('syncs incrementally, caches, resumes failures, dedupes and rebuilds offline', async () => {
  const { root, gameDir, cacheDir, reportDir } = await tempSetup();
  try {
    const api = mockApi();
    const baseOptions = {
      apiBase: 'https://api.tcgdex.net/v2',
      gameDir,
      cacheDir,
      reportDir,
      fetchImpl: api.fetchImpl,
      sleep: async () => {},
      concurrency: 2,
      retries: 1,
      retryDelayMs: 1,
      quiet: true,
    };
    const t0 = Date.now();
    const first = await runSync({ ...baseOptions, now: () => t0 });
    assert.equal(first.totals.catalogRecords, 4);
    assert.equal(first.totals.sets, 3);
    assert.equal(first.totals.detailsSynced, 4);
    assert.equal(first.totals.detailsFetched, 4);
    assert.equal(first.totals.cardImagesMatched, 3);
    assert.equal(first.totals.cardImagesMissing, 1);
    assert.equal(first.totals.apiFailures, 0);
    assert.ok(first.totals.retries >= 1);
    assert.equal(first.totals.addedSets, 1);
    assert.equal(first.totals.addedCards, 1);
    assert.equal(first.totals.catalogUpdated, true);
    assert.equal(first.languages.en.catalogRecords, 3);
    assert.equal(first.languages.ja.catalogRecords, 1);
    assert.equal(first.languages.en.setsMetadata, 3);
    assert.equal(first.languages.en.setsFetched, 3);
    assert.equal(first.languages.ja.setsFetched, 1);
    assert.equal(first.languages.en.rarityCounts.Common, 1);
    assert.equal(first.languages.en.imageCoverageBySet.partial, 1);
    const enCatalog = JSON.parse(
      await readFile(path.join(gameDir, 'tcg-en.json'), 'utf8'),
    );
    assert.deepEqual(enCatalog.sets.map((set) => set.id), ['new1', 'base1']);
    assert.deepEqual(enCatalog.sets[1].cards, [
      ['1', 'Bulbasaur'],
      ['2', 'Ivysaur'],
    ]);
    assert.deepEqual(enCatalog.sets[0].cards, [['001', 'Newmon']]);
    const jaCatalog = JSON.parse(
      await readFile(path.join(gameDir, 'tcg-ja.json'), 'utf8'),
    );
    assert.equal(jaCatalog.sets.length, 1);
    const enMeta = JSON.parse(
      await readFile(path.join(gameDir, 'tcgdex-meta-en.json'), 'utf8'),
    );
    const jaMeta = JSON.parse(
      await readFile(path.join(gameDir, 'tcgdex-meta-ja.json'), 'utf8'),
    );
    assert.equal(enMeta.cardCount, 3);
    assert.equal(enMeta.imageCount, 2);
    assert.equal(enMeta.imageMissing, 1);
    assert.equal(enMeta.detailsCount, 3);
    assert.equal(enMeta.cards['base1-1'].rarity, 'Common');
    assert.equal(enMeta.cards['base1-1'].hp, 60);
    assert.deepEqual(enMeta.cards['base1-1'].types, ['Grass']);
    assert.equal(enMeta.cards['base1-1'].illustrator, 'Mitsuhiro Arita');
    assert.deepEqual(enMeta.cards['base1-1'].variants, ['normal', 'reverse']);
    assert.equal(enMeta.cards['base1-1'].prints.length, 2);
    assert.equal(
      enMeta.cards['base1-1'].low,
      'https://assets.tcgdex.net/en/base1/base1/1/low.webp',
    );
    assert.equal(
      enMeta.cards['base1-1'].high,
      'https://assets.tcgdex.net/en/base1/base1/1/high.webp',
    );
    assert.equal(enMeta.cards['base1-2'].image, undefined);
    assert.equal(enMeta.cards['base1-2'].rarity, 'Uncommon');
    assert.equal(
      enMeta.cards['new1-001'].image,
      'https://assets.tcgdex.net/en/new1/new1/001',
    );
    assert.equal(enMeta.sets.base1.releaseDate, '1999-01-09');
    assert.equal(enMeta.sets.base1.serie.name, 'Base');
    assert.equal(enMeta.sets.base1.booster.code, 'BS');
    assert.equal(enMeta.sets.new1.releaseDate, '2026-02-01');
    assert.ok(enMeta.sets.empty);
    assert.equal(jaMeta.cards['ja_S12a-001'].name, 'パラス');
    assert.equal(jaMeta.cards['ja_S12a-001'].rarity, 'None');
    assert.equal(
      jaMeta.cards['ja_S12a-001'].high,
      'https://assets.tcgdex.net/ja/S/S12a/001/high.webp',
    );
    assert.equal(jaMeta.sets.S12a.releaseDate, '2022-12-02');
    assert.equal(jaMeta.sets.S12a.booster, undefined);
    const detailsEn = await readFile(
      path.join(cacheDir, 'details-en.jsonl'),
      'utf8',
    );
    assert.equal(detailsEn.trim().split('\n').length, 3);
    assert.ok(
      (await readFile(path.join(cacheDir, 'state.json'), 'utf8')).includes(
        'lastRun',
      ),
    );
    assert.match(
      await readFile(path.join(reportDir, 'tcgdex-sync-report.md'), 'utf8'),
      /Card image URLs matched \(official TCGdex\) \| 3 \|/,
    );
    const beforeTotal = [...api.state.detailCalls.values()].reduce(
      (a, b) => a + b,
      0,
    );
    const t1 = t0 + 10 * 60 * 1000;
    const second = await runSync({ ...baseOptions, now: () => t1 });
    const afterTotal = [...api.state.detailCalls.values()].reduce(
      (a, b) => a + b,
      0,
    );
    assert.equal(afterTotal, beforeTotal);
    assert.equal(second.totals.detailsFetched, 0);
    assert.equal(second.totals.setsFetched, 0);
    assert.equal(second.totals.catalogUpdated, false);
    assert.equal(second.totals.cardImagesMatched, 3);
    api.state.extraBaseCards.push({
      id: 'base1-3',
      localId: '3',
      name: 'Venusaur',
      image: 'https://assets.tcgdex.net/en/base1/base1/3',
    });
    api.details['base1-3'] = baseDetail('base1-3', 'Venusaur', {
      rarity: 'Rare',
    });
    api.state.extraBaseCards.push({
      id: 'base1-4',
      localId: '4',
      name: 'Charmander',
    });
    api.state.failIds.add('base1-4');
    const t2 = t1 + 2 * 3600 * 1000;
    const third = await runSync({ ...baseOptions, now: () => t2 });
    assert.equal(third.totals.catalogRecords, 6);
    assert.equal(third.totals.addedCards, 2);
    assert.equal(third.totals.detailsSynced, 5);
    assert.equal(third.totals.detailsFetched, 1);
    assert.equal(third.totals.missingDetails, 1);
    assert.equal(third.totals.apiFailures, 1);
    assert.ok(
      third.failures.some((f) => f.type === 'card' && f.id === 'base1-4'),
    );
    api.state.failIds.delete('base1-4');
    api.details['base1-4'] = baseDetail('base1-4', 'Charmander', {
      rarity: 'Common',
    });
    const t3 = t2 + 60 * 1000;
    const fourth = await runSync({ ...baseOptions, now: () => t3 });
    assert.equal(fourth.totals.apiFailures, 0);
    assert.equal(fourth.totals.detailsSynced, 6);
    assert.equal(fourth.totals.detailsFetched, 1);
    assert.equal(fourth.totals.missingDetails, 0);
    assert.equal(fourth.totals.cardImagesMatched, 5);
    assert.equal(fourth.totals.cardImagesMissing, 1);
    const enCatalog4 = JSON.parse(
      await readFile(path.join(gameDir, 'tcg-en.json'), 'utf8'),
    );
    assert.deepEqual(enCatalog4.sets.map((set) => set.id), ['new1', 'base1']);
    assert.deepEqual(
      enCatalog4.sets[1].cards.map((card) => card[0]),
      ['1', '2', '3', '4'],
    );
    await appendFile(
      path.join(cacheDir, 'details-en.jsonl'),
      JSON.stringify({
        id: 'base1-1',
        rarity: 'Rare Promo',
        image: 'https://assets.tcgdex.net/en/base1/base1/1',
        fetchedAt: new Date(t3).toISOString(),
      }) + '\n',
    );
    await appendFile(path.join(cacheDir, 'details-en.jsonl'), 'not-json\n');
    const offline = await runSync({
      ...baseOptions,
      offline: true,
      fetchImpl: async () => {
        throw Error('network disabled');
      },
      now: () => t3 + 1000,
    });
    assert.equal(offline.totals.detailsFetched, 0);
    assert.equal(offline.totals.cardImagesMatched, 5);
    assert.ok(offline.totals.duplicateCacheLines >= 1);
    assert.ok(offline.totals.invalidCacheLines >= 1);
    const enMetaOffline = JSON.parse(
      await readFile(path.join(gameDir, 'tcgdex-meta-en.json'), 'utf8'),
    );
    assert.equal(enMetaOffline.cards['base1-1'].rarity, 'Rare Promo');
    const compacted = await readFile(
      path.join(cacheDir, 'details-en.jsonl'),
      'utf8',
    );
    assert.equal(compacted.trim().split('\n').length, 5);
    assert.equal(compacted.includes('not-json'), false);
    const report = renderSyncReport(first);
    assert.match(report, /Total synchronized card records \| 4 \|/);
    assert.match(report, /API synchronization failures \| 0 \|/);
    assert.match(report, /Booster information/);
    assert.match(report, /TCGdex API v2 does not expose a booster-pack endpoint/);
  } finally {
    await rm(root, {
      recursive: true,
      force: true,
      maxRetries: 8,
      retryDelayMs: 100,
    });
  }
});
