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
    return vm.runInNewContext(`${stateSource}\n({ state, getIncomePaymentWarning, buildIncomeSpillWarningText, buildIncomeDuplicateWarningText })`, { Date: FixedDate }, { filename: 'income-payment-warnings.js' });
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
    const warning = app.getIncomePaymentWarning('r1', 'ديسمبر 2026', 1000, allocation());
    assert.equal(warning.spillCents, 0);
    assert.equal(warning.destinationMonth, '');
    assert.equal(warning.duplicate, null);
});

test('مبلغ أكبر من المستحق: الزيادة بتظهر بالقرش والوجهة هي الشهر اللي بعده', () => {
    const app = load();
    app.state.residents = [resident()];
    app.state.income = [];
    const warning = app.getIncomePaymentWarning('r1', 'ديسمبر 2026', 1200, allocation([{ month: 'يناير 2027', amount: 200, amountCents: 20000 }]), ['ديسمبر 2026']);
    assert.equal(warning.spillCents, 20000);
    assert.equal(warning.destinationMonth, 'يناير 2027');
});

test('دفعة مطابقة في آخر ١٠ دقايق: بتظهر كتكرار محتمل', () => {
    const app = load();
    app.state.residents = [resident()];
    app.state.income = [{ id: 'i1', residentId: 'r1', month: 'ديسمبر 2026', amount: 1000, date: '2026-12-10T11:56:00.000Z' }];
    const warning = app.getIncomePaymentWarning('r1', 'ديسمبر 2026', 1000, allocation());
    assert.ok(warning.duplicate, 'الدفعة المطابقة القريبة لازم تظهر');
    assert.equal(warning.duplicate.id, 'i1');
});

test('نفس المبلغ لكن قبل ١٠ دقايق: مش تكرار', () => {
    const app = load();
    app.state.residents = [resident()];
    app.state.income = [{ id: 'i1', residentId: 'r1', month: 'ديسمبر 2026', amount: 1000, date: '2026-12-10T11:30:00.000Z' }];
    const warning = app.getIncomePaymentWarning('r1', 'ديسمبر 2026', 1000, allocation());
    assert.equal(warning.duplicate, null);
});

test('المدفوع بيتخصم من المتبقي: شهر مدفوع ٩٠٠ من ١٠٠٠، دفعة ١٠٠ مش زيادة', () => {
    const app = load();
    app.state.residents = [resident()];
    app.state.income = [{ id: 'i1', residentId: 'r1', month: 'ديسمبر 2026', amount: 900, date: '2026-11-01T10:00:00.000Z' }];
    const warning = app.getIncomePaymentWarning('r1', 'ديسمبر 2026', 100, allocation([{ month: 'ديسمبر 2026', amount: 100, amountCents: 10000 }]), ['ديسمبر 2026']);
    assert.equal(warning.spillCents, 0);
});

test('المدير اختار شهرين: الفلوس على التاني مش «زيادة»', () => {
    const app = load();
    app.state.residents = [resident()];
    app.state.income = [];
    const warning = app.getIncomePaymentWarning('r1', 'ديسمبر 2026', 2000,
        { allocations: [{ month: 'ديسمبر 2026', amount: 1000, amountCents: 100000 }, { month: 'يناير 2027', amount: 1000, amountCents: 100000 }] },
        ['ديسمبر 2026', 'يناير 2027']);
    assert.equal(warning.spillCents, 0);
});

test('الزيادة على أكتر من شهر: التحذير بيسمّي كل الشهور مش شهر واحد', () => {
    const app = load();
    app.state.residents = [resident()];
    app.state.income = [];
    const alloc = { allocations: [
        { month: 'ديسمبر 2026', amount: 1000, amountCents: 100000 },
        { month: 'يناير 2027', amount: 1000, amountCents: 100000 },
        { month: 'فبراير 2027', amount: 1000, amountCents: 100000 }
    ] };
    const warning = app.getIncomePaymentWarning('r1', 'ديسمبر 2026', 3000, alloc, ['ديسمبر 2026']);
    assert.equal(warning.spillCents, 200000);
    assert.deepEqual(warning.spillMonths.map(item => item.month), ['يناير 2027', 'فبراير 2027']);
    const text = app.buildIncomeSpillWarningText(warning, 'ديسمبر 2026', ['ديسمبر 2026']);
    assert.ok(text.includes('هيتوزعوا على يناير 2027 وفبراير 2027'), text);
    assert.ok(!text.includes('هيتحسبوا على يناير 2027.'), 'ما يوعدش بشهر واحد');
});

test('شهرين مختارين: الوجهة هي الشهر اللي برّه الاختيار، مش شهر مختار', () => {
    const app = load();
    app.state.residents = [resident()];
    app.state.income = [];
    const alloc = { allocations: [
        { month: 'ديسمبر 2026', amount: 1000, amountCents: 100000 },
        { month: 'يناير 2027', amount: 1000, amountCents: 100000 },
        { month: 'فبراير 2027', amount: 1000, amountCents: 100000 }
    ] };
    const warning = app.getIncomePaymentWarning('r1', 'ديسمبر 2026', 3000, alloc, ['ديسمبر 2026', 'يناير 2027']);
    assert.equal(warning.spillCents, 100000);
    assert.equal(warning.destinationMonth, 'فبراير 2027');
    const text = app.buildIncomeSpillWarningText(warning, 'ديسمبر 2026', ['ديسمبر 2026', 'يناير 2027']);
    assert.ok(text.includes('هيتحسبوا على فبراير 2027'), text);
    assert.ok(text.includes('الشهور المختارة'), text);
});

test('صيغة الدقايق: دقيقة / دقيقتين / دقايق / دقيقة', () => {
    const app = load();
    assert.ok(app.buildIncomeDuplicateWarningText(1000, 'ديسمبر 2026', 1).includes('قبل دقيقة —'));
    assert.ok(app.buildIncomeDuplicateWarningText(1000, 'ديسمبر 2026', 2).includes('قبل دقيقتين —'));
    assert.ok(app.buildIncomeDuplicateWarningText(1000, 'ديسمبر 2026', 5).includes('قبل ٥ دقايق —'));
    assert.ok(app.buildIncomeDuplicateWarningText(1000, 'ديسمبر 2026', 15).includes('قبل ١٥ دقيقة —'));
});
