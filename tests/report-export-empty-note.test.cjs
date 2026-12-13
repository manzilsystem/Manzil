'use strict';

// الزرار اللي مالوش بيانات: يفضل disabled زي ما هو، وجنبه سطر بيقول السبب.
// (بديل مؤقت للعقد الكامل: تحويل الزرار لـdata-report-empty + ترحيل ٨ ملفات تست.)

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

test('نص السطر عربي وواحد في مكان واحد', () => {
    assert.match(reports, /const REPORT_EXPORT_EMPTY_NOTE = 'مفيش بيانات في الشهر ده علشان يتصدّر\.';/);
});

test('الزرار بيفضل disabled زي العقد القديم', () => {
    const helper = reports.slice(reports.indexOf('function setReportExportButtonEnabled'), reports.indexOf('function reportExportEmptyNoteWire'));
    assert.match(helper, /button\.disabled = !enabled;/);
});

test('السطر بيظهر جنب الزرار لما يبقى مالوش بيانات، وبيتشال لما يرجع شغال', () => {
    const helper = reports.slice(reports.indexOf('function setReportExportButtonEnabled'), reports.indexOf('function reportExportEmptyNoteWire'));
    assert.match(helper, /row\.querySelector\('\.report-export-empty-note'\)/);
    assert.match(helper, /if \(enabled\) \{ if \(existing\) existing\.remove\(\); return; \}/);
    assert.match(helper, /note\.textContent = REPORT_EXPORT_EMPTY_NOTE;/);
    assert.match(helper, /note\.setAttribute\('role', 'note'\)/);
});

test('كل setters أزرار التقارير بتمر من الدالة المشتركة', () => {
    [shared, insights, extended, reports].forEach((source) => {
        assert.doesNotMatch(source, /if \(button\) button\.disabled = !enabled;/);
        assert.match(source, /setReportExportButtonEnabled\(button, enabled\);/);
    });
});

test('الأزرار اللي بتفتح disabled في الـHTML بتاخد السطر أول ما التقرير يفتح', () => {
    assert.match(app, /if \(tab === 'reports' && typeof reportExportEmptyNoteWire === 'function'\) reportExportEmptyNoteWire\(\);/);
    assert.match(shared, /if \(typeof reportExportEmptyNoteWire === 'function'\) reportExportEmptyNoteWire\(\);/);
});

test('مظهر السطر معرّف في CSS', () => {
    assert.match(css, /\.report-export-empty-note \{[^}]*font-size: 12\.5px;/);
});
