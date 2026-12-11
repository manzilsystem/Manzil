const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// ٣٢٠ و٧٦٨ كانوا مش مغطّيين بأي مشروع. القاعدة هنا واحدة: الصفحة ما بتتزحلقش
// أفقيًا، والزرار اللي بيتضغط بيفضل جوه الشاشة، على كل تاب وكل مودال إدخال.
const TABS = ['dashboard', 'income', 'expenses', 'cashbox', 'residents', 'reports'];
const ENTRY_MODALS = [['openNewIncomeModal', null], ['openExpenseModal', null], ['openResidentModal', 'add'], ['openSettingsModal', null], ['openNoticeModal', null]];

async function seedManager(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function' && typeof window.renderAll === 'function');
    await page.evaluate(() => {
        sessionStorage.clear();
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        const lock = document.getElementById('pinLockModal');
        lock.classList.add('hidden');
        lock.classList.remove('flex');
        state.buildingName = 'عمارة النور';
        state.managerName = 'محمد عادل';
        state.floorCount = 3;
        state.apartmentsPerFloor = 4;
        const names = ['أحمد سمير', 'سعيد علي', 'منى حسن', 'خالد يوسف', 'هبة مصطفى', 'عمر فتحي'];
        state.residents = names.map((name, i) => ({ id: 'r' + i, name, apartmentNumber: String(i + 1), floor: 1, monthlyAmount: 150, subscriptionRates: [], createdAt: '2024-01-01T00:00:00.000Z' }));
        const months = ['يناير 2024', 'فبراير 2024', 'مارس 2024', 'أبريل 2024'];
        state.income = [];
        let k = 0;
        state.residents.forEach((resident, i) => months.forEach((month, j) => {
            if ((i + j) % 3 !== 0) state.income.push({ id: 'i' + (k++), residentId: resident.id, month, amount: 150, paymentMethod: j % 2 ? 'cash' : 'instapay' });
        }));
        state.expenses = [{ id: 'e1', month: 'يناير 2024', title: 'كهرباء السلالم', amount: 220, category: 'مرافق', cashAccountCode: 'main' }];
        state.adjustments = [];
        renderAll();
    });
}

async function overflow(page) {
    return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

test('every tab stays inside the screen', async ({ page }) => {
    await seedManager(page);
    for (const tab of TABS) {
        await page.evaluate(name => switchTab(name), tab);
        await page.waitForTimeout(250);
        expect(await overflow(page), `tab ${tab}: horizontal scroll`).toBeLessThanOrEqual(1);
        const button = page.locator(`#btn-${tab}`);
        await expect(button, `tab ${tab}: bottom nav button`).toBeVisible();
        const box = await button.boundingBox();
        const width = page.viewportSize().width;
        expect(box.x, `tab ${tab}: button starts inside`).toBeGreaterThanOrEqual(-0.5);
        expect(box.x + box.width, `tab ${tab}: button ends inside`).toBeLessThanOrEqual(width + 0.5);
    }
});

test('entry modals open inside the screen', async ({ page }) => {
    await seedManager(page);
    for (const [fn, arg] of ENTRY_MODALS) {
        await page.evaluate(([name, value]) => {
            if (value) window[name](value); else window[name]();
        }, [fn, arg]);
        await page.waitForTimeout(400);
        const opened = await page.evaluate(() => {
            const dialog = [...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')].find(node => !node.classList.contains('hidden'));
            if (!dialog) return null;
            const box = dialog.getBoundingClientRect();
            return {
                id: dialog.id,
                left: Math.round(box.left),
                right: Math.round(box.right),
                width: Math.round(box.width),
                viewport: innerWidth,
                overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
            };
        });
        expect(opened, `${fn}: no dialog opened`).not.toBeNull();
        expect(opened.width, `${fn}: dialog wider than the screen`).toBeLessThanOrEqual(opened.viewport + 1);
        expect(opened.left, `${fn}: dialog starts off screen`).toBeGreaterThanOrEqual(-1);
        expect(opened.right, `${fn}: dialog ends off screen`).toBeLessThanOrEqual(opened.viewport + 1);
        expect(opened.overflow, `${fn}: page scrolls sideways while open`).toBeLessThanOrEqual(1);
        await page.evaluate(id => closeModal(id), opened.id);
        await expect(page.locator('body')).not.toHaveClass(/modal-open/);
    }
});
