import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL('HomePageAPP/', process.env.XIO_TEST_URL || 'http://127.0.0.1:5173/');
const crown = await readFile(new URL('../public/HomePageAPP/Images/PROPS/Headwear/XiOStandardCrown/XiOStandardCrown.glb', import.meta.url));

async function checkFirstSummon(page) {
  await page.setViewportSize({ width: 960, height: 720 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(new URL('index.html', root).href, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => Boolean(window.__homepageMysteryDebug));
  await page.evaluate(() => window.__homepageMysteryDebug.setTotalPointsForTest(100));
  await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('#mystery-hanging-sign-layer')).opacity) > 0.95);
  const box = await page.locator('#mystery-scroll-sign').boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  assert.ok(await page.evaluate(() => window.__homepageMysteryDebug.getMysterySignState().active));
  await page.mouse.move(x, y + 170, { steps: 14 });
  await page.mouse.up();
  await page.waitForFunction(() => window.__homepageMysteryDebug.getMysteryBoxState().phase === 'landed', null, { timeout: 120000 });
  const key = await page.evaluate(() => window.__homepageMysteryDebug.getMysteryBoxState().rewardKey);
  assert.ok(key);
  await page.waitForFunction(() => !document.body.classList.contains('legendary-storm-locked'), null, { timeout: 90000 });
  // The landed box occupies the lower center of the fixed 960 × 720 camera.
  await page.mouse.click(480, 610);
  await page.waitForFunction(() => window.__homepageMysteryDebug.getRevealState().actionsUnlocked);
  assert.equal(await page.evaluate(() => window.__homepageMysteryDebug.getRevealState().propKey), key);
  await page.locator('#prop-preview-equip-btn').click();
  await page.waitForFunction(() => !window.__homepageMysteryDebug.getRevealState().active);
  await page.evaluate(() => window.__homepageMysteryDebug.revealReward('xioStandardCrown'));
  await page.waitForFunction(() => window.__homepageMysteryDebug.getRevealState().actionsUnlocked);
  assert.equal(await page.evaluate(() => window.__homepageMysteryDebug.getRevealState().mode), 'live3d');
}

async function checkStudio(engine, viewport, compact, reducedMotion) {
  const browser = await engine.launch(engine === chromium ? { chromiumSandbox: true } : {});
  try {
    const page = await browser.newPage({ viewport, hasTouch: compact, reducedMotion });
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.goto(new URL('character-creator.html', root).href, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => document.querySelector('#workspace-log').textContent.includes('Creator ready'));
    if (compact) await page.getByRole('button', { name: 'Library', exact: true }).click();
    await page.locator('button.primary-button[data-load-prop="xioStandardCrown"]').click();
    await page.waitForFunction(() => document.querySelector('#prop-key-input').value === 'xioStandardCrown');
    if (compact) await page.getByRole('button', { name: 'Create', exact: true }).click();
    const fit = page.locator('#pos-y-input');
    const fittedY = await fit.inputValue();
    await page.getByLabel('Reuse current fit and wing motion on import').check();
    await page.locator('#glb-upload-input').setInputFiles({ name: 'XiOStandardCrown.glb', mimeType: 'model/gltf-binary', buffer: crown });
    await page.waitForFunction(() => document.querySelector('#prop-label-input').value === 'XiOStandardCrown');
    assert.equal(await page.locator('#prop-key-input').inputValue(), 'xiostandardcrown-2');
    assert.equal(await fit.inputValue(), fittedY);
    await page.getByRole('button', { name: 'Rehearse Reveal' }).click();
    await page.waitForFunction(() => document.querySelector('#workspace-log').textContent.includes('Reveal rehearsal complete'));
    assert.equal(await page.locator('#rehearse-reveal-button').getAttribute('aria-pressed'), 'false');
    assert.equal(await fit.inputValue(), fittedY);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));

    if (!compact) {
      await page.locator('#random-prop-generator-button').click();
      await page.locator('#random-generator-generate-button').click();
      await page.waitForFunction(() => document.querySelector('#random-prop-generator-modal').hidden &&
        document.querySelector('#draft-origin-chip').textContent.trim() === 'Generated stage');
      await page.getByRole('button', { name: 'Rehearse Reveal' }).click();
      await page.waitForFunction(() => document.querySelector('#rehearse-reveal-button').getAttribute('aria-pressed') === 'false');
      await checkFirstSummon(page);
    }
    assert.deepEqual(errors, []);
    console.log(`Passed ${engine.name()} at ${viewport.width} × ${viewport.height}`);
  } finally {
    await browser.close();
  }
}

await checkStudio(chromium, { width: 1440, height: 900 }, false, 'no-preference');
await checkStudio(chromium, { width: 393, height: 852 }, true, 'no-preference');
await checkStudio(webkit, { width: 390, height: 844 }, true, 'reduce');
