const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const sources = [
    'js/state.js',
    'js/reports/core/shared.js',
    'js/reports.js',
    'js/reports/extended/reports-extended.js',
    'js/reports/extended/reports-annual-summary.js',
    'js/reports/extended/reports-collection-curve.js'
].map(read).join('\n');
const fixedNow = new Date('2024-05-15T12:00:00.000Z');

class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow.getTime(); }
}

// A suspended month («معلّقة») owes nothing. But when a payment is already recorded on that month the
// money must stay bound to it: the state layer keeps the month's charge, and every report has to agree.
// Before this test, the period report kept the month while the annual summary, the apartments report and
// the collection curve dropped it, so one payment appeared on one screen and vanished from another.
function load() {
    const stubs = `
        function getCashAccountLabel(code) { return ({ main: 'الصندوق الرئيسي', development: 'التطوير', emergency: 'الطوارئ' })[code] || code || ''; }
        function getIncomePurposeLabel(purpose) { return purpose === 'development' ? 'تطوير' : 'اشتراك شهري'; }
        function toast() {}
    `;
    return vm.runInNewContext(
        `${stubs}\n${sources}\n({ state, clearReportModelCache, buildPeriodReport, buildAnnualSummaryReport,
            buildApartmentPerformanceReport, buildCollectionCurveReport })`,
        { Date: FixedDate, console },
        { filename: 'js/reports.js' }
    );
}

function resident(id, apartmentNumber, monthlyAmount, billingStatus) {
    return {
        id, name: `Resident ${apartmentNumber}`, apartmentNumber,
        createdAt: '2024-01-01T00:00:00.000Z',
        monthlyAmount,
        subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount }],
        ...(billingStatus ? { billingStatus } : {})
    };
}

function payment(id, residentId, month, amount, date) {
    return { id, residentId, month, amount, date, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash' };
}

const MARCH = 'مارس 2024';

function seed(app, residents, income) {
    app.state.residents = residents;
    app.state.income = income;
    app.state.expenses = [];
    app.state.adjustments = [];
    app.clearReportModelCache();
}

function figures(app) {
    const period = app.buildPeriodReport(MARCH, MARCH);
    const annual = app.buildAnnualSummaryReport('2024');
    const apartments = app.buildApartmentPerformanceReport(MARCH, MARCH);
    const curve = app.buildCollectionCurveReport(MARCH, MARCH);
    const annualRow = annual.rows.find(row => row.label === MARCH);
    return {
        periodExpected: period.months[0].expectedCents,
        periodCollected: period.months[0].collectedCents,
        periodOutstanding: period.months[0].outstandingCents,
        annualDue: annualRow.dueCents,
        annualPaid: annualRow.paidCents,
        annualOutstanding: annualRow.outstandingCents,
        apartmentsDue: apartments.totals.dueCents,
        apartmentsPaid: apartments.totals.paidCents,
        apartmentsRemaining: apartments.totals.remainingCents,
        curveDue: curve.totals.dueCents,
        curveOutstanding: curve.totals.outstandingCents
    };
}

const SUSPENDED = { status: 'suspended', sinceMonth: '2024-03-01', reviewMonth: '2024-05-01', reason: 'vacant', note: '' };

test('a payment already recorded on a suspended month shows in every report', () => {
    const app = load();
    seed(app, [resident('r1', '1', 100, SUSPENDED)], [payment('i1', 'r1', MARCH, 100, '2024-03-06T00:00:00.000Z')]);
    const f = figures(app);
    assert.equal(f.periodCollected, 10000);
    assert.equal(f.periodExpected, 10000);
    assert.equal(f.periodOutstanding, 0);
    assert.equal(f.annualPaid, f.periodCollected);
    assert.equal(f.annualDue, f.periodExpected);
    assert.equal(f.annualOutstanding, f.periodOutstanding);
    assert.equal(f.apartmentsPaid, f.periodCollected);
    assert.equal(f.apartmentsDue, f.periodExpected);
    assert.equal(f.apartmentsRemaining, f.periodOutstanding);
    assert.equal(f.curveDue, f.periodExpected);
    assert.equal(f.curveOutstanding, f.periodOutstanding);
});

test('a suspended month with no payment stays free in every report', () => {
    const app = load();
    seed(app, [resident('r1', '1', 100, SUSPENDED)], []);
    const f = figures(app);
    assert.deepEqual(
        [f.periodExpected, f.periodCollected, f.annualDue, f.annualPaid, f.apartmentsDue, f.curveDue],
        [0, 0, 0, 0, 0, 0]
    );
});

test('a paid suspended month and a paid active month are counted the same way', () => {
    const app = load();
    seed(app, [resident('r1', '1', 100), resident('r2', '2', 100, SUSPENDED)], [
        payment('i1', 'r1', MARCH, 100, '2024-03-06T00:00:00.000Z'),
        payment('i2', 'r2', MARCH, 100, '2024-03-07T00:00:00.000Z')
    ]);
    const f = figures(app);
    assert.equal(f.periodCollected, 20000);
    assert.equal(f.annualPaid, 20000);
    assert.equal(f.apartmentsPaid, 20000);
    assert.equal(f.periodOutstanding, 0);
    assert.equal(f.annualOutstanding, 0);
});

test('the month after a suspended window is billed again', () => {
    const app = load();
    seed(app, [resident('r1', '1', 100, SUSPENDED)], []);
    app.clearReportModelCache();
    const may = app.buildPeriodReport('مايو 2024', 'مايو 2024');
    assert.equal(may.months[0].expectedCents, 10000);
});
