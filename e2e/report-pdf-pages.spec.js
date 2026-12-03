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




// Every report PDF has exactly as many pages as its content needs: no blank or footer-only trailing page.
const REPORTS = [
    ['period', 'generatePeriodReport', 'exportPeriodReportPdf'],
    ['annual summary', 'generateAnnualSummaryReport', 'exportAnnualSummaryPdf'],
    ['cashbox forecast', 'generateCashForecastReport', 'exportCashForecastPdf'],
    ['collection curve', 'generateCollectionCurveReport', 'exportCollectionCurvePdf'],
    ['cash flow', 'generateCashFlowReport', 'exportCashFlowPdf'],
    ['apartments', 'generateApartmentsReport', 'exportApartmentsPdf'],
    ['payer behavior', 'generatePayerBehaviorReport', 'exportPayerBehaviorPdf'],
    ['expense variance', 'generateExpenseVarianceReport', 'exportExpenseVariancePdf'],
    ['payment methods', 'generatePaymentMethodsReport', 'exportPaymentMethodsPdf'],
    ['owner statements', 'generateOwnerStatementsReport', 'exportOwnerStatementsPdf'],
    ['arrears', 'renderArrearsReport', 'exportArrearsPdf'],
    ['landlord', 'generateLandlordReport', 'exportLandlordReportPdf']
];
for (const paper of ['A4', 'A5']) {
    for (const [name, gen, exp] of REPORTS) {
        test(`no blank PDF page: ${name} on ${paper}`, async ({ page }) => {
            test.setTimeout(110000);
            await prepare(page);
            await page.evaluate(value => localStorage.setItem('manzilPrintPaper', value), paper);
            await page.evaluate(() => {
                const original = window.paginateReportRoot;
                window.__pages = [];
                window.paginateReportRoot = function (root, pagePx) {
                    const count = original(root, pagePx);
                    const top = root.getBoundingClientRect().top;
                    const bottoms = Array.from(root.querySelectorAll('*')).filter(e => !e.hasAttribute('data-pdf-spacer') && e.children.length === 0 && (e.textContent || '').trim())
                        .map(e => e.getBoundingClientRect().bottom - top);
                    window.__pages.push({ count, pagePx, height: root.getBoundingClientRect().height, lastText: Math.max(...bottoms) });
                    return count;
                };
            });
            await page.evaluate(async fn => { await window[fn](); await new Promise(r => setTimeout(r, 500)); }, gen);
            const downloadPromise = page.waitForEvent('download', { timeout: 60000 });
            await page.evaluate(fn => { window[fn](); }, exp);
            const download = await downloadPromise;
            const bytes = require('node:fs').readFileSync(await download.path()).toString('latin1');
            const pdfPages = (bytes.match(/\/Type\s*\/Page[^s]/g) || []).length;
            const info = await page.evaluate(() => window.__pages);
            expect(info.length).toBeGreaterThan(0);
            const m = info[info.length - 1];
            // html2pdf slices ceil(height / page); the last page must hold content, and the count must agree.
            const sliced = Math.ceil(m.height / m.pagePx);
            const needed = Math.ceil(m.lastText / m.pagePx);
            console.log('PAGES', paper, name, JSON.stringify({ pdfPages, sliced, needed, count: m.count, height: Math.round(m.height), pagePx: Math.round(m.pagePx) }));
            expect(m.count).toBe(sliced);
            expect(sliced).toBe(needed);
            expect(pdfPages).toBe(sliced);
        });
    }
}

// Deterministic: padding or a few pixels past a page boundary must not become a blank page.
test('paginateReportRoot never leaves a blank trailing page', async ({ page }) => {
    await prepare(page);
    const result = await page.evaluate(() => {
        const pagePx = 1000;
        function make(contentHeight, padBottom) {
            const root = document.createElement('div');
            root.style.cssText = 'position:absolute;left:0;top:0;width:600px;box-sizing:border-box;padding-bottom:' + padBottom + 'px';
            root.innerHTML = '<p style="margin:0;height:' + contentHeight + 'px">x</p>';
            document.body.appendChild(root);
            const count = paginateReportRoot(root, pagePx);
            const h = root.getBoundingClientRect().height; const out = { count, height: h, sliced: Math.ceil(h / pagePx) };
            root.remove();
            return out;
        }
        return {
            paddingOnly: make(990, 30),
            roundingSliver: make(998, 2),
            realSecondPage: make(1200, 0)
        };
    });
    expect(result.paddingOnly.count).toBe(1);
    expect(result.paddingOnly.sliced).toBe(1);
    expect(result.roundingSliver.count).toBe(1);
    expect(result.roundingSliver.sliced).toBe(1);
    expect(result.realSecondPage.count).toBe(2);
    expect(result.realSecondPage.sliced).toBe(2);
});
