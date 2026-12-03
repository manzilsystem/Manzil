const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

const SHOT_DIR = process.env.ZERO_SUB_SHOTS || '/downloads/b4-zero-sub';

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

test('an apartment with no subscription says so in MSA and keeps the report button quiet', async ({ page }) => {
    await seed(page, 'owner');
    await expect(page.locator('.ow-ring-number')).toHaveText('لا مستحق');
    await expect(page.locator('.ow-cta .ow-btn')).toHaveClass(/ow-btn-quiet/);
    await page.locator('.ow-cta').scrollIntoViewIfNeeded();
    await page.locator('.ow-cta').screenshot({ path: `${SHOT_DIR}/owner-cta-360.png` });
});

test('the status chips show counts in brackets and hide the zero ones', async ({ page }) => {
    await seed(page, 'manager');
    await page.evaluate(() => switchTab('residents'));
    const texts = await page.locator('#residentStatusChips button').allTextContents();
    expect(texts.some(text => text.includes('معلّقة'))).toBe(false);
    expect(texts.every(text => text.includes('('))).toBe(true);
    await page.locator('#residentStatusChips').screenshot({ path: `${SHOT_DIR}/chips-360.png` });
});
