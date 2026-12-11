const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js/render.js'), 'utf8');
const start = source.indexOf('function expenseDueMonthNote');
const note = vm.runInNewContext(source.slice(start, source.indexOf('\n}\n', start) + 3) + '\nexpenseDueMonthNote', {
    String, Number, Intl, Date,
    monthLabelToKey: label => ({ 'أكتوبر 2026': '2026-10-01', 'نوفمبر 2026': '2026-11-01' })[label] || '',
    displayMonth: label => label,
    formatDate: iso => iso.slice(0, 10),
    esc: value => String(value)
});

test('an expense paid in one month and counted in another says both', () => {
    const html = note({ month: 'أكتوبر 2026', date: '2026-11-03T09:00:00.000Z' });
    assert.match(html, /شهر الاستحقاق أكتوبر 2026 مختلف عن تاريخ الصرف 2026-11-03/);
});

test('same month, missing date or month: no note', () => {
    assert.equal(note({ month: 'نوفمبر 2026', date: '2026-11-03T09:00:00.000Z' }), '');
    assert.equal(note({ month: 'نوفمبر 2026' }), '');
    assert.equal(note({ date: '2026-11-03T09:00:00.000Z' }), '');
});

test('the Cairo day decides: 31 Oct 22:30 UTC is already 1 Nov in Cairo', () => {
    assert.equal(note({ month: 'نوفمبر 2026', date: '2026-10-31T22:30:00.000Z' }), '');
    assert.notEqual(note({ month: 'أكتوبر 2026', date: '2026-10-31T22:30:00.000Z' }), '');
});
