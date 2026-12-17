const { test } = require('@playwright/test');
const { loadShell } = require('./helpers');
test('probe4', async ({ page }) => {
    await loadShell(page);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.waitForFunction(() => typeof window.switchTab === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج'; state.managerName = 'مدير';
        state.residents = []; state.income = []; state.expenses = [];
        renderAll();
        window.openSettingsModal();
    });
    await page.waitForTimeout(400);
    const out = {};
    out.fns = await page.evaluate(() => ['openSettingsModal','switchSettingsSection','openBackupConsole','openAssistantModal','toggleAssistant','openAssistant'].filter(f => typeof window[f] === 'function'));
    out.settings = await page.evaluate(() => {
        const modal = document.getElementById('settingsModal');
        const overview = modal.querySelector('.settings-overview');
        const kids = overview ? Array.from(overview.children).map(k => ({ tag: k.tagName, cls: String(k.className).slice(0, 40), h: Math.round(k.getBoundingClientRect().height), scroll: k.scrollHeight, client: k.clientHeight })) : [];
        const ids = Array.from(modal.querySelectorAll('[id]')).map(e => e.id).filter(id => /backup|refresh/i.test(id)).slice(0, 8);
        return { kids, ids };
    });
    out.assistant = await page.evaluate(() => {
        const hint = document.getElementById('assistantInputHint');
        const modal = hint ? hint.closest('[id]') : null;
        const box = hint ? hint.getBoundingClientRect() : null;
        return { modalId: modal ? modal.id : null, hint: box ? { w: Math.round(box.width), h: Math.round(box.height) } : null, parentHidden: modal ? modal.classList.contains('hidden') : null };
    });
    console.log('P4 ' + JSON.stringify(out));
});
