const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

async function renderOwner(page, adjustments) {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(list => {
        window.currentUserRole = 'owner';
        window.currentResidentId = 'owner-waived';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden');
        pinLock.classList.remove('flex');
        const month = getCurrentMonth();
        const key = monthLabelToKey(month);
        const previous = (() => {
            const index = monthsNames.indexOf(String(month).split(' ')[0]);
            const year = Number(String(month).split(' ')[1]);
            return index === 0 ? `ديسمبر ${year - 1}` : `${monthsNames[index - 1]} ${year}`;
        })();
        state.residents = [{
            id: 'owner-waived', name: 'مالك معفى', apartmentNumber: '12', floor: 1,
            monthlyAmount: 600, subscriptionRates: [],
            // الشهر الحالي هو أول شهر محسوب، إلا لو التست عايز متأخرات من الشهر اللي فات.
            billingStartMonth: list.some(item => item.arrears) ? monthLabelToKey(previous) : key,
            createdAt: '2024-01-01T00:00:00Z'
        }];
        state.income = [];
        state.adjustments = list.map((item, index) => ({
            id: 'adj' + index, residentId: 'owner-waived', kind: item.kind,
            effectiveMonth: item.arrears ? monthLabelToKey(previous) : key,
            amount: item.amount, reason: item.reason || ''
        }));
        state.priorBalanceEnabled = false;
        state.notices = [];
        state.ownerNotifications = [];
        window.renderAll();
        window.renderOwnerPortal();
    }, adjustments);
    await expect(page.locator('#ownerPortal')).toBeVisible();
}

test('a month forgiven by an amount says «معفى», not «دفعت ١٠٠٪»', async ({ page }) => {
    await renderOwner(page, [{ kind: 'waiver', amount: 600 }]);
    const portal = page.locator('#ownerPortal');
    await expect(portal.locator('.ow-state')).toContainText('معفى هذا الشهر');
    await expect(portal.locator('.ow-ring-caption')).toContainText('معفى من اشتراك هذا الشهر');
    await expect(portal.locator('.ow-ring-caption')).not.toContainText('دفعت');
    // The engineer's decision: a zero in the ring reads as a stray dot, so the clear state says «مفيش».
    await expect(portal.locator('.ow-ring-number')).toHaveText('مفيش');
    await expect(portal.locator('.ow-figures')).toContainText('منه إعفاء/تخفيض');
    await expect(portal.locator('.ow-ring')).toHaveAttribute('aria-label', 'اشتراك الشهر معفى');
    await expect(portal).not.toContainText('تم السداد');
});

test('a forgiven month with old arrears shows the arrears as the amount due now', async ({ page }) => {
    await renderOwner(page, [{ kind: 'waiver', amount: 600 }, { kind: 'waiver', amount: 300, arrears: true }]);
    const portal = page.locator('#ownerPortal');
    await expect(portal.locator('.ow-state')).toContainText('معفى هذا الشهر، وعليك متأخرات سابقة');
    await expect(portal.locator('.ow-ring-caption')).toContainText('معفى من اشتراك');
    await expect(portal.locator('.ow-ring-caption')).toContainText('عليك متأخرات سابقة');
    await expect(portal.locator('.ow-ring-number')).not.toHaveText('٠');
});
