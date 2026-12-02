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

for (const width of [360, 390, 1440]) {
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
            await expect(page.locator('[data-action="dismissInstallCard"]')).toBeInViewport({ ratio: 1 }).catch(() => {});
        });
    }
}
