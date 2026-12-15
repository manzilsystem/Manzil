const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'Africa/Cairo';
const read = name => fs.readFileSync(path.join(__dirname, '..', name), 'utf8');
const stateSource = read('js/state.js');
const access = read('js/access.js');
const notices = read('js/notices.js');
const excel = read('js/reports/shared/excel-exporter.js');

function extract(source, name) {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, name);
    let depth = 0;
    for (let i = source.indexOf('{', start); i < source.length; i += 1) {
        if (source[i] === '{') depth += 1;
        if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
    }
    throw new Error(name);
}

function load({ enabled = true } = {}) {
    const fixed = new Date('2026-11-30T12:00:00.000Z').getTime();
    class FixedDate extends Date {
        constructor(...args) { super(...(args.length ? args : [fixed])); }
        static now() { return fixed; }
    }
    const opened = [];
    const code = [stateSource,
        ...['receiptCashBeforeCents', 'receiptPriorBalanceRows', 'receiptPriorBalanceMonthLine', 'receiptMonthStatus'].map(n => extract(access, n)),
        extract(notices, 'composeIncomeReceiptMessage'),
        extract(notices, 'sendIncomeReceiptOnWhatsApp'),
        extract(excel, 'arrearsReportToExcelRows'),
        '({ state, withRawDigits, receiptPriorBalanceRows, receiptPriorBalanceMonthLine, receiptMonthStatus, sendIncomeReceiptOnWhatsApp, arrearsReportToExcelRows, calculateCumulativeDebt })'
    ].join('\n');
    const app = vm.runInNewContext(code, {
        Date: FixedDate, console, document: undefined, toast: () => {}, localStorage: { getItem: () => null, setItem() {} },
        fmtNum: String, fmtNumRaw: String, withRawDigits: fn => fn(), esc: String,
        isSubscriptionIncome: payment => payment.purposeCode === 'subscription',
        requireManager: () => true, cleanPhone: v => v, formatDate: v => String(v).slice(0, 10),
        getIncomePaymentMethodLabel: () => 'نقدي', getReceiptThankYouMessage: () => 'شكراً',
        window: { open: url => opened.push(decodeURIComponent(url.split('text=')[1])) },
        openWhatsAppWithLog: entry => opened.push(decodeURIComponent(entry.url.split('text=')[1])),
    }, { filename: 'prior-balance-receipt.js' });
    app.opened = opened;
    app.state.priorBalanceEnabled = enabled;
    app.state.residents = [{ id: 'r1', name: 'سمير', apartmentNumber: '1', phone: '2010', monthlyAmount: 200, billingStartMonth: '2026-10-01', createdAt: '2026-10-01T00:00:00.000Z', paymentMethod: 'cash' }];
    app.state.expenses = [];
    app.state.cashTransfers = [];
    app.state.cashAccountBalances = { main: 0, development: 0, emergency: 0 };
    app.state.adjustments = [{ id: 'p1', residentId: 'r1', effectiveMonth: '2026-10-01', kind: 'prior_balance', amount: 140, reason: 'قبل التطبيق' }];
    app.state.income = [
        { id: 'i1', residentId: 'r1', month: 'أكتوبر 2026', amount: 40, date: '2026-10-05T09:00:00Z', purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash' },
        { id: 'i2', residentId: 'r1', month: 'أكتوبر 2026', amount: 20, date: '2026-10-20T09:00:00Z', purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash' },
    ];
    return app;
}
const receiptOf = (app, id) => ({ date: app.state.income.find(p => p.id === id).date, payments: app.state.income.filter(p => p.id === id) });

test('the prior balance shows once, on the first cash receipt of its month, and counts as paid', () => {
    const app = load();
    const resident = app.state.residents[0];
    const first = app.receiptPriorBalanceRows(receiptOf(app, 'i1'), resident);
    assert.equal(first.length, 1);
    assert.deepEqual([first[0].amount, first[0].due, first[0].cash, first[0].remaining], [140, 200, 40, 20]);
    assert.match(app.withRawDigits(() => app.receiptPriorBalanceMonthLine(first[0])), /المستلم نقداً 40 ج\.م · تسوية رصيد سابق 140 ج\.م · المتبقي 20/);
    assert.equal(app.receiptPriorBalanceRows(receiptOf(app, 'i2'), resident).length, 0);
    const status = app.receiptMonthStatus(receiptOf(app, 'i2'), resident)[0];
    assert.deepEqual([status.paidBefore, status.remaining], [180, 0]);
    const firstStatus = app.receiptMonthStatus(receiptOf(app, 'i1'), resident)[0];
    assert.deepEqual([firstStatus.paidBefore, firstStatus.remaining], [0, 20]);
});

test('with the flag off a receipt has no prior-balance rows and the old status numbers', () => {
    const app = load({ enabled: false });
    const resident = app.state.residents[0];
    assert.equal(app.receiptPriorBalanceRows(receiptOf(app, 'i1'), resident).length, 0);
    assert.deepEqual([app.receiptMonthStatus(receiptOf(app, 'i1'), resident)[0].remaining], [160]);
});

test('WhatsApp wording says cash received and the non-cash settlement, never the full due as received', () => {
    const app = load();
    app.sendIncomeReceiptOnWhatsApp('i1');
    const text = app.opened[0];
    assert.match(text, /المستلم نقداً: ٤٠ ج\.م/);
    assert.match(text, /تسوية رصيد سابق \(غير نقدي\) · أكتوبر 2026: ١٤٠ ج\.م/);
    assert.doesNotMatch(text, /استلمنا|المبلغ المستلم: (180|200|١٨٠|٢٠٠)/);
    app.sendIncomeReceiptOnWhatsApp('i2');
    assert.match(app.opened[1], /المبلغ المستلم: ٢٠ ج\.م/);
    assert.doesNotMatch(app.opened[1], /تسوية رصيد سابق/);
});

test('arrears details carry the prior balance only when present; Excel adds its column only then', () => {
    const app = load();
    app.state.income.pop();
    const month = app.calculateCumulativeDebt('r1').unpaidMonthDetails.find(item => item.month === 'أكتوبر 2026');
    assert.equal(month.priorBalance, 140);
    const report = { residents: [{ resident: app.state.residents[0], bucket: 'x', unpaidMonths: [{ month: 'أكتوبر 2026', amount: 20, daysOverdue: 3, priorBalance: 140 }] }] };
    assert.equal(app.arrearsReportToExcelRows(report).details[0].at(-1), 'منها تسوية رصيد سابق');
    report.residents[0].unpaidMonths[0].priorBalance = undefined;
    assert.equal(app.arrearsReportToExcelRows(report).details[0].length, 6);
    const off = load({ enabled: false });
    assert.equal('priorBalance' in off.calculateCumulativeDebt('r1').unpaidMonthDetails[0], false);
});
