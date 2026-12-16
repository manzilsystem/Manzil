const { test, expect } = require('@playwright/test');
const path = require('path');
const { loadShell } = require('./helpers');

// رسائل الخطأ في شاشة الدخول كانت كتلة واحدة طويلة، والمثال فيه رقمين ورموز لاتينية
// جوه جملة عربية فاتكسر ترتيبهم. الشكل الجديد: سطر قصير للمطلوب، وتحته سطر أصغر
// للمثال بأرقام معزولة اتجاهيًا (LRI…PDI) ومن غير أقواس حوالين المثال كله.
const LRI = '\u2066';
const PDI = '\u2069';
const PHONE_MAIN = 'اكتب رقم الجوال بكود الدولة أو بريد المدير';

// الخانة الفاضية تمامًا بيوقفها المتصفح نفسه (required)، فالحالة اللي بتوصل للرسالة
// هي مسافة أو أي إدخال ما بيتحولش لرقم. والباقي: حروف، رقم ناقص، ورقم من غير كود الدولة.
const STATES = [
    { name: 'empty', identifier: ' ', password: '000000' },
    { name: 'letters', identifier: 'abc', password: '000000' },
    { name: 'short', identifier: '12345', password: '000000' },
    { name: 'no-country-code', identifier: '0512345678', password: '000000' }
];

async function openLogin(page, mode = 'owner') {
    await loadShell(page);
    await page.evaluate(() => {
        const modal = document.getElementById('pinLockModal');
        modal.classList.remove('hidden');
        modal.removeAttribute('inert');
    });
    await page.locator(mode === 'owner' ? '#loginModeOwner' : '#loginModeManager').click();
}

async function submit(page, identifier, password) {
    await page.locator('#authIdentifier').fill(identifier);
    await page.locator('#authPassword').fill(password);
    await page.locator('#pinLockModal .auth-submit').click();
    await page.waitForTimeout(150);
}

function shotPath(testInfo, name) {
    const dir = process.env.SHOT_DIR;
    return dir ? path.join(dir, `${name}.png`) : testInfo.outputPath(`${name}.png`);
}

for (const width of [390, 1440]) {
    for (const state of STATES) {
        test(`owner sign-in shows the phone hint as two lines (${state.name} at ${width}px)`, async ({ page }, testInfo) => {
            await page.setViewportSize({ width, height: 900 });
            let networkCalls = 0;
            await page.route('**/functions/v1/**', route => { networkCalls += 1; return route.abort(); });
            await page.route('**/auth/v1/**', route => { networkCalls += 1; return route.abort(); });

            await openLogin(page, 'owner');
            await submit(page, state.identifier, state.password);

            const box = page.locator('#pinErrorMsg');
            await expect(box).toBeVisible();
            await expect(page.locator('#pinErrorText')).toHaveText(PHONE_MAIN);
            const example = page.locator('#pinErrorExample');
            await expect(example).toBeVisible();
            const exampleText = await example.textContent();
            expect(exampleText).toBe(`مثال: ${LRI}+966562913998${PDI} أو ${LRI}01012345678${PDI}`);
            // الأرقام معزولة اتجاهيًا، ومفيش أقواس حوالين المثال كله.
            expect(exampleText).toContain(`${LRI}+966562913998${PDI}`);
            expect(exampleText).not.toContain('(');
            expect(exampleText).not.toContain(')');

            // سطر المثال أصغر من سطر المطلوب، وبنفس حبر الخطأ.
            const sizes = await page.evaluate(() => {
                const main = document.getElementById('pinErrorText');
                const example = document.getElementById('pinErrorExample');
                const mainSize = parseFloat(getComputedStyle(main).fontSize);
                const exampleSize = parseFloat(getComputedStyle(example).fontSize);
                return {
                    mainSize,
                    exampleSize,
                    mainColor: getComputedStyle(document.getElementById('pinErrorMsg')).color,
                    exampleColor: getComputedStyle(example).color,
                    mainWeight: getComputedStyle(document.getElementById('pinErrorMsg')).fontWeight,
                    exampleWeight: getComputedStyle(example).fontWeight,
                    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
                };
            });
            expect(sizes.exampleSize).toBeLessThan(sizes.mainSize);
            expect(sizes.exampleColor).toBe(sizes.mainColor);
            expect(sizes.overflow).toBeLessThanOrEqual(1);

            // مفيش أي نداء شبكة: التحقق بيقف قبل الإرسال.
            expect(networkCalls).toBe(0);

            await page.locator('#pinLockModal .auth-login-panel').screenshot({ path: shotPath(testInfo, `owner-${state.name}-${width}`) });
        });
    }
}

test('manager sign-in hint keeps the same two-line shape', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await page.route('**/functions/v1/**', route => route.abort());
    await openLogin(page, 'manager');
    // خانة المدير نوعها email، فالمتصفح نفسه بيمنع الإرسال بأي نص مش بريد قبل ما يوصل
    // للدالة. عشان كده بننده الدالة بنفسها زي ما الزرار بينده عليها.
    await page.locator('#authIdentifier').fill('01012345678');
    await page.locator('#authPassword').fill('123456');
    await page.evaluate(() => window.submitSupabaseLogin({ preventDefault() {}, submitter: null, target: { querySelector: () => null } }));
    await page.waitForTimeout(150);

    await expect(page.locator('#pinErrorText')).toHaveText('دخول المدير يحتاج البريد الإلكتروني وكلمة المرور');
    await expect(page.locator('#pinErrorExample')).toHaveText('اختر «مالك الشقة» إذا كان لديك رقم جوال وPIN');
    await page.locator('#pinLockModal .auth-login-panel').screenshot({ path: shotPath(testInfo, 'manager-phone-390') });
});

test('owner sign-in with an email stays on one line with no example', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await openLogin(page, 'owner');
    await submit(page, 'owner@example.com', '000000');

    await expect(page.locator('#pinErrorText')).toHaveText('دخول مالك الشقة يستخدم رقم الجوال المسجل، وليس البريد الإلكتروني.');
    await expect(page.locator('#pinErrorExample')).toBeHidden();
});

test('a short PIN keeps the PIN rule on one line with no example', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 900 });
    await openLogin(page, 'owner');
    await submit(page, '01012345678', '123');

    await expect(page.locator('#pinErrorText')).toHaveText('PIN المالك يجب أن يتكون من 6 أرقام أو 8 أرقام للرمز المؤقت.');
    await expect(page.locator('#pinErrorExample')).toBeHidden();
});
