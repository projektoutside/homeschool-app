import { saveKey } from './save-slot.mjs';
// On-demand incremental TCGdex refresh for the running game.
// It checks the official API for new sets/cards, caches an overlay in local
// storage, deduplicates by card ID and keeps the offline snapshot when the
// network is unavailable.
import { sets, cards, setById, cardById } from './library.mjs';
import { tcgdex } from './tcgdex.mjs';
import { firstId } from './base-first.mjs';

const storageKey = saveKey('catalog');
const defaultBase = 'https://api.tcgdex.net/v2';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const compact = (value) => {
  if (Array.isArray(value)) {
    const list = value.map(compact).filter((item) => item !== undefined);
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

async function fetchJson(url, options = {}) {
  const fetchImpl = options.fetchImpl || fetch;
  const retries = options.retries ?? 2;
  const timeoutMs = options.timeoutMs ?? 15000;
  const sleep = options.sleep || wait;
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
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
        if (
          attempt < retries &&
          (response.status === 408 ||
            response.status === 429 ||
            response.status >= 500)
        ) {
          lastError = error;
          const retryAfter = Number(response.headers?.get?.('retry-after'));
          await sleep(
            Number.isFinite(retryAfter) && retryAfter > 0
              ? Math.min(retryAfter, 8) * 1000
              : Math.min(300 * 2 ** attempt, 4000),
          );
          continue;
        }
        throw error;
      }
      return await response.json();
    } catch (error) {
      clearTimeout(timer);
      if (error.status && ![408, 429].includes(error.status) && error.status < 500)
        throw error;
      lastError = error;
      if (attempt >= retries) break;
      await sleep(Math.min(300 * 2 ** attempt, 4000));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError || new Error('Request failed for ' + url);
}

function compactDetail(raw) {
  const variants = raw.variants
    ? Object.entries(raw.variants)
        .filter(([, enabled]) => enabled)
        .map(([name]) => name)
        .sort()
    : [];
  const prints = [];
  for (const variant of raw.variants_detailed || []) {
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
  return (
    compact({
      name: raw.name,
      localId: raw.localId,
      rarity: raw.rarity,
      category: raw.category,
      hp: raw.hp,
      types: raw.types,
      illustrator: raw.illustrator,
      stage: raw.stage,
      suffix: raw.suffix,
      variants,
      prints,
      legal: raw.legal
        ? {
            standard: !!raw.legal.standard,
            expanded: !!raw.legal.expanded,
          }
        : null,
      updated: raw.updated,
      image: raw.image,
      low: raw.image ? raw.image + '/low.webp' : null,
      high: raw.image ? raw.image + '/high.webp' : null,
    }) || {}
  );
}

function readOverlay() {
  const empty = {
    version: 1,
    updatedAt: '',
    lastCheck: '',
    meta: { en: { cards: {}, sets: {} }, ja: { cards: {}, sets: {} } },
    addedSets: [],
    addedCards: [],
  };
  try {
    if (typeof localStorage === 'undefined') return empty;
    const parsed = JSON.parse(localStorage.getItem(storageKey) || 'null');
    if (!parsed || typeof parsed !== 'object') return empty;
    return {
      ...empty,
      ...parsed,
      meta: {
        en: {
          cards: parsed.meta?.en?.cards || {},
          sets: parsed.meta?.en?.sets || {},
        },
        ja: {
          cards: parsed.meta?.ja?.cards || {},
          sets: parsed.meta?.ja?.sets || {},
        },
      },
      addedSets: Array.isArray(parsed.addedSets) ? parsed.addedSets : [],
      addedCards: Array.isArray(parsed.addedCards) ? parsed.addedCards : [],
    };
  } catch {
    return empty;
  }
}
function writeOverlay(overlay) {
  try {
    if (typeof localStorage !== 'undefined')
      localStorage.setItem(storageKey, JSON.stringify(overlay));
  } catch {
    // The synced snapshot remains authoritative if storage is unavailable.
  }
}
function recount(lang) {
  const meta = tcgdex[lang];
  const cardIds = Object.keys(meta.cards);
  meta.cardCount = cardIds.length;
  meta.detailsCount = cardIds.length;
  let withImages = 0;
  for (const id of cardIds) if (meta.cards[id]?.image) withImages++;
  meta.imageCount = withImages;
  meta.imageMissing = cardIds.length - withImages;
  let missing = 0;
  for (const set of sets) {
    if (set.lang !== lang) continue;
    for (const card of set.cards) if (!meta.cards[card.id]) missing++;
  }
  meta.missingDetailCount = missing;
}

// A print is identified by language, exact expansion code and collector number.
// Normalize numeric padding only. sv03 and sv03.5 are different expansions.
const numberKey = value => String(value).replace(/^0+(?=\d)/, '');
function matchesPrint(lang, apiId, detail) {
  const split = apiId.lastIndexOf('-');
  const code = apiId.slice(0, split);
  const number = numberKey(apiId.slice(split + 1));
  if (split < 1 || !number || detail?.localId == null || numberKey(detail.localId) !== number) return false;
  if (!detail.image) return !detail.low && !detail.high;
  const path = /^https:\/\/assets\.tcgdex\.net\/([^/]+)\/[^/]+\/([^/]+)\/([^/]+)$/.exec(detail.image);
  return !!path && path[1] === lang && path[2] === code && numberKey(path[3]) === number &&
    (!detail.low || detail.low === detail.image + '/low.webp') &&
    (!detail.high || detail.high === detail.image + '/high.webp');
}

// Retain older save references even when the cached image is wrong. Only add
// the card to the playable set after its details pass validation.
const pendingPrints = new Set();
function mergeCard(target, card) {
  if (target?.id === firstId) return;
  if (!target || typeof card?.id !== 'string' || card.series !== target.id) return;
  const id = card.id;
  const split = id.lastIndexOf('-');
  if ((cardById[id] && !pendingPrints.has(id)) || split < 1 ||
      target.id !== id.slice(0, split) || numberKey(card.num) !== numberKey(id.slice(split + 1))) return;
  const detail = tcgdex[target.lang]?.cards[id];
  if (!detail) {
    pendingPrints.add(id);
    cardById[id] = card;
    return;
  }
  pendingPrints.delete(id);
  const verified = { ...card, name: detail.name || card.name };
  target.cards.push(verified);
  cards.push(verified);
  cardById[id] = verified;
}

function mergeOverlay(overlay) {
  for (const lang of ['en', 'ja']) {
    const meta = tcgdex[lang];
    if (!meta) continue;
    for (const [id, detail] of Object.entries(overlay.meta[lang].cards)) {
      if (id.startsWith('ja_') !== (lang === 'ja') || id.startsWith(firstId + '-')) continue;
      const apiId = lang === 'ja' ? id.slice(3) : id;
      if (!meta.cards[id] && matchesPrint(lang, apiId, detail)) meta.cards[id] = detail;
    }
    for (const [code, details] of Object.entries(overlay.meta[lang].sets || {}))
      if (code !== firstId) meta.sets[code] = details;
    recount(lang);
  }
  for (const item of overlay.addedSets || []) {
    if (!item?.set?.id || !Array.isArray(item.cards)) continue;
    const existing = setById[item.set.id];
    const target = existing || { ...item.set, cards: [] };
    for (const card of item.cards) mergeCard(target, card);
    if (!existing && target.cards.length) {
      sets.unshift(target);
      setById[target.id] = target;
    }
  }
  for (const item of overlay.addedCards || []) {
    const card = item?.card;
    mergeCard(setById[card?.series], card);
  }
}

export function applyLiveOverlay() {
  const overlay = readOverlay();
  mergeOverlay(overlay);
  return overlay;
}
export function liveSyncStatus() {
  const overlay = readOverlay();
  return {
    lastCheck: overlay.lastCheck || '',
    addedCards: overlay.addedCards.length,
    addedSets: overlay.addedSets.length,
  };
}
applyLiveOverlay();

function metaForSet(setId, brief, detail) {
  const source = detail || brief || {};
  const name = source.name || brief?.name || setId;
  const cardCount =
    source.cardCount || brief?.cardCount || { total: 0, official: 0 };
  const total = cardCount.total ?? 0;
  const official = cardCount.official ?? total;
  const code = source.tcgOnline || source.abbreviation?.official || null;
  return (
    compact({
      id: setId,
      name,
      releaseDate: source.releaseDate,
      serie: source.serie,
      cardCount,
      total,
      official,
      logo: source.logo,
      symbol: source.symbol,
      tcgOnline: source.tcgOnline,
      abbreviation: source.abbreviation,
      legal: source.legal,
      booster: code
        ? {
            label: name + ' Booster',
            code,
            source: 'TCGdex set code (API v2 has no booster-pack endpoint)',
          }
        : null,
    }) || { id: setId, name }
  );
}

export async function syncLiveCatalog(options = {}) {
  const base = String(options.baseUrl || defaultBase).replace(/\/$/, '');
  const fetchImpl = options.fetchImpl || fetch;
  const sleep = options.sleep || wait;
  const request = (url) =>
    fetchJson(url, {
      fetchImpl,
      sleep,
      retries: options.retries ?? 2,
      timeoutMs: options.timeoutMs ?? 15000,
    });
  const overlay = readOverlay();
  const checkedAt = new Date().toISOString();
  const summary = {
    checkedAt,
    changed: false,
    newSets: 0,
    newCards: 0,
    newDetails: 0,
    updatedSets: 0,
    languages: {},
    errors: [],
  };
  let pocketIds = new Set();
  let pocketKnown = true;
  try {
    const pocket = await request(base + '/en/series/tcgp');
    pocketIds = new Set((pocket.sets || []).map((set) => set.id));
  } catch (error) {
    pocketKnown = false;
    summary.errors.push('pocket-series: ' + error.message);
  }
  for (const lang of ['en', 'ja']) {
    try {
      const liveSets = await request(base + '/' + lang + '/sets');
      const existingCatalogIds = new Set(
        sets.filter((set) => set.lang === lang).map((set) => set.code),
      );
      const visible = (liveSets || []).filter(
        (set) => !(lang === 'en' && pocketIds.has(set.id)),
      );
      const changedSets = new Map();
      for (const brief of visible) {
        if (
          lang === 'en' &&
          !pocketKnown &&
          !existingCatalogIds.has(brief.id)
        )
          continue;
        const known = tcgdex[lang].sets?.[brief.id];
        if (!known) {
          changedSets.set(brief.id, brief);
          continue;
        }
        const total = brief.cardCount?.total;
        const official = brief.cardCount?.official;
        if (
          (total != null && total !== known.total) ||
          (official != null && official !== known.official) ||
          (brief.name && brief.name !== known.name)
        )
          changedSets.set(brief.id, brief);
      }
      const missingDetails = tcgdex[lang].missingDetailCount || 0;
      if (!changedSets.size && !missingDetails) {
        summary.languages[lang] = {
          setsChecked: visible.length,
          changed: false,
        };
        continue;
      }
      const setDetails = new Map();
      const changedList = [...changedSets.entries()];
      let setIndex = 0;
      await Promise.all(
        Array.from(
          { length: Math.min(4, Math.max(1, changedList.length)) },
          async () => {
            while (setIndex < changedList.length) {
              const [setId] = changedList[setIndex++];
              try {
                const detail = await request(
                  base + '/' + lang + '/sets/' + encodeURIComponent(setId),
                );
                if (detail.id !== setId) throw new Error('Mismatched set');
                setDetails.set(setId, detail);
              } catch (error) {
                summary.errors.push(lang + ' set ' + setId + ': ' + error.message);
              }
            }
          },
        ),
      );
      for (const [setId, brief] of changedList) {
        const meta = metaForSet(setId, brief, setDetails.get(setId));
        if (JSON.stringify(tcgdex[lang].sets?.[setId]) !== JSON.stringify(meta)) {
          overlay.meta[lang].sets[setId] = meta;
          summary.updatedSets++;
        }
      }
      const liveCards = await request(base + '/' + lang + '/cards');
      const visibleIds = new Set(visible.map((set) => set.id));
      const candidates = [];
      const seen = new Set();
      for (const brief of liveCards || []) {
        const apiId = String(brief.id || '');
        const dash = apiId.lastIndexOf('-');
        if (dash <= 0) continue;
        const setId = apiId.slice(0, dash);
        if (!visibleIds.has(setId)) continue;
        if (lang === 'en' && pocketIds.has(setId)) continue;
        if (lang === 'en' && !pocketKnown && !existingCatalogIds.has(setId))
          continue;
        const gameId = lang === 'ja' ? 'ja_' + apiId : apiId;
        if (tcgdex[lang].cards?.[gameId] || seen.has(gameId)) continue;
        seen.add(gameId);
        candidates.push({
          apiId,
          gameId,
          setId,
          num: String(brief.localId ?? apiId.slice(dash + 1)),
          name: brief.name || '',
        });
      }
      const details = new Map();
      let cardIndex = 0;
      await Promise.all(
        Array.from(
          { length: Math.min(4, Math.max(1, candidates.length)) },
          async () => {
            while (cardIndex < candidates.length) {
              const candidate = candidates[cardIndex++];
              try {
                details.set(
                  candidate.gameId,
                  await request(
                    base +
                      '/' +
                      lang +
                      '/cards/' +
                      encodeURIComponent(candidate.apiId),
                  ),
                );
              } catch (error) {
                summary.errors.push(
                  lang + ' card ' + candidate.apiId + ': ' + error.message,
                );
              }
            }
          },
        ),
      );
      const newCardsBySet = new Map();
      let langNewDetails = 0;
      let langNewCards = 0;
      for (const candidate of candidates) {
        const raw = details.get(candidate.gameId);
        if (!raw) continue;
        if (raw.id !== candidate.apiId || raw.set?.id !== candidate.setId ||
            numberKey(raw.localId) !== numberKey(candidate.num) ||
            !matchesPrint(lang, candidate.apiId, raw)) {
          summary.errors.push(lang + ' mismatched print ' + candidate.apiId);
          continue;
        }
        const meta = compactDetail(raw);
        if (!meta.name && candidate.name) meta.name = candidate.name;
        overlay.meta[lang].cards[candidate.gameId] = meta;
        summary.newDetails++;
        langNewDetails++;
        if (cardById[candidate.gameId]) continue;
        const librarySetId =
          lang === 'ja' ? 'ja_' + candidate.setId : candidate.setId;
        const existingSet = setById[librarySetId];
        const card = {
          id: candidate.gameId,
          series: librarySetId,
          num: String(raw.localId ?? candidate.num),
          name: meta.name || candidate.name,
        };
        if (existingSet) {
          if (!overlay.addedCards.some((item) => item.card?.id === card.id)) {
            overlay.addedCards.push({ lang, setCode: candidate.setId, card });
            summary.newCards++;
            langNewCards++;
          }
        } else {
          if (!newCardsBySet.has(candidate.setId))
            newCardsBySet.set(candidate.setId, []);
          const list = newCardsBySet.get(candidate.setId);
          if (!list.some((item) => item.id === card.id)) list.push(card);
        }
      }
      for (const [setId, list] of newCardsBySet) {
        const librarySetId = lang === 'ja' ? 'ja_' + setId : setId;
        if (
          !list.length ||
          setById[librarySetId] ||
          overlay.addedSets.some((item) => item.set?.id === librarySetId)
        )
          continue;
        const brief =
          changedSets.get(setId) ||
          visible.find((set) => set.id === setId) || { id: setId, name: setId };
        const detail = setDetails.get(setId);
        const name = detail?.name || brief.name || setId;
        overlay.meta[lang].sets[setId] = metaForSet(setId, brief, detail);
        overlay.addedSets.push({
          lang,
          setCode: setId,
          set: {
            id: librarySetId,
            code: setId,
            lang,
            name,
            date: checkedAt.slice(0, 10),
          },
          cards: list,
        });
        summary.newSets++;
        summary.newCards += list.length;
        langNewCards += list.length;
      }
      summary.languages[lang] = {
        setsChecked: visible.length,
        changedSets: changedSets.size,
        newDetails: langNewDetails,
        newCards: langNewCards,
      };
    } catch (error) {
      summary.errors.push(lang + ': ' + error.message);
      summary.languages[lang] = { error: error.message };
    }
  }
  summary.changed =
    summary.newSets +
      summary.newCards +
      summary.newDetails +
      summary.updatedSets >
    0;
  overlay.lastCheck = checkedAt;
  if (summary.changed) overlay.updatedAt = checkedAt;
  writeOverlay(overlay);
  applyLiveOverlay();
  return summary;
}
