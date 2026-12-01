const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Regression: the lock screen keeps its own dark palette in every theme, so the
// no-PIN help chevron (text-slate-400) must stay on the auth palette instead of the
// global [data-theme] slate remap. The remap dropped it to 2.85:1 in the light theme
// (WCAG 1.4.11 wants 3:1 for the state-indicating icon).
test('no-PIN help chevron keeps the auth palette in both themes', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.setLoginMode === 'function');
    await page.evaluate(() => window.setLoginMode('owner'));
    for (const theme of ['dark', 'light']) {
        await page.evaluate(t => { document.body.setAttribute('data-theme', t); document.documentElement.setAttribute('data-theme', t); }, theme);
        const { chevron, expected } = await page.evaluate(() => {
            const chev = document.querySelector('#ownerPinHelpTitle i.fa-chevron-down');
            const modal = document.getElementById('pinLockModal');
            const expected = getComputedStyle(modal).getPropertyValue('--auth-ink-subtle').trim();
            const probe = document.createElement('span');
            probe.style.color = expected;
            modal.appendChild(probe);
            const resolved = getComputedStyle(probe).color;
            probe.remove();
            return { chevron: getComputedStyle(chev).color, expected: resolved };
        });
        expect(chevron, `chevron color in ${theme} theme`).toBe(expected);
    }
});
