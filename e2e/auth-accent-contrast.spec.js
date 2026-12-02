const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The sign-in screen is a fixed dark surface. Its accent links and eyebrow text used the
// app theme's --c-primary-ink, which is dark blue in the light theme (2.15:1 on the panel).
const lum = ([r, g, b]) => {
    const f = v => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

for (const width of [390, 1440]) {
    test(`sign-in accent text keeps 4.5:1 in both themes at ${width}px`, async ({ page }) => {
        test.setTimeout(120000);
        await page.setViewportSize({ width, height: 900 });
        await loadShell(page);
        await page.waitForFunction(() => typeof window.setLoginMode === 'function');
        for (const mode of ['manager', 'owner']) {
            await page.evaluate(m => window.setLoginMode(m), mode);
            for (const theme of ['dark', 'light']) {
                await page.evaluate(t => { document.body.setAttribute('data-theme', t); document.documentElement.setAttribute('data-theme', t); }, theme);
                const rows = await page.evaluate(() => {
                    const rgb = css => (css.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
                    const modal = document.getElementById('pinLockModal');
                    const backdrop = rgb(getComputedStyle(document.querySelector('#pinLockModal .auth-shell') || modal).backgroundColor);
                    const out = [];
                    for (const el of modal.querySelectorAll('.auth-link-button, .auth-brand-overline, .auth-kicker, .auth-rights a')) {
                        if (!el.getClientRects().length) continue;
                        let bg = el; let color = [0, 0, 0, 0];
                        while (bg && bg !== document.documentElement) {
                            const c = (getComputedStyle(bg).backgroundColor.match(/[\d.]+/g) || []).map(Number);
                            if (c.length >= 3 && (c[3] === undefined || c[3] > 0.9)) { color = c; break; }
                            bg = bg.parentElement;
                        }
                        out.push({ cls: el.className, fg: rgb(getComputedStyle(el).color), bg: color.length >= 3 ? color.slice(0, 3) : backdrop });
                    }
                    return out;
                });
                expect(rows.length, `${mode}/${theme}: visible accent items`).toBeGreaterThan(0);
                for (const row of rows) {
                    expect(ratio(row.fg, row.bg), `${mode}/${theme} ${row.cls}`).toBeGreaterThanOrEqual(4.5);
                }
            }
        }
    });
}
