const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// js/sw-register.js offers a new release instead of reloading on its own: a
// reload drops the session the user is working in, so the line at the top offers
// the move and its button takes it. A real release fires `controllerchange` on
// the service worker container, so the tests dispatch the same event to exercise
// the flow without a deploy.
const OFFER_TEXT = 'فيه نسخة جديدة، حدّث لما تخلص';

// The PIN lock screen is the sign-in screen and keeps the app busy at load. A
// test that expects a working screen must first leave it, exactly like a
// signed-in session.
async function enterIdleSession(page) {
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        // الجلسة بقت تُقرأ من التطبيق نفسه (js/supabase.js: window.manzilSessionSnapshot)،
        // مش من كلاس على الـbody — و«الإقلاع خلص» بيتعلن بـwindow.manzilAppReady.
        window.manzilSessionSnapshot = () => ({ hasSession: true, authLoading: false });
        window.manzilAppReady = true;
    });
    await expect(page.locator('#pinLockModal')).toBeHidden();
}

test('a new deployment offers the update and leaves the app running until it is taken', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await enterIdleSession(page);

    await page.evaluate(() => {
        window.__manzilBeforeUpdate = true;
        navigator.serviceWorker.dispatchEvent(new Event('controllerchange'));
    });

    // The offer appears at once; the page stays on the release it started on.
    await expect(page.locator('#releaseUpdateBar')).toBeVisible();
    await expect(page.locator('#releaseUpdateBarText')).toHaveText(OFFER_TEXT);
    await expect(page.locator('#releaseUpdateButton')).toBeVisible();

    // The five-second retry in sw-register.js must never take it on its own.
    await page.waitForTimeout(6000);
    expect(await page.evaluate(() => window.__manzilBeforeUpdate)).toBe(true);

    // The button is the one thing that moves the page to the new release.
    await page.locator('#releaseUpdateButton').click();
    await page.waitForFunction(() => window.__manzilBeforeUpdate === undefined);
    await expect(page.locator('#pinLockModal')).toBeVisible();
});

test('the sign-in screen takes the update by itself', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));

    // Nothing is signed in and nothing is typed, so the reload costs nothing.
    // شاشة الدخول موجودة بعد ما الإقلاع يخلص، والتطبيق بيعلن ده بنفسه.
    await page.evaluate(() => {
        window.manzilAppReady = true;
        window.__manzilSignInMarker = true;
        navigator.serviceWorker.dispatchEvent(new Event('controllerchange'));
    });

    await expect(page.locator('#releaseUpdateBar')).toBeVisible();
    await page.waitForFunction(() => window.__manzilSignInMarker === undefined, undefined, { timeout: 15_000 });
});

test('an unsaved inline field holds the offer back, and it never lands by itself', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof switchTab === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.manzilSessionSnapshot = () => ({ hasSession: true, authLoading: false });
        window.manzilAppReady = true;
        switchTab('cashbox');
        window.__manzilUnsavedMarker = true;
    });

    // The amount is filled but focus moved to the still-empty notes field.
    await page.locator('#cashTransferAmount').fill('123');
    await page.locator('#cashTransferNotes').focus();
    await expect(page.locator('#cashTransferAmount')).toHaveValue('123');

    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
    await expect(page.locator('#releaseUpdateBar')).toBeVisible();
    await expect(page.locator('#releaseUpdateBarText')).toHaveText(OFFER_TEXT);

    // The 5-second retry in sw-register.js must not discard the unsaved amount.
    await page.waitForTimeout(6000);
    expect(await page.evaluate(() => window.__manzilUnsavedMarker)).toBe(true);
    await expect(page.locator('#cashTransferAmount')).toHaveValue('123');
});

test('a field the app filled by itself never holds the offer back', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.manzilSessionSnapshot = () => ({ hasSession: true, authLoading: false });
        window.manzilAppReady = true;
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
    await expect(page.locator('#releaseUpdateBar')).toBeVisible();
    // The offer is taken in one tap: no confirmation step in between.
    await page.locator('#releaseUpdateButton').click();
    await page.waitForFunction(() => window.__manzilPrefillMarker === undefined, undefined, { timeout: 15_000 });
});

test('an update the user took still waits for the typing to stop', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof switchTab === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.manzilSessionSnapshot = () => ({ hasSession: true, authLoading: false });
        window.manzilAppReady = true;
        switchTab('cashbox');
        window.__manzilIdleMarker = true;
    });

    await page.locator('#cashTransferAmount').fill('123');
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange')));
    await expect(page.locator('#releaseUpdateBar')).toBeVisible();

    // Taken, but the amount is still unsaved: the reload holds until it is gone.
    await page.locator('#releaseUpdateButton').click();
    await page.waitForTimeout(6000);
    expect(await page.evaluate(() => window.__manzilIdleMarker)).toBe(true);

    // Clearing the field leaves the app idle, so the next retry lands it.
    await page.locator('#cashTransferAmount').fill('');
    await page.waitForFunction(() => window.__manzilIdleMarker === undefined, undefined, { timeout: 15_000 });
    await expect(page.locator('#pinLockModal')).toBeVisible();
});
