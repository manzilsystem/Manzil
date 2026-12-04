const { test, expect } = require('@playwright/test');
const { loadShell, setArDate } = require('./helpers');

// A settlement can never exceed what its month costs (a backup with one is refused on import).
// So a rate change that would drop a month below its settlement is refused before it saves.
test('a subscription change below an existing settlement is refused and leaves the backup valid', async ({ page }) => {
    test.setTimeout(120000);
    await loadShell(page);
    await page.waitForFunction(() => typeof addSubscriptionRateChange === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.saveWithRollback = async () => true;
        state.buildingName = 'عمارة الاختبار';
        state.residents = [{
            id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 200, createdAt: '2026-01-01T00:00:00.000Z',
            billingStartMonth: '2026-01-01', subscriptionRates: [{ effectiveMonth: '2026-01-01', monthlyAmount: 200 }]
        }];
        state.income = []; state.expenses = []; state.notices = []; state.auditLogs = [];
        state.adjustments = [{ id: 's1', residentId: 'r1', effectiveMonth: '2026-12-01', kind: 'settlement', amount: 200, reason: 'اتفاق' }];
        renderAll();
        openSubscriptionRateModal('r1');
    });
    await expect(page.locator('#subscriptionRateModal')).toBeVisible();
    const change = async amount => {
        await setArDate(page, '#subscriptionRateEffectiveMonth', '2026-12');
        await page.locator('#subscriptionRateAmount').fill(String(amount));
        await page.locator('#subscriptionRateForm button[type="submit"]').click();
    };
    await change(100);
    const refused = await page.evaluate(() => ({
        rates: state.residents[0].subscriptionRates.map(rate => rate.effectiveMonth + ':' + rate.monthlyAmount),
        toast: [...document.querySelectorAll('#toast-container *, .toast')].map(node => node.textContent).join(' | '),
        valid: isValidBackup(state)
    }));
    expect(refused.rates).toEqual(['2026-01-01:200']);
    expect(refused.toast).toContain('ديسمبر 2026');
    expect(refused.toast).toContain('تسوية');
    expect(refused.valid).toBe(true);

    // At the settlement amount the change saves and the backup still validates.
    await change(200);
    await change(250);
    const saved = await page.evaluate(() => ({
        rates: state.residents[0].subscriptionRates.map(rate => rate.effectiveMonth + ':' + rate.monthlyAmount),
        valid: isValidBackup(state)
    }));
    expect(saved.rates).toContain('2026-12-01:250');
    expect(saved.valid).toBe(true);
});
