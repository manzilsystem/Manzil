const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// تأكيد الحركات المالية: بالأرقام، والافتراضي إلغاء. تسجيل تحصيل أو مصروف جديد
// ما بيسألش، لأن التطبيق بيعرض إيصال بعدها.

function slice(source, startToken, endToken) {
    const start = source.indexOf(startToken);
    assert.ok(start > -1, `${startToken} must exist`);
    const end = source.indexOf(endToken, start + startToken.length);
    assert.ok(end > start, `${endToken} must follow ${startToken}`);
    return source.slice(start, end);
}

const cashbox = read('js/cashbox.js');
const crud = read('js/crud.js');

test('a cash transfer confirms with the amount, both boxes and the balance after it', () => {
    const fn = cashbox.slice(cashbox.indexOf('async function submitCashTransfer'));
    const confirmBlock = fn.slice(fn.indexOf('if (!cashTransferPendingRequestId && typeof appConfirmRecord'), fn.indexOf('cashTransferSaving = true'));
    assert.ok(confirmBlock.length > 0, 'the transfer must confirm before saving');
    for (const part of ['fmtMoney(amount)', 'getCashAccountLabel(fromAccountCode)', 'getCashAccountLabel(toAccountCode)', 'available - amount']) {
        assert.ok(confirmBlock.includes(part), `the transfer confirmation must include ${part}`);
    }
    assert.match(confirmBlock, /tone: 'neutral'/);
    assert.match(confirmBlock, /focusCancel: true/);
    // مرة واحدة بس: إعادة المحاولة لنفس الطلب ما بتسألش تاني.
    assert.match(confirmBlock, /if \(!cashTransferPendingRequestId/);
});

test('editing an existing collection confirms the old and new numbers', () => {
    const fn = slice(crud, 'async function handleIncomeEditSubmit', 'async function ');
    assert.match(fn, /title: 'تأكيد تعديل التحصيل'/);
    assert.match(fn, /المبلغ من \$\{fmtMoney\(previousAmount\)\} إلى \$\{fmtMoney\(amountCents \/ 100\)\}/);
    assert.match(fn, /الشهر من \$\{displayMonth\(payment\.month\)\}/);
    assert.match(fn, /الصندوق من \$\{getCashAccountLabel/);
    assert.match(fn, /tone: 'neutral'/);
    assert.match(fn, /focusCancel: true/);
    assert.match(fn, /if \(confirmed !== true\) return;/, 'cancelling must stop the save');
});

test('editing an existing expense confirms the old and new numbers', () => {
    const fn = slice(crud, 'async function handleExpenseSubmit', 'async function ');
    const block = fn.slice(fn.indexOf('تعديل مصروف موجود'), fn.indexOf("crudBeginAssistantOperationCommit('expense')"));
    assert.ok(block.length > 0, 'the expense edit must confirm before saving');
    assert.match(block, /if \(existingExpense && typeof appConfirmRecord === 'function'\)/);
    assert.match(block, /title: 'تأكيد تعديل المصروف'/);
    assert.match(block, /tone: 'neutral'/);
    assert.match(block, /focusCancel: true/);
});

test('a new collection or expense never asks for confirmation', () => {
    // مسار الإنشاء في نفس الدالة ما بيدخلش على التأكيد: الشرط مربوط بـexistingExpense.
    const expenseFn = slice(crud, 'async function handleExpenseSubmit', 'async function ');
    const guard = expenseFn.indexOf('if (existingExpense && typeof appConfirmRecord');
    const createPush = expenseFn.indexOf('state.expenses.push(');
    assert.ok(guard > -1 && createPush > guard, 'the guard must sit before the save, and only for edits');
    const incomeCreate = slice(crud, 'async function handleIncomeSubmit', 'async function ');
    assert.ok(!incomeCreate.includes('appConfirmRecord'), 'recording a new collection must not ask');
});

test('editing owner data confirms exactly what changes', () => {
    const fn = slice(crud, 'async function handleResidentSubmit', 'async function ');
    const block = fn.slice(fn.indexOf('تعديل بيانات مالك موجود'), fn.indexOf('const unchangedLegacyLocation'));
    assert.ok(block.length > 0, 'the owner edit must confirm before saving');
    assert.match(block, /if \(existingResident && typeof appConfirmRecord === 'function'\)/);
    assert.match(block, /الاسم من/);
    assert.match(block, /رقم الشقة من/);
    assert.match(block, /tone: 'neutral'/);
    assert.match(block, /focusCancel: true/);
    assert.match(block, /if \(confirmed !== true\) return;/);
    // شقة جديدة ما بتسألش
    assert.match(block, /if \(changes\.length\)/, 'only real changes ask for confirmation');
});
