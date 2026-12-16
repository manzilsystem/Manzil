const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The owner request opens WhatsApp through window.open; the test replaces it so the run stays
// offline and the popup case can be asserted without leaving the page.
async function openOwnerPinRequest(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.setLoginMode === 'function');
    await page.evaluate(() => setLoginMode('owner'));
    await page.locator('#ownerPinHelpTitle').click();
    await expect(page.locator('#ownerLoginHelp')).toHaveAttribute('open', '');
    await page.locator('#ownerApartmentRequestNumber').fill('12');
    await page.evaluate(() => {
        window.__waOpened = [];
        window.open = url => { window.__waOpened.push(url); return null; };
    });
    await page.locator('button[data-action="requestOwnerPinOnWhatsApp"]').click();
}

test('the PIN request confirmation shows after the click and keeps its height', async ({ page }) => {
    await openOwnerPinRequest(page);
    const box = page.locator('#pinRequestConfirmation');
    await expect(box).toBeVisible();
    await expect(page.locator('#pinRequestNotice')).toContainText('تم تجهيز طلبك في واتساب');
    expect(await box.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(40);

    const opened = await page.evaluate(() => window.__waOpened);
    expect(opened).toHaveLength(1);
    const url = new URL(opened[0]);
    expect(url.hostname).toBe('wa.me');
    expect(url.pathname).toBe('/201027767039');
    expect(url.searchParams.get('text')).toContain('رقم الشقة: 12');

    const link = page.locator('#pinRequestWhatsAppLink');
    await expect(link).toBeVisible();
    expect(await link.getAttribute('href')).toBe(opened[0]);
    expect(await link.getAttribute('target')).toBe('_blank');
});

test('collapsing the no-PIN help section leaves the confirmation on screen', async ({ page }) => {
    await openOwnerPinRequest(page);
    await page.locator('#ownerPinHelpTitle').click();
    await expect(page.locator('#ownerLoginHelp')).not.toHaveAttribute('open', '');
    const box = page.locator('#pinRequestConfirmation');
    await expect(box).toBeVisible();
    expect(await box.evaluate(el => el.getBoundingClientRect().height)).toBeGreaterThan(40);
});

test('a login-screen reset in owner mode keeps the confirmation', async ({ page }) => {
    await openOwnerPinRequest(page);
    await page.evaluate(() => { clearAuthenticatedState(); setAuthModal(true); });
    await expect(page.locator('#pinRequestConfirmation')).toBeVisible();
    await expect(page.locator('#pinRequestNotice')).toContainText('تم تجهيز طلبك في واتساب');
});

test('the confirmation follows the account mode and clears once the owner is inside', async ({ page }) => {
    await openOwnerPinRequest(page);
    const box = page.locator('#pinRequestConfirmation');
    await page.evaluate(() => setLoginMode('manager'));
    await expect(box).toBeHidden();
    await page.evaluate(() => setLoginMode('owner'));
    await expect(box).toBeVisible();
    await page.evaluate(() => setAuthModal(false));
    await expect(box).toBeHidden();
});
