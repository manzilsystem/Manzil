const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// إشعار قرار البلاغ بقى وراه فعل: القبول بيفتح «إيصالات دفعاتك» والرفض بيفتح «بلاغات الدفع».
// التست بيشتغل على البوابة الحقيقية بكود التطبيق الحقيقي وبيانات في المتصفح.

async function renderOwner(page, actionPath) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(path => {
        window.currentUserRole = 'owner';
        activeSession = { user: { id: 'owner-action-test' } };
        window.currentResidentId = 'owner-action-test';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.residents = [{ id: 'owner-action-test', name: 'مالك تجريبي', apartmentNumber: '12', floor: 1, monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = [{ id: 'pay-action1', residentId: 'owner-action-test', amount: 600, month: '2026-11', date: '2026-11-04', paymentMethod: 'cash' }];
        state.expenses = [];
        state.adjustments = [];
        state.notices = [];
        state.ownerPaymentReports = [{ id: 'rep-action1', residentId: 'owner-action-test', amount: 400, month: '2026-11', status: 'rejected', decisionReason: 'الصورة مش واضحة', createdAt: '2026-11-08T09:00:00.000Z' }];
        state.ownerNotifications = [{
            id: 'notif-action1',
            kind: 'payment',
            title: 'بلاغ دفعتك اتقبل',
            body: 'اتقبل بلاغ الدفعة بمبلغ 600.00 ج.م عن نوفمبر 2026، واتسجلت في تحصيلات العمارة.',
            actionPath: path,
            readAt: null,
            createdAt: '2026-11-09T09:00:00.000Z'
        }];
        window.renderAll();
        window.renderOwnerPortal();
    }, actionPath);
    await expect(page.locator('#ownerPortal')).toBeVisible();
    // المستخدم بيفتح لوحة الجرس الأول، وبعدها بيشوف الزرار جوّه القائمة.
    await page.evaluate(() => { window.renderOwnerNotificationsBell(); window.toggleOwnerNotificationsMenu(true); });
    await expect(page.locator('#ownerNotificationsMenu')).not.toHaveClass(/hidden/);
}

test('an accepted report notification opens the owner receipts', async ({ page }) => {
    await renderOwner(page, '#owner-receipts');
    const action = page.locator('#ownerNotificationsMenu [data-action="openOwnerNotificationTarget"]');
    await expect(action).toHaveCount(1);
    await expect(action).toHaveText('اعرض إيصالك');
    await expect(page.locator('#ow-panel-rcpt')).toHaveClass(/is-closed/);
    await action.click();
    await expect(page.locator('#ow-panel-rcpt')).not.toHaveClass(/is-closed/);
    await expect.poll(async () => page.evaluate(() => {
        const rect = document.getElementById('ownerReceiptsTitle')?.getBoundingClientRect();
        return Boolean(rect) && rect.top >= -20 && rect.top < window.innerHeight;
    })).toBe(true);
});

test('a rejected report notification opens the owner reports', async ({ page }) => {
    await renderOwner(page, '#owner-reports');
    const action = page.locator('#ownerNotificationsMenu [data-action="openOwnerNotificationTarget"]');
    await expect(action).toHaveText('اعرض بلاغك');
    await action.click();
    await expect(page.locator('#ow-panel-reports')).not.toHaveClass(/is-closed/);
    await expect(page.locator('#ownerPaymentReportsTitle')).toBeVisible();
});

test('a notification without an action shows no action button', async ({ page }) => {
    await renderOwner(page, '');
    await expect(page.locator('#ownerNotificationsMenu .ow-notif')).toHaveCount(1);
    await expect(page.locator('#ownerNotificationsMenu [data-action="openOwnerNotificationTarget"]')).toHaveCount(0);
});
