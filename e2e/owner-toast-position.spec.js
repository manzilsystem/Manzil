const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

async function renderOwnerWithNotifications(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(() => {
        currentUserRole = 'owner';
        currentResidentId = 'r1';
        activeSession = { user: { id: 'u1' } };
        activeBuildingId = 'b1';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.residents = [{ id: 'r1', name: 'مالك', apartmentNumber: '3', floor: 1, monthlyAmount: 200, subscriptionRates: [], createdAt: new Date().toISOString() }];
        state.income = []; state.adjustments = []; state.notices = [];
        const now = new Date().toISOString();
        state.ownerNotifications = [
            { id: 'n1', title: 'أ', body: 'ب', createdAt: now, readAt: null },
            { id: 'n2', title: 'ج', body: 'د', createdAt: now, readAt: null }
        ];
        const chain = { eq() { return chain; }, is() { return Promise.resolve({ error: null }); } };
        supabaseClient.from = () => ({ update: () => chain });
        window.refreshNotificationsFromServer = () => {};
        window.renderAll();
        window.renderOwnerPortal();
    });
}


for (const width of [390, 768, 1440]) {
    for (const theme of ['light', 'dark']) {
        test(`owner toast sits at the bottom and covers no text or button at ${width} ${theme}`, async ({ page }) => {
            await page.setViewportSize({ width, height: 800 });
            await renderOwnerWithNotifications(page);
            await page.evaluate(t => { document.documentElement.setAttribute('data-theme', t) }, theme);
            await page.locator('#ownerNotificationsBtn').click();
            await page.evaluate(() => { window.scrollTo(0, 0); toast('تم تفعيل الإشعارات', 'success') });
            const toastBox = page.locator('#toastContainer .toast').first();
            await expect(toastBox).toBeVisible();
            const info = await page.evaluate(() => {
                const c = document.getElementById('toastContainer');
                const t = c.querySelector('.toast').getBoundingClientRect();
                const hits = [...document.querySelectorAll('header *, #ownerNotificationsBtn, #ownerNotificationsMenu *')]
                    .filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden' && (e.textContent || '').trim() && e.children.length === 0 || e.tagName === 'BUTTON')
                    .filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top });
                return { inlineTop: c.style.top, top: t.top, bottom: t.bottom, vh: innerHeight, hits: hits.map(e => e.id || e.tagName + ':' + (e.textContent || '').trim().slice(0, 20)) };
            });
            expect(info.inlineTop).toBe('');
            expect(info.top).toBeGreaterThan(info.vh / 2);
            expect(info.hits).toEqual([]);
        });
    }
}
