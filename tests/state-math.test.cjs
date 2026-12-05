const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// Behavior tests for date and money helpers in js/state.js that had no direct coverage.
// The clock is frozen at 2026-11-10 12:00 Cairo (10:00 UTC) so results never depend on today's date.
const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');
const FROZEN = Date.parse('2026-11-10T10:00:00Z');

function load(stateOverrides = {}) {
    class FrozenDate extends Date {
        constructor(...args) { if (args.length === 0) super(FROZEN); else super(...args); }
        static now() { return FROZEN; }
    }
    const ctx = { console, Date: FrozenDate, Intl, toast() {}, document: undefined,
        localStorage: { getItem: () => null, setItem() {} } };
    vm.createContext(ctx);
    vm.runInContext(source, ctx);
    ctx.state = vm.runInContext('state', ctx);
    Object.assign(ctx.state, stateOverrides);
    return ctx;
}

test('sortMonthLabels orders by calendar month, drops blanks and duplicates', () => {
    const c = load();
    const out = c.sortMonthLabels(['يناير 2027', 'نوفمبر 2026', '', null, 'ديسمبر 2026', 'نوفمبر 2026', 'مارس 2026']);
    assert.deepEqual([...out], ['مارس 2026', 'نوفمبر 2026', 'ديسمبر 2026', 'يناير 2027']);
    assert.deepEqual([...c.sortMonthLabels(null)], []);
});

test('sortMonthLabelsDesc puts the newest month first', () => {
    const c = load();
    const out = c.sortMonthLabelsDesc(['أكتوبر 2026', 'ديسمبر 2026', 'نوفمبر 2026', 'يناير 2027']);
    assert.deepEqual([...out], ['يناير 2027', 'ديسمبر 2026', 'نوفمبر 2026', 'أكتوبر 2026']);
    assert.deepEqual([...c.sortMonthLabelsDesc([])], []);
    // The same month written with Arabic-Indic and Latin digits is one month, offered once.
    const deduped = c.sortMonthLabelsDesc(['نوفمبر ٢٠٢٦', 'نوفمبر 2026', 'أكتوبر ٢٠٢٦']);
    assert.equal(deduped.length, 2);
    assert.equal(deduped[0].includes('٢٠٢٦') || deduped[0].includes('2026'), true);
});

test('getRecentMonthLabels returns oldest first and crosses the year boundary', () => {
    const c = load();
    const labels = c.getRecentMonthLabels(12);
    assert.equal(labels.length, 12);
    assert.equal(labels[11], 'نوفمبر 2026');
    assert.equal(labels[0], 'ديسمبر 2025');
    assert.equal(c.getRecentMonthLabels(0).length, 1);
    assert.deepEqual([...c.getRecentMonthLabels(2)], ['أكتوبر 2026', 'نوفمبر 2026']);
});

test('getSubscriptionDueDate clamps the due day to 1..28 and rejects bad labels', () => {
    const c = load({ subscriptionDueDay: 31 });
    assert.equal(c.getSubscriptionDueDate('فبراير 2027').getDate(), 28);
    c.state.subscriptionDueDay = 0;
    assert.equal(c.getSubscriptionDueDate('نوفمبر 2026').getDate(), 1);
    c.state.subscriptionDueDay = 10;
    const due = c.getSubscriptionDueDate('نوفمبر 2026');
    assert.deepEqual([due.getFullYear(), due.getMonth(), due.getDate()], [2026, 10, 10]);
    assert.equal(c.getSubscriptionDueDate('ليس شهرا'), null);
    assert.equal(c.getSubscriptionDueDate(''), null);
});

test('fmtMoneyRaw uses Latin digits with a thousands separator and the currency suffix', () => {
    const c = load();
    assert.equal(c.fmtMoneyRaw(1250), '1,250 ج.م');
    assert.match(c.fmtMoneyRaw(0), /^0 ج\.م$/);
});

test('toCents rounds half-cents and treats non-numbers as zero', () => {
    const c = load();
    assert.equal(c.toCents(10.006), 1001);
    assert.equal(c.toCents(-5.554), -555);
    assert.equal(c.toCents('abc'), 0);
    assert.equal(c.toCents(undefined), 0);
    assert.equal(c.toCents(12.34), 1234);
});

test('getResidentCollectionSummary reports debt, current due and the latest payment', () => {
    const resident = { id: 'r1', name: 'A', monthlyAmount: 200, billingStartMonth: '2026-09-01', createdAt: '2026-09-01T00:00:00Z' };
    const c = load({
        residents: [resident],
        income: [
            { id: 'p1', residentId: 'r1', amount: 200, month: 'سبتمبر 2026', date: '2026-09-05T10:00:00Z', purposeCode: 'subscription' },
            { id: 'p2', residentId: 'r1', amount: 50, month: 'أكتوبر 2026', date: '2026-10-07T10:00:00Z', purposeCode: 'subscription' }
        ]
    });
    const summary = c.getResidentCollectionSummary(resident);
    assert.equal(summary.currentMonth, 'نوفمبر 2026');
    assert.equal(summary.currentSubscription, 200);
    assert.equal(summary.currentOutstanding, 200);
    assert.equal(summary.lastPayment.id, 'p2');
    assert.equal(summary.debt.count, 2);
    assert.equal(summary.debt.totalDebt, 350);
    assert.equal(c.getResidentCollectionSummary(null), null);
});
