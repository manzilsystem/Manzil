const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The lock screen opens on the account type this device used last, and the password field can be
// revealed without retyping.

test('the login screen remembers the account type used last', async ({ page }) => {
    await loadShell(page);
    await page.waitForSelector('#pinLockModal');
    const manager = page.locator('#loginModeManager');
    const owner = page.locator('#loginModeOwner');
    await expect(manager).toHaveAttribute('aria-pressed', 'true');
    await owner.click();
    await expect(owner).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await page.waitForSelector('#pinLockModal');
    await expect(page.locator('#loginModeOwner')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#loginModeManager')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#pinLockTitle')).toHaveText('دخول مالك الشقة');
});

test('the password field has an eye that reveals and hides what was typed', async ({ page }) => {
    await loadShell(page);
    await page.waitForSelector('#authPassword');
    const password = page.locator('#authPassword');
    const toggle = page.locator('#authPasswordToggle');
    await expect(password).toHaveAttribute('type', 'password');
    await password.fill('secret123');
    await toggle.click();
    await expect(password).toHaveAttribute('type', 'text');
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await expect(toggle).toHaveAttribute('aria-label', 'إخفاء كلمة المرور');
    await toggle.click();
    await expect(password).toHaveAttribute('type', 'password');
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});
