const fs = require('node:fs');
const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The same «٠» problem the dashboard had shows up in the cashbox balances, the income/expense
// result totals and the two remaining apartment-map figures. Only a lone zero is wrapped.

const SHOT_DIR = process.env.ZERO_FIGURE_REST_SHOTS || 'test-results/zero-figure-rest';

test.use({ viewport: { width: 390, height: 1400 }, deviceScaleFactor: 2 });

async function seed(page) {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await loadShell(page);
    await page.waitForFunction(() => typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        state.managerName = 'محمد عادل';
        state.startingBalance = 0;
        state.residents = [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '3', monthlyAmount: 0, floor: 1, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = [];
        state.expenses = [];
        state.notices = [];
        state.auditLogs = [];
        state.cashTransfers = [];
        state.cashAccountBalances = { main: 0, development: 0, emergency: 0 };
        window.saveWithRollback = async () => true;
        renderAll();
    });
}

test('a zero balance reads as a zero, and a real balance stays plain text', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => switchTab('cashbox'));
    const total = page.locator('#cashBalance-total');
    await expect(total).toHaveText('٠ ج.م');
    expect(await total.innerHTML()).toContain('<span class="fig-zero">٠</span>');
    await total.screenshot({ path: `${SHOT_DIR}/cashbox-zero-after.png` });

    await page.evaluate(() => {
        state.cashAccountBalances = { main: 500, development: 20, emergency: 30 };
        renderAll();
    });
    await expect(total).toHaveText('٥٥٠ ج.م');
    // العملة بقت في span بنمط الـDS، فالتست بيتأكد من الـspan بدل النص الحرفي
    expect(await total.innerHTML()).toContain('<span class="ds-amount__currency">ج.م</span>');
});

test('the income and expense result totals wrap a zero, and the counts too', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => switchTab('income'));
    const incomeTotal = page.locator('#incomeResultsSummary .income-stat-total .income-stat-value');
    await expect(incomeTotal).toHaveText('٠ ج.م');
    expect(await incomeTotal.innerHTML()).toContain('fig-zero');
    const incomeCount = page.locator('#incomeResultsSummary .income-stat:not(.income-stat-total) .income-stat-value');
    expect(await incomeCount.innerHTML()).toContain('fig-zero');
    await page.locator('#incomeResultsSummary').screenshot({ path: `${SHOT_DIR}/income-summary-zero-after.png` });

    await page.evaluate(() => {
        state.income = [{ id: 'i1', residentId: 'r1', month: getCurrentMonth(), amount: 150, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: new Date().toISOString() }];
        renderAll();
    });
    await expect(incomeTotal).toHaveText('١٥٠ ج.م');
    // المبلغ بقى بالشكل الموحّد (.ds-amount والعملة في span جواه)، فالتست بيتأكد من الشكل
    // ومن إن الصفر الكبير مش ملفوف في fig-zero — بدل ما يقارن النص الحرفي.
    const incomeTotalHtml = await incomeTotal.innerHTML();
    expect(incomeTotalHtml).toContain('<span class="ds-amount ds-amount--inherit">');
    expect(incomeTotalHtml).toContain('<span class="ds-amount__currency">ج.م</span>');
    expect(incomeTotalHtml).not.toContain('fig-zero');
    expect(await incomeCount.innerHTML()).toBe('١');
});

test('the two remaining apartment-map figures wrap their zero', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => switchTab('residents'));
    const collected = page.locator('.map-figure').nth(1).locator('strong');
    const overdue = page.locator('.map-figure').nth(2).locator('strong');
    expect(await collected.innerHTML()).toContain('fig-zero');
    expect(await overdue.innerHTML()).toContain('fig-zero');
    await page.locator('.map-figure').nth(1).screenshot({ path: `${SHOT_DIR}/map-collected-zero-after.png` });
});
