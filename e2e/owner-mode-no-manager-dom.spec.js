const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// حاجز الدور: جلسة المالك للقراءة فقط. شاشات المدير مالهاش وجود في الـDOM خالص،
// مش مخفية بـCSS — عشان بيانات المدير ماتفضلش في صفحة المالك.
const MANAGER_SCREEN_IDS = ['tab-dashboard', 'tab-income', 'tab-expenses', 'tab-residents', 'tab-cashbox', 'tab-reports', 'printNoReport'];

async function seedOwner(page) {
    await page.evaluate(() => {
        sessionStorage.clear();
        window.currentUserRole = 'owner';
        window.currentResidentId = 'owner-barrier-test';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.buildingName = 'برج الحاجز';
        state.managerName = 'م. مدير';
        state.managerPhone = '01012345678';
        state.residents = [{ id: 'owner-barrier-test', name: 'مالك تجريبي', apartmentNumber: '7', floor: 2, monthlyAmount: 500, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = [{ id: 'pay-1', residentId: 'owner-barrier-test', amount: 500, month: '2026-11', date: '2026-11-04', paymentMethod: 'cash', purposeCode: 'subscription' }];
        state.expenses = [];
        state.adjustments = [];
        state.notices = [];
        state.ownerNotifications = [];
        window.renderAll();
        window.renderOwnerPortal();
    });
}

test('an owner session keeps no manager screen in the DOM', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 390, height: 844 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await seedOwner(page);
    const state390 = await page.evaluate(ids => ({
        present: ids.filter(id => document.getElementById(id)),
        areaChildren: Array.from(document.getElementById('printableArea').children).map(node => node.id || node.tagName),
        portalVisible: !document.getElementById('ownerPortal').classList.contains('hidden'),
        headerTitle: document.getElementById('headerBuildingTitle').textContent.trim()
    }), MANAGER_SCREEN_IDS);
    expect(state390.present).toEqual([]);
    expect(state390.areaChildren).toEqual(['ownerPortal', 'appCopyright']);
    expect(state390.portalVisible).toBe(true);
    expect(state390.headerTitle).toBe('برج الحاجز');
    await expect(page.locator('#ownerPortal')).toBeVisible();
    await expect(page.locator('#ownerPortal')).toContainText('الشقة ٧');
});

test('the owner portal is unchanged by the barrier on phone and desktop', async ({ page }) => {
    test.setTimeout(120000);
    for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await loadShell(page);
        await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
        await seedOwner(page);
        await expect(page.locator('#ownerPortal')).toBeVisible();
        // نفس الأقسام اللي المالك بيعتمد عليها: الشهر، الإيصالات، البلاغات، كشف الحساب.
        for (const selector of ['#ownerPortal .ow-month', '#ownerPortal .ow-sec-receipts', '#ownerPortal .ow-figures']) {
            await expect(page.locator(selector).first()).toBeVisible();
        }
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow).toBeLessThanOrEqual(0);
    }
});

test('a manager session still gets every screen rendered', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.switchTab === 'function');
    const state1440 = await page.evaluate(ids => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        state.buildingName = 'برج الحاجز';
        state.residents = [{ id: 'r1', name: 'ساكن', apartmentNumber: '1', floor: 1, monthlyAmount: 500, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = [{ id: 'p1', residentId: 'r1', amount: 500, month: '2026-11', date: '2026-11-04', paymentMethod: 'cash', purposeCode: 'subscription' }];
        window.renderAll();
        window.switchTab('collections');
        return {
            present: ids.filter(id => document.getElementById(id)),
            incomeCards: document.getElementById('incomeCardsList').children.length,
            printTitle: document.getElementById('printBuildingTitle').textContent.trim()
        };
    }, MANAGER_SCREEN_IDS);
    expect(state1440.present).toEqual(MANAGER_SCREEN_IDS);
    expect(state1440.incomeCards).toBeGreaterThan(0);
    expect(state1440.printTitle).toContain('برج الحاجز');
});

test('the manager screens come back when a manager uses the same page after an owner', async ({ page }) => {
    test.setTimeout(120000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await seedOwner(page);
    const afterOwner = await page.evaluate(ids => ids.filter(id => document.getElementById(id)), MANAGER_SCREEN_IDS);
    expect(afterOwner).toEqual([]);
    const afterManager = await page.evaluate(ids => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('owner-mode');
        window.renderAll();
        return {
            present: ids.filter(id => document.getElementById(id)),
            order: Array.from(document.getElementById('printableArea').children).map(node => node.id || node.tagName)
        };
    }, MANAGER_SCREEN_IDS);
    expect(afterManager.present).toEqual(MANAGER_SCREEN_IDS);
    expect(afterManager.order.indexOf('tab-dashboard')).toBeLessThan(afterManager.order.indexOf('tab-income'));
    expect(afterManager.order.indexOf('tab-income')).toBeLessThan(afterManager.order.indexOf('tab-expenses'));
    expect(afterManager.order.indexOf('tab-residents')).toBeLessThan(afterManager.order.indexOf('tab-cashbox'));
});
