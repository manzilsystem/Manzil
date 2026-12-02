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

for (const width of [390, 768]) {
    test(`owner toast with a sheet open stays at the bottom, and a long one has equal side margins at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await renderOwnerWithNotifications(page);
        await page.evaluate(() => {
            const d = document.createElement('div');
            d.id = 'tmpSheet'; d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true');
            d.className = 'fixed inset-0 z-50'; d.innerHTML = '<h2 style="margin:20px">عنوان النافذة</h2>';
            document.body.appendChild(d); document.body.classList.add('modal-open');
            toast('تم تفعيل الإشعارات على هذا الجهاز بنجاح، ستصلك كل التنبيهات الجديدة هنا مباشرة دون الحاجة لفتح التطبيق', 'success');
        });
        await page.waitForTimeout(500);
        const info = await page.evaluate(() => {
            const t = document.querySelector('#toastContainer .toast').getBoundingClientRect();
            const h = document.querySelector('#tmpSheet h2').getBoundingClientRect();
            return { top: t.top, vh: innerHeight, left: t.left, right: innerWidth - t.right, overlap: t.top < h.bottom && t.bottom > h.top };
        });
        expect(info.top).toBeGreaterThan(info.vh / 2);
        expect(info.overlap).toBe(false);
        expect(info.left).toBeGreaterThanOrEqual(8);
        expect(Math.abs(info.left - info.right)).toBeLessThanOrEqual(2);
    });
}
