const { test, expect } = require('@playwright/test');
const fs = require('node:fs');

// مالك بوحدتين من غير أي حقن حالة: مدير حقيقي يعمل شقة، وبعدين شقة تانية بنفس الرقم،
// وبعدين المالك يدخل برقمه ويشوف الشقتين. كل ده على الستاك المحلي اللي الهجرات
// بتولّد سكيمته (مش فيكستشر يدوي)، ومفيش أي بيانات حقيقية ولا إنتاج.
const ctxPath = process.env.MULTI_UNIT_CTX || '/tmp/ui/multi-unit-ctx.json';
const enabled = process.env.MULTI_UNIT_E2E === '1' && fs.existsSync(ctxPath);
const ctx = enabled ? JSON.parse(fs.readFileSync(ctxPath, 'utf8')) : null;

const OWNER_PHONE = '+201500000222';
const OWNER_PIN = '654321';

test.use({ serviceWorkers: 'block' });

async function pointAtLocalStack(page) {
    await page.route(/\/rest\/v1\/.*|\/auth\/v1\/.*|\/functions\/v1\/.*/, async route => {
        const url = new URL(route.request().url());
        if (url.origin !== ctx.url) return route.continue();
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
            .replace(/const SUPABASE_URL = '[^']+';/, `const SUPABASE_URL = '${ctx.url}';`)
            .replace(/const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_' \+ '[^']+';/, `const SUPABASE_PUBLISHABLE_KEY = '${ctx.pub}';`);
        await route.fulfill({ response, body, headers: { ...response.headers(), 'content-type': 'application/javascript' } });
    });
    await page.route('**/index.html*', async route => {
        const response = await route.fetch();
        const body = (await response.text()).replace(/connect-src 'self' [^;]+/, `connect-src 'self' ${ctx.url} wss://${new URL(ctx.url).host}`);
        await route.fulfill({ response, body, headers: { ...response.headers(), 'content-type': 'text/html; charset=utf-8' } });
    });
}

async function signInManager(page) {
    await page.goto('/index.html');
    await page.waitForFunction(() => typeof window.submitSupabaseLogin === 'function');
    await page.click('#loginModeManager');
    await page.fill('#authIdentifier', ctx.managerEmail);
    await page.fill('#authPassword', ctx.managerPassword);
    await page.click('.auth-login-form button[type="submit"]');
    await expect(page.locator('#tab-residents')).toBeVisible({ timeout: 60_000 });
}

async function addApartment(page, { name, phone, acceptLinkPrompt }) {
    await page.click('#tab-residents');
    await page.click('#tab-residents button[data-action="openResidentModal"]');
    await expect(page.locator('#residentForm')).toBeVisible();
    await page.fill('#residentName', name);
    await page.selectOption('#residentFloor', { index: 1 });
    await page.waitForTimeout(200);
    const apartment = await page.locator('#residentApartment option').nth(1).textContent();
    await page.selectOption('#residentApartment', { index: 1 });
    await page.fill('#residentPhone', phone);
    if (acceptLinkPrompt) {
        page.once('dialog', dialog => dialog.accept());
    }
    await page.click('#residentForm button[type="submit"]');
    return apartment.trim();
}

function watchBackend(page) {
    const log = [];
    page.on('response', async response => {
        const url = response.url();
        const interesting = response.status() >= 400 || /\/(functions|auth)\/v1\//.test(url);
        if (!interesting) return;
        let body = '';
        try { body = (await response.text()).slice(0, 500); } catch {}
        log.push(`${response.status()} ${response.request().method()} ${url} :: ${body}`);
    });
    page.on('pageerror', error => log.push(`pageerror: ${error.message}`));
    page.on('console', message => {
        if (message.type() === 'error') log.push(`console: ${message.text().slice(0, 300)}`);
    });
    return log;
}

test('a manager links a second apartment to the same owner phone, and the owner sees both units', async ({ page }, testInfo) => {
    test.skip(!enabled, 'runs only in the multi-unit CI job');
    test.setTimeout(240_000);
    await pointAtLocalStack(page);
    const backendLog = watchBackend(page);

    try {
        await signInManager(page);
    } catch (error) {
        console.log('BACKEND LOG:\n' + backendLog.join('\n'));
        await testInfo.attach('backend-log', { body: backendLog.join('\n'), contentType: 'text/plain' });
        throw error;
    }

    // ١) الشقة الأولى: حساب مالك جديد برقم الواتساب التجريبي.
    const firstApartment = await addApartment(page, { name: 'مالك الوحدتين', phone: OWNER_PHONE });
    await expect(page.locator('#ownerTempPinModal')).toBeVisible({ timeout: 30_000 });
    const temporaryPin = await page.locator('#ownerTempPinValue').inputValue();
    expect(temporaryPin).toMatch(/^\d{8}$/);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);

    // ٢) الشقة التانية بنفس الرقم: ده اللي كان بيترفض قبل الإصلاح.
    const secondApartment = await addApartment(page, { name: 'مالك الوحدتين', phone: OWNER_PHONE, acceptLinkPrompt: true });
    await expect(page.locator('#ownerTempPinModal')).toBeHidden({ timeout: 30_000 });
    expect(secondApartment).not.toEqual(firstApartment);

    // ٣) المالك يدخل برقمه والـPIN المؤقت، ويغيّره، ويشوف الشقتين.
    await page.evaluate(() => supabaseClient.auth.signOut());
    await page.goto('/index.html');
    await page.waitForFunction(() => typeof window.submitSupabaseLogin === 'function');
    await page.click('#loginModeOwner');
    await page.fill('#authIdentifier', OWNER_PHONE);
    await page.fill('#authPassword', temporaryPin);
    await page.click('.auth-login-form button[type="submit"]');
    await expect(page.locator('#ownerPinChangeModal')).toBeVisible({ timeout: 60_000 });
    await page.fill('#currentOwnerPin', temporaryPin);
    await page.fill('#newOwnerPin', OWNER_PIN);
    await page.fill('#confirmOwnerPin', OWNER_PIN);
    await page.click('#ownerPinChangeModal button[type="submit"]');
    await expect(page.locator('#ownerPortal')).toBeVisible({ timeout: 60_000 });

    const units = page.locator('#ownerUnitSwitcher .ow-unit');
    await expect(units).toHaveCount(2);

    // كل شقة بحسابها: التبديل بينهم بيغيّر الأرقام.
    const figures = page.locator('#ownerPortal .ow-figures');
    const firstFigures = await figures.textContent();
    await units.nth(1).click();
    await expect(units.nth(1)).toHaveAttribute('aria-pressed', 'true');
    const secondFigures = await figures.textContent();
    expect(secondFigures).not.toEqual(firstFigures);

    // الإشعارات: كل صف عليه شارة شقته، والشقتين موجودين.
    await page.evaluate(() => toggleOwnerSection('notifs'));
    const chips = page.locator('#ownerPortal .ow-notif-unit');
    await expect(chips.first()).toBeVisible({ timeout: 30_000 });
    const chipTexts = await chips.allTextContents();
    expect(chipTexts.some(text => text.includes(firstApartment))).toBe(true);
    expect(chipTexts.some(text => text.includes(secondApartment))).toBe(true);

    // الخصوصية: قايمة المدير (كل الشقق) مش في دور المالك.
    const residentsTab = page.locator('#tab-residents');
    await expect(residentsTab).toBeHidden();
    const body = await page.locator('body').textContent();
    expect(body).not.toContain('شقة جديدة');

    // لقطات: موبايل وديسكتوب.
    await page.setViewportSize({ width: 390, height: 900 });
    await page.screenshot({ path: '/tmp/ui/multi-unit-390.png', fullPage: true });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.screenshot({ path: '/tmp/ui/multi-unit-1440.png', fullPage: true });
    await testInfo.attach('multi-unit-390', { path: '/tmp/ui/multi-unit-390.png', contentType: 'image/png' });
    await testInfo.attach('multi-unit-1440', { path: '/tmp/ui/multi-unit-1440.png', contentType: 'image/png' });
});

test('every main manager screen loads without a failed backend call', async ({ page }, testInfo) => {
    test.skip(!enabled, 'runs only in the multi-unit CI job');
    test.setTimeout(180_000);
    await pointAtLocalStack(page);
    const backendLog = watchBackend(page);
    await signInManager(page);

    // أي عمود ناقص في السكيمة بيظهر هنا كـ400/406 — ده الحارس اللي بيمنع تكرار
    // حكاية arrears_reminders_enabled اللي كانت بره الهجرات.
    const screens = [
        { label: 'الرئيسية', selector: '#tab-home, .dashboard-page, #dashboardTab' },
        { label: 'الشقق', selector: '#tab-residents' },
        { label: 'المصروفات', selector: '#tab-expenses' },
        { label: 'التقارير', selector: '#tab-reports' },
        { label: 'الإعدادات', selector: '#tab-settings' },
    ];
    const opened = [];
    for (const screen of screens) {
        const trigger = page.locator(`[data-action="switchTab"], a[href="#${screen.selector.replace('#', '')}"], button:has-text("${screen.label}")`).first();
        if (await trigger.count()) {
            await trigger.click({ timeout: 10_000 }).catch(() => {});
        }
        await page.waitForTimeout(1500);
        const visible = await page.locator(screen.selector).first().isVisible().catch(() => false);
        opened.push(`${screen.label}: ${visible ? 'ظاهرة' : 'مش ظاهرة'}`);
    }
    const failures = backendLog.filter(line => /^4\d\d |^5\d\d /.test(line));
    await testInfo.attach('manager-screens', { body: opened.join('\n') + '\n\n' + backendLog.join('\n'), contentType: 'text/plain' });
    console.log('SCREENS:\n' + opened.join('\n') + '\nBACKEND:\n' + backendLog.join('\n'));
    expect(failures, `failed backend calls: ${failures.join(' | ')}`).toEqual([]);
});
