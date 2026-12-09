const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');
test('funds block math', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.startingBalance = 500;
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = [
            { id: 'i0', residentId: 'r1', month: 'ديسمبر 2023', amount: 300, paymentMethod: 'cash', date: '2023-12-05', cashAccountCode: 'main' },
            { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash', date: '2024-01-05', cashAccountCode: 'main' },
            { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 400, paymentMethod: 'cash', date: '2024-02-05', cashAccountCode: 'development', purposeCode: 'development' }
        ];
        state.expenses = [
            { id: 'e1', title: 'كهرباء', category: 'كهرباء', month: 'يناير 2024', amount: 50, date: '2024-01-10', cashAccountCode: 'main' },
            { id: 'e2', title: 'صيانة', category: 'صيانة', month: 'مارس 2024', amount: 70, date: '2024-03-10', cashAccountCode: 'main' }
        ];
        state.cashTransfers = [
            { id: 't1', fromAccountCode: 'main', toAccountCode: 'development', amount: 200, transferredAt: '2024-02-15' }
        ];
        renderAll();
        switchTab('reports');
    });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30000 });
    const result = await page.evaluate(() => {
        const report = buildCashFlowReport('يناير 2024', 'مارس 2024');
        return { flow: report.fundFlow, totals: report.fundFlowTotals, balance: report.balanceCents, diff: report.fundFlowDifferenceCents, covers: report.fundFlowCoversNow };
    });
    
    for (const row of result.flow) {
        expect(row.openingCents + row.incomeCents - row.expenseCents + row.transfersInCents - row.transfersOutCents).toBe(row.closingCents);
    }
    expect(result.totals.transfersInCents).toBe(result.totals.transfersOutCents);
});
