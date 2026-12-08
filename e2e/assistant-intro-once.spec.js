const { test, expect } = require('@playwright/test');
const { loadShell, loadAssistant } = require('./helpers');

// مقدمة عم عبده: بتظهر أول مرة بس، ومكتوب فيها إنها مش هتتكرر، وبعد كده مكانها الإعدادات ← عم عبده.
test.use({ viewport: { width: 390, height: 844 } });

async function openChat(page) {
    await page.evaluate(() => {
        document.getElementById('assistantLog').innerHTML = '';
        openAssistantModal();
    });
    await page.waitForSelector('#assistantModal:not(.hidden)', { state: 'visible' });
}

test('the introduction shows once, says so, and lives in settings afterwards', async ({ page }) => {
    await loadShell(page);
    await loadAssistant(page);
    await page.waitForFunction(() => typeof window.openAssistantModal === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        sessionStorage.removeItem(assistantStorageKeys().chat);
        window.manzilAssistantChatStore = { load: async () => ({ messages: [], context: {}, cleared: false }) };
        resetAssistantIntro();
    });
    await openChat(page);

    const notice = page.locator('#assistantModal .assistant-intro-once');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('أول مرة بس');
    await expect(notice).toContainText('الإعدادات');
    await expect(page.locator('#assistantModal .assistant-intro-list li')).toHaveCount(4);
    await page.screenshot({ path: 'test-results/intro-first-390.png' });

    await page.locator('#assistantModal .assistant-intro-settings').click();
    await expect(page.locator('#settings-panel-abdo')).toBeVisible();
    await expect(page.locator('#settings-panel-abdo')).toContainText('التحصيلات');
    await page.screenshot({ path: 'test-results/intro-settings-390.png' });

    await page.evaluate(() => closeModal('settingsModal'));
    await page.evaluate(() => { sessionStorage.removeItem(assistantStorageKeys().chat); });
    await openChat(page);
    await expect(page.locator('#assistantModal .assistant-intro-once')).toHaveCount(0);
});
