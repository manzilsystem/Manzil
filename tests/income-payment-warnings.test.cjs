const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const stateSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');
const fixedNow = new Date('2026-12-10T12:00:00.000Z');
class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow.getTime(); }
}
function load() {
    return vm.runInNewContext(`${stateSource}\n({ state, getIncomePaymentWarning, buildIncomeDuplicateWarningText })`, { Date: FixedDate }, { filename: 'income-payment-warnings.js' });
}
function resident() {
    return { id: 'r1', name: 'r1', apartmentNumber: '1', createdAt: '2026-01-01T00:00:00.000Z', monthlyAmount: 1000, subscriptionRates: [{ effectiveMonth: '2026-01-01', monthlyAmount: 1000 }] };
}
function allocation(extra) {
    return { allocations: [{ month: 'ديسمبر 2026', amount: 1000, amountCents: 100000 }].concat(extra || []) };
}

test('المبلغ مساوي للمستحق بالظبط: مفيش تحذير زيادة ومفيش تكرار', () => {
    const app = load();
    app.state.residents = [resident()];
    app.state.income = [];
    const warning = app.getIncomePaymentWarning('r1', 'ديسمبر 2026', 1000);
    assert.equal(warning.duplicate, null);
});

test('دفعة مطابقة في آخر ١٠ دقايق: بتظهر كتكرار محتمل', () => {
    const app = load();
    app.state.residents = [resident()];
    app.state.income = [{ id: 'i1', residentId: 'r1', month: 'ديسمبر 2026', amount: 1000, date: '2026-12-10T11:56:00.000Z' }];
    const warning = app.getIncomePaymentWarning('r1', 'ديسمبر 2026', 1000);
    assert.ok(warning.duplicate, 'الدفعة المطابقة القريبة لازم تظهر');
    assert.equal(warning.duplicate.id, 'i1');
});

test('نفس المبلغ لكن قبل ١٠ دقايق: مش تكرار', () => {
    const app = load();
    app.state.residents = [resident()];
    app.state.income = [{ id: 'i1', residentId: 'r1', month: 'ديسمبر 2026', amount: 1000, date: '2026-12-10T11:30:00.000Z' }];
    const warning = app.getIncomePaymentWarning('r1', 'ديسمبر 2026', 1000);
    assert.equal(warning.duplicate, null);
});

test('صيغة الدقايق: دقيقة / دقيقتين / دقايق / دقيقة', () => {
    const app = load();
    assert.ok(app.buildIncomeDuplicateWarningText(1000, 'ديسمبر 2026', 1).includes('قبل دقيقة —'));
    assert.ok(app.buildIncomeDuplicateWarningText(1000, 'ديسمبر 2026', 2).includes('قبل دقيقتين —'));
    assert.ok(app.buildIncomeDuplicateWarningText(1000, 'ديسمبر 2026', 5).includes('قبل ٥ دقايق —'));
    assert.ok(app.buildIncomeDuplicateWarningText(1000, 'ديسمبر 2026', 15).includes('قبل ١٥ دقيقة —'));
});
