const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { loadShell } = require('./helpers');
const { freezeClock } = require('./export-parity-collect');

// الدفعة ٧: تقرير أداء الشقق. الأساس «استحقاق ومديونية» باسمه وشرحه في رأس الشاشة ورأس الـPDF،
// والأرقام زي ما هي. البيانات وهمية والتصدير من الزرار الحقيقي.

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
        for (let i = 2; i >= 0; i--) {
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
            if ((i + j) % 4 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150 + i * 10, date: keys[j], purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: '' });
        }));
        state.expenses = labels.map((m, j) => ({ id: 'e' + j, month: m, title: 'كهرباء ' + j, amount: 120 + j * 10, category: 'كهرباء', date: keys[j], cashAccountCode: 'main' }));
        state.cashTransfers = [];
        state.adjustments = [];
        renderAll();
        switchTab('reports');
    });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30000 });
}

test('apartments: basis named once on screen and in the PDF header, numbers unchanged', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await freezeClock(page);
    await seed(page);

    await page.locator('[data-report-nav="apartments"]').click();
    await expect(page.locator('#apartmentsReportPreview')).toBeVisible();
    await page.evaluate(async () => {
        window.__pdfHtml = null; window.__pdfB64 = null;
        const original = window.downloadStatementPdf;
        window.downloadStatementPdf = function (html, ...rest) { window.__pdfHtml = html; return original.call(this, html, ...rest); };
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
        await window.generateApartmentsReport();
        await new Promise(r => setTimeout(r, 400));
    });

    const screen = await page.evaluate(() => {
        const p = document.getElementById('apartmentsReportPreview');
        const header = p.querySelector('.report-preview-header');
        return { headerText: header ? header.innerText : '', basisCount: p.innerHTML.split('الأساس:').length - 1 };
    });
    expect(screen.headerText, 'screen names the basis').toContain('الأساس: استحقاق ومديونية');
    expect(screen.headerText, 'screen explains it').toContain('يقيس المستحق والمسدّد من الاشتراكات لكل شقة');
    expect(screen.basisCount, 'basis once on screen').toBe(1);

    const wiring = await page.evaluate(() => {
        const b = document.getElementById('apartmentsPdfBtn');
        const action = b.getAttribute('data-action');
        b.click();
        return action;
    });
    expect(wiring).toBe('exportApartmentsPdf');
    await page.waitForFunction(() => typeof window.__pdfB64 === 'string' && window.__pdfB64.length > 0, null, { timeout: 60000 });
    const pdfPath = testInfo.outputPath('apartments.pdf');
    fs.writeFileSync(pdfPath, Buffer.from(await page.evaluate(() => window.__pdfB64), 'base64'));

    const pdf = await page.evaluate(() => {
        const d = document.createElement('div');
        d.innerHTML = window.__pdfHtml;
        const h = d.querySelector('header');
        return { html: window.__pdfHtml, headerText: h ? h.textContent : '' };
    });
    expect(pdf.html, 'PDF names the basis').toContain('الأساس: استحقاق ومديونية');
    expect(pdf.html.split('الأساس: استحقاق ومديونية').length - 1, 'basis once in the PDF').toBe(1);
    expect(pdf.headerText, 'basis separated from the range').toMatch(/•\s*الأساس:/);
    expect(pdf.headerText, 'no year glued to a following number').not.toMatch(/20\d\d\d/);

    // رأس الـPDF بيحمل المدى بس (زي قبل الباتش)، والشاشة بتحمل المدى + عدد الشقق والشهور والنسبة.
    // فبنثبت إن أرقام رأس الـPDF موجودة زي ما هي جوه أرقام رأس الشاشة، وإن مفيش رقم زاد أو نقص.
    const digitsOnly = (t) => t.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^0-9]/g, ' ').replace(/\s+/g, ' ').trim();
    const pdfDigits = digitsOnly(pdf.headerText);
    const screenDigits = digitsOnly(screen.headerText);
    expect(pdfDigits.length, 'the PDF header keeps the range numbers').toBeGreaterThan(0);
    expect(screenDigits, 'the PDF range numbers are unchanged on screen').toContain(pdfDigits);

    const info = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
    expect(Number((info.match(/^Pages:\s+(\d+)/m) || [])[1] || 0)).toBeGreaterThan(0);
    const images = execFileSync('pdfimages', ['-list', pdfPath], { encoding: 'utf8' });
    const heights = images.split('\n').filter(l => /^\s*\d+\s+\d+\s+image/.test(l)).map(l => Number(l.trim().split(/\s+/)[3]));
    expect(Math.max(...heights), 'the exported sheet rendered empty').toBeGreaterThan(500);

    await page.locator('#apartmentsReportPreview').screenshot({ path: testInfo.outputPath('apartments-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const phone = await page.evaluate(() => ({
        overflows: document.documentElement.scrollWidth > window.innerWidth + 1,
        headerText: (document.querySelector('#apartmentsReportPreview .report-preview-header') || {}).innerText || ''
    }));
    expect(phone.overflows, '390 overflow').toBe(false);
    expect(phone.headerText, '390 header names the basis').toContain('الأساس: استحقاق ومديونية');
    await page.locator('#apartmentsReportPreview .report-preview-header').screenshot({ path: testInfo.outputPath('apartments-390-header.png') });
    console.log('BATCH7 ' + JSON.stringify({ action: wiring, screen: screen.headerText, pdf: pdf.headerText }));
});
