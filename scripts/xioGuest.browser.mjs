import assert from 'node:assert/strict';

const { chromium, webkit } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL(process.env.XIO_TEST_URL || 'http://127.0.0.1:5173/');
const items = [
  { category: 'wingSet', key: 'moon-moth-wings' },
  { category: 'headWear', key: 'floating-star-crown' },
];

for (const [engine, viewport] of [[chromium, { width: 960, height: 780 }], [webkit, { width: 393, height: 852 }]]) {
  const browser = await engine.launch(engine === chromium ? { chromiumSandbox: true } : {});
  try {
    const page = await browser.newPage({ viewport, reducedMotion: 'reduce' });
    page.setDefaultTimeout(60000);
    await page.goto(new URL('auth', root).href, { waitUntil: 'domcontentloaded' });
    // Model a returning guest who earned both props and previously wore only the wings.
    await page.evaluate(items => {
      for (const { category, key } of items) {
        localStorage.setItem('lahs.xio.guest-equipment.v1:owned:' + category, JSON.stringify([key]));
      }
      localStorage.setItem('lahs.xio.guest-equipment.v1:equipped:wingSet', JSON.stringify(['moon-moth-wings']));
    }, items);
    await page.getByRole('button', { name: 'Play as Guest' }).click();
    for (const reopening of [false, true]) {
      if (reopening) await page.goto(root.href, { waitUntil: 'domcontentloaded' });
      const game = page.frameLocator('iframe[title="Homepage App"]');
      await game.locator('#inventory-toggle').click();
      for (const { key } of items) {
        const tile = game.locator('.inventory-item[data-prop="' + key + '"]');
        await tile.waitFor({ state: 'visible' });
        const expectedEquipped = reopening || key === 'moon-moth-wings';
        assert.equal(await tile.getAttribute('aria-pressed'), String(expectedEquipped));
        if (!expectedEquipped) {
          await tile.click();
          assert.equal(await tile.getAttribute('aria-pressed'), 'true');
        }
      }
      assert.ok(await game.locator('html').evaluate(el => el.scrollWidth <= window.innerWidth + 1));
    }
    console.log(engine.name(), viewport.width, 'guest inventory, crown equip and both slots after reopening passed');
  } finally {
    await browser.close();
  }
}
