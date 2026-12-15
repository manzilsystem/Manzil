const { test, expect } = require('@playwright/test');
const fs = require('node:fs');

// Staging-only: drives the real first-login UI against a disposable owner on the
// staging project. Needs STAGING_E2E=1 and a ctx file (default /tmp/ui/ctx.json)
// written by /tmp/e2e/ui_setup.py, which creates a manager and three owners with
// temporary PINs. CI never runs it: without STAGING_E2E every test is skipped.
// Run with --project=mobile: each test consumes a one-time PIN-change fixture
// (owner A/B/C), so running several configured projects would race the same owners.
const ctxPath = process.env.STAGING_CTX || '/tmp/ui/ctx.json';
const enabled = Boolean(process.env.STAGING_E2E) && fs.existsSync(ctxPath);
const ctx = enabled ? JSON.parse(fs.readFileSync(ctxPath, 'utf8')) : null;
const STAGING_URL = 'https://hrngknhhgzxgjechlvrz.supabase.co';
const PROD_URL = 'https://musvcrkljccubwbcrtjs.supabase.co';

// The service worker would serve js/supabase.js from its cache and bypass the
// route that points the app at staging, so these tests run without it.
test.use({ serviceWorkers: 'block' });

async function pointAtStaging(page) {
    // The functions only allow the app's GitHub Pages origin, so every staging call is
    // proxied through Node and fulfilled in the page (mock responses skip CORS).
    await page.route(/https:\/\/hrngknhhgzxgjechlvrz\.supabase\.co\/.*/, async route => {
        const response = await route.fetch();
        const headers = { ...response.headers() };
        delete headers['content-encoding'];
        delete headers['content-length'];
        headers['access-control-allow-origin'] = 'http://127.0.0.1:8123';
        headers['access-control-allow-headers'] = '*';
        headers['access-control-allow-methods'] = 'GET, POST, PUT, PATCH, DELETE, OPTIONS';
        await route.fulfill({ status: response.status(), headers, body: await response.body() });
    });
    await page.route('**/js/supabase.js*', async route => {
        const response = await route.fetch();
        let body = await response.text();
        body = body
            .replace(`const SUPABASE_URL = '${PROD_URL}';`, `const SUPABASE_URL = '${STAGING_URL}';`)
            .replace(/const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_[^']*'(?:\s*\+\s*'[^']*')*;/, `const SUPABASE_PUBLISHABLE_KEY = '${ctx.pub}';`);
        await route.fulfill({ response, body, headers: { ...response.headers(), 'content-type': 'application/javascript' } });
    });
    await page.route('**/index.html*', async route => {
        const response = await route.fetch();
        let body = await response.text();
        body = body.replace(
            `connect-src 'self' ${PROD_URL} wss://musvcrkljccubwbcrtjs.supabase.co`,
            `connect-src 'self' ${STAGING_URL} wss://hrngknhhgzxgjechlvrz.supabase.co`,
        );
        await route.fulfill({ response, body, headers: { ...response.headers(), 'content-type': 'text/html; charset=utf-8' } });
    });
}

async function ownerLogin(page, phone, pin) {
    await page.goto('/index.html?staging=1');
    await page.waitForFunction(() => typeof window.submitSupabaseLogin === 'function');
    const cfg = await page.evaluate(() => window.manzilSupabaseConfig || null);
    if (!cfg || cfg.url !== STAGING_URL) throw new Error('app is not pointed at staging: ' + JSON.stringify(cfg));
    await page.click('#loginModeOwner');
    await page.fill('#authIdentifier', phone);
    await page.fill('#authPassword', pin);
    await page.click('.auth-login-form button[type="submit"]');
}

async function changePin(page, currentPin, newPin) {
    await expect(page.locator('#ownerPinChangeModal')).toBeVisible({ timeout: 30_000 });
    await page.fill('#currentOwnerPin', currentPin);
    await page.fill('#newOwnerPin', newPin);
    await page.fill('#confirmOwnerPin', newPin);
    await page.click('#ownerPinChangeModal button[type="submit"]');
}

test('first-login PIN change keeps the owner inside the app with a refreshable session', async ({ page }, testInfo) => {
    test.skip(!enabled, 'staging-only');
    test.skip(testInfo.project.name !== 'mobile', 'mobile project only (one-time fixtures)');
    test.setTimeout(120_000);
    await pointAtStaging(page);
    page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text().slice(0, 200)); });
    page.on('request', r => { if (/supabase\.co/.test(r.url())) console.log('REQ', r.method(), r.url().slice(0, 90)); });
    await ownerLogin(page, ctx.A.phone, ctx.A.pin);
    await changePin(page, ctx.A.pin, '654321');
    await expect(page.locator('#ownerPinChangeModal')).toBeHidden({ timeout: 30_000 });
    await expect(page.locator('#pinLockModal')).toBeHidden({ timeout: 30_000 });
    await expect(page.locator('#ownerPinChangeError')).toBeHidden();
    const session = await page.evaluate(() => {
        const key = Object.keys(localStorage).find(k => /-auth-token$/.test(k));
        return key ? JSON.parse(localStorage.getItem(key)) : null;
    });
    expect(session && session.refresh_token).toBeTruthy();
    const refresh = await page.request.post(`${STAGING_URL}/auth/v1/token?grant_type=refresh_token`, {
        data: { refresh_token: session.refresh_token },
        headers: { apikey: ctx.pub, 'Content-Type': 'application/json' },
    });
    expect(refresh.status()).toBe(200);
    await page.screenshot({ path: '/tmp/ui/after-change.png' });
});

test('when the session cannot be renewed the owner gets the clean sign-out message', async ({ page }, testInfo) => {
    test.skip(!enabled, 'staging-only');
    test.skip(testInfo.project.name !== 'mobile', 'mobile project only (one-time fixtures)');
    test.setTimeout(120_000);
    await pointAtStaging(page);
    await page.route('**/functions/v1/complete-owner-pin-change', route => route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true, reauth_required: true }),
    }));
    await ownerLogin(page, ctx.B.phone, ctx.B.pin);
    await changePin(page, ctx.B.pin, '654321');
    await expect(page.locator('#pinLockModal')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#pinErrorMsg')).toContainText('تم تغيير PIN');
    await expect(page.locator('#ownerPinChangeModal')).toBeHidden();
    await page.screenshot({ path: '/tmp/ui/reauth-required.png' });
});

// Prod functions may still be the old version when this client ships: the old response is
// just {ok:true}. Its admin password update revokes the owner's refresh token, so staying
// in would mean a silent session death after ~1h. The owner gets the clean sign-out message.
test('an old-shape response ({ok:true}) signs out with the visible message', async ({ page }, testInfo) => {
    test.skip(!enabled, 'staging-only');
    test.skip(testInfo.project.name !== 'mobile', 'mobile project only (one-time fixtures)');
    test.setTimeout(120_000);
    await pointAtStaging(page);
    await page.route('**/functions/v1/complete-owner-pin-change', async route => {
        const response = await route.fetch();
        const headers = { ...response.headers() };
        delete headers['content-encoding']; delete headers['content-length'];
        headers['access-control-allow-origin'] = 'http://127.0.0.1:8123';
        await route.fulfill({ status: 200, headers, contentType: 'application/json', body: JSON.stringify({ ok: true }) });
    });
    await ownerLogin(page, ctx.C.phone, ctx.C.pin);
    await changePin(page, ctx.C.pin, '654321');
    await expect(page.locator('#pinLockModal')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('#pinErrorMsg')).toContainText('تم تغيير PIN');
    await expect(page.locator('#ownerPinChangeModal')).toBeHidden();
    await page.screenshot({ path: '/tmp/ui/old-shape.png' });
});
