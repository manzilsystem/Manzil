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

process.env.TZ = 'Africa/Cairo';
const read = name => fs.readFileSync(path.join(__dirname, '..', 'js', name), 'utf8');
const crud = read('crud.js');

function extract(name) {
    const start = crud.indexOf(`function ${name}(`);
    assert.ok(start >= 0, name);
    let depth = 0;
    for (let i = crud.indexOf('{', start); i < crud.length; i += 1) {
        if (crud[i] === '{') depth += 1;
        if (crud[i] === '}' && --depth === 0) return crud.slice(start, i + 1);
    }
    throw new Error(name);
}

function load({ enabled = true, adjustments = [], cash = 0, monthly = 200 } = {}) {
    const resident = { id: 'r1', name: 'سمير', billingStartMonth: '2026-01-01', subscriptionRates: [{ effectiveMonth: '2026-01-01', monthlyAmount: monthly }] };
    const state = { priorBalanceEnabled: enabled, residents: [resident], adjustments };
    const due = (r, label) => {
        const key = label === 'نوفمبر 2026' ? '2026-11' : '2026-12';
        const rate = r.subscriptionRates.filter(x => x.effectiveMonth.slice(0, 7) <= key).pop();
        return rate ? rate.monthlyAmount : 0;
    };
    const ctx = {
        state, resident,
        getIncomeBillingStartKey: r => r.billingStartMonth.slice(0, 7),
        adjustmentMonthKeyToLabel: key => (key === '2026-11' ? 'نوفمبر 2026' : 'ديسمبر 2026'),
        getMonthlyDueAmountForMonth: due,
        getSubscriptionAmountForMonth: due,
        getMonthlyCashPaidAmount: () => cash,
        getPriorBalanceMaxAmount: (id, label, exclude) => Math.max(0, due(resident, label) - cash),
        formatSubscriptionAmount: String,
    };
    vm.createContext(ctx);
    vm.runInContext([
        "const ADJUSTMENT_KIND_LABELS = { prior_balance: 'تسوية رصيد سابق' };",
        extract('isPriorBalanceEnabled'), extract('validatePriorBalanceInput'),
        extract('getPriorBalanceRateConflict'), extract('priorBalanceRateConflictMessage'),
    ].join('\n'), ctx);
    return ctx;
}
const prior = (id, month, amount) => ({ id, residentId: 'r1', effectiveMonth: `${month}-01`, kind: 'prior_balance', amount, reason: 'x' });

test('prior balance form: amount, cap, duplicate month, billing start and flag', () => {
    const app = load({ cash: 60 });
    assert.equal(app.validatePriorBalanceInput(app.resident, '2026-11', 140).ok, true);
    assert.equal(app.validatePriorBalanceInput(app.resident, '2026-11', 0).ok, false);
    assert.equal(app.validatePriorBalanceInput(app.resident, '2026-11', 141).ok, false);
    assert.equal(app.validatePriorBalanceInput(app.resident, '2025-12', 10).ok, false);
    assert.equal(load({ enabled: false }).validatePriorBalanceInput(app.resident, '2026-11', 10).ok, false);
    const dup = load({ adjustments: [prior('a1', '2026-11', 50)] });
    assert.equal(dup.validatePriorBalanceInput(dup.resident, '2026-11', 10).ok, false);
    assert.equal(dup.validatePriorBalanceInput(dup.resident, '2026-11', 10, 'a1').ok, true);
});

test('rate change guard blocks a rate that drops due below the prior balance plus cash', () => {
    const app = load({ cash: 60, adjustments: [prior('a1', '2026-11', 140)] });
    const conflict = app.getPriorBalanceRateConflict(app.resident, '2026-11', 150);
    assert.equal(conflict.due, 150);
    assert.match(app.priorBalanceRateConflictMessage(conflict), /التسوية أكبر من مستحق الشهر الجديد/);
    assert.equal(app.getPriorBalanceRateConflict(app.resident, '2026-11', 200), null);
    assert.equal(app.getPriorBalanceRateConflict(app.resident, '2026-12', 100), null);
    assert.equal(load({ enabled: false, cash: 60, adjustments: [prior('a1', '2026-11', 140)] }).getPriorBalanceRateConflict(app.resident, '2026-11', 150), null);
});

test('delete confirmation, audit reason and Amm Abdo labels are wired', () => {
    assert.match(crud, /هيرجع المتبقي \$\{formatSubscriptionAmount\(adjustment\.amount\)\} ج\.م كمتأخرات/);
    assert.match(crud, /السبب: \$\{reason\}/);
    assert.match(crud, /السبب: \$\{adjustment\.reason/);
    assert.match(read('assistant.js'), /منه \$\{assistantMoney\(summary\.paidPriorBalanceTotal\)\} تسوية رصيد سابق/);
    assert.match(__readReportsBundle(), /prior_balance: 'تسوية رصيد سابق'/);
});

const settlement = (id, month, amount) => ({ id, residentId: 'r1', effectiveMonth: `${month}-01`, kind: 'settlement', amount, reason: 'x' });

test('rate change guard blocks a rate below a settlement, with the month and amount, even with prior balance off', () => {
    const adjustments = [settlement('s1', '2026-12', 200)];
    for (const enabled of [true, false]) {
        const app = load({ enabled, adjustments });
        const conflict = app.getPriorBalanceRateConflict(app.resident, '2026-12', 100);
        assert.equal(conflict.kind, 'settlement');
        assert.equal(conflict.label, 'ديسمبر 2026');
        const message = app.priorBalanceRateConflictMessage(conflict);
        assert.match(message, /تسوية بمبلغ 200 ج\.م في ديسمبر 2026/);
        assert.match(message, /الاشتراك الجديد \(100 ج\.م\)/);
        assert.equal(app.getPriorBalanceRateConflict(app.resident, '2026-12', 200), null);
        assert.equal(app.getPriorBalanceRateConflict(app.resident, '2026-12', 250), null);
        // A change that starts after the settled month does not touch it.
        assert.equal(app.getPriorBalanceRateConflict(app.resident, '2027-01', 100), null);
    }
    // A discount larger than the rate is left alone (it counts as zero, not a conflict).
    const discount = load({ adjustments: [{ ...settlement('d1', '2026-12', 500), kind: 'discount' }] });
    assert.equal(discount.getPriorBalanceRateConflict(discount.resident, '2026-12', 100), null);
});
