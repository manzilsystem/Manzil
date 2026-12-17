// staging-only: قسم «الأجهزة» على قاعدة بيانات staging حقيقية.
//
// بيدخل بحساب مدير من جهازين مختلفين (موبايل وديسكتوب)، بيتأكد إن الاتنين بيظهروا
// في القسم، بياخد صور، وبيطرد جهاز الديسكتوب من الموبايل، وبعدها بيتأكد إن
// refresh token بتاع الجهاز المطرود بقى مرفوض على السيرفر.
//
// التشغيل: STAGING_E2E=1 وملف ctx فيه البريد وكلمة المرور والمفتاح العام
// (DEVICES_CTX، الافتراضي /tmp/devices-ctx.json). CI ما بيشغّلوش.
const { test, expect, devices } = require('@playwright/test');
const fs = require('node:fs');

const ctxPath = process.env.DEVICES_CTX || '/tmp/devices-ctx.json';
const enabled = Boolean(process.env.STAGING_E2E) && fs.existsSync(ctxPath);
const ctx = enabled ? JSON.parse(fs.readFileSync(ctxPath, 'utf8')) : null;
const STAGING_URL = 'https://hrngknhhgzxgjechlvrz.supabase.co';
const PROD_URL = 'https://musvcrkljccubwbcrtjs.supabase.co';

// السيرفس وركر بيخدّم js/supabase.js من الكاش ويتخطى التحويل لـstaging.
test.use({ serviceWorkers: 'block' });

async function pointAtStaging(page) {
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

async function managerLogin(page) {
    await page.goto('/index.html?staging=1');
    await page.waitForFunction(() => typeof window.submitSupabaseLogin === 'function');
    const config = await page.evaluate(() => window.manzilSupabaseConfig || null);
    if (!config || config.url !== STAGING_URL) throw new Error('app is not pointed at staging: ' + JSON.stringify(config));
    await page.fill('#authIdentifier', ctx.email);
    await page.fill('#authPassword', ctx.password);
    await page.click('.auth-login-form button[type="submit"]');
    await page.waitForFunction(() => {
        const key = Object.keys(localStorage).find(name => /-auth-token$/.test(name));
        return Boolean(key);
    }, undefined, { timeout: 60_000 });
    await expect(page.locator('#settingsModal')).toBeHidden();
}

async function openDevices(page) {
    await page.waitForFunction(() => typeof window.openSettingsModal === 'function' && typeof window.switchSettingsTab === 'function', undefined, { timeout: 30_000 });
    await page.evaluate(() => window.openSettingsModal());
    await expect(page.locator('#settingsModal')).toBeVisible();
    if (page.viewportSize().width >= 901) {
        await page.locator('.settings-nav-item[data-settings-nav="devices"]').click();
    } else {
        await page.locator('#settings-tab-devices').click();
    }
    await expect(page.locator('#settings-panel-devices')).toBeVisible();
    await expect(page.locator('#settingsDevicesList .settings-device').first()).toBeVisible({ timeout: 30_000 });
}

function refreshTokenOf(page) {
    return page.evaluate(() => {
        const key = Object.keys(localStorage).find(name => /-auth-token$/.test(name));
        if (!key) return null;
        try { return JSON.parse(localStorage.getItem(key)).refresh_token || null; } catch { return null; }
    });
}

test('staging: both real devices appear, and revoking one kills its refresh token', async ({ browser }, testInfo) => {
    test.skip(!enabled, 'staging-only');
    test.skip(testInfo.project.name !== 'desktop', 'بيشغّل الشاشتين بنفسه');
    test.setTimeout(240_000);

    const mobileContext = await browser.newContext({ ...devices['Pixel 5'] });
    const desktopContext = await browser.newContext({ ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } });
    const mobilePage = await mobileContext.newPage();
    const desktopPage = await desktopContext.newPage();
    await pointAtStaging(mobilePage);
    await pointAtStaging(desktopPage);

    await managerLogin(desktopPage);
    await managerLogin(mobilePage);
    await openDevices(desktopPage);
    await openDevices(mobilePage);

    const desktopRefresh = await refreshTokenOf(desktopPage);
    expect(desktopRefresh).toBeTruthy();

    // الجهاز الحالي على الموبايل هو الموبايل، وعلى الديسكتوب هو الديسكتوب، والاتنين
    // شايفين نفس الجلسات.
    await expect(mobilePage.locator('#settingsDevicesList .settings-device.is-current .settings-device-name')).toContainText('أندرويد');
    await expect(desktopPage.locator('#settingsDevicesList .settings-device.is-current .settings-device-name')).toContainText('ويندوز');
    const mobileCount = await mobilePage.locator('#settingsDevicesList .settings-device').count();
    const desktopCount = await desktopPage.locator('#settingsDevicesList .settings-device').count();
    expect(mobileCount).toBeGreaterThanOrEqual(2);
    expect(desktopCount).toBe(mobileCount);
    await expect(mobilePage.locator('#settingsDevicesList .settings-device.is-current .settings-device-revoke')).toHaveCount(0);

    await mobilePage.screenshot({ path: '/downloads/devices-staging-mobile.png' });
    await desktopPage.screenshot({ path: '/downloads/devices-staging-desktop.png' });
    await mobilePage.evaluate(() => document.querySelector('#settingsDevicesList').scrollIntoView({ block: 'center' }));
    await mobilePage.screenshot({ path: '/downloads/devices-staging-mobile-list.png' });

    // طرد جهاز الديسكتوب من الموبايل.
    const desktopRow = mobilePage.locator('#settingsDevicesList .settings-device:not(.is-current)').filter({ hasText: 'ويندوز' }).first();
    await expect(desktopRow).toBeVisible();
    await desktopRow.locator('.settings-device-revoke').click();
    await expect(mobilePage.locator('#appConfirmModal')).toBeVisible();
    await mobilePage.screenshot({ path: '/downloads/devices-staging-confirm.png' });
    await mobilePage.locator('#appConfirmSubmit').click();
    await expect(mobilePage.locator('#appConfirmModal')).toBeHidden();
    await expect(mobilePage.locator('#settingsDevicesNote')).toContainText('اتقفلت الجلسة');
    await expect(mobilePage.locator('#settingsDevicesList .settings-device')).toHaveCount(mobileCount - 1);
    await mobilePage.screenshot({ path: '/downloads/devices-staging-after-revoke.png' });

    // الدليل على السيرفر: refresh token بتاع الجهاز المطرود بقى مرفوض.
    const refresh = await mobilePage.request.post(`${STAGING_URL}/auth/v1/token?grant_type=refresh_token`, {
        data: { refresh_token: desktopRefresh },
        headers: { apikey: ctx.pub, 'Content-Type': 'application/json' },
    });
    expect([400, 401]).toContain(refresh.status());

    await mobileContext.close();
    await desktopContext.close();
});
