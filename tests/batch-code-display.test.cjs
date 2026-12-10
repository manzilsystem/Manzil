const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const digits = require('./helpers/digits.cjs');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const state = read('js/state.js');
const render = read('js/render.js');
const cashbox = read('js/cashbox.js');
const crud = read('js/crud.js');

function extract(source, name) {
    const start = source.indexOf(`function ${name}(`);
    assert.ok(start >= 0, `${name} must exist`);
    const end = source.indexOf('\n}', start) + 2;
    return source.slice(start, end);
}

const auditApi = vm.runInNewContext(
    extract(render, 'auditDetailsForDisplay') + '\n({ auditDetailsForDisplay })',
    { toArabicDigits: digits.toArabicDigits },
    { filename: 'js/render.js' }
);
const stripApi = vm.runInNewContext(
    extract(state, 'stripIncomeBatchNote') + '\n({ stripIncomeBatchNote })',
    {},
    { filename: 'js/state.js' }
);

test('the audit log drops the internal batch code and keeps the readable details', () => {
    const shown = auditApi.auditDetailsForDisplay('أحمد - شقة 3 - 100 ج.م - كاش - الخزنة الرئيسية - 2 شهر - C9D417AC1AD1');
    assert.doesNotMatch(shown, /C9D417AC1AD1/);
    assert.match(shown, /الخزنة الرئيسية/);
    assert.match(shown, /٢ شهر/);
    assert.doesNotMatch(shown, /[٠-٩]?[A-F][٠-٩]/, 'no Arabic digit may sit inside a code');
});

test('a plain number at the end of the details is never mistaken for a batch code', () => {
    assert.equal(auditApi.auditDetailsForDisplay('كهرباء - 123456'), 'كهرباء - ١٢٣٤٥٦');
    assert.equal(auditApi.auditDetailsForDisplay('كهرباء - 500'), 'كهرباء - ٥٠٠');
    assert.equal(auditApi.auditDetailsForDisplay(''), '—');
});

test('cashbox collections show the manager note, never the batch code', () => {
    assert.equal(stripApi.stripIncomeBatchNote('دفعة موزعة C9D417AC1AD1 (1/2) · دفع سريع'), 'دفع سريع');
    assert.equal(stripApi.stripIncomeBatchNote('دفعة موزعة C9D417AC1AD1 (2/2)'), '');
    assert.equal(stripApi.stripIncomeBatchNote('دفع سريع'), 'دفع سريع');
    assert.match(cashbox, /const displayNote = typeof stripIncomeBatchNote === 'function'/);
    assert.match(cashbox, /notes: displayNote\(item\.notes\)/);
});

test('the screens go through the display helpers, and the stored record stays traceable', () => {
    assert.match(render, /esc\(auditDetailsForDisplay\(entry\.details\)\)/);
    assert.match(cashbox, /notes: displayNote\(item\.notes\)/);
    // كود الدفعة يفضل مخزّن في سجل التدقيق عشان يربط البنود ببعضها؛ اللي بيتشال هو العرض بس.
    assert.match(crud, /\$\{arMonthsLabel\(allocation\.allocations\.length, \{ raw: true \}\)\} - \$\{paymentReference\}`/);
});
