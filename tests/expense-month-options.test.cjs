const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const root = path.join(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const renderSource = fs.readFileSync(path.join(root, 'js', 'render.js'), 'utf8');

function loadState(fixedNow) {
    class FixedDate extends Date {
        constructor(...args) { super(...(args.length ? args : [fixedNow])); }
        static now() { return fixedNow.getTime(); }
    }
    return vm.runInNewContext(
        `${stateSource}\n({ getBuildingMonthOptions, getExpenseMonthOptions })`,
        { Date: FixedDate },
        { filename: 'expense-month-options.js' }
    );
}

test('expense month options include the next month while building options do not', () => {
    const { getBuildingMonthOptions, getExpenseMonthOptions } = loadState(new Date('2024-11-15T12:00:00.000Z'));
    const expenseMonths = getExpenseMonthOptions(12);
    assert.ok(expenseMonths.includes('ديسمبر 2024'), 'expense options should include next month');
    assert.ok(!expenseMonths.includes('يناير 2025'), 'expense options should not reach two months ahead');
    assert.ok(!getBuildingMonthOptions(12).includes('ديسمبر 2024'), 'shared building options stay capped at the current month');
});

test('next month rolls over the year boundary', () => {
    const { getExpenseMonthOptions } = loadState(new Date('2024-12-10T12:00:00.000Z'));
    const expenseMonths = getExpenseMonthOptions(12);
    assert.ok(expenseMonths.includes('يناير 2025'), 'December should offer January of the next year');
    assert.equal(expenseMonths[expenseMonths.length - 1], 'يناير 2025', 'next month sorts last');
});

test('next month is not duplicated when records already reference it', () => {
    const fixed = new Date('2024-11-15T12:00:00.000Z');
    class FixedDate extends Date {
        constructor(...args) { super(...(args.length ? args : [fixed])); }
        static now() { return fixed.getTime(); }
    }
    const { getExpenseMonthOptions } = vm.runInNewContext(
        `${stateSource}\nstate.expenses.push({ id: 'e1', month: 'ديسمبر 2024' });\n({ getExpenseMonthOptions })`,
        { Date: FixedDate },
        { filename: 'expense-month-options-dupe.js' }
    );
    const expenseMonths = getExpenseMonthOptions(12);
    assert.equal(expenseMonths.filter(m => m === 'ديسمبر 2024').length, 1);
});

test('only the expense month select uses the extended options', () => {
    assert.match(renderSource, /getExpenseMonthOptions\(12\)/, 'populateSelects should build extended expense options');
    assert.match(renderSource, /id === 'expenseMonth' \? expenseMonths : months/, 'only expenseMonth gets the extended list');
});
