const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

// حالات التحميل: مكوّنات الديزاين سيستم (ds-skeleton / ds-spinner) بدل أرقام
// صفر أو رسالة نصية، وبتتشال أول ما البيانات توصل.

test('the app shows the design-system skeleton while the first data load runs', () => {
    const render = read('js/render.js');
    assert.match(render, /function showBootSkeletons\(/, 'showBootSkeletons must exist');
    assert.match(render, /function clearBootSkeletons\(/, 'clearBootSkeletons must exist');
    assert.match(render, /ds-skeleton--line/, 'the skeleton must use the design-system component class');
    assert.match(render, /is-ds-loading/, 'the loading state must be a body class so CSS can scope it');
    // الهيكل بيتشال بعد أول تحميل ناجح فقط، مش مع أي رسم للشاشة.
    assert.match(render, /activeBuildingId[^\n]*clearBootSkeletons\(\)/, 'renderAll must clear the skeleton once a building is loaded');
});

test('every screen in the loading batch has a placeholder', () => {
    const render = read('js/render.js');
    const ids = [
        'netBalanceDisplay', 'totalIncomeDisplay', 'totalArrearsDisplay', // الرئيسية
        'cashBalance-total', 'cashBalance-main', // الخزنة
        'dashRecentList', 'residentsGrid', 'residentsSummary', 'cashboxSummaryRows' // القوائم
    ];
    for (const id of ids) {
        assert.ok(render.includes(`'${id}'`), `${id} must get a loading placeholder`);
    }
});

test('the reports live skeleton is the shared component, not a private gradient', () => {
    const reports = read('js/reports.js');
    assert.match(reports, /report-live-skeleton[^`]*ds-skeleton/, 'the live report skeleton must render ds-skeleton bars');
    assert.match(reports, /ds-spinner/, 'the «جارٍ تحديث التقرير…» line must show the shared spinner');
});

test('the loading rules live inside the screen-only stylesheet and never reach paper', () => {
    const screens = read('css/ds-screens.css');
    assert.match(screens, /\.ds-skeleton--line/, 'the skeleton sizes must come from the design-system tokens');
    assert.match(screens, /body\.is-ds-loading/, 'the loading rules must be scoped to the loading class');
    assert.doesNotMatch(screens, /@media\s+print/, 'this file must never carry a print rule');
    // كل قواعد الملف جوه @media screen، فالورق ما بيتأثرش بحالة تحميل.
    assert.ok(screens.indexOf('@media screen') < screens.indexOf('.ds-skeleton--line'), 'loading rules must sit inside the screen-only block');
});
