const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const partial = read('src/partials/main-tabs.html');
const html = read('index.html');
const render = read('js/render.js');
const app = read('js/app.js');

test('the income screen offers both views and keeps the cards as the default', () => {
    for (const id of ['incomeViewSwitch', 'incomeViewCardsBtn', 'incomeViewTableBtn', 'incomeCardsList', 'incomeTableWrap']) {
        assert.match(partial, new RegExp(`id="${id}"`), `${id} must exist in the income partial`);
        assert.match(html, new RegExp(`id="${id}"`), `${id} must exist in the generated page`);
    }
    assert.match(partial, /id="incomeViewCardsBtn"[^>]*aria-pressed="true"/);
    assert.match(partial, /id="incomeViewTableBtn"[^>]*aria-pressed="false"/);
    assert.match(partial, /class="ds-viewswitch"/);
    assert.match(app, /'setIncomeView'/);
});

test('the chosen view is stored on the device and read back on every render', () => {
    assert.match(render, /const INCOME_VIEW_PREF = 'incomeView'/);
    assert.match(render, /function uiPrefsApi\(\)/);
    assert.match(render, /api\.write\(\{ incomeView: next \}\)/);
    assert.match(render, /function getIncomeView\(\)/);
    assert.match(render, /function applyIncomeView\(view\)/);
    assert.match(render, /function setIncomeView\(view\)/);
    // الرسم بيقرأ العرض المختار قبل ما يوزّع على الكونتينرات
    assert.match(render, /const view = getIncomeView\(\);[\s\S]*?applyIncomeView\(view\);/);
});

test('normalizeIncomeView treats everything except the table as cards', () => {
    const source = render.match(/function normalizeIncomeView\(value\) \{[\s\S]*?\n\}/);
    assert.ok(source, 'normalizeIncomeView must exist');
    const normalize = new Function(`${source[0]}; return normalizeIncomeView;`)();
    assert.equal(normalize('table'), 'table');
    assert.equal(normalize('cards'), 'cards');
    assert.equal(normalize(''), 'cards');
    assert.equal(normalize(undefined), 'cards');
    assert.equal(normalize('grid'), 'cards');
});

test('both views print the same amounts and the same total', () => {
    // نفس الدالة المنسّقة ونفس لافتة العملة في العرضين
    assert.match(render, /class="ds-amount ds-amount--income ds-amount--sm whitespace-nowrap">\$\{fmtMoneyExact\(i\.amount\)\} <span class="ds-amount__currency">ج\.م<\/span>/);
    // الجدول بقى بيطبع نفس الشكل بالظبط (نفس الكلاس ونفس سبان العملة) بدل «رقم ج.م» نص واحد
    assert.match(render, /data-label="المبلغ"><span class="ds-amount ds-amount--income ds-amount--sm">\$\{fmtMoneyExact\(item\.amount\)\} <span class="ds-amount__currency">ج\.م<\/span><\/span><\/td>/);
    // الإجمالي بيتحسب من نفس الحركات المفلترة في الكروت والجدول
    const totals = [...render.matchAll(/reduce\(\(sum, item\) => sum \+ \(Number\(item\.amount\) \|\| 0\), 0\)/g)];
    assert.ok(totals.length >= 2, 'the filtered total must be computed the same way in both views');
    assert.match(render, /الإجمالي \(\$\{arabicCount\(items\.length, DASH_MOVE_FORMS\)\}\)/);
});

test('the table view keeps the per-entry actions the cards have', () => {
    for (const action of ['openIncomeReceiptModal', 'sendIncomeReceiptOnWhatsApp', 'openIncomeEditModal', 'deleteIncome']) {
        assert.match(render, new RegExp(`action: '${action}'`), `${action} must stay reachable from the table view`);
    }
});

test('the table view is paginated instead of dumping every movement', () => {
    assert.match(render, /const INCOME_TABLE_PAGE_SIZE = 100/);
    assert.match(render, /incomeTableVisibleRows = more[\s\S]*?incomeTableVisibleRows \+ INCOME_TABLE_PAGE_SIZE/);
    assert.match(render, /items\.slice\(0, incomeTableVisibleRows\)/);
});
