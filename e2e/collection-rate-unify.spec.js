const { test, expect } = require('@playwright/test');
const { loadShell, loadAssistant } = require('./helpers');
const { freezeClock } = require('./export-parity-collect');

// One fixture (Nov 2026, three apartments, 1000 due each) read by every screen that shows a collection rate.
// A paid 1400 (an advance), B paid 400 plus a 200 prior balance, C paid nothing and has a 500 waiver.
// Rule: sum of min(paid, due) / sum of net due = (1000 + 600 + 0) / (1000 + 1000 + 500) = 64%.
test('dashboard, period report, apartments performance and Amm Abdo give the same collection rate', async ({ page }) => {
    test.setTimeout(90_000);
    await freezeClock(page);
    await loadShell(page);
    await loadAssistant(page);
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
        const curve = window.MANZIL_COLLECTION_CURVE_REPORT.buildCollectionCurveReport(month, month);
        return {
            curveRate: curve.settledRate,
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
    expect(out.dashboard).toBe('64٪')
    expect(out.periodRow).toBe(64);
    expect(out.periodTotal).toBe(64);
    expect(out.apartments).toBe(64);
    expect(out.assistant).toBe(64);
    // The collection curve report reads the same rate: the advance of A does not lift B or C, and B's prior balance counts.
    expect(out.curveRate).toBe(64);
    // The month row closes: net due = counted paid + still unpaid, with the prior balance in its own column.
    expect(out.periodPrior).toBe(20000);
});

test('the apartments summary card and the annual summary read the same rate as the dashboard', async ({ page }) => {
    test.setTimeout(90_000);
    await freezeClock(page);
    await loadShell(page);
    await loadAssistant(page);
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
        state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'prior_balance', effectiveMonth: '2026-11-01', amount: 200, reason: 'x' }];
        state.priorBalanceEnabled = true;
        renderAll();
        const digits = text => String(text || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
        const bar = document.querySelector('#residentsSummary .map-progress');
        const annual = buildAnnualSummaryReport(2026);
        const row = annual.rows.find(item => item.key === '2026-11-01');
        const curve = window.MANZIL_COLLECTION_CURVE_REPORT.buildCollectionCurveReport(month, month);
        return { card: digits(bar?.getAttribute('aria-label')), annual: row.pct, stats: getMonthCollectionStats(month).rate, curve: curve.settledRate };
    });
    // (1000 + 600 + 0) / 3000 = 53%; the advance of A (400 over) must not lift B or C.
    expect(out.stats).toBe(53);
    expect(out.card).toContain('53');
    expect(out.annual).toBe(53);
    expect(out.curve).toBe(53);
});

test('every collection figure is named «المسدد» with its cash and prior-balance parts', async ({ page }) => {
    test.setTimeout(90_000);
    await freezeClock(page);
    await loadShell(page);
    await loadAssistant(page);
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
        state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'prior_balance', effectiveMonth: '2026-11-01', amount: 200, reason: 'x' }];
        state.priorBalanceEnabled = true;
        renderAll();
        const period = renderPeriodReportHtml(buildPeriodReport(month, month));
        const apartments = renderApartmentsHtml(buildApartmentPerformanceReport(month, month));
        const dashboard = String(document.querySelector('[aria-labelledby="monthSummaryTitle"]')?.textContent || '');
        const tile = text => {
            const match = String(text).match(/data-label="المسدد"[\s\S]*?<\/td>/);
            return match ? match[0] : '';
        };
        return {
            dashboardHasNote: dashboard.includes('المسدد') && dashboard.includes('رصيد سابق'),
            periodTile: tile(period),
            // The apartments card splits «المسدد» by the collection rule: counted against due + the unallocated excess.
            apartmentsHasSplit: apartments.includes('منه على المستحق') && apartments.includes('منه زيادة غير مخصصة')
                && apartments.includes('منه رصيد سابق'),
            apartmentsHasCashLine: apartments.includes('منه نقدي'),
            periodCashColumn: period.includes('المحصّل نقدًا'),
            periodPriorColumn: period.includes('رصيد سابق مسدد')
        };
    });
    expect(out.dashboardHasNote).toBe(true);
    // The period tile is cash + prior balance, and it says so under the number.
    expect(out.periodTile).toContain('منه نقدي');
    expect(out.periodTile).toContain('منه رصيد سابق');
    expect(out.apartmentsHasSplit).toBe(true);
    expect(out.apartmentsHasCashLine).toBe(false);
    expect(out.periodCashColumn).toBe(true);
    expect(out.periodPriorColumn).toBe(true);
});
