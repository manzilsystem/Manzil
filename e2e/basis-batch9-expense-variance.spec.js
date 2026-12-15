const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const { loadShell } = require('./helpers');
const { freezeClock } = require('./export-parity-collect');

async function seed(page) {
    await loadShell(page, { loadReports: false });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        document.getElementById('appSplash')?.remove();
        state.buildingName = 'عمارة الاختبار';
        state.managerName = 'مدير الاختبار';
        state.defaultSubscription = 150;
        const now = new Date(); const labels = []; const keys = [];
        for (let i = 5; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            labels.push(monthsNames[d.getMonth()] + ' ' + d.getFullYear());
            keys.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-05');
        }
        state.residents = ['أحمد سمير', 'سعيد علي', 'منى حسن'].map((n, i) => ({
            id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150 + i * 10,
            phone: '01012345' + (100 + i), createdAt: new Date(now.getFullYear(), now.getMonth() - 6, 1).toISOString()
        }));
        state.income = []; let k = 0;
        state.residents.forEach((r, i) => labels.forEach((m, j) => {
            if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150 + i * 10, date: keys[j], purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: '' });
        }));
        state.expenses = [];
        labels.forEach((m, j) => ['كهرباء', 'نظافة', 'صيانة'].forEach((c, x) => state.expenses.push({ id: 'e' + j + x, month: m, title: c + ' ' + j, amount: 100 + j * (x ? 10 : 60) * (j === 5 ? 9 : 1), category: c, date: keys[j], cashAccountCode: 'main' })));
        state.adjustments = []; state.cashTransfers = [];
        renderAll();
        switchTab('reports');
    });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30000 });
}

test('expense variance: basis named once on screen and in the PDF header, numbers unchanged', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await freezeClock(page);
    await seed(page);
    await page.locator('[data-report-nav="expenseVariance"]').click();
    await expect(page.locator('#expenseVariancePreview')).toBeVisible();
    await page.evaluate(async () => {
        window.__pdfHtml = null; window.__pdfB64 = null;
        const originalRoot = window.renderReportRootToPdfBlob;
        window.renderReportRootToPdfBlob = function (root) {
            if (root && root.innerHTML) window.__pdfHtml = root.innerHTML;
            return originalRoot.call(this, root);
        };
        const createObjectURL = URL.createObjectURL.bind(URL);
        URL.createObjectURL = function (blob) {
            if (blob && blob.type === 'application/pdf') {
                const reader = new FileReader();
                reader.onload = function () { window.__pdfB64 = String(reader.result).split(',')[1] || ''; };
                reader.readAsDataURL(blob);
            }
            return createObjectURL(blob);
        };
        await window.generateExpenseVarianceReport();
        await new Promise(r => setTimeout(r, 400));
    });
    const screen = await page.evaluate(() => {
        const p = document.getElementById('expenseVariancePreview');
        const header = p.querySelector('.report-preview-header');
        return { headerText: header ? header.innerText : '', basisCount: p.innerHTML.split('الأساس:').length - 1 };
    });
    console.log('SCREEN ' + JSON.stringify(screen));
    expect(screen.basisCount, 'basis once on screen').toBe(1);
    const wiring = await page.evaluate(() => {
        const b = document.getElementById('expenseVariancePdfBtn');
        const a = b.getAttribute('data-action'); b.click(); return a;
    });
    expect(wiring).toBe('exportExpenseVariancePdf');
    await page.waitForFunction(() => typeof window.__pdfB64 === 'string' && window.__pdfB64.length > 0, null, { timeout: 60000 });
    const pdfPath = testInfo.outputPath('variance.pdf');
    fs.writeFileSync(pdfPath, Buffer.from(await page.evaluate(() => window.__pdfB64), 'base64'));
    const pdf = await page.evaluate(() => {
        const d = document.createElement('div');
        d.innerHTML = window.__pdfHtml;
        const ps = d.querySelector('header') ? Array.from(d.querySelector('header').querySelectorAll('p')) : [];
        return { headerText: ps.map(p => p.textContent).join(' || '), basisCount: window.__pdfHtml.split('الأساس:').length - 1, meta: ps.map(p => p.textContent) };
    });
    console.log('PDFHEADER ' + JSON.stringify(pdf));
    expect(pdf.basisCount, 'basis once in the PDF').toBe(1);
    expect(pdf.meta.length).toBe(1);
    expect(pdf.meta[0], 'single separator before the basis').not.toMatch(/•\s*•/);
    expect(pdf.meta[0], 'basis is separated and last').toMatch(/منحرف\s*•\s*الأساس:/);
    const digits = t => (t.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).match(/\d+/g) || []).join(' ');
    expect(digits(pdf.headerText), 'no header number changed').toBe(digits(pdf.meta.join(' ')));
    await page.locator('#expenseVariancePreview').screenshot({ path: testInfo.outputPath('variance-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const phone = await page.evaluate(() => ({
        overflows: document.documentElement.scrollWidth > window.innerWidth + 1,
        headerText: (document.querySelector('#expenseVariancePreview .report-preview-header') || {}).innerText || ''
    }));
    expect(phone.overflows, '390 overflow').toBe(false);
    await page.locator('#expenseVariancePreview .report-preview-header').screenshot({ path: testInfo.outputPath('variance-390-header.png') });
});
