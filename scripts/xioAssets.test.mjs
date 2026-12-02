import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { inspectXioGlb, resolveCatalogAsset } from './check-xio-assets.mjs';

const homepage = fileURLToPath(new URL('../public/HomePageAPP/', import.meta.url));
const crown = './Images/PROPS/Headwear/XiOStandardCrown/XiOStandardCrown.glb';

function jsonOnlyGlb(fields) {
  const json = JSON.stringify({ asset: { version: '2.0' }, ...fields });
  const length = Math.ceil(Buffer.byteLength(json) / 4) * 4;
  const bytes = Buffer.alloc(20 + length, 0x20);
  bytes.write('glTF');
  bytes.writeUInt32LE(2, 4);
  bytes.writeUInt32LE(bytes.length, 8);
  bytes.writeUInt32LE(length, 12);
  bytes.write('JSON', 16);
  bytes.write(json, 20);
  return bytes;
}

test('measures the shipped crown and rejects truncated candidate files', async () => {
  const bytes = await readFile(await resolveCatalogAsset(homepage, crown));
  const model = await inspectXioGlb(bytes);
  assert.equal(model.bytes, bytes.length);
  assert.ok(model.triangles > 0 && model.size.every((axis) => axis > 0));
  await assert.rejects(inspectXioGlb(bytes.subarray(0, -1)), /header length/);
});

test('finds Pages path errors even on case-insensitive filesystems', async () => {
  await assert.rejects(resolveCatalogAsset(homepage, crown.replace('Headwear', 'headwear')), /capitalized/);
  await assert.rejects(resolveCatalogAsset(homepage, './%2e%2e/index.html'), /path/);
});

test('rejects empty scenes, external files and required runtime decoders', async () => {
  await assert.rejects(inspectXioGlb(jsonOnlyGlb({ scenes: [{}] })), /no mesh triangles/);
  await assert.rejects(inspectXioGlb(jsonOnlyGlb({ images: [{ uri: 'missing.png' }] })), /external images/);
  await assert.rejects(inspectXioGlb(jsonOnlyGlb({
    extensionsUsed: ['KHR_draco_mesh_compression'],
    extensionsRequired: ['KHR_draco_mesh_compression'],
  })), /decoder/);
});
