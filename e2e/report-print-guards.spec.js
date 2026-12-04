const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// A print button must never look ready when there is nothing to print: it says why instead of
// printing a blank sheet. This is the "مراجعة الإقفال" pattern applied to المتأخرات and كشف الحساب.

async function boot(page, { paid }) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(p => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور';
        state.managerName = 'محمد عادل';
        const start = new Date();
        if (!p.paid) start.setMonth(start.getMonth() - 3);
        state.residents = [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '1', monthlyAmount: 150, createdAt: start.toISOString() }];
        state.income = p.paid ? [{ id: 'i1', residentId: 'r1', month: getCurrentMonth(), amount: 150, paymentMethod: 'cash' }] : [];
        state.expenses = [];
        state.adjustments = [];
        renderAll();
    }, { paid });
    await page.evaluate(() => switchTab('reports'));
}

test('المتأخرات: زر الطباعة معطّل ورسالة واضحة لما مفيش متأخرات', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'print guards do not depend on the viewport');
    await boot(page, { paid: true });
    await page.evaluate(() => switchReportTab('arrears'));
    const button = page.locator('#arrearsPrintBtn');
    await expect(button).toBeDisabled();
    const hint = page.locator('#arrearsPrintHint');
    await expect(hint).toBeVisible();
    await expect(hint).toHaveText(/مفيش متأخرات مطابقة/);
});

test('المتأخرات: زر الطباعة شغال لما فيه متأخرات فعلية', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'print guards do not depend on the viewport');
    await boot(page, { paid: false });
    await page.evaluate(() => switchReportTab('arrears'));
    await expect(page.locator('#arrearsPrintBtn')).toBeEnabled();
    await expect(page.locator('#arrearsPrintHint')).toBeHidden();
});

test('كشف الحساب: زر الطباعة معطّل ويقول اختار المالك قبل الاختيار', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'print guards do not depend on the viewport');
    await boot(page, { paid: true });
    await page.evaluate(() => switchReportTab('statement'));
    await expect(page.locator('#statementPrintBtn')).toBeDisabled();
    await expect(page.locator('#residentStatementPreview')).toHaveText(/اختار المالك الأول/);
});

test('كشف الحساب: الزر بيفتح بعد اختيار المالك وتوليد الكشف', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'print guards do not depend on the viewport');
    await boot(page, { paid: true });
    await page.evaluate(() => switchReportTab('statement'));
    await page.evaluate(() => { document.getElementById('statementResidentSelect').value = 'r1'; generateResidentStatement(); });
    await expect(page.locator('#statementPrintBtn')).toBeEnabled();
});

test('المتأخرات: CSV وExcel بيرفضوا بنفس الرسالة لما مفيش متأخرات، ومفيش ملف بينزل', async ({ page }, info) => {
    test.skip(info.project.name !== 'desktop', 'export guards do not depend on the viewport');
    await boot(page, { paid: true });
    await page.evaluate(() => switchReportTab('arrears'));
    const downloads = [];
    page.on('download', download => downloads.push(download.suggestedFilename()));
    const messages = await page.evaluate(() => {
        const seen = [];
        const original = window.toast;
        window.toast = function (text, kind) { seen.push({ text: text, kind: kind }); return original.apply(this, arguments); };
        window.exportArrearsCSV();
        window.exportArrearsExcel();
        window.toast = original;
        return seen;
    });
    expect(messages).toHaveLength(2);
    expect(messages.map(item => item.text)).toEqual(['لا توجد متأخرات للتصدير', 'لا توجد متأخرات للتصدير']);
    expect(messages.every(item => item.kind === 'error')).toBe(true);
    await page.waitForTimeout(500);
    expect(downloads).toEqual([]);
});
