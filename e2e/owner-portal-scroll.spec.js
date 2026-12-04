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
        await expect(page.locator('#ow-panel-notifs')).toBeVisible();
        const sheetPosition = await page.evaluate(() => getComputedStyle(document.getElementById('ow-panel-notifs')).position);
        expect(sheetPosition).not.toBe('fixed');
        await touchSwipe(page, width / 2, 760, 240);
        expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
    });
}

test('a finger closes the notifications from the count button', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await renderOwnerWithNotifications(page);
    await expect(page.locator('#ow-panel-notifs')).toBeVisible();
    const toggle = await page.locator('.ow-strip-count').boundingBox();
    expect(toggle).not.toBeNull();
    const cdp = await page.context().newCDPSession(page);
    const point = { x: toggle.x + toggle.width / 2, y: toggle.y + toggle.height / 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [point] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(300);
    await expect(page.locator('#ow-panel-notifs')).toBeHidden();
});

test('a finger scrolls the owner portal after opening a section', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await renderOwnerWithNotifications(page);
    await page.evaluate(() => { toggleOwnerSection('notifs'); toggleOwnerSection('rcpt'); });
    await touchSwipe(page, 195, 780, 200);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
});

// «لما ضغطت تفعيل الإشعارات السكرول وقف»: على الموبايل الدوّاس واقف في تدفق الصفحة
// (position: static) فكان ::before بتاعه (absolute) بلا أب مُموضع، فبيتمدد على الصفحة كلها.
// أي لمسة وقعت عليه، وأول حركة صباع بقت سحب للشخصية (is-dragged = touch-action: none)
// فالسكرول بيموت. بقى relative: منطقة اللمس حوالين الشخصية بس.
test('the doorman never covers the owner portal on a phone, so the finger still scrolls after enabling notifications', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });
    await renderOwnerWithNotifications(page);
    await page.evaluate(() => {
        toggleOwnerSection('notifs');
        Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'default' });
        Notification.requestPermission = async () => 'granted';
        const sub = { endpoint: 'https://push.example/x', toJSON: () => ({ endpoint: 'https://push.example/x', keys: { p256dh: 'a', auth: 'b' } }) };
        Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => sub, subscribe: async () => sub } }), addEventListener() {} } });
        window.pushSaveSubscription = async () => true;
        window.renderOwnerPortal();
    });
    const covering = await page.evaluate(() => {
        const out = [];
        for (const [x, y] of [[180, 370], [180, 620], [60, 200]]) out.push(document.elementsFromPoint(x, y).some(el => el.id === 'assistantFab'));
        return out;
    });
    expect(covering).toEqual([false, false, false]);
    await page.evaluate(() => window.scrollTo({ top: 120, behavior: 'instant' }));
    const box = await page.locator('.ow-switch').first().boundingBox();
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(page.locator('#toastContainer')).toContainText('تم تفعيل الإشعارات');
    const before = await page.evaluate(() => window.scrollY);
    for (let i = 0; i < 2; i++) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 180, y: 620 }] });
        for (let y = 620; y >= 320; y -= 25) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 180, y }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await page.waitForTimeout(450);
    }
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(before + 400);
    expect(await page.evaluate(() => document.getElementById('assistantFab').classList.contains('is-dragged'))).toBe(false);
});
