const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// Stage 2 batch 2 (render.js): the buttons render.js builds carry data-action attributes and must reach
// the same functions with the same arguments the old inline onclick handlers did. Each click is a real
// DOM click routed by the delegated dispatcher; the window functions are replaced by recorders so no
// modal opens and nothing is deleted.
test('render.js buttons dispatch the right action with the right arguments', async ({ page }) => {
    await loadShell(page);
    await page.waitForFunction(() => typeof window.renderAll === 'function' && typeof renderIncomeTable === 'function');
    const result = await page.evaluate(() => {
        window.currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal').classList.add('hidden');
        const now = new Date();
        const month = `${monthsNames[now.getMonth()]} ${now.getFullYear()}`;
        const start = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
        state.buildingName = 'عمارة الاختبار';
        state.cashAccountBalances = { main: 1200, development: 300, emergency: 50 };
        state.residents = Array.from({ length: 40 }, (_, i) => ({ id: `r"${i}'x`, name: `ساكن ${i}`, apartmentNumber: String(i + 1), monthlyAmount: 100, billingStartMonth: start, createdAt: `${start}T00:00:00.000Z` }));
        state.income = state.residents.slice(0, 20).map((r, i) => ({ id: `i${i}`, residentId: r.id, month, amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: new Date().toISOString() }));
        state.expenses = Array.from({ length: 20 }, (_, i) => ({ id: `e${i}`, month, title: `بند ${i}`, amount: 10, category: 'نظافة', cashAccountCode: 'main', date: new Date().toISOString() }));
        state.notices = [{ id: 'n"1', text: 'إعلان', date: new Date().toISOString() }];
        state.auditLogs = Array.from({ length: 120 }, (_, i) => ({ id: `a${i}`, action: 'عملية', details: `d${i}`, date: new Date().toISOString() }));
        renderAll();
        const calls = [];
        const names = ['clearResidentFilters', 'deleteExpense', 'deleteIncome', 'deleteNotice', 'deleteResident', 'editResident', 'openApartmentSheet', 'openResidentSuspendModal', 'openExpenseEditModal', 'openIncomeEditModal', 'openIncomeReceiptModal', 'openNewIncomeModal', 'openResidentProfile', 'quickPayResident', 'renderAuditLog', 'renderExpenseTable', 'renderIncomeTable', 'renderResidentsGrid', 'sendIncomeReceiptOnWhatsApp', 'sendWhatsAppReminder', 'setResidentStatusFilter', 'toggleResidentFloor'];
        for (const name of names) window[name] = (...args) => { calls.push({ name, args }); };
        const out = { clicks: 0, mismatches: [], seen: {} };
        const ids = new Set([...state.residents, ...state.income, ...state.expenses, ...state.notices].map(x => x.id));
        for (const sel of ['#residentsGrid', '#incomeCardsList', '#expenseCardsList', '#noticeBoardContent', '#auditLogContainer']) {
            const root = document.querySelector(sel);
            for (const el of root.querySelectorAll('[data-action]')) {
                const before = calls.length;
                el.click();
                out.clicks++;
                const action = el.getAttribute('data-action');
                const got = calls.slice(before);
                if (got.length !== 1 || got[0].name !== action) { out.mismatches.push({ sel, action, got: got.length }); continue; }
                const arg = got[0].args[0];
                // Most buttons pass a record id. The building map's floor and filter controls pass
                // a floor key or a status key instead, which is still a real argument.
                const mapKey = action === 'toggleResidentFloor' || action === 'setResidentStatusFilter';
                const ok = (arg && typeof arg === 'object' && arg.more === true && /^render/.test(action))
                    || (typeof arg === 'string' && (ids.has(arg) || mapKey));
                if (!ok) out.mismatches.push({ sel, action, arg: JSON.stringify(arg) });
                out.seen[action] = (out.seen[action] || 0) + 1;
            }
        }
        return out;
    });
    expect(result.mismatches).toEqual([]);
    // The grid now holds tiles and floor bands; the apartment's own actions (file, edit,
    // delete) live inside its sheet and file, covered by the profile specs.
    for (const action of ['openApartmentSheet', 'toggleResidentFloor', 'openIncomeReceiptModal', 'openIncomeEditModal', 'deleteIncome', 'sendIncomeReceiptOnWhatsApp', 'openExpenseEditModal', 'deleteExpense', 'deleteNotice', 'renderIncomeTable', 'renderExpenseTable', 'renderAuditLog']) {
        expect(result.seen[action], action + ' must be rendered and clickable').toBeGreaterThan(0);
    }
});
