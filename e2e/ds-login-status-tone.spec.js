const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// سطر حالة الدخول لازم ياخد توكن النجاح نفسه، مش أخضر البراند ولا أحمر الفلوس.
// الشيك على المتغير المحسوب وعلى التباين، مش على صورة: بنقرا --auth-success-ink
// من الـCSS المحسوب، وبنقارن لون السطر بيه، وبعدها بنحسب التباين على الخلفية
// الزجاجية المقيسة (نفس الأرقام اللي scripts/check-dark-contrast.mjs بيستخدمها).

const GLASS = { dark: [0x18, 0x2c, 0x5b], light: [0xea, 0xec, 0xeb] };

const channel = value => {
    const v = value / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
};
const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const contrast = (fg, bg) => {
    const a = luminance(fg), b = luminance(bg);
    const [hi, lo] = a >= b ? [a, b] : [b, a];
    return (hi + 0.05) / (lo + 0.05);
};
const parseRgb = text => {
    const m = String(text).match(/rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
};
const parseHex = text => {
    const m = String(text).trim().match(/^#([0-9a-f]{6})$/i);
    return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : null;
};

for (const theme of ['dark', 'light']) {
    test(`the login status line takes the success token in ${theme} mode`, async ({ page }) => {
        await page.setViewportSize({ width: 390, height: 844 });
        await loadShell(page);
        await page.waitForFunction(() => typeof window.setAuthModal === 'function');
        await page.evaluate(t => {
            if (t === 'light') document.documentElement.setAttribute('data-theme', 'light');
            else document.documentElement.removeAttribute('data-theme');
        }, theme);
        await page.evaluate(() => setAuthModal(true, 'تم تغيير كلمة المرور بنجاح. سجّل الدخول بكلمة المرور الجديدة.', 'success'));
        const result = await page.evaluate(() => {
            const el = document.getElementById('pinErrorMsg');
            const modal = document.getElementById('pinLockModal');
            const token = getComputedStyle(modal).getPropertyValue('--auth-success-ink').trim();
            return { colour: getComputedStyle(el).color, token, cls: el.className, text: el.textContent.trim() };
        });
        const fg = parseRgb(result.colour);
        const token = parseHex(result.token);
        expect(result.cls, 'success state class').toContain('is-status-ok');
        expect(fg, 'status line colour is a computed rgb').not.toBeNull();
        expect(token, '--auth-success-ink resolves to a hex token').not.toBeNull();
        expect(fg, 'status line uses --auth-success-ink').toEqual(token);
        const ratio = contrast(fg, GLASS[theme]);
        expect(ratio, `success ink contrast in ${theme} mode`).toBeGreaterThanOrEqual(4.5);
    });
}
