const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

async function seedNotifications(page, readAt) {
    await loadShell(page);
    await page.waitForFunction(() => typeof renderManagerNotifications === 'function');
    await page.evaluate(shouldRead => {
        currentUserRole = 'manager';
        activeSession = { user: { id: 'manager-test' } };
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.managerNotifications = [
            { id: 'n1', title: 'مصروف جديد', body: 'تم تعديل مصروف', createdAt: new Date().toISOString(), readAt: shouldRead ? new Date().toISOString() : null }
        ];
        renderManagerNotifications();
    }, readAt);
}

test('the manager bell exposes its unread count in the accessible name', async ({ page }) => {
    await seedNotifications(page, false);

    // الشارة رقم لوحده في دايرة: لاتيني، عشان «٥» عربي-هندي بتتقري صفر.
    await expect(page.locator('#managerNotificationsBadge')).toHaveText('1');
    await expect(page.locator('#managerNotificationsBtn'))
        .toHaveAttribute('aria-label', /إشعارات المدير.*1/);
    await expect(page.getByRole('button', { name: /إشعارات المدير.*1/ })).toHaveCount(1);

    await page.evaluate(() => {
        state.managerNotifications[0].readAt = new Date().toISOString();
        renderManagerNotifications();
    });
    await expect(page.locator('#managerNotificationsBadge')).toBeHidden();
    await expect(page.locator('#managerNotificationsBtn'))
        .toHaveAttribute('aria-label', 'إشعارات المدير');
});

test('the bell orders money first and groups repeats behind one counter', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof renderManagerNotifications === 'function');
    await page.evaluate(() => {
        currentUserRole = 'manager';
        activeSession = { user: { id: 'manager-test' } };
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        const now = Date.now();
        state.managerNotifications = [
            { id: 'r1', kind: 'backup_stale', title: 'نسخة متأخرة', body: 'النسخة اتأخرت', createdAt: new Date(now).toISOString(), readAt: null },
            { id: 'm1', kind: 'expense', title: 'مصروف قديم', body: 'مصروف', createdAt: new Date(now - 90000).toISOString(), readAt: null },
            { id: 'm2', kind: 'expense', title: 'مصروف جديد', body: 'مصروف', createdAt: new Date(now - 30000).toISOString(), readAt: null },
            { id: 'p1', kind: 'payment', title: 'دفعة اتسجلت', body: 'دفعة', createdAt: new Date(now - 60000).toISOString(), readAt: null }
        ];
        renderManagerNotifications();
        toggleManagerNotifications(true);
    });

    const rows = page.locator('#managerNotificationsMenu .manager-notification-row');
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText('مصروف جديد');
    await expect(rows.nth(1)).toContainText('نسخة متأخرة');

    const counter = page.locator('#managerNotificationsMenu [data-action="toggleManagerNotificationGroup"]');
    await expect(counter).toHaveCount(1);
    await counter.click();
    // money group = the two expenses + the payment, newest first, then the review row
    const expanded = page.locator('#managerNotificationsMenu .manager-notification-row');
    await expect(expanded).toHaveCount(4);
    await expect(expanded.nth(1)).toContainText('دفعة اتسجلت');
    await expect(expanded.nth(2)).toContainText('مصروف قديم');
    await expect(expanded.nth(3)).toContainText('نسخة متأخرة');
});
