const { test, expect } = require('@playwright/test');

test('a report with no data shows why the export button is disabled', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof window.renderAll === 'function', undefined, { timeout: 60000 });
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal')?.classList.add('hidden');
        state.buildingName = 'برج الهدي'; state.managerName = 'محمد عادل';
        state.residents = []; state.income = []; state.expenses = []; state.adjustments = [];
        state.cashAccountBalances = { main: 0, development: 0, emergency: 0 };
        renderAll();
    });
    await page.evaluate(() => window.switchTab('reports'));
    await page.waitForFunction(() => typeof window.reportExportEmptyNoteWire === 'function', undefined, { timeout: 60000 });

    await page.locator('[data-report-nav="expenses"]').first().click();
    await page.waitForTimeout(1000);

    const notes = page.locator('.report-export-empty-note');
    await expect(notes.first()).toHaveText('مفيش بيانات في الشهر ده علشان يتصدّر.');
    // السطر بيقعد جنب أزرار التصدير اللي لسه مقفولة في نفس الصف
    const row = notes.first().locator('xpath=..');
    await expect(row.locator('button[data-action^="export"]:disabled').first()).toHaveCount(1);
});
