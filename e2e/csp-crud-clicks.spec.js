const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Stage 2 batch 2 (crud.js): profile buttons, adjustment row buttons, the price-sheet inputs, income
// extra lines and the month checkboxes are built by crud.js. Each must still reach the same function
// with the same argument through the delegated dispatcher. Target functions are replaced by recorders
// for the click-only checks; the element-passing handlers are also checked against the real DOM.
test('crud.js controls dispatch the right action with the right arguments', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.openResidentProfile === 'function' && typeof renderAll === 'function');
    const result = await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        const start = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-01`;
        state.residents = [{ id: `r"1'x`, name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100, phone: '01012345678', billingStartMonth: '2026-01-01', createdAt: `${start}T00:00:00.000Z` }];
        state.income = [];
        state.adjustments = [{ id: `a"1'x`, residentId: `r"1'x`, kind: 'waiver', effectiveMonth: '2026-10-01', amount: 10, reason: 'سبب' }];
        renderAll();
        openResidentProfile(`r"1'x`);
        renderAdjustmentList(state.residents[0]);
        const calls = [];
        const names = ['openResidentIncomeFromProfile', 'editResidentFromProfile', 'openAdjustmentFromProfile', 'openResidentStatementFromProfile', 'openSubscriptionRatesFromProfile', 'sendWhatsAppReminderFromProfile', 'editAdjustment', 'deleteAdjustment', 'updateSubscriptionPriceSheetSummary'];
        for (const name of names) window[name] = (...args) => { calls.push({ name, args }); };
        const out = { mismatches: [], seen: {} };
        for (const el of document.querySelectorAll('#residentProfileModal [data-action], #adjustmentListBody [data-action], #residentProfileModal button[data-action]')) {
            const action = el.getAttribute('data-action');
            if (!names.includes(action)) continue;
            const before = calls.length;
            el.click();
            const got = calls.slice(before);
            if (got.length !== 1 || got[0].name !== action) { out.mismatches.push({ action, got: got.length }); continue; }
            const expected = /Adjustment$/.test(action) && action !== 'openAdjustmentFromProfile' ? `a"1'x` : `r"1'x`;
            if (got[0].args[0] !== expected || got[0].args.length !== 1) out.mismatches.push({ action, args: JSON.stringify(got[0].args) });
            out.seen[action] = (out.seen[action] || 0) + 1;
        }
        // price sheet: an input event on a rendered field reaches the summary updater
        window.openSubscriptionPriceSheet();
        const field = document.querySelector('[data-price-sheet-resident]');
        const b = calls.length;
        if (field) field.dispatchEvent(new Event('input', { bubbles: true }));
        out.priceSheet = Boolean(field) && calls.slice(b).some(c => c.name === 'updateSubscriptionPriceSheetSummary');
        return out;
    });
    expect(result.mismatches).toEqual([]);
    for (const action of ['openResidentIncomeFromProfile', 'editResidentFromProfile', 'openAdjustmentFromProfile', 'openResidentStatementFromProfile', 'openSubscriptionRatesFromProfile', 'sendWhatsAppReminderFromProfile', 'editAdjustment', 'deleteAdjustment']) {
        expect(result.seen[action], action + ' must be rendered and clickable').toBeGreaterThan(0);
    }
    expect(result.priceSheet).toBe(true);
});

test('income extra lines and month checkboxes pass their own element to the handlers', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.openNewIncomeModal === 'function' && typeof renderAll === 'function');
    const result = await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        state.residents = [{ id: 'r1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100, billingStartMonth: '2026-01-01', createdAt: '2026-01-01T00:00:00.000Z' }];
        state.income = [];
        renderAll();
        openNewIncomeModal();
        document.getElementById('incomeResident').value = 'r1';
        document.getElementById('incomeResident').dispatchEvent(new Event('change', { bubbles: true }));
        const seen = {};
        const spy = (name, fn) => { const orig = window[name]; window[name] = function (...a) { seen[name] = a[0] instanceof Element ? a[0].tagName : typeof a[0]; return orig.apply(this, a); }; };
        spy('removeIncomeLine'); spy('handleIncomeLinePurposeChange'); spy('handleIncomeMonthToggle');
        addIncomeLine();
        const line = document.querySelector('#incomeExtraLines [data-income-line]');
        line.querySelector('.income-line-purpose').dispatchEvent(new Event('change', { bubbles: true }));
        const box = document.querySelector('#incomeMonthsGrid input[data-income-month]:not([disabled])');
        if (box) { box.checked = !box.checked; box.dispatchEvent(new Event('change', { bubbles: true })); }
        const before = document.querySelectorAll('#incomeExtraLines [data-income-line]').length;
        line.querySelector('button[data-action="removeIncomeLine"]').click();
        return { seen, before, after: document.querySelectorAll('#incomeExtraLines [data-income-line]').length, hadBox: Boolean(box) };
    });
    expect(result.seen.handleIncomeLinePurposeChange).toBe('SELECT');
    expect(result.seen.removeIncomeLine).toBe('BUTTON');
    expect(result.hadBox).toBe(true);
    expect(result.seen.handleIncomeMonthToggle).toBe('INPUT');
    expect(result.after).toBe(result.before - 1);
});
