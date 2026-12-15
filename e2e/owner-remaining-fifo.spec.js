const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');
const { freezeClock } = require('./export-parity-collect');

// المتبقي على مستوى الشقة = max(0، إجمالي الصافي − إجمالي المدفوع): الدفعة الزايدة في شهر
// بتسدد أقدم شهر ناقص بدل ما تفضل «غير مخصصة». تفصيل الشهور بيفضل زي ما هو.
test('متبقي الشقة = max(0، إجمالي المستحق − إجمالي المدفوع) مع بقاء تفصيل الشهور', async ({ page }) => {
    test.setTimeout(110_000);
    await freezeClock(page);
    await loadShell(page, { loadReports: false });
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        document.getElementById('appSplash')?.remove();
        state.buildingName = 'عمارة الاختبار';
        state.managerName = 'مدير الاختبار';
        state.defaultSubscription = 150;
        renderAll();
        switchTab('reports');
    });
    await page.waitForFunction(() => window.__manzilReportsReady === true, undefined, { timeout: 30000 });
    const out = await page.evaluate(() => {
        const now = new Date();
        const labels = []; const keys = [];
        for (let i = 3; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            labels.push(monthsNames[d.getMonth()] + ' ' + d.getFullYear());
            keys.push(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-05');
        }
        state.residents = ['أحمد سمير', 'سعيد علي'].map((n, i) => ({
            id: 'r' + i, name: n, apartmentNumber: String(i + 1), monthlyAmount: 200,
            phone: '01012345' + (100 + i), role: 'owner', ownerName: n,
            createdAt: new Date(now.getFullYear(), now.getMonth() - 3, 1).toISOString()
        }));
        state.income = [
            // ٣٧٠٠ في شهر واحد: مستحق ٢٠٠ × ٤ شهور = ٨٠٠، فالزيادة ٢٩٠٠ بتسدد باقي الشهور
            { id: 'i1', residentId: 'r0', month: labels[3], amount: 3700, date: keys[3], purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: '' },
            // ٢٠٠ بس على ٨٠٠ مستحق → متبقي ٦٠٠
            { id: 'i2', residentId: 'r1', month: labels[2], amount: 200, date: keys[2], purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: '' }
        ];
        state.expenses = []; state.adjustments = []; state.cashTransfers = [];
        renderAll();
        const report = window.buildOwnerStatementsReport({ group: 'owner' });
        return {
            owners: report.owners.map(o => ({
                name: o.name,
                t: JSON.parse(JSON.stringify(o.totals)),
                monthRemaining: o.apartments[0].months.map(m => m.remainingCents)
            })),
            totals: JSON.parse(JSON.stringify(report.totals))
        };
    });
    const paidAhead = out.owners.find(o => o.name === 'أحمد سمير').t;
    const partial = out.owners.find(o => o.name === 'سعيد علي').t;
    expect(paidAhead.netDueCents, 'إجمالي الصافي').toBe(80000);
    expect(paidAhead.paidCents, 'إجمالي المدفوع').toBe(370000);
    expect(paidAhead.remainingCents, 'الدفعة الزايدة غطّت الشهور الناقصة').toBe(0);
    expect(partial.remainingCents, 'اللي دفع جزئي متبقيه لسه ظاهر').toBe(60000);
    expect(out.totals.remainingCents, 'إجمالي الصندوق = مجموع الملاك')
        .toBe(out.owners.reduce((sum, o) => sum + o.t.remainingCents, 0));
    // تفصيل الشهور لسه فيه المتبقي لكل شهر على حدة (مش صفر للكل).
    const months = out.owners.find(o => o.name === 'أحمد سمير').monthRemaining;
    expect(months.filter(v => v > 0).length, 'تفصيل الشهور محفوظ').toBeGreaterThan(0);
});
