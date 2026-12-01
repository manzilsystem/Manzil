const { test, expect } = require('@playwright/test');
const { loadShell } = require('./helpers');

// XSS canary (audit M4, inventory only): every free-text field the app stores is filled with a hostile
// string, then each screen, report and modal is rendered. Nothing may execute and no injected element
// may appear. Generated documents (receipt, PDF roots) are checked as text for a raw injected tag.
const P = `"><img src=x onerror="window.__xss=(window.__xss||0)+1"><svg onload="window.__xss=99"></svg>'");window.__xss=7;//`;

test('hostile free text never becomes markup or script on any screen', async ({ page }) => {
    test.setTimeout(120000);
    const dialogs = [];
    page.on('dialog', d => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
    await loadShell(page);
    await page.waitForFunction(() => typeof renderAll === 'function' && typeof switchTab === 'function');
    const result = await page.evaluate(async (payload) => {
        window.__xss = 0;
        currentUserRole = 'manager';
        document.body.classList.remove('session-locked', 'modal-open', 'owner-mode');
        document.getElementById('pinLockModal')?.classList.add('hidden');
        document.getElementById('appSplash')?.remove();
        window.confirm = () => true; window.open = () => null; window.toast = () => {};
        const now = new Date();
        const labels = []; for (let i = 3; i >= 0; i--) { const d = new Date(now.getFullYear(), now.getMonth() - i, 1); labels.push(monthsNames[d.getMonth()] + ' ' + d.getFullYear()); }
        state.buildingName = payload; state.managerName = payload; state.managerPhone = payload; state.defaultSubscription = 150;
        state.residents = [0, 1, 2].map(i => ({ id: 'r' + i, name: payload, apartmentNumber: payload, phone: payload, notes: payload, floor: payload,
            monthlyAmount: 150, createdAt: '2026-01-01T00:00:00.000Z', billingStartMonth: '2026-01-01' }));
        state.income = []; let k = 0;
        state.residents.forEach(r => labels.forEach((m, j) => { if (j % 2 === 0) state.income.push({ id: 'i' + (k++), residentId: r.id, month: m, amount: 100, date: '2026-11-0' + (j + 1), paymentMethod: 'cash', purposeCode: 'subscription', notes: payload, receiptNumber: payload, cashAccountCode: 'main' }); }));
        state.income.push({ id: 'io', residentId: 'r0', month: labels[0], amount: 20, date: '2026-11-02', paymentMethod: 'cash', purposeCode: 'other', purposeLabel: payload, notes: payload });
        state.expenses = labels.map((m, j) => ({ id: 'e' + j, month: m, title: payload, amount: 100 + j, category: payload, notes: payload, date: '2026-11-0' + (j + 1), cashAccountCode: 'main', vendor: payload }));
        state.notices = [{ id: 'n1', text: payload, date: '2026-11-02', createdAt: '2026-11-02T10:00:00Z' }];
        state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'waiver', effectiveMonth: '2026-11-01', amount: 50, reason: payload }];
        state.auditLogs = [{ id: 'l1', action: payload, details: payload, createdAt: '2026-11-02T10:00:00Z', actorName: payload }];
        state.ownerNotifications = [{ id: 'on1', title: payload, message: payload, body: payload, createdAt: '2026-11-02T10:00:00Z' }];
        state.managerNotifications = [{ id: 'mn1', title: payload, message: payload, body: payload, createdAt: '2026-11-02T10:00:00Z' }];
        state.cashTransfers = [{ id: 't1', fromAccount: 'main', toAccount: 'development', amount: 10, date: '2026-11-02', note: payload, notes: payload }];
        const errors = [];
        const step = async (name, fn) => { try { await fn(); } catch (e) { errors.push(name + ': ' + String(e.message).slice(0, 80)); } await new Promise(r => setTimeout(r, 60)); };
        const seen = [];
        const scan = (where) => {
            const imgs = document.querySelectorAll('img[src="x"], [onerror], svg[onload], script:not([src])').length;
            const extra = [...document.querySelectorAll('[onclick]')].filter(e => /__xss/.test(e.getAttribute('onclick'))).length;
            if (imgs || extra || window.__xss) seen.push(where + ' img/onerror=' + imgs + ' inlineHandlerBreak=' + extra + ' xss=' + window.__xss);
        };
        await step('renderAll', async () => renderAll()); scan('renderAll');
        for (const t of ['dashboard', 'income', 'expenses', 'cashbox', 'residents', 'reports']) { await step('tab ' + t, async () => { switchTab(t); renderAll(); }); scan('tab ' + t); }
        const gens = ['LandlordReport', 'PeriodReport', 'ExpensesReport', 'AdjustmentsReport', 'ResidentStatement', 'AnnualSummaryReport', 'CashForecastReport', 'CollectionCurveReport', 'CashFlowReport', 'ApartmentsReport', 'PayerBehaviorReport', 'ExpenseVarianceReport', 'PaymentMethodsReport'];
        const sel = document.getElementById('statementResidentSelect'); if (sel && sel.options.length > 1) sel.value = sel.options[1].value;
        for (const g of gens) { await step('gen ' + g, async () => { await window['generate' + g]?.(); }); scan('gen ' + g); }
        const modals = [['openResidentProfile', ['r0']], ['openResidentModal', ['edit', 'r0']], ['openIncomeReceiptModal', ['i0']], ['openIncomeEditModal', ['i0']], ['openExpenseEditModal', ['e0']], ['openAdjustmentModal', ['r1']], ['openSubscriptionRateModal', ['r0']], ['openNewIncomeModal', []], ['openExpenseModal', []], ['openSettingsModal', []]];
        for (const [fn, args] of modals) { await step(fn, async () => { await window[fn]?.(...args); }); scan(fn); }
        await step('managers', async () => renderBuildingManagers([{ user_id: 'u1', full_name: payload, phone: payload, is_primary: true, is_self: true }, { user_id: 'u2', full_name: payload, phone: payload, is_primary: false }])); scan('managers');
        await step('manager notifications', async () => renderManagerNotifications()); scan('manager notifications');
        const payloadTexts = () => [...document.querySelectorAll('body *')].filter(e => e.children.length === 0 && (e.textContent || '').includes('window.__xss')).length;
        const reached = { managers: payloadTexts() };
        const portalHost = document.getElementById('ownerPortal');
        if (portalHost) {
            await step('owner portal', async () => { currentResidentId = 'r0'; currentUserRole = 'owner'; renderOwnerPortal(); renderOwnerNotificationsBell(); renderOwnerNotificationsMenu(); }); scan('owner portal');
            reached.ownerPortal = [...portalHost.querySelectorAll('*')].filter(e => e.children.length === 0 && (e.textContent || '').includes('window.__xss')).length;
            currentUserRole = 'manager';
        }
        const generated = [];
        window.ensurePdfLibrary = async () => {}; window.loadReportPdfFonts = async () => {}; window.renderReportRootToPdfBlob = async (root) => { generated.push(['pdf', root.innerHTML]); return null; };
        for (const n of ['exportLandlordReportPdf', 'exportPeriodReportPdf', 'exportExpensesReportPdf', 'exportAdjustmentsReportPdf', 'exportResidentStatementPdf', 'exportUnitReportPdf', 'exportAnnualSummaryPdf', 'exportCashForecastPdf', 'exportCollectionCurvePdf', 'exportCashFlowPdf', 'exportApartmentsPdf', 'exportPayerBehaviorPdf', 'exportExpenseVariancePdf', 'exportPaymentMethodsPdf']) await step(n, async () => { await window[n]?.(); });
        await step('receipt', async () => { generated.push(['receipt', buildReceiptDocument({ id: 'rc1', payments: state.income.filter(i => i.residentId === 'r0').slice(0, 2) }, state.residents[0], 'manager')]); });
        const rawTag = generated.filter(([, h]) => /<img[^>]*src=x|<svg[^>]*onload=|<script/i.test(String(h))).map(([n]) => n);
        await new Promise(r => setTimeout(r, 300));
        const xssBefore = window.__xss;
        // Positive control: the same detection must fire on a deliberately unsafe insertion.
        const control = document.createElement('div'); control.id = 'xssControl'; control.innerHTML = '<p>' + payload + '</p>'; document.body.appendChild(control);
        const controlHit = document.querySelectorAll('img[src="x"], [onerror], svg[onload]').length > 0;
        control.remove(); window.__xss = 0;
        const ctx = generated.map(([n, h]) => { const m = String(h).match(/.{0,60}(<img[^>]*src=x|<svg[^>]*onload|onerror\s*=\s*"window|<script).{0,80}/i); return [n, m ? m[0] : null]; }).filter(x => x[1]);
        return { reached, seen, errors, rawTag, controlHit, xssBefore, ctx: ctx.slice(0, 4), generated: generated.length };
    }, P);
    expect(dialogs).toEqual([]);
    // Guard against a vacuous pass: the payload must actually have been rendered as text on these surfaces.
    expect(result.reached.managers).toBeGreaterThan(0);
    if (result.reached.ownerPortal !== undefined) expect(result.reached.ownerPortal).toBeGreaterThan(0);
    expect(result.seen).toEqual([]);
    expect(result.controlHit, 'detection must fire on an unsafe control').toBe(true);
    expect(result.rawTag).toEqual([]);
    expect(result.xssBefore).toBe(0);
});
