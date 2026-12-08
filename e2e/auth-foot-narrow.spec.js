const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Firefox at 320 pushed the release line 2px past the screen edge, because the footer held
// the rights and the version on one unbreakable row. It now drops the version under the
// rights when the two do not fit, so the line stays on screen in every engine.
for (const width of [320, 360]) {
    test(`the sign-in footer stays on screen at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 800 });
        await loadShell(page);
        await page.waitForFunction(() => {
            const el = document.getElementById('authVersionLabel');
            return Boolean(el) && el.textContent.trim().length > 0;
        });
        await page.evaluate(() => (document.fonts ? document.fonts.ready : null));

        const m = await page.evaluate(() => {
            const version = document.getElementById('authVersionLabel');
            const foot = version.closest('.auth-mobile-foot');
            const vr = version.getBoundingClientRect();
            const fr = foot.getBoundingClientRect();
            return {
                doc: document.documentElement.scrollWidth,
                vw: document.documentElement.clientWidth,
                versionLeft: vr.left,
                versionRight: vr.right,
                versionText: version.textContent.trim(),
                footLeft: fr.left,
                footRight: fr.right,
                footScroll: foot.scrollWidth,
                footClient: foot.clientWidth
            };
        });

        expect(m.versionText).toMatch(/الإصدار/);
        expect(m.doc).toBeLessThanOrEqual(m.vw);
        // The version line never leaves the screen, on either side.
        expect(m.versionLeft).toBeGreaterThanOrEqual(-0.5);
        expect(m.versionRight).toBeLessThanOrEqual(m.vw + 0.5);
        expect(m.versionLeft).toBeGreaterThanOrEqual(m.footLeft - 1);
        expect(m.versionRight).toBeLessThanOrEqual(m.footRight + 1);
        // The footer itself fits its box instead of spilling out of it.
        expect(m.footScroll).toBeLessThanOrEqual(m.footClient + 1);
    });
}
