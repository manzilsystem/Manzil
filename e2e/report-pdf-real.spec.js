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


// Real html2canvas, no mocks: every report export must produce a file, never "unsupported color function".
for (const [name, gen, exp, btn] of [
    ['annual summary', 'generateAnnualSummaryReport', 'exportAnnualSummaryPdf', 'annualSummaryPdfBtn'],
    ['cashbox forecast', 'generateCashForecastReport', 'exportCashForecastPdf', 'cashForecastPdfBtn'],
    ['collection curve', 'generateCollectionCurveReport', 'exportCollectionCurvePdf', 'collectionCurvePdfBtn']
]) {
    test('real PDF export works for ' + name, async ({ page }) => {
        test.setTimeout(100000);
        await prepare(page);
        const errors = [];
        page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
        await page.evaluate(async fn => { await window[fn](); await new Promise(r => setTimeout(r, 500)); }, gen);
        await page.evaluate(() => { window.__t=[]; const o=window.toast; window.toast=(m,t)=>{window.__t.push(m); return o&&o(m,t)}; });
        console.log('PROPS', JSON.stringify(await page.evaluate(() => { const set={}; document.querySelectorAll('#annualSummaryPreview *, #cashForecastPreview *, #collectionCurvePreview *').forEach(el=>{const cs=getComputedStyle(el); for(const pr of cs){ const v=cs.getPropertyValue(pr); if(v.includes('color(')) set[pr]=(set[pr]||0)+1; }}); return set; })));
        const downloadPromise = page.waitForEvent('download', { timeout: 40000 }).catch(async e => { console.log('DBG', JSON.stringify(await page.evaluate(() => ({t: window.__t, h2p: typeof window.html2pdf}))), errors.join('|').slice(0,400)); throw e; });
        await page.evaluate(fn => { window[fn](); }, exp);
        const download = await downloadPromise;
        const file = await download.path();
        const size = require('node:fs').statSync(file).size;
        console.log('PDFSIZE', name, size);
        expect(size).toBeGreaterThan(5000);
        expect(errors.join('|')).not.toMatch(/unsupported color/);
    });
}
