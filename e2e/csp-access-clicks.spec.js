const { test, expect } = require('@playwright/test');
const { loadShell, loadAssistant } = require('./helpers');

// Stage 2 batch 2 (access.js): owner portal, notification menus and the receipt print window are built
// by access.js. Each control must reach the same function with the same argument through the dispatcher.
async function seedOwner(page) {
    await loadShell(page);
    await loadAssistant(page);
    await page.waitForFunction(() => typeof window.renderOwnerPortal === 'function');
    await page.evaluate(() => {
        window.currentUserRole = 'owner';
        window.currentResidentId = 'o1';
        activeSession = { user: { id: 'u1' } };
        activeBuildingId = 'b1';
        document.body.classList.remove('session-locked', 'modal-open');
        document.body.classList.add('owner-mode');
        const pinLock = document.getElementById('pinLockModal');
        pinLock.classList.add('hidden'); pinLock.classList.remove('flex');
        state.buildingName = 'عمارة الاختبار';
        state.managerPhone = '01012345678';
        state.residents = [{ id: 'o1', name: 'مالك', apartmentNumber: '12', floor: 1, monthlyAmount: 600, subscriptionRates: [], createdAt: '2025-01-01T00:00:00Z' }];
        state.income = [{ id: `p"1'x`, residentId: 'o1', month: 'أكتوبر 2026', amount: 300, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-10-05T10:00:00Z', reference: 'ABC123' }];
        state.adjustments = []; state.notices = [];
        state.ownerNotifications = [
            { id: `n"1'x`, title: 'دفعة', body: 'تم الاستلام', createdAt: '2026-11-21T10:00:00Z', readAt: null },
            { id: 'n2', title: 'قديم', body: 'x', createdAt: '2026-11-01T10:00:00Z', readAt: '2026-11-02T10:00:00Z' }
        ];
        window.renderAll();
        window.renderOwnerPortal();
        window.renderOwnerNotificationsMenu();
    });
}

test('owner portal controls dispatch the right action with the right arguments', async ({ page }) => {
    await seedOwner(page);
    const result = await page.evaluate(() => {
        const calls = [];
        const names = ['openAssistantModal', 'contactOwnerManager', 'markOwnerNotificationRead', 'markAllOwnerNotificationsRead', 'toggleOwnerNotificationsMenu', 'printOwnerReceipt', 'reportOwnerPayment', 'openOwnerPaymentReport', 'toggleOwnerSection', 'openOwnerPinChange'];
        for (const name of names) window[name] = (...args) => { calls.push({ name, args }); };
        const out = { mismatches: [], seen: {}, report: null };
        for (const el of document.querySelectorAll('#ownerPortal [data-action], #ownerNotificationsMenu [data-action]')) {
            const action = el.getAttribute('data-action');
            const before = calls.length;
            el.click();
            const got = calls.slice(before);
            const target = action === 'reportOwnerPaymentFromButton' ? 'reportOwnerPayment' : action;
            if (got.length !== 1 || got[0].name !== target) { out.mismatches.push({ action, got: got.map(c => c.name) }); continue; }
            if (action === 'markOwnerNotificationRead' && got[0].args[0] !== `n"1'x`) out.mismatches.push({ action, args: got[0].args });
            if (action === 'printOwnerReceipt' && typeof got[0].args[0] !== 'string') out.mismatches.push({ action, args: got[0].args });
            if (action === 'reportOwnerPaymentFromButton') out.report = got[0].args;
            out.seen[action] = (out.seen[action] || 0) + 1;
        }
        return out;
    });
    expect(result.mismatches).toEqual([]);
    for (const action of ['contactOwnerManager', 'markOwnerNotificationRead', 'markAllOwnerNotificationsRead', 'printOwnerReceipt', 'reportOwnerPaymentFromButton']) {
        expect(result.seen[action], action + ' must be rendered and clickable').toBeGreaterThan(0);
    }
    // زر الجرس في الهيدر بيفتح اللوحة بنفس الفعل المسجّل (مش جوّه البوابة، فمش في اللفة فوق).
    expect(await page.evaluate(() => document.getElementById('ownerNotificationsBtn').getAttribute('data-action'))).toBe('toggleOwnerNotificationsMenu');
    // amount, month, arrears months: the total due now, this month, and every unpaid month behind it
    expect(result.report).toHaveLength(3);
    expect(result.report[0]).toBe('13500');
    expect(result.report[1]).toBe('نوفمبر 2026');
    expect(result.report[2]).toContain('يناير 2025');
    expect(result.report[2]).toContain('أكتوبر 2026');
    expect(result.report[2]).not.toContain('نوفمبر 2026');
});

test('the receipt print window prints from its button without an inline handler', async ({ page, context }) => {
    await seedOwner(page);
    const popupPromise = context.waitForEvent('page');
    const receiptId = await page.evaluate(() => groupOwnerPaymentsIntoReceipts('o1')[0].id);
    await page.evaluate(id => printOwnerReceipt(id), receiptId);
    const popup = await popupPromise;
    await popup.waitForLoadState('domcontentloaded');
    await expect(popup.locator('#receiptPrintButton')).toHaveCount(1);
    expect(await popup.evaluate(() => document.querySelectorAll('[onclick]').length)).toBe(0);
    await popup.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed += 1; }; });
    await popup.locator('#receiptPrintButton').click();
    expect(await popup.evaluate(() => window.__printed)).toBeGreaterThan(0);
});

test('manager notification controls dispatch the right action', async ({ page }) => {
    await loadShell(page);
    await loadAssistant(page);
    await page.waitForFunction(() => typeof window.renderManagerNotifications === 'function');
    const result = await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        activeSession = { user: { id: 'u1' } };
        state.managerNotifications = Array.from({ length: 12 }, (_, i) => ({ id: i === 0 ? `m"1'x` : `m${i}`, title: `t${i}`, body: 'b', createdAt: `2026-11-${String(20 - i).padStart(2, '0')}T10:00:00Z`, readAt: i < 6 ? null : '2026-11-21T10:00:00Z' }));
        renderManagerNotifications();
        const calls = [];
        for (const name of ['openManagerNotification', 'markAllManagerNotificationsRead', 'toggleManagerEarlierNotifications', 'toggleManagerNotificationGroup']) window[name] = (...args) => { calls.push({ name, args }); };
        const out = { mismatches: [], seen: {} };
        const ids = new Set(state.managerNotifications.map(n => n.id));
        for (const el of document.querySelectorAll('#managerNotificationsMenu [data-action]')) {
            const action = el.getAttribute('data-action');
            const before = calls.length;
            el.click();
            const got = calls.slice(before);
            if (got.length !== 1 || got[0].name !== action) { out.mismatches.push({ action, got: got.length }); continue; }
            if (action === 'openManagerNotification' && !ids.has(got[0].args[0])) out.mismatches.push({ action, args: got[0].args });
            out.seen[action] = (out.seen[action] || 0) + 1;
        }
        return out;
    });
    expect(result.mismatches).toEqual([]);
    expect(result.seen.openManagerNotification).toBeGreaterThan(0);
    expect(result.seen.markAllManagerNotificationsRead).toBeGreaterThan(0);
});
