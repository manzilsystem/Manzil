const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// قايمة «تصدير» بتقرا اسم كل زر (aria-label). لما زر الـPDF بقى «تنزيل PDF»،
// الاسم المحسوب لزر الصورة بقى «صورة» لوحده، فالقايمة عرضت «صورة» بدل «تنزيل صورة».
test('أسماء اختيارات قايمة التصدير مفهومة لوحدها', async ({ page }) => {
    await loadShell(page, { loadReports: false });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة الاختبار';
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash' }];
        state.expenses = [];
        renderAll();
        switchTab('reports');
    });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30_000 });
    await page.evaluate(() => document.querySelector('[data-report-nav="cashflow"]').click());
    await page.waitForTimeout(2000);
    const labels = await page.evaluate(() => {
        const row = document.querySelector('#cashFlowPanel .report-actions');
        row.querySelector('.report-action-export').click();
        const sheet = [...document.querySelectorAll('[data-report-export-sheet]')].find(node => !node.classList.contains('hidden'));
        return [...sheet.querySelectorAll('.report-export-option')].map(option => option.textContent.trim());
    });
    expect(labels).toContain('تنزيل صورة');
    expect(labels).toContain('تصدير CSV');
    // الاسم المحسوب للاختيار بقى «تنزيل ملف Excel» (aria-label) بدل «تصدير Excel».
    expect(labels).toContain('تنزيل ملف Excel');
});
