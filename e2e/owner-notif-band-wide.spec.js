const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');
const fs = require('fs');
const path = require('path');

test.use({ deviceScaleFactor: 2 });

const SHOTS = path.join('test-results', 'c3-owner-notif-band');
fs.mkdirSync(SHOTS, { recursive: true });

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
    await page.screenshot({ path: path.join(SHOTS, '1440.png'), fullPage: false });

    // البانل لسه بيفتح من نفس الزر وبيتحاذى مع الشريط.
    const sheet = page.locator('#ow-panel-notifs');
    await expect(sheet).toBeHidden();
    await page.locator('#ownerPortal .ow-strip-count').click();
    await expect(sheet).toBeVisible();
    const anchor = await page.evaluate(() => {
        const strip = document.querySelector('#ownerPortal .ow-strip').getBoundingClientRect();
        const box = document.getElementById('ow-panel-notifs').getBoundingClientRect();
        return Math.abs(box.top - (strip.top + strip.height));
    });
    expect(anchor).toBeLessThan(24);
});

test('the phone keeps the notification strip exactly as it was', async ({ page }) => {
    await openOwner(page, 360);
    const phone = await geometry(page);
    expect(phone.triggerInHeader).toBe(false);
    expect(phone.stripHeight).toBeGreaterThan(100);
    expect(phone.cardTop).toBeGreaterThan(400);
    await page.screenshot({ path: path.join(SHOTS, '360.png'), fullPage: false });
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
        await page.screenshot({ path: path.join(SHOTS, `${width}.png`) });
    }
    console.log(JSON.stringify(report));
});
