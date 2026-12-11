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

test('arrears report keeps the classification column and prints the filtered period in its title', async ({ page }) => {
    await prepare(page);
    await page.locator('[data-report-nav="arrears"]').click();
    const head = page.locator('#arrearsReportContainer .sheet-table').first().locator('thead th');
    await expect(head).toHaveText(['الشقة', 'التصنيف', 'متأخرة من', 'عليها']);
    const meta = async () => {
        await page.evaluate(() => { window.print = () => {}; printArrearsReport(); });
        const text = await page.locator('#printBuildingMeta').textContent();
        await page.evaluate(() => window.dispatchEvent(new Event('afterprint')));
        return text;
    };
    expect(await meta()).toContain('كل الفترات');
    await openReportFilters(page, '#arrearsFromMonth');
    await openReportFilters(page, '#arrearsFromMonth');
    await page.locator('#arrearsFromMonth').selectOption('2024-02');
    expect(await meta()).toMatch(/^من .*٢٠٢٤|^من .*2024/);
    const toggle = page.locator('#arrearsPanel [data-report-filters-toggle]');
    if (await toggle.isVisible()) await expect(toggle.locator('[data-report-filters-count]')).toHaveText('١');
    await openReportFilters(page, '#arrearsToMonth');
    await page.locator('#arrearsToMonth').selectOption('2024-03');
    expect(await meta()).toMatch(/^من .* إلى /);
    await openReportFilters(page, '#arrearsFromMonth');
    await page.locator('#arrearsFromMonth').selectOption('');
    expect(await meta()).toMatch(/^حتى /);
});

test('cash flow month table shows the movement count, even for a single month', async ({ page }) => {
    await prepare(page);
    await page.locator('[data-report-nav="cashflow"]').click();
    await openReportFilters(page, '#cashFlowFrom');
    await openReportFilters(page, '#cashFlowFrom');
    await page.locator('#cashFlowFrom').selectOption('يناير 2024');
    await openReportFilters(page, '#cashFlowTo');
    await page.locator('#cashFlowTo').selectOption('يناير 2024');
    await page.evaluate(() => {
        // the report card is live now: the «معاينة» button is hidden and the card
        // renders itself, so trigger the same generate action directly
        document.querySelector('#cashFlowPanel button[data-action^="generate"]')?.click();
    });
    const block = page.locator('#cashFlowPreview .report-block', { hasText: 'شهرًا بشهر' });
    await expect(block).toHaveCount(1);
    await expect(block.locator('thead th')).toHaveText(['الشهر', 'دخل', 'خرج', 'صافي الخزنة', 'الحركات']);
});
