const { test, expect } = require('@playwright/test');
const { loadShell, openReportFilters } = require('./helpers');

async function prepare(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل';
        const names = ['أحمد سمير', 'سعيد علي', 'منى حسن', 'خالد يوسف', 'هبة مصطفى', 'عمر فتحي'];
        state.residents = names.map((n, i) => ({ id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }));
        const months = ['يناير 2024', 'فبراير 2024', 'مارس ٢٠٢٤', 'أبريل 2024'];
        state.income = []; let k = 0;
        state.residents.forEach((r, i) => months.forEach((m, j) => { if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150, paymentMethod: j % 2 ? 'cash' : 'instapay' }); }));
        state.expenses = [
            { id: 'e1', month: 'يناير 2024', title: 'كهرباء السلالم', amount: 220, category: 'مرافق', cashAccountCode: 'main' },
            { id: 'e2', month: 'فبراير 2024', title: 'صيانة الأسانسير', amount: 600, category: 'صيانة', cashAccountCode: 'main' },
            { id: 'e3', month: 'مارس ٢٠٢٤', title: 'دهان المدخل', amount: 900, category: 'تطوير', cashAccountCode: 'development' },
            { id: 'e4', month: 'أبريل 2024', title: 'نظافة', amount: 300, category: 'نظافة', cashAccountCode: 'main' }
        ];
        state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'waiver', effectiveMonth: '2024-02-01', amount: 100, reason: 'حالة وفاة' }];
        renderAll();
    });
    await page.evaluate(() => switchTab('reports'));
}


test('master cash report: type and fund are separate columns on desktop, a grey line on phones', async ({ page }, info) => {
    await prepare(page);
    await page.locator('[data-report-nav="cashflow"]').click();
    await page.evaluate(() => { document.getElementById('cashFlowFrom').value = 'يناير 2024'; });
    await page.evaluate(async () => { await generateCashFlowReport(); await new Promise(r => setTimeout(r, 300)); });
    const block = page.locator('#cashFlowPreview .report-block', { hasText: 'منين دفع وكام؟' });
    if (await block.evaluate(el => el.classList.contains('is-collapsed'))) await block.locator('[data-report-block-toggle]').click();
    const row = block.locator('tbody tr').first();
    await expect(block.locator('thead th')).toHaveText(['التاريخ', 'الدافع', 'النوع', 'الخزنة', 'المبلغ']);
    await expect(row.locator('td').first().locator('.cell-date')).toBeVisible();
    await expect(row.locator('td').first().locator('.cell-date')).not.toBeEmpty();
    if (info.project.name === 'desktop') {
        await expect(row.locator('td').nth(2).locator('.cell-sub')).toBeHidden();
        await expect(row.locator('td').nth(3)).toContainText('الخزنة الرئيسية');
        const height = await row.evaluate(el => el.getBoundingClientRect().height);
        expect(height).toBeLessThan(60);
    } else {
        await expect(row.locator('td').nth(3)).toBeHidden();
        // One line per payment: the fund line stays folded until the row is tapped.
        await expect(row.locator('td').nth(2).locator('.cell-sub')).toBeHidden();
        const oneLine = await row.evaluate(el => el.getBoundingClientRect().height);
        expect(oneLine).toBeLessThan(56);
        await row.click();
        await expect(row.locator('td').nth(2).locator('.cell-sub')).toBeVisible();
        await expect(row.locator('td').nth(2).locator('.cell-sub')).toContainText('الخزنة الرئيسية');
        await row.click();
        await expect(row.locator('td').nth(2).locator('.cell-sub')).toBeHidden();
    }
});

test('master cash report: 36 payments stay one short row each on phones', async ({ page }, info) => {
    await prepare(page);
    await page.evaluate(() => {
        state.income = [];
        for (let i = 0; i < 36; i++) state.income.push({ id: 'p' + i, residentId: 'r' + (i % 6), month: 'يناير 2024', amount: 150, paymentMethod: i % 2 ? 'cash' : 'instapay', date: '2024-01-' + String(1 + (i % 28)).padStart(2, '0') });
        renderAll();
    });
    await page.locator('[data-report-nav="cashflow"]').click();
    await page.evaluate(() => { document.getElementById('cashFlowFrom').value = 'يناير 2024'; });
    await page.evaluate(async () => { await generateCashFlowReport(); await new Promise(r => setTimeout(r, 300)); });
    const block = page.locator('#cashFlowPreview .report-block', { hasText: 'منين دفع وكام؟' });
    if (await block.evaluate(el => el.classList.contains('is-collapsed'))) await block.locator('[data-report-block-toggle]').click();
    await expect(block.locator('tbody tr')).toHaveCount(36);
    const tableHeight = await block.locator('.sheet-wrap').evaluate(el => el.getBoundingClientRect().height);
    if (info.project.name !== 'desktop') expect(tableHeight).toBeLessThan(3000);
    // The totals stay above the table.
    const order = await page.evaluate(() => {
        const answer = document.querySelector('#cashFlowPreview .report-answer');
        const table = [...document.querySelectorAll('#cashFlowPreview .report-block')].find(b => b.textContent.includes('منين دفع وكام؟'));
        return Boolean(answer && table && (answer.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING));
    });
    expect(order).toBe(true);
});
