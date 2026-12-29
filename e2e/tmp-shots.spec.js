const { test } = require('@playwright/test');
const { freezeClock } = require('./helpers');
const url = process.env.SHOT_URL;
const tag = process.env.SHOT_TAG || 'shot';
test('report shots', async ({ page }) => {
    test.setTimeout(120_000);
    await freezeClock(page);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => typeof renderAll === 'function', undefined, { timeout: 60_000 });
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal')?.classList.add('hidden');
        document.getElementById('appSplash')?.remove();
        state.buildingName = 'عمارة النور'; state.managerName = 'محمد عادل'; state.defaultSubscription = 150;
        const names = ['أحمد سمير', 'سعيد علي', 'منى حسن', 'خالد يوسف', 'هبة مصطفى'];
        state.residents = names.map((n, i) => ({ id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 150 + i * 10, phone: '01012345' + (100 + i), createdAt: '2024-01-01T00:00:00.000Z' }));
        const labels = ['يونيو 2026', 'يوليو 2026', 'أغسطس 2026', 'سبتمبر 2026', 'أكتوبر 2026', 'نوفمبر 2026'];
        state.income = []; let k = 0;
        state.residents.forEach((r, i) => labels.forEach((m, j) => { if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 150 + i * 10 - (j % 2 ? 25 : 0), date: '2026-' + String(6 + j).padStart(2, '0') + '-05T09:00:00.000Z', purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: ['cash', 'instapay', 'wallet'][j % 3], notes: '' }); }));
        state.expenses = labels.map((m, j) => ({ id: 'e' + j, month: m, title: 'كهرباء ' + (j + 1), amount: 220 + j * 30, category: 'مرافق', cashAccountCode: 'main', date: '2026-' + String(6 + j).padStart(2, '0') + '-10T09:00:00.000Z' }));
        state.adjustments = [];
        renderAll();
        switchTab('reports');
    });
    await page.waitForTimeout(800);
    await page.screenshot({ path: `/downloads/${tag}-reports-1280.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(600);
    await page.screenshot({ path: `/downloads/${tag}-reports-390.png` });
    const hasCollections = await page.locator('[data-report-nav="collections"]').count();
    if (hasCollections) {
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.locator('[data-report-nav="collections"]').click();
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `/downloads/${tag}-collections-1280.png` });
        await page.setViewportSize({ width: 390, height: 844 });
        await page.waitForTimeout(900);
        await page.screenshot({ path: `/downloads/${tag}-collections-390.png` });
    }
});
