const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The collections list stays ordered by apartment by default; «الأحدث أولًا» is an option, not the default.

const SEED = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    try { sessionStorage.setItem('manzilAssistantGreetingSeen', '1'); } catch (e) {}
    state.buildingName = 'عمارة النور';
    state.managerName = 'محمد عادل';
    state.residents = [
        { id: 'r0', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' },
        { id: 'r1', name: 'سعيد علي', apartmentNumber: '2', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }
    ];
    // Apartment 1 paid first (older), apartment 2 paid later.
    state.income = [
        { id: 'i0', residentId: 'r0', month: 'نوفمبر ٢٠٢٦', amount: 150, paymentMethod: 'cash', date: '2026-11-02T10:00:00.000Z' },
        { id: 'i1', residentId: 'r1', month: 'نوفمبر ٢٠٢٦', amount: 150, paymentMethod: 'cash', date: '2026-11-09T10:00:00.000Z' }
    ];
    state.expenses = [];
    renderAll();
};

const apartmentOrder = page => page.evaluate(() => (document.getElementById('incomeCardsList').innerText.match(/شقة\s*[٠-٩\d]+/g) || []).map(value => value.replace(/\s+/g, '')));

test('the collections list is ordered by apartment until the manager asks for newest first', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 2000 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED);
    await page.evaluate(() => switchTab('income'));
    expect(await apartmentOrder(page)).toEqual(['شقة١', 'شقة٢']);

    await page.evaluate(() => document.getElementById('incomeFiltersToggle').click());
    await page.locator('#sortIncomeList').selectOption('recent');
    expect(await apartmentOrder(page)).toEqual(['شقة٢', 'شقة١']);

    await page.locator('#sortIncomeList').selectOption('apartment');
    expect(await apartmentOrder(page)).toEqual(['شقة١', 'شقة٢']);
});
