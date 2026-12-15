const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('index.html');
const render = read('js/render.js');

test('every dashboard number says what it counts, right under the figure', () => {
    assert.match(html, /id="netBalanceDisplay"[\s\S]*?id="otherFundsLabel"/);
    assert.match(html, /id="totalIncomeDisplay"[\s\S]*?id="incomePeriodLabel"/);
    assert.match(html, /id="totalArrearsDisplay"[\s\S]*?id="arrearsSummaryLabel"/);
    const expenseRow = html.slice(html.indexOf('data-args=\'["expenses"]\''), html.indexOf('data-args=\'["paid"]\''));
    assert.match(expenseRow, /id="expensePeriodLabel"[\s\S]*?id="totalExpenseDisplay"/);
});

test('income and expenses answer the current month and keep the all-records total on the line', () => {
    assert.match(render, /incomeLabel\.textContent = `\$\{monthLabel\} · إجمالي كل التحصيلات \$\{labelMoney\(lifetimeIncome\)\}`/);
    assert.match(render, /expenseLabel\.textContent = `\$\{monthLabel\} · إجمالي كل المصروفات \$\{labelMoney\(lifetimeExpense\)\}`/);
    // نفس أساس تقرير الخزنة: الشهر النقدي للحركة (يوم القبض)، مش شهر الاستحقاق.
    assert.match(render, /function dashboardCashMonthOf\(item\) \{[\s\S]*?cashMonthLabelFromIso\(item\?\.date\)[\s\S]*?\|\| String\(item\?\.month \|\| ''\)/);
    assert.match(render, /setFigure\(document\.getElementById\('totalIncomeDisplay'\), dashboardCashMonthTotal\('income', month\)\)/);
    assert.match(render, /setFigure\(document\.getElementById\('totalExpenseDisplay'\), dashboardCashMonthTotal\('expenses', month\)\)/);
});

test('the cash balance card shows the main cashbox and lists the other funds beside it', () => {
    assert.match(render, /const mainBalance = Number\.isFinite\(Number\(balances\.main\)\) \? Number\(balances\.main\) : net;/);
    assert.match(render, /\['development', 'emergency'\][\s\S]*?\.filter\(fund => fund\.value !== 0\)/);
    assert.match(render, /· الإجمالي \$\{labelMoney\(totalFunds\)\}/);
});

test('the subscriptions row reads the one collection figure every screen uses', () => {
    assert.match(render, /const stats = typeof getMonthCollectionStats === 'function'[\s\S]*?: \{ dueCents: 0, paidCents: 0, outstandingCents: 0, rate: null \};/);
    assert.match(render, /setFigure\(document\.getElementById\('duesOutstandingDisplay'\), outstanding\)/);
});
