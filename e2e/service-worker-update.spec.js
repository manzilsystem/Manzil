const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// js/sw-register.js reloads the page itself when a new worker claims it. A real
// release fires `controllerchange` on the service worker container, so the tests
// dispatch the same event to exercise the flow without a deploy.
const CARD_TEXT = 'يتوفر تحديث جديد للتطبيق.';

// The PIN lock screen keeps the app busy at load. A test that expects the reload
// must first leave it, exactly like a signed-in session.
async function enterIdleSession(page) {
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
    });
    await expect(page.locator('#pinLockModal')).toBeHidden();
}

test('a new deployment reloads the app by itself, with no card to dismiss', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await enterIdleSession(page);

    await page.evaluate(() => {
        window.__manzilBeforeUpdate = true;
        navigator.serviceWorker.dispatchEvent(new Event('controllerchange'));
    });

    // No banner is offered: the page moves to the new release on its own.
    await expect(page.getByRole('status').filter({ hasText: CARD_TEXT })).toHaveCount(0);
    await page.waitForFunction(() => window.__manzilBeforeUpdate === undefined);
    await expect(page.locator('#pinLockModal')).toBeVisible();
});

test('an unsaved inline field holds the automatic reload back', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof switchTab === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        switchTab('cashbox');
        window.__manzilUnsavedMarker = true;
    });

    // The amount is filled but focus moved to the still-empty notes field.
    await page.locator('#cashTransferAmount').fill('123');
    await page.locator('#cashTransferNotes').focus();
    await expect(page.locator('#cashTransferAmount')).toHaveValue('123');

    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
    await expect(page.getByRole('status').filter({ hasText: CARD_TEXT })).toHaveCount(0);

    // The waiting update is announced immediately, not after a silent delay.
    await expect(page.locator('#releaseUpdateBar')).toBeVisible();

    // The 5-second retry in sw-register.js must not discard the unsaved amount.
    await page.waitForTimeout(6000);
    expect(await page.evaluate(() => window.__manzilUnsavedMarker)).toBe(true);
    await expect(page.locator('#cashTransferAmount')).toHaveValue('123');
});

test('a field the app filled by itself never holds the update back', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        switchTab('cashbox');
        window.__manzilPrefillMarker = true;
    });

    // Exactly how the settings form and dialogs prefill: a programmatic set
    // fires no input event, so the field is not unsaved work.
    await page.evaluate(() => {
        document.getElementById('cashTransferAmount').value = '450';
    });
    await expect(page.locator('#cashTransferAmount')).toHaveValue('450');

    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
    // The update announces itself and the page moves on without any tap.
    await expect(page.locator('#releaseUpdateBar')).toBeVisible();
    await page.waitForFunction(() => window.__manzilPrefillMarker === undefined, undefined, { timeout: 15_000 });
});

test('the held-back reload applies once the app goes idle', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof switchTab === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        switchTab('cashbox');
        window.__manzilIdleMarker = true;
    });

    await page.locator('#cashTransferAmount').fill('123');
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
    await page.waitForTimeout(6000);
    expect(await page.evaluate(() => window.__manzilIdleMarker)).toBe(true);

    // Clearing the field leaves the app idle, so the next retry lands the update.
    await page.locator('#cashTransferAmount').fill('');
    await page.waitForFunction(() => window.__manzilIdleMarker === undefined, undefined, { timeout: 15_000 });
    await expect(page.locator('#pinLockModal')).toBeVisible();
});
