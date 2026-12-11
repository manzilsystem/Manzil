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
        state.ownerNotifications = [{ id: 'n1', title: 'تم تسجيل دفعة', body: 'استلمنا دفعتك.', createdAt: '2026-11-02T10:00:00Z', readAt: null }];
        activeSession = { user: { id: 'owner-scroll-test' } };
        window.renderAll();
        window.renderOwnerPortal();
        // الإشعارات بقت جوّه لوحة الجرس، فبنفتحها زي ما المالك بيفتحها.
        window.renderOwnerNotificationsBell();
        window.toggleOwnerNotificationsMenu(true);
    });
    await expect(page.locator('#ownerPortal')).toBeVisible();
    await expect(page.locator('#ownerNotificationsMenu')).not.toHaveClass(/hidden/);
}

for (const width of [360, 390, 412]) {
    test(`the owner portal scrolls with the notifications open at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 780 });
        await renderOwnerWithNotifications(page);
        await expect(page.locator('#ownerNotificationsMenu')).toBeVisible();
        // مفيش أي طبقة تغطي الصفحة: اللي تحت نقطة قريبة من آخر الشاشة هو محتوى البوابة نفسه.
        const covering = await page.evaluate(() => {
            const at = document.elementFromPoint(innerWidth / 2, innerHeight - 40);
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

test('the notifications panel closes with the bell and with Escape', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 780 });
    await renderOwnerWithNotifications(page);
    await expect(page.locator('#ownerNotificationsMenu')).toBeVisible();
    await page.locator('#ownerNotificationsBtn').click();
    await expect(page.locator('#ownerNotificationsMenu')).toBeHidden();
    await page.locator('#ownerNotificationsBtn').click();
    await expect(page.locator('#ownerNotificationsMenu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#ownerNotificationsMenu')).toBeHidden();
});

// البلاغ اللي وصل ٤ ديسمبر ١٢:٢٠: البوابة على الموبايل «مش بتستجيب للمس ولا بتسكرول».
// السبب: لوحة الإشعارات كانت مثبتة في أسفل الشاشة (position: fixed; max-height: 78vh)،
// فاللمس عليها بيتاكل والضغط على اللي تحتها مايوصلش. التست ده بيسحب بلمس حقيقي
// (Input.dispatchTouchEvent) لأن page.mouse.wheel كان بيسكرول الصفحة رغم الطبقة،
// فالتست القديم كان بيعدّي والعيب موجود على الموبايل.
async function touchSwipe(page, x, fromY, toY, steps = 14) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: fromY }] });
    for (let step = 1; step <= steps; step += 1) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y: fromY + ((toY - fromY) * step) / steps }] });
        await new Promise(resolve => setTimeout(resolve, 16));
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(400);
}

for (const width of [360, 390, 412]) {
    test(`a finger scrolls the owner portal with the notifications open at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        await renderOwnerWithNotifications(page);
        await expect(page.locator('#ownerNotificationsMenu')).toBeVisible();
        // اللوحة دروب-داون جوّه الهيدر: الصفحة وراها بتفضل بتتسحب بالإصبع.
        await touchSwipe(page, width / 2, 780, 300);
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
        // واللوحة نفسها بتسكرول جوّه نفسها من غير ما تحرّك الصفحة.
        const panel = await page.locator('#ownerNotificationsMenu').boundingBox();
        const before = await page.evaluate(() => window.scrollY);
        await touchSwipe(page, panel.x + panel.width / 2, panel.y + panel.height - 20, panel.y + 30);
        expect(await page.evaluate(() => window.scrollY)).toBe(before);
    });
}

test('a finger closes the notifications from the bell', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await renderOwnerWithNotifications(page);
    await expect(page.locator('#ownerNotificationsMenu')).toBeVisible();
    const toggle = await page.locator('#ownerNotificationsBtn').boundingBox();
    expect(toggle).not.toBeNull();
    const cdp = await page.context().newCDPSession(page);
    const point = { x: toggle.x + toggle.width / 2, y: toggle.y + toggle.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
    await expect(page.locator('#ownerNotificationsMenu')).toBeHidden();
});

test('a finger scrolls the owner portal after opening a section', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await renderOwnerWithNotifications(page);
    await page.evaluate(() => { toggleOwnerSection('rcpt'); });
    await touchSwipe(page, 195, 780, 200);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
});

// «لما ضغطت تفعيل الإشعارات السكرول وقف»: على الموبايل الدوّاس واقف في تدفق الصفحة
// (position: static) فكان ::before بتاعه (absolute) بلا أب مُموضع، فبيتمدد على الصفحة كلها.
// أي لمسة وقعت عليه، وأول حركة صباع بقت سحب للشخصية (is-dragged = touch-action: none)
// فالسكرول بيموت. بقى relative: منطقة اللمس حوالين الشخصية بس.
test('the finger still scrolls after enabling notifications', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await renderOwnerWithNotifications(page);
    await page.evaluate(() => {
        Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'default' });
        Notification.requestPermission = async () => 'granted';
        const sub = { endpoint: 'https://push.example/x', toJSON: () => ({ endpoint: 'https://push.example/x', keys: { p256dh: 'a', auth: 'b' } }) };
        Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => sub, subscribe: async () => sub } }), addEventListener() {} } });
        window.pushSaveSubscription = async () => true;
        window.renderOwnerPortal();
    });
    // مفتاح الإشعارات بقى جوه لوحة الإعدادات.
    await page.evaluate(() => { if (typeof openOwnerSettings === 'function') openOwnerSettings(); });
    await page.locator('.ow-switch').first().scrollIntoViewIfNeeded();
    await page.waitForTimeout(120);
    const box = await page.locator('.ow-switch').first().boundingBox();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('#toastContainer')).toContainText('تم تفعيل الإشعارات');
    // اللوحة بتقفل، وبعدها الصفحة لازم تفضل بتتسحب بالإصبع.
    await page.evaluate(() => closeModal('ownerSettingsModal'));
    await expect(page.locator('body')).not.toHaveClass(/modal-open/);
    const before = await page.evaluate(() => window.scrollY);
    for (let i = 0; i < 2; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 620 }] });
        for (let y = 620; y >= 320; y -= 25) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(450);
    }
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 400);
});
