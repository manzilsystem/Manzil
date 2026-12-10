const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Regression net for "the page stops scrolling" on phones, whatever the cause. For every main
// screen and after every overlay is opened and closed, with real touch (CDP), the page must:
//   1. scroll on several swipes in a row, from different spots, in both directions;
//   2. have no hit-test layer bigger than the element that owns it (an absolute ::before that
//      stretched over the page was the owner-portal bug);
//   3. carry no scroll lock: no body.modal-open without an open dialog, no inline overflow,
//      position or touch-action on html/body, and no touch-action: none on the doorman.

const WIDTHS = [360, 390, 412];
const HEIGHT = 780;

async function seedManager(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        sessionStorage.clear();
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        const lock = document.getElementById('pinLockModal'); lock.classList.add('hidden'); lock.classList.remove('flex');
        state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل';
        const names = ['أحمد سمير', 'سعيد علي', 'منى حسن', 'خالد يوسف', 'هبة مصطفى', 'عمر فتحي', 'نادر حسين', 'سلمى رضا', 'ياسر عادل', 'دينا فؤاد'];
        state.residents = names.map((n, i) => ({ id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }));
        const months = ['يناير 2024', 'فبراير 2024', 'مارس 2024', 'أبريل 2024'];
        state.income = []; let k = 0;
        state.residents.forEach((r, i) => months.forEach((m, j) => { if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150, paymentMethod: j % 2 ? 'cash' : 'instapay' }); }));
        state.expenses = [
            { id: 'e1', month: 'يناير 2024', title: 'كهرباء السلالم', amount: 220, category: 'مرافق', cashAccountCode: 'main' },
            { id: 'e2', month: 'فبراير 2024', title: 'صيانة الأسانسير', amount: 600, category: 'صيانة', cashAccountCode: 'main' },
            { id: 'e3', month: 'مارس 2024', title: 'دهان المدخل', amount: 900, category: 'تطوير', cashAccountCode: 'development' }
        ];
        state.adjustments = [];
        renderAll();
    });
}

async function seedOwner(page, { grantPush = false } = {}) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(grant => {
        sessionStorage.clear();
        window.currentUserRole = 'owner'; window.currentResidentId = 'o1';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const lock = document.getElementById('pinLockModal'); lock.classList.add('hidden'); lock.classList.remove('flex');
        state.buildingName = 'برج الاختبار'; state.managerName = 'م. مدير'; state.managerPhone = '01012345678';
        state.residents = [{ id: 'o1', name: 'مالك تجريبي', apartmentNumber: '12', floor: 1, monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = []; state.adjustments = []; state.notices = []; state.ownerNotifications = [];
        window.activeSession = { user: { id: 'u1' } }; window.activeBuildingId = 'b1';
        if (grant) {
            Object.defineProperty(Notification, 'permission', { configurable: true, get: () => 'default' });
            Notification.requestPermission = async () => 'granted';
            const sub = { endpoint: 'https://push.example/x', toJSON: () => ({ endpoint: 'https://push.example/x', keys: { p256dh: 'a', auth: 'b' } }) };
            Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: { ready: Promise.resolve({ pushManager: { getSubscription: async () => sub, subscribe: async () => sub } }), addEventListener() {} } });
            window.pushSaveSubscription = async () => true;
        }
        window.renderAll(); window.renderOwnerPortal();
    }, grantPush);
    await expect(page.locator('#ownerPortal')).toBeVisible();
}

async function touchSession(page) {
    return page.context().newCDPSession(page);
}

async function swipe(cdp, page, x, fromY, toY) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y: fromY }] });
    const dir = toY < fromY ? -1 : 1;
    for (let y = fromY; dir < 0 ? y >= toY : y <= toY; y += dir * 25) {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x, y }] });
        await page.waitForTimeout(12);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(420);
}

async function expectNoLockOrCoveringLayer(page, label) {
    const report = await page.evaluate(() => {
        const problems = [];
        const open = [...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].filter(m => !m.classList.contains('hidden'));
        if (!open.length && document.body.classList.contains('modal-open')) problems.push('modal-open without an open dialog');
        for (const root of [document.documentElement, document.body]) {
            for (const prop of ['overflow', 'overflow-y', 'position', 'touch-action']) {
                if (root.style.getPropertyValue(prop)) problems.push(`inline ${prop} on ${root.tagName}`);
            }
        }
        if (!open.length) {
            const w = innerWidth, h = innerHeight;
            for (const x of [12, Math.round(w / 2), w - 12]) {
                for (const y of [90, 260, 430, 600, h - 20]) {
                    const el = document.elementFromPoint(x, y);
                    if (!el || el === document.body || el === document.documentElement) continue;
                    const r = el.getBoundingClientRect();
                    const floats = ['', '::before', '::after'].some(pseudo => ['absolute', 'fixed'].includes(getComputedStyle(el, pseudo || null).position));
                    if (floats && (x < r.left - 1 || x > r.right + 1 || y < r.top - 1 || y > r.bottom + 1)) {
                        problems.push(`hit layer larger than its element at ${x},${y}: ${String(el.id || el.className || el.tagName).slice(0, 40)}`);
                    }
                }
            }
        }
        return problems;
    });
    expect(report, `${label}: scroll lock or covering layer`).toEqual([]);
}

// Several swipes in a row, from the left, the middle and the right edge, down then up again.
async function expectRepeatedSwipesScroll(page, cdp, label, { minRoom = 500 } = {}) {
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
    await page.waitForTimeout(150);
    const room = await page.evaluate(() => document.scrollingElement.scrollHeight - innerHeight);
    await expectNoLockOrCoveringLayer(page, label);
    if (room < minRoom) return;
    const plan = [[180, 'down'], [340, 'down'], [30, 'up'], [180, 'up'], [340, 'down'], [30, 'up']];
    let last = 0;
    for (const [x, way] of plan) {
        const fromY = way === 'down' ? 600 : 260;
        const toY = way === 'down' ? 300 : 560;
        await swipe(cdp, page, x, fromY, toY);
        const now = await page.evaluate(() => Math.round(scrollY));
        if (way === 'down') expect(now, `${label}: swipe down from x=${x}`).toBeGreaterThan(last + 100);
        else expect(now, `${label}: swipe up from x=${x}`).toBeLessThan(last - 100);
        last = now;
    }
}

for (const width of WIDTHS) {
    test.describe(`touch scroll at ${width}`, () => {
        test.use({ viewport: { width, height: HEIGHT }, hasTouch: true, isMobile: true });

        test('owner portal: plain, after the notifications sheet, and after enabling notifications', async ({ page }) => {
            test.setTimeout(180_000);
            await seedOwner(page, { grantPush: true });
            const cdp = await touchSession(page);
            await expectRepeatedSwipesScroll(page, cdp, 'owner portal');
            await page.evaluate(() => { toggleOwnerSection('notifs'); });
            await expectRepeatedSwipesScroll(page, cdp, 'owner portal, notifications open');
            await page.evaluate(() => { toggleOwnerSection('notifs'); });
            await expectRepeatedSwipesScroll(page, cdp, 'owner portal, notifications closed');
            // the real enable-notifications flow, tapped with a finger
            // مفتاح الإشعارات بقى جوه لوحة الإعدادات، مش في الشريط.
            await page.evaluate(() => { openOwnerSettings(); });
            await page.locator('.ow-switch').first().scrollIntoViewIfNeeded();
            await page.waitForTimeout(150);
            const box = await page.locator('.ow-switch').first().boundingBox();
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }] });
            await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
            await expect(page.locator('#toastContainer')).toContainText('تم تفعيل الإشعارات');
            await page.evaluate(() => { closeModal('ownerSettingsModal'); });
            await expect(page.locator('body')).not.toHaveClass(/modal-open/);
            await expectRepeatedSwipesScroll(page, cdp, 'owner portal after enabling notifications');
            await page.waitForTimeout(3000);
            await expectRepeatedSwipesScroll(page, cdp, 'owner portal after the toast is gone');
        });

        test('owner portal: the assistant opens and closes without leaving a lock', async ({ page }) => {
            test.setTimeout(120_000);
            await seedOwner(page);
            const cdp = await touchSession(page);
            await page.evaluate(() => { setModalVisibility(document.getElementById('assistantModal'), true); });
            await expect(page.locator('body')).toHaveClass(/modal-open/);
            await page.evaluate(() => { setModalVisibility(document.getElementById('assistantModal'), false); });
            await expect(page.locator('body')).not.toHaveClass(/modal-open/);
            await expectRepeatedSwipesScroll(page, cdp, 'owner portal after the assistant');
        });

        test('manager: every tab scrolls with repeated swipes', async ({ page }) => {
            test.setTimeout(240_000);
            await seedManager(page);
            const cdp = await touchSession(page);
            for (const tab of ['dashboard', 'income', 'expenses', 'cashbox', 'residents', 'reports']) {
                await page.evaluate(t => switchTab(t), tab);
                await page.waitForTimeout(500);
                await expectRepeatedSwipesScroll(page, cdp, `manager tab ${tab}`, { minRoom: 700 });
            }
        });

        test('manager: opening and closing every dialog leaves the page scrollable', async ({ page }) => {
            test.setTimeout(240_000);
            await seedManager(page);
            const cdp = await touchSession(page);
            await page.evaluate(() => switchTab('residents'));
            const ids = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].map(m => m.id).filter(id => id && id !== 'pinLockModal'));
            expect(ids.length).toBeGreaterThan(5);
            for (const id of ids) {
                await page.evaluate(i => setModalVisibility(document.getElementById(i), true), id);
                await expect(page.locator('body'), `${id} open`).toHaveClass(/modal-open/);
                await page.evaluate(i => setModalVisibility(document.getElementById(i), false), id);
                await expect(page.locator('body'), `${id} closed`).not.toHaveClass(/modal-open/);
                await expectNoLockOrCoveringLayer(page, `after ${id}`);
            }
            await expectRepeatedSwipesScroll(page, cdp, 'manager after all dialogs', { minRoom: 700 });
        });

        test('a lock left behind by anything is released by the next touch', async ({ page }) => {
            await seedManager(page);
            await page.evaluate(() => {
                document.body.classList.add('modal-open');
                document.body.style.overflow = 'hidden';
                document.documentElement.style.touchAction = 'none';
            });
            const cdp = await touchSession(page);
            await swipe(cdp, page, 180, 600, 300);
            await expectNoLockOrCoveringLayer(page, 'after a stray lock and one touch');
        });
    });
}
