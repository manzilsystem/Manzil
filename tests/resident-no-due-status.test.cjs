const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js/render.js'), 'utf8');

function load(due) {
    const start = source.indexOf('function isResidentNoDueThisMonth');
    const end = source.indexOf('\n}\n', start) + 3;
    const sandbox = { getCurrentMonth: () => 'نوفمبر ٢٠٢٦', getMonthlyDueAmountForMonth: () => due, Number };
    return vm.runInNewContext(source.slice(start, end) + '\nisResidentNoDueThisMonth', sandbox);
}

test('a flat with a 0 subscription and no payment owes nothing: «لا مستحق»', () => {
    assert.equal(load(0)({}, 0), true);
});

test('a flat that paid, or whose month is covered (due above 0), is not «لا مستحق»', () => {
    assert.equal(load(0)({}, 50), false);
    assert.equal(load(200)({}, 0), false);
    assert.equal(load(200)({}, 200), false);
});

test('the list, the chips and the profile all use the no-due status and keep «مسدد» for paid flats', () => {
    assert.match(source, /key: 'nodue', label: 'لا مستحق'/);
    assert.match(source, /countOf\(\['nodue'\]\)/);
    assert.equal((source.match(/isResidentNoDueThisMonth\(/g) || []).length, 3);
    assert.match(source, /key: 'paid', label: 'مسدد'/);
});
