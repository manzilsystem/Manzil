const { test } = require('@playwright/test');
const fs = require('node:fs');
const REPORTS = [
  { key: 'cashflow', gen: 'generateCashFlowReport()', print: 'printCashFlowReport()' },
  { key: 'landlord', gen: 'generateLandlordReport()', print: 'printLandlordReport()' },
  { key: 'paymentMethods', gen: 'generatePaymentMethodsReport()', print: 'printPaymentMethodsReport()' },
  { key: 'expenseVariance', gen: 'generateExpenseVarianceReport()', print: 'printExpenseVarianceReport()' },
  { key: 'ownerStatements', gen: "state.owners=[{id:'o1',name:'مالك أول',phone:'01000000000'}]; state.residents.forEach(r=>{r.ownerId='o1';}); generateOwnerStatementsReport()", print: 'printOwnerStatementsReport()' }
];
test('A5 review of remaining reports', async ({ page }) => {
    test.setTimeout(180000);
    await page.goto('http://127.0.0.1:8199/index.html', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof window.setPrintPaper === 'function', undefined, { timeout: 45000 });
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        const lock = document.getElementById('pinLockModal'); if (lock) lock.classList.add('hidden');
        state.buildingName = 'برج الهدي'; state.managerName = 'محمد عادل';
        const names = ['أحمد سمير', 'سعيد علي', 'منى حسن', 'خالد يوسف', 'هبة مصطفى', 'عمر فتحي'];
        state.residents = names.map((n, i) => ({ id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }));
        const months = ['يناير 2024', 'فبراير 2024', 'مارس 2024', 'أبريل 2024'];
        state.income = []; let k = 0;
        state.residents.forEach((r, i) => months.forEach((m, j) => { if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150, paymentMethod: j % 2 ? 'cash' : 'instapay', purposeCode: 'subscription' }); }));
        state.expenses = [
            { id: 'e1', month: 'يناير 2024', title: 'كهرباء السلالم', amount: 220, category: 'مرافق', cashAccountCode: 'main' },
            { id: 'e2', month: 'فبراير 2024', title: 'صيانة الأسانسير', amount: 600, category: 'صيانة', cashAccountCode: 'main' },
            { id: 'e3', month: 'مارس 2024', title: 'دهان المدخل', amount: 900, category: 'تطوير', cashAccountCode: 'development' },
            { id: 'e4', month: 'أبريل 2024', title: 'نظافة', amount: 300, category: 'نظافة', cashAccountCode: 'main' }
        ];
        state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'waiver', effectiveMonth: '2024-02-01', amount: 100, reason: 'حالة وفاة' }];
        if (typeof renderAll === 'function') renderAll();
        switchTab('reports');
        document.querySelectorAll('#tab-reports select').forEach(sel => {
            const opts = [...sel.options].map(o => o.value);
            if (/From$/.test(sel.id) && opts.includes('يناير 2024')) sel.value = 'يناير 2024';
            else if (/To$/.test(sel.id) && opts.includes('أبريل 2024')) sel.value = 'أبريل 2024';
            else if (/Month$/.test(sel.id) && opts.includes('مارس 2024')) sel.value = 'مارس 2024';
        });
    });
    await page.waitForTimeout(1500);
    fs.mkdirSync('/downloads/a5review', { recursive: true });
    for (const rep of REPORTS) {
        await page.evaluate(() => setPrintPaper('A5'));
        await page.evaluate((src) => { window.print = () => {}; (0, eval)(src); }, rep.gen);
        await page.waitForTimeout(1200);
        await page.evaluate((src) => { window.print = () => {}; (0, eval)(src); }, rep.print);
        await page.emulateMedia({ media: 'print' });
        await page.setViewportSize({ width: Math.round((148 - 28) * 96 / 25.4), height: 1000 });
        await page.waitForTimeout(350);
        fs.writeFileSync('/downloads/a5review/' + rep.key + '.pdf', await page.pdf({ preferCSSPageSize: true }));
        await page.emulateMedia({ media: 'screen' });
        await page.setViewportSize({ width: 1400, height: 900 });
        await page.waitForTimeout(150);
    }
});
