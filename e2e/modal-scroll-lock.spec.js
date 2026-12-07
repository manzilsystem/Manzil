const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The page behind an open dialog must not scroll. The overlay is fixed but not scrollable, so a
// wheel or swipe that lands on the backdrop reached the body and dragged the dashboard (and the
// copyright footer) underneath the dialog.
test('the page behind an open dialog does not scroll', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.openModal === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        const pin = document.getElementById('pinLockModal');
        if (pin && !pin.classList.contains('hidden')) pin.classList.add('hidden');
        const spacer = document.createElement('div');
        spacer.id = 'zz-tall-page';
        spacer.style.height = '1600px';
        document.body.appendChild(spacer);
        window.openModal('incomeModal');
    });
    await expect(page.locator('#incomeModal')).toBeVisible();
    await page.waitForTimeout(400);

    expect(await page.evaluate(() => document.documentElement.scrollHeight > window.innerHeight)).toBe(true);
    expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).toBe('hidden');

    const cardTop = await page.evaluate(() => Math.round(document.querySelector('#incomeModal > .app-card').getBoundingClientRect().top));
    await page.mouse.move(195, Math.max(10, Math.round(cardTop / 2)));
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await page.evaluate(() => window.closeModal('incomeModal'));
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => getComputedStyle(document.body).overflowY)).not.toBe('hidden');
    await page.mouse.move(195, 700);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
});
