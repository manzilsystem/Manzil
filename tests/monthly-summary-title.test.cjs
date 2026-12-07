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
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('the monthly summary preview is titled the same as its report card', () => {
    const reports = __readReportsBundle();
    const partial = read('src/partials/main-tabs.html');
    assert.match(partial, /<h2 class="report-card-title">الملخص المالي الشهري<\/h2>/);
    assert.match(reports, /renderReportHeader\('الملخص المالي الشهري · ' \+ \(state\.buildingName \|\| 'العمارة'\)/);
    assert.match(reports, /title\.textContent = `تقرير الملاك - \$\{state\.buildingName \|\| 'Manzil'\}`/);
});
