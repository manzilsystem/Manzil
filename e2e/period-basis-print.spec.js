const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { loadShell } = require('./helpers');

// تقرير الفترة: الأساس باسمه وشرحه في رأس الشاشة وفي رأس الـPDF، والأرقام زي ما هي.
// البيانات وهمية بالكامل، والتصدير من زرار «تنزيل PDF» نفسه.

const RESIDENTS = [
    { id: 'r1', apartmentNumber: '3', name: 'أحمد', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' },
    { id: 'r2', apartmentNumber: '5', name: 'سارة', monthlyAmount: 200, createdAt: '2024-02-01T00:00:00.000Z' }
];
const INCOME = [
    { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-01-05' },
    { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 60, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-02-05' },
    { id: 'i3', residentId: 'r2', month: 'فبراير 2024', amount: 200, purposeCode: 'subscription', cashAccountCode: 'development', date: '2024-02-06' },
    { id: 'i4', residentId: 'r1', month: 'فبراير 2024', amount: 50, purposeCode: 'other', cashAccountCode: 'development', date: '2024-02-07' }
];
const EXPENSES = [
    { id: 'e1', month: 'يناير 2024', amount: 30, category: 'مرافق', cashAccountCode: 'main' },
    { id: 'e2', month: 'فبراير 2024', amount: 20, category: 'صيانة', cashAccountCode: 'development' }
];

async function seed(page) {
    await loadShell(page, { loadReports: false });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(({ residents, income, expenses }) => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.managerName = 'مدير الاختبار';
        state.startingBalance = 1000;
        state.residents = residents;
        state.income = income;
        state.expenses = expenses;
        state.cashTransfers = [];
        state.adjustments = [];
        renderAll();
        switchTab('reports');
    }, { residents: RESIDENTS, income: INCOME, expenses: EXPENSES });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30000 });
    await page.locator('[data-report-nav="period"]').click();
    await expect(page.locator('#periodReportCard')).toBeVisible();
}

async function renderAndExport(page, testInfo) {
    // بنمشي من نفس مسار المستخدم: نضبط الفترة في الفلاتر ونضغط «معاينة»،
    // وبعدها «تنزيل PDF». مفيش حقن HTML.
    await page.evaluate(() => {
        const from = document.getElementById('periodReportFrom');
        const to = document.getElementById('periodReportTo');
        from.value = 'يناير 2024';
        to.value = 'فبراير 2024';
        from.dispatchEvent(new Event('change', { bubbles: true }));
        to.dispatchEvent(new Event('change', { bubbles: true }));
        window.__pdfHtml = null;
        window.__pdfB64 = null;
        const original = window.downloadStatementPdf;
        window.downloadStatementPdf = function (html, ...rest) {
            window.__pdfHtml = html;
            return original.call(this, html, ...rest);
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
    });
    await page.evaluate(async () => { await generatePeriodReport(); });
    await page.waitForTimeout(400);
    const facts = await page.evaluate(() => {
        const report = buildPeriodReport('يناير 2024', 'فبراير 2024');
        window.__periodReport = report;
        const screen = document.getElementById('periodReportPreview').innerHTML;
        return {
            totals: {
                income: report.totals.totalIncomeCents,
                expense: report.totals.expenseCents,
                net: report.totals.netCents,
                expected: report.totals.expectedCents,
                counted: report.totals.countedCents
            },
            screenHasBasisName: screen.includes('الأساس: نقدي بشهر الاستحقاق'),
            screenHasBasisExplained: screen.includes('محسوب على الشهر المسجّل عليه مش تاريخ الدفع أو الصرف'),
            screenBasisCount: screen.split('الأساس: نقدي بشهر الاستحقاق').length - 1,
            previewRange: (document.querySelector('#periodReportPreview .report-preview-header') || {}).innerText || ''
        };
    });
    const wiring = await page.evaluate(() => {
        const b = document.getElementById('periodReportPdfBtn');
        const action = b.getAttribute('data-action');
        b.click();
        return action;
    });
    expect(wiring).toBe('exportPeriodReportPdf');
    await page.waitForFunction(() => typeof window.__pdfB64 === 'string' && window.__pdfB64.length > 0, null, { timeout: 60000 });
    const b64 = await page.evaluate(() => window.__pdfB64);
    const pdfPath = testInfo.outputPath('period-report.pdf');
    fs.writeFileSync(pdfPath, Buffer.from(b64, 'base64'));
    return { facts, pdfPath };
}

test('the period report names its basis in the screen and PDF header, with the same numbers', async ({ page }, testInfo) => {
    await seed(page);
    const { facts, pdfPath } = await renderAndExport(page, testInfo);

    // الأساس في رأس الشاشة مرة واحدة، باسمه وشرحه.
    expect(facts.screenHasBasisName).toBe(true);
    expect(facts.screenHasBasisExplained).toBe(true);
    expect(facts.screenBasisCount).toBe(1);

    // الأرقام ما اتحركتش.
    expect(facts.totals).toEqual({ income: 41000, expense: 5000, net: 36000, expected: 40000, counted: 36000 });

    // رأس الـPDF فيه نفس سطر الأساس، والأرقام زي ما هي.
    const pdfHtml = await page.evaluate(() => window.__pdfHtml);
    expect(pdfHtml).toContain('الأساس: نقدي بشهر الاستحقاق');
    expect(pdfHtml).toContain('محسوب على الشهر المسجّل عليه مش تاريخ الدفع أو الصرف');
    expect(pdfHtml.split('الأساس: نقدي بشهر الاستحقاق').length - 1).toBe(1);
    expect(pdfHtml).toContain('410');

    // ملف PDF حقيقي بصفحة فيها جسم مش فاضي.
    const info = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
    expect(Number((info.match(/^Pages:\s+(\d+)/m) || [])[1] || 0)).toBeGreaterThan(0);
    const images = execFileSync('pdfimages', ['-list', pdfPath], { encoding: 'utf8' });
    const heights = images.split('\n').filter(line => /^\s*\d+\s+\d+\s+image/.test(line))
        .map(line => Number(line.trim().split(/\s+/)[3]));
    expect(Math.max(...heights), 'the exported sheet rendered empty').toBeGreaterThan(500);

    // لقطات: كمبيوتر ثم ٣٩٠.
    await page.locator('#periodReportCard').screenshot({ path: testInfo.outputPath('period-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(400);
    const phone = await page.evaluate(() => ({
        overflows: document.documentElement.scrollWidth > window.innerWidth + 1,
        headerText: (document.querySelector('#periodReportPreview .report-preview-header') || {}).innerText || ''
    }));
    expect(phone.overflows).toBe(false);
    expect(phone.headerText).toContain('الأساس: نقدي بشهر الاستحقاق');
    await page.locator('#periodReportPreview .report-preview-header').screenshot({ path: testInfo.outputPath('period-390-header.png') });
});
