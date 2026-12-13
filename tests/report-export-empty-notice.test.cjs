'use strict';

// تصدير تقرير على شهر مفيهوش بيانات: الزرار مايسكتش.
// الزرار بيفضل ظاهر وقابل للضغط، وضغطته بتطلّع رسالة عربية واضحة بدل ما يحصل لا ملف ولا كلام.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');
const reports = read('js/reports.js');
const shared = read('js/reports/core/shared.js');
const insights = read('js/reports/extended/reports-insights.js');
const extended = read('js/reports/extended/reports-extended.js');
const app = read('js/app.js');
const css = read('css/style.css');

test('فيه رسالة عربية واحدة للتصدير من غير بيانات', () => {
    assert.match(reports, /const REPORT_EXPORT_EMPTY_NOTICE = 'مفيش بيانات في الشهر ده علشان يتصدّر\.';/);
});

test('الزرار بيفضل قابل للضغط والحالة في aria-disabled + data-report-empty', () => {
    const helper = reports.slice(reports.indexOf('function setReportExportButtonEnabled'), reports.indexOf('function reportExportEmptyNoticeWire'));
    assert.match(helper, /button\.disabled = false;/);
    assert.match(helper, /setAttribute\('aria-disabled', 'true'\)/);
    assert.match(helper, /setAttribute\('data-report-empty', '1'\)/);
    assert.match(helper, /removeAttribute\('data-report-empty'\)/);
});

test('ضغطة على زرار فاضي بتطلّع الرسالة من مستمع واحد في مرحلة الالتقاط', () => {
    const wire = reports.slice(reports.indexOf('function reportExportEmptyNoticeWire'), reports.indexOf('function reportExportNoPreviewNotice'));
    assert.match(wire, /addEventListener\('click', function \(event\)/);
    assert.match(wire, /\}, true\);/);
    assert.match(wire, /closest\('\[data-report-empty="1"\]'\)/);
    assert.match(wire, /toast\(REPORT_EXPORT_EMPTY_NOTICE, 'error'\)/);
    assert.match(wire, /stopImmediatePropagation\(\)/);
});

test('كل setters بتاعة أزرار التقارير بتستخدم الدالة المشتركة بدل disabled أعمى', () => {
    [shared, insights, extended, reports].forEach((source) => {
        assert.doesNotMatch(source, /if \(button\) button\.disabled = !enabled;/);
        assert.match(source, /setReportExportButtonEnabled\(button, enabled\);/);
    });
});

test('الحالة الأولية (disabled في الـHTML) بتتحوّل لرسالة أول ما تبويب التقارير يفتح', () => {
    assert.match(app, /if \(tab === 'reports' && typeof reportExportEmptyNoticeWire === 'function'\) reportExportEmptyNoticeWire\(\);/);
    assert.match(reports, /button\[id\$="PdfBtn"\], button\[id\$="CsvBtn"\], button\[id\$="ExcelBtn"\], button\[id\$="PdfButton"\], button\[data-action\^="export"\]/);
});

test('مظهر الزرار الفاضي زي :disabled بالظبط', () => {
    assert.match(css, /\.report-action\.is-disabled,\s*\n\.report-action\[aria-disabled="true"\] \{ opacity: var\(--opacity-40\); cursor: not-allowed; \}/);
});
