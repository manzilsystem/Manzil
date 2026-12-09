const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// سجل الاشتراك بقى جدول من الـDS: على الموبايل الصفوف بتتحول لكروت فيها كل القيم بتسمياتها،
// وعلى الشاشات الأوسع بيفضل جدول. المهم في الحالتين إن مفيش حاجة تخرج بره الإطار المرئي.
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
            subscriptionRateHistory: history ? [{ id: 'h1', effectiveMonth: `${year}-01-01`, previousMonthlyAmount: 100, newMonthlyAmount: 200, monthlyAmount: 200, changedAt: `${year}-01-05T10:00:00.000Z`, reason: 'تعديل' }] : [] }];
        renderAll();
        openSubscriptionRateModal('r1');
    }, history);
}

test('an empty subscription history message fits the visible width', async ({ page }) => {
    await open(page, false);
    // Layout widths, not bounding boxes: the modal scales in and a transform would skew the numbers.
    const box = await page.evaluate(() => {
        const cell = document.querySelector('#subscriptionRateHistoryBody td');
        const scroller = cell.closest('.ds-table-wrap');
        return { table: cell.closest('table').offsetWidth, scrollW: scroller.scrollWidth, clientW: scroller.clientWidth };
    });
    expect(box.table).toBeLessThanOrEqual(box.clientW);
    expect(box.scrollW).toBeLessThanOrEqual(box.clientW + 1);
});

test('a history with rows shows every value without overflowing the card', async ({ page }) => {
    await open(page, true);
    const box = await page.evaluate(() => {
        const row = document.querySelector('#subscriptionRateHistoryBody tr');
        const scroller = row.closest('.ds-table-wrap');
        return {
            table: row.closest('table').offsetWidth,
            scrollW: scroller.scrollWidth,
            clientW: scroller.clientWidth,
            labels: [...row.children].map(cell => cell.dataset.label || ''),
            values: [...row.children].map(cell => cell.textContent.trim())
        };
    });
    // كل الأعمدة الخمسة موجودة بتسمياتها، والقيم زي ما هي.
    expect(box.labels).toEqual(['شهر السريان', 'القيمة السابقة', 'القيمة الجديدة', 'تاريخ التسجيل', 'النوع']);
    expect(box.values[1]).toContain('١٠٠');
    expect(box.values[2]).toContain('٢٠٠');
    // مفيش سحب أفقي مخفي: عرض المحتوى قد عرض الإطار (أو أقل بفرق بكسل واحد).
    expect(box.scrollW).toBeLessThanOrEqual(box.clientW + 1);
});
