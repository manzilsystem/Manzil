const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// سجل العمليات كان بيصدّر CSV بس، ومن غير سطر أساس على وشه. التست ده بيقفل الباب على
// الرجوع للوضع القديم: زر «تنزيل PDF» أساسي، Excel وCSV ثانويين، والأساس مطبوع في الـPDF.

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const partials = read('src/partials/main-tabs.html');
const renderJs = read('js/render.js');
const appJs = read('js/app.js');
const sharedJs = read('js/reports/core/shared.js');
const inventory = read('docs/reports-inventory.md');

const auditPanel = partials.slice(partials.indexOf('id="auditLogPanel"'), partials.indexOf('id="appCopyright"'));

test('سجل العمليات بيصدّر PDF وExcel وCSV، و«تنزيل PDF» هو الأساسي', () => {
    assert.match(auditPanel, /id="auditLogPdfBtn"[^>]*class="ds-btn ds-btn--primary"/, 'زر PDF أساسي');
    assert.match(auditPanel, /id="auditLogExcelBtn"[^>]*class="ds-btn ds-btn--secondary"/, 'زر Excel ثانوي');
    assert.match(auditPanel, /id="auditLogCsvBtn"[^>]*class="ds-btn ds-btn--secondary"/, 'زر CSV ثانوي');
});

test('سطر الأساس على وش السجل من الوثيقة نفسها', () => {
    assert.match(auditPanel, /id="auditLogBasisLine"/, 'مكان سطر الأساس في البانل');
    assert.match(renderJs, /reportBasisNote\('audit'\)/, 'السجل بيقرأ نص أساسه من REPORT_BASIS');
    assert.ok(String(/audit: \{[^}]*note: '([^']+)'/.exec(sharedJs)?.[1] || '').trim().length > 20, 'أساس السجل ليه نص حقيقي');
});

test('الـPDF بيطبع الأساس والهيدر والفوتر، وبياخد نفس الصفوف المفلترة', () => {
    const fn = renderJs.slice(renderJs.indexOf('function renderAuditLogPdfHtml'), renderJs.indexOf('async function exportAuditLogPdf'));
    assert.match(fn, /reportPdfHeader\(/, 'هيدر PDF');
    assert.match(fn, /reportPdfFooter\(/, 'فوتر PDF');
    assert.match(fn, /reportBasisLine\('audit'\)/, 'الأساس مطبوع في الـPDF');
    assert.match(renderJs, /function auditLogExportRows\(\)\s*\{\s*return auditLogFilteredEntries\(\)/, 'التصدير من نفس الفلتر مش من الصفحة المعروضة');
    assert.match(renderJs, /await downloadStatementPdf\(/, 'الـPDF بيتولد من نفس مسار باقي التقارير');
});

test('أكشنات التصدير مسجّلة، وإلا الزر بيتداس بصمت', () => {
    assert.match(appJs, /'exportAuditLogPdf',/, 'exportAuditLogPdf مسجّل في DELEGATED_ACTIONS');
    assert.match(appJs, /'exportAuditLogExcel',/, 'exportAuditLogExcel مسجّل في DELEGATED_ACTIONS');
});

test('الجرد بيقول إن السجل بيصدّر التلاتة', () => {
    assert.match(inventory, /`audit`[^\n]*PDF · Excel · CSV/, 'جرد التقارير مذكور فيه تصدير السجل');
});
