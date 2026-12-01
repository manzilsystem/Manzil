const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const crud = fs.readFileSync(path.join(root, 'js/crud.js'), 'utf8');

test('expense form provides a live review of all fields before saving', () => {
    for (const id of ['expensePreview', 'expensePreviewSummary', 'expensePreviewDetails', 'expenseSubmitButton']) {
        assert.ok(html.includes(`id="${id}"`), id);
    }
    for (const handler of ['expenseTitle', 'expenseAmount', 'expenseCategory', 'expenseMonth', 'expenseNotes']) {
        const element = html.slice(html.indexOf(`id="${handler}"`), html.indexOf('>', html.indexOf(`id="${handler}"`)) + 1);
        assert.match(element, /(?:data-on="input"|data-on="change") data-action="previewExpense"/);
    }
    assert.match(crud, /function previewExpense\(\)/);
    assert.match(crud, /summary\.textContent = `معاينة المصروف/);
});

test('expense submit prevents concurrent duplicate submissions and resets preview only after save', () => {
    assert.match(crud, /if \(!requireManager\(\) \|\| expenseSaving\) return/);
    assert.match(crud, /expenseSaving = true/);
    assert.match(crud, /expenseSaving = false/);
    assert.match(crud, /expensePreview.*classList\.add\('hidden'\)/);
});


test('expense records can be edited and the previous account amount is credited during validation', () => {
    assert.match(crud, /function openExpenseModal\(options = \{\}\)/);
    assert.match(crud, /if \(options\.showModal !== false\) openModal\('expenseModal'\)/);
    assert.match(crud, /function openExpenseEditModal\(id\)/);
    assert.match(crud, /state\.expenses = state\.expenses\.map\(item => item\.id === editingExpenseId/);
    assert.match(crud, /getCashAccountBalance\(cashAccountCode\) \+\s*\(existingExpense && \(existingExpense\.cashAccountCode \|\| 'main'\) === cashAccountCode/);
    assert.match(html, /data-on="click" data-action="openExpenseModal"/);
    assert.match(crud, /تعديل المصروف/);
});

test('expense preview shows the month spending already taken from the selected fund', () => {
    assert.match(crud, /const monthFundExpenses = state\.expenses/);
    assert.match(crud, /item\.month === month && \(item\.cashAccountCode \|\| 'main'\) === cashAccountCode && item\.id !== editingExpenseId/);
    assert.match(crud, /مصروفات الشهر من الصندوق/);
});

test('expense over the main vault requires an explicit confirmation recorded in the audit log', () => {
    assert.match(html, /id="expenseOverdraftRow"[\s\S]*?class="hidden/);
    assert.match(html, /id="expenseOverdraftConfirm"[\s\S]*?data-on="change" data-action="previewExpense"/);
    assert.match(html, /id="expenseOverdraftConfirm"[\s\S]*?تأكيدًا صريحًا|سيُسجَّل هذا التأكيد في سجل التدقيق/);
    assert.match(crud, /function resetExpenseOverdraft\(\)/);
    assert.match(crud, /const mainOverdraft = cashAccountCode === 'main' && Number\.isFinite\(amount\) && balanceAfter < -0\.000001/);
    assert.match(crud, /if \(mainOverdraft && !overdraftConfirmed\)/);
    assert.match(crud, /toast\('صرف مبلغ يتجاوز رصيد الخزنة الرئيسية يتطلب تأكيدًا صريحًا\.'/);
    assert.match(crud, /logAction\('تجاوز رصيد الخزنة'/);
});

test('expense preview stays hidden until a category is chosen and the fields have visible labels', () => {
    assert.match(crud, /!amount[^\n]*|amount <= 0 \|\| !month \|\| !category\) \{\s*preview\.classList\.add\('hidden'\)/);
    assert.doesNotMatch(crud, /esc\(category \|\| 'أخرى'\)/);
    for (const label of ['وصف المصروف', 'المبلغ (ج.م)', 'الفئة']) {
        assert.ok(html.includes(`<span class="text-slate-400">${label}`), label);
    }
});
