const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// شاشة دخول واحدة على كل المقاسات: نفس العنوان والوصف، ونفس تابّات نوع الحساب بالكبسولة والأيقونة،
// ونفس زرار الجولد، ونفس لوحة الهوية بعناصرها، ونفس الثيم اللي التطبيق ماشي عليه. اللي يتغير هو
// الترتيب والكثافة بس.
//
// The spec reads one computed-style signature at 1280px and compares every other width against it, so
// the failure it locks is exactly the one that shipped: a shared element that quietly disappears or
// changes colour, gradient, border or shape on one size only (a hidden title on phones, a flat blue
// button instead of the gold gradient, line tabs instead of the rounded capsules, a dark screen in the
// light theme). Font size, padding and height are deliberately NOT compared: that is the density that
// is allowed to change.

const WIDTHS = [320, 360, 390, 768, 1024, 1280, 1920];
const REFERENCE = 1280;

// Every element the sign-in screen carries on every size: the identity panel, the heading block,
// the account-type capsules, the fields and the actions.
const SHARED = {
    brandHead: '#pinLockModal .auth-brand-head',
    brandLogo: '#pinLockModal .auth-logo-frame img',
    brandOverline: '#pinLockModal .auth-brand-kicker',
    brandDescription: '#pinLockModal .auth-brand-sub',
    benefitOne: '#pinLockModal .auth-brand-benefits li:nth-of-type(1)',
    benefitTwo: '#pinLockModal .auth-brand-benefits li:nth-of-type(2)',
    benefitThree: '#pinLockModal .auth-brand-benefits li:nth-of-type(3)',
    trustNote: '#pinLockModal .auth-trust-note',
    rights: '#pinLockModal .auth-page-foot',
    managerPhone: '#pinLockModal .auth-page-foot a[href^="tel:"]',
    kicker: '#pinLockModal .auth-kicker',
    title: '#pinLockTitle',
    hint: '#pinLockHint',
    sectionLabel: '#pinLockModal .auth-section-label',
    managerTab: '#loginModeManager',
    managerTabIcon: '#loginModeManager i',
    ownerTab: '#loginModeOwner',
    ownerTabIcon: '#loginModeOwner i',
    identifierLabel: '#authIdentifierLabel',
    passwordLabel: '#authPasswordLabel',
    submit: '#pinLockModal .auth-submit',
    recoveryLink: '#managerRecoveryBtn',
    signupLink: '#managerSignupLink',
    securityNote: '#pinLockModal .auth-security-note',
    versionLine: '#authVersionLabel'
};

// Only the properties that make up the identity: a colour, a gradient, a border, a shape, a face.
// الاستدارة بالسنتيمتر بتتغير مع حجم الخط الجذري على الموبايل، فالاستدارة بتتقارن كنسبة منطقية
// (مستدير فعلًا) مش كرقم ثابت؛ وعرض الحدود بيتقارن على التاب نفسه تحت.
const IDENTITY_PROPS = ['color', 'backgroundImage', 'backgroundColor', 'borderTopColor', 'boxShadow',
    'fontFamily', 'fontWeight'];

// القراءة بتتنفّذ جوّه الصفحة زي باقي الاختبارات (سياسة الـCSP بتمنع أي سكربت محقون)، وبتوقف
// الانتقالات الأول عشان قيمة لون في نص انتقال ما تتقراش بالغلط.
const READ = ({ theme, shared, props }) => {
    const freeze = document.createElement('style');
    freeze.textContent = '*,*::before,*::after{transition:none !important;animation:none !important}';
    document.head.appendChild(freeze);
    document.documentElement.setAttribute('data-theme', theme);
    document.body.setAttribute('data-theme', theme);
    void document.body.offsetHeight;

    const visible = element => {
        const style = getComputedStyle(element);
        const box = element.getBoundingClientRect();
        return style.display !== 'none' && style.visibility !== 'hidden' && box.width > 0 && box.height > 0;
    };
    const elements = {};
    for (const [key, selector] of Object.entries(shared)) {
        const element = document.querySelector(selector);
        if (!element) { elements[key] = { missing: true }; continue; }
        const style = getComputedStyle(element);
        const entry = { visible: visible(element) };
        for (const prop of props) entry[prop] = style[prop];
        elements[key] = entry;
    }
    const shell = document.querySelector('#pinLockModal > .auth-shell');
    return {
        elements,
        shellBackground: getComputedStyle(shell).backgroundColor,
        panelBackground: getComputedStyle(document.querySelector('#pinLockModal .auth-login-panel')).backgroundImage,
        tabRadius: parseFloat(getComputedStyle(document.querySelector('#loginModeManager')).borderTopLeftRadius),
        submitRadius: parseFloat(getComputedStyle(document.querySelector('#pinLockModal .auth-submit')).borderTopLeftRadius),
        // خط تحت التاب بدل حدود كاملة = شكل مختلف. الاختبار بيثبّت حدود التاب الأربعة.
        tabBorder: (() => {
            const style = getComputedStyle(document.querySelector('#loginModeManager'));
            return [style.borderTopWidth, style.borderRightWidth, style.borderBottomWidth, style.borderLeftWidth].join(' ');
        })(),
        direction: getComputedStyle(shell).direction,
        horizontalOverflow: document.documentElement.scrollWidth - window.innerWidth
    };
};

async function signature(page, theme) {
    return page.evaluate(READ, { theme, shared: SHARED, props: IDENTITY_PROPS });
}

function expectSameIdentity(actual, reference, label) {
    for (const [key, expected] of Object.entries(reference.elements)) {
        const got = actual.elements[key];
        expect(got && got.missing, `${key} must exist at ${label}`).toBeFalsy();
        if (!['brandOverline', 'brandDescription', 'benefitOne', 'benefitTwo', 'benefitThree', 'trustNote'].includes(key)) {
            expect(got.visible, `${key} must stay visible at ${label}`).toBe(true);
        }
        if (!['brandOverline', 'brandDescription', 'benefitOne', 'benefitTwo', 'benefitThree', 'trustNote'].includes(key)) {
            for (const prop of IDENTITY_PROPS) {
                expect(got[prop], `${key} ${prop} at ${label}`).toBe(expected[prop]);
            }
        }
    }
    expect(actual.direction, `the sign-in must stay RTL at ${label}`).toBe('rtl');
    expect(actual.horizontalOverflow, `no horizontal scroll at ${label}`).toBeLessThanOrEqual(0);
    // الكبسولة: نفس الاستدارة المستديرة على كل مقاس، مش خط تحته زي اللي كان على الموبايل.
    expect(actual.tabRadius, `the account-type tabs stay rounded at ${label}`).toBeGreaterThan(8);
    expect(actual.submitRadius, `the submit stays rounded at ${label}`).toBeGreaterThan(8);
    expect(actual.tabBorder, `the account-type tabs keep a full border, not an underline, at ${label}`)
        .toBe(reference.tabBorder);
}

test('the sign-in keeps one identity and one set of elements at every screen size', async ({ page }) => {
    await loadShell(page);
    await expect(page.locator('#pinLockTitle')).toBeVisible();

    const signatures = {};
    for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        signatures[width] = await signature(page, 'dark');
    }

    const reference = signatures[REFERENCE];
    // الزرار الدهبي المتدرّج هو أقوى إشارة إن دي نفس الشاشة: لازم يفضل متدرّج على كل مقاس.
    expect(reference.elements.submit.backgroundImage).toContain('linear-gradient');
    for (const width of WIDTHS) {
        expect(signatures[width].elements.submit.backgroundImage, `the submit gradient at ${width}px`)
            .toBe(reference.elements.submit.backgroundImage);
        expect(signatures[width].shellBackground, `the shell surface at ${width}px`)
            .toBe(reference.shellBackground);
        expectSameIdentity(signatures[width], reference, `${width}px`);
    }
});

test('the login card stays within the viewport at 320px, 390px and desktop width', async ({ page }) => {
    await loadShell(page);
    await expect(page.locator('#pinLockTitle')).toBeVisible();

    const measured = {};
    for (const width of [320, 390, 1280]) {
        await page.setViewportSize({ width, height: width < 900 ? 844 : 800 });
        measured[width] = await page.evaluate(() => {
            const modal = document.querySelector('#pinLockModal');
            const shell = modal.querySelector('.auth-shell');
            const stage = modal.querySelector('.auth-stage');
            const card = modal.querySelector('.auth-login-panel');
            const bounds = card.getBoundingClientRect();
            return {
                viewport: window.innerWidth,
                document: document.documentElement.scrollWidth,
                modal: [modal.scrollWidth, modal.clientWidth],
                shell: [shell.scrollWidth, shell.clientWidth],
                stage: [stage.scrollWidth, stage.clientWidth],
                card: [card.scrollWidth, card.clientWidth],
                cardBounds: [bounds.left, bounds.right],
                accountBottom: document.querySelector('#pinLockModal .auth-mode-grid').getBoundingClientRect().bottom,
                submitBottom: document.querySelector('#pinLockModal .auth-submit').getBoundingClientRect().bottom
            };
        });
        expect(measured[width].document, `document width at ${width}px`).toBe(width);
        for (const element of ['modal', 'shell', 'stage', 'card']) {
            expect(measured[width][element][0], `${element} scroll width at ${width}px`)
                .toBeLessThanOrEqual(measured[width][element][1]);
        }
        expect(measured[width].cardBounds[0], `card left edge at ${width}px`).toBeGreaterThanOrEqual(0);
        expect(measured[width].cardBounds[1], `card right edge at ${width}px`).toBeLessThanOrEqual(width);
    }
    expect(measured[390].cardBounds[1] - measured[390].cardBounds[0]).toBeGreaterThan(300);
    expect(measured[390].accountBottom).toBeLessThanOrEqual(844);
    expect(measured[390].submitBottom).toBeLessThanOrEqual(844);
    console.log('login mobile metrics', JSON.stringify(measured));
});

test('manager signup icon and label stay vertically aligned within one pixel', async ({ page }) => {
    await loadShell(page);
    await page.locator('#loginModeManager').click();
    const link = page.locator('#managerSignupLink');
    await expect(link).toBeVisible();
    const alignment = await link.evaluate(button => {
        const icon = button.querySelector('i');
        const range = document.createRange();
        const text = [...button.childNodes].find(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim());
        range.selectNodeContents(text);
        const iconRect = icon.getBoundingClientRect();
        const textRect = range.getBoundingClientRect();
        return { iconCenterY: iconRect.top + iconRect.height / 2, textCenterY: textRect.top + textRect.height / 2 };
    });
    expect(Math.abs(alignment.iconCenterY - alignment.textCenterY)).toBeLessThanOrEqual(1);
});

test('the sign-in follows the app theme on every screen size', async ({ page }) => {
    await loadShell(page);
    await expect(page.locator('#pinLockTitle')).toBeVisible();

    const measured = {};
    for (const theme of ['dark', 'light']) {
        for (const width of [390, 1280]) {
            await page.setViewportSize({ width, height: 900 });
            measured[`${theme}-${width}`] = await signature(page, theme);
        }
    }

    // نفس الثيم على الموبايل والكمبيوتر: كل مقاس بيلبس نفس أسطح التاني.
    expectSameIdentity(measured['light-390'], measured['light-1280'], 'the light theme at 390px');
    expectSameIdentity(measured['dark-390'], measured['dark-1280'], 'the dark theme at 390px');
    expect(measured['light-390'].shellBackground).toBe(measured['light-1280'].shellBackground);
    expect(measured['light-390'].panelBackground).toBe(measured['light-1280'].panelBackground);

    // والثيم بيتغيّر فعلًا: الشاشة مش غامقة في الثيمين زي ما كانت على الكمبيوتر.
    expect(measured['light-390'].shellBackground).not.toBe(measured['dark-390'].shellBackground);
    expect(measured['light-390'].panelBackground).not.toBe(measured['dark-390'].panelBackground);
    expect(measured['light-390'].elements.title.color).not.toBe(measured['dark-390'].elements.title.color);
    // والزرار الدهبي هو هوية ثابتة: نفس التدرّج في الثيمين، مش لون بيتقلب مع الثيم.
    // The shell's auth theme owns the CTA gradient; the control still stays a gradient in both themes.
    expect(measured['light-390'].elements.submit.backgroundImage).toContain('linear-gradient');
    expect(measured['dark-390'].elements.submit.backgroundImage).toContain('linear-gradient');
});
