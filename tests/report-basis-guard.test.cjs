const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';

// Guard: every report is either cash-based (its income and expense totals must equal the master cash report
// for the same period) or explicitly non-cash with a one-line reason. A new report with no decision fails here.
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const sources = [
    'js/state.js', 'js/reports.js', 'js/reports/extended/reports-extended.js', 'js/reports/extended/reports-insights.js',
    'js/reports/extended/reports-annual-summary.js', 'js/reports/extended/reports-cashbox-forecast.js'
].map(read);

function domStub() {
    return {
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: () => {},
        createElement: () => ({ style: {}, classList: { add: () => {} }, setAttribute: () => {}, appendChild: () => {} }),
        body: { classList: { add: () => {}, remove: () => {}, toggle: () => {} } },
        head: { appendChild: () => {} },
        documentElement: { style: { setProperty: () => {} }, setAttribute: () => {}, dir: 'rtl', lang: 'ar' }
    };
}

function load() {
    const sandbox = {
        Date,
        console,
        setTimeout: () => {},
        document: domStub(),
        window: {},
        localStorage: { getItem: () => null, setItem: () => {} },
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        HTMLSelectElement: class HTMLSelectElement {},
        requireManager: () => true,
        CASH_ACCOUNTS: {
            main: { label: 'الخزنة الرئيسية' },
            development: { label: 'صندوق التطوير' },
            emergency: { label: 'صندوق الطوارئ' }
        },
        getCashAccountLabel: code => ({
            main: 'الخزنة الرئيسية', development: 'صندوق التطوير', emergency: 'صندوق الطوارئ'
        }[code || 'main']),
        getIncomePurposeLabel: code => ({
            subscription: 'اشتراك شهري', development: 'تطوير', emergency: 'طوارئ', settlement: 'تسوية', other: 'أخرى'
        }[code] || 'أخرى'),
        getIncomePaymentMethodLabel: method => ({ cash: 'نقدًا', wallet: 'محفظة إلكترونية' }[method] || 'غير محدد'),
        formatApartmentLabel: value => `شقة ${String(value ?? '').trim()}`
    };
    return vm.runInNewContext(
        `${sources.join('\n')}\n({
            state, REPORT_BASIS, clearReportModelCache,
            buildCashFlowReport, buildPeriodReport, buildLandlordReportModel, buildExpensesReport,
            buildPaymentMethodsReport, buildExpenseVarianceReport, buildCashboxForecastReport, buildAnnualSummaryReport
        })`,
        sandbox,
        { filename: 'report-basis-guard.js' }
    );
}

function seed(state) {
    state.buildingName = 'عمارة النور';
    state.managerName = 'المدير';
    state.defaultSubscription = 0;
    state.subscriptionDueDay = 1;
    state.subscriptionGraceDays = 0;
    state.cashAccountBalances = { main: 1000, development: 500, emergency: 0 };
    state.residents = [
        { id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' },
        { id: 'r2', name: 'سارة', apartmentNumber: '5', monthlyAmount: 200, createdAt: '2024-01-01T00:00:00.000Z' }
    ];
    state.income = [
        { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', cashAccountCode: 'main', date: '2024-01-05' },
        { id: 'i2', residentId: 'r2', month: 'يناير 2024', amount: 200, purposeCode: 'subscription', paymentMethod: 'wallet', cashAccountCode: 'main', date: '2024-01-06' },
        // development and other payments, paid into another cashbox
        { id: 'i3', residentId: 'r1', month: 'فبراير 2024', amount: 300, purposeCode: 'development', paymentMethod: 'cash', cashAccountCode: 'development', date: '2024-02-05' },
        { id: 'i4', residentId: 'r1', month: 'فبراير 2024', amount: 40, purposeCode: 'other', paymentMethod: 'cash', cashAccountCode: 'main', date: '2024-02-05' },
        { id: 'i5', residentId: 'r2', month: 'فبراير 2024', amount: 200, purposeCode: 'subscription', paymentMethod: 'cash', cashAccountCode: 'main', date: '2024-02-06' },
        // paid in March but for February: stays in February in every due-month report
        { id: 'i6', residentId: 'r1', month: 'فبراير 2024', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', cashAccountCode: 'main', date: '2024-03-02' },
        { id: 'i7', residentId: 'r1', month: 'مارس 2024', amount: -20, purposeCode: 'subscription', paymentMethod: 'cash', cashAccountCode: 'main', date: '2024-03-03' }
    ];
    state.expenses = [
        { id: 'e1', month: 'يناير 2024', title: 'كهرباء', amount: 30, category: 'مرافق', cashAccountCode: 'main' },
        { id: 'e2', month: 'فبراير 2024', title: 'دهان', amount: 70, category: 'صيانة', cashAccountCode: 'development' },
        { id: 'e3', month: 'فبراير 2024', title: 'حارس', amount: 50, category: 'رواتب', cashAccountCode: 'main' },
        { id: 'e4', month: 'مارس 2024', title: 'مياه', amount: 10, category: 'مرافق', cashAccountCode: 'emergency' }
    ];
    state.adjustments = [];
}

// How each cash report exposes its income and expense totals for a whole month range (null = that side is not shown).
const CASH_READERS = {
    cashflow: (api, from, to) => { const r = api.buildCashFlowReport(from, to); return { income: r.totals.incomeCents, expense: r.totals.expenseCents }; },
    period: (api, from, to) => { const r = api.buildPeriodReport(from, to); return { income: r.totals.totalIncomeCents, expense: r.totals.expenseCents }; },
    landlord: (api, from) => { const r = api.buildLandlordReportModel(from); return { income: r.totalIncCents, expense: r.totalExpCents }; },
    expenses: (api, from, to) => ({ income: null, expense: api.buildExpensesReport(from, to).totals.expenseCents }),
    paymentMethods: (api, from, to) => ({ income: api.buildPaymentMethodsReport(from, to).totals.cents, expense: null }),
    expenseVariance: (api, from) => ({ income: null, expense: api.buildExpenseVarianceReport(from).totals.currentCents })
};
const SINGLE_MONTH_ONLY = new Set(['landlord', 'expenseVariance']);
const RANGE = ['يناير 2024', 'فبراير 2024', 'مارس 2024'];

test('every report tab is classified as cash, cash-by-date or non-cash with a reason', () => {
    const api = load();
    const html = read('src/partials/main-tabs.html');
    const tabs = [...new Set([...html.matchAll(/data-report-nav="([A-Za-z]+)"/g)].map(match => match[1]))].sort();
    assert.ok(tabs.length >= 16, 'report tabs found in the page');
    assert.deepEqual(Object.keys(api.REPORT_BASIS).sort(), tabs, 'REPORT_BASIS lists exactly the report tabs');
    for (const [key, entry] of Object.entries(api.REPORT_BASIS)) {
        assert.ok(['cash', 'cash-date', 'non-cash'].includes(entry.kind), key + ' has a kind');
        if (entry.kind === 'non-cash') assert.ok(String(entry.reason || '').trim().length > 10, key + ' says why it is not cash');
        if (entry.kind === 'cash') assert.ok(CASH_READERS[key], key + ' is cash, so this test must read its totals');
        if (entry.kind !== 'cash') assert.equal(CASH_READERS[key], undefined, key + ' is not compared with the master');
    }
});

test('every report that has a header states its basis on its face', () => {
    const api = load();
    const all = sources.concat(read('js/render.js'), read('js/monthly-close.js'), read('js/reports/extended/reports-collection-curve.js')).join('\n');
    for (const [key, entry] of Object.entries(api.REPORT_BASIS)) {
        if (!entry.note) continue;
        assert.ok(all.includes("reportBasisNote('" + key + "')"), key + ' header reads its basis note');
    }
});

test('cash reports: income and expense totals equal the master report for the same period, no filters', () => {
    const api = load();
    seed(api.state);
    api.clearReportModelCache();
    const [from, to] = [RANGE[0], RANGE[2]];
    const master = api.buildCashFlowReport(from, to);
    // 100+200+300+40+200+100-20 and 30+70+50+10: every payment type, every cashbox, negatives included.
    assert.equal(master.totals.incomeCents, 92000);
    assert.equal(master.totals.expenseCents, 16000);
    for (const [key, entry] of Object.entries(api.REPORT_BASIS)) {
        if (entry.kind !== 'cash') continue;
        const months = SINGLE_MONTH_ONLY.has(key) ? RANGE : [null];
        let income = 0;
        let expense = 0;
        let hasIncome = false;
        let hasExpense = false;
        for (const month of months) {
            const read = CASH_READERS[key](api, month || from, month || to);
            if (read.income !== null) { income += read.income; hasIncome = true; }
            if (read.expense !== null) { expense += read.expense; hasExpense = true; }
        }
        if (hasIncome) assert.equal(income, master.totals.incomeCents, key + ' income equals the master');
        if (hasExpense) assert.equal(expense, master.totals.expenseCents, key + ' expenses equal the master');
        assert.ok(hasIncome || hasExpense, key + ' exposes at least one cash total');
    }
});

test('cash forecast: a development or emergency expense never reduces the main cashbox forecast', () => {
    const api = load();
    seed(api.state);
    api.clearReportModelCache();
    // Six closed months before April 2024 are Oct 2023 to Mar 2024; only e1 (30) and e3 (50) are main-cashbox expenses.
    const forecast = api.buildCashboxForecastReport(3, new Date('2024-04-10T12:00:00'));
    assert.equal(forecast.avgExpenseCents, Math.round((3000 + 5000) / 6));
    api.state.expenses.push({ id: 'e9', month: 'مارس 2024', title: 'تطوير', amount: 600, category: 'تطوير', cashAccountCode: 'development' });
    const again = api.buildCashboxForecastReport(3, new Date('2024-04-10T12:00:00'));
    assert.equal(again.avgExpenseCents, forecast.avgExpenseCents, 'a development-fund expense changes nothing');
    api.state.expenses.push({ id: 'e10', month: 'مارس 2024', title: 'كهرباء', amount: 60, category: 'مرافق' });
    const withMain = api.buildCashboxForecastReport(3, new Date('2024-04-10T12:00:00'));
    assert.equal(withMain.avgExpenseCents, Math.round((3000 + 5000 + 6000) / 6), 'an expense with no fund is a main-cashbox expense');
});

test('annual summary numbers are unchanged: only its labels say it is subscriptions minus expenses', () => {
    const api = load();
    seed(api.state);
    api.clearReportModelCache();
    const report = api.buildAnnualSummaryReport('2024', new Date('2024-04-10T12:00:00'));
    const feb = report.rows.find(row => row.key === '2024-02-01');
    // Subscriptions paid in February (200 + 100) minus all February expenses (70 + 50); the 300 development payment is not in it.
    assert.equal(feb.paidCents, 30000);
    assert.equal(feb.expenseCents, 12000);
    assert.equal(feb.netCents, 18000);
    const master = api.buildCashFlowReport('فبراير 2024', 'فبراير 2024');
    assert.equal(master.totals.netCents, 64000 - 12000, 'master net counts every payment type (640 income in February)');
});
