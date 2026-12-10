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
const vm = require('node:vm');
const test = require('node:test');

const crud = fs.readFileSync(path.join(__dirname, '..', 'js', 'crud.js'), 'utf8');
const start = crud.indexOf('function paymentNoteForDisplay(');
const end = crud.indexOf('\n}', start) + 2;
assert.ok(start >= 0 && end > start, 'the display helper must exist');
const helper = crud.slice(start, end);

const toArabic = value => String(value).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
const countHelpers = require('./helpers/digits.cjs');
const api = vm.runInNewContext(helper + '\n({ paymentNoteForDisplay })', { toArabicDigits: toArabic, arMonthsLabel: countHelpers.arMonthsLabel }, { filename: 'js/crud.js' });

test('a distributed payment reads as words, never as the internal code', () => {
    assert.equal(api.paymentNoteForDisplay('دفعة موزعة 6CCCFB62E46F (1/1)'), 'دفعة موزعة على شهر واحد · الجزء ١ من ١');
    assert.equal(api.paymentNoteForDisplay('دفعة موزعة 6CCCFB62E46F (2/3)'), 'دفعة موزعة على ٣ شهور · الجزء ٢ من ٣');
    assert.doesNotMatch(api.paymentNoteForDisplay('دفعة موزعة 6CCCFB62E46F (1/1)'), /6CCCFB62E46F|\(1\/1\)/);
});

test('a readable note after the code survives, and an ordinary note is left alone', () => {
    assert.equal(api.paymentNoteForDisplay('دفعة موزعة ABC123DEF456 (1/2) · دفع سريع'), 'دفعة موزعة على شهرين · الجزء ١ من ٢ · دفع سريع');
    assert.equal(api.paymentNoteForDisplay('دفع سريع'), 'دفع سريع');
    assert.equal(api.paymentNoteForDisplay(''), '');
});

test('the apartment file and every export use the readable note', () => {
    assert.match(crud, /esc\(paymentNoteForDisplay\(payment\.notes\)\)/);
    const reports = __readReportsBundle();
    assert.match(reports, /statementPdfCell\(esc\(paymentNoteLabel\(payment\.notes\) \|\| '—'\)\)/);
    assert.match(reports, /function paymentNoteLabel\(note\) \{[\s\S]{0,160}typeof paymentNoteForDisplay === 'function' \? paymentNoteForDisplay\(note\)/);
    assert.doesNotMatch(reports, /statementPdfCell\(esc\(payment\.notes \|\| '—'\)\)/);
});
