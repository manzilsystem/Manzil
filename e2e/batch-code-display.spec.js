const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// الصور بتتحفظ تحت test-results مش في مجلد خارجي، والمجلد بيتعمل لو مش موجود.
const SHOT_DIR = process.env.BATCH_CODE_SHOTS || path.join(__dirname, '..', 'test-results', 'b1-batch-code');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const CODE = 'C9D417AC1AD1';

async function seedBatchSession(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof renderAll === 'function' && typeof switchReportTab === 'function');
    await page.evaluate(code => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الاختبار';
        state.managerName = 'مدير الاختبار';
        state.startingBalance = 500;
        state.residents = [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.expenses = [];
        state.notices = [];
        state.cashTransfers = [];
        state.income = [
            { id: 'i1', residentId: 'r1', month: 'نوفمبر 2026', amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-10T12:00:00', notes: `دفعة موزعة ${code} (1/2) · دفع سريع` },
            { id: 'i2', residentId: 'r1', month: 'ديسمبر 2026', amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-10T12:00:00', notes: `دفعة موزعة ${code} (2/2) · دفع سريع` }
        ];
        state.auditLogs = [
            { id: 'a1', action: 'تحصيل موزع', details: `أحمد - 200 ج.م - كاش - الخزنة الرئيسية - 2 شهر - ${code}`, date: '2026-11-10T12:00:00.000Z' },
            { id: 'a2', action: 'مصروف', details: 'كهرباء - 123456', date: '2026-11-09T12:00:00.000Z' }
        ];
        state.cashAccountBalances = { main: 700, development: 0, emergency: 0 };
        initializeCashboxAccountingSnapshot();
        renderAll();
    }, CODE);
}

test.describe('internal batch codes stay off the manager screens', () => {
    test.use({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 });

    test('cashbox and audit log show words, never the batch code', async ({ page }) => {
        await seedBatchSession(page);

        await page.evaluate(() => switchTab('cashbox'));
        await expect(page.locator('#cashboxRecentMovements')).toContainText('دفع سريع');
        await page.locator('#cashboxRecentMovements').screenshot({ path: `${SHOT_DIR}/cashbox-after.png` });
        const cashboxHtml = await page.locator('#cashboxRecentMovements').innerHTML();
        expect(cashboxHtml).not.toContain(CODE);
        expect(cashboxHtml).not.toContain('دفعة موزعة');

        await page.evaluate(() => { switchTab('reports'); switchReportTab('audit'); });
        await expect(page.locator('#auditLogContainer')).toContainText('الخزنة الرئيسية');
        await page.locator('#auditLogContainer').screenshot({ path: `${SHOT_DIR}/audit-after.png` });
        const auditHtml = await page.locator('#auditLogContainer').innerHTML();
        expect(auditHtml).not.toContain(CODE);
        expect(auditHtml).toContain('٢ شهر');
        // a plain amount at the end of the details is not a batch code and keeps its Arabic digits
        expect(auditHtml).toContain('١٢٣٤٥٦');
    });
});
