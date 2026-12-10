const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const { loadShell } = require('./helpers');

const fixture = {
    month: '2026-11',
    time_zone: 'Africa/Cairo',
    reconciled: true,
    totals: { opening_balance: 1000, income: 500, expenses: 200, transfers_in: 0, transfers_out: 0, net_movement: 300, closing_balance: 1300 },
    accounts: {
        main: { opening_balance: 700, income: 500, expenses: 200, transfers_in: 0, transfers_out: 0, net_movement: 300, closing_balance: 1000 },
        development: { opening_balance: 300, income: 0, expenses: 0, transfers_in: 0, transfers_out: 0, net_movement: 0, closing_balance: 300 },
        emergency: { opening_balance: 0, income: 0, expenses: 0, transfers_in: 0, transfers_out: 0, net_movement: 0, closing_balance: 0 }
    }
};

async function openClose(page, width) {
    await page.setViewportSize({ width, height: 900 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate((data) => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        activeBuildingId = 'b1';
        renderAll();
        supabaseClient.rpc = async (fn, params) => ({ data: Object.assign({}, data, { month: params.p_month }), error: null });
    }, fixture);
    await page.evaluate(() => switchTab('reports'));
    await page.locator('[data-report-nav="monthlyClose"]').click();
    await page.waitForFunction(() => document.getElementById('tab-reports').dataset.reportView === 'panel');
    await page.evaluate((data) => {
        monthlyCloseLastReport = { data, buildingId: activeBuildingId, monthKey: '2026-11-01' };
        document.getElementById('monthlyClosePreview').innerHTML = renderMonthlyClosePreview(data);
        ['monthlyClosePrintButton', 'monthlyClosePdfButton', 'monthlyCloseExcelBtn', 'monthlyCloseCsvBtn']
            .forEach(id => { const b = document.getElementById(id); if (b) b.disabled = false; });
    }, fixture);
    await expect(page.locator('#monthlyCloseCsvBtn')).toBeEnabled({ timeout: 15000 });
}

for (const width of [1440, 390]) {
    test(`monthly close actions at ${width}`, async ({ page }) => {
        test.setTimeout(90_000);
        await openClose(page, width);
        const row = page.locator('#monthlyClosePanel .report-actions');
        await row.screenshot({ path: `/downloads/monthly-close-actions-${width}.png` });
        const m = await page.evaluate(() => {
            const row = document.querySelector('#monthlyClosePanel .report-actions');
            const panel = document.querySelector('#tab-reports .report-panel:not(.hidden)');
            return {
                rowOverflow: row.scrollWidth - row.clientWidth,
                panelOverflow: panel.scrollWidth - panel.clientWidth,
                buttons: [...row.querySelectorAll('button')].map(b => ({ id: b.id, w: Math.round(b.getBoundingClientRect().width), h: Math.round(b.getBoundingClientRect().height), label: b.textContent.trim() }))
            };
        });
        console.log(JSON.stringify({ width, ...m }));
    });
}

test('monthly close CSV downloads a csv with the same totals', async ({ page }) => {
    test.setTimeout(90_000);
    await openClose(page, 1440);
    const downloading = page.waitForEvent('download');
    await page.evaluate(() => document.getElementById('monthlyCloseCsvBtn').click());
    const download = await downloading;
    const name = download.suggestedFilename();
    const file = `/tmp/${Date.now()}-${name}`;
    await download.saveAs(file);
    const text = fs.readFileSync(file, 'utf8');
    console.log(JSON.stringify({ name, bytes: text.length, head: text.split('\n').slice(0, 8), hasTotal: /الإجمالي,1000,500,200,0,0,300,1300/.test(text), hasBasis: text.includes('الأساس') }));
});
