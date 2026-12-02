const { test, expect } = require('@playwright/test');

// A phone with no network must not tell the owner their PIN is wrong.
test.use({ serviceWorkers: 'block' });
test.setTimeout(120_000);

const login = async page => {
    await page.goto('/index.html');
    await page.waitForFunction(() => typeof window.submitSupabaseLogin === 'function' && typeof setLoginMode === 'function');
    await page.evaluate(() => setLoginMode('owner'));
    await page.fill('#authIdentifier', '01012345678');
    await page.fill('#authPassword', '123456');
    await page.locator('.auth-login-form button[type="submit"]').click();
};

test('owner login says the connection failed when the request never reaches the server', async ({ page }) => {
    await page.route('**/functions/v1/owner-login*', route => route.abort('internetdisconnected'));
    await login(page);
    await expect(page.locator('#pinLockModal')).toContainText('تعذر الاتصال، تأكد من الإنترنت وحاول مرة أخرى.');
    await expect(page.locator('#pinLockModal')).not.toContainText('PIN غير صحيح');
});

test('owner login still says wrong PIN when the server answers with a refusal', async ({ page }) => {
    await page.route('**/functions/v1/owner-login*', route => route.fulfill({
        status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'invalid_credentials' })
    }));
    await login(page);
    await expect(page.locator('#pinLockModal')).toContainText('رقم الجوال أو PIN غير صحيح.');
});
