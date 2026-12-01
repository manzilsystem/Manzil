const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Stage 3: script-src is enforced with no 'unsafe-inline'. This spec loads the real shell with the real policy
// and records every securitypolicyviolation the browser fires while the app boots and the dispatcher runs.
test('the app boots and dispatches with script-src enforced and no inline allowance', async ({ page }) => {
    test.setTimeout(120_000);
    await page.addInitScript(() => {
        window.__cspViolations = [];
        document.addEventListener('securitypolicyviolation', event => {
            window.__cspViolations.push({
                directive: event.violatedDirective,
                blocked: event.blockedURI,
                source: event.sourceFile,
                line: event.lineNumber
            });
        });
    });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof window.renderAll === 'function');
    expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);

    // Seed a building and unlock the shell the way the app does after a PIN unlock.
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        state.managerName = 'محمد عادل';
        state.defaultSubscription = 150;
        state.floorCount = 5;
        state.apartmentsPerFloor = 4;
        state.residents = [
            { id: 'r1', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 150, phone: '01010000001', createdAt: '2024-01-01T00:00:00.000Z' },
            { id: 'r2', name: 'منى حسن', apartmentNumber: '2', monthlyAmount: 150, phone: '01010000002', createdAt: '2024-01-01T00:00:00.000Z' }
        ];
        state.income = [{ id: 'i1', residentId: 'r1', month: 'نوفمبر 2026', amount: 150, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-03T10:00:00.000Z' }];
        state.expenses = [{ id: 'e1', month: 'نوفمبر 2026', title: 'كهرباء السلالم', amount: 60, category: 'مرافق', cashAccountCode: 'main', date: '2026-11-04T10:00:00.000Z' }];
        state.cashAccountBalances = { main: 0, development: 0, emergency: 0 };
        renderAll();
    });

    // Every tab through its real button, which is the data-on dispatcher doing the work.
    for (const tab of ['income', 'expenses', 'cashbox', 'residents', 'reports', 'dashboard']) {
        await page.locator('#btn-' + tab).click();
        await expect(page.locator('#tab-' + tab)).toBeVisible();
    }

    // The two heavy modals, opened and closed through their controls.
    await page.locator('#assistantFab').click();
    await expect(page.locator('#assistantModal')).toBeVisible();
    await page.locator('#assistantLog').waitFor();
    await page.evaluate(() => { closeModal('assistantModal'); });
    await page.evaluate(() => { openModal('settingsModal'); });
    await page.evaluate(() => { closeModal('settingsModal'); });

    const result = await page.evaluate(() => ({
        violations: window.__cspViolations,
        inlineHandlers: document.querySelectorAll('[onclick],[onchange],[oninput],[onsubmit]').length,
        inlineScripts: Array.from(document.querySelectorAll('script')).filter(script => !script.src).length,
        scriptSrc: document.querySelector('meta[http-equiv="Content-Security-Policy"]').content.match(/script-src[^;]*/)[0],
        dispatcherWorked: document.getElementById('tab-dashboard') !== null && !document.getElementById('tab-dashboard').classList.contains('hidden'),
        assistantAnswered: document.getElementById('assistantLog').children.length > 0
    }));
    expect(result.violations).toEqual([]);
    expect(result.inlineHandlers).toBe(0);
    expect(result.inlineScripts).toBe(0);
    expect(result.scriptSrc.trim()).toBe("script-src 'self'");
    expect(result.dispatcherWorked).toBe(true);
    expect(result.assistantAnswered).toBe(true);
});
