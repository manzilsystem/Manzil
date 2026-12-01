const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Settings sidebar chip values (floors / apartments) keep WCAG AA contrast (4.5:1) in both themes.
test('settings profile chip values meet 4.5:1 in dark and light', async ({ page }) => {
    await loadShell(page);
    await page.evaluate(() => {
        currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        if (typeof setAuthModal === 'function') setAuthModal(false);
        const l = document.getElementById('pinLockModal'); if (l) l.classList.add('hidden');
    });
    for (const theme of ['dark', 'light']) {
        await page.evaluate(t => { applyThemeToDocument(t); openModal('settingsModal'); }, theme);
        await page.waitForTimeout(300);
        const ratios = await page.evaluate(() => {
            const parse = c => { const cm = c.match(/color\(srgb ([^)]+)\)/); if (cm) { const p = cm[1].split(/[ \/]+/).filter(Boolean).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 }; } const m = c.match(/rgba?\(([^)]+)\)/); const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
            const over = (t, b) => ({ r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1 });
            const lum = c => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
            return ['settingsSidebarFloors', 'settingsSidebarApartments'].map(id => {
                const el = document.getElementById(id);
                const chain = [];
                for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c.a > 0) { chain.push(c); if (c.a >= 1) break; } }
                let base = { r: 255, g: 255, b: 255, a: 1 };
                for (let i = chain.length - 1; i >= 0; i--) base = over(chain[i], base);
                const fg = over(parse(getComputedStyle(el).color), base);
                const a = lum(fg), b = lum(base);
                return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
            });
        });
        for (const r of ratios) expect(r, `${theme} chip contrast`).toBeGreaterThanOrEqual(4.5);
        await page.evaluate(() => closeModal('settingsModal'));
    }
});
