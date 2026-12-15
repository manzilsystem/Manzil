const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { loadShell } = require('./helpers');
const { freezeClock } = require('./export-parity-collect');

// الدفعة ٣: تقرير المتأخرات. الأساس «استحقاق ومديونية» باسمه وشرحه في رأس الشاشة ورأس الـPDF،
// وعناصر الميتا في الـPDF مفصولة بمسافة، والأرقام زي ما هي. البيانات وهمية والتصدير من الزرار نفسه.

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
        state.residents = ['أحمد سمير', 'سعيد علي', 'منى حسن', 'خالد يوسف', 'هبة مصطفى'].map((n, i) => ({
            id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150 + i * 10,
            phone: '01012345' + (100 + i), createdAt: new Date(now.getFullYear(), now.getMonth() - 6, 1).toISOString()
        }));
        state.income = []; let k = 0;
        state.residents.forEach((r, i) => labels.forEach((m, j) => {
            if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150 + i * 10 - (j % 2 ? 25 : 0), date: keys[j], purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: ['cash', 'bank_transfer', 'instapay'][j % 3], notes: '' });
        }));
        state.expenses = [];
        labels.forEach((m, j) => ['كهرباء', 'نظافة', 'صيانة'].forEach((c, x) => state.expenses.push({ id: 'e' + j + x, month: m, title: c + ' ' + j, amount: 100 + j * (x ? 10 : 60) * (j == 5 ? 9 : 1), category: c, date: keys[j], cashAccountCode: 'main' })));
        state.cashTransfers = [];
        state.adjustments = [];
        renderAll();
        switchTab('reports');
    });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30000 });
}

test('arrears: basis named once on screen and in the PDF header, meta separated, numbers unchanged', async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await freezeClock(page);
    await seed(page);

    await page.locator('[data-report-nav="arrears"]').click();
    await expect(page.locator('#arrearsPanel')).toBeVisible();
    await page.evaluate(async () => {
        window.__pdfHtml = null; window.__pdfB64 = null;
        const original = window.downloadStatementPdf;
        window.downloadStatementPdf = function (html, ...rest) { window.__pdfHtml = html; return original.call(this, html, ...rest); };
        const createObjectURL = URL.createObjectURL.bind(URL);
        URL.createObjectURL = function (blob) {
            if (blob && blob.type === 'application/pdf') {
                const reader = new FileReader();
                reader.onload = function () { window.__pdfB64 = String(reader.result).split(',')[1] || ''; };
                reader.readAsDataURL(blob);
            }
            return createObjectURL(blob);
        };
        if (typeof window.renderArrearsReport === 'function') await window.renderArrearsReport();
        await new Promise(r => setTimeout(r, 300));
    });

    const screen = await page.evaluate(() => {
        const p = document.getElementById('arrearsPanel');
        const header = p.querySelector('.report-preview-header');
        return { headerText: header ? header.innerText : '', basisCount: p.innerHTML.split('الأساس:').length - 1 };
    });
    expect(screen.headerText, 'screen names the basis').toContain('الأساس: استحقاق ومديونية');
    expect(screen.headerText, 'screen explains it').toContain('يقيس المتأخرات من الاشتراكات المستحقة، مش النقدية');
    expect(screen.basisCount, 'basis once on screen').toBe(1);

    const wiring = await page.evaluate(() => {
        const b = document.getElementById('arrearsPdfBtn');
        const action = b.getAttribute('data-action');
        b.click();
        return action;
    });
    expect(wiring).toBe('exportArrearsPdf');
    await page.waitForFunction(() => typeof window.__pdfB64 === 'string' && window.__pdfB64.length > 0, null, { timeout: 60000 });
    const pdfPath = testInfo.outputPath('arrears.pdf');
    fs.writeFileSync(pdfPath, Buffer.from(await page.evaluate(() => window.__pdfB64), 'base64'));

    const pdf = await page.evaluate(() => {
        const d = document.createElement('div');
        d.innerHTML = window.__pdfHtml;
        const h = d.querySelector('header');
        return { html: window.__pdfHtml, headerText: h ? h.textContent : '' };
    });
    expect(pdf.html, 'PDF names the basis').toContain('الأساس: استحقاق ومديونية');
    expect(pdf.html, 'PDF explains it').toContain('يقيس المتأخرات من الاشتراكات المستحقة، مش النقدية');
    expect(pdf.html.split('الأساس: استحقاق ومديونية').length - 1, 'basis once in the PDF').toBe(1);
    // عناصر الميتا مفصولة: مفيش سنة ملزوقة في رقم ولا كلمة ملزوقة في رقم.

    const screenDigits = screen.headerText;
    const digitsOnly = (t) => t.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^0-9]/g, ' ').replace(/\s+/g, ' ').trim();
    expect(digitsOnly(pdf.headerText), 'header numbers unchanged').toEqual(digitsOnly(screenDigits));

    // رأس بفترة فيها سنين: نفس دالة الـPDF، من غير الزرار، عشان نتأكد إن الفاصل موجود ومفيش التصاق.
    const filtered = await page.evaluate(() => {
        // خيارات الشهور مرتبة من الأحدث للأقدم، فالبِداية هي الآخر والنهاية هي الأول.
        const opts = Array.from(document.getElementById('arrearsFromMonth').options).map(o => o.value).filter(Boolean);
        const from = opts[opts.length - 1], to = opts[0];
        const fromEl = document.getElementById('arrearsFromMonth');
        const toEl = document.getElementById('arrearsToMonth');
        if (fromEl) fromEl.value = from;
        if (toEl) toEl.value = to;
        const report = buildArrearsReport({ fromMonth: from, toMonth: to, status: 'all', residentId: '' });
        const d = document.createElement('div');
        d.innerHTML = renderArrearsPdfHtml(report);
        const h = d.querySelector('header');
        return { header: h ? h.textContent : '', from, to };
    });
    const latin = (t) => t.replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
    expect(latin(filtered.header), 'the filtered header carries the period').toMatch(/٢٠٢٦|2026/);
    expect(latin(filtered.header), 'period and basis are separated').toMatch(/20\d\d\s*•\s*الأساس:/);
    expect(latin(filtered.header), 'no year glued to a following number').not.toMatch(/20\d\d\d/);

    const info = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
    expect(Number((info.match(/^Pages:\s+(\d+)/m) || [])[1] || 0)).toBeGreaterThan(0);
    const images = execFileSync('pdfimages', ['-list', pdfPath], { encoding: 'utf8' });
    const heights = images.split('\n').filter(l => /^\s*\d+\s+\d+\s+image/.test(l)).map(l => Number(l.trim().split(/\s+/)[3]));
    expect(Math.max(...heights), 'the exported sheet rendered empty').toBeGreaterThan(500);

    await page.locator('#arrearsPanel').screenshot({ path: testInfo.outputPath('arrears-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const phone = await page.evaluate(() => ({
        overflows: document.documentElement.scrollWidth > window.innerWidth + 1,
        headerText: (document.querySelector('#arrearsPanel .report-preview-header') || {}).innerText || ''
    }));
    expect(phone.overflows, '390 overflow').toBe(false);
    expect(phone.headerText, '390 header names the basis').toContain('الأساس: استحقاق ومديونية');
    await page.locator('#arrearsPanel .report-preview-header').screenshot({ path: testInfo.outputPath('arrears-390-header.png') });
    console.log('BATCH3 ' + JSON.stringify({ action: wiring, screen: screen.headerText, pdf: pdf.headerText }));
});
