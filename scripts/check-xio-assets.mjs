import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { getBounds, NodeIO, Primitive } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { INVENTORY_CONFIG } from '../public/HomePageAPP/src/inventory/catalog/inventory-config.js';
import { PROP_CATALOG } from '../public/HomePageAPP/src/inventory/catalog/prop-catalog.js';
import { XIO_SLOT_DEFINITIONS } from '../public/HomePageAPP/src/runtime/xio-character.js';

const homepage = fileURLToPath(new URL('../public/HomePageAPP/', import.meta.url));
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const { TRIANGLES, TRIANGLE_STRIP, TRIANGLE_FAN } = Primitive.Mode;

export async function inspectXioGlb(bytes) {
  if (bytes.length < 12 || bytes.readUInt32LE(8) !== bytes.length) {
    throw new Error('Incomplete GLB or incorrect header length.');
  }
  // Parse from memory so an imported model cannot request external resources.
  const data = await io.binaryToJSON(bytes);
  const required = data.json.extensionsRequired ?? [];
  if ((data.json.extensionsUsed ?? []).includes('KHR_draco_mesh_compression') ||
      required.some((name) => ['EXT_meshopt_compression', 'KHR_texture_basisu'].includes(name))) {
    throw new Error('Re-export with uncompressed geometry and embedded PNG, JPEG or WebP textures. The homepage loader has no Draco, Meshopt or KTX2 decoder.');
  }
  const root = (await io.readJSON(data)).getRoot();
  const scene = root.getDefaultScene() ?? root.listScenes()[0];
  if (!scene) throw new Error('The GLB has no scene.');
  let triangles = 0;
  scene.traverse((node) => {
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const positions = primitive.getAttribute('POSITION');
      if (!positions) throw new Error('A mesh is missing its POSITION attribute.');
      const count = primitive.getIndices()?.getCount() ?? positions.getCount();
      const mode = primitive.getMode();
      if (mode === TRIANGLES) triangles += Math.floor(count / 3);
      if (mode === TRIANGLE_FAN || mode === TRIANGLE_STRIP) triangles += Math.max(0, count - 2);
    }
  });
  if (!triangles) throw new Error('The default scene has no mesh triangles to display.');
  const { min, max } = getBounds(scene);
  const size = max.map((value, axis) => value - min[axis]);
  if (!size.every(Number.isFinite) || size.filter((extent) => extent > 0).length < 2) {
    throw new Error('The model has non-finite or collapsed scene bounds.');
  }
  return { bytes: bytes.length, triangles, size, textures: root.listTextures().length, clips: root.listAnimations().length };
}

export async function resolveCatalogAsset(root, relativeUrl) {
  if (!relativeUrl.startsWith('./')) throw new Error('Expected a homepage-relative asset URL.');
  const parts = relativeUrl.slice(2).split('/').map(decodeURIComponent);
  let directory = root;
  for (const name of parts) {
    if (!name || name === '.' || name === '..' || /[\\/]/.test(name) || !(await readdir(directory)).includes(name)) {
      throw new Error(`Missing or incorrectly capitalized path in ${relativeUrl} at "${name}".`);
    }
    directory = path.join(directory, name);
  }
  return directory;
}

function describe(label, model) {
  const dimensions = model.size.map((value) => Number(value.toPrecision(4))).join(' × ');
  return `${label} | ${(model.bytes / 1048576).toFixed(2)} MiB | ${model.triangles} triangles | ${dimensions} scene units | ${model.textures} textures | ${model.clips} clips`;
}

async function inspectFile(filename) {
  try {
    return await inspectXioGlb(await readFile(filename));
  } catch (error) {
    throw new Error(`${filename}: ${error.message}`, { cause: error });
  }
}

async function checkCatalog() {
  const keys = new Set();
  const models = new Map();
  for (const entry of PROP_CATALOG) {
    const category = INVENTORY_CONFIG.categories.find(({ key }) => key === entry.category);
    const slot = XIO_SLOT_DEFINITIONS[category?.slotKey];
    if (!entry.key || keys.has(entry.key)) throw new Error(`Missing or repeated prop key "${entry.key}".`);
    keys.add(entry.key);
    if (!slot) throw new Error(`${entry.key} has no matching inventory slot.`);
    if (!entry.assetUrl) continue;
    if (!models.has(entry.assetUrl)) {
      const filename = await resolveCatalogAsset(homepage, entry.assetUrl);
      models.set(entry.assetUrl, await inspectFile(filename));
    }
    console.log(describe(entry.key, models.get(entry.assetUrl)));
  }
  console.log(`Checked ${keys.size} built-in prop entries and ${models.size} distinct GLBs.`);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const files = process.argv.slice(2);
    if (files.length === 0) await checkCatalog();
    for (const file of files) console.log(describe(file, await inspectFile(file)));
  } catch (error) {
    console.error(`Xio asset check failed: ${error.message}`);
    process.exitCode = 1;
  }
}
