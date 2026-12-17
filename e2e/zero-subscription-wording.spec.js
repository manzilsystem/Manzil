const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

const SHOT_DIR = process.env.ZERO_SUB_SHOTS || 'test-results/zero-subscription';
require('node:fs').mkdirSync(SHOT_DIR, { recursive: true });

test.use({ viewport: { width: 360, height: 900 }, deviceScaleFactor: 2 });

async function seed(page, role) {
    await loadShell(page);
    await page.waitForFunction(() => typeof renderAll === 'function' && typeof renderOwnerPortal === 'function');
    await page.evaluate(seedRole => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الاختبار';
        state.managerName = 'مدير الاختبار';
        state.managerPhone = '01000000000';
        state.startingBalance = 0;
        state.residents = [
            { id: 'r8', name: 'سامي', apartmentNumber: '8', monthlyAmount: 0, floor: 1, phone: '01000000001', createdAt: '2024-01-01T00:00:00.000Z' },
            { id: 'r9', name: 'منى', apartmentNumber: '9', monthlyAmount: 500, floor: 1, phone: '01000000002', createdAt: '2024-01-01T00:00:00.000Z' }
        ];
        state.income = [];
        state.expenses = [];
        state.notices = [];
        state.auditLogs = [];
        state.cashTransfers = [];
        state.cashAccountBalances = { main: 0, development: 0, emergency: 0 };
        window.saveWithRollback = async () => true;
        if (seedRole === 'owner') {
            window.currentUserRole = 'owner';
            window.currentResidentId = 'r8';
            document.body.classList.add('owner-mode');
            renderAll();
            renderOwnerPortal();
        } else {
            window.currentUserRole = 'manager';
            renderAll();
        }
    }, role);
}

test('an apartment with no subscription says so in MSA and offers no payment report', async ({ page }) => {
    await seed(page, 'owner');
    await expect(page.locator('.ow-ring-number')).toHaveText('مفيش');
    // مفيش مستحق ⇒ مفيش زر بلاغ خالص، وبدله سطر بيشرح.
    await expect(page.locator('.ow-cta [data-action="openOwnerPaymentReport"]')).toHaveCount(0);
    await expect(page.locator('.ow-cta')).toContainText('مفيش مبلغ مستحق عليك دلوقتي');
    await page.locator('.ow-cta').scrollIntoViewIfNeeded();
    await page.locator('.ow-cta').screenshot({ path: `${SHOT_DIR}/owner-cta-360.png` });
});

