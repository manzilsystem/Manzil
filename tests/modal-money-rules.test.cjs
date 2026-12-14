const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const crud = fs.readFileSync(path.join(root, 'js/crud.js'), 'utf8');
const state = fs.readFileSync(path.join(root, 'js/state.js'), 'utf8');

test('one money ceiling, shared by the collection and the expense screens', () => {
    // A single numeric(12,2) bound, and the wording is built from it rather than typed twice.
    assert.match(state, /const MONEY_FIELD_CEILING = 9999999999\.99;/);
    assert.match(state, /function moneyCeilingMessage\(\)/);
    assert.doesNotMatch(crud, /9999999999/);
    assert.doesNotMatch(crud, /الحد الأقصى ٩٬٩٩٩/);
});

test('the expense save itself refuses a third decimal and anything past the ceiling', () => {
    // The field catches both in the normal path; the save has to refuse them too, so a
    // programmatic or assistant-driven submit cannot store a figure the field would reject.
    assert.match(crud, /const amountField = \/\*\* @type \{any\} \*\/ \(document\.getElementById\('expenseAmount'\)\);/);
    assert.match(crud, /exceedsMoneyCeiling\(amountField\.value\) \|\| exceedsTwoDecimals\(amountField\.value\)/);
    assert.match(crud, /refreshNumberFieldValidity\(amountField\);/);
    assert.match(crud, /amountField\.focus\(\);\s*\n\s*return;/);
});

test('an empty subscription box on a new apartment saves zero and says so on screen', () => {
    // الخانة بتفتح فاضية (قرار ١٣ ديسمبر: مفيش اشتراك افتراضي ثابت)، فمفيش رقم بيتحفظ من غير ما المدير يكتبه.
    assert.match(crud, /amountInput\.value = '';/);
    assert.doesNotMatch(crud, /amountInput\.value = state\.defaultSubscription/);
    // Clearing the box saves zero, not the hidden default.
    assert.match(crud, /const monthlyAmount = amountInput === '' \? 0 : Number\(amountInput\);/);
    assert.doesNotMatch(crud, /amountInput === '' \? Number\(state\.defaultSubscription\)/);
    // And the wording under the field names what the empty box will save.
    assert.match(crud, /const RESIDENT_EMPTY_AMOUNT_HELP = 'فاضي = هيتحفظ صفر، والشقة مش هيكون عليها اشتراك شهري\.'/);
    assert.match(crud, /function syncResidentAmountHelp\(\)/);
    assert.match(crud, /amountInput\.addEventListener\('input', run\)/);
    assert.match(crud, /wireResidentAmountHelp\(\);\s*\n\s*syncResidentAmountHelp\(\);/);
    // The edit copy still explains the history rule and is not overwritten by the empty-box note.
    assert.match(crud, /if \(!amountInput \|\| !amountHelp \|\| editingResidentId\) return;/);
});
