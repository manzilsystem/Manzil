const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');
const fixedNow = new Date('2024-05-15T12:00:00.000Z');

class FixedDate extends Date {
    constructor(...args) {
        super(...(args.length ? args : [fixedNow]));
    }

    static now() {
        return fixedNow.getTime();
    }
}

function loadCalculators() {
    const sandbox = { Date: FixedDate };
    return vm.runInNewContext(
        `${source}\n({ state, getPaidAmountForMonth, getMonthOutstanding, calculateCumulativeDebt, buildArrearsReport, getArrearsBucket })`,
        sandbox,
        { filename: 'js/state.js' }
    );
}

test('generateId returns a valid UUID v4 when randomUUID is unavailable', () => {
    const cryptoMock = {
        getRandomValues(bytes) {
            bytes.fill(0);
            return bytes;
        },
    };
    const generateId = vm.runInNewContext(
        `${source}\ngenerateId`,
        { crypto: cryptoMock, Uint8Array, Math },
        { filename: 'js/state.js' }
    );

    assert.match(generateId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
});

test('getPaidAmountForMonth totals only matching positive finite payments', () => {
    const app = loadCalculators();
    app.state.income = [
        { residentId: 'a', month: 'يناير 2024', amount: 30 },
        { residentId: 'a', month: 'يناير 2024', amount: '20' },
        { residentId: 'a', month: 'فبراير 2024', amount: 50 },
        { residentId: 'b', month: 'يناير 2024', amount: 70 },
        { residentId: 'a', month: 'يناير 2024', amount: -5 },
        { residentId: 'a', month: 'يناير 2024', amount: 'invalid' },
    ];

    assert.equal(app.getPaidAmountForMonth('a', 'يناير 2024'), 50);
});

test('getMonthOutstanding supports partial payments and never returns negative debt', () => {
    const app = loadCalculators();
    app.state.defaultSubscription = 100;
    app.state.income = [
        { residentId: 'a', month: 'يناير 2024', amount: 40 },
        { residentId: 'a', month: 'فبراير 2024', amount: 120 },
    ];

    assert.equal(app.getMonthOutstanding({ id: 'a' }, 'يناير 2024'), 60);
    assert.equal(app.getMonthOutstanding({ id: 'a', monthlyAmount: 100 }, 'فبراير 2024'), 0);
    assert.equal(app.getMonthOutstanding(null, 'يناير 2024'), 0);
});

test('arrears calculations preserve two-decimal currency precision', () => {
    const app = loadCalculators();
    app.state.residents = [
        { id: 'a', createdAt: '2024-05-01T00:00:00.000Z', monthlyAmount: 0.3 },
        { id: 'b', createdAt: '2024-05-01T00:00:00.000Z', monthlyAmount: 0.2 },
    ];
    app.state.income = [
        { residentId: 'a', month: 'مايو 2024', amount: 0.1 },
        { residentId: 'a', month: 'مايو 2024', amount: 0.1 },
    ];

    assert.equal(app.getPaidAmountForMonth('a', 'مايو 2024'), 0.2);
    assert.equal(app.getMonthOutstanding(app.state.residents[0], 'مايو 2024'), 0.1);
    assert.equal(app.calculateCumulativeDebt('a').totalDebt, 0.1);
    assert.equal(app.buildArrearsReport().totalDebt, 0.3);
});

test('calculateCumulativeDebt lists only unpaid months and sums partial balances', () => {
    const app = loadCalculators();
    app.state.residents = [{ id: 'a', createdAt: '2024-01-01T00:00:00.000Z', monthlyAmount: 100 }];
    app.state.income = [
        { residentId: 'a', month: 'يناير 2024', amount: 100 },
        { residentId: 'a', month: 'فبراير 2024', amount: 40 },
        { residentId: 'a', month: 'أبريل 2024', amount: 100 },
    ];

    assert.deepEqual(
        JSON.parse(JSON.stringify(app.calculateCumulativeDebt('a'))),
        {
            count: 3,
            totalDebt: 260,
            unpaidMonths: ['فبراير 2024', 'مارس 2024', 'مايو 2024'],
            unpaidMonthDetails: [
                { month: 'فبراير 2024', monthKey: '2024-02-01', amount: 60, daysOverdue: 104 },
                { month: 'مارس 2024', monthKey: '2024-03-01', amount: 100, daysOverdue: 75 },
                { month: 'مايو 2024', monthKey: '2024-05-01', amount: 100, daysOverdue: 14 },
            ],
            daysOverdue: 104,
            oldestMonth: 'فبراير 2024',
        }
    );
    assert.deepEqual(
        JSON.parse(JSON.stringify(app.calculateCumulativeDebt('unknown'))),
        { count: 0, totalDebt: 0, unpaidMonths: [], unpaidMonthDetails: [], daysOverdue: 0, oldestMonth: null }
    );
});

test('getArrearsBucket groups month counts at the documented boundaries', () => {
    const app = loadCalculators();

    assert.equal(app.getArrearsBucket(1), 'شهر واحد');
    assert.equal(app.getArrearsBucket(2), '2–3 أشهر');
    assert.equal(app.getArrearsBucket(3), '2–3 أشهر');
    assert.equal(app.getArrearsBucket(4), '4 أشهر فأكثر');
});


test('multiple partial payments accumulate without exceeding the monthly subscription', () => {
    const app = loadCalculators();
    const resident = { id: 'r1', monthlyAmount: 100 };
    app.state.income = [
        { residentId: 'r1', month: 'يناير 2024', amount: 20 },
        { residentId: 'r1', month: 'يناير 2024', amount: 30 },
        { residentId: 'r1', month: 'يناير 2024', amount: 80 }
    ];
    assert.equal(app.getPaidAmountForMonth('r1', 'يناير 2024'), 130);
    assert.equal(app.getMonthOutstanding(resident, 'يناير 2024'), 0);
});

test('historical subscription change affects only its effective month and later months', () => {
    const app = loadCalculators();
    const resident = {
        id: 'r1',
        createdAt: '2024-01-01T00:00:00.000Z',
        monthlyAmount: 150,
        subscriptionRates: [
            { effectiveMonth: '2024-01-01', monthlyAmount: 100 },
            { effectiveMonth: '2024-03-01', monthlyAmount: 150 }
        ]
    };
    assert.equal(app.getMonthOutstanding(resident, 'يناير 2024'), 100);
    assert.equal(app.getMonthOutstanding(resident, 'فبراير 2024'), 100);
    assert.equal(app.getMonthOutstanding(resident, 'مارس 2024'), 150);
});

test('getPaidAmountForMonth is only called from js/state.js, apart from named layered sites', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    // Each exception adds the settlement payments itself, so it needs the subscription-only figure.
    // Everything else uses getMonthlyDuePaidAmount (paid status) or getMonthlyCashPaidAmount (cash).
    // js/reports/core/shared.js reads the subscription-only figure twice: isResidentActiveInMonth keeps a
    // suspended month that already carries a payment, so every report counts that money the same way.
    const allowed = { 'js/assistant.js': 1, 'js/crud.js': 2, 'js/reports/core/shared.js': 2 };
    const files = [];
    const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.js')) files.push(full);
    });
    walk(path.join(__dirname, '..', 'js'));
    const found = {};
    files.forEach(file => {
        const rel = path.relative(path.join(__dirname, '..'), file).split(path.sep).join('/');
        if (rel === 'js/state.js' || rel === 'js/telemetry.js') return;
        const count = (fs.readFileSync(file, 'utf8').match(/getPaidAmountForMonth\(/g) || []).length;
        if (count) found[rel] = count;
    });
    assert.deepEqual(found, allowed);
});

test('prior balance and cash-only paid amounts ignore each other', () => {
    const app = vm.runInNewContext(
        `${source}\n({ state, getPriorBalanceAmountForMonth, getPriorBalanceAdjustmentForMonth, getMonthlyCashPaidAmount, getMonthlyDuePaidAmount })`,
        { console, Date, appNow: () => new Date(), toast: () => {}, document: undefined, localStorage: { getItem: () => null, setItem() {} } }
    );
    app.state.adjustments = [{ id: 'p1', residentId: 'a', effectiveMonth: '2026-11-01', kind: 'prior_balance', amount: 140 }];
    app.state.income = [{ id: 'i1', residentId: 'a', month: 'نوفمبر 2026', amount: 60.1, purposeCode: 'subscription' }];
    assert.equal(app.getPriorBalanceAmountForMonth('a', 'نوفمبر 2026'), 140, 'on by default when the field is absent');
    app.state.priorBalanceEnabled = false;
    assert.equal(app.getPriorBalanceAmountForMonth('a', 'نوفمبر 2026'), 0, 'flag off: prior balance is ignored');
    app.state.priorBalanceEnabled = true;
    assert.equal(app.getPriorBalanceAmountForMonth('a', 'نوفمبر 2026'), 140);
    assert.equal(app.getPriorBalanceAmountForMonth('a', 'ديسمبر 2026'), 0);
    assert.equal(app.getPriorBalanceAmountForMonth('b', 'نوفمبر 2026'), 0);
    assert.equal(app.getMonthlyCashPaidAmount('a', 'نوفمبر 2026'), 60.1);
    assert.equal(app.getMonthlyDuePaidAmount('a', 'نوفمبر 2026'), 200.1);
});
