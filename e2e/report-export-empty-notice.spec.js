const { test, expect } = require('@playwright/test');

test('a report export button with no data says so instead of staying silent', async ({ page }) => {
    await page.goto('/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof window.renderAll === 'function', undefined, { timeout: 60000 });
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        const pin = document.getElementById('pinLockModal'); if (pin) pin.classList.add('hidden');
        state.buildingName = 'برج الهدي'; state.managerName = 'محمد عادل';
        state.residents = [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '1', phone: '01001234567', monthlyAmount: 150, createdAt: '2026-10-01T00:00:00.000Z', billingStartMonth: '2026-10-01', subscriptionRates: [{ effectiveMonth: '2026-10-01', monthlyAmount: 150 }] }];
        state.income = [{ id: 'aaaaaaaa-1111-4111-8111-111111111111', residentId: 'r1', month: 'نوفمبر 2026', amount: 150, date: '2026-11-05T10:00:00.000Z', paymentMethod: 'cash', cashAccountCode: 'main', notes: '', purposeCode: 'subscription' }];
        state.expenses = []; state.adjustments = [];
        state.cashAccountBalances = { main: 150, development: 0, emergency: 0 };
        renderAll();
    });
    await page.evaluate(() => window.switchTab('reports'));
    // التقارير بتتحمّل عند الطلب (7 ملفات بالترتيب)، فلازم نستنى تحميلها فعلاً
    await page.waitForFunction(() => typeof window.reportExportEmptyNoticeWire === 'function', undefined, { timeout: 60000 });
    await page.waitForTimeout(1200);

    const before = await page.evaluate(() => {
        const btn = document.getElementById('expensesReportPdfBtn');
        return btn ? { empty: btn.getAttribute('data-report-empty'), disabled: btn.disabled, aria: btn.getAttribute('aria-disabled') } : null;
    });
    expect(before, 'expensesReportPdfBtn موجود').not.toBeNull();
    expect(before.disabled, 'الزرار مش disabled أعمى').toBe(false);
    expect(before.aria).toBe('true');
    expect(before.empty).toBe('1');

    await page.evaluate(() => document.getElementById('expensesReportPdfBtn').click());
    await expect(page.locator('#toastContainer .toast', { hasText: 'مفيش بيانات في الشهر ده علشان يتصدّر.' })).toHaveCount(1);

    await page.evaluate(() => window.generateExpensesReport && window.generateExpensesReport());
    await page.waitForTimeout(1500);
    const after = await page.evaluate(() => {
        const btn = document.getElementById('expensesReportPdfBtn');
        return { empty: btn.getAttribute('data-report-empty'), disabled: btn.disabled };
    });
    expect(after.empty).toBeNull();
    expect(after.disabled).toBe(false);
});
