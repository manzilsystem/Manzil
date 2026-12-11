const { test, expect } = require('@playwright/test');
const { loadShell, shotDir } = require('./helpers');

test.use({ deviceScaleFactor: 2 });

const SHOTS = shotDir('c3-owner-notif-band');

// قرار (أ): مفيش سطر إشعارات في بوابة المالك على أي مقاس. لوحة الجرس هي المدخل
// الوحيد، والقائمة كاملة جوّاها (الصفوف + «اعتبر الكل مقروءًا» + الحالة الفاضية).

async function openOwner(page, width) {
    await page.setViewportSize({ width, height: 1000 });
    await loadShell(page);
    await page.waitForFunction(() => typeof renderOwnerPortal === 'function');
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.currentUserRole = 'owner';
        window.currentResidentId = 'r1';
        activeSession = { user: { id: 'u1' } };
        document.body.classList.add('owner-mode');
        state.buildingName = 'عمارة النور';
        state.residents = [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '12', monthlyAmount: 300, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = [];
        state.expenses = [];
        state.notices = [];
        state.ownerNotifications = [
            { id: 'n1', title: 'تم تسجيل دفعة', body: 'استلمنا دفعتك.', createdAt: '2026-11-02T10:00:00Z', readAt: null },
            { id: 'n2', title: 'إشعار قديم', body: 'x', createdAt: '2026-11-01T10:00:00Z', readAt: '2026-11-02T10:00:00Z' }
        ];
        renderAll();
        renderOwnerPortal();
        renderOwnerNotificationsBell();
        const splash = document.getElementById('appSplash');
        if (splash) splash.remove();
    });
    await page.waitForTimeout(150);
}

async function geometry(page) {
    return page.evaluate(() => {
        const portal = document.querySelector('#ownerPortal');
        const bell = document.getElementById('ownerNotificationsBtn');
        const month = portal.querySelector('.ow-month');
        return {
            stripsInPortal: portal.querySelectorAll('.ow-strip, .ow-strip-row, .ow-strip-count').length,
            // زر الجرس في هيدر التطبيق العام (partial الهيدر)، مش في هيدر البوابة.
            bellInHeader: Boolean(bell && bell.closest('header')),
            bellHeight: bell ? Math.round(bell.getBoundingClientRect().height) : 0,
            cardTop: Math.round(month.getBoundingClientRect().top)
        };
    });
}

test('the owner header carries the bell and there is no notification strip on the wide screen', async ({ page }) => {
    await openOwner(page, 1440);
    const wide = await geometry(page);
    expect(wide.stripsInPortal).toBe(0);
    expect(wide.bellInHeader).toBe(true);
    // المقاس الموحّد ٤٤ لكل أزرار الهيدر جاي في PR الهيدر؛ هنا بنتأكد إنه ظاهر وقابل للضغط.
    expect(wide.bellHeight).toBeGreaterThanOrEqual(36);
    // الكارت الرئيسي طلع لفوق من غير سطر الإشعارات.
    expect(wide.cardTop).toBeLessThan(285);
    await page.screenshot({ path: `${SHOTS}/1440.png`, fullPage: false });

    const panel = page.locator('#ownerNotificationsMenu');
    await expect(panel).toBeHidden();
    await page.locator('#ownerNotificationsBtn').click();
    await expect(panel).toBeVisible();
    const anchor = await page.evaluate(() => {
        const bell = document.getElementById('ownerNotificationsBtn').getBoundingClientRect();
        const box = document.getElementById('ownerNotificationsMenu').getBoundingClientRect();
        const menu = document.getElementById('ownerNotificationsMenu');
        return {
            gap: Math.abs(box.top - (bell.top + bell.height)),
            inside: box.left >= -1 && box.right <= window.innerWidth + 1 && box.bottom <= window.innerHeight + 1,
            scrolls: menu.scrollHeight >= menu.clientHeight,
            rows: menu.querySelectorAll('.ow-notif').length,
            markAll: Boolean(menu.querySelector('[data-action="markAllOwnerNotificationsRead"]'))
        };
    });
    expect(anchor.gap).toBeLessThan(24);
    expect(anchor.inside).toBe(true);
    expect(anchor.rows).toBe(2);
    expect(anchor.markAll).toBe(true);
    await page.screenshot({ path: `${SHOTS}/1440-open.png`, fullPage: false });
});

test('the phone keeps the bell only, and the switch lives in the settings panel', async ({ page }) => {
    await openOwner(page, 360);
    const phone = await geometry(page);
    expect(phone.stripsInPortal).toBe(0);
    expect(phone.bellInHeader).toBe(true);
    expect(phone.bellHeight).toBeGreaterThanOrEqual(36);
    // مفتاح الإشعارات وزرار التثبيت في لوحة الإعدادات، مش في الهيدر.
    await page.evaluate(() => openOwnerSettings());
    await expect(page.locator('#ownerSettingsModal')).toBeVisible();
    const where = await page.evaluate(() => {
        const panel = document.getElementById('ownerSettingsBody');
        const controls = [...document.querySelectorAll('.ow-switch, [data-install-card]')];
        return {
            total: controls.length,
            outsidePanel: controls.filter(el => !(panel && panel.contains(el))).length
        };
    });
    expect(where.outsidePanel).toBe(0);
    await page.screenshot({ path: `${SHOTS}/360.png`, fullPage: false });
    await page.evaluate(() => closeModal('ownerSettingsModal'));
    await expect(page.locator('#ownerSettingsModal')).toBeHidden();
    await page.locator('#ownerNotificationsBtn').click();
    await expect(page.locator('#ownerNotificationsMenu')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/360-open.png`, fullPage: false });
});

test('the owner portal stays inside every width with no notification strip', async ({ page }) => {
    const report = [];
    for (const width of [360, 390, 412, 768, 1024, 1440]) {
        await openOwner(page, width);
        const g = await geometry(page);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `horizontal overflow at ${width}`).toBeLessThanOrEqual(0);
        expect(g.stripsInPortal, `no strip at ${width}`).toBe(0);
        expect(g.bellHeight, `the bell is tappable at ${width}`).toBeGreaterThanOrEqual(36);
        report.push({ width, ...g, overflow });
        await page.screenshot({ path: `${SHOTS}/${width}.png` });
    }
    console.log(JSON.stringify(report));
});
