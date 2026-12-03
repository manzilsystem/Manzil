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
    assert.match(render, /if \(text === '٠'\) el\.innerHTML = /);
    assert.match(render, /setFigure\(document\.getElementById\('totalIncomeDisplay'\), lifetimeIncome\)/);
    assert.match(render, /setFigure\(document\.getElementById\('totalExpenseDisplay'\), lifetimeExpense\)/);
    assert.match(render, /setFigure\(netEl, net\)/);
    assert.match(render, /setFigure\(paidEl, currentMonthPaid\)/);
    assert.match(render, /\$\{fmtNum\(arrearsTotal\) === '٠' \? '<span class="fig-zero">٠<\/span>' : fmtNum\(arrearsTotal\)\}/);
    assert.match(render, /\$\{fmtNum\(debt\.totalDebt\) === '٠' \? '<span class="fig-zero">٠<\/span>' : fmtNum\(debt\.totalDebt\)\}/);
});
