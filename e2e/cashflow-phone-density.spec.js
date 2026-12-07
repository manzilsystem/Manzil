const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

test('master cash report: 36 payments stay two short lines each on phones, totals above', async ({ page }, info) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الهدي'; state.managerName = 'محمد عادل';
        state.residents = Array.from({ length: 22 }, (_, i) => ({ id: 'r' + i, name: 'ساكن ' + (i + 1), apartmentNumber: String(i + 1), monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }));
        state.income = [];
        for (let i = 0; i < 36; i++) state.income.push({ id: 'p' + i, residentId: 'r' + (i % 22), month: 'يناير 2024', amount: 150, paymentMethod: i % 2 ? 'cash' : 'instapay', date: '2024-01-' + String(1 + (i % 28)).padStart(2, '0') });
        state.expenses = []; state.adjustments = [];
        renderAll();
        switchTab('reports');
    });
    await page.locator('[data-report-nav="cashflow"]').click();
    await page.evaluate(() => { document.getElementById('cashFlowFrom').value = 'يناير 2024'; });
    await page.evaluate(async () => { await generateCashFlowReport(); await new Promise(r => setTimeout(r, 300)); });
    const block = page.locator('#cashFlowPreview .report-block', { hasText: 'المدفوعات في الفترة' });
    if (await block.evaluate(el => el.classList.contains('is-collapsed'))) await block.locator('[data-report-block-toggle]').click();
    await expect(block.locator('tbody tr')).toHaveCount(36);
    if (info.project.name === 'mobile') {
        const height = await block.locator('.sheet-wrap').evaluate(el => el.getBoundingClientRect().height);
        expect(height).toBeLessThan(3000);
        // The fund and method line is always visible, never folded away.
        await expect(block.locator('tbody tr').first().locator('.cell-sub-phone')).toBeVisible();
    }
    const totalsFirst = await page.evaluate(() => {
        const answer = document.querySelector('#cashFlowPreview .report-answer');
        const table = [...document.querySelectorAll('#cashFlowPreview .report-block')].find(b => b.textContent.includes('المدفوعات في الفترة'));
        return Boolean(answer && table && (answer.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    expect(totalsFirst).toBe(true);
});
