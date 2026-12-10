const { test, expect } = require('@playwright/test');

// One press of "login" is one /token request and one press of lock is one /logout request.
// Lock followed by a direct login from the same page must always send the login.
test.use({ serviceWorkers: 'block' });

// توكن وهمي بالشكل اللي supabase-js بيتحقق منه فعلًا (header.payload.signature بترميز base64url)،
// وإلا setSession بيرفضه قبل ما يعمل أي طلب.
const b64url = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const jwt = (payload) => `${b64url({ alg: 'HS256', typ: 'JWT' })}.${b64url(payload)}.${'A'.repeat(43)}`;
const SESSION = {
    access_token: jwt({ sub: 'user-1', exp: 4102444800, role: 'authenticated' }),
    refresh_token: 'refresh',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: 4102444800,
    user: { id: 'user-1', aud: 'authenticated', email: 'm@example.com', app_metadata: {}, user_metadata: {} }
};

test.setTimeout(180_000);
// الانتظار على الشرط مش على الساعة: على runner مزنوق (٤ شاردات بتتنافس) الطلب بيتأخر
// أكتر من ٥ ثواني والتست يفشل والكود سليم. بنستنى ظهور الطلب بمهلة واسعة،
// وبنستخدم نافذة هدوء قصيرة بس لإثبات إن مفيش طلب زيادة.
const POLL_TIMEOUT = 30_000;
const QUIET_MS = 800;
// مدة الاستجابة الوهمية لطلب الخروج في الـroute تحت (٨٠٠ms) + هامش.
const LOGOUT_SETTLE_MS = 900;
test('login, lock, direct login: one request per press and the second login is sent', async ({ page }) => {
    const calls = { token: 0, logout: 0 };
    // دخول المدير بقى بيمر بدالة manager-login (فيها قفل المحاولات) وبعدها setSession محلي،
    // فطلب الدخول الواحد بيتقاس على المسارين مع بعض: واحد بس لكل ضغطة.
    await page.route('**/functions/v1/manager-login*', async route => {
        calls.token += 1;
        await new Promise(r => setTimeout(r, 150));
        await route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ session: { access_token: SESSION.access_token, refresh_token: SESSION.refresh_token } })
        });
    });
    // setSession بيتحقق من التوكن عند Auth قبل ما يثبته، فبنرد عليه بالمستخدم الوهمي.
    await page.route('**/auth/v1/user*', async route => {
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION.user) });
    });
    await page.route('**/auth/v1/token*', async route => {
        calls.token += 1;
        await new Promise(r => setTimeout(r, 150));
        await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(SESSION) });
    });
    await page.route('**/auth/v1/logout*', async route => {
        calls.logout += 1;
        await new Promise(r => setTimeout(r, 800));
        await route.fulfill({ status: 204, body: '' });
    });
    await page.goto('/index.html');
    await page.waitForFunction(() => typeof window.submitSupabaseLogin === 'function');
    await page.evaluate(() => {
        // eslint-disable-next-line no-undef
        // Slow push release (up to 1.5 s on a phone with notifications on) delays signOut and the SIGNED_OUT event.
        releasePushForSignOut = () => new Promise(resolve => setTimeout(resolve, 800));
        loadState = async () => true; openAuthenticatedApp = async () => { setAuthModal(false); updateAccessSwitchButton(); };
    });
    const fill = async () => {
        await page.fill('#authIdentifier', 'm@example.com');
        await page.fill('#authPassword', 'secret-pass');
    };
    const submit = page.locator('.auth-login-form button[type="submit"]');
    await fill();
    await submit.dblclick();
    await expect.poll(() => calls.token, { timeout: POLL_TIMEOUT }).toBe(1);
    await expect(page.locator('#accessSwitchBtn')).toBeVisible();
    let logouts = 0;
    let tokens = 1;
    for (let round = 0; round < 3; round += 1) {
        // Double press on lock: one logout.
        await page.locator('#accessSwitchBtn').dblclick();
        logouts += 1;
        await expect(page.locator('#pinLockModal')).toBeVisible();
        // Direct login from the same page, while the logout request is still pending.
        await fill();
        await page.keyboard.press('Enter');
        tokens += 1;
        await expect.poll(() => calls.token, { timeout: POLL_TIMEOUT }).toBe(tokens);
        await expect(page.locator('#accessSwitchBtn')).toBeVisible();
        // الخروج اللي كان لسه في الطريق لازم يوصل، ومايتكررش.
        await expect.poll(() => calls.logout, { timeout: POLL_TIMEOUT }).toBe(logouts);
        await page.waitForTimeout(QUIET_MS);
        expect(calls.logout).toBe(logouts);
        expect(calls.token).toBe(tokens);
        // Signed in again: the lock and a login after the logout has fully finished.
        await page.locator('#accessSwitchBtn').click();
        logouts += 1;
        await expect(page.locator('#pinLockModal')).toBeVisible();
        // نستنى الخروج يخلص فعلًا (الطلب + مدة استجابته) قبل الدخول التاني.
        await expect.poll(() => calls.logout, { timeout: POLL_TIMEOUT }).toBe(logouts);
        await page.waitForTimeout(LOGOUT_SETTLE_MS);
        await fill();
        await submit.click();
        tokens += 1;
        await expect.poll(() => calls.token, { timeout: POLL_TIMEOUT }).toBe(tokens);
        await expect(page.locator('#accessSwitchBtn')).toBeVisible();
    }
    await page.waitForTimeout(QUIET_MS);
    expect(calls.logout).toBe(logouts);
    expect(calls.token).toBe(tokens);
});
