const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// A stray comma in css/style.css merged the branded sign-in block with the
// "[data-theme=dark] .auth-submit" selector, so in the dark theme the submit button also
// received the panel's padding and blur: 90px tall against 56px in the light theme, on the
// same screen at the same width. Both themes now render the same button.
async function showLogin(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof applyThemeToDocument === 'function');
    await page.evaluate(() => {
        const modal = document.getElementById('pinLockModal');
        modal.classList.remove('hidden');
        modal.removeAttribute('inert');
    });
}

async function measureSubmit(page, theme) {
    await page.evaluate(t => applyThemeToDocument(t), theme);
    return page.locator('#pinLockModal .auth-submit').evaluate(el => {
        const cs = getComputedStyle(el);
        return {
            height: el.getBoundingClientRect().height,
            padding: cs.padding,
            blur: cs.backdropFilter
        };
    });
}

for (const width of [1440, 390]) {
    test(`the sign-in button keeps one height in both themes at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await showLogin(page);
        await expect(page.locator('#pinLockModal .auth-submit')).toBeVisible();

        const light = await measureSubmit(page, 'light');
        const dark = await measureSubmit(page, 'dark');

        expect(light.height).toBeGreaterThan(0);
        expect(Math.abs(dark.height - light.height), `light ${light.height}px vs dark ${dark.height}px`).toBeLessThanOrEqual(0.5);
        expect(dark.padding).toBe(light.padding);
        // The panel's frosted backdrop belongs to the panel, never to the button.
        expect(dark.blur).toBe('none');
    });
}
