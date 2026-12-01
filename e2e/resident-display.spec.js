const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

test('resident card and owner profile show Arabic digits without empty separators', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderResidentsGrid === 'function' && typeof window.renderOwnerPortal === 'function');
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.currentUserRole = 'manager';
        state.buildingName = 'برج الاختبار';
        state.defaultSubscription = 100;
        state.floorCount = 2;
        state.apartmentsPerFloor = 10;
        state.residents = [
            { id: 'with-phone', name: 'مالك برقم', apartmentNumber: '7', floor: '2', phone: '01012345678', monthlyAmount: 100, subscriptionRates: [], billingStartMonth: '2026-11-01', createdAt: '2025-01-01T00:00:00Z' },
            { id: 'no-phone', name: 'مالك بدون رقم', apartmentNumber: '8', floor: '2', phone: '', monthlyAmount: 100, subscriptionRates: [], billingStartMonth: '2026-11-01', createdAt: '2025-01-01T00:00:00Z' },
        ];
        state.income = [{ id: 'paid-no-phone', residentId: 'no-phone', month: 'نوفمبر 2026', amount: 100, paymentMethod: 'cash', date: '2026-11-02T00:00:00Z' }];
        state.expenses = []; state.adjustments = []; state.notices = []; state.ownerNotifications = [];
        renderAll();
        switchTab('residents');
        renderResidentsGrid();
    });
    const card = page.locator('#residentsGrid .app-card').filter({ hasText: 'مالك بدون رقم' });
    await expect(card).toContainText('الدور ٢');
    await expect(card).not.toContainText('٢ ·');
    await expect(card.locator('.w-11')).toHaveText('٨');
    await expect(card).toContainText('الاشتراك١٠٠');
    await expect(card).toContainText('المتأخرات٠');
    await card.screenshot({ path: test.info().outputPath('manzil-card-after.png') });

    await page.evaluate(() => {
        window.currentUserRole = 'owner';
        window.currentResidentId = 'no-phone';
        document.body.classList.add('owner-mode');
        window.renderOwnerPortal();
    });
    const ownerPortal = page.locator('#ownerPortal');
    await expect(ownerPortal).toContainText('الشقة ٨ • برج الاختبار');
    await expect(ownerPortal).toContainText('اشتراكك الشهري ١٠٠');
    await expect(ownerPortal).toContainText('٠ ج.م');
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(4500);
    await page.screenshot({ path: test.info().outputPath('manzil-owner-after.png'), fullPage: true });
});
