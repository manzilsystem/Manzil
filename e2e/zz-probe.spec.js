const { test } = require('@playwright/test');
const { loadShell } = require('./helpers');
test('probe chips', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = []; state.expenses = [];
        renderAll(); switchTab('reports');
    });
    await page.locator('[data-report-nav="expenses"]').click();
    await page.waitForTimeout(600);
    const info = await page.evaluate(() => {
        const out = [];
        document.querySelectorAll('#expensesReportCard .report-toolbar > *').forEach(node => {
            const cs = getComputedStyle(node);
            const val = node.querySelector('.report-chip-value');
            out.push({
                cls: node.className.slice(0, 60),
                text: node.textContent.replace(/\s+/g, ' ').trim().slice(0, 70),
                display: cs.display,
                valueText: val ? val.textContent.trim() : null,
                valueDisplay: val ? getComputedStyle(val).display : null,
                valueRect: val ? Math.round(val.getBoundingClientRect().height) : null
            });
        });
        return out;
    });
    console.log(JSON.stringify(info, null, 1));
    await page.locator('#expensesReportCard .report-toolbar').screenshot({ path: '/home/sandbox/shots/p-1440-toolbar.png' });
});
