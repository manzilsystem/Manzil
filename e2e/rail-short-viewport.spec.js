const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Desktop side rail on a short window: every tab stays reachable (the rail scrolls instead of clipping).
test.describe('desktop rail on short windows', () => {
    for (const [width, height] of [[1024, 360], [1280, 300], [1024, 800]]) {
        test(`last rail item is reachable at ${width}x${height}`, async ({ page }) => {
            await page.setViewportSize({ width, height });
            await loadShell(page);
            await page.evaluate(() => {
                currentUserRole = 'manager';
                document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
                if (typeof setAuthModal === 'function') setAuthModal(false);
                const l = document.getElementById('pinLockModal'); if (l) l.classList.add('hidden');
            });
            const nav = page.locator('nav[aria-label="التنقل الرئيسي"]');
            const btns = nav.locator('.tab-btn:visible');
            const n = await btns.count();
            expect(n).toBeGreaterThan(3);
            const last = btns.nth(n - 1);
            await last.scrollIntoViewIfNeeded();
            const navBox = await nav.boundingBox();
            const lastBox = await last.boundingBox();
            expect(lastBox.y + lastBox.height).toBeLessThanOrEqual(navBox.y + navBox.height + 0.5);
            expect(lastBox.y).toBeGreaterThanOrEqual(navBox.y - 0.5);
            const m = await nav.evaluate(e => ({ sh: e.scrollHeight, ch: e.clientHeight, oy: getComputedStyle(e).overflowY }));
            console.log(`RAIL ${width}x${height} items=${n} scrollHeight=${m.sh} clientHeight=${m.ch} overflowY=${m.oy}`);
            if (m.sh > m.ch) expect(['auto', 'scroll']).toContain(m.oy);
        });
    }
});
