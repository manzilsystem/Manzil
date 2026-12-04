const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// The subscription history table is 680px wide so its five columns stay readable. With no history
// the «لا يوجد سجل» row must sit inside the visible scroller, not in the middle of a wider table.
async function open(page, history) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.openSubscriptionRateModal === 'function' && typeof renderAll === 'function');
    await page.evaluate(history => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal')?.classList.add('hidden');
        const year = appNow().getFullYear();
        state.residents = [{ id: 'r1', name: 'أحمد علي', apartmentNumber: '1', floor: '1', monthlyAmount: 200, phone: '01012345678',
            billingStartMonth: `${year}-01-01`, createdAt: `${year}-01-01T00:00:00.000Z`,
            subscriptionRates: [{ effectiveMonth: `${year}-01-01`, monthlyAmount: 200 }],
            subscriptionRateHistory: history ? [{ id: 'h1', effectiveMonth: `${year}-01-01`, previousMonthlyAmount: 100, monthlyAmount: 200, changedAt: `${year}-01-05T10:00:00.000Z`, reason: 'تعديل' }] : [] }];
        renderAll();
        openSubscriptionRateModal('r1');
    }, history);
}

test('an empty subscription history message fits the visible width', async ({ page }) => {
    await open(page, false);
    // Layout widths, not bounding boxes: the modal scales in and a transform would skew the numbers.
    const box = await page.evaluate(() => {
        const cell = document.querySelector('#subscriptionRateHistoryBody td');
        const scroller = cell.closest('.overflow-x-auto');
        return { table: cell.closest('table').offsetWidth, scrollW: scroller.scrollWidth, clientW: scroller.clientWidth };
    });
    expect(box.table).toBeLessThanOrEqual(box.clientW);
    expect(box.scrollW).toBeLessThanOrEqual(box.clientW + 1);
});

test('a history with rows keeps the full-width table', async ({ page }) => {
    await open(page, true);
    const wide = await page.evaluate(() => document.querySelector('#subscriptionRateHistoryBody').closest('table').offsetWidth);
    expect(wide).toBeGreaterThanOrEqual(679);
});
