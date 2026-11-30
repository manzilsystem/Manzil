const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Real A5 PDFs (not CSS measurements): a receipt with 1, 2 or 3 payments must stay on one page,
// totals and footer included.
for (const count of [1, 2, 3]) {
    test(`a ${count}-payment receipt prints on one A5 page`, async ({ page, context }) => {
        await loadShell(page);
        await page.waitForFunction(() => typeof buildReceiptDocument === 'function' && typeof groupOwnerPaymentsIntoReceipts === 'function');
        const html = await page.evaluate(n => {
            window.currentUserRole = 'manager';
            state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل';
            state.residents = [{ id: 'r1', name: 'سارة حسن عبد الرحمن', apartmentNumber: '7', monthlyAmount: 150, createdAt: '2026-01-01T00:00:00.000Z' }];
            const months = ['سبتمبر 2026', 'أكتوبر 2026', 'نوفمبر 2026'];
            state.income = Array.from({ length: n }, (_, i) => ({ id: 'p' + i, residentId: 'r1', month: months[i], amount: 150, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-10T12:00:00', notes: n > 1 ? `دفعة موزعة ABC123DEF456 (${i + 1}/${n})` : '' }));
            const receipt = groupOwnerPaymentsIntoReceipts('r1')[0];
            receipt.receiptNo = 12;
            return buildReceiptDocument(receipt, state.residents[0], 'manager');
        }, count);
        const printPage = await context.newPage();
        await printPage.setContent(html);
        await printPage.emulateMedia({ media: 'print' });
        const pdf = await printPage.pdf({ format: 'A5', printBackground: true });
        const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
        expect(pages).toBe(1);
    });
}
