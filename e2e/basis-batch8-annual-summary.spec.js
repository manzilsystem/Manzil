const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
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
        state.residents = ['أحمد سمير', 'سعيد علي', 'منى حسن'].map((n, i) => ({
            id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150 + i * 10,
            phone: '01012345' + (100 + i), createdAt: '2024-01-01T00:00:00.000Z'
        }));
        const mk = (y, m) => monthsNames[m] + ' ' + y;
        const key = (y, m, d) => y + '-' + String(m + 1).padStart(2, '0') + '-' + d;
        state.income = []; state.expenses = []; let k = 0;
        const months2026 = Array.from({ length: 10 }, (_, i) => i + 1);
        const months2025 = Array.from({ length: 12 }, (_, i) => i);
        months2025.forEach(m => state.residents.forEach((r, i) => {
            state.income.push({ id: 'p' + (k++), residentId: r.id, month: mk(2025, m), amount: 150 + i * 10, date: key(2025, m, '05'), purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: '' });
        }));
        months2026.forEach(m => state.residents.forEach((r, i) => {
            if ((m + i) % 3 === 0) return;
            state.income.push({ id: 'i' + (k++), residentId: r.id, month: mk(2026, m), amount: 150 + i * 10, date: key(2026, m, '05'), purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: '' });
        }));
        months2026.forEach((m, j) => state.expenses.push({ id: 'e' + j, month: mk(2026, m), title: 'كهرباء ' + j, amount: 120 + j * 10, category: 'كهرباء', date: key(2026, m, '05'), cashAccountCode: 'main' }));
        state.cashTransfers = []; state.adjustments = [];
        renderAll();
        switchTab('reports');
    });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30000 });
}

test('annual summary: basis named once on screen and in the PDF header, numbers unchanged', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await freezeClock(page);
    await seed(page);

    await page.locator('[data-report-nav="annualSummary"]').click();
    await expect(page.locator('#annualSummaryPanel')).toBeVisible();
    await page.evaluate(() => {
        const sel = document.getElementById('annualSummaryYear');
        sel.value = '2026';
        sel.dispatchEvent(new Event('change', { bubbles: true }));
    });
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
        await window.generateAnnualSummaryReport();
        await new Promise(r => setTimeout(r, 400));
    });

    const screen = await page.evaluate(() => {
        const p = document.getElementById('annualSummaryPreview');
        const header = p.querySelector('.report-preview-header');
        return { headerText: header ? header.innerText : '', basisCount: p.innerHTML.split('الأساس:').length - 1 };
    });
    console.log('SCREEN ' + JSON.stringify(screen));
    expect(screen.basisCount, 'basis once on screen').toBe(1);
    expect(screen.headerText).toContain('الأساس:');

    const wiring = await page.evaluate(() => {
        const b = document.getElementById('annualSummaryPdfBtn');
        const action = b.getAttribute('data-action');
        b.click();
        return action;
    });
    expect(wiring).toBe('exportAnnualSummaryPdf');
    await page.waitForFunction(() => typeof window.__pdfB64 === 'string' && window.__pdfB64.length > 0, null, { timeout: 60000 });
    const pdfPath = testInfo.outputPath('annual.pdf');
    fs.writeFileSync(pdfPath, Buffer.from(await page.evaluate(() => window.__pdfB64), 'base64'));

    const pdf = await page.evaluate(() => {
        const d = document.createElement('div');
        d.innerHTML = window.__pdfHtml;
        const h = d.querySelector('header');
        const ps = h ? Array.from(h.querySelectorAll('p')) : [];
        return {
            headerText: h ? h.textContent : '',
            basisCount: window.__pdfHtml.split('الأساس:').length - 1,
            metaCount: ps.length,
            metaLines: ps.map(m => m.textContent.trim())
        };
    });
    console.log('PDFHEADER ' + JSON.stringify(pdf));

    expect(pdf.basisCount, 'basis once in the PDF').toBe(1);
    expect(pdf.metaCount, 'PDF header has the meta line and the basis line as separate paragraphs').toBe(2);
    expect(pdf.metaLines[1], 'the basis is the last paragraph').toMatch(/^الأساس:/);
    expect(pdf.metaLines[0], 'the meta line does not carry the basis text').not.toContain('الأساس: استحقاق');
    expect(pdf.headerText, 'no year glued to a following number').not.toMatch(/20\d\d\d/);

    const digitsOnly = (t) => t.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^0-9]/g, ' ').replace(/\s+/g, ' ').trim();
    expect(digitsOnly(screen.headerText), 'PDF numbers are unchanged on screen').toContain(digitsOnly(pdf.headerText));

    const info = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
    expect(Number((info.match(/^Pages:\s+(\d+)/m) || [])[1] || 0)).toBeGreaterThan(0);

    await page.locator('#annualSummaryPreview').screenshot({ path: testInfo.outputPath('annual-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const phone = await page.evaluate(() => ({
        overflows: document.documentElement.scrollWidth > window.innerWidth + 1,
        headerText: (document.querySelector('#annualSummaryPreview .report-preview-header') || {}).innerText || ''
    }));
    expect(phone.overflows, '390 overflow').toBe(false);
    expect(phone.headerText, '390 header names the basis').toContain('الأساس:');
    await page.locator('#annualSummaryPreview .report-preview-header').screenshot({ path: testInfo.outputPath('annual-390-header.png') });
});
