const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// كل نوع إشعار وراه فعل حقيقي، والجرس والـpush بيفتحوا نفس الحاجة بالظبط
// (routeNotificationAction في js/access.js). كل تست بيدوس فعلًا على صف الجرس،
// وبعدها بيبعت نفس رسالة الـpush اللي الـservice worker بيبعتها، ويتأكد إن الاتنين
// فتحوا نفس الوجهة.

const EXPENSE_ID = 'exp-route-1';

const SEED = notification => {
    currentUserRole = 'manager';
    activeSession = { user: { id: 'manager-route-test' } };
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    state.buildingName = 'عمارة النور';
    state.managerName = 'محمد عادل';
    state.residents = [{ id: 'r-route-1', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 150, phone: '01000000000', createdAt: '2024-01-01T00:00:00.000Z' }];
    state.income = [];
    state.expenses = [{
        id: 'exp-route-1', title: 'صيانة أسانسير', amount: 450, date: '2026-11-05',
        month: '2026-11', cashAccountCode: 'main', category: 'maintenance', createdAt: '2026-11-05T09:00:00.000Z'
    }];
    state.managerNotifications = [{
        id: 'n-route-1',
        kind: notification.kind,
        title: notification.title,
        body: notification.body,
        actionPath: notification.actionPath,
        readAt: null,
        createdAt: '2026-11-10T09:00:00.000Z'
    }];
    renderAll();
    renderManagerNotifications();
    toggleManagerNotifications(true);
};

async function seed(page, notification) {
    await loadShell(page);
    await page.waitForFunction(() => typeof renderManagerNotifications === 'function');
    await page.evaluate(SEED, notification);
    await expect(page.locator('#managerNotificationsMenu .manager-notification-row')).toHaveCount(1);
}

/** نفس الرسالة اللي js/push-sw.js بيبعتها لصفحة التطبيق لما المستخدم يدوس على إشعار الـpush. */
async function pushOpen(page, path) {
    await page.evaluate(target => {
        navigator.serviceWorker.dispatchEvent(new MessageEvent('message', {
            data: { type: 'manzil-push-open', path: target }
        }));
    }, path);
}

const CASES = [
    {
        name: 'expense',
        notification: {
            kind: 'expense',
            title: 'تم تسجيل مصروف',
            body: 'تم تسجيل مصروف بقيمة 450.00 ج.م — صيانة أسانسير لشهر 2026-11.',
            actionPath: `#expense-${EXPENSE_ID}`
        },
        async assert(page) {
            await expect(page.locator('#dashboardDetailModal')).toBeVisible();
            await expect(page.locator('#dashDetailSub')).toContainText('مصروف');
            await expect(page.locator('#dashDetailSummary')).toContainText('٤٥٠');
        },
        cleanup: page => page.evaluate(() => closeModal('dashboardDetailModal'))
    },
    {
        name: 'review_needed',
        notification: {
            kind: 'review_needed',
            title: 'فيه بلاغ دفع مستني قرارك',
            body: 'بلاغ واحد بانتظار قرارك. افتح البلاغات وقرر: تقبله ولا ترفضه.',
            actionPath: '/?tab=reports&report=arrears'
        },
        async assert(page) {
            await expect(page.locator('#tab-reports')).toBeVisible();
            await expect(page.locator('#tab-dashboard')).toBeHidden();
            await expect.poll(() => page.evaluate(() => document.getElementById('ownerReportsQueue')?.classList.contains('is-highlight') || false))
                .toBe(true);
        },
        cleanup: page => page.evaluate(() => switchTab('dashboard'))
    },
    {
        name: 'backup_stale',
        notification: {
            kind: 'backup_stale',
            title: 'النسخة الاحتياطية اتأخرت',
            body: 'بقالها أكتر من ٧ أيام من غير نسخة احتياطية.',
            actionPath: '#settings-backup'
        },
        async assert(page) {
            await expect(page.locator('#settingsModal')).toBeVisible();
            await expect(page.locator('#settings-panel-backup')).toBeVisible();
            await expect(page.locator('#settingsCurrentSectionTitle')).toHaveText('النسخ الاحتياطي');
        },
        cleanup: page => page.evaluate(() => closeModal('settingsModal'))
    },
    {
        name: 'announcement',
        notification: {
            kind: 'announcement',
            title: 'أخطاء متكررة في التطبيق',
            body: 'فيه أخطاء بتتكرر على الأجهزة.',
            actionPath: '#settings-notifications'
        },
        async assert(page) {
            await expect(page.locator('#settingsModal')).toBeVisible();
            await expect(page.locator('#settings-panel-notifications')).toBeVisible();
            await expect(page.locator('#settingsCurrentSectionTitle')).toHaveText('الإشعارات');
        },
        cleanup: page => page.evaluate(() => closeModal('settingsModal'))
    },
    {
        name: 'collection_due',
        notification: {
            kind: 'collection_due',
            title: 'وقت تذكيرات المتأخرات',
            body: 'عدّى ميعاد اشتراك نوفمبر، وفيه شقق ممكن تكون لسه ما دفعتش.',
            actionPath: '#arrears-reminders'
        },
        async assert(page) {
            await expect(page.locator('#arrearsRemindersModal')).toBeVisible();
        },
        cleanup: page => page.evaluate(() => closeModal('arrearsRemindersModal'))
    }
];

for (const item of CASES) {
    test(`${item.name}: the bell and the push open the same page`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 900 });
        await seed(page, item.notification);

        await page.locator('#managerNotificationsMenu .manager-notification-row').first().click();
        await item.assert(page);

        await item.cleanup(page);
        await pushOpen(page, item.notification.actionPath);
        await item.assert(page);
    });
}

test('an unknown path opens the notifications instead of doing nothing', async ({ page }) => {
    await seed(page, {
        kind: 'announcement',
        title: 'إشعار بمسار قديم',
        body: 'مسار مش معروف.',
        actionPath: '#tab-nowhere'
    });
    await page.locator('#managerNotificationsMenu .manager-notification-row').first().click();
    // القايمة بترجع تفتح تاني — يعني الضغط ماراحش على تاب مش موجود وسكت.
    await expect(page.locator('#managerNotificationsMenu')).toBeVisible();
    await expect(page.locator('#managerNotificationsMenu .manager-notification-row')).toHaveCount(1);
    // ونفس المسار من الـpush بيفتح القايمة كمان.
    await page.evaluate(() => closeManagerNotifications());
    await expect(page.locator('#managerNotificationsMenu')).toBeHidden();
    await pushOpen(page, '#tab-nowhere');
    await expect(page.locator('#managerNotificationsMenu')).toBeVisible();
});

test('an expense that is no longer loaded falls back to the notifications', async ({ page }) => {
    await seed(page, CASES[0].notification);
    await page.evaluate(() => { state.expenses = []; });
    await page.locator('#managerNotificationsMenu .manager-notification-row').first().click();
    await expect(page.locator('#dashboardDetailModal')).toBeHidden();
    await expect(page.locator('#managerNotificationsMenu')).toBeVisible();
});

// بوابة المالك: نفس الراوتر، والدور بيحدد الوجهة.
async function seedOwner(page, actionPath) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(path => {
        currentUserRole = 'owner';
        currentResidentId = 'owner-route-test';
        activeSession = { user: { id: 'owner-route-test' } };
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.residents = [{ id: 'owner-route-test', name: 'مالك تجريبي', apartmentNumber: '12', floor: 1, monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = [{ id: 'pay-route1', residentId: 'owner-route-test', amount: 600, month: '2026-11', date: '2026-11-04', paymentMethod: 'cash' }];
        state.expenses = [];
        state.adjustments = [];
        state.notices = [];
        state.ownerPaymentReports = [{ id: 'rep-route1', residentId: 'owner-route-test', amount: 400, month: '2026-11', status: 'rejected', decisionReason: 'الصورة مش واضحة', createdAt: '2026-11-08T09:00:00.000Z' }];
        state.ownerNotifications = [{
            id: 'notif-route1',
            kind: 'payment',
            title: 'بلاغ دفعتك اتقبل',
            body: 'اتقبل بلاغ الدفعة بمبلغ 600.00 ج.م عن نوفمبر 2026.',
            actionPath: path,
            readAt: null,
            createdAt: '2026-11-09T09:00:00.000Z'
        }];
        renderAll();
        renderOwnerPortal();
        // القائمة بقت جوّه لوحة الجرس: بنفتحها زي ما المالك بيفتحها.
        renderOwnerNotificationsBell();
        toggleOwnerNotificationsMenu(true);
    }, actionPath);
    await expect(page.locator('#ownerPortal')).toBeVisible();
    await expect(page.locator('#ownerNotificationsMenu')).not.toHaveClass(/hidden/);
}

test('an owner payment notification opens the receipts, from the bell and from a push', async ({ page }) => {
    await seedOwner(page, '#owner-receipts');
    const action = page.locator('#ownerNotificationsMenu [data-action="openOwnerNotificationTarget"]');
    await expect(action).toHaveText('اعرض إيصالك');
    await action.click();
    await expect(page.locator('#ow-panel-rcpt')).not.toHaveClass(/is-closed/);

    await page.evaluate(() => setOwnerSectionOpen('rcpt', false));
    await pushOpen(page, '#owner-receipts');
    await expect(page.locator('#ow-panel-rcpt')).not.toHaveClass(/is-closed/);
});

test('an owner report decision opens the payment reports, from the bell and from a push', async ({ page }) => {
    await seedOwner(page, '#owner-reports');
    const action = page.locator('#ownerNotificationsMenu [data-action="openOwnerNotificationTarget"]');
    await expect(action).toHaveText('اعرض بلاغك');
    await action.click();
    await expect(page.locator('#ow-panel-reports')).not.toHaveClass(/is-closed/);

    await page.evaluate(() => setOwnerSectionOpen('reports', false));
    await pushOpen(page, '#owner-reports');
    await expect(page.locator('#ow-panel-reports')).not.toHaveClass(/is-closed/);
});
