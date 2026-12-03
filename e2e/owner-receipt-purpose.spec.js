const fs = require('fs');
const path = require('path');
const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// الصور بتتحفظ تحت test-results مش في مجلد خارجي، والمجلد بيتعمل لو مش موجود.
const SHOT_DIR = process.env.RECEIPT_PURPOSE_SHOTS || path.join(__dirname, '..', 'test-results', 'b3-receipt');
fs.mkdirSync(SHOT_DIR, { recursive: true });

async function seedOwnerWithTwoReceipts(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof renderAll === 'function' && typeof renderOwnerPortal === 'function');
    await page.evaluate(() => {
        document.body.classList.remove('session-locked', 'modal-open');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.buildingName = 'برج الاختبار';
        state.managerName = 'مدير الاختبار';
        state.residents = [{ id: 'r4', name: 'سامي', apartmentNumber: '4', monthlyAmount: 3500, createdAt: '2024-01-01T00:00:00.000Z' }];
        state.expenses = [];
        state.notices = [];
        state.auditLogs = [];
        state.cashTransfers = [];
        state.income = [
            { id: 'p1', residentId: 'r4', month: 'نوفمبر 2026', amount: 3500, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-05T10:00:00' },
            { id: 'p2', residentId: 'r4', month: 'نوفمبر 2026', amount: 200, purposeCode: 'development', cashAccountCode: 'development', paymentMethod: 'cash', date: '2026-11-18T10:00:00' }
        ];
        state.cashAccountBalances = { main: 3500, development: 200, emergency: 0 };
        sessionStorage.setItem('manzil.ownerSections', JSON.stringify({ rcpt: true }));
        window.currentUserRole = 'owner';
        window.currentResidentId = 'r4';
        document.body.classList.add('owner-mode');
        renderAll();
        renderOwnerPortal();
    });
}

for (const width of [390, 360]) {
    test(`each receipt shows its type so two receipts in one month differ (${width})`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await seedOwnerWithTwoReceipts(page);
        const rows = page.locator('.ow-rcpt');
        await expect(rows).toHaveCount(2);
        const kinds = await page.locator('.ow-rcpt-kind').allTextContents();
        expect(kinds).toContain('اشتراك شهري');
        expect(kinds).toContain('تطوير');
        const overflow = await page.evaluate(() => {
            const sheet = document.querySelector('#ownerPortal');
            return sheet ? sheet.scrollWidth - sheet.clientWidth : 0;
        });
        expect(overflow).toBeLessThanOrEqual(0);
        await page.locator('.ow-rcpt').first().scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SHOT_DIR}/portal-${width}.png` });
    });
}
