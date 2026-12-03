const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// «إجمالي كل إيصالاتك ٤٠٠ ج.م» كان بيتقسم على سطرين على الموبايل: الرقم في سطر
// و«ج.م» في اللي بعده. الإجمالي لازم يفضل وحدة واحدة.

async function openOwnerWithReceipts(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof renderOwnerPortal === 'function');
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        window.currentUserRole = 'owner';
        window.currentResidentId = 'r1';
        document.body.classList.add('owner-mode');
        state.buildingName = 'عمارة النور';
        state.residents = [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '12', monthlyAmount: 300, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.income = [
            { id: 'i1', residentId: 'r1', month: 'أكتوبر ٢٠٢٦', amount: 300, paymentMethod: 'cash', date: '2026-10-05T10:00:00.000Z', receiptNo: 1 },
            { id: 'i2', residentId: 'r1', month: 'نوفمبر ٢٠٢٦', amount: 100, paymentMethod: 'cash', date: '2026-11-05T10:00:00.000Z', receiptNo: 2 }
        ];
        state.expenses = [];
        state.notices = [];
        renderAll();
        renderOwnerPortal();
    });
}

for (const width of [360, 390]) {
    test(`the receipts total stays on one line at ${width}`, async ({ page }) => {
        await page.setViewportSize({ width, height: 1200 });
        await openOwnerWithReceipts(page);
        const total = page.locator('#ownerPortal .ow-sum-sep');
        await expect(total).toContainText('إجمالي كل إيصالاتك');
        await expect(total).toContainText('٤٠٠ ج.م');
        // كل أجزاء النص على نفس السطر: الرقم و«ج.م» ما اتفصلوش.
        const tops = await total.evaluate(element => {
            const range = document.createRange();
            range.selectNodeContents(element);
            return [...range.getClientRects()].map(rect => Math.round(rect.top));
        });
        expect(new Set(tops).size).toBe(1);
        // ومش طالعة بره الكارت.
        const overflow = await total.evaluate(element => element.getBoundingClientRect().right - element.closest('.ow-sec').getBoundingClientRect().right);
        expect(overflow).toBeLessThanOrEqual(1);
    });
}
