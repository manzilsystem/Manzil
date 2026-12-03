const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');
const { freezeClock } = require('./export-parity-collect');

// One fixture (Nov 2026, three apartments, 1000 due each) read by every screen that shows a collection rate.
// A paid 1400 (an advance), B paid 400 plus a 200 prior balance, C paid nothing and has a 500 waiver.
// Rule: sum of min(paid, due) / sum of net due = (1000 + 600 + 0) / (1000 + 1000 + 500) = 64%.
test('dashboard, period report, apartments performance and Amm Abdo give the same collection rate', async ({ page }) => {
    test.setTimeout(90_000);
    await freezeClock(page);
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    const out = await page.evaluate(() => {
        window.currentUserRole = 'manager';
        state.defaultSubscription = 1000;
        const month = 'نوفمبر 2026';
        const created = new Date(2026, 8, 1).toISOString();
        state.residents = ['A', 'B', 'C'].map((name, i) => ({ id: 'r' + i, name, apartmentNumber: String(i + 1), monthlyAmount: 1000, createdAt: created }));
        const pay = (id, residentId, amount) => ({ id, residentId, month, amount, date: '2026-11-05T09:00:00.000Z', purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: '' });
        state.income = [pay('i0', 'r0', 1400), pay('i1', 'r1', 400)];
        state.expenses = [];
        state.adjustments = [
            { id: 'a1', residentId: 'r1', kind: 'prior_balance', effectiveMonth: '2026-11-01', amount: 200, reason: 'x' },
            { id: 'a2', residentId: 'r2', kind: 'waiver', effectiveMonth: '2026-11-01', amount: 500, reason: 'x' }
        ];
        state.priorBalanceEnabled = true;
        renderAll();
        const dashboard = String(document.getElementById('collectionRateDisplay')?.textContent || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
        const stats = getMonthCollectionStats(month);
        const period = buildPeriodReport(month, month);
        const apartments = buildApartmentPerformanceReport(month, month);
        const assistant = getAssistantMonthSummary({ type: 'month', label: month, months: [month] });
        return {
            stats: { due: stats.dueCents, paid: stats.paidCents, cash: stats.cashCents, prior: stats.priorBalanceCents, counted: stats.countedCents, rate: stats.rate },
            dashboard,
            periodRow: period.months[0].rate,
            periodTotal: period.totals.rate,
            periodPrior: period.totals.priorBalanceCents,
            apartments: apartments.totals.rate,
            assistant: assistant.collectionRate
        };
    });
    expect(out.stats).toEqual({ due: 250000, paid: 200000, cash: 180000, prior: 20000, counted: 160000, rate: 64 });
    expect(out.dashboard).toBe('64%')
    expect(out.periodRow).toBe(64);
    expect(out.periodTotal).toBe(64);
    expect(out.apartments).toBe(64);
    expect(out.assistant).toBe(64);
    // The month row closes: net due = counted paid + still unpaid, with the prior balance in its own column.
    expect(out.periodPrior).toBe(20000);
});
