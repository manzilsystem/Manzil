const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// الصور بتتحفظ تحت test-results مش في مجلد خارجي، والمجلد بيتعمل لو مش موجود.
const SHOT_DIR = process.env.ZERO_FIGURE_SHOTS || path.join(__dirname, '..', 'test-results', 'b2-zero');
fs.mkdirSync(SHOT_DIR, { recursive: true });

test.use({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });

async function seed(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof renderAll === 'function' && typeof renderOwnerPortal === 'function');
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الاختبار';
        state.managerName = 'مدير الاختبار';
        state.startingBalance = 0;
        state.residents = [{
            id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 0, floor: 1,
            createdAt: '2024-01-01T00:00:00.000Z'
        }];
        state.income = [];
        state.expenses = [];
        state.notices = [];
        state.auditLogs = [];
        state.cashTransfers = [];
        state.cashAccountBalances = { main: 0, development: 0, emergency: 0 };
        window.saveWithRollback = async () => true;
        window.currentUserRole = 'manager';
        renderAll();
    });
}

test('a zero figure is wrapped so it reads as a zero, not a dot', async ({ page }) => {
    await seed(page);
    const income = page.locator('#totalIncomeDisplay');
    await expect(income).toHaveText('٠ ج.م');
    expect(await income.innerHTML()).toContain('<span class="fig-zero">٠</span>');
    await page.locator('#totalIncomeDisplay').screenshot({ path: `${SHOT_DIR}/dashboard-after.png` });

    await page.evaluate(() => {
        state.income = [{ id: 'i1', residentId: 'r1', month: getCurrentMonth(), amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: new Date().toISOString() }];
        renderAll();
    });
    expect(await income.innerHTML()).toBe('١٠٠ ج.م');
});

test('the owner figure for a month with nothing paid is wrapped too', async ({ page }) => {
    await seed(page);
    await page.evaluate(() => {
        window.currentUserRole = 'owner';
        window.currentResidentId = 'r1';
        document.body.classList.add('owner-mode');
        renderAll();
        renderOwnerPortal();
    });
    const figures = page.locator('.ow-figures dd').first();
    await expect(figures).toContainText('٠');
    expect(await figures.innerHTML()).toContain('fig-zero');
    await page.locator('.ow-figures dd').first().screenshot({ path: `${SHOT_DIR}/owner-figures-after.png` });
});
