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
                    // The page renders in stages (reports especially), so keep pinning it to the bottom
                    // until the height holds still for several samples. A single fixed delay measured
                    // mid-render and blamed the layout for a footer that had not been laid out yet.
                    let stable = 0;
                    let previous = -1;
                    for (let i = 0; i < 80; i++) {
                        window.scrollTo({ top: 99999, behavior: 'instant' });
                        await new Promise(resolve => requestAnimationFrame(resolve));
                        const height = document.documentElement.scrollHeight;
                        stable = height === previous ? stable + 1 : 0;
                        previous = height;
                        if (stable >= 5) break;
                        await new Promise(resolve => setTimeout(resolve, 50));
                    }
                    const de = document.documentElement;
                    const nav = document.querySelector('nav[aria-label="التنقل الرئيسي"]');
                    const bar = nav && getComputedStyle(nav).position === 'fixed' && nav.getBoundingClientRect().top > 0 ? nav.getBoundingClientRect() : null;
                    const footer = document.getElementById('appCopyright');
                    const footerBottom = footer ? footer.getBoundingClientRect().bottom : 0;
                    const fab = document.getElementById('assistantFab');
                    const fabRect = fab && getComputedStyle(fab).display !== 'none' ? fab.getBoundingClientRect() : null;
                    let fabOverlap = false;
                    if (fabRect && footer) {
                        const range = document.createRange();
                        range.selectNodeContents(footer);
                        fabOverlap = Array.from(range.getClientRects()).some(r => r.width > 0 && r.height > 0 && r.left < fabRect.right && r.right > fabRect.left && r.top < fabRect.bottom && r.bottom > fabRect.top);
                    }
                    return {
                        fabOverlap,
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
                expect(m.fabOverlap, `${label} the doorman covers footer text`).toBe(false);
                if (!m.scrolls) continue;
                // Room under the last element: the bar plus at most 40px of air; on the desktop rail about 72px as designed.
                expect(m.below, `${label} has ${m.below}px under the footer`).toBeLessThanOrEqual(m.barHeight ? m.barHeight + 40 : 80);
                // At the end of the page the footer sits fully above the bar.
                if (m.barHeight) expect(m.footerBottom, `${label} footer is covered by the bar`).toBeLessThanOrEqual(m.barTop + 1);
            }
        }
    });
}

// The owner portal and the sign-in screen follow the same rule: no sideways scroll and no scroll past
// the last visible element beyond the bottom clearance.
for (const theme of ['dark', 'light']) {
    test(`owner portal and sign-in screen have no extra scroll, ${theme}`, async ({ page }) => {
        test.setTimeout(100_000);
        await loadShell(page);
        await page.waitForFunction(() => typeof renderAll === 'function');
        for (const [width, height] of SIZES) {
            await page.setViewportSize({ width, height });
            for (const screen of ['owner', 'login']) {
                const m = await page.evaluate(async ({ screen, theme }) => {
                    document.body.dataset.theme = theme;
                    document.body.classList.remove('modal-open');
                    if (screen === 'owner') {
                        window.currentUserRole = 'owner';
                        document.body.classList.remove('session-locked');
                        document.body.classList.add('owner-mode');
                        document.getElementById('pinLockModal')?.classList.add('hidden');
                    } else {
                        document.body.classList.remove('owner-mode');
                        document.body.classList.add('session-locked');
                    }
                    await new Promise(resolve => setTimeout(resolve, 250));
                    window.scrollTo({ top: 99999, behavior: 'instant' });
                    const de = document.documentElement;
                    const visible = Array.from(document.body.querySelectorAll('*')).filter(el => {
                        const style = getComputedStyle(el);
                        const rect = el.getBoundingClientRect();
                        return style.position !== 'fixed' && style.display !== 'none' && style.visibility !== 'hidden' && rect.height > 0 && !el.closest('[inert], .hidden, [aria-hidden="true"]');
                    });
                    const lastBottom = Math.max(0, ...visible.map(el => el.getBoundingClientRect().bottom + scrollY));
                    return { scrolls: de.scrollHeight > innerHeight + 1, below: Math.round(de.scrollHeight - lastBottom), sideways: de.scrollWidth > de.clientWidth + 1 };
                }, { screen, theme });
                const label = `${width}px ${screen}`;
                expect(m.sideways, `${label} scrolls sideways`).toBe(false);
                if (m.scrolls) expect(m.below, `${label} has ${m.below}px of empty scroll`).toBeLessThanOrEqual(130);
            }
        }
    });
}
