const { test, expect } = require('@playwright/test');
const { loadShell, shotDir } = require('./helpers');

test.use({ deviceScaleFactor: 2 });

const SHOTS = shotDir('c3-owner-notif-band');

// على الشاشات الواسعة مفيش باندر إشعارات فوق كارت الشهر: نفس زر الإشعارات
// (بنفس الكلاس والـid) في هيدر المالك، والبانل بيفتح تحته. على الموبايل الشريط زي ما هو.

async function openOwner(page, width) {
    await page.setViewportSize({ width, height: 1000 });
    await loadShell(page);
    await page.waitForFunction(() => typeof renderOwnerPortal === 'function');
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.currentUserRole = 'owner';
        window.currentResidentId = 'r1';
        document.body.classList.add('owner-mode');
        state.buildingName = 'عمارة النور';
        state.residents = [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '12', monthlyAmount: 300, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = [];
        state.expenses = [];
        state.notices = [];
        renderAll();
        renderOwnerPortal();
        const splash = document.getElementById('appSplash');
        if (splash) splash.remove();
    });
    await page.waitForTimeout(150);
}

async function geometry(page) {
    return page.evaluate(() => {
        const portal = document.querySelector('#ownerPortal');
        const strip = portal.querySelector('.ow-strip');
        const trigger = portal.querySelector('.ow-strip-count');
        const month = portal.querySelector('.ow-month');
        return {
            stripHeight: Math.round(strip.getBoundingClientRect().height),
            cardTop: Math.round(month.getBoundingClientRect().top),
            triggerInHeader: Boolean(trigger.closest('.ow-head')),
            triggerHeight: Math.round(trigger.getBoundingClientRect().height)
        };
    });
}

test('the wide owner header carries the notification button and the band is gone', async ({ page }) => {
    await openOwner(page, 1440);
    const wide = await geometry(page);
    expect(wide.triggerInHeader).toBe(true);
    expect(wide.triggerHeight).toBeGreaterThan(0);
    // الباندر كان ٦١px؛ بقى صفر تقريبًا (بس البانل لسه بيتفتح تحته).
    expect(wide.stripHeight).toBeLessThan(24);
    // الكارت الرئيسي طلع لفوق: كان ٣٠١px قبل التغيير.
    expect(wide.cardTop).toBeLessThan(285);
    await page.screenshot({ path: `${SHOTS}/1440.png`, fullPage: false });

    // البانل لسه بيفتح من نفس الزر، وبقى بيتحاذى مع الزر نفسه في الهيدر مش مع الشريط،
    // وبيقع جوّه الشاشة (كان بيطلع بعيد عنه وفوق كارت الشهر).
    const sheet = page.locator('#ow-panel-notifs');
    await expect(sheet).toBeHidden();
    await page.locator('#ownerPortal .ow-strip-count').click();
    await expect(sheet).toBeVisible();
    const anchor = await page.evaluate(() => {
        const trigger = document.querySelector('#ownerPortal .ow-strip-count').getBoundingClientRect();
        const box = document.getElementById('ow-panel-notifs').getBoundingClientRect();
        return {
            gap: Math.abs(box.top - (trigger.top + trigger.height)),
            inside: box.left >= 0 && box.right <= window.innerWidth && box.bottom <= window.innerHeight
        };
    });
    expect(anchor.gap).toBeLessThan(24);
    expect(anchor.inside).toBe(true);
});

test('the phone keeps the notification strip, and the switch moved into the settings panel', async ({ page }) => {
    await openOwner(page, 360);
    const phone = await geometry(page);
    expect(phone.triggerInHeader).toBe(false);
    // الشريط بقى عنوان + عدّاد بس: مفتاح الإشعارات وزرار التثبيت اتنقلوا للوحة الإعدادات.
    expect(phone.stripHeight).toBeGreaterThan(40);
    expect(phone.stripHeight).toBeLessThan(110);
    // مفتاح الإشعارات وزرار التثبيت مش في الشريط: لو ظهروا (حسب حالة المتصفح)
    // لازم يكونوا جوه لوحة الإعدادات.
    await page.evaluate(() => openOwnerSettings());
    await expect(page.locator('#ownerSettingsModal')).toBeVisible();
    const where = await page.evaluate(() => {
        const panel = document.getElementById('ownerSettingsBody');
        const strip = document.querySelector('#ownerPortal .ow-strip-row');
        const controls = [...document.querySelectorAll('.ow-switch, [data-install-card]')];
        return {
            total: controls.length,
            inStrip: controls.filter(el => strip && strip.contains(el)).length,
            outsidePanel: controls.filter(el => !(panel && panel.contains(el))).length
        };
    });
    expect(where.inStrip).toBe(0);
    expect(where.outsidePanel).toBe(0);
    // الشريط لسه بين الهيدر وكارت الشهر: الكارت بيبدأ بعد الاتنين.
    const headerHeight = await page.evaluate(() => Math.round(document.querySelector('header').getBoundingClientRect().height));
    expect(phone.cardTop).toBeGreaterThan(headerHeight + 40);
    await page.screenshot({ path: `${SHOTS}/360.png`, fullPage: false });
    // نقفل اللوحة الأول: المودال المفتوح بيغطي الشريط ويمنع الضغط عليه.
    await page.evaluate(() => closeModal('ownerSettingsModal'));
    await expect(page.locator('#ownerSettingsModal')).toBeHidden();
    await expect(page.locator('#ownerPortal .ow-strip')).toBeVisible();
    await page.locator('#ownerPortal .ow-strip-count').click();
    await expect(page.locator('#ow-panel-notifs')).toBeVisible();
});

test('the owner portal stays inside every width, with the band only on the phone', async ({ page }) => {
    const report = [];
    for (const width of [360, 390, 412, 768, 1024, 1440]) {
        await openOwner(page, width);
        const g = await geometry(page);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `horizontal overflow at ${width}`).toBeLessThanOrEqual(0);
        expect(g.triggerHeight, `trigger is tappable at ${width}`).toBeGreaterThanOrEqual(44);
        report.push({ width, ...g, overflow });
        await page.screenshot({ path: `${SHOTS}/${width}.png` });
    }
    console.log(JSON.stringify(report));
});
