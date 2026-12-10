const { test } = require('@playwright/test');
const { loadShell } = require('./helpers');
const fixture = {
    month: '2026-11', time_zone: 'Africa/Cairo', reconciled: true,
    totals: { opening_balance: 1000, income: 500, expenses: 200, transfers_in: 0, transfers_out: 0, net_movement: 300, closing_balance: 1300 },
    accounts: {
        main: { opening_balance: 700, income: 500, expenses: 200, transfers_in: 0, transfers_out: 0, net_movement: 300, closing_balance: 1000 },
        development: { opening_balance: 300, income: 0, expenses: 0, transfers_in: 0, transfers_out: 0, net_movement: 0, closing_balance: 300 }
    }
};
test('probe', async ({ page }) => {
    page.on('console', m => { if (m.type() === 'error') console.log('PAGEERR ' + m.text().slice(0, 200)); });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function');
    const out = await page.evaluate(async (data) => {
        currentUserRole = 'manager';
        activeBuildingId = 'b1';
        supabaseClient.rpc = async (fn, params) => ({ data: Object.assign({}, data, { month: params.p_month }), error: null });
        const select = document.getElementById('monthlyCloseMonthSelect');
        return { months: [...select.options].map(o => o.value).slice(0, 4), selected: select.value, key: typeof monthLabelToKey === 'function' ? monthLabelToKey(select.value) : 'no-fn' };
    }, fixture);
    console.log(JSON.stringify(out));
    const after = await page.evaluate(async () => {
        await loadMonthlyCloseReport();
        return {
            status: document.getElementById('monthlyCloseReportStatus').textContent,
            csvDisabled: document.getElementById('monthlyCloseCsvBtn').disabled,
            report: !!monthlyCloseLastReport
        };
    });
    console.log(JSON.stringify(after));
});
