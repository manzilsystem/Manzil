const { test, expect } = require('@playwright/test');
const { loadShell, loadReports, openReportFilters } = require('./helpers');

async function prepare(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await loadReports(page);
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


const NO_LATIN = /^[^0-9]*$/;

test('filter chips show Arabic-Indic digits (month, year, horizon)', async ({ page }) => {
    await prepare(page);
    await page.evaluate(() => {
        const set = (id, value) => { const el = document.getElementById(id); if (!el) return; el.value = value; el.dispatchEvent(new Event('change', { bubbles: true })); };
        set('periodReportPreset', 'custom'); set('periodReportFrom', 'يناير 2024'); set('periodReportTo', 'مارس 2024');
        set('cashForecastHorizon', '6');
        const year = document.getElementById('annualSummaryYear'); if (year && year.options.length) set('annualSummaryYear', year.options[0].value);
        renderReportFilterSummaries();
    });
    const chips = await page.evaluate(() => Array.from(document.querySelectorAll('.report-filter-chip')).map(el => el.textContent));
    const joined = chips.join(' | ');
    expect(joined).toContain('من شهر: يناير ٢٠٢٤');
    expect(joined).toContain('أفق التوقع: ٦');
    expect(joined).toMatch(/السنة: [٠-٩]{4}/);
    chips.forEach(text => expect(text).toMatch(NO_LATIN));
});

test('master cash report month column and percent cells show Arabic-Indic digits, exports stay Latin', async ({ page }) => {
    await prepare(page);
    await page.locator('[data-report-nav="cashflow"]').click();
    await page.evaluate(() => { document.getElementById('cashFlowFrom').value = 'يناير 2024'; });
    await page.evaluate(async () => { await generateCashFlowReport(); await new Promise(r => setTimeout(r, 300)); });
    const monthCell = await page.evaluate(() => { const b = Array.from(document.querySelectorAll('#cashFlowPreview .report-block')).find(x => x.textContent.includes('شهرًا بشهر')); return b.querySelector('tbody tr td').textContent; });
    expect(monthCell).toContain('٢٠٢٤');
    expect(monthCell).toMatch(NO_LATIN);
    const csvMonth = await page.evaluate(() => { let rows; window.downloadCsv = (f, r) => { rows = r; }; exportCashFlowCsv(); return JSON.stringify(rows); });
    expect(csvMonth).toContain('2024');
    expect(csvMonth).not.toMatch(/[٠-٩]/);
});

test('percent cells in a report table use Arabic-Indic digits', async ({ page }) => {
    await prepare(page);
    const html = await page.evaluate(() => renderSheetTable(['x', 'y'], [['<td-free>', '<span>29%</span>']], { foot: ['الإجمالي', '100%'] }));
    expect(html).toContain('٢٩٪');
    expect(html).toContain('١٠٠٪');
    expect(html).not.toMatch(/[0-9%]/);
});
