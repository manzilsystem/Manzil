const assert = require('node:assert/strict');
function __readReportsBundle() {
    const fsMod = require('fs');
    const pathMod = require('path');
    return ['js/reports/core/shared.js', 'js/reports.js']
        .map(file => fsMod.readFileSync(pathMod.join(__dirname, '..', file), 'utf8'))
        .join('\n');
}
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const root = path.join(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const reportsSource = __readReportsBundle();
const fixedNow = new Date('2024-05-15T12:00:00.000Z');

class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow.getTime(); }
}

// The report screens, the dashboard cards, the assistant and the resident
// statement must all agree on what a resident owes (audit F10). They reach the
// number by two routes: calculateCumulativeDebt / buildArrearsReport, and the
// statement totals. This pins them together so a change to one route cannot
// silently drift from the other.
function load() {
    const stubs = `
        function getCashAccountLabel(code) { return ({ main: 'الصندوق الرئيسي', development: 'التطوير', emergency: 'الطوارئ' })[code] || code || ''; }
        function getIncomePurposeLabel(purpose) { return purpose === 'development' ? 'تطوير' : 'اشتراك شهري'; }
    `;
    return vm.runInNewContext(
        `${stubs}\n${stateSource}\n${reportsSource}\n({ state, calculateCumulativeDebt, buildArrearsReport, buildResidentStatement, clearReportModelCache })`,
        { Date: FixedDate },
        { filename: 'js/reports.js' }
    );
}

function resident(id, apartmentNumber, monthlyAmount = 100) {
    return {
        id, name: `Resident ${apartmentNumber}`, apartmentNumber,
        createdAt: '2024-01-01T00:00:00.000Z',
        monthlyAmount,
        subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount }]
    };
}

function payment(id, residentId, month, amount, date) {
    return { id, residentId, month, amount, date, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash' };
}

function seed(app) {
    // The app clears the report cache on every data change (js/state.js); the test
    // mutates state directly, so it has to do the same.
    app.clearReportModelCache();
    app.state.residents = [resident('r1', '1'), resident('r2', '2', 150)];
    app.state.expenses = [];
    app.state.adjustments = [];
}

function totalsOf(app, residentId) {
    const debt = app.calculateCumulativeDebt(residentId);
    const report = app.buildArrearsReport({ residentId });
    const statement = app.buildResidentStatement(residentId, '');
    return {
        debt: Math.round(debt.totalDebt * 100),
        report: Math.round(report.totalDebt * 100),
        statement: statement.totals.remainingCents,
        paid: statement.totals.paidCents,
        due: statement.totals.dueCents
    };
}

test('arrears screens and the resident statement agree on what is still owed', () => {
    const app = load();
    seed(app);
    app.state.income = [payment('i1', 'r1', 'يناير 2024', 100, '2024-01-05T00:00:00.000Z')];
    const totals = totalsOf(app, 'r1');
    assert.equal(totals.debt, totals.statement);
    assert.equal(totals.report, totals.statement);
    assert.equal(totals.due - totals.paid, totals.statement);
});

test('a partial payment leaves the same remainder in the report and the statement', () => {
    const app = load();
    seed(app);
    app.state.income = [payment('i1', 'r1', 'يناير 2024', 40, '2024-01-05T00:00:00.000Z')];
    const totals = totalsOf(app, 'r1');
    assert.equal(totals.debt, totals.statement);
    assert.equal(totals.report, totals.statement);
    assert.ok(totals.statement > 0);
});

test('a waiver adjustment lowers both routes by the same amount', () => {
    const app = load();
    seed(app);
    app.state.income = [payment('i1', 'r1', 'يناير 2024', 100, '2024-01-05T00:00:00.000Z')];
    const before = totalsOf(app, 'r1').statement;
    app.state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'waiver', amount: 50, effectiveMonth: '2024-02-01', reason: 'إعفاء' }];
    app.clearReportModelCache();
    const after = totalsOf(app, 'r1');
    assert.equal(after.debt, after.statement);
    assert.equal(after.report, after.statement);
    assert.equal(before - after.statement, 5000);
});

test('a resident who paid everything owes nothing on either route', () => {
    const app = load();
    seed(app);
    app.state.income = [
        payment('i1', 'r1', 'يناير 2024', 100, '2024-01-05T00:00:00.000Z'),
        payment('i2', 'r1', 'فبراير 2024', 100, '2024-02-05T00:00:00.000Z'),
        payment('i3', 'r1', 'مارس 2024', 100, '2024-03-05T00:00:00.000Z'),
        payment('i4', 'r1', 'أبريل 2024', 100, '2024-04-05T00:00:00.000Z'),
        payment('i5', 'r1', 'مايو 2024', 100, '2024-05-05T00:00:00.000Z')
    ];
    const totals = totalsOf(app, 'r1');
    assert.equal(totals.statement, 0);
    assert.equal(totals.debt, 0);
    assert.equal(totals.report, 0);
});
