const { test, expect } = require('@playwright/test');
const { loadShell, openReportFilters } = require('./helpers');

// مقاس الورق اختيار المدير: كل تقرير بيطبع لازم يطلع بنفس المقاس المختار.
// التست القديم كان بيغطي تقرير الفترة بس؛ ده بيغطي كل التقارير اللي ليها زر طباعة.
const REPORTS = [
    { nav: 'landlord', gen: 'generateLandlordReport()', print: 'printLandlordReport()' },
    { nav: 'period', gen: 'generatePeriodReport()', print: 'printPeriodReport()' },
    { nav: 'cashflow', gen: 'generateCashFlowReport()', print: 'printCashFlowReport()' },
    { nav: 'expenses', gen: 'generateExpensesReport()', print: 'printExpensesReport()' },
    { nav: 'adjustments', gen: 'generateAdjustmentsReport()', print: 'printAdjustmentsReport()' },
    { nav: 'statement', gen: "document.getElementById('statementResidentSelect').value = 'r1'; generateResidentStatement()", print: 'printResidentStatement()' },
    { nav: 'arrears', gen: 'renderArrearsReport()', print: 'printArrearsReport()' },
    { nav: 'apartments', gen: 'generateApartmentsReport()', print: 'printApartmentsReport()' },
    { nav: 'paymentBehavior', gen: 'generatePayerBehaviorReport()', print: 'printPayerBehaviorReport()' },
    { nav: 'expenseVariance', gen: 'generateExpenseVarianceReport()', print: 'printExpenseVarianceReport()' },
    { nav: 'paymentMethods', gen: 'generatePaymentMethodsReport()', print: 'printPaymentMethodsReport()' },
    { nav: 'ownerStatements', gen: "state.owners = [{ id: 'o1', name: 'مالك أول', phone: '01000000000' }]; state.residents.forEach(r => { r.ownerId = 'o1'; }); generateOwnerStatementsReport()", print: 'printOwnerStatementsReport()' }
];

const PAPER = { A4: [595, 842], A5: [420, 595] };

test('every report prints on the paper size the manager picked', async ({ page }) => {
    test.setTimeout(300_000);
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function' && typeof window.setPrintPaper === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل';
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
        renderAll();
        switchTab('reports');
        document.querySelectorAll('#tab-reports select').forEach(sel => {
            const opts = [...sel.options].map(o => o.value);
            if (/From$/.test(sel.id) && opts.includes('يناير 2024')) sel.value = 'يناير 2024';
            else if (/To$/.test(sel.id) && opts.includes('أبريل 2024')) sel.value = 'أبريل 2024';
            else if (/Month$/.test(sel.id) && opts.includes('مارس 2024')) sel.value = 'مارس 2024';
        });
    });
    await page.waitForTimeout(500);

    const pageBox = async () => {
        const pdf = await page.pdf({ preferCSSPageSize: true });
        const text = pdf.toString('latin1');
        const box = /\/MediaBox\s*\[\s*0\s+0\s+([\d.]+)\s+([\d.]+)\s*\]/.exec(text);
        return box ? [Math.round(+box[1]), Math.round(+box[2])] : null;
    };

    // الإقفال الشهري مالوش مدخل في فهرس التقارير، وبيتولد من مراجعة جاهزة — بنحط له مراجعة ثابتة.
    const monthlyCloseReport = {
        month: 'مارس 2024', time_zone: 'Africa/Cairo', reconciled: true,
        totals: { opening_balance: 1000, income: 2400, expenses: 1200, net_movement: 1200, transfers_in: 0, transfers_out: 0, closing_balance: 2200 },
        accounts: {
            main: { opening_balance: 800, income: 2000, expenses: 900, transfers_in: 0, transfers_out: 100, net_movement: 1000, closing_balance: 1800 },
            development: { opening_balance: 200, income: 400, expenses: 300, transfers_in: 100, transfers_out: 0, net_movement: 200, closing_balance: 400 },
            emergency: { opening_balance: 0, income: 0, expenses: 0, transfers_in: 0, transfers_out: 0, net_movement: 0, closing_balance: 0 }
        }
    };
    await page.evaluate((report) => {
        activeBuildingId = 'b1';
        monthlyCloseLastReport = { data: report, buildingId: 'b1', monthKey: '2024-03-01' };
        const panel = document.getElementById('monthlyClosePanel');
        if (panel) panel.classList.remove('hidden');
        const preview = document.getElementById('monthlyClosePreview');
        if (preview) preview.innerHTML = renderMonthlyClosePreview(report);
    }, monthlyCloseReport);

    for (const paper of ['A5', 'A4']) {
        await page.evaluate((p) => setPrintPaper(p), paper);
        expect(await page.evaluate(() => getPrintPaper())).toBe(paper);
        for (const rep of REPORTS) {
            await page.evaluate(() => { window.print = () => {}; });
            await page.evaluate((src) => (0, eval)(src), rep.gen);
            await page.waitForTimeout(250);
            await page.evaluate((src) => (0, eval)(src), rep.print);
            await page.emulateMedia({ media: 'print' });
            await page.waitForTimeout(150);
            expect(await pageBox(), `${rep.nav} on ${paper}`).toEqual(PAPER[paper]);
            await page.emulateMedia({ media: 'screen' });
            await page.evaluate(() => { document.body.className = document.body.className.replace(/\bprint-[\w-]+/g, ''); });
            await page.waitForTimeout(60);
        }
        // الإقفال الشهري: نفس الفحص على نفس المراجعة الجاهزة.
        await page.evaluate(() => { window.print = () => {}; });
        await page.evaluate(() => (0, eval)('printMonthlyClose()'));
        await page.emulateMedia({ media: 'print' });
        await page.waitForTimeout(150);
        expect(await pageBox(), `monthlyClose on ${paper}`).toEqual(PAPER[paper]);
        await page.emulateMedia({ media: 'screen' });
        await page.evaluate(() => { document.body.className = document.body.className.replace(/\bprint-[\w-]+/g, ''); });
    }
});
