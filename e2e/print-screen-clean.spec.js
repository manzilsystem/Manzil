const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The paper-only empty state ("مفيش تقرير متولّد") describes a printed sheet. It must never show on the
// screen on any tab or width, and it must still be there when the browser prints without a report.
const WIDTHS = [390, 768, 1440];

async function openApp(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof renderAll === 'function' && typeof switchTab === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal')?.classList.add('hidden');
        document.getElementById('appSplash')?.remove();
        state.buildingName = 'عمارة الاختبار';
        state.managerName = 'مدير الاختبار';
        state.defaultSubscription = 100;
        state.residents = [
            { id: 'r1', name: 'أحمد', apartmentNumber: '1', monthlyAmount: 100, createdAt: '2026-09-01T00:00:00.000Z' },
            { id: 'r2', name: 'منى', apartmentNumber: '2', monthlyAmount: 100, createdAt: '2026-09-01T00:00:00.000Z' },
        ];
        state.income = [];
        state.expenses = [];
        renderAll();
    });
}

for (const width of WIDTHS) {
    test(`the paper-only empty state stays off the screen at ${width}`, async ({ page }) => {
        test.setTimeout(120000);
        await page.setViewportSize({ width, height: 900 });
        await openApp(page);

        const block = page.locator('#printNoReport');
        const phrase = page.getByText('مفيش تقرير متولّد');
        // The app is on screen, so a hidden print block means the block is hidden, not the page.
        await expect(page.locator('#printableArea')).toBeVisible();

        // Home: it used to sit under the last accordion, above the footer.
        await expect(block).toBeHidden();
        await expect(phrase).toBeHidden();

        // Reports: it used to sit above the report header.
        await page.evaluate(() => switchTab('reports'));
        await page.waitForTimeout(200);
        await expect(page.locator('#tab-reports')).toBeVisible();
        await expect(block).toBeHidden();
        await expect(phrase).toBeHidden();

        // Printing without a generated report still explains the blank sheet.
        await page.emulateMedia({ media: 'print' });
        await expect(block).toBeVisible();
        await expect(phrase).toBeVisible();
    });
}
