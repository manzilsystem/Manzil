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

const reports = __readReportsBundle();
const excel = fs.readFileSync(path.join(__dirname, '..', 'js/reports/shared/excel-exporter.js'), 'utf8');

test('the adjustments report leaves prior balance settlements out of its totals', () => {
    assert.match(reports, /if \(adjustment\.kind === 'prior_balance'\) return null;/);
});

test('the resident statement keeps prior balance settlements in their own list and total', () => {
    assert.match(reports, /priorBalanceSettlements = allAdjustments\.filter\(adjustment => adjustment\.kind === 'prior_balance'\)/);
    assert.match(reports, /renderSheetBlock\('تسويات رصيد سابق'/);
    assert.match(reports, /statementPriorBalancePdfSection\(statement\)/);
});

test('the period report closes each row with a prior-balance-settled column, on screen, CSV, PDF and Excel', () => {
    assert.match(reports, /priorBalanceCents \+= toCents\(getPriorBalanceAmountForMonth\(resident\.id, month\)\)/);
    // الشاشة وCSV وPDF (وExcel في الملف المشترك) كلهم فيهم العمود
    assert.equal((reports.match(/'رصيد سابق مسدد'/g) || []).length >= 3, true);
    assert.match(reports, /label: 'منه رصيد سابق'/);
    assert.match(excel, /withPrior \? \['رصيد سابق مسدد'\]/);
});

test('labels: net due next to the waiver, and cash-only collected subscriptions', () => {
    assert.match(reports, /'صافي المستحق' : 'المستحق'/);
    assert.match(reports, /label: 'منه نقدي للاشتراكات'/);
    assert.doesNotMatch(reports, /منها اشتراكات وتسويات/);
});
