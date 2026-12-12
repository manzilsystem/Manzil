const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// جدول في تقرير أعراضه أكبر من الكارت بيسحب أفقيًا من غير أي إشارة، فالمستخدم
// مش عارف إن فيه أعمدة تانية. التلميح بيتضاف لما الجدول يفيض فعلاً وبيتشال لما يوصل.
const seed = () => {
    window.currentUserRole = 'manager';
    document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
    document.getElementById('pinLockModal').classList.add('hidden');
    state.buildingName = 'برج الهدي'; state.managerName = 'محمد عادل';
    state.residents = ['أحمد سمير', 'سعيد علي', 'منى حسن'].map((n, i) => ({ id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }));
    state.income = []; let k = 0;
    ['سبتمبر 2026', 'أكتوبر 2026', 'نوفمبر 2026'].forEach(m => state.residents.forEach(r => { if (k++ % 2) state.income.push({ id: 'i' + k, residentId: r.id, month: m, amount: 150, paymentMethod: 'cash' }); }));
    state.expenses = [{ id: 'e1', month: 'نوفمبر 2026', title: 'كهرباء', amount: 220, category: 'مرافق', cashAccountCode: 'main' }];
    state.adjustments = [];
    renderAll();
};

test('an overflowing report table carries a scroll hint, and a fitting one does not', async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width: 1280, height: 900 });
    await loadShell(page);
    await page.evaluate(seed);
    await page.evaluate(() => { switchTab('reports'); switchReportTab('period'); });
    await page.waitForTimeout(1500);

    const out = await page.evaluate(() => {
        const wraps = [...document.querySelectorAll('.report-panel:not(.hidden) .sheet-wrap')];
        return wraps.map(wrap => ({
            overflowing: wrap.scrollWidth > wrap.clientWidth + 2,
            hint: Boolean(wrap.nextElementSibling && wrap.nextElementSibling.classList.contains('report-scroll-hint'))
        }));
    });

    expect(out.length, 'the period report must render at least one table').toBeGreaterThan(0);
    for (const wrap of out) {
        expect(wrap.hint, 'hint must match overflow: ' + JSON.stringify(out)).toBe(wrap.overflowing);
    }
    expect(out.some(wrap => wrap.overflowing), 'the period report has a table wider than its card at 1280').toBe(true);
});
