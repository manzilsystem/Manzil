const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'Africa/Cairo';
const read = name => fs.readFileSync(path.join(__dirname, '..', 'js', name), 'utf8');
const stateSource = read('state.js');
const cashboxSource = read('cashbox.js');
const supabaseSource = read('supabase.js');

function load(nowIso = '2026-11-30T12:00:00.000Z') {
    const fixed = new Date(nowIso).getTime();
    class FixedDate extends Date {
        constructor(...args) { super(...(args.length ? args : [fixed])); }
        static now() { return fixed; }
    }
    return vm.runInNewContext(
        `${stateSource}\n${cashboxSource}\n({ state, getMonthlyDuePaidAmount, getMonthlyCashPaidAmount, getMonthOutstanding, getMonthlyDueAmountForMonth,
            getPriorBalanceMaxAmount, getSettlementRemainingAmount, calculateCumulativeDebt, calculateIncomeAllocationPreview, calculateFundMovement, getCashAccountBalance })`,
        { Date: FixedDate, console, document: undefined, fmtNum: String, toast: () => {}, localStorage: { getItem: () => null, setItem() {} } },
        { filename: 'prior-balance-accounting.js' }
    );
}

function seed(app, { enabled = true, adjustments = [], income = [], monthly = 200, start = '2026-01-01' } = {}) {
    app.state.priorBalanceEnabled = enabled;
    app.state.residents = [{ id: 'r1', name: 'سمير', apartmentNumber: '1', monthlyAmount: monthly, billingStartMonth: start, createdAt: '2026-01-01T00:00:00.000Z' }];
    app.state.income = income;
    app.state.expenses = [];
    app.state.cashTransfers = [];
    app.state.adjustments = adjustments;
    app.state.cashAccountBalances = { main: 1000, development: 0, emergency: 0 };
}
const prior = (id, month, amount) => ({ id, residentId: 'r1', effectiveMonth: month, kind: 'prior_balance', amount, reason: 'قبل التطبيق' });
const cash = (id, month, amount, date) => ({ id, residentId: 'r1', month, amount, date, purposeCode: 'subscription', cashAccountCode: 'main' });
const NOV = 'نوفمبر 2026';

test('Samir: due 200, prior balance 140, cash 60 is fully paid, cash is 60 and the cashbox only rises by 60', () => {
    const app = load();
    seed(app, { income: [cash('i1', NOV, 60, '2026-11-05T10:00:00.000Z')] });
    const before = JSON.stringify(['main', 'development', 'emergency'].map(code => app.getCashAccountBalance(code)));
    app.state.adjustments = [prior('p1', '2026-11-01', 140)];
    assert.equal(app.getMonthlyDueAmountForMonth(app.state.residents[0], NOV), 200);
    assert.equal(app.getMonthlyDuePaidAmount('r1', NOV), 200);
    assert.equal(app.getMonthOutstanding(app.state.residents[0], NOV), 0);
    assert.equal(app.getMonthlyCashPaidAmount('r1', NOV), 60);
    assert.equal(app.calculateFundMovement(NOV).main.income, 6000);
    assert.equal(JSON.stringify(['main', 'development', 'emergency'].map(code => app.getCashAccountBalance(code))), before);
    // Deleting the prior balance brings the 140 back.
    app.state.adjustments = [];
    assert.equal(app.getMonthOutstanding(app.state.residents[0], NOV), 140);
});

test('with the flag off nothing changes: the prior balance is ignored', () => {
    const app = load();
    seed(app, { enabled: false, adjustments: [prior('p1', '2026-11-01', 140)], income: [cash('i1', NOV, 60, '2026-11-05T10:00:00.000Z')] });
    assert.equal(app.getMonthlyDuePaidAmount('r1', NOV), 60);
    assert.equal(app.getMonthOutstanding(app.state.residents[0], NOV), 140);
});

test('the cap is due after discounts minus cash and settlement payments, and ignores the row being edited', () => {
    const app = load();
    seed(app, { income: [cash('i1', NOV, 100, '2026-11-05T10:00:00.000Z')] });
    assert.equal(app.getPriorBalanceMaxAmount('r1', NOV), 100);
    assert.equal(app.getPriorBalanceMaxAmount('r1', 'ديسمبر 2026'), 200);
    seed(app, { adjustments: [{ id: 'd1', residentId: 'r1', effectiveMonth: '2026-11-01', kind: 'discount', amount: 50, reason: 'x' }] });
    assert.equal(app.getPriorBalanceMaxAmount('r1', NOV), 150);
    seed(app, { adjustments: [prior('p1', '2026-11-01', 140)] });
    assert.equal(app.getPriorBalanceMaxAmount('r1', NOV), 60);
    assert.equal(app.getPriorBalanceMaxAmount('r1', NOV, 'p1'), 200);
    assert.equal(app.getPriorBalanceMaxAmount('missing', NOV), 0);
    // 250 on a due of 200 and 140 with 100 cash are above the cap.
    seed(app, { income: [cash('i1', NOV, 100, '2026-11-05T10:00:00.000Z')] });
    assert.ok(250 > app.getPriorBalanceMaxAmount('r1', NOV));
    assert.ok(140 > app.getPriorBalanceMaxAmount('r1', NOV));
});

test('100 cash after a 140 prior balance is 60 to the month and 40 to the next', () => {
    const app = load();
    seed(app, { adjustments: [prior('p1', '2026-11-01', 140)], start: '2026-11-01' });
    const result = app.calculateIncomeAllocationPreview('r1', 100, NOV);
    assert.deepEqual(JSON.parse(JSON.stringify(result.allocations)), [
        { month: NOV, amount: 60, amountCents: 6000 },
        { month: 'ديسمبر 2026', amount: 40, amountCents: 4000 }
    ]);
});

test('two prior balances in two months (200 and 150 on a due of 200) leave 50 owed', () => {
    const app = load('2026-12-10T12:00:00.000Z');
    seed(app, { adjustments: [prior('p1', '2026-11-01', 200), prior('p2', '2026-12-01', 150)], start: '2026-11-01' });
    assert.equal(app.getMonthOutstanding(app.state.residents[0], NOV), 0);
    assert.equal(app.getMonthOutstanding(app.state.residents[0], 'ديسمبر 2026'), 50);
});

test('year crossing: prior balances for Dec 2026 and Jan 2027 leave no arrears at 00:30 Cairo on 1 January', () => {
    const app = load('2026-12-31T22:30:00.000Z');
    seed(app, { adjustments: [prior('p1', '2026-12-01', 200), prior('p2', '2027-01-01', 200)], start: '2026-12-01' });
    assert.equal(app.calculateCumulativeDebt('r1').totalDebt, 0);
    seed(app, { adjustments: [prior('p1', '2026-12-01', 200)], start: '2026-12-01' });
    assert.equal(app.calculateCumulativeDebt('r1').totalDebt, 0, 'January is not overdue yet on its first night');
});

test('with a settlement the prior balance counts toward the agreement', () => {
    const app = load();
    const settlement = { id: 's1', residentId: 'r1', effectiveMonth: '2026-11-01', kind: 'settlement', amount: 150, reason: 'اتفاق' };
    const payment = { id: 'i1', residentId: 'r1', month: NOV, amount: 50, date: '2026-11-05T10:00:00.000Z', purposeCode: 'settlement', settlementAdjustmentId: 's1', cashAccountCode: 'main' };
    seed(app, { adjustments: [settlement, prior('p1', '2026-11-01', 100)], income: [payment] });
    assert.equal(app.getMonthlyDuePaidAmount('r1', NOV), 150);
    assert.equal(app.getMonthlyCashPaidAmount('r1', NOV), 50);
    assert.equal(app.getSettlementRemainingAmount(settlement), 0);
    seed(app, { adjustments: [settlement, prior('p1', '2026-11-01', 50)], income: [payment] });
    assert.equal(app.getSettlementRemainingAmount(settlement), 50);
    assert.equal(app.getMonthOutstanding(app.state.residents[0], NOV), 50);
});

test('backup: prior_balance is a known kind, with one row per month, a cap and a billing start', () => {
    const isValidBackup = vm.runInNewContext(`${read('state.js')}\n${read('backup.js')}\nisValidBackup`, {}, { filename: 'js/backup.js' });
    const resident = { id: 'r1', name: 'سمير', apartmentNumber: '1', monthlyAmount: 200, billingStartMonth: '2026-01-01' };
    const row = { id: 'p1', residentId: 'r1', effectiveMonth: '2026-11-01', kind: 'prior_balance', amount: 140, reason: 'قبل التطبيق' };
    const payment = { id: 'i1', residentId: 'r1', month: NOV, amount: 60, purposeCode: 'subscription' };
    const base = { residents: [resident], income: [payment], expenses: [], notices: [], adjustments: [row] };
    assert.equal(isValidBackup(base), true);
    assert.equal(isValidBackup({ ...base, adjustments: [{ ...row, amount: 250 }] }), false);
    assert.equal(isValidBackup({ ...base, income: [{ ...payment, amount: 100 }] }), false);
    assert.equal(isValidBackup({ ...base, adjustments: [row, { ...row, id: 'p2', amount: 1 }] }), false);
    assert.equal(isValidBackup({ ...base, adjustments: [{ ...row, effectiveMonth: '2025-12-01' }] }), false);
    assert.equal(isValidBackup({ ...base, adjustments: [{ ...row, kind: 'bonus' }] }), false);
    // Combines with a discount: the cap is the due after the discount.
    const discount = { id: 'd1', residentId: 'r1', effectiveMonth: '2026-11-01', kind: 'discount', amount: 50, reason: 'x' };
    assert.equal(isValidBackup({ ...base, income: [], adjustments: [row, discount] }), true);
    assert.equal(isValidBackup({ ...base, income: [], adjustments: [{ ...row, amount: 160 }, discount] }), false);
});

test('Supabase mapping and payload carry the prior_balance kind unchanged', () => {
    const mapper = vm.runInNewContext(`${supabaseSource.slice(supabaseSource.indexOf('function mapResidentAdjustment'), supabaseSource.indexOf('function mapCashTransfer'))}\nmapResidentAdjustment`, {});
    const mapped = mapper({ id: 'p1', resident_id: 'r1', effective_month: '2026-11-01', kind: 'prior_balance', amount: '140.00', reason: 'x', created_at: '2026-11-30T10:00:00Z' });
    assert.equal(mapped.kind, 'prior_balance');
    assert.equal(mapped.amount, 140);
    assert.match(supabaseSource, /resident_adjustments: \(Array\.isArray\(state\.adjustments\) \? state\.adjustments : \[\]\)\.map\(adjustment => \(\{[\s\S]*?kind: adjustment\.kind,/);
});
