const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');
const { freezeClock } = require('./export-parity-collect');

// حارس حسابي: العلاقات اللي أي حد بيقرأ التقرير بيعملها في دماغه لازم تتحقق في الموديل نفسه.
// انحراف المصروفات: الانحراف = متوسط الشهر − متوسط المقارنة، والنسبة = الانحراف ÷ متوسط المقارنة،
// ومصروف الفترة = متوسط الشهر لما الفترة شهر واحد، وعدد شهور النافذة = عدد مفاتيحها.
// كشوف الملاك: متبقي الصندوق = مجموع متبقي الملاك، ومتبقي كل مالك = المستحق − الإعفاء − رصيد سابق − المدفوع نقدًا.

async function boot(page) {
    await freezeClock(page);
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
        renderAll();
        switchTab('reports');
    });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30000 });
}

test('انحراف المصروفات: علاقات الانحراف والنسبة والنافذة بتتحقق لكل تصنيف', async ({ page }) => {
    test.setTimeout(110_000);
    await boot(page);
    const out = await page.evaluate(() => {
        state.residents = [{ id: 'r0', name: 'أحمد', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = []; state.adjustments = []; state.cashTransfers = [];
        const months = [['يوليو', '07'], ['أغسطس', '08'], ['سبتمبر', '09'], ['أكتوبر', '10'], ['نوفمبر', '11']];
        state.expenses = [];
        months.forEach(([name, key], i) => {
            state.expenses.push({ id: 'b' + i, month: name + ' 2026', title: 'كهرباء', amount: 220, category: 'كهرباء', date: '2026-' + key + '-05', cashAccountCode: 'main' });
            state.expenses.push({ id: 'w' + i, month: name + ' 2026', title: 'نظافة', amount: 100 + i * 10, category: 'نظافة', date: '2026-' + key + '-05', cashAccountCode: 'main' });
        });
        state.expenses.push({ id: 'cur', month: 'ديسمبر 2026', title: 'كهرباء', amount: 2800, category: 'كهرباء', date: '2026-12-05', cashAccountCode: 'main' });
        state.expenses.push({ id: 'cur2', month: 'ديسمبر 2026', title: 'صيانة', amount: 90, category: 'صيانة', date: '2026-12-05', cashAccountCode: 'main' });
        renderAll();
        const report = window.buildExpenseVarianceReportForPeriod('ديسمبر 2026', 'ديسمبر 2026', '');
        return {
            periodMonths: report.monthsInPeriod,
            baselineMonths: report.baselineMonths,
            windowKeys: report.accountingWindow.keys.length,
            rows: report.rows.map(r => ({
                category: r.category,
                currentCents: r.currentCents,
                currentMonthlyAvgCents: r.currentMonthlyAvgCents,
                baselineTotalCents: r.baselineTotalCents,
                baselineAvgCents: r.baselineAvgCents,
                varianceCents: r.varianceCents,
                variancePct: r.variancePct
            }))
        };
    });
    expect(out.rows.length).toBeGreaterThan(1);
    expect(out.windowKeys, 'عدد شهور النافذة = عدد مفاتيحها').toBe(out.baselineMonths);
    for (const row of out.rows) {
        const tag = ' [' + row.category + ']';
        expect(row.varianceCents, 'الانحراف = متوسط الشهر − متوسط المقارنة' + tag).toBe(row.currentMonthlyAvgCents - row.baselineAvgCents);
        expect(row.baselineAvgCents, 'متوسط المقارنة = إجمالي النافذة ÷ شهورها' + tag).toBe(Math.round(row.baselineTotalCents / out.baselineMonths));
        if (out.periodMonths === 1) {
            expect(row.currentMonthlyAvgCents, 'فترة شهر واحد: متوسط الشهر = مصروف الفترة' + tag).toBe(row.currentCents);
        }
        if (row.baselineAvgCents > 0) {
            expect(row.variancePct, 'النسبة = الانحراف ÷ متوسط المقارنة' + tag).toBe(Math.round((row.varianceCents / row.baselineAvgCents) * 100));
        }
    }
});

test('كشوف الملاك: متبقي الصندوق = مجموع متبقي الملاك، وكل صندوق = مجموع الصفحات اللي بعده', async ({ page }) => {
    test.setTimeout(110_000);
    await boot(page);
    const out = await page.evaluate(() => {
        const now = new Date();
        const labels = []; const keys = [];
        for (let i = 5; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            labels.push(monthsNames[d.getMonth()] + ' ' + d.getFullYear());
            keys.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-05');
        }
        state.residents = ['أحمد سمير', 'سعيد علي', 'منى حسن'].map((n, i) => ({
            id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150 + i * 10,
            phone: '01012345' + (100 + i), role: 'owner', ownerName: n, createdAt: new Date(now.getFullYear(), now.getMonth() - 12, 1).toISOString()
        }));
        state.income = []; let k = 0;
        state.residents.forEach((r, i) => labels.forEach((m, j) => {
            if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150 + i * 10, date: keys[j], purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: '' });
        }));
        state.expenses = []; state.cashTransfers = [];
        // إعفاء ١٨٠ على مالك واحد عشان معادلة «− الإعفاء» تتجرّب مش تبقى صفر.
        state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'waiver', effectiveMonth: keys[3].slice(0, 8) + '01', amount: 180, reason: 'حالة' }];
        renderAll();
        const report = window.buildOwnerStatementsReport({ group: 'owner' });
        const owners = report.owners.map(owner => {
            const rows = owner.apartments.map(apartment => {
                const statement = window.buildResidentStatement(apartment.resident.id);
                const months = statement.months.filter(row => row.key >= report.fromKey && row.key <= report.toKey);
                return {
                    apartment: apartment.apartmentNumber,
                    due: months.reduce((sum, row) => sum + row.dueCents, 0),
                    adjustment: months.reduce((sum, row) => sum + row.adjustmentCents, 0),
                    paid: months.reduce((sum, row) => sum + row.paidCents, 0),
                    prior: months.reduce((sum, row) => sum + (row.priorBalanceCents || 0), 0),
                    remaining: months.reduce((sum, row) => sum + row.remainingCents, 0),
                    rowsOk: months.every(row => row.netDueCents === Math.max(0, row.dueCents - row.adjustmentCents)
                        && row.remainingCents === Math.max(0, row.netDueCents - row.paidCents))
                };
            });
            return { name: owner.name, totals: JSON.parse(JSON.stringify(owner.totals)), rows };
        });
        return { totals: JSON.parse(JSON.stringify(report.totals)), owners };
    });
    expect(out.owners.length).toBeGreaterThan(1);
    expect(out.totals.adjustmentCents, 'الإعفاء دخل في الحساب').toBeGreaterThan(0);
    expect(out.totals.remainingCents, 'متبقي الصندوق = مجموع متبقي الملاك')
        .toBe(out.owners.reduce((sum, o) => sum + o.totals.remainingCents, 0));
    for (const owner of out.owners) {
        const tag = ' [' + owner.name + ']';
        for (const row of owner.rows) {
            expect(row.rowsOk, 'كل شهر: الصافي = max(0، المستحق − الإعفاء) والمتبقي = max(0، الصافي − المدفوع)' + tag).toBe(true);
        }
        expect(owner.totals.dueCents, 'مستحق المالك = مجموع مستحق شهوره' + tag).toBe(owner.rows.reduce((s, r) => s + r.due, 0));
        expect(owner.totals.adjustmentCents, 'إعفاء المالك = مجموع إعفاء شهوره' + tag).toBe(owner.rows.reduce((s, r) => s + r.adjustment, 0));
        expect(owner.totals.paidCents, 'مدفوع المالك = مجموع مدفوع شهوره' + tag).toBe(owner.rows.reduce((s, r) => s + r.paid, 0));
        expect(owner.totals.remainingCents, 'متبقي المالك = مجموع متبقي شهوره' + tag).toBe(owner.rows.reduce((s, r) => s + r.remaining, 0));
    }
});
