import assert from 'node:assert/strict';

const { chromium, webkit, devices } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = new URL(process.env.CLASSROOM_TEST_URL || 'http://127.0.0.1:5173/');

async function openPrintPreview(context, button) {
    const pagePromise = context.waitForEvent('page');
    await button.click();
    const preview = await pagePromise;
    await preview.getByRole('complementary', { name: 'Print options' }).waitFor();
    assert.equal(await preview.evaluate(() => window.opener), null);
    return preview;
}

for (const [engine, options] of [
    [chromium, { viewport: { width: 1440, height: 900 } }],
    [webkit, devices['iPhone 13']],
]) {
    const browser = await engine.launch(engine === chromium ? { chromiumSandbox: true } : {});
    try {
        const context = await browser.newContext(options);
        const page = await context.newPage();
        await page.goto(new URL('auth', root).href);
        await page.getByRole('button', { name: 'Play as Guest' }).click();

        await page.goto(new URL('html-viewer?source=classroom&path=30-addition-worksheet', root).href);
        const frame = page.frameLocator('.worksheet-viewer__iframe');
        const answer = frame.locator('input[type="number"]').first();
        await answer.fill('42');

        for (const button of [
            page.getByRole('button', { name: 'Print', exact: true }),
            frame.getByRole('button', { name: 'Print', exact: true }),
        ]) {
            const preview = await openPrintPreview(context, button);
            assert.equal(await preview.locator('input[type="number"]').first().inputValue(), '42');
            await preview.emulateMedia({ media: 'print' });
            assert.equal(await preview.locator('.worksheet-print-tools').isVisible(), false);
            if (engine === chromium) {
                const pdf = await preview.pdf({ preferCSSPageSize: true, printBackground: true });
                assert.ok(pdf.length > 10000);
            }
            await preview.close();
            assert.equal(await answer.inputValue(), '42');
        }

        await frame.getByRole('button', { name: 'Check Answers' }).click();
        await frame.getByRole('button', { name: 'Uncheck Answers' }).waitFor();
        await frame.getByRole('button', { name: 'Generate New Worksheet' }).click();
        await frame.getByRole('button', { name: 'Check Answers' }).waitFor();
        assert.equal(await answer.inputValue(), '');

        const downloadPromise = page.waitForEvent('download');
        await page.getByRole('button', { name: 'Download', exact: true }).click();
        assert.equal((await downloadPromise).suggestedFilename(), '30-addition-worksheet.html');

        await page.goto(new URL('html-viewer?source=classroom&screen=create', root).href);
        await page.getByRole('button', { name: 'Open Math Worksheet Creator Studio' }).click();
        const studio = page.frameLocator('iframe[title="Math Worksheet Creator Studio"]');
        await studio.locator('#titleInput').fill('Classroom print check');
        await studio.locator('#generateBtn').click();
        await studio.getByPlaceholder('Your Name').first().fill('Example Student');
        await studio.getByRole('button', { name: 'Print Preview' }).click();
        const preview = await openPrintPreview(context, studio.getByRole('button', { name: /Print Now/ }));
        assert.equal(await preview.locator('#paperPreview h2').innerText(), 'Classroom print check');
        assert.equal(await preview.locator('#paperPreview').getByPlaceholder('Your Name').inputValue(), 'Example Student');
        await preview.emulateMedia({ media: 'print' });
        for (const selector of ['#paperPreview', '#paperPreview .worksheet-container']) {
            assert.equal(await preview.locator(selector).evaluate((element) => getComputedStyle(element).transform), 'none');
        }
        if (engine === chromium) {
            const pdf = await preview.pdf({ preferCSSPageSize: true, printBackground: true });
            assert.match(pdf.toString('latin1'), /\/Type \/Pages\s+\/Count 1\b/);
        }
        console.log(engine.name(), 'worksheet toolbar, worksheet button, and Studio print preview passed');
    } finally {
        await browser.close();
    }
}
