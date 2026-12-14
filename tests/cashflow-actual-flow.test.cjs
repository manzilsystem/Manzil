// بلوك «التدفق النقدي الفعلي بالتاريخ»: الحركة بتاريخ الدفع مع رصيد جاري،
// والفرق عن أساس شهر الاستحقاق لازم يبقى معروض صريح ومحسوب، مش مخفي.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const sources = [
    'js/state.js', 'js/reports/core/shared.js', 'js/reports/extended/reports-extended.js'
].map(read);

const sandbox = {
    Date,
    console,
    setTimeout: () => {},
    document: {
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: () => {},
        createElement: () => ({ style: {}, classList: { add: () => {} }, setAttribute: () => {}, appendChild: () => {} }),
        body: { classList: { add: () => {}, remove: () => {}, toggle: () => {} } },
        head: { appendChild: () => {} },
        documentElement: { style: { setProperty: () => {} }, setAttribute: () => {}, dir: 'rtl', lang: 'ar' }
    },
    window: {},
    localStorage: { getItem: () => null, setItem: () => {} },
    CASH_ACCOUNTS: {
        main: { label: 'الخزنة الرئيسية' },
        development: { label: 'صندوق التطوير' },
        emergency: { label: 'صندوق الطوارئ' }
    },
    getCashAccountLabel: code => ({
        main: 'الخزنة الرئيسية', development: 'صندوق التطوير', emergency: 'صندوق الطوارئ'
    }[code || 'main']),
    getIncomePurposeLabel: code => ({ subscription: 'اشتراك شهري', development: 'تطوير', other: 'أخرى' }[code] || 'أخرى'),
    getIncomePaymentMethodLabel: () => 'نقدًا',
    formatApartmentLabel: value => `شقة ${String(value ?? '').trim()}`
};

const api = vm.runInNewContext(
    `${sources.join('\n')}\n({ state, buildCashFlowReport, renderCashFlowHtml })`,
    sandbox,
    { filename: 'cashflow-actual-flow.js' }
);

function seed() {
    const state = api.state;
    state.buildingName = 'عمارة النور';
    state.managerName = 'المدير';
    state.startingBalance = 0;
    state.residents = [
        { id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }
    ];
    state.income = [
        { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-01-05' },
        // دُفع في مارس لكن شهر استحقاقه فبراير: الأساسين مختلفين هنا
        { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 250, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-03-02' }
    ];
    state.expenses = [
        { id: 'e1', month: 'يناير 2024', title: 'كهرباء', amount: 40, category: 'مرافق', cashAccountCode: 'main', date: '2024-01-20' }
    ];
    state.cashTransfers = [
        { id: 't1', fromAccountCode: 'main', toAccountCode: 'development', amount: 60, transferredAt: '2024-02-10T09:00:00.000Z' }
    ];
}

test('actual cash flow: opening + in − out = closing, and the balance runs in date order', () => {
    seed();
    const report = api.buildCashFlowReport('يناير 2024', 'مارس 2024');
    const flow = report.actualFlow;
    assert.ok(flow, 'the block exists');
    assert.equal(flow.rows.length, 5, 'two payments, one expense, and the transfer shows as an out and an in');
    const dates = flow.rows.map(row => row.sortKey);
    assert.deepEqual(dates, dates.slice().sort((a, b) => a - b), 'rows are in date order');
    assert.equal(flow.inCents, 41000, '350 income + the 60 that arrived in the development fund');
    assert.equal(flow.outCents, 10000, '40 expense + the 60 that left the main fund');
    assert.equal(flow.closingCents, flow.openingCents + flow.inCents - flow.outCents);
    assert.equal(flow.rows[flow.rows.length - 1].balanceCents, flow.closingCents, 'the last running balance is the closing balance');
    assert.equal(flow.undatedCount, 0);
});

test('actual cash flow: a payment paid in another month moves the running balance, and the difference from the due-month basis is declared', () => {
    seed();
    const january = api.buildCashFlowReport('يناير 2024', 'يناير 2024');
    // بالتاريخ: 100 دخل − 40 مصروف = 60. بشهر الاستحقاق نفس النتيجة لأن مفيش حركة تاريخها بره يناير.
    assert.equal(january.actualFlow.closingCents, 6000);
    assert.equal(january.actualFlowDifferenceCents, 0, 'same movements in January on both bases');

    const february = api.buildCashFlowReport('فبراير 2024', 'فبراير 2024');
    // بشهر الاستحقاق: 250 تحصيل − 0 مصروف + 0 تحويل = 250 (+60 رصيد مرحّل من يناير).
    assert.equal(february.fundFlowTotals.closingCents, 31000);
    // بالتاريخ: 0 تحصيل − 0 مصروف − 60 تحويل صادر + 60 تحويل وارد = 0، ومعاه 60 رصيد مرحّل من يناير.
    assert.equal(february.actualFlow.closingCents, 6000);
    assert.equal(february.actualFlowDifferenceCents, 6000 - 31000, 'the gap between the two bases is stated, not hidden');
});

test('actual cash flow: the rendered block prints its own basis and the difference line', () => {
    seed();
    const report = api.buildCashFlowReport('فبراير 2024', 'فبراير 2024');
    const html = api.renderCashFlowHtml(report);
    assert.ok(html.includes('التدفق النقدي الفعلي بالتاريخ'), 'block title');
    assert.ok(html.includes('الرصيد الجاري'), 'running balance column');
    // الأساس بيتطبع تحت عنوان البلوك نفسه، مش في الملاحظات.
    assert.ok(html.includes('class="report-block-basis"'), 'each block declares its own basis on the face');
    // الفرق وسببه على الوش: البلوك ظاهر، وبيسمّي الحركة اللي عملت الفرق.
    assert.ok(html.includes('class="report-diff"'), 'the difference is on the face of the report');
    assert.ok(html.includes('مستحقة داخل الفترة أو قبلها وتاريخها بعد نهاية الفترة'), 'the cause is named');
    assert.ok(!html.includes('report-diff-gap'), 'the movement-by-movement bridge reconciles, so no gap line');
    assert.equal(report.actualFlowBridge.residualCents, 0, 'the bridge closes exactly');
});
