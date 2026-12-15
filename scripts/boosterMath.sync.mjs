// Incremental TCGdex catalog synchronization for Booster Math.
// Connects to https://api.tcgdex.net/v2, enriches card records with factual
// metadata and official image URLs, caches responses, retries failures,
// prevents duplicates and supports offline rebuilding from cache.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  appendFile,
  mkdir,
  readFile,
  rename,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as defaultSleep } from 'node:timers/promises';

const rootDir = fileURLToPath(new URL('..', import.meta.url));
const gameDir = path.join(rootDir, 'public', 'Games', 'BoosterMath');
const cacheDir = path.join(rootDir, 'output', 'tcgdex-cache');
export const defaultApiBase = 'https://api.tcgdex.net/v2';
export const languages = ['en', 'ja'];
const licenseNote =
  'TCGdex database and API (MIT license): https://github.com/tcgdex/cards-database · Card images are referenced from https://assets.tcgdex.net/.';

const hash = (value) =>
  createHash('sha256').update(String(value)).digest('hex').slice(0, 16);
const compact = (value) => {
  if (Array.isArray(value)) {
    const list = value.map(compact).filter((v) => v !== undefined);
    return list.length ? list : undefined;
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value)) {
      const item = compact(value[key]);
      if (item !== undefined) out[key] = item;
    }
    return Object.keys(out).length ? out : undefined;
  }
  if (value === '' || value === null || value === undefined) return undefined;
  return value;
};

export async function fetchJsonWithRetry(url, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const retries =
    options.retries === undefined ? 4 : Math.max(0, options.retries);
  const timeoutMs = options.timeoutMs ?? 15000;
  const sleep = options.sleep || defaultSleep;
  const baseDelayMs = options.retryDelayMs ?? 300;
  let attempt = 0;
  let lastError;
  while (attempt <= retries) {
    attempt++;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        signal: controller.signal,
        headers: { accept: 'application/json' },
      });
      if (!response.ok) {
        const error = new Error('HTTP ' + response.status + ' for ' + url);
        error.status = response.status;
        error.retryAfter = response.headers?.get?.('retry-after') || null;
        if (
          response.status === 429 ||
          response.status === 408 ||
          response.status >= 500
        ) {
          lastError = error;
          if (attempt <= retries) {
            const retryAfter = Number(error.retryAfter);
            const wait =
              Number.isFinite(retryAfter) && retryAfter > 0
                ? Math.min(retryAfter, 10) * 1000
                : Math.min(baseDelayMs * 2 ** (attempt - 1), 8000) +
                  Math.floor(Math.random() * 100);
            options.onRetry?.({ url, attempt, status: response.status, wait });
            await sleep(wait);
            continue;
          }
        }
        throw error;
      }
      const text = await response.text();
      try {
        return {
          data: JSON.parse(text),
          attempts: attempt,
          bytes: text.length,
          etag: response.headers?.get?.('etag') || null,
        };
      } catch {
        const error = new Error('Invalid JSON from ' + url);
        error.status = response.status;
        throw error;
      }
    } catch (error) {
      clearTimeout(timer);
      if (error.status && ![408, 429].includes(error.status) && error.status < 500)
        throw error;
      lastError = error;
      if (attempt > retries) break;
      const wait =
        Math.min(baseDelayMs * 2 ** (attempt - 1), 8000) +
        Math.floor(Math.random() * 100);
      options.onRetry?.({
        url,
        attempt,
        status: error.status || 'network',
        wait,
        error: error.message,
      });
      await sleep(wait);
    } finally {
      clearTimeout(timer);
    }
  }
  const error = lastError || new Error('Request failed for ' + url);
  error.attempts = attempt;
  throw error;
}

async function writeAtomic(file, content) {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = file + '.tmp-' + process.pid;
  await writeFile(temp, content);
  await rename(temp, file);
}
async function readJsonSafe(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}
export async function readJsonlCache(file) {
  const records = new Map();
  let lines = 0;
  let duplicates = 0;
  let invalid = 0;
  if (!existsSync(file)) return { records, lines, duplicates, invalid };
  const text = await readFile(file, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    lines++;
    try {
      const record = JSON.parse(line);
      if (!record?.id) {
        invalid++;
        continue;
      }
      if (records.has(record.id)) duplicates++;
      records.set(record.id, record);
    } catch {
      invalid++;
    }
  }
  return { records, lines, duplicates, invalid };
}
async function compactJsonl(file, records) {
  const text = [...records.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, record]) => JSON.stringify(record))
    .join('\n');
  await writeAtomic(file, text ? text + '\n' : '');
}

export function slimCardDetail(detail) {
  const variants = detail.variants
    ? Object.entries(detail.variants)
        .filter(([, enabled]) => enabled)
        .map(([name]) => name)
        .sort()
    : [];
  const prints = [];
  for (const variant of detail.variants_detailed || []) {
    if (!variant || typeof variant !== 'object') continue;
    const parts = [];
    if (variant.type) parts.push(variant.type);
    if (variant.subtype) parts.push(variant.subtype);
    if (variant.foil) parts.push('foil:' + variant.foil);
    if (variant.size && variant.size !== 'standard')
      parts.push('size:' + variant.size);
    if (Array.isArray(variant.stamp))
      for (const stamp of variant.stamp) parts.push('stamp:' + stamp);
    const text = parts.join('|');
    if (text && !prints.includes(text)) prints.push(text);
  }
  const out = compact({
    id: detail.id,
    name: detail.name,
    localId: detail.localId,
    category: detail.category,
    rarity: detail.rarity,
    hp: detail.hp,
    types: detail.types,
    illustrator: detail.illustrator,
    stage: detail.stage,
    suffix: detail.suffix,
    variants,
    prints,
    legal: detail.legal
      ? {
          standard: !!detail.legal.standard,
          expanded: !!detail.legal.expanded,
        }
      : null,
    updated: detail.updated,
    set: detail.set?.id || (typeof detail.set === 'string' ? detail.set : null),
    image: detail.image,
  });
  return out || { id: detail.id };
}

export function slimSetDetail(set) {
  return {
    id: set.id,
    name: set.name,
    releaseDate: set.releaseDate || null,
    serie: set.serie || null,
    cardCount: set.cardCount || null,
    logo: set.logo || null,
    symbol: set.symbol || null,
    tcgOnline: set.tcgOnline || null,
    abbreviation: set.abbreviation || null,
    legal: set.legal || null,
  };
}

export function boosterInfo(set) {
  if (!set) return null;
  const code = set.tcgOnline || set.abbreviation?.official || null;
  if (!code) return null;
  return {
    label: (set.name || set.id) + ' Booster',
    code,
    source: 'TCGdex set code (API v2 has no booster-pack endpoint)',
  };
}

export function mergeCatalog({ local, liveSets, liveCards, lang, pocketIds = new Set() }) {
  const filteredSets = (liveSets || []).filter(
    (set) => !(lang === 'en' && pocketIds.has(set.id)),
  );
  const cardsBySet = new Map();
  for (const card of liveCards || []) {
    const dash = String(card.id).lastIndexOf('-');
    if (dash <= 0) continue;
    const setId = card.id.slice(0, dash);
    if (lang === 'en' && pocketIds.has(setId)) continue;
    if (!cardsBySet.has(setId)) cardsBySet.set(setId, []);
    cardsBySet.get(setId).push(card);
  }
  const sortCards = (rows) =>
    [...rows].sort((a, b) =>
      String(a[0]).localeCompare(String(b[0]), 'en', { numeric: true }),
    );
  const existingSets = Array.isArray(local?.sets) ? local.sets : [];
  const existingById = new Map(existingSets.map((set) => [set.id, set]));
  let addedSets = 0;
  let addedCards = 0;
  let renamedCards = 0;
  let updatedSets = 0;
  const setsOut = existingSets.map((set) => {
    const liveList = cardsBySet.get(set.id) || [];
    const rows = new Map();
    for (const [num, name] of set.cards || [])
      if (!rows.has(String(num))) rows.set(String(num), name);
    let changed = false;
    for (const card of liveList) {
      const num = String(
        card.localId ?? card.id.slice(card.id.lastIndexOf('-') + 1),
      );
      const name = card.name || rows.get(num) || '';
      if (!rows.has(num)) {
        rows.set(num, name);
        addedCards++;
        changed = true;
      } else if (name && rows.get(num) !== name) {
        rows.set(num, name);
        renamedCards++;
        changed = true;
      }
    }
    const nextRows = sortCards(
      [...rows.entries()].map(([n, name]) => [n, name]),
    );
    const cardsChanged =
      JSON.stringify(nextRows) !== JSON.stringify(set.cards || []);
    if (changed || cardsChanged) updatedSets++;
    return cardsChanged ? { ...set, cards: nextRows } : set;
  });
  const addedSetRecords = filteredSets
    .filter(
      (set) =>
        !existingById.has(set.id) && (cardsBySet.get(set.id) || []).length > 0,
    )
    .map((set) => ({
      id: set.id,
      name: set.name,
      cards: sortCards(
        (cardsBySet.get(set.id) || []).map((card) => [
          String(card.localId ?? card.id.slice(card.id.lastIndexOf('-') + 1)),
          card.name || '',
        ]),
      ),
    }));
  addedSets = addedSetRecords.length;
  addedCards += addedSetRecords.reduce((n, set) => n + set.cards.length, 0);
  const changed = addedSets > 0 || addedCards > 0 || renamedCards > 0;
  const catalog = {
    ...local,
    date: changed
      ? new Date().toISOString().slice(0, 10)
      : local?.date || new Date().toISOString().slice(0, 10),
    gaps: Array.isArray(local?.gaps) ? local.gaps : [],
    sets: [...addedSetRecords, ...setsOut],
  };
  return {
    catalog,
    changed,
    stats: { addedSets, addedCards, renamedCards, updatedSets },
  };
}

export function buildLanguageMetadata({
  lang,
  catalog,
  setsCache,
  detailsCache,
  syncedAt,
  apiBase = defaultApiBase,
}) {
  const cardsMeta = {};
  let detailsCount = 0;
  let imageCount = 0;
  let totalRecords = 0;
  const rarityCounts = {};
  const typeCounts = {};
  const variantCounts = {};
  const missingDetail = [];
  for (const set of catalog.sets) {
    for (const [num, name] of set.cards) {
      totalRecords++;
      const apiId = set.id + '-' + num;
      const gameId = lang === 'ja' ? 'ja_' + apiId : apiId;
      const detail = detailsCache.get(apiId);
      if (!detail) {
        missingDetail.push(gameId);
        continue;
      }
      detailsCount++;
      const entry = {
        name: detail.name || name,
        localId: detail.localId || num,
        rarity: detail.rarity || null,
        category: detail.category || null,
        hp: detail.hp ?? null,
        types: detail.types && detail.types.length ? detail.types : null,
        illustrator: detail.illustrator || null,
        stage: detail.stage || null,
        suffix: detail.suffix || null,
        variants:
          detail.variants && detail.variants.length ? detail.variants : null,
        prints: detail.prints && detail.prints.length ? detail.prints : null,
        legal: detail.legal || null,
        updated: detail.updated || null,
        image: detail.image || null,
        low: detail.image ? detail.image + '/low.webp' : null,
        high: detail.image ? detail.image + '/high.webp' : null,
      };
      if (entry.rarity)
        rarityCounts[entry.rarity] = (rarityCounts[entry.rarity] || 0) + 1;
      if (entry.types)
        for (const type of entry.types)
          typeCounts[type] = (typeCounts[type] || 0) + 1;
      if (entry.variants)
        for (const variant of entry.variants)
          variantCounts[variant] = (variantCounts[variant] || 0) + 1;
      if (entry.image) imageCount++;
      cardsMeta[gameId] = compact(entry) || {};
    }
  }
  const setsMeta = {};
  const addSetMeta = (setId, cached, fallbackCards, fallbackName) => {
    const total = cached?.cardCount?.total ?? fallbackCards ?? 0;
    const official = cached?.cardCount?.official ?? fallbackCards ?? 0;
    setsMeta[setId] = compact({
      id: setId,
      name: cached?.name || fallbackName || setId,
      releaseDate: cached?.releaseDate || null,
      serie: cached?.serie || null,
      cardCount: cached?.cardCount || { total, official },
      total,
      official,
      logo: cached?.logo || null,
      symbol: cached?.symbol || null,
      tcgOnline: cached?.tcgOnline || null,
      abbreviation: cached?.abbreviation || null,
      legal: cached?.legal || null,
      booster: boosterInfo(
        cached || { id: setId, name: fallbackName || setId },
      ),
    });
  };
  for (const set of catalog.sets)
    addSetMeta(set.id, setsCache.get(set.id), set.cards.length, set.name);
  for (const [setId, cached] of setsCache) {
    if (setsMeta[setId] || !cached?.id) continue;
    addSetMeta(setId, cached, cached?.cardCount?.total ?? 0, cached?.name);
  }
  const metadata = {
    version: 1,
    language: lang,
    source: apiBase + '/' + lang + '/',
    syncedAt,
    cardCount: totalRecords,
    setCount: catalog.sets.length,
    detailsCount,
    imageCount,
    imageMissing: totalRecords - imageCount,
    missingDetailCount: missingDetail.length,
    rarityCounts,
    typeCounts,
    variantCounts,
    license: licenseNote,
    sets: setsMeta,
    cards: cardsMeta,
  };
  return { metadata, missingDetail };
}

async function runPool(items, worker, concurrency) {
  let index = 0;
  const size = Math.max(1, Math.min(concurrency || 1, items.length || 1));
  const workers = Array.from({ length: size }, async () => {
    while (index < items.length) {
      const current = index++;
      await worker(items[current], current);
    }
  });
  await Promise.all(workers);
}

export async function runSync(options = {}) {
  const opts = {
    apiBase: (options.apiBase || defaultApiBase).replace(/\/$/, ''),
    gameDir: options.gameDir || gameDir,
    cacheDir: options.cacheDir || cacheDir,
    reportDir: options.reportDir || path.join(rootDir, 'output', 'tcgdex-sync'),
    langs: options.langs || options.languages || languages,
    fetchImpl: options.fetchImpl || fetch,
    sleep: options.sleep || defaultSleep,
    concurrency: Math.max(1, options.concurrency ?? 8),
    retries: options.retries ?? 4,
    timeoutMs: options.timeoutMs ?? 15000,
    retryDelayMs: options.retryDelayMs ?? 300,
    maxAgeHours: options.maxAgeHours ?? 168,
    refresh: !!options.refresh,
    offline: !!options.offline,
    limit: options.limit ?? 0,
    quiet: !!options.quiet,
    compact: options.compact !== false,
    updateCatalog: options.updateCatalog !== false,
    now: options.now || (() => Date.now()),
  };
  const started = opts.now();
  const log = (...args) => {
    if (!opts.quiet) console.log(...args);
  };
  await mkdir(opts.cacheDir, { recursive: true });
  await mkdir(opts.reportDir, { recursive: true });
  const syncedAt = new Date(started).toISOString();
  const retriesLog = { count: 0, samples: [] };
  const failures = [];
  const perLang = {};
  const request = (url) =>
    fetchJsonWithRetry(url, {
      fetchImpl: opts.fetchImpl,
      retries: opts.retries,
      timeoutMs: opts.timeoutMs,
      sleep: opts.sleep,
      retryDelayMs: opts.retryDelayMs,
      onRetry: (info) => {
        retriesLog.count++;
        if (retriesLog.samples.length < 20)
          retriesLog.samples.push({
            url: url.replace(opts.apiBase, ''),
            ...info,
          });
        log('retry', info.status, url.replace(opts.apiBase, ''));
      },
    });
  const stale = (fetchedAt) => {
    if (!fetchedAt) return true;
    const age = opts.now() - Date.parse(fetchedAt);
    return !Number.isFinite(age) || age > opts.maxAgeHours * 3600 * 1000;
  };

  let pocketIds = new Set();
  let pocketKnown = false;
  let pocketSets = [];
  if (opts.langs.includes('en')) {
    const pocketFile = path.join(opts.cacheDir, 'pocket-en.json');
    if (!opts.offline) {
      try {
        const response = await request(opts.apiBase + '/en/series/tcgp');
        pocketSets = response.data?.sets || [];
        pocketIds = new Set(pocketSets.map((set) => set.id));
        pocketKnown = true;
        await writeAtomic(
          pocketFile,
          JSON.stringify({
            fetchedAt: new Date(opts.now()).toISOString(),
            sets: pocketSets,
          }),
        );
      } catch (error) {
        failures.push({
          type: 'pocket-series',
          lang: 'en',
          error: error.message,
          attempts: error.attempts || 1,
        });
      }
    }
    if (!pocketKnown) {
      const cached = await readJsonSafe(pocketFile, null);
      if (cached?.sets) {
        pocketSets = cached.sets;
        pocketIds = new Set(pocketSets.map((set) => set.id));
        pocketKnown = true;
      }
    }
  }

  for (const lang of opts.langs) {
    const catalogFile = path.join(opts.gameDir, 'tcg-' + lang + '.json');
    const localCatalog = await readJsonSafe(catalogFile, {
      date: new Date(opts.now()).toISOString().slice(0, 10),
      gaps: [],
      sets: [],
    });
    const existingIds = new Set((localCatalog.sets || []).map((set) => set.id));
    const setsListFile = path.join(opts.cacheDir, lang + '-sets-list.json');
    const cardsListFile = path.join(opts.cacheDir, lang + '-cards-list.json');
    let liveSets;
    let liveCards;
    let listMode = 'live';
    if (!opts.offline) {
      try {
        const [setsRes, cardsRes] = await Promise.all([
          request(opts.apiBase + '/' + lang + '/sets'),
          request(opts.apiBase + '/' + lang + '/cards'),
        ]);
        liveSets = setsRes.data;
        liveCards = cardsRes.data;
        await writeAtomic(
          setsListFile,
          JSON.stringify({
            fetchedAt: new Date(opts.now()).toISOString(),
            data: liveSets,
          }),
        );
        await writeAtomic(
          cardsListFile,
          JSON.stringify({
            fetchedAt: new Date(opts.now()).toISOString(),
            data: liveCards,
          }),
        );
      } catch (error) {
        failures.push({
          type: 'list',
          lang,
          error: error.message,
          attempts: error.attempts || 1,
        });
      }
    }
    if (!liveSets || !liveCards) {
      const cachedSets = await readJsonSafe(setsListFile, null);
      const cachedCards = await readJsonSafe(cardsListFile, null);
      if (cachedSets?.data && cachedCards?.data) {
        liveSets = cachedSets.data;
        liveCards = cachedCards.data;
        listMode = 'cache';
      } else {
        liveSets = (localCatalog.sets || []).map((set) => ({
          id: set.id,
          name: set.name,
          cardCount: { total: set.cards.length, official: set.cards.length },
        }));
        liveCards = [];
        for (const set of localCatalog.sets || [])
          for (const [num, name] of set.cards || [])
            liveCards.push({ id: set.id + '-' + num, localId: num, name });
        listMode = 'catalog';
      }
    }
    if (lang === 'en' && !pocketKnown) {
      liveSets = (liveSets || []).filter((set) => existingIds.has(set.id));
      liveCards = (liveCards || []).filter((card) => {
        const dash = String(card.id).lastIndexOf('-');
        return dash > 0 && existingIds.has(card.id.slice(0, dash));
      });
      failures.push({
        type: 'pocket-series',
        lang: 'en',
        error: 'Pocket exclusion list unavailable; new English sets deferred',
      });
    }
    const merged = mergeCatalog({
      local: localCatalog,
      liveSets,
      liveCards,
      lang,
      pocketIds,
    });
    let catalogWritten = false;
    if (merged.changed && opts.updateCatalog) {
      await writeAtomic(catalogFile, JSON.stringify(merged.catalog) + '\n');
      catalogWritten = true;
    }
    const catalog = opts.updateCatalog ? merged.catalog : localCatalog;

    const setsCacheFile = path.join(opts.cacheDir, 'sets-' + lang + '.json');
    const setsCacheRaw = await readJsonSafe(setsCacheFile, {});
    const setsCache = new Map(Object.entries(setsCacheRaw || {}));
    const visibleSets = (liveSets || []).filter(
      (set) => !(lang === 'en' && pocketIds.has(set.id)),
    );
    const setsToFetch = [];
    let setsReused = 0;
    for (const brief of visibleSets) {
      const sig = hash(
        JSON.stringify([
          brief.id,
          brief.name,
          brief.cardCount || null,
          brief.logo || null,
        ]),
      );
      const cached = setsCache.get(brief.id);
      const needs =
        !cached || opts.refresh || stale(cached.fetchedAt) || cached.listSig !== sig;
      if (!needs) {
        setsReused++;
        continue;
      }
      if (opts.offline) {
        if (cached) setsReused++;
        continue;
      }
      setsToFetch.push({ brief, sig });
    }
    let setsFetched = 0;
    let setsFailed = 0;
    await runPool(
      setsToFetch,
      async ({ brief, sig }) => {
        try {
          const response = await request(
            opts.apiBase + '/' + lang + '/sets/' + encodeURIComponent(brief.id),
          );
          const slim = slimSetDetail(response.data);
          setsCache.set(brief.id, {
            ...slim,
            fetchedAt: new Date(opts.now()).toISOString(),
            listSig: sig,
          });
          setsFetched++;
        } catch (error) {
          setsFailed++;
          failures.push({
            type: 'set',
            lang,
            id: brief.id,
            error: error.message,
            attempts: error.attempts || 1,
          });
          if (!setsCache.has(brief.id))
            setsCache.set(brief.id, {
              id: brief.id,
              name: brief.name,
              cardCount: brief.cardCount || null,
              logo: brief.logo || null,
              fetchedAt: null,
              listSig: null,
            });
        }
      },
      Math.min(opts.concurrency, 6),
    );
    await writeAtomic(setsCacheFile, JSON.stringify(Object.fromEntries(setsCache)));

    const detailsFile = path.join(opts.cacheDir, 'details-' + lang + '.jsonl');
    const cacheLoaded = await readJsonlCache(detailsFile);
    const detailsCache = cacheLoaded.records;
    const briefById = new Map(
      (liveCards || []).map((card) => [String(card.id).toLowerCase(), card]),
    );
    const targets = [];
    for (const set of catalog.sets)
      for (const [num] of set.cards) {
        const apiId = set.id + '-' + num;
        const gameId = lang === 'ja' ? 'ja_' + apiId : apiId;
        targets.push({ apiId, gameId });
      }
    const cachedBefore = targets.reduce(
      (n, target) => n + (detailsCache.has(target.apiId) ? 1 : 0),
      0,
    );
    const toFetch = [];
    for (const target of targets) {
      const cached = detailsCache.get(target.apiId);
      const brief = briefById.get(target.apiId.toLowerCase());
      let needs = !cached || opts.refresh || stale(cached.fetchedAt);
      if (!needs && brief) {
        if (brief.image && cached.image && brief.image !== cached.image)
          needs = true;
        if (brief.image && !cached.image) needs = true;
        if (brief.name && cached.name && brief.name !== cached.name)
          needs = true;
      }
      if (needs) toFetch.push({ ...target, brief });
    }
    const planned =
      opts.limit > 0 && toFetch.length > opts.limit
        ? toFetch.slice(0, opts.limit)
        : toFetch;
    const deferred = toFetch.length - planned.length;
    let fetched = 0;
    let failedCards = 0;
    let completed = 0;
    let writeChain = Promise.resolve();
    const saveRecord = (record) => {
      writeChain = writeChain.then(() =>
        appendFile(detailsFile, JSON.stringify(record) + '\n'),
      );
      return writeChain;
    };
    let lastLog = opts.now();
    if (!opts.offline && planned.length) {
      log(
        '[' +
          lang +
          '] fetching ' +
          planned.length +
          ' card details (cached ' +
          cachedBefore +
          ', concurrency ' +
          opts.concurrency +
          ')',
      );
      await runPool(
        planned,
        async (target) => {
          try {
            const response = await request(
              opts.apiBase +
                '/' +
                lang +
                '/cards/' +
                encodeURIComponent(target.apiId),
            );
            const slim = slimCardDetail(response.data);
            const record = {
              ...slim,
              id: target.apiId,
              fetchedAt: new Date(opts.now()).toISOString(),
            };
            detailsCache.set(target.apiId, record);
            await saveRecord(record);
            fetched++;
          } catch (error) {
            failedCards++;
            failures.push({
              type: 'card',
              lang,
              id: target.apiId,
              gameId: target.gameId,
              error: error.message,
              attempts: error.attempts || 1,
            });
          } finally {
            completed++;
            const now = opts.now();
            if (
              completed === planned.length ||
              completed % 250 === 0 ||
              now - lastLog > 15000
            ) {
              lastLog = now;
              log(
                '[' +
                  lang +
                  '] cards ' +
                  completed +
                  '/' +
                  planned.length +
                  ' fetched=' +
                  fetched +
                  ' failed=' +
                  failedCards,
              );
            }
          }
        },
        opts.concurrency,
      );
      await writeChain;
    }
    if (
      opts.compact &&
      (fetched > 0 || cacheLoaded.duplicates > 0 || cacheLoaded.invalid > 0)
    )
      await compactJsonl(detailsFile, detailsCache);
    const { metadata, missingDetail } = buildLanguageMetadata({
      lang,
      catalog,
      setsCache,
      detailsCache,
      syncedAt,
      apiBase: opts.apiBase,
    });
    const metaFile = path.join(opts.gameDir, 'tcgdex-meta-' + lang + '.json');
    const metaText = JSON.stringify(metadata);
    await writeAtomic(metaFile, metaText + '\n');
    const setImageStats = { full: 0, partial: 0, none: 0 };
    for (const set of catalog.sets) {
      let withImage = 0;
      for (const [num] of set.cards) {
        const gameId =
          lang === 'ja' ? 'ja_' + set.id + '-' + num : set.id + '-' + num;
        if (metadata.cards[gameId]?.image) withImage++;
      }
      if (withImage === 0) setImageStats.none++;
      else if (withImage === set.cards.length) setImageStats.full++;
      else setImageStats.partial++;
    }
    const setValues = Object.values(metadata.sets);
    perLang[lang] = {
      catalogRecords: metadata.cardCount,
      sets: metadata.setCount,
      addedSets: merged.stats.addedSets,
      addedCards: merged.stats.addedCards,
      renamedCards: merged.stats.renamedCards,
      updatedSets: merged.stats.updatedSets,
      catalogUpdated: catalogWritten,
      listMode,
      liveSets: (liveSets || []).length,
      liveCards: (liveCards || []).length,
      setsMetadata: setValues.length,
      setsFetched,
      setsReused,
      setsFailed,
      detailsSynced: metadata.detailsCount,
      detailsFetched: fetched,
      detailsFailed: failedCards,
      detailsDeferred: deferred,
      missingDetails: missingDetail.length,
      cachedBefore,
      cacheDuplicates: cacheLoaded.duplicates,
      cacheInvalid: cacheLoaded.invalid,
      imagesMatched: metadata.imageCount,
      imagesMissing: metadata.imageMissing,
      imageCoverageBySet: setImageStats,
      rarityClassified: Object.values(metadata.rarityCounts).reduce(
        (a, b) => a + b,
        0,
      ),
      rarityKinds: Object.keys(metadata.rarityCounts).length,
      rarityCounts: metadata.rarityCounts,
      types: metadata.typeCounts,
      variants: metadata.variantCounts,
      releaseDates: setValues.filter((set) => set.releaseDate).length,
      boosters: setValues.filter((set) => set.booster).length,
      metadataBytes: Buffer.byteLength(metaText),
      metadataFile: metaFile,
    };
    log(
      '[' +
        lang +
        '] synced ' +
        metadata.detailsCount +
        '/' +
        metadata.cardCount +
        ' details; images ' +
        metadata.imageCount +
        ' matched, ' +
        metadata.imageMissing +
        ' missing; failures ' +
        failedCards +
        '; metadata ' +
        Math.round(Buffer.byteLength(metaText) / 1024) +
        ' KB',
    );
  }
  const sum = (key) =>
    Object.values(perLang).reduce((n, item) => n + (item[key] || 0), 0);
  const totals = {
    catalogRecords: sum('catalogRecords'),
    sets: sum('sets'),
    setsMetadata: sum('setsMetadata'),
    setsFetched: sum('setsFetched'),
    setsReused: sum('setsReused'),
    setsFailed: sum('setsFailed'),
    detailsSynced: sum('detailsSynced'),
    detailsFetched: sum('detailsFetched'),
    detailsFailed: sum('detailsFailed'),
    detailsDeferred: sum('detailsDeferred'),
    missingDetails: sum('missingDetails'),
    cardImagesMatched: sum('imagesMatched'),
    cardImagesMissing: sum('imagesMissing'),
    rarityClassified: sum('rarityClassified'),
    releaseDates: sum('releaseDates'),
    boosters: sum('boosters'),
    addedSets: sum('addedSets'),
    addedCards: sum('addedCards'),
    renamedCards: sum('renamedCards'),
    apiFailures: failures.length,
    retries: retriesLog.count,
    duplicateCacheLines: sum('cacheDuplicates'),
    invalidCacheLines: sum('cacheInvalid'),
    catalogUpdated: Object.values(perLang).some((item) => item.catalogUpdated),
    metadataBytes: sum('metadataBytes'),
  };
  const report = {
    generated: syncedAt,
    source: opts.apiBase,
    durationMs: opts.now() - started,
    offline: opts.offline,
    refresh: opts.refresh,
    totals,
    languages: perLang,
    failures,
    retries: retriesLog.samples,
    boosterInfo: {
      available: false,
      note: 'TCGdex API v2 does not expose a booster-pack endpoint; set tcgOnline/abbreviation codes are captured where available.',
      setsWithBoosterCode: totals.boosters,
    },
    notes: [
      'Official card images are referenced from TCGdex asset URLs: low.webp (245×337) for grids and high.webp (600×825) for reveal, detail and full-screen inspection.',
      'All catalog card records remain canonical; new live non-pocket sets/cards are merged only when present in the API and deduplicated by ID.',
      'Synced factual fields: name, rarity, category, HP, types, illustrator, stage/suffix, print variants, legal formats, last update, image URL, set release date, series, card counts, logo/symbol and set code.',
    ],
  };
  await writeAtomic(
    path.join(opts.cacheDir, 'sync-report.json'),
    JSON.stringify(report, null, 2) + '\n',
  );
  await writeAtomic(
    path.join(opts.reportDir, 'tcgdex-sync-report.json'),
    JSON.stringify(report, null, 2) + '\n',
  );
  const markdown = renderSyncReport(report);
  await writeAtomic(
    path.join(opts.reportDir, 'tcgdex-sync-report.md'),
    markdown,
  );
  await writeAtomic(
    path.join(opts.cacheDir, 'state.json'),
    JSON.stringify(
      {
        version: 1,
        lastRun: syncedAt,
        languages: Object.fromEntries(
          Object.entries(perLang).map(([lang, item]) => [
            lang,
            {
              lastRun: syncedAt,
              catalogRecords: item.catalogRecords,
              detailsSynced: item.detailsSynced,
              imagesMatched: item.imagesMatched,
              imagesMissing: item.imagesMissing,
            },
          ]),
        ),
        failures: failures.length,
        retries: retriesLog.count,
      },
      null,
      2,
    ) + '\n',
  );
  if (!opts.quiet) {
    console.log(
      'TCGdex sync complete:',
      totals.catalogRecords,
      'records,',
      totals.detailsSynced,
      'details, images matched',
      totals.cardImagesMatched,
      '/ missing',
      totals.cardImagesMissing + ', API failures',
      totals.apiFailures + ', retries',
      totals.retries,
    );
    console.log(
      'Report:',
      path.join(opts.reportDir, 'tcgdex-sync-report.md'),
    );
  }
  return report;
}

const row = (cells) => '| ' + cells.join(' | ') + ' |';

export function renderSyncReport(report) {
  const totals = report.totals;
  const lines = [
    '# Booster Math — TCGdex synchronization report',
    '',
    'Generated: ' + report.generated,
    'Source: ' + report.source,
    'Duration: ' + Math.round((report.durationMs || 0) / 1000) + ' s',
    'Mode: ' +
      (report.offline
        ? 'offline cache rebuild'
        : report.refresh
          ? 'full refresh'
          : 'incremental'),
    '',
    '## Totals',
    '',
    '| Metric | Count |',
    '| --- | ---: |',
    row(['Total synchronized card records', totals.catalogRecords]),
    row(['Sets synchronized', totals.sets]),
    row(['Set metadata records', totals.setsMetadata]),
    row(['Card details synced', totals.detailsSynced]),
    row(['Details fetched this run', totals.detailsFetched]),
    row([
      'Details reused from cache',
      totals.detailsSynced - totals.detailsFetched,
    ]),
    row(['Card image URLs matched (official TCGdex)', totals.cardImagesMatched]),
    row(['Card images missing (no TCGdex image)', totals.cardImagesMissing]),
    row(['Rarity-classified cards', totals.rarityClassified]),
    row(['Sets with release dates', totals.releaseDates]),
    row(['Sets with booster reference code', totals.boosters]),
    row(['New sets added to catalog', totals.addedSets]),
    row(['New cards added to catalog', totals.addedCards]),
    row(['Renamed cards synchronized', totals.renamedCards]),
    row(['API synchronization failures', totals.apiFailures]),
    row(['Retries performed', totals.retries]),
    row(['Duplicate cache lines compacted', totals.duplicateCacheLines]),
    row(['Invalid cache lines ignored', totals.invalidCacheLines]),
    row(['Metadata bytes written', totals.metadataBytes]),
    row(['Catalog files updated', totals.catalogUpdated ? 'yes' : 'no']),
    '',
    '## Per language',
    '',
    '| Language | Records | Sets | Details | Images matched | Images missing | Sets full / partial / none | Release dates | Booster codes | Failures | Metadata KB |',
    '| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: | ---: |',
    ...['en', 'ja']
      .filter((lang) => report.languages[lang])
      .map((lang) => {
        const item = report.languages[lang];
        const coverage = item.imageCoverageBySet || {};
        return row([
          lang === 'en' ? 'English' : 'Japanese',
          item.catalogRecords,
          item.sets,
          item.detailsSynced,
          item.imagesMatched,
          item.imagesMissing,
          (coverage.full || 0) +
            ' / ' +
            (coverage.partial || 0) +
            ' / ' +
            (coverage.none || 0),
          item.releaseDates,
          item.boosters,
          item.detailsFailed + item.setsFailed,
          Math.round(item.metadataBytes / 1024),
        ]);
      }),
    '',
    '## Rarity distribution',
    '',
    '| Language | Rarity | Cards |',
    '| --- | --- | ---: |',
    ...['en', 'ja'].flatMap((lang) => {
      const item = report.languages[lang];
      if (!item?.rarityCounts) return [];
      return Object.entries(item.rarityCounts)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 18)
        .map(([rarity, count]) => row([lang.toUpperCase(), rarity, count]));
    }),
    '',
    '## Printing variants',
    '',
    '| Language | Variant | Cards |',
    '| --- | --- | ---: |',
    ...['en', 'ja'].flatMap((lang) => {
      const item = report.languages[lang];
      if (!item?.variants) return [];
      return Object.entries(item.variants)
        .sort((a, b) => b[1] - a[1])
        .map(([variant, count]) => row([lang.toUpperCase(), variant, count]));
    }),
    '',
    '## API synchronization failures',
    '',
    ...(report.failures?.length
      ? report.failures
          .slice(0, 60)
          .map(
            (failure) =>
              '- ' +
              (failure.lang || '') +
              ' ' +
              (failure.type || '') +
              (failure.id ? ' ' + failure.id : '') +
              ' — ' +
              failure.error,
          )
      : ['- None']),
    '',
    '## Retry samples',
    '',
    ...(report.retries?.length
      ? report.retries.map(
          (retry) =>
            '- ' +
            retry.url +
            ' — status ' +
            retry.status +
            ', attempt ' +
            retry.attempt +
            ', waited ' +
            retry.wait +
            ' ms',
        )
      : ['- None']),
    '',
    '## Booster information',
    '',
    report.boosterInfo?.note ||
      'TCGdex API v2 has no booster-pack endpoint.',
    '',
    '## Notes',
    '',
    ...report.notes.map((note) => '- ' + note),
    '',
    'License: ' + licenseNote,
  ];
  return lines.join('\n') + '\n';
}

function parseArgs(argv) {
  const options = {
    quiet: false,
    refresh: false,
    offline: false,
    compact: true,
    updateCatalog: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--quiet') options.quiet = true;
    else if (arg === '--refresh') options.refresh = true;
    else if (arg === '--offline') options.offline = true;
    else if (arg === '--no-compact') options.compact = false;
    else if (arg === '--no-catalog') options.updateCatalog = false;
    else if (arg === '--api-base') options.apiBase = argv[++i];
    else if (arg === '--cache') options.cacheDir = argv[++i];
    else if (arg === '--report') options.reportDir = argv[++i];
    else if (arg === '--langs') options.langs = String(argv[++i]).split(',');
    else if (arg === '--concurrency') options.concurrency = Number(argv[++i]);
    else if (arg === '--retries') options.retries = Number(argv[++i]);
    else if (arg === '--timeout-ms') options.timeoutMs = Number(argv[++i]);
    else if (arg === '--max-age-hours') options.maxAgeHours = Number(argv[++i]);
    else if (arg === '--limit') options.limit = Number(argv[++i]);
    else if (arg === '--help') options.help = true;
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(
      'Usage: node scripts/boosterMath.sync.mjs [--refresh] [--offline] [--limit N] [--concurrency N] [--max-age-hours N] [--langs en,ja] [--api-base URL] [--cache DIR] [--report DIR] [--no-compact] [--no-catalog] [--quiet]',
    );
    return;
  }
  await runSync(options);
}

const invoked =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() ===
    fileURLToPath(import.meta.url).toLowerCase();
if (invoked) await main();
