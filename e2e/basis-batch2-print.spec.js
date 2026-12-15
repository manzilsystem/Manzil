const { test, expect } = require('@playwright/test');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const { loadShell } = require('./helpers');
const { freezeClock } = require('./export-parity-collect');

// الدفعة ٢ من أساس الحساب: أربع تقارير (توقعات الخزنة، منحنى التحصيل، سلوك السداد، طرق الدفع).
// الأساس باسمه وشرحه في رأس الشاشة وفي رأس الـPDF مرة واحدة، والأرقام زي ما هي.
// البيانات وهمية بالكامل، والتصدير من زرار «تنزيل PDF» نفسه.

const REPORTS = [
    { key: 'cashForecast', nav: 'cashForecast', panel: 'cashForecastPanel', gen: 'generateCashForecastReport', btn: 'cashForecastPdfBtn', file: 'cash-forecast.pdf', basis: 'الأساس: توقع' },
    { key: 'collectionCurve', nav: 'collectionCurve', panel: 'collectionCurvePanel', gen: 'generateCollectionCurveReport', btn: 'collectionCurvePdfBtn', file: 'collection-curve.pdf', basis: 'الأساس: نسب وسرعة سداد' },
    { key: 'paymentBehavior', nav: 'paymentBehavior', panel: 'paymentBehaviorPanel', gen: 'generatePayerBehaviorReport', btn: 'paymentBehaviorPdfBtn', file: 'payer-behavior.pdf', basis: 'الأساس: نسب وسرعة سداد' },
    { key: 'paymentMethods', nav: 'paymentMethods', panel: 'paymentMethodsPanel', gen: 'generatePaymentMethodsReport', btn: 'paymentMethodsPdfBtn', file: 'payment-methods.pdf', basis: 'الأساس: نقدي بشهر الاستحقاق' }
];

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
        state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'waiver', effectiveMonth: keys[2].slice(0, 7) + '-01', amount: 50, reason: 'حالة' }];
        renderAll();
        switchTab('reports');
    });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30000 });
}

async function openAndGenerate(page, r) {
    await page.locator('[data-report-nav="' + r.nav + '"]').click();
    await expect(page.locator('#' + r.panel)).toBeVisible();
    await page.evaluate(async (gen) => {
        window.__pdfHtml = null; window.__pdfB64 = null;
        if (!window.__pdfHook) {
            window.__pdfHook = true;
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
        }
        await window[gen]();
        await new Promise(r => setTimeout(r, 300));
    }, r.gen);
}

for (const r of REPORTS) {
test(r.key + ': names its basis once in the screen and the PDF, numbers unchanged', async ({ page }, testInfo) => {
    test.setTimeout(90_000);
    await freezeClock(page);
    await seed(page);
    {
        await openAndGenerate(page, r);
        const screen = await page.evaluate(({ panel, basis }) => {
            const p = document.getElementById(panel);
            const header = p.querySelector('.report-preview-header');
            const html = p.innerHTML;
            return {
                hasHeader: Boolean(header),
                headerText: header ? header.innerText : '',
                basisCount: html.split('الأساس:').length - 1,

            };
        }, { panel: r.panel, basis: r.basis });
        expect(screen.hasHeader, r.key + ' screen header').toBe(true);
        expect(screen.headerText, r.key + ' screen basis').toContain(r.basis);
        expect(screen.basisCount, r.key + ' basis appears once on screen').toBe(1);

        const wiring = await page.evaluate((id) => {
            const b = document.getElementById(id);
            const action = b.getAttribute('data-action');
            b.click();
            return action;
        }, r.btn);
        await page.waitForFunction(() => typeof window.__pdfB64 === 'string' && window.__pdfB64.length > 0, null, { timeout: 60000 });
        const b64 = await page.evaluate(() => window.__pdfB64);
        const pdfPath = testInfo.outputPath(r.file);
        fs.writeFileSync(pdfPath, Buffer.from(b64, 'base64'));

        const pdfHtml = await page.evaluate(() => window.__pdfHtml);
        expect(pdfHtml, r.key + ' pdf basis').toContain(r.basis);
        expect(pdfHtml.split('الأساس:').length - 1, r.key + ' basis appears once in pdf').toBe(1);
        // الأرقام اللي في رأس الشاشة موجودة زي ما هي في رأس الـPDF.
        const digitsOnly = (text) => text
            .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
            .replace(/[^0-9]/g, ' ')
            .replace(/\s+/g, ' ');
        if (process.env.B2_DUMP) fs.writeFileSync('/tmp/pdf-' + r.key + '.html', pdfHtml);
        const pdfHeaderText = await page.evaluate(() => {
            const d = document.createElement('div');
            d.innerHTML = window.__pdfHtml;
            const h = d.querySelector('header');
            if (!h) return '';
            // كل عنصر جوّه الرأس بيتفصل بمسافة، عشان الأرقام ما تلزقش في بعض في المقارنة.
            const parts = [];
            const walk = (node) => {
                if (node.nodeType === 3) { parts.push(node.nodeValue); return; }
                if (node.nodeType !== 1) return;
                node.childNodes.forEach(walk);
                parts.push(' ');
            };
            walk(h);
            return parts.join('');
        });
        // رأس الـPDF بيرصّ سطور الميتا بـ join('') من غير فاصل (سلوك قديم موجود قبل الدفعة دي)،
        // فالسنة بتلزق في الرقم اللي بعدها. بنشيل السنوات من الطرفين ونقارن باقي الأرقام.
        const stripYears = (text) => text.replace(/20\d\d/g, ' ');
        const pdfHeaderDigits = stripYears(digitsOnly(pdfHeaderText)).replace(/\s+/g, ' ').trim();
        const screenDigits = stripYears(digitsOnly(screen.headerText)).replace(/\s+/g, ' ').trim();
        expect(pdfHeaderDigits, r.key + ' pdf header numbers').toEqual(screenDigits);

        const info = execFileSync('pdfinfo', [pdfPath], { encoding: 'utf8' });
        expect(Number((info.match(/^Pages:\s+(\d+)/m) || [])[1] || 0), r.key + ' pages').toBeGreaterThan(0);
        const images = execFileSync('pdfimages', ['-list', pdfPath], { encoding: 'utf8' });
        const heights = images.split('\n').filter(l => /^\s*\d+\s+\d+\s+image/.test(l)).map(l => Number(l.trim().split(/\s+/)[3]));
        expect(Math.max(...heights), r.key + ' pdf rendered empty').toBeGreaterThan(500);

        await page.locator('#' + r.panel).screenshot({ path: testInfo.outputPath(r.key + '-desktop.png') });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(400);
        const phone = await page.evaluate((panel) => ({
            overflows: document.documentElement.scrollWidth > window.innerWidth + 1,
            headerText: (document.querySelector('#' + panel + ' .report-preview-header') || {}).innerText || ''
        }), r.panel);
        expect(phone.overflows, r.key + ' 390 overflow').toBe(false);
        expect(phone.headerText, r.key + ' 390 header').toContain(r.basis);
        await page.locator('#' + r.panel + ' .report-preview-header').screenshot({ path: testInfo.outputPath(r.key + '-390-header.png') });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(200);
        console.log('BATCH2 ' + JSON.stringify({ key: r.key, action: wiring, basis: r.basis, header: screen.headerText }));
    }
});
}
