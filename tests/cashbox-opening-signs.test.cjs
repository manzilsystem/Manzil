const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// رصيد أول الشهر لكل صندوق: بداية + إيراد − مصروف، والحركة بتاريخ أول الشهر تبقى جوّه الشهر،
// والتحويل بين الصناديق بينقص من صندوق ويزيد في التاني. كل الأرقام بالقرش ومحسوبة من الدالة نفسها.

process.env.TZ = 'UTC';
const root = path.join(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const cashboxSource = fs.readFileSync(path.join(root, 'js', 'cashbox.js'), 'utf8');
const fixedNow = new Date('2024-05-15T12:00:00.000Z');
class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow.getTime(); }
}

function load() {
    return vm.runInNewContext(
        `${stateSource}\n${cashboxSource}\n({ state, calculateFundOpening, CASH_ACCOUNTS })`,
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
        { filename: 'cashbox-opening-signs.js' }
    );
}

function seed(app, { startingBalance = 1000, income = [], expenses = [], transfers = [] } = {}) {
    app.state.startingBalance = startingBalance;
    app.state.income = income;
    app.state.expenses = expenses;
    app.state.cashTransfers = transfers;
    app.state.residents = [];
    app.state.adjustments = [];
}

const incomeRow = (id, amount, date, fund = 'main') => ({
    id, residentId: 'r1', month: 'يناير 2024', amount, cashAccountCode: fund, date, paymentMethod: 'cash'
});
const expenseRow = (id, amount, date, fund = 'main') => ({
    id, month: 'يناير 2024', amount, category: 'مرافق', cashAccountCode: fund, date
});

test('the month opening subtracts expenses instead of adding them', () => {
    const app = load();
    seed(app, {
        startingBalance: 1000,
        income: [incomeRow('i1', 500, '2024-01-10')],
        expenses: [expenseRow('e1', 200, '2024-01-20')]
    });

    const opening = app.calculateFundOpening('فبراير 2024');
    assert.equal(opening.main, 130000, '1000 starting + 500 in - 200 out = 1300 in piasters');
    assert.equal(opening.development, 0);
});

test('an expense alone can never grow a fund', () => {
    const app = load();
    seed(app, { startingBalance: 0, income: [], expenses: [expenseRow('e1', 400, '2024-01-20')] });

    assert.equal(app.calculateFundOpening('فبراير 2024').main, -40000, 'a fund that only spent is negative, never positive');
});

test('a movement dated the first day of the month belongs to that month, not to its opening', () => {
    const app = load();
    seed(app, {
        startingBalance: 0,
        income: [incomeRow('i1', 100, '2024-02-01')],
        expenses: []
    });

    assert.equal(app.calculateFundOpening('فبراير 2024').main, 0, 'the 1st of February is inside February');
    assert.equal(app.calculateFundOpening('مارس 2024').main, 10000, 'it shows in the opening of March');
});

test('a transfer takes from one fund and gives to the other in the opening', () => {
    const app = load();
    seed(app, {
        startingBalance: 0,
        income: [incomeRow('i1', 500, '2024-01-10')],
        expenses: [],
        transfers: [{ id: 't1', fromAccountCode: 'main', toAccountCode: 'development', amount: 100, transferredAt: '2024-01-15T10:00:00.000Z' }]
    });

    const opening = app.calculateFundOpening('فبراير 2024');
    assert.equal(opening.main, 40000, 'main loses the 100 it sent');
    assert.equal(opening.development, 10000, 'development gains the 100 it received');
});

test('income and expenses land in the fund named on the row, not always in main', () => {
    const app = load();
    seed(app, {
        startingBalance: 0,
        income: [incomeRow('i1', 300, '2024-01-10', 'development')],
        expenses: [expenseRow('e1', 50, '2024-01-12', 'emergency')]
    });

    const opening = app.calculateFundOpening('فبراير 2024');
    assert.equal(opening.main, 0);
    assert.equal(opening.development, 30000);
    assert.equal(opening.emergency, -5000);
});
