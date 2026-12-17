const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// الأرقام هنا محسوبة من الدوال نفسها: نسبة التحصيل، وتفكيك «المسدد» لنقدي ورصيد سابق، والخصم.
// القاعدة اللي بيحرسها الملف: شقة دفعت زيادة ما بتغطيش عجز شقة تانية، والرصيد السابق ما بيتحسبش كاش.

process.env.TZ = 'UTC';
const stateSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');
const fixedNow = new Date('2024-05-15T12:00:00.000Z');
class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow.getTime(); }
}

function load() {
    return vm.runInNewContext(
        `${stateSource}\n({ state, getCollectionStatsForMonths, getMonthCollectionStats, getMonthlyDueAmountForMonth, getMonthOutstanding, getMonthlyDuePaidAmount, getMonthlyCashPaidAmount })`,
        {
            Date: FixedDate,
            console,
            document: {
                getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
                addEventListener: () => {},
                createElement: () => ({ style: {}, classList: { add: () => {} }, setAttribute: () => {}, appendChild: () => {} }),
                body: { classList: { add: () => {}, remove: () => {}, toggle: () => {} } },
                head: { appendChild: () => {} },
                documentElement: { style: { setProperty: () => {} }, setAttribute: () => {}, dir: 'rtl', lang: 'ar' }
            },
            window: {},
            localStorage: { getItem: () => null, setItem: () => {} },
            sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
            HTMLSelectElement: class HTMLSelectElement {},
            getCashAccountLabel: () => 'الخزنة',
            requireManager: () => true
        },
        { filename: 'collection-rate-and-cash-split.js' }
    );
}

function resident(id, apartmentNumber, amount) {
    return {
        id, name: 'ساكن ' + apartmentNumber, apartmentNumber, monthlyAmount: amount,
        createdAt: '2024-01-01T00:00:00.000Z',
        subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: amount }]
    };
}

function payment(id, residentId, month, amount) {
    return { id, residentId, month, amount, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-01-05', paymentMethod: 'cash' };
}

test('collection rate counts each apartment at min(paid, due) so one overpayment cannot lift another shortfall', () => {
    const app = load();
    app.state.residents = [resident('r1', '1', 150), resident('r2', '2', 150), resident('r3', '3', 150)];
    app.state.income = [payment('i1', 'r1', 'يناير 2024', 300), payment('i3', 'r3', 'يناير 2024', 150)];
    app.state.expenses = [];
    app.state.adjustments = [];

    const stats = app.getCollectionStatsForMonths(['يناير 2024']);
    assert.equal(stats.dueCents, 45000, 'three flats at 150 owe 450');
    assert.equal(stats.paidCents, 45000, 'cash received is 300 + 150');
    assert.equal(stats.countedCents, 30000, 'the 300 counts as 150 only: min(paid, due) per apartment');
    assert.equal(stats.rate, 67, '300 of 450 is 67%, not 100%');
    assert.equal(stats.outstandingCents, 15000, 'the flat that paid nothing still owes 150');
    assert.equal(stats.paidUnits, 2);
    assert.equal(stats.unpaidUnits, 1);
});

test('a single overpaying apartment never reaches a 100% rate while another flat owes money', () => {
    const app = load();
    app.state.residents = [resident('r1', '1', 150), resident('r2', '2', 150)];
    app.state.income = [payment('i1', 'r1', 'يناير 2024', 1500)];
    app.state.expenses = [];
    app.state.adjustments = [];

    const stats = app.getMonthCollectionStats('يناير 2024');
    assert.equal(stats.paidCents, 150000);
    assert.equal(stats.countedCents, 15000, 'only the first 150 of the 1500 counts toward the rate');
    assert.equal(stats.rate, 50);
    assert.equal(stats.outstandingCents, 15000);
});

test('prior balance is settled money but never cash: cashCents and priorBalanceCents carry their own figures', () => {
    const app = load();
    app.state.residents = [resident('r1', '1', 200)];
    app.state.income = [payment('i1', 'r1', 'يناير 2024', 60)];
    app.state.expenses = [];
    app.state.adjustments = [{
        id: 'pb1', residentId: 'r1', effectiveMonth: '2024-01-01', kind: 'prior_balance',
        amount: 140, reason: 'رصيد قبل التطبيق'
    }];

    const stats = app.getCollectionStatsForMonths(['يناير 2024']);
    assert.equal(stats.paidCents, 20000, 'the month is fully paid: 60 cash + 140 prior balance');
    assert.equal(stats.cashCents, 6000, 'only the 60 that actually entered the cashbox is cash');
    assert.equal(stats.priorBalanceCents, 14000, 'the 140 stays on its own line');
    assert.equal(stats.outstandingCents, 0);
    assert.equal(stats.rate, 100);
});

test('cash paid for a month never includes the prior balance', () => {
    const app = load();
    app.state.residents = [resident('r1', '1', 200)];
    app.state.income = [payment('i1', 'r1', 'يناير 2024', 60)];
    app.state.expenses = [];
    app.state.adjustments = [{
        id: 'pb1', residentId: 'r1', effectiveMonth: '2024-01-01', kind: 'prior_balance', amount: 140, reason: 'رصيد'
    }];

    assert.equal(app.getMonthlyDuePaidAmount('r1', 'يناير 2024'), 200, 'المسدد = cash + prior balance');
    assert.equal(app.getMonthlyCashPaidAmount('r1', 'يناير 2024'), 60, 'النقدي = الكاش بس');
});

test('a discount lowers the month due and is not added to it', () => {
    const app = load();
    app.state.residents = [resident('r1', '1', 300)];
    app.state.income = [];
    app.state.expenses = [];
    app.state.adjustments = [{
        id: 'd1', residentId: 'r1', effectiveMonth: '2024-01-01', kind: 'discount', amount: 100, reason: 'خصم'
    }];

    assert.equal(app.getMonthlyDueAmountForMonth(app.state.residents[0], 'يناير 2024'), 200, '300 due minus a 100 discount is 200');
    assert.equal(app.getMonthOutstanding(app.state.residents[0], 'يناير 2024'), 200);
});

test('a waiver and a discount on the same month both reduce the due, never below zero', () => {
    const app = load();
    app.state.residents = [resident('r1', '1', 300)];
    app.state.income = [];
    app.state.expenses = [];
    app.state.adjustments = [
        { id: 'w1', residentId: 'r1', effectiveMonth: '2024-01-01', kind: 'waiver', amount: 250, reason: 'إعفاء' },
        { id: 'd1', residentId: 'r1', effectiveMonth: '2024-01-01', kind: 'discount', amount: 100, reason: 'خصم' }
    ];

    assert.equal(app.getMonthlyDueAmountForMonth(app.state.residents[0], 'يناير 2024'), 0, '300 - 350 is 0, not a negative due');
});
