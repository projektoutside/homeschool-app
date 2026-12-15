// Genuine card and packaging image pipeline for Booster Math.
// Scans supplied folders, individual files and ZIP archives; matches each
// image to TCGdex records or packaging slots (with printing/design variants);
// validates files; applies originals byte-for-byte into the game library; and
// writes asset-library.json plus detailed coverage reports.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import {
  copyFile,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import {
  cards,
  sets,
  setById,
  cardById,
  normalize,
} from '../public/Games/BoosterMath/library.mjs';
import {
  maxPhotoBytes,
  matchPhotoDetailed,
} from '../public/Games/BoosterMath/photo-library.mjs';
import { products } from '../public/Games/BoosterMath/catalog.mjs';

const gameDir = fileURLToPath(
  new URL('../public/Games/BoosterMath/', import.meta.url),
);
const supportedRaster = new Set(['.jpg', '.jpeg', '.png', '.webp']);
const imageExtensions = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.avif',
  '.gif',
  '.svg',
  '.bmp',
  '.tif',
  '.tiff',
]);
const defaultSources = process.env.BOOSTER_PHOTOS ? [process.env.BOOSTER_PHOTOS] : [];
export const extraLabels = {
  promo: 'Promotional cards',
  jumbo: 'Jumbo cards',
  dice: 'Dice',
  coin: 'Coins',
  playmat: 'Playmats',
};
const packagingFiles = {
  booster: 'pack.jpg',
  sleeved: 'product-sleeved.jpg',
  blister: 'product-blister.jpg',
  tin: 'product-tin.jpg',
  bundle: 'product-bundle.jpg',
  collection: 'product-collection.jpg',
  trainer: 'product-trainer.jpg',
  display: 'box.jpg',
  premium: 'product-premium.jpg',
  ultra: 'product-ultra.jpg',
  case: 'product-case.jpg',
};

export function parseImage(buffer) {
  if (!buffer || buffer.length < 12) return null;
  if (
    buffer.readUInt32BE(0) === 0x89504e47 &&
    buffer.readUInt32BE(4) === 0x0d0a1a0a
  ) {
    if (buffer.length < 24) return null;
    return {
      format: 'png',
      width: buffer.readUInt32BE(16),
      height: buffer.readUInt32BE(20),
    };
  }
  if (buffer[0] === 0xff && buffer[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < buffer.length) {
      if (buffer[offset] !== 0xff) {
        offset++;
        continue;
      }
      const marker = buffer[offset + 1];
      if (marker === 0xff) {
        offset++;
        continue;
      }
      if (
        marker === 0xd8 ||
        marker === 0x01 ||
        (marker >= 0xd0 && marker <= 0xd9)
      ) {
        offset += 2;
        continue;
      }
      if (marker === 0xda || marker === 0xd9) break;
      const length = buffer.readUInt16BE(offset + 2);
      if (length < 2) break;
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker)
      ) {
        if (offset + 8 >= buffer.length) return null;
        return {
          format: 'jpeg',
          height: buffer.readUInt16BE(offset + 5),
          width: buffer.readUInt16BE(offset + 7),
        };
      }
      offset += 2 + length;
    }
    return null;
  }
  if (
    buffer.toString('ascii', 0, 4) === 'RIFF' &&
    buffer.toString('ascii', 8, 12) === 'WEBP'
  ) {
    const chunk = buffer.toString('ascii', 12, 16);
    if (chunk === 'VP8X' && buffer.length >= 30)
      return {
        format: 'webp',
        width: 1 + buffer.readUIntLE(24, 3),
        height: 1 + buffer.readUIntLE(27, 3),
      };
    if (chunk === 'VP8 ' && buffer.length >= 30)
      return {
        format: 'webp',
        width: buffer.readUInt16LE(26) & 0x3fff,
        height: buffer.readUInt16LE(28) & 0x3fff,
      };
    if (chunk === 'VP8L' && buffer.length >= 25) {
      const bits = buffer.readUInt32LE(21);
      return {
        format: 'webp',
        width: 1 + (bits & 0x3fff),
        height: 1 + ((bits >> 14) & 0x3fff),
      };
    }
    return null;
  }
  return null;
}

const EOCD_SIG = 0x06054b50;
const CENTRAL_SIG = 0x02014b50;
const LOCAL_SIG = 0x04034b50;

export async function listZipEntries(zipPath) {
  const handle = await open(zipPath, 'r');
  try {
    const info = await handle.stat();
    if (info.size < 22) throw Error('ZIP archive is too small');
    const tailLength = Math.min(info.size, 65557);
    const tail = Buffer.alloc(tailLength);
    await handle.read(tail, 0, tailLength, info.size - tailLength);
    let eocd = -1;
    for (let i = tail.length - 22; i >= 0; i--)
      if (tail.readUInt32LE(i) === EOCD_SIG) {
        eocd = i;
        break;
      }
    if (eocd < 0) throw Error('ZIP end-of-central-directory not found');
    const total = tail.readUInt16LE(eocd + 10);
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOffset = tail.readUInt32LE(eocd + 16);
    if (total === 0xffff || cdSize === 0xffffffff || cdOffset === 0xffffffff)
      throw Error('ZIP64 archives are not supported');
    const central = Buffer.alloc(cdSize);
    await handle.read(central, 0, cdSize, cdOffset);
    const entries = [];
    let pos = 0;
    for (let index = 0; index < total && pos + 46 <= central.length; index++) {
      if (central.readUInt32LE(pos) !== CENTRAL_SIG) break;
      const flags = central.readUInt16LE(pos + 8);
      const method = central.readUInt16LE(pos + 10);
      const compressedSize = central.readUInt32LE(pos + 20);
      const size = central.readUInt32LE(pos + 24);
      const nameLength = central.readUInt16LE(pos + 28);
      const extraLength = central.readUInt16LE(pos + 30);
      const commentLength = central.readUInt16LE(pos + 32);
      const offset = central.readUInt32LE(pos + 42);
      const name = central
        .subarray(pos + 46, pos + 46 + nameLength)
        .toString('utf8')
        .split('\\')
        .join('/');
      pos += 46 + nameLength + extraLength + commentLength;
      if (!name || name.endsWith('/')) continue;
      if (
        name.startsWith('__MACOSX/') ||
        /(^|\/)\._/.test(name) ||
        /(^|\/)\.DS_Store$/.test(name)
      )
        continue;
      entries.push({ name, method, flags, compressedSize, size, offset });
    }
    return entries;
  } finally {
    await handle.close();
  }
}

export async function readZipEntry(zipPath, entry) {
  if (entry.flags & 1) throw Error('Encrypted ZIP entries are not supported');
  if (entry.size > maxPhotoBytes) throw Error('File exceeds 12 MB');
  const handle = await open(zipPath, 'r');
  try {
    const header = Buffer.alloc(30);
    await handle.read(header, 0, 30, entry.offset);
    if (header.readUInt32LE(0) !== LOCAL_SIG)
      throw Error('ZIP local header is damaged');
    const nameLength = header.readUInt16LE(26);
    const extraLength = header.readUInt16LE(28);
    const data = Buffer.alloc(entry.compressedSize);
    await handle.read(
      data,
      0,
      entry.compressedSize,
      entry.offset + 30 + nameLength + extraLength,
    );
    if (entry.method === 0) return data;
    if (entry.method === 8) return inflateRawSync(data);
    throw Error('ZIP compression method ' + entry.method + ' is not supported');
  } finally {
    await handle.close();
  }
}

let sharpModule;
async function getSharp() {
  if (sharpModule !== undefined) return sharpModule;
  try {
    const module = await import('sharp');
    sharpModule = module.default || module;
    sharpModule?.cache?.(false);
  } catch {
    sharpModule = null;
  }
  return sharpModule;
}
async function verifyDecode(buffer) {
  const sharp = await getSharp();
  if (!sharp) return true;
  try {
    await sharp(buffer)
      .rotate()
      .resize(8, 8, { fit: 'inside' })
      .raw()
      .toBuffer();
    return true;
  } catch {
    return false;
  }
}
const sha256 = (buffer) =>
  createHash('sha256').update(buffer).digest('hex');

async function walk(directory) {
  const files = [];
  const entries = await readdir(directory, { withFileTypes: true });
  entries.sort((a, b) => a.name.localeCompare(b.name));
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

// Expand supplied folders, individual files and ZIP archives into one stream of
// records. ZIP entries are read one at a time later, never loaded all at once.
export async function collectSources(sources) {
  const records = [];
  const sourceStats = [];
  for (const sourcePath of sources) {
    const absSource = path.resolve(sourcePath);
    if (!existsSync(absSource)) {
      sourceStats.push({ path: sourcePath, exists: false, kind: 'missing', files: 0 });
      continue;
    }
    const info = await stat(absSource);
    if (info.isDirectory()) {
      const files = await walk(absSource);
      const startCount = records.length;
      for (const abs of files) {
        const rel = path.relative(absSource, abs).split(path.sep).join('/');
        const ext = path.extname(abs).toLowerCase();
        if (ext === '.zip') {
          const archiveDir = path.dirname(rel);
          const zipName = path.basename(abs);
          try {
            const entries = await listZipEntries(abs);
            for (const entry of entries) {
              records.push({
                kind: 'zip',
                abs,
                entry,
                rel:
                  (archiveDir === '.' ? '' : archiveDir + '/') +
                  zipName +
                  '/' +
                  entry.name,
                name: path.basename(entry.name),
                ext: path.extname(entry.name).toLowerCase(),
                size: entry.size,
              });
            }
          } catch (error) {
            records.push({
              kind: 'zip-error',
              abs,
              rel,
              name: zipName,
              ext,
              size: info.size,
              error: error.message,
            });
          }
        } else {
          records.push({
            kind: 'file',
            abs,
            rel,
            name: path.basename(abs),
            ext,
            size: (await stat(abs)).size,
          });
        }
      }
      sourceStats.push({
        path: sourcePath,
        exists: true,
        kind: 'directory',
        files: records.length - startCount,
      });
    } else if (path.extname(absSource).toLowerCase() === '.zip') {
      const zipName = path.basename(absSource);
      try {
        const entries = await listZipEntries(absSource);
        for (const entry of entries)
          records.push({
            kind: 'zip',
            abs: absSource,
            entry,
            rel: zipName + '/' + entry.name,
            name: path.basename(entry.name),
            ext: path.extname(entry.name).toLowerCase(),
            size: entry.size,
          });
        sourceStats.push({
          path: sourcePath,
          exists: true,
          kind: 'zip',
          files: entries.length,
        });
      } catch (error) {
        records.push({
          kind: 'zip-error',
          abs: absSource,
          rel: zipName,
          name: zipName,
          ext: '.zip',
          size: info.size,
          error: error.message,
        });
        sourceStats.push({
          path: sourcePath,
          exists: true,
          kind: 'zip-damaged',
          files: 1,
        });
      }
    } else {
      records.push({
        kind: 'file',
        abs: absSource,
        rel: path.basename(absSource),
        name: path.basename(absSource),
        ext: path.extname(absSource).toLowerCase(),
        size: info.size,
      });
      sourceStats.push({ path: sourcePath, exists: true, kind: 'file', files: 1 });
    }
  }
  return { records, sourceStats };
}

const safeName = (value) => String(value).replace(/[^a-zA-Z0-9!%._-]/g, '_');
export function libraryPath(id, ext, variant = '') {
  const clean = ext
    .replace(/^\./, '')
    .toLowerCase()
    .replace('jpeg', 'jpg');
  const suffix = variant ? '--' + safeName(variant) : '';
  if (id.includes(':')) {
    const [kind, ...rest] = id.split(':');
    return (
      'assets/library/packaging/' +
      kind +
      '/' +
      rest.map(safeName).join('/') +
      suffix +
      '.' +
      clean
    );
  }
  const card = cardById[id];
  if (card) {
    const set = setById[card.series];
    return (
      'assets/library/cards/' +
      (set?.lang || 'en') +
      '/' +
      safeName(set?.code || card.series) +
      '/' +
      safeName(card.num) +
      suffix +
      '.' +
      clean
    );
  }
  return 'assets/library/other/' + safeName(id) + suffix + '.' + clean;
}

function slotInfo(id) {
  const [kind, first, second] = id.split(':');
  if (kind === 'pack' || kind === 'sleeve') {
    const set = setById[first];
    return {
      kind,
      set: set?.id || first || '',
      lang: set?.lang || '',
      setName: set?.name || '',
    };
  }
  if (kind === 'product' || kind === 'extra') {
    const set = second ? setById[second] : null;
    return {
      kind,
      set: set?.id || '',
      lang: set?.lang || '',
      setName: set?.name || '',
    };
  }
  return { kind: 'card', set: '', lang: '', setName: '' };
}

const setsByAlias = new Map();
for (const set of sets)
  for (const alias of [set.id, set.name, set.code]) {
    const key = normalize(alias);
    if (!setsByAlias.has(key)) setsByAlias.set(key, []);
    const list = setsByAlias.get(key);
    if (!list.includes(set)) list.push(set);
  }

function stripVariantForDiagnosis(stem) {
  return stem.replace(
    /(?:[\s_-]+(?:1st(?:\s*edition)?|first(?:\s*edition)?|shadowless|reverse(?:\s*holo)?|non[\s-]*holo|nonholo|poke\s*ball|pokeball|master\s*ball|masterball|cosmos(?:\s*holo)?|starlight|stamped|holo\s*foil|holofoil|holo|foil|alternate(?:\s*art)?|alt(?:\s*art)?|promo|jumbo))+$/i,
    '',
  );
}
function diagnoseMismatch(parts, filename) {
  let lang = null;
  for (let i = parts.length - 1; i >= 0; i--) {
    const low = parts[i].toLowerCase();
    if (low === 'en' || low === 'ja') {
      lang = low;
      break;
    }
  }
  let found = [];
  for (let i = parts.length - 1; i >= 0; i--) {
    const candidates = setsByAlias.get(normalize(parts[i]));
    if (candidates?.length) {
      found = candidates;
      break;
    }
  }
  const stem = stripVariantForDiagnosis(
    filename.replace(/\.[^.]+$/, '').toLowerCase(),
  );
  if (found.length) {
    if (lang && found.every((set) => set.lang !== lang))
      return (
        'Language folder "' +
        lang +
        '" conflicts with set "' +
        found[0].name +
        '" (' +
        found[0].lang +
        ')'
      );
    const numeric = stem.match(/^#?0*(\d+)/);
    if (numeric) {
      const number = numeric[1];
      const hasCard = found.some((set) =>
        set.cards.some((card) => card.num.replace(/^0+(?=\d)/, '') === number),
      );
      if (!hasCard)
        return 'Number #' + number + ' is not in set "' + found[0].name + '"';
    }
    if (lang) {
      const other = cards.find((card) => card.id.toLowerCase() === stem);
      if (other && setById[other.series].lang !== lang)
        return (
          'Filename "' +
          stem +
          '" belongs to the ' +
          setById[other.series].lang +
          ' catalog, not ' +
          lang
        );
    }
  }
  return '';
}

export function catalogIndex() {
  return new Map(
    cards.map((card) => [
      card.id.toLowerCase(),
      { ...card, set: setById[card.series] },
    ]),
  );
}
const percent = (part, total) => (total ? Math.round((part / total) * 100) : 0);
const assetKey = (id, variant) => id + '\u0000' + (variant || '');

export async function scanAssetLibrary(options = {}) {
  const sources = options.sources?.length ? options.sources : defaultSources;
  const byId = catalogIndex();
  const { records: inputs, sourceStats } = await collectSources(sources);
  const records = [];
  const ignored = [];
  const issues = {
    damaged: [],
    duplicates: [],
    mismatched: [],
    oversized: [],
    empty: [],
  };
  const deepVerify = options.verify !== false;
  for (const input of inputs) {
    if (input.kind === 'zip-error') {
      issues.damaged.push({
        rel: input.rel,
        name: input.name,
        reason: 'ZIP archive: ' + input.error,
      });
      records.push({ ...input, status: 'damaged' });
      continue;
    }
    const { name, ext, rel } = input;
    if (!imageExtensions.has(ext)) {
      ignored.push({ rel, reason: 'Not an image file' });
      continue;
    }
    const record = { ...input, status: 'pending' };
    if (input.size === 0) {
      record.status = 'empty';
      issues.empty.push({ rel, name, reason: 'Empty file' });
      records.push(record);
      continue;
    }
    if (input.size > maxPhotoBytes) {
      record.status = 'oversize';
      issues.oversized.push({ rel, name, reason: 'File exceeds 12 MB' });
      records.push(record);
      continue;
    }
    if (!supportedRaster.has(ext)) {
      ignored.push({ rel, reason: 'Unsupported image format' });
      continue;
    }
    let buffer;
    try {
      buffer =
        input.kind === 'zip'
          ? await readZipEntry(input.abs, input.entry)
          : await readFile(input.abs);
    } catch (error) {
      record.status = 'damaged';
      issues.damaged.push({
        rel,
        name,
        reason: 'Could not read image: ' + error.message,
      });
      records.push(record);
      continue;
    }
    record.size = buffer.length;
    record.hash = sha256(buffer);
    const image = parseImage(buffer);
    if (!image || !image.width || !image.height) {
      record.status = 'damaged';
      issues.damaged.push({
        rel,
        name,
        reason: 'Unreadable or truncated image data',
      });
      records.push(record);
      continue;
    }
    const expected = ext === '.jpg' || ext === '.jpeg' ? 'jpeg' : ext.slice(1);
    if (expected !== image.format) {
      record.status = 'mismatched';
      issues.mismatched.push({
        rel,
        name,
        reason: 'Extension ' + ext + ' does not match ' + image.format + ' data',
      });
      records.push(record);
      continue;
    }
    if (
      image.width > 20000 ||
      image.height > 20000 ||
      image.width * image.height > 64000000
    ) {
      record.status = 'oversize';
      issues.oversized.push({
        rel,
        name,
        reason:
          'Image dimensions ' + image.width + '×' + image.height + ' are too large',
      });
      records.push(record);
      continue;
    }
    if (deepVerify && !(await verifyDecode(buffer))) {
      record.status = 'damaged';
      issues.damaged.push({
        rel,
        name,
        reason: 'Image data could not be decoded',
      });
      records.push(record);
      continue;
    }
    record.image = image;
    records.push(record);
  }
  const groups = new Map();
  const unmatched = [];
  for (const record of records) {
    if (record.status !== 'pending') continue;
    const match = matchPhotoDetailed(
      {
        name: record.name,
        webkitRelativePath: record.rel,
        size: record.size,
      },
      byId,
    );
    if (!match) {
      record.status = 'unmatched';
      unmatched.push(record);
      continue;
    }
    record.id = match.id;
    record.variant = match.variant || '';
    record.status = 'matched';
    const key = assetKey(record.id, record.variant);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(record);
  }
  for (const [key, list] of groups) {
    if (list.length > 1) {
      list.sort((a, b) => a.rel.localeCompare(b.rel));
      for (const record of list) record.status = 'duplicate';
      const [id, variant] = key.split('\u0000');
      issues.duplicates.push({
        id,
        variant,
        reason:
          'Several files match the same card/packaging slot and variant; conflicting copies are skipped',
        files: list.map((record) => record.rel),
      });
    }
  }
  const byHash = new Map();
  for (const record of records) {
    if (!record.hash || !record.image) continue;
    if (!byHash.has(record.hash)) byHash.set(record.hash, []);
    byHash.get(record.hash).push(record);
  }
  for (const [, list] of byHash) {
    if (list.length < 2) continue;
    const keys = new Set(
      list.map((record) =>
        record.id
          ? record.id + (record.variant ? ':' + record.variant : '')
          : record.rel,
      ),
    );
    if (keys.size > 1)
      issues.duplicates.push({
        id: [...keys].join(' / '),
        variant: '',
        reason: 'Identical image content appears under different slots or names',
        files: list.map((record) => record.rel),
      });
  }
  for (const record of unmatched) {
    const parts = record.rel.split('/');
    const filename = parts.pop();
    const reason = diagnoseMismatch(parts, filename);
    if (reason) {
      record.status = 'mismatched';
      issues.mismatched.push({ rel: record.rel, name: record.name, reason });
    }
  }
  const assets = [];
  const assetRecords = new Map();
  for (const [key, list] of groups) {
    if (list.length !== 1) continue;
    const record = list[0];
    const [id, variant] = key.split('\u0000');
    const info = slotInfo(id);
    const card = info.kind === 'card' ? cardById[id] : null;
    const set = card ? setById[card.series] : null;
    const asset = {
      id,
      kind: info.kind,
      variant,
      file: libraryPath(id, record.ext, variant),
      source: record.rel,
      ...(card
        ? {
            lang: set.lang,
            set: set.id,
            setName: set.name,
            number: card.num,
            name: card.name,
          }
        : {}),
      ...(info.set
        ? { set: info.set, lang: info.lang, setName: info.setName }
        : {}),
      ...(record.image
        ? { width: record.image.width, height: record.image.height }
        : {}),
    };
    assets.push(asset);
    assetRecords.set(key, record);
  }
  assets.sort(
    (a, b) => a.id.localeCompare(b.id) || a.variant.localeCompare(b.variant),
  );
  const matchedCardIds = new Set(
    assets.filter((asset) => asset.kind === 'card').map((asset) => asset.id),
  );
  const byLanguage = {};
  for (const lang of ['en', 'ja']) {
    const list = sets.filter((set) => set.lang === lang);
    const total = list.reduce((n, set) => n + set.cards.length, 0);
    const matched = list.reduce(
      (n, set) =>
        n + set.cards.filter((card) => matchedCardIds.has(card.id)).length,
      0,
    );
    byLanguage[lang] = {
      sets: list.length,
      total,
      matched,
      missing: total - matched,
      percent: percent(matched, total),
    };
  }
  const setRows = sets.map((set) => {
    const total = set.cards.length;
    const matched = set.cards.filter((card) => matchedCardIds.has(card.id)).length;
    return {
      id: set.id,
      code: set.code,
      name: set.name,
      lang: set.lang,
      total,
      matched,
      missing: total - matched,
      percent: percent(matched, total),
    };
  });
  const totalCards = cards.length;
  const matchedCards = setRows.reduce((n, row) => n + row.matched, 0);
  const cardCoverage = {
    total: totalCards,
    matched: matchedCards,
    missing: totalCards - matchedCards,
    percent: percent(matchedCards, totalCards),
    byLanguage,
    sets: setRows,
  };
  const productRows = products.map((product) => {
    const exact = assets.filter((a) => a.id === 'product:' + product.id);
    const scoped = assets.filter((a) =>
      a.id.startsWith('product:' + product.id + ':'),
    );
    const all = [...exact, ...scoped];
    return {
      id: product.id,
      name: product.name,
      tier: product.tier,
      photos: all.length,
      designs: new Set(all.map((a) => a.variant || 'default')).size,
      sets: new Set(all.map((a) => a.set).filter(Boolean)).size,
      scoped: scoped.length,
      requiredFile: packagingFiles[product.id],
      status: all.length ? 'supplied-photo' : 'placeholder',
    };
  });
  const packAssets = assets.filter((a) => a.kind === 'pack');
  const sleeveAssets = assets.filter((a) => a.kind === 'sleeve');
  const extraRows = Object.entries(extraLabels).map(([slot, label]) => {
    const list = assets.filter(
      (a) => a.id === 'extra:' + slot || a.id.startsWith('extra:' + slot + ':'),
    );
    return {
      slot,
      label,
      photos: list.length,
      designs: new Set(list.map((a) => a.variant || 'default')).size,
      sets: new Set(list.map((a) => a.set).filter(Boolean)).size,
      status: list.length ? 'supplied-photo' : 'placeholder',
    };
  });
  const counts = {
    scannedFiles: inputs.length,
    inspectedImages: records.length,
    zipArchives: sourceStats.filter(
      (s) => s.kind === 'zip' || s.kind === 'zip-damaged',
    ).length,
    ignored: ignored.length,
    matchedAssets: assets.length,
    matchedCards,
    matchedCardFiles: assets.filter((a) => a.kind === 'card').length,
    englishCards: byLanguage.en.matched,
    japaneseCards: byLanguage.ja.matched,
    packagingPhotos: assets.filter((a) => a.kind !== 'card').length,
    variantDesigns: assets.filter((a) => a.variant).length,
    missingCards: cardCoverage.missing,
    unmatched: records.filter((r) => r.status === 'unmatched').length,
    damaged: issues.damaged.length,
    duplicates: issues.duplicates.length,
    mismatched: issues.mismatched.length,
    oversized: issues.oversized.length,
    empty: issues.empty.length,
    sourceBytes: [...assetRecords.values()].reduce((n, r) => n + r.size, 0),
  };
  const generated = new Date().toISOString();
  const packaging = {
    products: productRows,
    extras: extraRows,
    pack: {
      photos: packAssets.length,
      designs: new Set(packAssets.map((a) => a.variant || 'default')).size,
      sets: new Set(packAssets.map((a) => a.set).filter(Boolean)).size,
    },
    sleeve: {
      photos: sleeveAssets.length,
      designs: new Set(sleeveAssets.map((a) => a.variant || 'default')).size,
      sets: new Set(sleeveAssets.map((a) => a.set).filter(Boolean)).size,
    },
  };
  const manifest = {
    version: 2,
    generated,
    note: 'Genuine supplied card and packaging images matched to TCGdex records. Cards without a supplied image use a neutral numbered sleeve with an image-missing indicator.',
    sources: sourceStats.map(({kind, files}) => ({kind, files})),
    assets: assets.map((asset) => ({
      id: asset.id,
      kind: asset.kind,
      file: asset.file,
      ...(asset.variant ? { variant: asset.variant } : {}),
      ...(asset.thumb ? { thumb: asset.thumb } : {}),
    })),
    counts: {
      assets: assets.length,
      cards: assets.filter((a) => a.kind === 'card').length,
      packaging: assets.filter((a) => a.kind !== 'card').length,
      englishCards: byLanguage.en.matched,
      japaneseCards: byLanguage.ja.matched,
      variants: assets.filter((a) => a.variant).length,
    },
    coverage: {
      cards: {
        total: totalCards,
        matched: matchedCards,
        missing: totalCards - matchedCards,
        english: byLanguage.en,
        japanese: byLanguage.ja,
      },
      packaging: {
        productsWithPhotos: productRows.filter((r) => r.photos > 0).length,
        packDesigns: packaging.pack.designs,
        sleeveDesigns: packaging.sleeve.designs,
      },
    },
  };
  return {
    generated,
    sources: sourceStats,
    records,
    ignored,
    issues,
    assets,
    assetRecords,
    counts,
    cardCoverage,
    packaging,
    manifest,
  };
}

const issueItems = (list, formatter) =>
  list.length ? list.map((item) => '- ' + formatter(item)) : ['- None'];
const row = (cells) => '| ' + cells.join(' | ') + ' |';

export function renderReport(result, applyStats = null) {
  const { counts, cardCoverage, packaging, issues, sources } = result;
  const productsWithPhotos = packaging.products.filter((p) => p.photos > 0);
  const lines = [
    '# Booster Math genuine asset coverage report',
    '',
    'Generated: ' + result.generated,
    '',
    '## Sources scanned',
    '',
    '| Source | Kind | Files / entries |',
    '| --- | --- | ---: |',
    ...sources.map((s) =>
      row(['`' + s.path + '`', s.exists ? s.kind : 'not found', s.files]),
    ),
    '',
    '## Card image coverage',
    '',
    '| Metric | Count |',
    '| --- | ---: |',
    row(['Total catalog records', cardCoverage.total]),
    row(['English catalog records', cardCoverage.byLanguage.en.total]),
    row(['Japanese catalog records', cardCoverage.byLanguage.ja.total]),
    row(['Genuine card images installed (distinct cards)', cardCoverage.matched]),
    row(['Card image files installed (variants included)', counts.matchedCardFiles]),
    row(['English images installed', counts.englishCards]),
    row(['Japanese images installed', counts.japaneseCards]),
    row(['Missing card images (neutral sleeves shown)', cardCoverage.missing]),
    row(['Packaging photographs installed', counts.packagingPhotos]),
    row([
      'Products with genuine packaging',
      productsWithPhotos.length + ' / ' + packaging.products.length,
    ]),
    row(['Supplied wrapper designs', packaging.pack.designs]),
    row(['Supplied sleeve/back designs', packaging.sleeve.designs]),
    row(['Printing/design variant files', counts.variantDesigns]),
    row(['Duplicate conflicts', counts.duplicates]),
    row(['Damaged files', counts.damaged]),
    row(['Mismatched files', counts.mismatched]),
    row(['Oversized files', counts.oversized]),
    row(['Empty files', counts.empty]),
    row(['Unmatched images', counts.unmatched]),
    row(['Non-image files ignored', counts.ignored]),
    row(['ZIP archives scanned', counts.zipArchives]),
    row(['Source image bytes matched', counts.sourceBytes]),
    ...(applyStats
      ? [
          row(['Installed this run', applyStats.installed]),
          row(['Reused identical files (resume)', applyStats.reused]),
          row(['Thumbnails generated', applyStats.thumbnails]),
          row(['Copy failures', applyStats.failed]),
        ]
      : []),
    '',
    '### Coverage by language',
    '',
    '| Language | Sets | Matched | Total | Missing | Percent |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
    ...['en', 'ja'].map((lang) => {
      const r = cardCoverage.byLanguage[lang];
      return row([
        lang === 'en' ? 'English' : 'Japanese',
        r.sets,
        r.matched,
        r.total,
        r.missing,
        r.percent + '%',
      ]);
    }),
    '',
    '## Packaging coverage',
    '',
    '| Product | Tier | Photos | Designs | Sets | Suggested file | Status |',
    '| --- | --- | ---: | ---: | ---: | --- | --- |',
    ...packaging.products.map((p) =>
      row([
        p.name,
        p.tier,
        p.photos,
        p.designs,
        p.sets,
        '`' + p.requiredFile + '`',
        p.status,
      ]),
    ),
    row([
      'Booster pack wrappers (`pack.jpg`)',
      '—',
      packaging.pack.photos,
      packaging.pack.designs,
      packaging.pack.sets,
      '`pack.jpg`, `pack-2.jpg`',
      packaging.pack.photos ? 'supplied-photo' : 'placeholder',
    ]),
    row([
      'Card sleeves / card backs (`sleeve.jpg`)',
      '—',
      packaging.sleeve.photos,
      packaging.sleeve.designs,
      packaging.sleeve.sets,
      '`sleeve.jpg`, `sleeves.jpg`',
      packaging.sleeve.photos ? 'supplied-photo' : 'placeholder',
    ]),
    '',
    '### Keepsakes and extras',
    '',
    '| Item | Photos | Designs | Sets | Suggested file | Status |',
    '| --- | ---: | ---: | ---: | --- | --- |',
    ...packaging.extras.map((x) =>
      row([
        x.label,
        x.photos,
        x.designs,
        x.sets,
        '`' + x.slot + '.jpg`',
        x.status,
      ]),
    ),
  ];
  lines.push(
    '',
    '## Issues',
    '',
    '### Duplicate matches',
    ...issueItems(
      issues.duplicates,
      (i) =>
        i.id +
        (i.variant ? ' [' + i.variant + ']' : '') +
        ' — ' +
        i.reason +
        ' (' +
        (i.files || []).join(', ') +
        ')',
    ),
    '',
    '### Damaged files',
    ...issueItems(issues.damaged, (i) => i.rel + ' — ' + i.reason),
    '',
    '### Mismatched files',
    ...issueItems(issues.mismatched, (i) => i.rel + ' — ' + i.reason),
    '',
    '### Oversized or empty files',
    ...issueItems(
      [...issues.oversized, ...issues.empty],
      (i) => i.rel + ' — ' + (i.reason || 'Empty file'),
    ),
    '',
    '### Unmatched images',
    ...issueItems(
      result.records.filter((r) => r.status === 'unmatched'),
      (i) => i.rel + ' — no matching TCGdex card or packaging slot',
    ),
    '',
    '## Source files still needed',
    '',
    '- Card images missing: **' +
      cardCoverage.missing +
      '**. Add genuine scans to `Photos/<lang>/<set>/<collector number>.jpg` (for example `Photos/en/base1/4.jpg` or `Photos/ja/S12a/001.jpg`), loose files such as `base1-4.jpg` / `ja_S12a-001.jpg`, nested folders, or ZIP archives. Printing variants may add `-holo`, `-reverse`, `-1st`, `-pokeball`, `(Holo)` and similar suffixes.',
    '- Packaging photographs missing: **' +
      (packaging.products.length - productsWithPhotos.length) +
      ' products**. Add naming such as `pack.jpg`, `sleeve.jpg`, `box.jpg` and `product-<id>.jpg` inside a matching set folder (`Photos/en/<set>/...` or `Photos/ja/<set>/...`), or loose `pack-<set>.jpg`, `product-<id>.jpg`. Multiple wrapper designs can use suffixes such as `pack-2.jpg`, `pack-alt.jpg`, `product-trainer-holo.jpg`.',
    '- Extras: `promo.jpg`, `jumbo.jpg`, `dice.jpg`, `coin.jpg`, `playmat.jpg` (optionally inside a set folder).',
    '',
    '## Set coverage',
    '',
    'All 326 sets. Matched counts are genuine supplied card images only; every remaining card shows a neutral missing-image sleeve.',
    '',
    '| Language | Set | Code | Matched | Total | Missing | Percent |',
    '| --- | --- | --- | ---: | ---: | ---: | ---: |',
    ...cardCoverage.sets.map((r) =>
      row([
        r.lang.toUpperCase(),
        r.name,
        r.code,
        r.matched,
        r.total,
        r.missing,
        r.percent + '%',
      ]),
    ),
    '',
    '## Notes',
    '',
    '- Supplied images are copied byte-for-byte; the game uses `object-fit: contain` so full card borders and proportions are preserved. Foil/shine effects are separate overlays.',
    '- Missing cards render a neutral numbered sleeve with an explicit "Image missing" indicator; no unrelated creature artwork is used.',
    '- Matched images load automatically from `asset-library.json` with no per-card uploads. Re-running the pipeline resumes by skipping identical installed files.',
  );
  return lines.join('\n') + '\n';
}

export async function writeAssetReports(result, reportDir, applyStats = null) {
  const target = path.resolve(reportDir);
  await mkdir(target, { recursive: true });
  const markdown = renderReport(result, applyStats);
  await writeFile(path.join(target, 'coverage-report.md'), markdown);
  const strip = (list) => list.map(({ abs, entry, ...rest }) => rest);
  const summary = {
    generated: result.generated,
    sources: result.sources,
    counts: result.counts,
    cardCoverage: {
      total: result.cardCoverage.total,
      matched: result.cardCoverage.matched,
      missing: result.cardCoverage.missing,
      percent: result.cardCoverage.percent,
      english: result.cardCoverage.byLanguage.en,
      japanese: result.cardCoverage.byLanguage.ja,
      byLanguage: result.cardCoverage.byLanguage,
    },
    packaging: result.packaging,
    issues: {
      duplicates: result.issues.duplicates,
      damaged: strip(result.issues.damaged),
      mismatched: strip(result.issues.mismatched),
      oversized: strip(result.issues.oversized),
      empty: strip(result.issues.empty),
      unmatched: result.records
        .filter((r) => r.status === 'unmatched')
        .map(({ abs, entry, ...rest }) => rest),
    },
    apply: applyStats,
  };
  const jsonPath = path.join(target, 'coverage-report.json');
  await writeFile(jsonPath, JSON.stringify(summary, null, 2) + '\n');
  return {
    directory: target,
    markdown: path.join(target, 'coverage-report.md'),
    json: jsonPath,
  };
}

export async function applyAssetLibrary(result, options = {}) {
  const manifest = structuredClone(result.manifest);
  const targetDir = options.targetDir || gameDir;
  const sharp = await getSharp();
  const stats = { installed: 0, reused: 0, thumbnails: 0, failed: [] };
  const kept = [];
  for (const asset of manifest.assets) {
    const record = result.assetRecords.get(
      assetKey(asset.id, asset.variant || ''),
    );
    if (!record) continue;
    try {
      const destination = path.join(targetDir, asset.file);
      await mkdir(path.dirname(destination), { recursive: true });
      let identical = false;
      if (existsSync(destination)) {
        const existing = await stat(destination);
        if (existing.size === record.size) {
          identical = sha256(await readFile(destination)) === record.hash;
        }
      }
      if (identical) {
        stats.reused++;
      } else {
        const temp = destination + '.tmp';
        if (record.kind === 'zip')
          await writeFile(temp, await readZipEntry(record.abs, record.entry));
        else await copyFile(record.abs, temp);
        await rename(temp, destination);
        stats.installed++;
      }
      const thumb = asset.file.replace(/\.[^.]+$/, '.thumb.webp');
      const thumbPath = path.join(targetDir, thumb);
      if (existsSync(thumbPath)) {
        asset.thumb = thumb;
      } else if (sharp && record.image) {
        try {
          const source =
            record.kind === 'zip'
              ? await readZipEntry(record.abs, record.entry)
              : record.abs;
          await sharp(source)
            .rotate()
            .resize({
              width: 360,
              height: 360,
              fit: 'inside',
              withoutEnlargement: true,
            })
            .webp({ quality: 82 })
            .toFile(thumbPath);
          asset.thumb = thumb;
          stats.thumbnails++;
        } catch {
          // The original image stays usable when a thumbnail cannot be built.
        }
      }
      kept.push(asset);
    } catch (error) {
      stats.failed.push({
        id: asset.id,
        variant: asset.variant || '',
        file: asset.file,
        error: error.message,
      });
    }
  }
  manifest.assets = kept;
  manifest.counts.assets = kept.length;
  manifest.counts.cards = kept.filter((a) => a.kind === 'card').length;
  manifest.counts.packaging = kept.filter((a) => a.kind !== 'card').length;
  manifest.apply = {
    installed: stats.installed,
    reused: stats.reused,
    thumbnails: stats.thumbnails,
    failed: stats.failed.length,
  };
  const manifestPath =
    options.manifestPath || path.join(targetDir, 'asset-library.json');
  await mkdir(path.dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
  return { manifest, manifestPath, stats };
}

function parseArgs(argv) {
  const options = {
    sources: [],
    apply: false,
    report: '',
    manifest: '',
    quiet: false,
    fast: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--apply') options.apply = true;
    else if (arg === '--quiet') options.quiet = true;
    else if (arg === '--fast') options.fast = true;
    else if (arg === '--help') options.help = true;
    else if (arg === '--source') options.sources.push(argv[++i]);
    else if (arg === '--report') options.report = argv[++i];
    else if (arg === '--manifest') options.manifest = argv[++i];
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.apply && !options.sources.length && !defaultSources.length) {
    throw new Error('Choose a photo folder with --source or set BOOSTER_PHOTOS before applying.');
  }
  if (options.help) {
    console.log(
      'Usage: node scripts/boosterMath.assets.mjs [--apply] [--source <dir|file|zip>]... [--report <dir>] [--manifest <file>] [--fast] [--quiet]',
    );
    return;
  }
  const result = await scanAssetLibrary({
    sources: options.sources,
    verify: !options.fast,
  });
  let manifestPath = path.join(gameDir, 'asset-library.json');
  let applyStats = null;
  if (options.apply) {
    const applied = await applyAssetLibrary(result, {
      manifestPath: options.manifest || manifestPath,
    });
    manifestPath = applied.manifestPath;
    applyStats = {
      installed: applied.stats.installed,
      reused: applied.stats.reused,
      thumbnails: applied.stats.thumbnails,
      failed: applied.stats.failed.length,
      failures: applied.stats.failed,
    };
  }
  const reportDir =
    options.report ||
    path.resolve(gameDir, '../../../output/booster-math-assets');
  const reports = await writeAssetReports(result, reportDir, applyStats);
  if (!options.quiet) {
    console.log('Scanned', result.counts.scannedFiles, 'files/entries');
    console.log(
      'Card images matched:',
      result.cardCoverage.matched,
      '(EN ' +
        result.counts.englishCards +
        ', JA ' +
        result.counts.japaneseCards +
        ') of',
      result.cardCoverage.total + '; missing',
      result.cardCoverage.missing,
    );
    console.log(
      'Packaging images:',
      result.counts.packagingPhotos,
      '| products with photos:',
      result.packaging.products.filter((p) => p.photos > 0).length +
        '/' +
        result.packaging.products.length,
    );
    console.log(
      'Issues: duplicates',
      result.counts.duplicates,
      'damaged',
      result.counts.damaged,
      'mismatched',
      result.counts.mismatched,
      'unmatched',
      result.counts.unmatched,
    );
    if (applyStats)
      console.log(
        'Applied: installed',
        applyStats.installed,
        'reused',
        applyStats.reused,
        'thumbnails',
        applyStats.thumbnails,
        'failed',
        applyStats.failed,
      );
    console.log(
      'Manifest:',
      options.apply ? manifestPath : '(not written; use --apply)',
    );
    console.log('Report:', reports.markdown);
  }
}

const invoked =
  process.argv[1] &&
  path.resolve(process.argv[1]).toLowerCase() ===
    fileURLToPath(import.meta.url).toLowerCase();
if (invoked) await main();
