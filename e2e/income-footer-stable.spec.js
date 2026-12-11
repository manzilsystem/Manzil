const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The back button used to sit beside «التالي» on step 2 and jump onto its own row above
// «حفظ التحصيل وتوزيعه» on step 3, so its place under the thumb changed between steps.
test('the collection footer keeps «رجوع» in the same place on steps 2 and 3', async ({ page }) => {
    test.setTimeout(120000);
    await loadShell(page);
    await page.waitForFunction(() => typeof openNewIncomeModal === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.saveWithRollback = async () => { syncCashboxBalancesAfterSnapshot(); return true; };
        state.buildingName = 'عمارة الاختبار';
        state.defaultSubscription = 500;
        state.floorCount = 3;
        state.apartmentsPerFloor = 2;
        state.residents = [{ id: 'r1', name: 'أحمد', floor: '1', apartmentNumber: '1', monthlyAmount: 500, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = []; state.expenses = []; state.adjustments = []; state.notices = [];
        state.cashAccountBalances = { main: 5000, development: 0, emergency: 0 };
        renderAll();
        openNewIncomeModal({});
    });
    await expect(page.locator('#incomeModal')).toBeVisible();
    await page.locator('#incomeResident').selectOption('r1');
    await page.locator('#incomeWizardNext').click();
    await page.locator('#incomeMonthsGrid input[type="checkbox"]').first().check();
    await page.locator('#incomeAmount').fill('500');

    const box = async (selector) => page.evaluate((sel) => {
        const r = document.querySelector(sel).getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) };
    }, selector);

    const backOnStep2 = await box('#incomeWizardBack');
    const nextOnStep2 = await box('#incomeWizardNext');
    await page.locator('#incomeWizardNext').click();
    const backOnStep3 = await box('#incomeWizardBack');
    const submitOnStep3 = await box('#incomeSubmitButton');

    expect(backOnStep3).toEqual(backOnStep2);
    // The primary action fills the row under it in both steps, so nothing moves sideways either.
    expect(submitOnStep3.x).toBe(nextOnStep2.x);
    expect(submitOnStep3.w).toBe(nextOnStep2.w);
    // The summary line above the row can be a line taller from one step to the next, so the
    // primary may sit a pixel lower; it never changes column or width.
    expect(Math.abs(submitOnStep3.y - nextOnStep2.y)).toBeLessThanOrEqual(2);
});
