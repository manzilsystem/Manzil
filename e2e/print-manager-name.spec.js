const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const { execFileSync } = require('node:child_process');
const { loadShell } = require('./helpers');

// الورق الرسمي بيطلع باسم صاحبه. لما buildings.manager_name يبقى القيمة الافتراضية («مدير النظام»)،
// اسم المدير المطبوع لازم يبقى اسم الحساب — على كل تقرير بيطبع اسم، مش واحد بس.

const REPORTS = [
    { nav: 'period', gen: 'generatePeriodReport()', print: 'printPeriodReport()' },
    { nav: 'expenses', gen: 'generateExpensesReport()', print: 'printExpensesReport()' },
    { nav: 'adjustments', gen: 'generateAdjustmentsReport()', print: 'printAdjustmentsReport()' },
    { nav: 'arrears', gen: 'renderArrearsReport()', print: 'printArrearsReport()' },
    { nav: 'apartments', gen: 'generateApartmentsReport()', print: 'printApartmentsReport()' },
    { nav: 'paymentBehavior', gen: 'generatePayerBehaviorReport()', print: 'printPayerBehaviorReport()' },
    { nav: 'expenseVariance', gen: 'generateExpenseVarianceReport()', print: 'printExpenseVarianceReport()' },
    { nav: 'paymentMethods', gen: 'generatePaymentMethodsReport()', print: 'printPaymentMethodsReport()' }
];

async function boot(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        state.managerName = 'مدير النظام';
        currentProfileName = 'محمد عادل';
        state.residents = ['أحمد سمير', 'سعيد علي'].map((n, i) => ({ id: 'r' + (i + 1), name: n, apartmentNumber: String(i + 1), monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }));
        state.income = [{ id: 'i1', residentId: 'r1', month: getCurrentMonth(), amount: 150, paymentMethod: 'cash' }];
        state.expenses = [{ id: 'e1', month: getCurrentMonth(), title: 'كهرباء', amount: 100, category: 'مرافق', cashAccountCode: 'main' }];
        state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'waiver', effectiveMonth: getCurrentMonth(), amount: 50, reason: 'حالة وفاة' }];
        renderAll();
    });
    await page.evaluate(() => switchTab('reports'));
}

for (const r of REPORTS) {
    test(`الاسم المطبوع على ${r.nav} هو اسم الحساب مش البادئة`, async ({ page }, info) => {
        test.skip(info.project.name !== 'desktop', 'paper does not depend on the viewport');
        await boot(page);
        await page.evaluate(n => { if (typeof showReportIndex === 'function') showReportIndex(); switchReportTab(n); }, r.nav);
        await page.evaluate(g => (0, eval)(g), r.gen);
        await page.evaluate(code => { window.print = () => {}; (0, eval)(code); }, r.print);
        await page.emulateMedia({ media: 'print' });
        await page.setViewportSize({ width: 688, height: 1000 });
        await page.waitForTimeout(120);
        const meta = await page.evaluate(() => document.getElementById('printBuildingMeta').textContent);
        expect(meta).toContain('محمد عادل');
        expect(meta).not.toContain('مدير النظام');
        const pdf = await page.pdf({ preferCSSPageSize: true });
        const file = '/tmp/manzil-name-' + r.nav + '.pdf';
        fs.writeFileSync(file, pdf);
        const text = execFileSync('pdftotext', ['-enc', 'UTF-8', '-f', '1', '-l', '1', file, '-'], { encoding: 'utf8' });
        expect(text.replace(/\s/g, '')).toContain('محمدعادل');
    });
}
