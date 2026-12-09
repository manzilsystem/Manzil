const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The help chevron is decorative. Check the user-facing summary text for readable
// contrast against its actual surface in both themes instead of treating the chevron
// as a text-contrast requirement.
test('no-PIN help chevron keeps the auth palette in both themes', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.setLoginMode === 'function');
    await page.evaluate(() => window.setLoginMode('owner'));
    for (const theme of ['dark', 'light']) {
        await page.evaluate(t => { document.body.setAttribute('data-theme', t); document.documentElement.setAttribute('data-theme', t); }, theme);
        const { summaryColor, backgroundColor, contrast, iconColor, iconContrast } = await page.evaluate(() => {
            const summary = document.querySelector('#ownerPinHelpTitle');
            const help = document.querySelector('#ownerLoginHelp');
            const sr = summary.getBoundingClientRect();
            const hr = help.getBoundingClientRect();
            const bg = getComputedStyle(help).backgroundColor;
            const actual = getComputedStyle(summary).color;
            const rgb = value => value.match(/[\d.]+/g).slice(0, 3).map(Number);
            const themeColor = value => value === 'rgba(255, 255, 255, 0.03)' ? (document.documentElement.getAttribute('data-theme') === 'light' ? 'rgb(244, 248, 255)' : 'rgb(16, 25, 40)') : value;
            const luminance = value => {
                const channels = rgb(value).map(v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
                return .2126 * channels[0] + .7152 * channels[1] + .0722 * channels[2];
            };
            const helpBackground = themeColor(bg);
            const icon = summary.querySelector('.fa-chevron-down');
            const iconColor = getComputedStyle(icon).color;
            const l1 = luminance(actual), l2 = luminance(helpBackground), li = luminance(iconColor);
            return { summaryColor: actual, backgroundColor: bg, contrast: (Math.max(l1, l2) + .05) / (Math.min(l1, l2) + .05), iconColor, iconContrast: (Math.max(li, l2) + .05) / (Math.min(li, l2) + .05), summaryText: summary.textContent.trim(), helpRect: [hr.x, hr.y, hr.width, hr.height] };
        });
        expect(summaryColor, `summary text color in ${theme} theme`).toBeTruthy();
        expect(contrast, `summary text contrast in ${theme} theme`).toBeGreaterThanOrEqual(4.5);
        expect(iconContrast, `decorative icon contrast in ${theme} theme`).toBeGreaterThanOrEqual(3);
    }
});
