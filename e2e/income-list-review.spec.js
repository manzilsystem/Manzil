const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Reviewer items on the collections list: a plain row no longer carries a row number beside the
// apartment number (a batch position still does), and the collection-rate explanation on the
// dashboard is one short line plus a «؟» that opens the accounting detail.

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
    state.income = [{ id: 'i0', residentId: 'r0', month: 'نوفمبر ٢٠٢٦', amount: 150, paymentMethod: 'cash', date: '2026-11-05T10:00:00.000Z' }];
    state.expenses = [];
    renderAll();
};

test('a single collection row shows the apartment number only, with no row number beside it', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 2000 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED);
    await page.evaluate(() => switchTab('income'));
    const badges = await page.evaluate(() => [...document.querySelectorAll('#incomeCardsList .min-w-\\[1\\.75rem\\]')].map(element => element.textContent.trim()));
    expect(badges).toEqual([]);
    const apartment = await page.evaluate(() => document.querySelector('#incomeCardsList .w-9')?.textContent.trim());
    expect(apartment).toBe('١');
});

test('the dashboard collection-rate note is one line with a «؟» that opens the detail', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 2000 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED);
    const note = page.locator('#tab-dashboard details summary', { hasText: '؟' });
    await expect(note).toBeVisible();
    const detail = page.locator('#tab-dashboard details span', { hasText: 'دفعة زائدة' });
    await expect(detail).toBeHidden();
    await note.click();
    await expect(detail).toBeVisible();
});
