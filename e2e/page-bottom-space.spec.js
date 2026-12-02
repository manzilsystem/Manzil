const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Below the desktop rail the page ends at its last element plus the bottom bar and a small gap.
// It must not scroll further (one padding on the body, none stacked on main), nothing may scroll
// sideways, and the last element must clear the fixed bar.
const SIZES = [[390, 844], [768, 1024], [1440, 900]];
const TABS = ['dashboard', 'income', 'expenses', 'cashbox', 'residents', 'reports', 'settings'];

for (const theme of ['dark', 'light']) {
    test(`no empty scroll below the last element, ${theme}`, async ({ page }) => {
        test.setTimeout(110_000);
        await loadShell(page);
        await page.waitForFunction(() => typeof renderAll === 'function');
        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            for (const tab of TABS) {
                const m = await page.evaluate(async ({ tab, theme }) => {
                    window.currentUserRole = 'manager';
                    document.body.dataset.theme = theme;
                    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
                    document.getElementById('pinLockModal')?.classList.add('hidden');
                    switchTab(tab);
                    await new Promise(resolve => setTimeout(resolve, 250));
                    window.scrollTo({ top: 99999, behavior: 'instant' });
                    await new Promise(resolve => setTimeout(resolve, 100));
                    const de = document.documentElement;
                    const nav = document.querySelector('nav[aria-label="التنقل الرئيسي"]');
                    const bar = nav && getComputedStyle(nav).position === 'fixed' && nav.getBoundingClientRect().top > 0 ? nav.getBoundingClientRect() : null;
                    const footer = document.getElementById('appCopyright');
                    const footerBottom = footer ? footer.getBoundingClientRect().bottom : 0;
                    return {
                        scrolls: de.scrollHeight > innerHeight + 1,
                        below: Math.round(de.scrollHeight - (footerBottom + scrollY)),
                        barHeight: bar ? Math.round(bar.height) : 0,
                        barTop: bar ? bar.top : innerHeight,
                        footerBottom,
                        sideways: de.scrollWidth > de.clientWidth + 1
                    };
                }, { tab, theme });
                const label = `${width}px ${tab}`;
                expect(m.sideways, `${label} scrolls sideways`).toBe(false);
                if (!m.scrolls) continue;
                // Room under the last element: the bar (if any) plus at most 40px of air.
                expect(m.below, `${label} has ${m.below}px under the footer`).toBeLessThanOrEqual(m.barHeight + 40);
                // At the end of the page the footer sits fully above the bar.
                if (m.barHeight) expect(m.footerBottom, `${label} footer is covered by the bar`).toBeLessThanOrEqual(m.barTop + 1);
            }
        }
    });
}
