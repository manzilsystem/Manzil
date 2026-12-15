const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');
const { freezeClock } = require('./export-parity-collect');

// كشوف الملاك: لما حد يدفع أكبر من مستحق شهره، الجزء الزايد لازم يظهر بالأرقام في صناديق المالك
// (زي كشف الساكن)، ومجموعه لازم يساوي مجموع الزيادة على كل شهر.
async function boot(page) {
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
}

test('دفعة مقدمة: سطر بالأرقام في صناديق المالك = مجموع الزيادة على شهوره', async ({ page }) => {
    test.setTimeout(110_000);
    await boot(page);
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
            // دفع ٣٧٠٠ على شهر مستحقه ٢٠٠ — زيادة ٣٥٠٠
            { id: 'i1', residentId: 'r0', month: labels[3], amount: 3700, date: keys[3], purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: '' },
            // دفع مطابق للمستحق — مفيش زيادة
            { id: 'i2', residentId: 'r1', month: labels[2], amount: 200, date: keys[2], purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', notes: '' }
        ];
        state.expenses = []; state.adjustments = []; state.cashTransfers = [];
        renderAll();
        const report = window.buildOwnerStatementsReport({ group: 'owner' });
        const ownerLabels = report.owners.map(owner => ({
            name: owner.name,
            labels: window.ownerStatementsOwnerStatItems(owner).map(item => item.label)
        }));
        const html = window.renderOwnerStatementsHtml(report);
        return {
            totals: JSON.parse(JSON.stringify(report.totals)),
            owners: report.owners.map(o => ({ name: o.name, t: JSON.parse(JSON.stringify(o.totals)) })),
            ownerLabels,
            hasLine: html.includes('دفعة مقدمة')
        };
    });
    const withExcess = out.owners.find(o => o.name === 'أحمد سمير').t;
    expect(withExcess.unallocatedCents, 'الزيادة محسوبة').toBe(350000);
    expect(out.totals.unallocatedCents, 'إجمالي الزيادة = مجموع زيادات الملاك')
        .toBe(out.owners.reduce((sum, o) => sum + (o.t.unallocatedCents || 0), 0));
    expect(out.hasLine, 'السطر ظاهر في الماركب').toBe(true);
    const excessOwner = out.ownerLabels.find(o => o.name === 'أحمد سمير');
    const cleanOwner = out.ownerLabels.find(o => o.name === 'سعيد علي');
    expect(excessOwner.labels, 'السطر ظاهر لصاحب الزيادة').toContain('دفعة مقدمة (زيادة غير مخصصة)');
    expect(cleanOwner.labels, 'مش ظاهر للي دفع مطابق').not.toContain('دفعة مقدمة (زيادة غير مخصصة)');
});
