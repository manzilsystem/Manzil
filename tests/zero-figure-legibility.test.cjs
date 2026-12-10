const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('the Arabic zero in a big figure gets its own bigger glyph', () => {
    const css = read('css/style.css');
    const rule = css.match(/\.fig-zero \{[^}]*\}/);
    assert.ok(rule, 'the .fig-zero rule must exist');
    // ‎em عشان الصفر يكبر مع الرقم اللي حواليه (كارت ٣xl مش زي خلية ١١٢).
    assert.match(rule[0], /font-size: 1\.45em/);
    assert.match(rule[0], /line-height: var\(--leading-120\)/);
});

test('the owner figures wrap a lone zero and leave every other amount alone', () => {
    const access = read('js/access.js');
    assert.match(access, /function figureMoney\(value\) \{\s+const text = fmtNum\(value\);\s+return text === '٠' \? '<span class="fig-zero">٠<\/span>' : text;/);
    assert.match(access, /\$\{figureMoney\(paidThisMonth\)\} <small>ج\.م<\/small>/);
    assert.match(access, /\$\{figureMoney\(dueThisMonth\)\} <small>ج\.م<\/small>/);
    assert.match(access, /\$\{figureMoney\(previousArrears\)\} <small>ج\.م<\/small>/);
    assert.doesNotMatch(access, /figureMoneyHtml/);
});

test('the dashboard cards and the apartment sheet wrap only the zero', () => {
    const render = read('js/render.js');
    assert.match(render, /const setFigure = \(el, value, suffix = ' ج\.م'\) => \{/);
    assert.match(render, /el\.innerHTML = `<span class="fig-num">\$\{text === '٠' \? '<span class="fig-zero">٠<\/span>' : text\}<\/span><span class="fig-unit">\$\{suffix\}<\/span>`;/);
    assert.match(render, /setFigure\(document\.getElementById\('totalIncomeDisplay'\), dashboardCashMonthTotal\('income', month\)\)/);
    assert.match(render, /setFigure\(document\.getElementById\('totalExpenseDisplay'\), dashboardCashMonthTotal\('expenses', month\)\)/);
    assert.match(render, /setFigure\(netEl, mainBalance\)/);
    assert.match(render, /setFigure\(rateEl, collectionRate, '٪'\)/);
    assert.match(render, /setFigure\(document\.getElementById\('totalArrearsDisplay'\), arrears\.total\)/);
    assert.match(render, /\$\{fmtNum\(arrearsTotal\) === '٠' \? '<span class="fig-zero">٠<\/span>' : fmtNum\(arrearsTotal\)\}/);
    assert.match(render, /\$\{fmtNum\(debt\.totalDebt\) === '٠' \? '<span class="fig-zero">٠<\/span>' : fmtNum\(debt\.totalDebt\)\}/);
});

test('the headline figures on the other screens wrap a lone zero too', () => {
    const render = read('js/render.js');
    assert.match(render, /function figureZero\(text\) \{\s+return text === '٠' \? '<span class="fig-zero">٠<\/span>' : text;/);
    // إجمالي النتائج وعدد الحركات في التحصيلات والمصروفات
    assert.match(render, /<p class="income-stat-label">عدد الحركات<\/p><p class="income-stat-value">\$\{figureZero\(fmtNum\(items\.length\)\)\}<\/p>/);
    assert.match(render, /<p class="income-stat-label">عدد المصروفات<\/p><p class="income-stat-value">\$\{figureZero\(fmtNum\(items\.length\)\)\}<\/p>/);
    // الإجمالي بقى مبلغ بالشكل الموحّد (.ds-amount) والعملة في span جواه، والصفر لسه بيتكبر
    assert.equal((render.match(/income-stat-value"><span class="ds-amount ds-amount--inherit">\$\{figureZero\(fmtMoneyExact\(total\)\)\} <span class="ds-amount__currency">ج\.م<\/span><\/span>/g) || []).length, 2);
    // أرقام خريطة الشقق: محصّل الشهر وشقق متأخرة
    assert.match(render, /<span>محصّل الشهر<\/span><strong class="is-ok">\$\{figureZero\(fmtMoneyExact\(collected\)\)\}<\/strong>/);
    assert.match(render, /<span>شقق متأخرة<\/span><strong class="\$\{overdueCount > 0 \? 'is-danger' : ''\}">\$\{figureZero\(fmtNum\(overdueCount\)\)\}<\/strong>/);
    // مبالغ الجداول والصفوف ما اتلمستش: لسه fmtNum على طول.
    assert.match(render, /<span class="ds-amount ds-amount--income ds-amount--sm whitespace-nowrap">\$\{fmtMoneyExact\(i\.amount\)\} <span class="ds-amount__currency">ج\.م<\/span>/);
});

test('the cashbox balances wrap a lone zero and put the currency in its own span', () => {
    const cashbox = read('js/cashbox.js');
    assert.match(cashbox, /function setCashboxBalanceFigure\(element, value\) \{/);
    assert.match(cashbox, /const currency = '<span class="ds-amount__currency">ج\.م<\/span>';/);
    assert.match(cashbox, /if \(text === '٠'\) element\.innerHTML = `<span class="fig-zero">٠<\/span> \$\{currency\}`;/);
    assert.match(cashbox, /else element\.innerHTML = `\$\{text\} \$\{currency\}`;/);
    assert.match(cashbox, /setCashboxBalanceFigure\(element, getCashAccountBalance\(code\)\)/);
    assert.match(cashbox, /setCashboxBalanceFigure\(totalElement, totalBalance\)/);
});
