const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Dashboard items from the reviewer list: the KPI subtitles must state the period on a phone too,
// and when no late apartment has a phone number the reminders button must send the manager to add
// the numbers instead of opening an empty reminder list.

const SEED = options => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    try { sessionStorage.setItem('manzilAssistantGreetingSeen', '1'); } catch (e) {}
    state.buildingName = 'عمارة النور';
    state.managerName = 'محمد عادل';
    state.residents = [
        { id: 'r0', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z', phone: options.withPhone ? '01000000000' : '' },
        { id: 'r1', name: 'سعيد علي', apartmentNumber: '2', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z', phone: '' }
    ];
    state.income = [];
    state.expenses = [];
    renderAll();
};

test('the dashboard KPI subtitles state the period on a 360 phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 2000 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED, { withPhone: true });
    for (const [id, total] of [['incomePeriodLabel', 'إجمالي كل التحصيلات'], ['expensePeriodLabel', 'إجمالي كل المصروفات']]) {
        const box = await page.evaluate(selector => {
            const element = document.getElementById(selector);
            const rect = element.getBoundingClientRect();
            return { text: element.textContent.trim(), width: rect.width, height: rect.height, display: getComputedStyle(element).display };
        }, id);
        expect(box.display, `${id} display`).not.toBe('none');
        expect(box.height, `${id} is on screen`).toBeGreaterThan(0);
        expect(box.text).toMatch(/نوفمبر ٢٠٢٦/);
        expect(box.text).toContain(total);
    }
});

test('with no owner phone numbers the reminders button asks for the numbers and opens the apartments tab', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 2000 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED, { withPhone: false });
    const button = page.locator('#dashboardRemindersCard button[data-action]');
    await expect(page.locator('#dashboardRemindersCard')).toBeVisible();
    await expect(button).toHaveText('ضيف أرقام الملاك');
    await button.click();
    await expect(page.locator('#tab-residents')).toBeVisible();
});
