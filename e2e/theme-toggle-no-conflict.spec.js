const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });

test('the manager theme toggle saves through the small RPC and never opens the conflict dialog', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof setTheme === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        currentUserRole = 'manager';
        activeBuildingId = 'b1';
        activeBuildingVersion = 1;
        window.__themeCalls = [];
        window.__conflicts = 0;
        window.showVersionConflictDialog = () => { window.__conflicts += 1; };
        supabaseClient.rpc = async (name, args) => { window.__themeCalls.push({ name, args }); return { data: null, error: null }; };
        state.currentTheme = 'dark';
        applyThemeToDocument('dark');
    });

    await page.evaluate(() => setTheme('light'));

    await expect(page.locator('body')).toHaveAttribute('data-theme', 'light');
    const result = await page.evaluate(() => ({ calls: window.__themeCalls, conflicts: window.__conflicts, theme: state.currentTheme }));
    expect(result.conflicts).toBe(0);
    expect(result.theme).toBe('light');
    expect(result.calls.length).toBe(1);
    expect(result.calls[0].name).toBe('set_building_theme');
    expect(result.calls[0].args.p_theme).toBe('light');
    expect(result.calls[0].args.p_building_id).toBe('b1');
});

test('a failed save keeps the theme on this device and says it will sync later', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof setTheme === 'function');
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        currentUserRole = 'manager';
        activeBuildingId = 'b1';
        supabaseClient.rpc = async () => ({ data: null, error: { message: 'boom' } });
        state.currentTheme = 'dark';
        applyThemeToDocument('dark');
    });
    await page.evaluate(() => setTheme('light'));
    await expect(page.locator('body')).toHaveAttribute('data-theme', 'light');
    expect(await page.evaluate(() => state.currentTheme)).toBe('light');
    await expect(page.locator('#toastContainer')).toContainText('محفوظ على الجهاز');
});
