const { test, expect } = require('@playwright/test');
const { loadShell, loadAssistant } = require('./helpers');

const SEEDED = 'رسالة محفوظة على الجهاز';

// Seed a transcript on this device, hand the panel a remote store with a fixed answer, and open the modal.
async function openWithRemote(page, remote) {
    await loadShell(page);
    await loadAssistant(page);
    await page.waitForFunction(() => typeof window.openAssistantModal === 'function'
        && typeof window.assistantStorageKeys === 'function');
    await page.evaluate(({ remote, seeded }) => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        state.managerName = 'محمد عادل';
        sessionStorage.setItem(assistantStorageKeys().chat, JSON.stringify([{ role: 'user', html: '<p>' + seeded + '</p>' }]));
        sessionStorage.removeItem(assistantStorageKeys().cleared);
        window.manzilAssistantChatStore = { load: async () => remote };
        document.getElementById('assistantLog').innerHTML = '';
        openAssistantModal();
    }, { remote, seeded: SEEDED });
}

test('an empty remote store does not wipe the transcript saved on this device', async ({ page }) => {
    await openWithRemote(page, { messages: [], context: {}, cleared: false });
    const log = page.locator('#assistantLog');
    await expect(log).toContainText(SEEDED, { timeout: 8000 });
});

test('a chat cleared on the server stays cleared on this device', async ({ page }) => {
    await openWithRemote(page, { messages: [], context: { chat_epoch: 'epoch-2' }, cleared: true });
    const log = page.locator('#assistantLog');
    await expect(log).not.toContainText(SEEDED, { timeout: 8000 });
    expect(await log.locator('.assistant-msg').count()).toBeGreaterThan(0);
});
