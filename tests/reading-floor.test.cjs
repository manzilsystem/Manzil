const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('dashboard informational text keeps a 12px reading floor', () => {
    const dashboard = read('src/partials/main-tabs.html');
    assert.doesNotMatch(
        dashboard,
        /text-\[(9|10|11)px\]/,
        'dashboard informational labels must not fall below the 12px reading floor (use text-xs)'
    );
});

test('financial list and card rows keep a 12px reading floor', () => {
    const lists = read('js/render.js');
    assert.doesNotMatch(
        lists,
        /text-\[(9|10|11)px\]/,
        'list/card informational text in js/render.js must not fall below the 12px reading floor (use text-xs)'
    );
});

test('cashbox and header informational text keeps a 12px reading floor', () => {
    for (const file of ['js/cashbox.js', 'src/partials/header.html']) {
        assert.doesNotMatch(
            read(file),
            /text-\[(9|10)px\]/,
            `informational text in ${file} must not fall below the 12px reading floor (use text-xs)`
        );
    }
});

test('owner access portal informational text keeps a 12px reading floor', () => {
    assert.doesNotMatch(
        read('js/access.js'),
        /text-\[(9|10|11)px\]/,
        'informational text in js/access.js must not fall below the 12px reading floor (use text-xs)'
    );
});

test('resident, income and expense form informational text keeps a 12px reading floor', () => {
    assert.doesNotMatch(
        read('js/crud.js'),
        /text-\[(9|10|11)px\]/,
        'informational text in js/crud.js must not fall below the 12px reading floor (use text-xs)'
    );
});

test('monthly close and settings informational text keeps a 12px reading floor', () => {
    for (const file of ['js/monthly-close.js', 'js/settings.js']) {
        assert.doesNotMatch(
            read(file),
            /text-\[(9|10|11)px\]/,
            `informational text in ${file} must not fall below the 12px reading floor (use text-xs)`
        );
    }
});

test('modal, wizard and settings informational text keeps a 12px reading floor', () => {
    assert.doesNotMatch(
        read('src/partials/modals.html'),
        /text-\[(9|10|11)px\]/,
        'informational text in src/partials/modals.html must not fall below the 12px reading floor (use text-xs)'
    );
});

test('built index.html ships the dashboard reading floor', () => {
    const built = read('index.html');
    // The period line is the only place the KPI says what it counts, so it shows on phones too.
    assert.match(built, /class="dash-hero-sub" id="incomePeriodLabel"/);
    assert.match(built, /class="dash-row-sub" id="expensePeriodLabel"/);
    assert.match(built, /id="duesSummaryLabel"/);
    // كل سطر معلومات في اللوحة بيقرأ من مقياس ١٢px على الأقل (--font-75).
    const css = read('css/style.css');
    for (const selector of ['.dash-hero-sub', '.dash-row-sub', '.dash-op-meta', '.dash-detail-meta']) {
        assert.match(css, new RegExp(`\\${selector} \\{[^}]*font-size: var\\(--font-(?:75|78|80|82|84|85|86|90|92|95|98|100)\\)`), selector);
    }
    assert.match(built, /class="flex justify-center gap-4 text-xs text-slate-400 pt-1"/);
    assert.match(built, /id="appCopyright" class="text-center text-xs text-slate-500/);
    assert.match(built, /<p class="text-xs text-slate-400 flex items-center gap-1">/);
    assert.match(built, /id="backupRefreshNotice" class="text-xs text-slate-500 min-w-0 flex-1 basis-40"/);
    assert.match(
        built,
        /data-action="openNoticeModal" class="bg-indigo-600\/20 hover:bg-indigo-600\/30 text-indigo-400 border border-indigo-500\/30 px-3 py-1\.5 rounded-xl text-xs font-bold transition">إعلان</
    );
    assert.match(built, /id="backupStaleNotice" role="alert" class="hidden rounded-xl border border-amber-500\/40 bg-amber-500\/10 px-3 py-2 text-xs leading-5 text-amber-300"/);
    assert.match(built, /id="subscriptionRateResidentSummary" class="text-xs text-white\/75 mt-1"/);
});
