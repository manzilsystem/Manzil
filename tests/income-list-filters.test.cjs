const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const partial = fs.readFileSync(path.join(root, 'src', 'partials', 'main-tabs.html'), 'utf8');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const render = fs.readFileSync(path.join(root, 'js', 'render.js'), 'utf8');
const crud = fs.readFileSync(path.join(root, 'js', 'crud.js'), 'utf8');

test('income list exposes month, purpose, cashbox and payment method filters', () => {
    for (const id of ['filterIncomeMonth', 'filterIncomePurpose', 'filterIncomeCashbox', 'filterIncomePaymentMethod', 'searchIncomeInput']) {
        assert.match(partial, new RegExp('id="' + id + '"'));
        assert.match(html, new RegExp('id="' + id + '"'));
    }
    assert.match(partial, /grid-cols-2 md:grid-cols-4/);
});

test('income list totals only the filtered movements and shows a live summary', () => {
    assert.match(render, /items\.reduce\(\(sum, item\) => sum \+ \(Number\(item\.amount\) \|\| 0\), 0\)/);
    assert.match(render, /getElementById\('incomeResultsSummary'\)/);
    assert.match(render, /إجمالي النتائج/);
    assert.match(render, /عدد الحركات/);
});

test('income filters preserve unknown legacy payment methods without guessing', () => {
    assert.match(render, /item\.paymentMethod \|\| '__unspecified__'/);
    assert.match(render, /paymentMethod === '__unspecified__'[\s\S]*?!item\.paymentMethod/);
});

test('distributed payment batches are grouped without losing per-line receipt and edit actions', () => {
    assert.match(render, /function getIncomeListBatchKey\(item\)/);
    assert.match(render, /دفعة مجمعة/);
    assert.match(render, /renderIncomeListRow\(item, resident/);
    assert.match(render, /data-action="openIncomeReceiptModal" data-args='\$\{esc\(JSON\.stringify\(\[String\(i\.id\)\]\)\)\}'/);
    assert.match(render, /data-action="sendIncomeReceiptOnWhatsApp" data-args='\$\{esc\(JSON\.stringify\(\[String\(i\.id\)\]\)\)\}'/);
    assert.match(render, /data-action="openIncomeEditModal" data-args='\$\{esc\(JSON\.stringify\(\[String\(i\.id\)\]\)\)\}'/);
});

test('income list numbers every entry and numbers the lines inside a distributed batch', () => {
    assert.match(crud, /function getIncomeBatchPosition\(payment\)/);
    assert.match(render, /const entryNumber = groupIndex \+ 1/);
    assert.match(render, /renderIncomeListRow\(first, resident, String\(entryNumber\)\)/);
    assert.match(render, /getIncomeBatchPosition\(item\)/);
    assert.match(render, /rowIndexLabel/);
});

test('getIncomeBatchPosition parses the line index of a distributed payment and ignores other notes', () => {
    const api = vm.runInNewContext(`${crud}\n({ getIncomeBatchPosition })`, {}, { filename: 'js/crud.js' });
    const position = item => JSON.stringify(api.getIncomeBatchPosition(item));
    assert.equal(position({ notes: 'دفعة موزعة AB12CD (2/3)' }), '{"index":2,"total":3}');
    assert.equal(position({ notes: 'دفعة موزعة AB12CD (2/3) · نظافة المبنى' }), '{"index":2,"total":3}');
    assert.equal(position({ notes: 'اشتراك شهري' }), 'null');
    assert.equal(position({ notes: '' }), 'null');
    assert.equal(position(null), 'null');
});

test('distributed batch header exposes whole-batch receipt actions', () => {
    assert.match(render, /data-action="openIncomeReceiptModal" data-args='\$\{esc\(JSON\.stringify\(\[String\(first\.id\)\]\)\)\}'/);
    assert.match(render, /data-action="sendIncomeReceiptOnWhatsApp" data-args='\$\{esc\(JSON\.stringify\(\[String\(first\.id\)\]\)\)\}'/);
    assert.match(render, /عرض إيصال الدفعة كاملًا/);
});

// بند د٥ من مراجعة صاحب المشروع: الرقم التسلسلي جنب رقم الشقة اتشال من صف التحصيلات —
// رقم الشقة لوحده بيعرّف الصف. التست بقى يقفل الغياب بدل الوجود.
test('the income row carries no serial number beside the apartment badge', () => {
    assert.doesNotMatch(render, /min-w-\[1\.75rem\] text-center shrink-0/);
    assert.match(render, /const indexBadge = '';/);
});

test('income results summary renders as KPI tiles and row amounts carry the currency unit', () => {
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    assert.match(render, /class="income-stat"/);
    assert.match(render, /class="income-stat income-stat-total"/);
    assert.match(render, /income-stat-label">عدد الحركات/);
    assert.match(render, /income-stat-label">إجمالي النتائج/);
    assert.match(render, /\$\{fmtNum\(i\.amount\)\} <span class="text-xs font-bold">ج\.م<\/span>/);
    assert.match(css, /#incomeResultsSummary \.income-stat \{/);
    assert.match(css, /#incomeResultsSummary \.income-stat-total \.income-stat-value\{?\s*\{?\s*color: var\(--state-success\)/);
});

test('long income notes wrap instead of being truncated', () => {
    const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');
    assert.match(render, /income-note/);
    assert.doesNotMatch(render, /income-note[^"]*truncate|truncate[^"]*income-note/);
    assert.match(css, /#incomeCardsList \.income-note \{ overflow-wrap: anywhere; \}/);
});

test('income list pages long results behind a show-more button to cut scrolling', () => {
    assert.match(render, /INCOME_LIST_PAGE_SIZE = 6/);
    assert.match(render, /data-action="renderIncomeTable" data-args='\[\{"more":true\}\]'/);
    assert.match(render, /عرض المزيد \(\$\{fmtNum\(remainingGroups\)\}\)/);
    assert.match(render, /allGroups\.slice\(0, incomeListVisibleGroups\)/);
    assert.match(render, /income-more-btn/);
});

test('income selects collapse behind a filters toggle while search stays visible', () => {
    for (const src of [partial, html]) {
        assert.match(src, /id="incomeFiltersToggle"/);
        assert.match(src, /id="incomeFiltersMore"/);
        assert.match(src, /aria-controls="incomeFiltersMore"/);
    }
    assert.match(render, /function toggleIncomeFilters\(\)/);
    assert.match(render, /aria-expanded/);
    assert.match(render, /function updateIncomeFiltersToggleBadge\(\)/);
});

// بند د٤: التحصيلات كانت مرتبة بالشقة بس. خيار «الأحدث أولًا» بيترتب بالتاريخ (وبعدين المعرّف
// كفاصل ثابت) والافتراضي لسه بالشقة.
test('the income list offers a newest-first order next to the filters', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'partials', 'main-tabs.html'), 'utf8');
    assert.match(html, /id="filterIncomeSort"[^>]*data-action="renderIncomeTable"/);
    assert.match(html, /<option value="newest">الأحدث أولًا<\/option>/);
    assert.match(render, /const sortMode = \/\*\* @type \{HTMLSelectElement\} \*\/ \(document\.getElementById\('filterIncomeSort'\)\)\?\.value \|\| '';/);
    assert.match(render, /if \(sortMode === 'newest'\) \{/);
    assert.match(render, /String\(b\.date \|\| ''\)\.localeCompare\(String\(a\.date \|\| ''\)\)/);
});
