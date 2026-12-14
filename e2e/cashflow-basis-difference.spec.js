const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { loadShell } = require('./helpers');

// تقرير الخزنة: أساس كل بلوك على الوش، والفرق بين الأساسين وسببه.
// البيانات وهمية بالكامل، والتصدير بيتعمل من زرار التطبيق نفسه (#cashFlowPdfBtn).

const RESIDENTS = [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }];

// الحركة اللي بتعمل الفرق: مستحقة في يناير وتاريخها في مارس.
const INCOME = [
    { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash', date: '2024-01-05', cashAccountCode: 'main' },
    { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 400, paymentMethod: 'cash', date: '2024-02-05', cashAccountCode: 'development', purposeCode: 'development' },
    { id: 'i3', residentId: 'r1', month: 'يناير 2024', amount: 90, paymentMethod: 'cash', date: '2024-03-11', cashAccountCode: 'main' }
];
const EXPENSES = [
    { id: 'e1', title: 'كهرباء', category: 'كهرباء', month: 'يناير 2024', amount: 50, date: '2024-01-10', cashAccountCode: 'main' }
];
const TRANSFERS = [
    { id: 't1', fromAccountCode: 'main', toAccountCode: 'development', amount: 200, transferredAt: '2024-02-15' }
];

async function seed(page, extraIncome = []) {
    await loadShell(page, { loadReports: false });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(({ residents, income, expenses, transfers, extra }) => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.startingBalance = 500;
        state.residents = residents;
        state.income = income.concat(extra || []);
        state.expenses = expenses;
        state.cashTransfers = transfers;
        renderAll();
        switchTab('reports');
    }, { residents: RESIDENTS, income: INCOME, expenses: EXPENSES, transfers: TRANSFERS, extra: extraIncome });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30000 });
    // تقرير الخزنة ليه بانه خاص جوه تاب التقارير؛ بنفتحه زي المستخدم.
    await page.locator('[data-report-nav="cashflow"]').click();
    await expect(page.locator('#cashFlowPanel')).toBeVisible();
}

// بيجهّز المعاينة زي ما التطبيق بيعمل، ويسجّل الـHTML اللي رايح للتصدير والـPDF الناتج.
async function renderAndExport(page, testInfo) {
    const facts = await page.evaluate(() => {
        const report = buildCashFlowReport('يناير 2024', 'فبراير 2024');
        window.__cashflowReport = report;
        cashFlowSnapshot = report;
        document.getElementById('cashFlowPreview').innerHTML = renderCashFlowHtml(report) + buildCashFlowComparisonHtml(report);
        setCashFlowActions(true);
        // الحقيقة بتتقري في نفس اللحظة اللي اتبنى فيها الـHTML، قبل أي تحديث تلقائي من التطبيق.
        window.__screenFacts = {
            bases: document.querySelectorAll('#cashFlowPreview .report-block-basis').length,
            hasDiff: Boolean(document.querySelector('#cashFlowPreview .report-diff')),
            hasGap: Boolean(document.querySelector('#cashFlowPreview .report-diff-gap')),
            hasCauses: Boolean(document.querySelector('#cashFlowPreview .report-diff-causes')),
            causeText: (document.querySelector('#cashFlowPreview .report-diff-causes') || {}).innerText || '',
            diffText: (document.querySelector('#cashFlowPreview .report-diff-line') || {}).innerText || '',
            gapText: (document.querySelector('#cashFlowPreview .report-diff-gap') || {}).innerText || '',
            residual: report.actualFlowBridge ? report.actualFlowBridge.residualCents : null,
            difference: report.actualFlowDifferenceCents
        };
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
        return window.__screenFacts;
    });
    await expect(page.locator('#cashFlowPdfBtn')).toBeEnabled();
    await page.locator('#cashFlowPdfBtn').click();
    await page.waitForFunction(() => typeof window.__pdfHtml === 'string' && window.__pdfHtml.length > 0, null, { timeout: 30000 });
    await page.waitForFunction(() => typeof window.__pdfB64 === 'string' && window.__pdfB64.length > 0, null, { timeout: 60000 });
    const b64 = await page.evaluate(() => window.__pdfB64);
    const pdfPath = testInfo.outputPath('cashflow-basis-difference.pdf');
    fs.writeFileSync(pdfPath, Buffer.from(b64, 'base64'));
    return { pdfPath, facts };
}

test('the cash flow report states each block basis and prints the difference, screen and exported PDF', async ({ page }, testInfo) => {
    await seed(page);
    const { pdfPath, facts: screen } = await renderAndExport(page, testInfo);

    // الشاشة: كل بلوك بيقول أساسه تحت عنوانه، والفرق على الوش بسببه.
    expect(screen.bases).toBeGreaterThanOrEqual(6);
    expect(screen.hasDiff).toBe(true);
    expect(screen.hasGap).toBe(false);
    expect(screen.residual).toBe(0);
    expect(screen.causeText).toContain('مستحقة داخل الفترة أو قبلها وتاريخها بعد نهاية الفترة');
    expect(screen.diffText).toContain('الفرق بين الأساسين');

    // الـPDF اللي الزرار ولّده: نفس أساس البلوكات ونفس بلوك الفرق.
    const pdfHtml = await page.evaluate(() => window.__pdfHtml);
    expect(pdfHtml).toContain('نقدي بشهر الاستحقاق — عمود التاريخ للعرض بس');
    expect(pdfHtml).toContain('الفرق بين الأساسين');
    expect(pdfHtml).toContain('مستحقة داخل الفترة أو قبلها وتاريخها بعد نهاية الفترة');
    expect(pdfHtml).not.toContain('مش متفسّر بالكامل');

    // دليل بصري للشاشة.
    await page.locator('#cashFlowPanel').screenshot({ path: testInfo.outputPath('cashflow-screen-bridge.png') });

    // ملف PDF حقيقي، مش ورقة فاضية.
    const info = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
    expect(Number((info.match(/^Pages:\s+(\d+)/m) || [])[1] || 0)).toBeGreaterThan(0);
    const images = execFileSync('pdfimages', ['-list', pdfPath], { encoding: 'utf8' });
    const heights = images.split('\n').filter(line => /^\s*\d+\s+\d+\s+image/.test(line))
        .map(line => Number(line.trim().split(/\s+/)[3]));
    expect(Math.max(...heights), 'the exported sheet rendered empty').toBeGreaterThan(500);
});

test('an unexplained difference says so on screen and in the PDF, and names no cause', async ({ page }, testInfo) => {
    // كود صندوق مش معروف: الحركة بتقع بره الحسابات الثلاثة، فالمطابقة ما بتقفلش.
    await seed(page, [{
        id: 'unclassified', residentId: 'r1', month: 'يناير 2024', amount: 90,
        paymentMethod: 'cash', purposeCode: 'subscription', cashAccountCode: 'legacy', date: '2024-01-11'
    }]);
    const { pdfPath, facts: screen } = await renderAndExport(page, testInfo);
    expect(screen.residual).not.toBe(0);
    expect(screen.hasGap).toBe(true);
    expect(screen.hasCauses).toBe(false);
    // الرقمين متساويين، والمتبقي مش نقص في الخزنة.
    expect(screen.diffText).toContain('مفيش فرق بين الإجماليين');
    expect(screen.gapText).toContain('ما قفلتش');
    expect(screen.gapText).toContain('مش فرق بين الإجماليين المعروضين');
    expect(screen.gapText).not.toContain('نقص في رصيد الخزنة');
    expect(screen.gapText).not.toContain('صندوق مش معروف');
    expect(screen.diffText).not.toContain('متطابقين');

    await page.locator('#cashFlowPanel').screenshot({ path: testInfo.outputPath('cashflow-screen-gap.png') });
    // نفس الحالة على ٣٩٠: صورة للبلوك نفسه، من غير أي حاجة براه.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.evaluate(() => {
        const report = buildCashFlowReport('يناير 2024', 'فبراير 2024');
        document.getElementById('cashFlowPreview').innerHTML = renderCashFlowHtml(report) + buildCashFlowComparisonHtml(report);
    });
    await page.waitForTimeout(400);
    const diffBox = await page.evaluate(() => {
        const diff = document.querySelector('#cashFlowPreview .report-diff');
        return {
            width: Math.round(diff.getBoundingClientRect().width),
            flowWidth: Math.round(diff.parentElement.getBoundingClientRect().width),
            overflows: document.documentElement.scrollWidth > window.innerWidth + 1
        };
    });
    expect(diffBox.overflows).toBe(false);
    expect(diffBox.width).toBeLessThanOrEqual(diffBox.flowWidth + 1);
    await page.locator('#cashFlowPreview .report-diff').screenshot({ path: testInfo.outputPath('cashflow-gap-390.png') });
    await page.setViewportSize({ width: 1440, height: 900 });

    const pdfHtml = await page.evaluate(() => window.__pdfHtml);
    expect(pdfHtml).toContain('ما قفلتش');
    expect(pdfHtml).toContain('مش فرق بين الإجماليين المعروضين');
    expect(pdfHtml).not.toContain('نقص في رصيد الخزنة');
    expect(pdfHtml).not.toContain('صندوق مش معروف');
    expect(pdfHtml).not.toContain('مستحقة داخل الفترة أو قبلها وتاريخها بعد نهاية الفترة');
    expect(fs.statSync(pdfPath).size).toBeGreaterThan(1000);
});

// الموبايل: بلوك الفرق مايوسّعش الصفحة ولا يتقص جوه حاوية التقارير.
test('on a 390px phone the difference block stays inside the report column', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await seed(page);
    await page.evaluate(() => {
        const report = buildCashFlowReport('يناير 2024', 'فبراير 2024');
        document.getElementById('cashFlowPreview').innerHTML = renderCashFlowHtml(report) + buildCashFlowComparisonHtml(report);
        setCashFlowActions(true);
    });
    const box = await page.evaluate(() => {
        const diff = document.querySelector('#cashFlowPreview .report-diff');
        const flow = document.querySelector('#tab-reports .report-preview-flow') || document.getElementById('cashFlowPreview');
        if (!diff) return null;
        return {
            diffWidth: Math.round(diff.getBoundingClientRect().width),
            flowWidth: Math.round(flow.getBoundingClientRect().width),
            docScroll: document.documentElement.scrollWidth,
            viewport: window.innerWidth,
            overflowsPage: document.documentElement.scrollWidth > window.innerWidth + 1
        };
    });
    await page.locator('#cashFlowPanel').screenshot({ path: 'test-results/cashflow-390.png' });
    expect(box, 'the difference block is on the phone report').not.toBeNull();
    expect(box.diffWidth).toBeLessThanOrEqual(box.flowWidth + 1);
    expect(box.overflowsPage).toBe(false);
});
