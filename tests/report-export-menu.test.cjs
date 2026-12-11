const assert = require('node:assert/strict');
function __readReportsBundle() {
    const fsMod = require('fs');
    const pathMod = require('path');
    return ['js/reports/core/shared.js', 'js/reports.js']
        .map(file => fsMod.readFileSync(pathMod.join(__dirname, '..', file), 'utf8'))
        .join('\n');
}
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const reports = __readReportsBundle();
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

const rows = [...html.matchAll(/<div class="report-actions[^"]*">([\s\S]*?)<\/div>\s*(?=<p class="report-hint|<div|<section)/g)].map((m) => m[1]);
const exportIds = [...html.matchAll(/id="([A-Za-z0-9]+(?:PdfBtn|PdfButton|ExportBtn|ExcelBtn|CsvBtn))"/g)].map((m) => m[1]);

test('one shared export menu implementation serves every report card', () => {
    assert.match(reports, /function initReportExportMenus\(\)/);
    assert.match(reports, /document\.querySelectorAll\('\.report-actions'\)\.forEach/);
    assert.equal((reports.match(/dataset\.reportExportMenu = 'ready'/g) || []).length, 1);
    // no per-card bespoke markup: sheets are created by the shared function only
    assert.doesNotMatch(html, /data-report-export-sheet/);
    assert.doesNotMatch(html, /report-action-export/);
});

test('every report export button id is covered by the shared pattern', () => {
    const pattern = reports.match(/const REPORT_EXPORT_BUTTON_PATTERN = \/(.+)\/;/);
    assert.ok(pattern, 'shared export button pattern is declared');
    const re = new RegExp(pattern[1]);
    assert.ok(exportIds.length >= 13, `found ${exportIds.length} export buttons`);
    exportIds.forEach((id) => assert.ok(re.test(id), `${id} is not covered by the shared pattern`));
});

test('cards keep their original export buttons and handlers', () => {
    assert.match(html, /id="reportExportBtn"[^>]*data-action="exportToCSV"/);
    assert.match(html, /id="periodReportExcelBtn"[^>]*data-action="exportPeriodReportExcel"/);
    assert.match(html, /id="ownerStatementsPdfBtn"[^>]*data-action="exportOwnerStatementsPdf"/);
    assert.match(reports, /source\.click\(\)/);
    // the image clone that initReportImageButtons injects must land in the sheet, not in the row
    assert.match(reports, /initReportImageButtons\(\);\s*\n\s*initReportExportMenus\(\);/);
});

test('export menu follows the card disabled state', () => {
    assert.match(reports, /trigger\.disabled = sources\.every\(\(source\) => source\.disabled\)/);
    assert.match(reports, /const syncOption = \(\) => \{ option\.disabled = source\.disabled; syncTrigger\(\); \};/);
});

test('export row and sheet styles stay theme-driven and RTL safe', () => {
    assert.match(css, /\.report-actions\.report-actions-menu \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    // الصف نفسه مش جوه .report-preview-flow — لو القاعدة اتقيّدت بيه مش هتتطبق على أي كارت
    assert.doesNotMatch(css, /\.report-preview-flow >[^\n{]*\.report-actions\.report-actions-menu/);
    // ولحد المعاينة لازم يبان إن الأزرار مقفولة
    // الشكلين: الزر الأساسي الشغّال (.report-action القديم أو .ds-btn الجديد) بيخفي سطر «بعد معاينة»
    assert.match(css, /\.report-actions\.report-actions-menu:not\(:has\(> \.report-action:not\(\[disabled\]\)\)\)::before/);
    // صف التصدير المباشر (السجل) مالوش خطوة معاينة، فالسطر يتشال عنه.
    assert.match(css, /\.report-actions\.report-actions-menu\[data-report-actions-live\]::before \{ content: none !important; \}/);
    assert.match(html, /id="auditLogPanel"[\s\S]*?class="report-actions report-actions-3 no-print" data-report-actions-live/);
    assert.match(css, /\.report-action-original \{ display: none !important; \}/);
    assert.match(css, /\.report-export-sheet \{[^}]*z-index: var\(--z-floating\)/);
    assert.match(css, /@media \(min-width: 640px\) \{\s*\.report-export-sheet \{ align-items: center/);
});
