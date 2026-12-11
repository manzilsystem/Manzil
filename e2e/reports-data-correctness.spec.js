const { test, expect } = require('@playwright/test');
const { loadShell, openReportFilters } = require('./helpers');

async function prepare(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل';
        const names = ['أحمد سمير', 'سعيد علي', 'منى حسن', 'خالد يوسف', 'هبة مصطفى', 'عمر فتحي'];
        state.residents = names.map((n, i) => ({ id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }));
        const months = ['يناير 2024', 'فبراير 2024', 'مارس ٢٠٢٤', 'أبريل 2024'];
        state.income = []; let k = 0;
        state.residents.forEach((r, i) => months.forEach((m, j) => { if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150, paymentMethod: j % 2 ? 'cash' : 'instapay' }); }));
        state.expenses = [
            { id: 'e1', month: 'يناير 2024', title: 'كهرباء السلالم', amount: 220, category: 'مرافق', cashAccountCode: 'main' },
            { id: 'e2', month: 'فبراير 2024', title: 'صيانة الأسانسير', amount: 600, category: 'صيانة', cashAccountCode: 'main' },
            { id: 'e3', month: 'مارس ٢٠٢٤', title: 'دهان المدخل', amount: 900, category: 'تطوير', cashAccountCode: 'development' },
            { id: 'e4', month: 'أبريل 2024', title: 'نظافة', amount: 300, category: 'نظافة', cashAccountCode: 'main' }
        ];
        state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'waiver', effectiveMonth: '2024-02-01', amount: 100, reason: 'حالة وفاة' }];
        renderAll();
    });
    await page.evaluate(() => switchTab('reports'));
}


test('accuracy check re-runs after data loads and is honest on an empty building', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof renderAll === 'function');
    await page.evaluate(() => { state.residents = []; state.income = []; state.expenses = []; state.adjustments = []; renderAll(); });
    await expect(page.locator('#reportQualityNote')).toContainText('لسه مفيش حركات');
    await page.evaluate(() => {
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '1', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash', purposeCode: 'subscription', date: '2024-01-05T12:00:00' }];
        renderAll();
    });
    await expect(page.locator('#reportQualityNote')).toContainText('راجعنا');
    await expect(page.locator('#reportQualityNote')).not.toContainText('لسه مفيش حركات');
});

test('period comparison with no data in the previous period says so instead of staying blank', async ({ page }) => {
    await prepare(page);
    await page.evaluate(() => { document.querySelector('#periodReportFrom')?.closest('.report-toolbar')?.classList.add('is-open'); });
    await page.locator('[data-report-nav="period"]').click();
    await openReportFilters(page, '#periodReportFrom');
    await openReportFilters(page, '#periodReportPreset');
    await page.locator('#periodReportPreset').selectOption('custom');
    await openReportFilters(page, '#periodReportFrom');
    await page.locator('#periodReportFrom').selectOption('يناير 2024');
    await openReportFilters(page, '#periodReportTo');
    await page.locator('#periodReportTo').selectOption('فبراير 2024');
    await openReportFilters(page, '#periodReportComparison');
    await page.locator('#periodReportComparison').selectOption('previous');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#periodReportCard button[data-action^="generate"]')?.click();
    });
    const notice = page.locator('#periodReportPreview [data-period-comparison-empty]');
    await expect(notice).toBeVisible({ timeout: 10000 });
    await expect(notice).toContainText('مفيش بيانات');
    // الرسالة لازم تسمّي الفترة اللي ملهاش بيانات، وتقول إنها مش هتقارن — مش أي نص فيه «مفيش بيانات».
    await expect(notice).toContainText('نوفمبر ٢٠٢٣');
    await expect(notice).toContainText('مفيش مقارنة');
});
