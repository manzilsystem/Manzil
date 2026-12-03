const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// بند د٢: «تذكيرات اليوم» وهي فاضية ماينفعش تختفي وتسيب المدير من غير طريق — بتطلب أرقام
// الملاك وبتاخده على تبويب الشقق، مش قايمة تذكيرات فاضية.
async function renderEmptyBuilding(page) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.buildingName = 'عمارة النور';
        state.managerName = 'محمد عادل';
        state.residents = []; state.income = []; state.expenses = []; state.adjustments = [];
        state.notices = []; state.ownerNotifications = [];
        window.renderAll();
        switchTab('dashboard');
    });
}

test('an empty building gets a reminder card that asks for the owner numbers', async ({ page }) => {
    await renderEmptyBuilding(page);
    const card = page.locator('#dashboardRemindersCard');
    await expect(card).toBeVisible();
    const btn = page.locator('#dashboardRemindersBtn');
    await expect(btn).toHaveText('ضيف أرقام الملاك');
    await expect(btn).toHaveAttribute('data-action', 'switchTab');
    await btn.click();
    await expect(page.locator('#tab-residents')).toBeVisible();
    await expect(page.locator('#btn-residents')).toHaveClass(/active/);
});
