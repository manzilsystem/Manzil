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



// A5: reports with 7 or more columns print on a landscape sheet, narrower ones stay portrait. A4 is always portrait.
for (const [name, paper, gen, exp, size] of [
    ['annual summary (9 columns)', 'A5', 'generateAnnualSummaryReport', 'exportAnnualSummaryPdf', { w: 595, h: 420 }],
    ['cashbox forecast (6 columns)', 'A5', 'generateCashForecastReport', 'exportCashForecastPdf', { w: 420, h: 595 }],
    ['annual summary on A4', 'A4', 'generateAnnualSummaryReport', 'exportAnnualSummaryPdf', { w: 595, h: 842 }]
]) {
    test('PDF page orientation: ' + name, async ({ page }) => {
        test.setTimeout(110000);
        await prepare(page);
        await page.evaluate(value => localStorage.setItem('manzilPrintPaper', value), paper);
        await page.evaluate(async fn => { await window[fn](); await new Promise(r => setTimeout(r, 500)); }, gen);
        const downloadPromise = page.waitForEvent('download', { timeout: 60000 });
        await page.evaluate(fn => { window[fn](); }, exp);
        const download = await downloadPromise;
        const file = await download.path();
        // The page size is read straight from the PDF bytes (/MediaBox), so CI needs no PDF tool.
        const bytes = require('node:fs').readFileSync(file).toString('latin1');
        const boxes = [...bytes.matchAll(/\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/g)];
        expect(boxes.length).toBeGreaterThan(0);
        const match = boxes[0];
        expect(Math.round(Number(match[1]))).toBe(size.w);
        expect(Math.round(Number(match[2]))).toBe(size.h);
        if (process.env.KEEP_PDF) require('node:fs').copyFileSync(file, process.env.KEEP_PDF + '-' + paper + '-' + gen + '.pdf');
    });
}

// The answer tiles of an A5 landscape sheet: every label is fully visible inside its cell.
test('A5 landscape annual summary: no header cell clips its label', async ({ page }) => {
    test.setTimeout(100000);
    await prepare(page);
    await page.evaluate(value => localStorage.setItem('manzilPrintPaper', value), 'A5');
    const result = await page.evaluate(async () => {
        await window.generateAnnualSummaryReport();
        const html = window.renderAnnualSummaryPdfHtml(window.getSelectedAnnualSummarySnapshot());
        const root = document.createElement('section');
        root.dir = 'rtl';
        applyReportExportSheet(root, html);
        root.innerHTML = html;
        mountReportExportRoot(root);
        const cells = [...root.querySelectorAll('th')];
        const clipped = cells.filter(cell => cell.scrollWidth > cell.clientWidth + 1).map(cell => cell.textContent);
        const tile = cells.find(cell => /اشتراكات/.test(cell.textContent) && cell.closest('table').style.tableLayout === 'fixed');
        const out = { clipped, landscape: root.dataset.reportLandscape, tileText: tile ? tile.textContent : '', lines: tile ? tile.querySelectorAll('br').length : -1, fontSize: tile ? getComputedStyle(tile).fontSize : '' };
        removeReportExportRoot(root);
        return out;
    });
    expect(result.landscape).toBe('1');
    expect(result.clipped).toEqual([]);
    expect(result.tileText).toContain('اشتراكات');
    expect(result.fontSize).toBe('9.5px');
});
