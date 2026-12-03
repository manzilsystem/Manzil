const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const stateSource = read('js/state.js');
const html = read('index.html');

// الشاشة عربية، وفقاعة المتصفح بتاعة الحقل بتاخد لغتها من المتصفح مش من الصفحة.
// الرسالة لازم تيجي من التطبيق، وإلا المدير بيقرا «Please enter a number.» في شاشة عربية.
function loadHelpers() {
    const start = stateSource.indexOf('const ARABIC_VALIDATION_MESSAGES');
    const end = stateSource.indexOf('function refreshNumberFieldValidity', start);
    assert.notEqual(start, -1, 'the Arabic validation table must exist in state.js');
    assert.notEqual(end, -1);
    const sandbox = {
        toArabicDigits: value => String(value == null ? '' : value).replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]),
        String
    };
    vm.runInNewContext(stateSource.slice(start, end) + '\n({ arabicValidationMessage, arabicRangeMessage, ARABIC_VALIDATION_MESSAGES })', sandbox, { filename: 'js/state.js' });
    return sandbox;
}

function field(validity, extra = {}) {
    return {
        validity,
        type: extra.type || 'text',
        minLength: -1,
        maxLength: -1,
        getAttribute: name => (name in extra ? String(extra[name]) : null)
    };
}

test('a missing required value is reported in Arabic', () => {
    const { arabicValidationMessage } = loadHelpers();
    assert.equal(arabicValidationMessage(field({ valueMissing: true })), 'الحقل ده مطلوب.');
});

test('an email field and a pattern field each get their own Arabic wording', () => {
    const { arabicValidationMessage } = loadHelpers();
    assert.equal(arabicValidationMessage(field({ typeMismatch: true }, { type: 'email' })), 'اكتب بريدًا صحيحًا.');
    assert.equal(arabicValidationMessage(field({ patternMismatch: true })), 'الصيغة غير صحيحة.');
});

test('a number that cannot be read is reported in Arabic', () => {
    const { arabicValidationMessage } = loadHelpers();
    assert.equal(arabicValidationMessage(field({ badInput: true })), 'اكتب رقمًا صحيحًا.');
});

test('a range message names the field own bound, in Arabic digits', () => {
    const { arabicRangeMessage } = loadHelpers();
    assert.equal(arabicRangeMessage(field({ rangeUnderflow: true }, { min: '0' })), 'القيمة لازم تكون ٠ أو أكثر.');
    assert.equal(arabicRangeMessage(field({ rangeOverflow: true }, { max: '999999' })), 'القيمة لازم تكون ٩٩٩٩٩٩ أو أقل.');
    assert.equal(arabicRangeMessage(field({ stepMismatch: true })), 'القيمة مش على الخطوات المسموحة.');
});

test('short and long values count in Arabic digits', () => {
    const { arabicValidationMessage } = loadHelpers();
    assert.equal(arabicValidationMessage({ ...field({ tooShort: true }), minLength: 6 }), 'لازم ٦ حرف على الأقل.');
    assert.equal(arabicValidationMessage({ ...field({ tooLong: true }), maxLength: 8 }), 'الحد الأقصى ٨ حرف.');
});

test('no English wording is left in the validity code', () => {
    const code = stateSource.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.equal(code.includes('Please enter a number'), false);
    assert.equal(code.includes('mirror.validationMessage'), false);
});

test('the hook is installed on the document, not only declared', () => {
    assert.match(stateSource, /function installArabicValidationMessages/);
    assert.match(stateSource, /typeof document !== 'undefined' && document && typeof document\.addEventListener === 'function'\) installArabicValidationMessages\(document\);/);
});

test('the login and PIN fields are covered by the hook (required, no English oninvalid)', () => {
    for (const id of ['authIdentifier', 'authPassword', 'currentOwnerPin', 'newOwnerPin']) {
        const tag = html.match(new RegExp(`<input[^>]*id="${id}"[^>]*>`));
        assert.ok(tag, `${id} must exist in index.html`);
        assert.ok(tag[0].includes('required'), `${id} is a required field`);
        assert.equal(/oninvalid="[^"]*[A-Za-z]{4,}/.test(tag[0]), false, `${id} must not carry an English oninvalid`);
    }
});
