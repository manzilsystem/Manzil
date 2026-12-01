const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');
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



// The PDF and image sheets are paper pages: light palette, every column, every row, no screen layout classes.
for (const [name, gen, html, tables] of [
    ['annual summary', 'generateAnnualSummaryReport', 'renderAnnualSummaryPdfHtml', { cols: 9, rows: 12 }],
    ['cashbox forecast', 'generateCashForecastReport', 'renderCashForecastPdfHtml', { cols: 6, rows: 3 }],
    ['collection curve', 'generateCollectionCurveReport', 'renderCollectionCurvePdfHtml', { cols: 8, rows: 6 }]
]) {
    test('paper sheet for ' + name, async ({ page }) => {
        test.setTimeout(100000);
        await prepare(page);
        const info = await page.evaluate(async ([g, h]) => {
            await window[g]();
            const report = window.getSelectedAnnualSummarySnapshot && g === 'generateAnnualSummaryReport' ? window.getSelectedAnnualSummarySnapshot()
                : g === 'generateCashForecastReport' ? window.getSelectedCashForecastSnapshot()
                : window.getSelectedCollectionCurveSnapshot();
            const root = document.createElement('div');
            root.innerHTML = window[h](report);
            const firstTable = [...root.querySelectorAll('table')].find(t => t.querySelectorAll('thead th').length >= 6 && t.querySelectorAll('tbody tr').length >= 3) || null;
            return {
                screenClasses: root.querySelectorAll('[class*="report-"], [class*="sheet-"], details, button, canvas').length,
                tables: root.querySelectorAll('table').length,
                cols: firstTable ? firstTable.querySelectorAll('thead th').length : 0,
                rows: firstTable ? firstTable.querySelectorAll('tbody tr').length : 0,
                hasFoot: Boolean(root.querySelector('tfoot')),
                hasNotes: /ملاحظات الحساب/.test(root.textContent || '')
            };
        }, [gen, html]);
        expect(info.screenClasses).toBe(0);
        expect(info.tables).toBeGreaterThanOrEqual(2);
        expect(info.cols).toBeGreaterThanOrEqual(tables.cols);
        expect(info.rows).toBeGreaterThanOrEqual(tables.rows);
        expect(info.hasNotes).toBe(true);
    });
}
