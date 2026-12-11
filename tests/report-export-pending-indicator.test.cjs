const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

// تصدير PDF بيرسم الورقة بـhtml2canvas وبياخد ٥ ثواني على الكمبيوتر و~٢٠ على موبايل بطيء.
// من غير مؤشر ظاهر المستخدم بيفتكر الضغطة ما اشتغلتش فيدوس تاني وتلات مرات.
const reports = fs.readFileSync(path.join(__dirname, '..', 'js', 'reports.js'), 'utf8');

test('pdf export shows a persistent "preparing" toast while it runs', () => {
    assert.match(reports, /function showReportExportPending\(message\)/);
    assert.match(reports, /el\.id = 'reportExportPendingToast'/);
    assert.match(reports, /el\.setAttribute\('role', 'status'\)/);
    assert.match(reports, /el\.setAttribute\('aria-live', 'polite'\)/);
    assert.match(reports, /showReportExportPending\('جارٍ تحضير الملف…'\)/);
});

test('the visible export option and the panel are marked busy, then released', () => {
    assert.match(reports, /function setReportExportBusy\(buttonId, busy\)/);
    assert.match(reports, /panel\.setAttribute\('aria-busy', 'true'\)/);
    assert.match(reports, /\.report-export-option\[data-export-source-id="/);
    assert.match(reports, /setReportExportBusy\(buttonId, true\)/);
    assert.match(reports, /setReportExportBusy\(buttonId, false\)/);
});

test('the preparing toast is cleared on success, on failure and in finally', () => {
    const body = reports.slice(reports.indexOf('async function downloadStatementPdf('));
    const fn = body.slice(0, body.indexOf('\nasync function exportResidentStatementPdf('));
    const count = (fn.match(/removeReportExportPending\(\);/g) || []).length;
    assert.ok(count >= 3, `expected the pending toast to be cleared on success, error and finally (found ${count})`);
    assert.match(fn, /toast\(successMessage, 'success'\)/);
    assert.match(fn, /toast\('تعذر إنشاء الملف/);
});
