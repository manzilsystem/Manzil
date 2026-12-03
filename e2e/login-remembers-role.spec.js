const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// بند د٧: شاشة الدخول كانت بتبدأ دايمًا «مدير المبنى»، وكلمة المرور مفيش طريقة تشوفها.
test('the login screen reopens on the last account type and can reveal the password', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.setLoginMode === 'function');
    await page.evaluate(() => { window.setLoginMode('owner'); });
    await expect(page.locator('#loginModeOwner')).toHaveAttribute('aria-pressed', 'true');
    // إعادة التحميل: الشاشة تفتكر مالك الشقة
    await page.reload();
    await page.waitForFunction(() => typeof window.setLoginMode === 'function');
    await page.evaluate(() => { if (typeof window.setAuthModal === 'function') window.setAuthModal(true); });
    await expect(page.locator('#loginModeOwner')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#pinLockTitle')).toHaveText('دخول مالك الشقة');
    // أيقونة العين
    const password = page.locator('#authPassword');
    await expect(password).toHaveAttribute('type', 'password');
    await page.locator('#authPasswordToggle').click();
    await expect(password).toHaveAttribute('type', 'text');
    await expect(page.locator('#authPasswordToggle')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#authPasswordToggle').click();
    await expect(password).toHaveAttribute('type', 'password');
});
