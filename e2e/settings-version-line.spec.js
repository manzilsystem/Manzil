const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

async function openSettings(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.openSettingsModal === 'function');
    await page.evaluate(() => {
        // The backup panel calls the Edge Function; keep the browser test offline.
        window.callBackupConsole = async () => ({ backups: [], restoreRequests: [], backupRequests: [] });
        window.currentUserRole = 'manager';
        window.openSettingsModal();
    });
    await expect(page.locator('#settingsModal')).toBeVisible();
}

test('settings ends with the installed release and the moment it landed', async ({ page }) => {
    await openSettings(page);

    const line = page.locator('#settingsAppVersion');
    await expect(line).toBeVisible();
    await expect(line).toContainText('الإصدار v');
    await expect(line).toContainText('آخر تحديث');
    // الأرقام عربية-هندية زي باقي الشاشة (١٤ ديسمبر ٢٠٢٦)، ومعرّف الإصدار وحده لاتيني
    // لأنه معرّف مش رقم.
    await expect(line).toContainText(/[٠-٩]/);
    await expect(page.locator('.settings-app-version-id')).toHaveText(/^v?\d+\.\d+\.\d+$/);
    // The line closes the footer, under the save/close buttons.
    await expect(page.locator('.settings-footer #settingsAppVersion')).toHaveCount(1);
});

test('the install moment stays put when the app is opened again', async ({ page }) => {
    await openSettings(page);
    const first = await page.locator('#settingsAppVersion').textContent();

    // A fresh load of the app, which is what a user does the next morning.
    await openSettings(page);
    await expect(page.locator('#settingsAppVersion')).toHaveText(first);
});

test('the release line fits a 390px phone instead of overflowing', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openSettings(page);

    const metrics = await page.locator('#settingsAppVersion').evaluate(element => ({
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
        height: element.getBoundingClientRect().height,
        documentWidth: document.documentElement.scrollWidth,
        viewport: window.innerWidth
    }));

    expect(metrics.height).toBeGreaterThan(0);
    expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
    expect(metrics.documentWidth).toBeLessThanOrEqual(metrics.viewport + 1);
});
