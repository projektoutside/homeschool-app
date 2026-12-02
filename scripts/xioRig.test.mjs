import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { sampleXioReveal, XIO_REVEAL_PROFILES } from '../public/HomePageAPP/fx/legendaryStormThemes.js';
import { advanceXioWingPhases, sampleXioWingPose } from '../public/HomePageAPP/src/runtime/xio-character.js';
import { createRuntimeGlbPropFactory, resolveWingMotionProfiles } from '../public/HomePageAPP/src/runtime/homepage-gltf-props.js';
import { createUniqueHomepagePropKey, normalizeHomepagePropKey } from '../public/HomePageAPP/src/runtime/homepage-live-catalog.js';

test('a new variant receives its own key even when its filename matches a saved prop', () => {
  const saved = [{ key: 'XioStandardCrown' }, { key: 'xiostandardcrown-2' }];
  assert.equal(createUniqueHomepagePropKey('XiOStandardCrown', saved), 'xiostandardcrown-3');
  const long = 'w'.repeat(80);
  const variant = createUniqueHomepagePropKey(long, [{ key: long }]);
  assert.equal(variant, normalizeHomepagePropKey(variant));
  assert.notEqual(variant, long);
});

test('linked wings mirror the same beat and reverse once, independent wings keep their own rate', () => {
  const { master } = resolveWingMotionProfiles({ master: { flapHz: 1 } });
  const clock = { phase: 0, leftPhase: 0, rightPhase: 0 };
  advanceXioWingPhases(clock, master, master, { ...master, flapHz: 2 }, false, 0, 0.25);
  assert.equal(clock.leftPhase, Math.PI / 2);
  assert.equal(clock.rightPhase, Math.PI);
  advanceXioWingPhases(clock, master, master, master, true, 0, 0);
  const frame = { ...clock, amplitude: 1, feather: 0, sweep: 0.1 };
  const left = sampleXioWingPose(master, 'left', frame);
  const right = sampleXioWingPose(master, 'right', frame);
  assert.equal(left.z, -right.z);
  assert.equal(left.y, -right.y);
  assert.equal(left.x, right.x);
  assert.ok(left.z > 0 && sampleXioWingPose({ ...master, direction: 'reverse' }, 'left', frame).z < 0);
});

test('every reveal is continuous at the peak and settles back to the authored size', () => {
  for (const profile of Object.values(XIO_REVEAL_PROFILES)) {
    const at = (seconds) => sampleXioReveal(profile, seconds);
    const peak = profile.introDuration;
    assert.equal(at(0).scale, profile.startScale);
    assert.ok(Math.abs(at(peak).scale - profile.overshootScale) < 1e-8);
    assert.ok(Math.abs(at(peak - 0.00001).scale - at(peak + 0.00001).scale) < 1e-8);
    assert.equal(at(peak + profile.settleDuration + 1).scale, 1);
    assert.equal(sampleXioReveal(profile, 0, true).settleProgress, 1);
  }
});

test('an equipped GLB can retry a failed fetch on the same prop instance', async () => {
  let loads = 0;
  class Loader {
    load(url, ready, progress, fail) {
      loads++;
      queueMicrotask(() => fail(new Error('temporarily offline')));
    }
  }
  class Group {
    userData = {};
    position = { set() {} };
    rotation = { set() {} };
    scale = { set() {} };
    add() {}
  }
  const make = createRuntimeGlbPropFactory({
    THREE: { Group }, GLTFLoader: Loader, slotAnchors: { headWear: { anchor: new Group() } },
    slotKey: 'headWear', label: 'Draft', assetUrl: './draft.glb', attachment: {},
  });
  const prop = make();
  await assert.rejects(prop.userData.ensureEquippedReady(), /temporarily offline/);
  await assert.rejects(prop.userData.ensureEquippedReady(), /temporarily offline/);
  assert.equal(loads, 2);
});

test('file-open Studio is generated from the same rig and controls as hosted Studio', async () => {
  const directory = 'public/HomePageAPP/src/creator';
  const root = fileURLToPath(new URL('..', import.meta.url));
  const result = await build({ absWorkingDir: root, entryPoints: [directory + '/character-creator-app.js'],
    bundle: true, format: 'iife', target: 'es2019', platform: 'browser', write: false });
  const bundled = await readFile(new URL('../' + directory + '/character-creator-standalone.js', import.meta.url), 'utf8');
  assert.ok(bundled.replaceAll('\r\n', '\n') === result.outputFiles[0].text.replaceAll('\r\n', '\n'), 'Run npm run build:xio-studio');
});
