const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The theme lives on the device now, so it must be painted before the app draws anything -
// not a dark flash that flips to light once the session loads. The lock screen follows the same
// device theme (css/style.css: [data-theme="light"] #pinLockModal), so the first frame that
// matters is the one right after unlocking: it must already be the chosen theme.
const measure = `(() => {
    const paint = colour => {
        const canvas = document.createElement('canvas')
        canvas.width = 1; canvas.height = 1
        const ctx = canvas.getContext('2d')
        ctx.fillStyle = colour
        ctx.fillRect(0, 0, 1, 1)
        const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
        return { colour, rgb: [r, g, b], luminance: 0.2126 * r + 0.7152 * g + 0.0722 * b }
    }
    const token = getComputedStyle(document.documentElement).getPropertyValue('--bg-main').trim()
    return {
        html: document.documentElement.getAttribute('data-theme'),
        body: document.body.getAttribute('data-theme'),
        locked: document.body.classList.contains('session-locked'),
        token,
        background: paint(token || getComputedStyle(document.body).backgroundColor)
    }
})()`;

test('the first frame after unlocking is already the device theme', async ({ page }) => {
    await page.addInitScript(() => {
        try {
            localStorage.setItem('manzilUiPrefs', JSON.stringify({ theme: 'light', updatedAt: Date.now(), needsSync: false }));
        } catch (error) { /* storage blocked: the test would prove nothing */ }
        window.__firstFrame = new Promise(resolve => {
            requestAnimationFrame(() => resolve({
                html: document.documentElement.getAttribute('data-theme'),
                locked: document.body ? document.body.classList.contains('session-locked') : false
            }));
        });
        // the first painted frame after the lock is released
        window.__afterUnlock = new Promise(resolve => {
            const observer = new MutationObserver(() => {
                if (!document.body || document.body.classList.contains('session-locked')) return;
                observer.disconnect();
                requestAnimationFrame(() => resolve(true));
            });
            observer.observe(document, { attributes: true, attributeFilter: ['class'], subtree: true });
        });
    });

    await loadShell(page);
    const first = await page.evaluate(() => window.__firstFrame);
    expect(first.html, 'the device theme is on <html> before the first frame').toBe('light');
    expect(first.locked, 'the app is still locked at the first frame').toBe(true);

    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked');
        document.getElementById('pinLockModal').classList.add('hidden');
        renderAll();
    });
    await page.evaluate(() => window.__afterUnlock);

    const frame = await page.evaluate(measure);
    expect(frame.locked).toBe(false);
    expect(frame.html, 'the unlocked frame must not wait for a theme').toBe('light');
    expect(
        frame.background.luminance,
        `the unlocked frame should be the light theme, got ${frame.background.colour}`
    ).toBeGreaterThan(140);
});
