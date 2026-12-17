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

const UNAVAILABLE = 'خدمة دخول المالك غير متاحة مؤقتًا. حاول لاحقًا.';
for (const [name, response] of Object.entries({
    '500 plain text': { status: 500, contentType: 'text/plain', body: 'Internal Server Error' },
    '502 html': { status: 502, contentType: 'text/html', body: '<html><body>Bad gateway</body></html>' },
    '404 empty': { status: 404, body: '' },
    '503 json without a known code': { status: 503, contentType: 'application/json', body: JSON.stringify({ message: 'x' }) }
})) {
    test(`owner login blames the service, not the PIN, on ${name}`, async ({ page }) => {
        await page.route('**/functions/v1/owner-login*', route => route.fulfill(response));
        await login(page);
        await expect(page.locator('#pinLockModal')).toContainText(UNAVAILABLE);
        await expect(page.locator('#pinLockModal')).not.toContainText('PIN غير صحيح');
    });
}

test('owner login keeps its message for a rate limit, and a 200 without a session still says no session was made', async ({ page }) => {
    await page.route('**/functions/v1/owner-login*', route => route.fulfill({
        status: 429, contentType: 'application/json', body: JSON.stringify({ error: 'rate_limited', retry_after_seconds: 120 })
    }));
    await login(page);
    await expect(page.locator('#pinLockModal')).toContainText('حاول بعد 2 دقيقة');
    await page.unroute('**/functions/v1/owner-login*');
    await page.route('**/functions/v1/owner-login*', route => route.fulfill({
        status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true })
    }));
    // الزرار بيتقفل طول أي محاولة دخول، وأي ضغطة وهو مقفول بتتجاهل (authLoading في
    // submitSupabaseLogin). الضغطة التانية كانت بتضيع لو المحاولة الأولى لسه بتقرا رد
    // الـ429، فالاختبار كان بيفشل حسب سرعة الـrunner. بنستنى المحاولة الأولى تخلص
    // والزرار يرجع قابل للضغط فعلًا، وبعدها بنضغط. التوقع نفسه ما اتغيرش.
    const submit = page.locator('.auth-login-form button[type="submit"]');
    await expect(submit).toBeEnabled({ timeout: 30_000 });
    await page.fill('#authPassword', '123456');
    await submit.click();
    await expect(page.locator('#pinLockModal')).toContainText('لم تُنشأ جلسة دخول للمالك', { timeout: 15_000 });
});
