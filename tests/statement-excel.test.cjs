const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const reports = read('js/reports.js');
const shared = read('js/reports/core/shared.js');
const app = read('js/app.js');
const html = read('index.html');

test('the owner statement card exposes a gated Excel download', () => {
    assert.match(html, /id="statementExcelBtn"[^>]*data-on="click" data-action="exportResidentStatementExcel"[^>]*disabled/);
    assert.match(app, /'exportResidentStatementExcel'/);
    assert.match(shared, /\['statementPrintBtn', 'statementPdfBtn', 'unitReportPdfBtn', 'statementCsvBtn', 'statementExcelBtn'\]/);
    assert.match(reports, /window\.exportResidentStatementExcel = exportResidentStatementExcel/);
});

test('statement Excel is built from the same snapshot and summary items as the screen', () => {
    assert.match(reports, /function exportResidentStatementExcel\(\)[\s\S]*?requireManager\(\)/);
    assert.match(reports, /function exportResidentStatementExcel\(\)[\s\S]*?getResidentStatementSnapshot\(\)/);
    assert.match(reports, /function exportResidentStatementExcel\(\)[\s\S]*?getResidentStatementSummaryItems\(statement\)/);
    assert.match(reports, /function exportResidentStatementExcel\(\)[\s\S]*?exportReportWithDetailExcel\(/);
    assert.match(reports, /function exportResidentStatementExcel\(\)[\s\S]*?manzil_statement_\$\{getStatementFileSlug\(statement\)\}/);
});

test('statement Excel carries the same sections as the CSV: months, adjustments, prior balance, payments', () => {
    const start = reports.indexOf('function exportResidentStatementExcel');
    const body = reports.slice(start, start + 4200);
    assert.match(body, /statement\.months\.forEach/);
    assert.match(body, /statement\.adjustments\.forEach/);
    assert.match(body, /statement\.priorBalanceSettlements\.forEach/);
    assert.match(body, /statement\.payments\.forEach/);
    assert.match(body, /withPriorColumn = \(statement\.months \|\| \[\]\)\.some\(row => \(row\.priorBalanceCents \|\| 0\) > 0\)/);
});

test('statement Excel writes summary amounts in pounds, not cents', () => {
    const start = reports.indexOf('function exportResidentStatementExcel');
    const body = reports.slice(start, start + 4200);
    // item.cents في كارت كشف الحساب بالقروش (الشاشة بتقسم على ١٠٠)، فالتصدير لازم يقسم مرة واحدة.
    assert.match(body, /typeof item\.text === 'string' \? item\.text : item\.cents \/ 100/);
    assert.doesNotMatch(body, /toCents\(item\.cents\)/);
});
