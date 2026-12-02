const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

async function renderOwner(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(() => {
        localStorage.removeItem('manzil.installCardDismissedAt');
        window.currentUserRole = 'owner';
        window.currentResidentId = 'owner-font-test';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.residents = [{ id: 'owner-font-test', name: 'مالك تجريبي', apartmentNumber: '12', floor: 1, monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = []; state.adjustments = []; state.notices = []; state.ownerNotifications = [];
        state.managerName = 'محمد عادل'; state.managerPhone = '01012345678';
        window.renderAll();
        window.renderOwnerPortal();
        const event = new Event('beforeinstallprompt', { cancelable: true });
        event.prompt = async () => {};
        event.userChoice = Promise.resolve({ outcome: 'dismissed' });
        window.dispatchEvent(event);
        window.renderOwnerPortal();
    });
    await expect(page.locator('#ownerPortal')).toBeVisible();
}

for (const width of [320, 360, 390, 768, 1440]) {
    for (const scale of [150, 200]) {
        test(`owner portal at system font ${scale}% on ${width}: no horizontal scroll, nothing outside the screen`, async ({ page }) => {
            await page.setViewportSize({ width, height: 800 });
            await renderOwner(page);
            await page.evaluate(s => { document.documentElement.style.fontSize = s + '%' }, scale);
            await expect(page.locator('[data-install-card]')).toBeVisible();
            const result = await page.evaluate(() => {
                const vw = document.documentElement.clientWidth;
                const out = [...document.querySelectorAll('#ownerPortal *')].filter(e => {
                    const r = e.getBoundingClientRect();
                    return r.width > 0 && r.height > 0 && getComputedStyle(e).position !== 'fixed' && (r.left < -0.5 || r.right > vw + 0.5);
                }).map(e => (e.getAttribute('data-action') || e.tagName) + ':' + Math.round(e.getBoundingClientRect().left));
                return { scrollW: document.documentElement.scrollWidth, vw, out };
            });
            expect(result.scrollW).toBeLessThanOrEqual(result.vw);
            expect(result.out).toEqual([]);
            const horizontal = await page.evaluate(() => {
                const vw = document.documentElement.clientWidth;
                return ['[data-action="dismissInstallCard"]', '[data-action="contactOwnerManager"]', '[data-install-card] .push-control-btn'].map(sel => {
                    const el = document.querySelector(sel);
                    if (!el) return { sel, missing: true };
                    const r = el.getBoundingClientRect();
                    return { sel, inside: r.left >= -0.5 && r.right <= vw + 0.5 };
                });
            });
            for (const item of horizontal) if (!item.missing) expect(item.inside, item.sel).toBe(true);
            expect(horizontal.find(item => item.sel.includes('dismiss')).missing).toBeFalsy();
        });
    }
}

// The bell menu is part of the owner screen: it must fit too at a large system font.
for (const width of [320, 390, 768]) {
    for (const scale of [150, 200]) {
        test(`owner notifications menu at system font ${scale}% on ${width}: nothing outside the screen`, async ({ page }) => {
            await page.setViewportSize({ width, height: 800 });
            await renderOwner(page);
            await page.evaluate(() => {
                const now = new Date().toISOString();
                state.ownerNotifications = [
                    { id: 'n1', title: 'تم تسجيل دفعة اشتراك شهر ديسمبر', body: 'استلمنا دفعتك بنجاح وتم تحديث رصيدك في الحساب', createdAt: now, readAt: null },
                    { id: 'n2', title: 'إعلان جديد من إدارة العمارة', body: 'صيانة المصعد يوم الخميس القادم من التاسعة صباحًا', createdAt: now, readAt: null }
                ];
                activeSession = { user: { id: 'u1' } }; activeBuildingId = 'b1';
                window.refreshNotificationsFromServer = () => {};
                window.renderAll();
                window.renderOwnerPortal();
            });
            await page.evaluate(s => { document.documentElement.style.fontSize = s + '%' }, scale);
            await page.locator('#ownerNotificationsBtn').click();
            await expect(page.locator('#ownerNotificationsMenu')).toBeVisible();
            const result = await page.evaluate(() => {
                const vw = document.documentElement.clientWidth;
                const out = [...document.querySelectorAll('#ownerNotificationsMenu, #ownerNotificationsMenu *, #ownerNotificationsBtn')].filter(e => {
                    const r = e.getBoundingClientRect();
                    return r.width > 0 && r.height > 0 && (r.left < -0.5 || r.right > vw + 0.5);
                }).map(e => (e.id || e.tagName) + ':' + Math.round(e.getBoundingClientRect().left) + '..' + Math.round(e.getBoundingClientRect().right));
                return { scrollW: document.documentElement.scrollWidth, vw, out };
            });
            expect(result.scrollW).toBeLessThanOrEqual(result.vw);
            expect(result.out).toEqual([]);
            if (process.env.SHOTS) await page.screenshot({ path: `/downloads/bell-${width}-${scale}.png` });
        });
    }
}
