const fs = require('node:fs');
const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The collection row keeps one «⋯» control whose menu labels every action and keeps delete away
// from edit, instead of four unlabelled icons in a row.

const SHOT_DIR = 'test-results/income-row-menu';

const SEED = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    try { sessionStorage.setItem('manzilAssistantGreetingSeen', '1'); } catch (e) {}
    state.buildingName = 'عمارة النور';
    state.managerName = 'محمد عادل';
    state.residents = [{ id: 'r0', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z', phone: '01000000000' }];
    state.income = [{ id: 'i0', residentId: 'r0', month: 'نوفمبر ٢٠٢٦', amount: 150, paymentMethod: 'cash', date: '2026-11-05T10:00:00.000Z' }];
    state.expenses = [];
    renderAll();
};

test('the row actions live behind one labelled menu with delete apart from edit', async ({ page }) => {
    fs.mkdirSync(SHOT_DIR, { recursive: true });
    await page.setViewportSize({ width: 360, height: 1600 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(SEED);
    await page.evaluate(() => switchTab('income'));
    const row = page.locator('#incomeCardsList .income-row-menu').first();
    const toggle = row.locator('summary');
    await expect(toggle).toHaveAttribute('aria-label', 'إجراءات التحصيل');
    await expect(row.locator('.income-row-menu-list')).toBeHidden();
    await toggle.click();
    const labels = await row.locator('.income-row-menu-list button span').allInnerTexts();
    expect(labels).toEqual(['عرض الإيصال', 'إرسال إيصال واتساب', 'تعديل', 'حذف']);
    const danger = row.locator('.income-row-menu-list button.is-danger');
    await expect(danger).toHaveText('حذف');
    const box = await page.evaluate(() => {
        const menu = document.querySelector('#incomeCardsList .income-row-menu-list');
        const rect = menu.getBoundingClientRect();
        return { width: rect.width, height: rect.height, right: rect.right, viewport: window.innerWidth };
    });
    expect(box.width).toBeGreaterThan(150);
    expect(box.right).toBeLessThanOrEqual(box.viewport);
    await page.screenshot({ path: `${SHOT_DIR}/row-menu-360.png`, scale: 'device' });
});
