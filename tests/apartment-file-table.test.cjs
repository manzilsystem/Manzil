const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const crud = read('js/crud.js');
const css = read('css/style.css');
const dsComponents = read('css/ds-components.css');

/** جدول «حساب الشهور» في ملف الشقة: من أول بناء الصفوف لآخر الجدول في الـ HTML. */
function monthsBlock() {
    const start = crud.indexOf('const monthRowsHtml = monthRows.map(row => {');
    assert.ok(start > -1, 'the months table rows are missing');
    return crud.slice(start, crud.indexOf('</table>', start) + '</table>'.length);
}

test('the apartment file months table uses the shared ds-table component', () => {
    const block = monthsBlock();
    assert.match(block, /<div class="ds-table-wrap ds-table-wrap--cards" role="region" aria-label="حساب الشهور" tabindex="0">/);
    assert.match(block, /<table class="ds-table ds-table--wrap ds-table--cards">/);
    assert.match(block, /<th scope="col">الشهر<\/th>/);
    assert.match(block, /<th scope="col" class="ds-num">المستحق<\/th>/);
    assert.match(block, /<th scope="col" class="ds-num">المدفوع<\/th>/);
    assert.match(block, /<th scope="col">الحالة<\/th>/);
});

test('every month cell carries its own label for the phone card layout', () => {
    const block = monthsBlock();
    assert.match(block, /<td data-label="الشهر">/);
    assert.match(block, /<td class="ds-num" data-label="المستحق">/);
    assert.match(block, /<td class="ds-num" data-label="المدفوع">/);
    assert.match(block, /<td data-label="الحالة">/);
    // الأرقام بتتصف على ناحية النهاية وبأرقام ثابتة العرض من الـ DS، مش كلاس .num القديم.
    assert.doesNotMatch(block, /<td class="num">/);
});

test('the old one-off table styles are gone with the markup', () => {
    assert.doesNotMatch(crud, /class="apt-file-table"/);
    assert.doesNotMatch(css, /\.apt-file-table/);
    assert.match(dsComponents, /\.ds-table-wrap \{/);
});
