const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const fixture = fs.readFileSync(path.join(__dirname, 'zz-fixture.js'), 'utf8');

/** A generated report, ready to print, without pressing any of the app's own print buttons. */
async function openGeneratedReport(page) {
    await page.goto('/index.html');
    await page.waitForFunction(() => typeof renderAll === 'function');
    await page.evaluate(fixture);
    await page.evaluate(() => { switchTab('reports'); renderAll(); });
    await page.waitForTimeout(300);
    await page.evaluate(async () => {
        const month = document.getElementById('reportMonthSelect');
        if (month && month.options.length) month.value = month.options[month.options.length - 1].value;
        await generateLandlordReport();
    });
    await page.waitForTimeout(400);
}

test('a print started from the browser prints the report, not a blank sheet', async ({ page }) => {
    test.setTimeout(120000);
    await openGeneratedReport(page);
    await expect(page.locator('body')).toHaveAttribute('data-report-print', 'landlordReportPrint');
    await page.emulateMedia({ media: 'print' });
    const printed = page.locator('#tab-reports > [data-print-target]');
    await expect(printed).toBeVisible();
    const text = await printed.innerText();
    expect(text).toMatch(/تقرير/);
    expect(text.replace(/\s/g, '').length).toBeGreaterThan(80);
});

test('generating a second report prints the second one', async ({ page }) => {
    test.setTimeout(120000);
    await openGeneratedReport(page);
    await page.evaluate(async () => {
        const from = document.getElementById('expensesReportFrom');
        const to = document.getElementById('expensesReportTo');
        if (from && from.options.length) from.value = from.options[0].value;
        if (to && to.options.length) to.value = to.options[to.options.length - 1].value;
        await generateExpensesReport();
    });
    await page.waitForTimeout(500);
    await expect(page.locator('body')).toHaveAttribute('data-report-print', 'expensesReportCard');
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#tab-reports > [data-print-target]')).toHaveAttribute('id', 'expensesReportCard');
});

test('leaving the reports tab clears it, and an empty screen says there is no report', async ({ page }) => {
    test.setTimeout(120000);
    await openGeneratedReport(page);
    await page.evaluate(() => switchTab('dashboard'));
    await expect(page.locator('body')).not.toHaveAttribute('data-report-print', /.*/);
    await page.emulateMedia({ media: 'print' });
    await expect(page.locator('#printNoReport')).toBeVisible();
});
