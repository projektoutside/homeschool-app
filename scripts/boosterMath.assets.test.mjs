import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  applyAssetLibrary,
  catalogIndex,
  libraryPath,
  listZipEntries,
  parseImage,
  renderReport,
  readZipEntry,
  scanAssetLibrary,
  writeAssetReports,
} from './boosterMath.assets.mjs';
import { TINY_JPEG, TINY_WEBP, makePng, makeZip } from './boosterMath.fixtures.mjs';

const hash = (buffer) => createHash('sha256').update(buffer).digest('hex');
let sharpAvailable = false;
try {
  await import('sharp');
  sharpAvailable = true;
} catch {
  sharpAvailable = false;
}

test('parses genuine JPEG, PNG and WebP headers and rejects damaged data', () => {
  const png = makePng(12, 16);
  assert.deepEqual(parseImage(png), { format: 'png', width: 12, height: 16 });
  assert.deepEqual(parseImage(TINY_JPEG), {
    format: 'jpeg',
    width: 8,
    height: 10,
  });
  assert.deepEqual(parseImage(TINY_WEBP), {
    format: 'webp',
    width: 8,
    height: 10,
  });
  assert.equal(parseImage(png.subarray(0, 20)), null);
  assert.equal(parseImage(Buffer.from('not an image')), null);
});

test('reports honest zero-coverage when no genuine images are supplied', async () => {
  const empty = await mkdtemp(path.join(tmpdir(), 'booster-empty-'));
  try {
    const result = await scanAssetLibrary({ sources: [empty] });
    assert.equal(result.cardCoverage.total, 34800);
    assert.equal(result.cardCoverage.byLanguage.en.total, 21439);
    assert.equal(result.cardCoverage.byLanguage.ja.total, 13361);
    assert.equal(result.cardCoverage.byLanguage.en.sets, 202);
    assert.equal(result.cardCoverage.byLanguage.ja.sets, 124);
    assert.equal(result.cardCoverage.matched, 0);
    assert.equal(result.cardCoverage.missing, 34800);
    assert.equal(result.cardCoverage.sets.length, 326);
    assert.equal(result.packaging.products.length, 11);
    assert.ok(result.packaging.products.every((p) => p.status === 'placeholder'));
    assert.equal(result.manifest.version, 2);
    assert.equal(result.manifest.assets.length, 0);
    assert.equal(result.manifest.coverage.cards.missing, 34800);
    const report = renderReport(result);
    assert.match(report, /Genuine card images installed \(distinct cards\) \| 0 \|/);
    assert.match(report, /Missing card images \(neutral sleeves shown\) \| 34800 \|/);
    assert.doesNotMatch(report, /Creature illustrations|art\/original/);
  } finally {
    await rm(empty, { recursive: true, force: true });
  }
});

test('matches nested folders, printing variants, packaging designs and ZIP archives', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'booster-assets-'));
  const put = async (rel, bytes) => {
    const target = path.join(root, rel.split('/').join(path.sep));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, bytes);
  };
  const png = (w = 30, h = 42, colour = [200, 60, 40]) => makePng(w, h, colour);
  try {
    const largeCard = png(480, 672, [10, 20, 30]);
    await put('Photos/en/base1/scans/001.png', largeCard);
    await put('Photos/en/Base Set/nested/002.png', png(40, 56, [40, 50, 60]));
    await put('Photos/ja/S12a/deeper/001.png', png(40, 56, [70, 80, 90]));
    const defaultFour = png(30, 42, [100, 10, 10]);
    const holoFour = png(30, 42, [110, 20, 20]);
    const firstFour = png(30, 42, [120, 30, 30]);
    await put('Photos/en/base1/004.png', defaultFour);
    await put('Photos/en/base1/004-holo.png', holoFour);
    await put('Photos/en/base1/004 (1st Edition).png', firstFour);
    await put('Photos/en/base1/006.png', png(30, 42, [130, 40, 40]));
    await put('Photos/en/base1/dupes/006.png', png(30, 42, [140, 50, 50]));
    await put('Photos/en/base1/pack.png', png(30, 42, [150, 60, 60]));
    await put('Photos/en/base1/pack-2.png', png(30, 42, [160, 70, 70]));
    await put('Photos/en/base1/pack-alt.png', png(30, 42, [170, 80, 80]));
    await put('Photos/en/base1/product-trainer.png', png(30, 42, [180, 90, 90]));
    await put(
      'Photos/en/base1/product-trainer-holo.png',
      png(30, 42, [190, 100, 100]),
    );
    await put('Photos/en/base1/sleeves.png', png(30, 42, [200, 110, 110]));
    await put('Photos/en/base1/promo.png', png(30, 42, [210, 120, 120]));
    await put('Photos/en/base1/playmat-holo.png', png(30, 42, [220, 130, 130]));
    await put('Photos/ja/S12a/pack.png', png(30, 42, [230, 140, 140]));
    await put('Packaging/product-ultra.png', png(30, 42, [240, 150, 150]));
    const zipFive = png(30, 42, [11, 22, 33]);
    const zipJaTwo = png(30, 42, [44, 55, 66]);
    const zipPack = png(30, 42, [77, 88, 99]);
    await put(
      'Bulk/cards.zip',
      makeZip([
        { name: 'en/base1/005.png', data: zipFive, method: 0 },
        { name: 'ja/S12a/002.png', data: zipJaTwo, method: 8 },
        { name: 'en/base1/pack-zip.png', data: zipPack, method: 8 },
        { name: 'README.txt', data: Buffer.from('notes') },
      ]),
    );
    await put('Photos/ja/base1/003.png', png(30, 42, [1, 60, 60]));
    await put('Photos/en/base1/999.png', png(30, 42, [2, 70, 70]));
    await put('Photos/en/base1/007.jpg', png(30, 42, [3, 80, 80]));
    await put(
      'Photos/en/base1/008.png',
      png(30, 42, [4, 90, 90]).subarray(0, 16),
    );
    const corrupt = png(120, 160, [5, 100, 100]);
    corrupt.fill(0, 60, 140);
    await put('Photos/en/base1/009.png', corrupt);
    await put('Photos/en/base1/010.png', Buffer.alloc(0));
    await put('Photos/en/base1/unknown.png', png(30, 42, [6, 110, 110]));
    await put('Photos/en/base1/notes.txt', Buffer.from('hello'));
    const result = await scanAssetLibrary({
      sources: [
        path.join(root, 'Photos'),
        path.join(root, 'Packaging'),
        path.join(root, 'Bulk'),
      ],
    });
    const ids = result.assets.map(
      (a) => a.id + (a.variant ? '@' + a.variant : ''),
    );
    assert.deepEqual(ids, [
      'base1-1',
      'base1-2',
      'base1-4',
      'base1-4@1st-edition',
      'base1-4@holo',
      'base1-5',
      'extra:playmat:base1@holo',
      'extra:promo:base1',
      'ja_S12a-001',
      'ja_S12a-002',
      'pack:base1',
      'pack:base1@2',
      'pack:base1@alternate',
      'pack:base1@zip',
      'pack:ja_S12a',
      'product:trainer:base1',
      'product:trainer:base1@holo',
      'product:ultra',
      'sleeve:base1',
    ]);
    assert.equal(result.assets.find((a) => a.id === 'base1-1').file, 'assets/library/cards/en/base1/1.png');
    assert.equal(result.assets.find((a) => a.id === 'base1-4' && a.variant === 'holo').file, 'assets/library/cards/en/base1/4--holo.png');
    assert.equal(result.assets.find((a) => a.id === 'pack:base1' && a.variant === '2').file, 'assets/library/packaging/pack/base1--2.png');
    assert.equal(result.assets.find((a) => a.id === 'ja_S12a-001').number, '001');
    assert.equal(result.assets.find((a) => a.id === 'ja_S12a-001').lang, 'ja');
    assert.equal(result.assets.find((a) => a.id === 'base1-1').name, 'Alakazam');
    assert.equal(result.assets.find((a) => a.id === 'base1-1').width, 480);
    assert.equal(result.cardCoverage.matched, 6);
    assert.equal(result.cardCoverage.missing, 34794);
    assert.equal(result.counts.englishCards, 4);
    assert.equal(result.counts.japaneseCards, 2);
    assert.equal(result.counts.matchedCardFiles, 8);
    assert.equal(result.counts.variantDesigns, 7);
    assert.equal(result.counts.duplicates, 1);
    assert.equal(result.issues.duplicates[0].id, 'base1-6');
    assert.equal(result.counts.empty, 1);
    assert.equal(result.counts.ignored, 2);
    assert.equal(result.counts.unmatched, 1);
    assert.ok(result.counts.mismatched >= 3);
    assert.ok(result.issues.mismatched.some((i) => /conflicts with set/.test(i.reason)));
    assert.ok(result.issues.mismatched.some((i) => /not in set/.test(i.reason)));
    assert.ok(result.issues.mismatched.some((i) => /does not match png data/.test(i.reason)));
    assert.ok(result.counts.damaged >= (sharpAvailable ? 2 : 1));
    if (sharpAvailable)
      assert.ok(result.issues.damaged.some((i) => /could not be decoded/.test(i.reason)));
    const trainer = result.packaging.products.find((p) => p.id === 'trainer');
    const ultra = result.packaging.products.find((p) => p.id === 'ultra');
    assert.equal(trainer.photos, 2);
    assert.equal(trainer.designs, 2);
    assert.equal(trainer.sets, 1);
    assert.equal(trainer.status, 'supplied-photo');
    assert.equal(ultra.photos, 1);
    assert.equal(ultra.sets, 0);
    assert.equal(result.packaging.products.filter((p) => p.photos > 0).length, 2);
    assert.equal(result.packaging.pack.photos, 5);
    assert.equal(result.packaging.pack.designs, 4);
    assert.equal(result.packaging.pack.sets, 2);
    assert.equal(result.packaging.sleeve.photos, 1);
    assert.equal(result.packaging.extras.find((x) => x.slot === 'promo').photos, 1);
    assert.equal(result.packaging.extras.find((x) => x.slot === 'playmat').photos, 1);
    assert.equal(result.packaging.extras.find((x) => x.slot === 'dice').status, 'placeholder');
    assert.equal(result.counts.packagingPhotos, 11);
    const entries = await listZipEntries(path.join(root, 'Bulk', 'cards.zip'));
    assert.equal(entries.length, 4);
    const jaEntry = entries.find((entry) => entry.name === 'ja/S12a/002.png');
    assert.equal(
      hash(await readZipEntry(path.join(root, 'Bulk', 'cards.zip'), jaEntry)),
      hash(zipJaTwo),
    );
    const broken = path.join(root, 'Bulk', 'broken.zip');
    await writeFile(broken, Buffer.from('not a zip archive'));
    await assert.rejects(listZipEntries(broken), /ZIP/);
    assert.equal(
      libraryPath('pack:base1', '.png', '2'),
      'assets/library/packaging/pack/base1--2.png',
    );
    const target = await mkdtemp(path.join(tmpdir(), 'booster-library-'));
    try {
      const first = await applyAssetLibrary(result, {
        targetDir: target,
        manifestPath: path.join(target, 'asset-library.json'),
      });
      assert.equal(first.stats.installed, result.assets.length);
      assert.equal(first.stats.reused, 0);
      assert.equal(first.stats.failed.length, 0);
      assert.equal(
        hash(await readFile(path.join(target, 'assets', 'library', 'cards', 'en', 'base1', '1.png'))),
        hash(largeCard),
      );
      assert.equal(
        hash(await readFile(path.join(target, 'assets', 'library', 'cards', 'en', 'base1', '5.png'))),
        hash(zipFive),
      );
      const manifest = JSON.parse(await readFile(first.manifestPath, 'utf8'));
      assert.equal(manifest.version, 2);
      assert.equal(manifest.assets.length, result.assets.length);
      assert.ok(manifest.assets.some((a) => a.id === 'base1-4' && a.variant === 'holo'));
      if (sharpAvailable)
        assert.ok(manifest.assets.find((a) => a.id === 'base1-1').thumb);
      const second = await applyAssetLibrary(result, {
        targetDir: target,
        manifestPath: path.join(target, 'asset-library.json'),
      });
      assert.equal(second.stats.installed, 0);
      assert.equal(second.stats.reused, result.assets.length);
      await rm(path.join(target, 'assets', 'library', 'cards', 'en', 'base1', '5.png'));
      const resumed = await applyAssetLibrary(result, {
        targetDir: target,
        manifestPath: path.join(target, 'asset-library.json'),
      });
      assert.equal(resumed.stats.installed, 1);
      assert.equal(resumed.stats.reused, result.assets.length - 1);
      assert.ok(
        (await readFile(path.join(target, 'assets', 'library', 'cards', 'en', 'base1', '5.png'))).length > 0,
      );
    } finally {
      await rm(target, {
        recursive: true,
        force: true,
        maxRetries: 8,
        retryDelay: 120,
      });
    }
    const report = renderReport(result, {
      installed: 19,
      reused: 0,
      thumbnails: 0,
      failed: 0,
    });
    assert.match(report, /Genuine card images installed \(distinct cards\) \| 6 \|/);
    assert.match(report, /Missing card images \(neutral sleeves shown\) \| 34794 \|/);
    assert.match(report, /Packaging photographs installed \| 11 \|/);
    assert.match(report, /Products with genuine packaging \| 2 \/ 11 \|/);
    assert.match(report, /Source files still needed/);
    assert.doesNotMatch(report, /Creature illustrations|art\/original/);
    assert.equal((report.match(/^\| (EN|JA) \|/gm) || []).length, 326);
    const reportDir = await mkdtemp(path.join(tmpdir(), 'booster-report-'));
    try {
      const written = await writeAssetReports(result, reportDir);
      const json = JSON.parse(await readFile(written.json, 'utf8'));
      assert.equal(json.cardCoverage.matched, 6);
      assert.equal(json.packaging.pack.designs, 4);
      assert.equal(json.issues.duplicates.length, 1);
    } finally {
      await rm(reportDir, { recursive: true, force: true });
    }
  } finally {
    await rm(root, {
      recursive: true,
      force: true,
      maxRetries: 8,
      retryDelay: 120,
    });
  }
});

test('catalog index covers every listing id used by the importer', () => {
  const byId = catalogIndex();
  assert.equal(byId.size, 34800);
  assert.equal(byId.get('base1-4').name, 'Charizard');
  assert.equal(byId.get('ja_s12a-001').set.lang, 'ja');
});
