const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Opening the sign-in screen used to focus the first focusable element inside the modal, and
// the identity panel comes before the form: the phone link took the focus, so the focus ring
// landed on the number and Tab started from there instead of the email field. The field now
// carries data-autofocus and focusModal prefers it over DOM order.
test('the sign-in screen focuses the email field, never the phone number', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await loadShell(page);
    await page.waitForFunction(() => typeof setModalVisibility === 'function');

    const state = await page.evaluate(async () => {
        const modal = document.getElementById('pinLockModal');
        const link = modal.querySelector('.auth-page-foot a[href^="tel:"]');
        let linkFocusCount = 0;
        link.addEventListener('focus', () => { linkFocusCount += 1; });
        const frames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const activeId = () => (document.activeElement && (document.activeElement.id || document.activeElement.tagName)) || '';

        setModalVisibility(modal, false);
        await frames();
        setModalVisibility(modal, true);
        await frames();
        const rightAfterOpen = activeId();
        await new Promise(r => setTimeout(r, 250));
        return {
            rightAfterOpen,
            settled: activeId(),
            linkFocusCount,
            linkOutline: getComputedStyle(link).outlineStyle
        };
    });

    expect(state.rightAfterOpen).toBe('authIdentifier');
    expect(state.settled).toBe('authIdentifier');
    expect(state.linkFocusCount).toBe(0);
    expect(state.linkOutline).toBe('none');
});
