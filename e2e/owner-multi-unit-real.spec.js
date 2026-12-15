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
        console.log('BACKEND LOG:\n' + (page.__backendLog || []).join('\n'));
        if (page.__backendLog) {
            await testInfo.attach('backend-log', { body: page.__backendLog.join('\n'), contentType: 'text/plain' });
        }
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
            .replace(/const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_[^']*'(?:\s*\+\s*'[^']*')*;/, `const SUPABASE_PUBLISHABLE_KEY = '${ctx.pub}';`);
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

async function addApartment(page, { name, phone, floorIndex = 1, amount = null }) {
    // مودال الـPIN بيغطي الشاشة (z-60) ولو فاضل مفتوح بيمنع أي ضغطة تحته،
    // فالفحص بيعلّق لحد ما وقته يخلص من غير رسالة تقول السبب.
    await expect(page.locator('#ownerTempPinModal')).toBeHidden({ timeout: 15_000 });
    await openTab(page, 'residents');
    await page.click('#tab-residents button[data-action="openResidentModal"]');
    await expect(page.locator('#residentForm')).toBeVisible();
    await page.fill('#residentName', name);
    await page.selectOption('#residentFloor', { index: floorIndex });
    await page.waitForTimeout(200);
    const apartment = await page.locator('#residentApartment option').nth(1).textContent();
    await page.selectOption('#residentApartment', { index: 1 });
    await page.fill('#residentPhone', phone);
    if (amount !== null) await page.fill('#residentAmount', String(amount));
    // «حفظ الشقة» العادي بيسجّل الشقة بس. إنشاء حساب المالك وPIN المؤقت ليه زرار
    // منفصل جوه قسم «دخول المالك بالجوال» — من غيره مفيش حساب ومفيش PIN.
    // «دخول المالك بالجوال» <details> بيتقفل تاني لو الفورم اترسم من جديد، والضغط على
    // الـsummary ساعات بيحصل قبل الرسم فيرجع مقفول. بنفتحه على العنصر نفسه ونتأكد إن
    // الزرار ظاهر قبل الضغط، بدل ما الضغطة تستنى ٦٠ ثانية على عنصر مخفي.
    await page.evaluate(() => {
        const details = document.getElementById('residentOwnerAccess');
        if (details && !details.open) details.open = true;
    });
    const provisionButton = page.locator('#residentForm [data-action="saveResidentAndProvisionOwner"]');
    await expect(provisionButton).toBeVisible({ timeout: 15_000 });
    await provisionButton.click({ timeout: 60_000 });
    // «إنشاء حساب المالك» بقى بيسأل في نافذة التأكيد الموحّدة قبل ما يعمل الحساب.
    // بنأكدها، والفحص بيفضل بيتحقق من النتيجة النهائية: الحساب بيتعمل ونافذة الرمز بتفتح.
    const createConfirm = page.locator('#appConfirmModal');
    await createConfirm.waitFor({ state: 'visible', timeout: 5_000 }).catch(() => {});
    if (await createConfirm.isVisible()) {
        await expect(page.locator('#appConfirmTitle')).toHaveText('تأكيد إنشاء حساب المالك');
        await page.click('#appConfirmSubmit');
        await expect(createConfirm).toBeHidden({ timeout: 15_000 });
    }
    return apartment.trim();
}

// المودال بيظهر لما التطبيق يعمل حساب مالك جديد. ممكن يظهر تاني لو أعاد التجهيز،
// فبنقرا آخر رقم اتكتب بدل ما نفترض إن الأول هو اللي هيفضل.
async function readTemporaryPin(page, { optional = false } = {}) {
    const modal = page.locator('#ownerTempPinModal');
    try {
        await expect(modal).toBeVisible({ timeout: optional ? 8_000 : 30_000 });
    } catch (error) {
        if (optional) return null;
        throw error;
    }
    const pin = await page.locator('#ownerTempPinValue').inputValue();
    expect(pin).toMatch(/^\d{8}$/);
    // الإغلاق بزر المودال نفسه: Escape مش مربوط، والمودال لو فضل مفتوح بيمنع
    // الضغطة اللي بعده (وده اللي خلّى الشقة التانية تعلّق ٤ دقايق).
    await page.click('#ownerTempPinModal [data-action="closeOwnerTempPinModal"]');
    await expect(modal).toBeHidden({ timeout: 15_000 });
    return pin;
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
    page.__backendLog = log;
    return log;
}

test('a manager links a second apartment to the same owner phone, and the owner sees both units', async ({ page }, testInfo) => {
    test.skip(!enabled, 'runs only in the multi-unit CI job');
    test.setTimeout(240_000);
    await pointAtLocalStack(page);
    // ربط رقم موجود بيستخدم confirm() من المتصفح. معالج دائم (مش once) عشان أي
    // مودال من المتصفح ما يعلّقش الـclick ولا يفشل ربط الشقة التانية.
    page.on('dialog', dialog => dialog.accept());
    const backendLog = watchBackend(page);

    try {
        await signInManager(page);
    } catch (error) {
        console.log('BACKEND LOG:\n' + backendLog.join('\n'));
        await testInfo.attach('backend-log', { body: backendLog.join('\n'), contentType: 'text/plain' });
        throw error;
    }

    // إعادة المحاولة بتشتغل على نفس العمارة، فبتاخد دور ورقم تانيين عشان ما تصطدمش
    // بشقة الجولة اللي فشلت (رقم الشقة فريد في العمارة).
    const attempt = testInfo.retry || 0;
    const ownerPhone = attempt === 0 ? OWNER_PHONE : `+20150000022${attempt + 2}`;
    const floorIndex = 1 + attempt;

    // ١) الشقة الأولى: حساب مالك جديد برقم الواتساب التجريبي.
    const firstApartment = await addApartment(page, { name: 'مالك الوحدتين', phone: ownerPhone, floorIndex, amount: 500 });
    const firstPin = await readTemporaryPin(page);

    // ٢) الشقة التانية بنفس الرقم: ده اللي كان بيترفض قبل الإصلاح.
    // وبقيمة اشتراك مختلفة عن الأولى، عشان «كل شقة بحسابها» يبان في الأرقام
    // بدل ما يكون الاختلاف في النص صفر لأن الاتنين بنفس القيمة.
    const secondApartment = await addApartment(page, { name: 'مالك الوحدتين', phone: ownerPhone, floorIndex, amount: 750 });
    const secondPin = await readTemporaryPin(page, { optional: true });
    const temporaryPin = secondPin || firstPin;
    expect(secondApartment).not.toEqual(firstApartment);

    // ٣) المالك يدخل برقمه والـPIN المؤقت، ويغيّره، ويشوف الشقتين.
    await page.evaluate(() => supabaseClient.auth.signOut());
    await page.goto('/index.html');
    await page.waitForFunction(() => typeof window.submitSupabaseLogin === 'function');
    await page.click('#loginModeOwner');
    await page.fill('#authIdentifier', ownerPhone);
    await page.fill('#authPassword', temporaryPin);
    await page.click('.auth-login-form button[type="submit"]');
    await expect(page.locator('#ownerPinChangeModal')).toBeVisible({ timeout: 60_000 });
    await page.fill('#currentOwnerPin', temporaryPin);
    await page.fill('#newOwnerPin', OWNER_PIN);
    await page.fill('#confirmOwnerPin', OWNER_PIN);
    await page.click('#ownerPinChangeModal button[type="submit"]');
    // الانتظار هنا على الشرط نفسه لا على مهلة عمياء: بوابة المالك ظاهرة، وmodal-open خرج من البودي.
    // الفحص ده كان بيفشل أحياناً لأن الـ60 ثانية كانت بتضيع على حالة واحدة بدون ما تقول إيه اللي ناقص.
    await page.waitForFunction(() => {
        const portal = document.getElementById('ownerPortal');
        if (!portal) return false;
        const style = getComputedStyle(portal);
        const visible = style.display !== 'none' && style.visibility !== 'hidden' && portal.getBoundingClientRect().height > 0;
        return visible && !document.body.classList.contains('modal-open');
    }, null, { timeout: 25_000 }).catch(async () => {
        const state = await page.evaluate(() => {
            const portal = document.getElementById('ownerPortal');
            const style = portal ? getComputedStyle(portal) : null;
            const openModals = [...document.querySelectorAll('.modal')].filter((m) => getComputedStyle(m).display !== 'none').map((m) => m.id);
            return {
                portalClass: portal ? portal.className : 'missing',
                portalDisplay: style ? style.display : 'n/a',
                portalHeight: portal ? Math.round(portal.getBoundingClientRect().height) : 0,
                bodyClass: document.body.className,
                openModals,
                splash: !!document.getElementById('appSplash')
            };
        });
        throw new Error('owner portal never opened after the PIN change; DOM state: ' + JSON.stringify(state));
    });

    // بيانات المالك بتتحمّل بعد ظهور البوابة، فبنستنى الشقتين توصلوا للـstate
    // قبل ما نعدّ الأزرار — وإلا العدّاد بيقيس سباق تحميل مش نتيجة.
    await page.waitForFunction(() => {
        try {
            return Array.isArray(state.residents) && state.residents.length >= 2;
        } catch (error) {
            return false;
        }
    }, { timeout: 30_000 }).catch(() => {});
    const ownerState = await page.evaluate(() => {
        let residents = 'no-state';
        let current = null;
        let ownerUid = null;
        try { residents = (state.residents || []).map(r => ({ id: r.id, apt: r.apartmentNumber, uid: r.userId || r.user_id || null })); } catch (error) { residents = 'no-state'; }
        try { current = currentResidentId; } catch (error) { current = null; }
        try { ownerUid = activeSession?.user?.id || null; } catch (error) { ownerUid = null; }
        return {
            residents,
            current,
            ownerUid,
            switcherButtons: document.querySelectorAll('#ownerUnitSwitcher .ow-unit').length,
        };
    });
    console.log('OWNER STATE ' + JSON.stringify(ownerState));

    const units = page.locator('#ownerUnitSwitcher .ow-unit');
    await expect(units).toHaveCount(2);

    // كل شقة بحسابها: التبديل بينهم بيغيّر الأرقام.
    const figures = page.locator('#ownerPortal .ow-figures');
    const firstFigures = await figures.textContent();
    await units.nth(1).click();
    await expect(units.nth(1)).toHaveAttribute('aria-pressed', 'true');
    const secondFigures = await figures.textContent();
    expect(secondFigures).not.toEqual(firstFigures);

    // شارة الشقة على صف الإشعار **مش** بتتفحص هنا: في السيناريو ده المالك مش بيوصله
    // إشعار أصلاً (مفيش دفعة ولا متأخرات مسجّلة)، ولو فحصناها من غير ما نولّد إشعار
    // حقيقي كان هيبقى «نجاح وهو مش بيمتحن حاجة». التغطية في
    // tests/owner-notification-unit-label.integration.sql: بيولّد إشعار لكل شقة
    // وبيتأكد إن نصه فيه رقم شقته — وبيتشغّل في نفس الـPR عبر خطوة local-seed.

    // الخصوصية: قايمة المدير (كل الشقق) مش في دور المالك.
    const residentsTab = page.locator('#tab-residents');
    await expect(residentsTab).toBeHidden();
    // innerText مش textContent: textContent بيقرا الأقسام المخفية كمان (شاشة المدير
    // فاضلة في الـDOM ومخفية)، فكان بيطيح على نص مش ظاهر للمالك أصلاً.
    const visibleText = await page.locator('body').innerText();
    expect(visibleText).not.toContain('شقة جديدة');
    await expect(page.locator('#tab-residents button[data-action="openResidentModal"]')).toBeHidden();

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
