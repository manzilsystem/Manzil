const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const stateSource = read('js/state.js');

/** isMonthNoDue with the real rule and stubbed lookups. */
function load({ original = 0, paid = 0, waiver = 0, settlement = null, prior = null, suspended = false }) {
    const start = stateSource.indexOf('function isMonthNoDue');
    const end = stateSource.indexOf('\n}\n', start) + 3;
    const sandbox = {
        Number,
        monthLabelToKey: () => '2026-11-01',
        isResidentSuspendedInMonth: () => suspended,
        getSettlementAdjustmentForMonth: () => settlement,
        getPriorBalanceAdjustmentForMonth: () => prior,
        getAdjustmentAmountForMonth: () => waiver,
        getMonthlyDuePaidAmount: () => paid,
        getSubscriptionAmountForMonth: () => original
    };
    return vm.runInNewContext(stateSource.slice(start, end) + '\nisMonthNoDue', sandbox)({ id: 'r1' }, 'نوفمبر ٢٠٢٦');
}

test('a flat whose own subscription is 0 and nothing touches the month is «لا مستحق»', () => {
    assert.equal(load({}), true);
});

test('a payment, a waiver, a settlement, a prior balance or a suspension keeps it out of «لا مستحق»', () => {
    assert.equal(load({ paid: 50 }), false);
    assert.equal(load({ waiver: 100, original: 100 }), false);
    assert.equal(load({ original: 100, waiver: 100 }), false);
    assert.equal(load({ settlement: { amount: 0 } }), false);
    assert.equal(load({ prior: { amount: 10 } }), false);
    assert.equal(load({ suspended: true }), false);
});

test('a month with a due is never «لا مستحق», fully forgiven or not', () => {
    assert.equal(load({ original: 200 }), false);
    assert.equal(load({ original: 200, waiver: 200 }), false);
});

test('every screen reads the same rule: grid, apartment file, month picker and owner portal', () => {
    assert.match(read('js/render.js'), /isMonthNoDue\(resident, getCurrentMonth\(\)\)/);
    assert.match(read('js/render.js'), /key: 'nodue', label: 'لا مستحق'/);
    assert.match(read('js/render.js'), /countOf\(\['nodue'\]\)/);
    assert.match(read('js/crud.js'), /label: 'لا مستحق'/);
    assert.match(read('js/crud.js'), /apt-file-pill">لا مستحق/);
    assert.match(stateSource, /isMonthNoDue\(resident, month\) \? 'لا مستحق' : 'مسدد'/);
    assert.match(read('js/access.js'), /لا مستحق هذا الشهر/);
    const css = read('css/style.css');
    assert.match(css, /\.apt-tile--nodue/);
    assert.match(css, /\.sheet-status--nodue/);
    assert.match(css, /\.ow-state\.is-nodue/);
});
