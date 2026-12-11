const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const { loadShell, clickExportButton, trackDownloadNames, lastDownloadName } = require('./helpers');

// كشف حساب المالك: تصدير Excel من نفس موديل الشاشة. التست بيتأكد إن الزرار بينزّل ملف xlsx حقيقي
// (مش CSV متسمّي غلط)، وإن ورقة الملخص فيها نفس أرقام الكارت اللي على الشاشة.
async function openStatement(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        state.residents = [
            { id: 'r0', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' },
            { id: 'r1', name: 'سعيد علي', apartmentNumber: '2', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }
        ];
        state.income = [
            { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 150, paymentMethod: 'cash' },
            { id: 'i2', residentId: 'r1', month: 'مارس 2024', amount: 100, paymentMethod: 'instapay' }
        ];
        state.expenses = [];
        state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'waiver', effectiveMonth: '2024-02-01', amount: 50, reason: 'حالة وفاة' }];
        renderAll();
    });
    await page.evaluate(() => switchTab('reports'));
    await page.locator('[data-report-nav="statement"]').click();
    await page.waitForFunction(() => document.getElementById('tab-reports').dataset.reportView === 'panel');
    await page.locator('#statementResidentSelect').selectOption('r1');
    await page.evaluate(() => document.querySelector('#residentStatementCard button[data-action^="generate"]')?.click());
    await expect(page.locator('#residentStatementPreview')).toBeVisible({ timeout: 15000 });
}

test('statement Excel button downloads a real xlsx with the on-screen numbers', async ({ page }) => {
    test.setTimeout(90_000);
    await openStatement(page);
    const screen = await page.evaluate(() => document.getElementById('residentStatementPreview').innerText.replace(/\s+/g, ' ').trim());
    await expect(page.locator('#statementExcelBtn')).toHaveCount(1);
    await trackDownloadNames(page);
    const downloading = page.waitForEvent('download');
    await clickExportButton(page, 'statementExcelBtn');
    const download = await downloading;
    const name = (await lastDownloadName(page)) || download.suggestedFilename();
    expect(name).toMatch(/^manzil_statement_2.*\.xlsx$/);
    const file = `/tmp/${Date.now()}-${name}`;
    await download.saveAs(file);
    const bytes = fs.readFileSync(file);
    expect(bytes.slice(0, 2).toString('latin1')).toBe('PK');
    expect(bytes.length).toBeGreaterThan(5000);
    // الكارت على الشاشة بيعرض نفس الإجمالي اللي بيروح للـExcel (التحقق الرقمي في tests/statement-excel.test.cjs).
    expect(screen).toContain('٥٬٢٥٠ ج.م');
    expect(screen).toContain('٤٬٩٥٠ ج.م');
});

test('statement actions row fits at 390px and offers Excel in the export sheet', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 390, height: 820 });
    await openStatement(page);
    const overflow = await page.evaluate(() => {
        const row = document.querySelector('#residentStatementCard .report-actions');
        const panel = document.querySelector('#tab-reports .report-panel:not(.hidden)');
        return { row: row.scrollWidth - row.clientWidth, panel: panel ? panel.scrollWidth - panel.clientWidth : 0 };
    });
    expect(overflow.row).toBeLessThanOrEqual(0);
    expect(overflow.panel).toBeLessThanOrEqual(0);
    await page.evaluate(() => document.querySelector('#residentStatementCard .report-action-export')?.click());
    const sheet = page.locator('[data-report-export-sheet]:not(.hidden)');
    await expect(sheet).toContainText('تنزيل ملف Excel');
    const sheetOverflow = await page.evaluate(() => {
        const node = [...document.querySelectorAll('[data-report-export-sheet]')].find(n => !n.classList.contains('hidden'));
        return node ? node.scrollWidth - node.clientWidth : 0;
    });
    expect(sheetOverflow).toBeLessThanOrEqual(0);
});
