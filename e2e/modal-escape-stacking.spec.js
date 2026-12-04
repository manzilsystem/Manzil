const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// C1: Escape must close the dialog the user sees on top, not the last dialog in the
// markup. «شيت الشقة» opens «ملف الشقة», and the apartment file sits earlier in the
// document than the sheet that opened it, so DOM order used to close the wrong one.

async function seedManager(page) {
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.managerName = 'مدير الاختبار';
        state.defaultSubscription = 1000;
        state.residents = [{
            id: 'esc-r1', name: 'أحمد سمير', apartmentNumber: '11', floor: 2,
            phone: '01012345678', monthlyAmount: 1000, billingStartMonth: '2026-01-01',
            createdAt: '2026-01-01T00:00:00.000Z'
        }];
        state.income = [{
            id: 'esc-i1', residentId: 'esc-r1', month: 'أكتوبر 2026', amount: 1000,
            purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash',
            date: '2026-10-05T09:00:00.000Z'
        }];
        state.expenses = [];
        state.adjustments = [];
        renderAll();
    });
}

test('Escape closes the apartment file before the sheet that opened it', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof switchTab === 'function' && typeof renderAll === 'function');
    await seedManager(page);

    await page.evaluate(() => switchTab('residents'));
    await page.locator('#residentsGrid .apt-tile').first().click();
    await expect(page.locator('#apartmentSheet')).toBeVisible();
    await page.locator('#apartmentSheetBody [data-action="openResidentProfile"]').click();
    await expect(page.locator('#residentProfileModal')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#residentProfileModal')).toBeHidden();
    await expect(page.locator('#apartmentSheet')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#apartmentSheet')).toBeHidden();
    expect(await page.evaluate(() => document.body.classList.contains('modal-open'))).toBe(false);
});

test('Escape closes a receipt opened over the apartment file first', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof switchTab === 'function' && typeof renderAll === 'function');
    await seedManager(page);

    await page.evaluate(() => switchTab('residents'));
    await page.locator('#residentsGrid .apt-tile').first().click();
    await expect(page.locator('#apartmentSheet')).toBeVisible();
    await page.locator('#apartmentSheetBody [data-action="openResidentProfile"]').click();
    await expect(page.locator('#residentProfileModal')).toBeVisible();
    await page.evaluate(() => openIncomeReceiptModal('esc-i1'));
    await expect(page.locator('#incomeReceiptModal')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#incomeReceiptModal')).toBeHidden();
    await expect(page.locator('#residentProfileModal')).toBeVisible();

    await page.keyboard.press('Escape');
    await expect(page.locator('#residentProfileModal')).toBeHidden();
    await expect(page.locator('#apartmentSheet')).toBeVisible();
});
