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

// لما فحص بيفشل، الصورة وحالة الصفحة بيفرّقوا بين «التطبيق عالق» و«الفحص نفسه غلط».
test.afterEach(async ({ page }, testInfo) => {
    if (testInfo.status === testInfo.expectedStatus) return;
    try {
        const name = testInfo.title.replace(/[^\w-]+/g, '-').slice(0, 50);
        await page.screenshot({ path: `/tmp/ui/failure-${name}.png`, fullPage: true });
        const state = await page.evaluate(() => ({
            bodyClass: document.body.className,
            hiddenTabs: Array.from(document.querySelectorAll('section[id^="tab-"]'))
                .filter(el => el.classList.contains('hidden')).map(el => el.id),
            hasManagerBadge: Boolean(document.querySelector('#managerNotificationsBadge')),
            hasResidentsSection: Boolean(document.querySelector('#tab-residents')),
        }));
        console.log('FAILURE STATE', JSON.stringify(state));
    } catch (error) {
        console.log('FAILURE STATE capture failed:', error.message);
    }
});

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
        // الستاك المحلي بيكلم REST على http وrealtime على ws (مش wss)، والـCSP في
        // index.html مكتوب على مضيف الإنتاج. لو ws:// مش مسموح، الـrealtime بيتقفل
        // والشاشة بتفضل مخفية من غير أي طلب باين في اللوج.
        const localHost = new URL(ctx.url).host;
        const body = (await response.text()).replace(
            /connect-src 'self' [^;]+/,
            `connect-src 'self' ${ctx.url} ws://${localHost} wss://${localHost}`
        );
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
    // بعد الدخول التطبيق بيقف على الرئيسية (tab-dashboard) عن قصد، مش على الشقق.
    // الانتظار على #tab-residents كان بيخلّي الفحص يفشل والتطبيق سليم.
    await expect(page.locator('#tab-dashboard')).toBeVisible({ timeout: 60_000 });
}

async function openTab(page, tab) {
    await page.evaluate(name => {
        if (typeof window.switchTab !== 'function') throw new Error('switchTab is not available');
        window.switchTab(name);
    }, tab);
    await expect(page.locator(`#tab-${tab}`)).toBeVisible({ timeout: 30_000 });
}

async function addApartment(page, { name, phone, acceptLinkPrompt }) {
    await openTab(page, 'residents');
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
        // كل طلب للستاك المحلي بيتسجل (مش 4xx بس): لما الشاشة تفضل مخفية، السؤال
        // الأول هو «إيه آخر طلب اتعمل»، وده مش بيبان لو سجلنا الأخطاء بس.
        const interesting = response.status() >= 400
            || /\/(functions|auth)\/v1\//.test(url)
            || url.startsWith(ctx.url);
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
    // كل تاب بيفتح بدالة التطبيق نفسها (نفس اللي الزرار بينادي عليها) — بدل
    // تخمين زرار بالاسم، وده اللي كان بيخلّي الفحص يعتمد على النص العربي.
    const tabs = ['residents', 'income', 'expenses', 'cashbox', 'reports'];
    const opened = [];
    for (const tab of tabs) {
        await openTab(page, tab);
        opened.push(`${tab}: ظاهرة`);
    }
    const failures = backendLog.filter(line => /^4\d\d |^5\d\d /.test(line));
    await testInfo.attach('manager-screens', { body: opened.join('\n') + '\n\n' + backendLog.join('\n'), contentType: 'text/plain' });
    console.log('SCREENS:\n' + opened.join('\n') + '\nBACKEND:\n' + backendLog.join('\n'));
    expect(failures, `failed backend calls: ${failures.join(' | ')}`).toEqual([]);
});

test('notification centre and dashboard alerts read the same notifications, and the unit number matches', async ({ page }, testInfo) => {
    test.skip(!enabled, 'runs only in the multi-unit CI job');
    test.setTimeout(240_000);
    await pointAtLocalStack(page);
    const backendLog = watchBackend(page);
    await signInManager(page);

    // بلاغ دفع معلّق على أول شقة + توليد الإشعارات المجدولة بنفس المسار اللي pg_cron بينادي بيه.
    const seeded = await page.evaluate(async () => {
        const { data: sessionData } = await supabaseClient.auth.getSession();
        const token = sessionData?.session?.access_token || '';
        const headers = { 'Content-Type': 'application/json', apikey: window.manzilSupabaseConfig.key, Authorization: `Bearer ${token}` };
        const base = window.manzilSupabaseConfig.url;
        let { data: residents } = await supabaseClient.from('residents').select('id,apartment_number,monthly_amount').order('apartment_number').limit(1);
        let unit = residents?.[0];
        // الفحوصات بتشتغل بالتوازي على نفس الستاك، فمش مضمون إن فحص الشقق خلص قبله.
        // لو مفيش شقة، الفحص بيعمل واحدة بنفسه بدل ما يفشل بسبب ترتيب.
        if (!unit) {
            const created = await supabaseClient.from('residents')
                .insert({ building_id: activeBuildingId, name: 'ساكن فحص الإشعارات', apartment_number: '9', monthly_amount: 300 })
                .select('id,apartment_number,monthly_amount')
                .single();
            unit = created.data;
        }
        if (!unit) return { error: 'no resident' };
        const report = await fetch(`${base}/rest/v1/owner_payment_reports`, {
            method: 'POST',
            headers: { ...headers, Prefer: 'return=minimal' },
            body: JSON.stringify({ building_id: activeBuildingId, resident_id: unit.id, month: 'ديسمبر 2026', amount: unit.monthly_amount, status: 'pending', dedupe_key: 'multi-unit-alerts-proof' }),
        });
        const generated = await fetch(`${base}/rest/v1/rpc/generate_due_notifications`, { method: 'POST', headers, body: '{}' });
        return { reportStatus: report.status, generatedStatus: generated.status, apartment: unit.apartment_number };
    });
    expect(seeded.error).toBeUndefined();
    expect(seeded.reportStatus).toBeLessThan(300);
    expect(seeded.generatedStatus).toBeLessThan(300);

    // إعادة تحميل عشان التطبيق يقرا الإشعارات الجديدة من نفس المصدر.
    await page.reload();
    await page.waitForFunction(() => typeof window.submitSupabaseLogin === 'function');
    await page.click('#loginModeManager');
    await page.fill('#authIdentifier', ctx.managerEmail);
    await page.fill('#authPassword', ctx.managerPassword);
    await page.click('.auth-login-form button[type="submit"]');
    await expect(page.locator('#managerNotificationsBadge')).toBeVisible({ timeout: 60_000 });

    const numbers = await page.evaluate(() => {
        const arabicToLatin = text => (text || '').replace(/[٠-٩]/g, digit => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit)).replace(/[^\d]/g, '');
        const list = Array.isArray(state.managerNotifications) ? state.managerNotifications : [];
        return {
            stateUnread: list.filter(notification => !notification.readAt).length,
            centerBadge: arabicToLatin(document.getElementById('managerNotificationsBadge')?.textContent || ''),
            dashboardText: document.getElementById('dashboardNotificationsText')?.textContent || '',
            dashboardBadge: document.getElementById('dashboardAlertsCount')?.textContent || '',
            bodies: list.map(notification => notification.body || ''),
        };
    });
    const dashboardNumber = (numbers.dashboardText.match(/[٠-٩]+|\d+/) || [''])[0]
        .replace(/[٠-٩]/g, digit => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit));

    await testInfo.attach('notification-counters', { body: JSON.stringify({ ...numbers, dashboardNumber }, null, 2), contentType: 'application/json' });
    console.log('COUNTERS ' + JSON.stringify({ ...numbers, dashboardNumber }));

    // الرقم لازم يطابق الداتابيز نفسها، مش بس يطابق رقم تاني على الشاشة.
    const dbUnread = await page.evaluate(async () => {
        const { data: sessionData } = await supabaseClient.auth.getSession();
        const token = sessionData?.session?.access_token || '';
        const response = await fetch(`${window.manzilSupabaseConfig.url}/rest/v1/notifications?select=id&read_at=is.null&target_user_id=is.null&building_id=eq.${activeBuildingId}`, {
            headers: { apikey: window.manzilSupabaseConfig.key, Authorization: `Bearer ${token}`, Prefer: 'count=exact' },
        });
        return { status: response.status, count: (response.headers.get('content-range') || '').split('/')[1] || '' };
    });
    console.log('DB UNREAD ' + JSON.stringify(dbUnread));
    await testInfo.attach('db-unread', { body: JSON.stringify(dbUnread), contentType: 'application/json' });
    expect(dbUnread.status).toBeLessThan(300);
    expect(String(dbUnread.count)).toBe(String(numbers.stateUnread));
    expect(numbers.stateUnread).toBeGreaterThan(0);
    expect(String(numbers.stateUnread)).toBe(String(numbers.centerBadge));
    expect(String(numbers.stateUnread)).toBe(String(dashboardNumber));
    expect(backendLog.filter(line => /^4\d\d |^5\d\d /.test(line))).toEqual([]);
});
