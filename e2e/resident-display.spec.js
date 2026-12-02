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
    const tile = page.locator('#residentsGrid .apt-tile').filter({ hasText: 'مالك بدون رقم' });
    // Floor bands start closed on a phone; open floor 2 the way a manager would.
    if (!(await tile.isVisible())) {
        await page.locator('.floor-band[data-floor="2"] .floor-band-head').click();
    }
    await expect(tile).toBeVisible();
    await expect(tile.locator('.apt-tile-num')).toHaveText('٨');
    await expect(tile).toContainText('مسدد');
    await expect(tile).not.toContainText('·');
    await expect(tile.locator('.apt-tile-amount i')).toHaveCount(1);

    // The apartment's own figures live in its sheet, not on the tile.
    await tile.click();
    const sheet = page.locator('#apartmentSheet');
    await expect(sheet).toBeVisible();
    const meta = page.locator('#apartmentSheetMeta');
    await expect(meta).toContainText('الدور ٢');
    await expect(meta).not.toContainText('٢ ·');
    await expect(sheet.locator('.sheet-figure').filter({ hasText: 'الاشتراك' }).locator('strong')).toHaveText('١٠٠');
    await expect(sheet.locator('.sheet-figure').filter({ hasText: 'المتأخرات' }).locator('strong')).toHaveText('٠');
    await sheet.screenshot({ path: test.info().outputPath('manzil-apartment-sheet-after.png') });
    await page.evaluate(() => closeModal('apartmentSheet'));
    await expect(sheet).toBeHidden();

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
