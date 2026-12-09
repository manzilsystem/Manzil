const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// Guard: docs/report-definitions.md هو المصدر الوحيد لتعريفات الحساب. كل تاب تقرير لازم يعلن أساسه في
// REPORT_BASIS بالـid اللي الوثيقة عرّفته، والوثيقة لازم تذكر كل تقرير موجود. تقرير جديد من غير سطر في
// الوثيقة، أو أساس جديد من غير تعريف، بيفشل هنا.
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const definitions = read('docs/report-definitions.md');
const inventory = read('docs/reports-inventory.md');
const tabsHtml = read('src/partials/main-tabs.html');

function loadBasis() {
    const sandbox = {
        console,
        Date,
        setTimeout: () => {},
        document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {} },
        window: {}
    };
    return vm.runInNewContext(
        read('js/reports/core/shared.js') + '\n({ REPORT_BASIS, REPORT_BASIS_IDS, REPORT_BASIS_LABELS, reportBasisLine })',
        sandbox,
        { filename: 'report-definitions.js' }
    );
}

const reportTabs = [...new Set([...tabsHtml.matchAll(/data-report-nav="([A-Za-z]+)"/g)].map(match => match[1]))].sort();

test('every report tab declares a basis id that the definitions document defines', () => {
    const api = loadBasis();
    assert.deepEqual(Object.keys(api.REPORT_BASIS).sort(), reportTabs, 'REPORT_BASIS lists exactly the report tabs');
    const knownIds = Object.values(api.REPORT_BASIS_IDS);
    for (const [key, entry] of Object.entries(api.REPORT_BASIS)) {
        assert.ok(entry.basis, key + ' has a basis id');
        assert.ok(knownIds.includes(entry.basis), key + ' uses a registered basis id, got ' + entry.basis);
        assert.ok(api.REPORT_BASIS_LABELS[entry.basis], key + ' basis has an Arabic label');
        assert.match(definitions, new RegExp('\\|\\s*`' + entry.basis + '`\\s*\\|'), 'docs/report-definitions.md defines basis ' + entry.basis);
        assert.ok(api.reportBasisLine(key).startsWith('الأساس: '), key + ' prints its basis on its face');
    }
});

test('the definitions document lists every report tab with its basis', () => {
    const api = loadBasis();
    const rows = [...definitions.matchAll(/^\|\s*\d+\s*\|\s*`([A-Za-z]+)`\s*\|[^|]*\|\s*`([a-z-]+)`\s*\|/gm)]
        .map(match => ({ key: match[1], basis: match[2] }));
    assert.deepEqual(rows.map(row => row.key).sort(), reportTabs, 'the report table covers exactly the report tabs');
    for (const row of rows) {
        assert.equal(row.basis, api.REPORT_BASIS[row.key].basis, row.key + ' basis in the document matches the code');
    }
    assert.match(inventory, /جرد تقارير منزل/);
    for (const key of reportTabs) {
        assert.match(inventory, new RegExp('`' + key + '`'), 'docs/reports-inventory.md describes ' + key);
    }
});

test('the definitions document carries every accounting term the reports rely on', () => {
    for (const term of ['المستحق', 'المديونية', 'التحصيل', 'المسدد', 'الإيراد', 'المصروف', 'الصندوق', 'رصيد الخزنة', 'صافي تشغيلي', 'الإعفاء والتخفيض', 'تسوية رصيد سابق']) {
        assert.ok(definitions.includes(term), 'docs/report-definitions.md defines «' + term + '»');
    }
});

test('the definitions document states the zero-difference rule', () => {
    assert.match(definitions, /صفر فرق/);
    assert.match(definitions, /report-basis-guard\.test\.cjs/);
});
