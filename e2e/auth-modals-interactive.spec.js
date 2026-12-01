const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// A dialog that is shown must never sit inside an inert subtree: inert makes its
// fields and buttons unusable, which locks every user out of the login screen.
async function expectUsable(page, id) {
    const state = await page.evaluate(modalId => {
        const modal = document.getElementById(modalId);
        return {
            hidden: modal.classList.contains('hidden'),
            inert: Boolean(modal.closest('[inert]')),
            ariaHidden: modal.getAttribute('aria-hidden')
        };
    }, id);
    expect(state).toEqual({ hidden: false, inert: false, ariaHidden: 'false' });
}

test('login screen accepts typing and a click on the submit button', async ({ page }) => {
    await loadShell(page);
    await expect(page.locator('#pinLockModal')).toBeVisible();
    await expectUsable(page, 'pinLockModal');

    // Count real submissions: the click must reach the form, not an inert tree.
    await page.evaluate(() => {
        window.__loginSubmits = 0;
        document.querySelector('#pinLockModal form').addEventListener('submit', event => {
            window.__loginSubmits += 1;
            event.preventDefault();
            event.stopImmediatePropagation();
        }, true);
    });

    await page.locator('#authIdentifier').fill('manager@example.com', { timeout: 5000 });
    await page.locator('#authPassword').fill('not-a-real-password', { timeout: 5000 });
    await expect(page.locator('#authIdentifier')).toHaveValue('manager@example.com');
    await expect(page.locator('#authPassword')).toHaveValue('not-a-real-password');
    await page.locator('#pinLockModal button.auth-submit').click({ timeout: 5000 });
    expect(await page.evaluate(() => window.__loginSubmits)).toBe(1);
});

test('lock screen loses inert on show and gets it back on hide', async ({ page }) => {
    await loadShell(page);
    await expectUsable(page, 'pinLockModal');
    await page.evaluate(() => setAuthModal(false));
    expect(await page.evaluate(() => document.getElementById('pinLockModal').hasAttribute('inert'))).toBe(true);
    await page.evaluate(() => setAuthModal(true, ''));
    await expectUsable(page, 'pinLockModal');
    await page.locator('#authIdentifier').fill('again@example.com', { timeout: 5000 });
});

test('manager signup dialog is usable when opened and inert when closed', async ({ page }) => {
    await loadShell(page);
    await page.evaluate(() => { setAuthModal(false); openManagerSignup(); });
    await expectUsable(page, 'managerSignupModal');
    await page.locator('#signupFullName').fill('Test Manager', { timeout: 5000 });
    await expect(page.locator('#signupFullName')).toHaveValue('Test Manager');
    await page.evaluate(() => closeManagerSignup());
    expect(await page.evaluate(() => {
        const modal = document.getElementById('managerSignupModal');
        return modal.classList.contains('hidden') && modal.hasAttribute('inert') && modal.getAttribute('aria-hidden') === 'true';
    })).toBe(true);
});

test('every directly opened auth dialog is un-inerted on show and inert on hide', async ({ page }) => {
    await loadShell(page);
    const ids = ['passwordRecoveryModal', 'ownerPinChangeModal', 'ownerTempPinModal', 'buildingContextModal'];
    for (const id of ids) {
        await page.evaluate(modalId => { setAuthModal(false); setModalVisibility(document.getElementById(modalId), true); }, id);
        await expectUsable(page, id);
        await page.evaluate(modalId => setModalVisibility(document.getElementById(modalId), false), id);
        expect(await page.evaluate(modalId => document.getElementById(modalId).hasAttribute('inert'), id)).toBe(true);
    }
    // Real code paths for the PIN-change and recovery dialogs.
    await page.evaluate(() => { setAuthModal(false); showFirstOwnerPinChange(''); });
    await expectUsable(page, 'ownerPinChangeModal');
    await page.evaluate(() => { showPasswordRecoveryModal(); });
    await expectUsable(page, 'passwordRecoveryModal');
    await page.locator('#recoveryNewPassword').fill('abcdefgh1', { timeout: 5000 });
    await page.evaluate(() => hidePasswordRecoveryModal());
    expect(await page.evaluate(() => document.getElementById('passwordRecoveryModal').hasAttribute('inert'))).toBe(true);
});
