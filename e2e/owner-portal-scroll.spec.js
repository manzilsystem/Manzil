const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// بوابة المالك كانت بتتجمد على الموبايل: قسم الإشعارات كان بيرسم طبقة .ow-scrim
// بعرض الشاشة وشفافة، فالسحب عليها مش بيسكرول الصفحة. الطبقة اتشالت، والتست ده
// بيثبت إن الصفحة بتسكرول والإشعارات مفتوحة، وإن الإغلاق بالزر وEscape شغال.
async function renderOwnerWithNotifications(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(() => {
        sessionStorage.clear();
        sessionStorage.setItem('manzil.ownerSections', JSON.stringify({ notifs: true }));
        window.currentUserRole = 'owner';
        window.currentResidentId = 'owner-scroll-test';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.buildingName = 'برج الاختبار';
        state.managerName = 'م. مدير الاختبار';
        state.managerPhone = '01012345678';
        state.residents = [{ id: 'owner-scroll-test', name: 'مالك تجريبي', apartmentNumber: '12', floor: 1, monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = [];
        state.adjustments = [];
        state.notices = [];
        state.ownerNotifications = [];
        window.renderAll();
        window.renderOwnerPortal();
    });
    await expect(page.locator('#ownerPortal')).toBeVisible();
}

for (const width of [360, 390, 412]) {
    test(`the owner portal scrolls with the notifications open at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 780 });
        await renderOwnerWithNotifications(page);
        await expect(page.locator('#ow-panel-notifs')).toBeVisible();
        // مفيش أي طبقة تغطي الصفحة: اللي تحت نقطة المنتصف هو محتوى البوابة نفسه.
        const covering = await page.evaluate(() => {
            const at = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
            return at ? (at.className || at.tagName) : '';
        });
        expect(String(covering)).not.toContain('ow-scrim');
        const room = await page.evaluate(() => document.scrollingElement.scrollHeight - innerHeight);
        expect(room).toBeGreaterThan(200);
        await page.mouse.move(width / 2, 620);
        await page.mouse.wheel(0, 400);
        await page.waitForTimeout(400);
        const scrolled = await page.evaluate(() => window.scrollY);
        expect(scrolled).toBeGreaterThan(100);
    });
}

test('the notifications sheet still closes with its button and with Escape', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await renderOwnerWithNotifications(page);
    await expect(page.locator('#ow-panel-notifs')).toBeVisible();
    await page.locator('.ow-sheet-close').click();
    await expect(page.locator('#ow-panel-notifs')).toBeHidden();
    await page.evaluate(() => toggleOwnerSection('notifs'));
    await expect(page.locator('#ow-panel-notifs')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#ow-panel-notifs')).toBeHidden();
});
