const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The first-PIN-change form validates in the app, in Arabic. The browser's own bubbles
// (English or locale text, one field at a time) must never block the submit.
async function fillAndSubmit(page, current, next, confirm) {
    await page.fill('#currentOwnerPin', current);
    await page.fill('#newOwnerPin', next);
    await page.fill('#confirmOwnerPin', confirm);
    await page.click('#ownerPinChangeModal button[type="submit"]');
}

test('the first PIN change shows Arabic app messages for every invalid input', async ({ page }) => {
    await loadShell(page);
    await page.evaluate(() => { setAuthModal(false); window.__rpc = 0; showFirstOwnerPinChange(''); });
    const error = page.locator('#ownerPinChangeError');
    await expect(page.locator('#ownerPinChangeModal form')).toHaveAttribute('novalidate', '');

    await fillAndSubmit(page, '', '', '');
    await expect(error).toContainText('أدخل PIN الحالي');

    await fillAndSubmit(page, '123456', '12345', '12345');
    await expect(error).toHaveText('PIN يجب أن يتكون من 6 أرقام.');

    await fillAndSubmit(page, '123456', '654321', '654322');
    await expect(error).toHaveText('الرمزان غير متطابقين.');

    await fillAndSubmit(page, '123456', '123456', '123456');
    await expect(error).toContainText('اختر PIN جديدًا');

    // Arabic-Indic digits count as digits: a mismatch is reported as a mismatch, not as bad input.
    await fillAndSubmit(page, '١٢٣٤٥٦', '٦٥٤٣٢١', '٦٥٤٣٢٢');
    await expect(error).toHaveText('الرمزان غير متطابقين.');

    // The message is on screen, inside the viewport, and the form stays open.
    const inView = await error.evaluate(el => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth; });
    expect(inView).toBe(true);
    await expect(page.locator('#ownerPinChangeModal')).toBeVisible();
});
