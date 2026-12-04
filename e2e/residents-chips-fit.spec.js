const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The five status chips sit in a row that scrolls sideways when it must. From 390px up the row
// fits whole, so no chip is cut at the edge; on narrower phones it still scrolls.
test('the residents status chips fit the row from 390px up', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.residents = [1, 2, 3, 4].map(i => ({ id: 'r' + i, name: 'ساكن ' + i, apartmentNumber: String(i), monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }));
        state.income = []; state.expenses = []; state.adjustments = []; state.notices = [];
        renderAll();
        switchTab('residents');
    });
    for (const width of [390, 414]) {
        await page.setViewportSize({ width, height: 844 });
        const m = await page.evaluate(() => {
            const box = document.getElementById('residentStatusChips');
            const left = box.getBoundingClientRect().left;
            const first = Math.min(...[...box.children].map(c => c.getBoundingClientRect().left));
            return { overflow: box.scrollWidth - box.clientWidth, spill: left - first, count: box.children.length };
        });
        expect(m.count, 'chips at ' + width).toBe(5);
        expect(m.overflow, 'row overflow at ' + width).toBeLessThanOrEqual(0);
        expect(m.spill, 'chip past the row edge at ' + width).toBeLessThanOrEqual(0.5);
    }
});
