const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Offline (audit M6): data already on screen stays readable, a banner says so, and a change is
// refused up front (no retries, no device storage) and rolled back.
test.describe('offline read-only', () => {
    test('banner shows offline, save is refused without touching the network, and it clears when back online', async ({ page, context }) => {
        await loadShell(page);
        await page.waitForFunction(() => typeof saveState === 'function' && typeof updateOfflineBanner === 'function');
        await page.evaluate(() => {
            currentUserRole = 'manager';
            activeSession = { user: { id: 'u1' } };
            activeBuildingId = 'b1';
            supabaseStateLoaded = true;
            window.__rpcCalls = 0;
            supabaseClient.rpc = async () => { window.__rpcCalls += 1; return { data: null, error: new Error('should not be called') }; };
        });
        await context.setOffline(true);
        await expect(page.locator('#offlineBanner')).toBeVisible();
        await expect(page.locator('#offlineBanner')).toContainText('غير متصل');
        const saved = await page.evaluate(() => saveState());
        expect(saved).toBe(false);
        expect(await page.evaluate(() => window.__rpcCalls)).toBe(0);
        await expect(page.locator('#toastContainer')).toContainText('لا يوجد اتصال بالإنترنت');
        await page.screenshot({ path: test.info().outputPath('offline-banner.png') });
        await context.setOffline(false);
        await expect(page.locator('#offlineBanner')).toHaveCount(0);
    });

    test('a failed offline change is rolled back in memory', async ({ page, context }) => {
        await loadShell(page);
        await page.waitForFunction(() => typeof saveWithRollback === 'function');
        await page.evaluate(() => {
            currentUserRole = 'manager';
            activeSession = { user: { id: 'u1' } };
            activeBuildingId = 'b1';
            supabaseStateLoaded = true;
            state.buildingName = 'قبل';
        });
        await context.setOffline(true);
        const after = await page.evaluate(async () => {
            const previous = cloneStateSnapshot();
            state.buildingName = 'بعد';
            const ok = await saveWithRollback(previous);
            return { ok, name: state.buildingName };
        });
        expect(after).toEqual({ ok: false, name: 'قبل' });
    });
});
