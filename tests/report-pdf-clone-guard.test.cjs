const test = require('node:test');
function __readReportsBundle() {
    const fsMod = require('fs');
    const pathMod = require('path');
    return ['js/reports/core/shared.js', 'js/reports.js']
        .map(file => fsMod.readFileSync(pathMod.join(__dirname, '..', file), 'utf8'))
        .join('\n');
}
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(root, 'css/style.css'), 'utf8');
const js = __readReportsBundle();

test('phone card layout rules never apply to the html2pdf export copy', () => {
    const selectors = css.match(/body > :not\([^)]*\)/g) || [];
    const stageRules = selectors.filter(s => s.includes('data-report-export-stage'));
    assert.ok(stageRules.length > 0);
    stageRules.forEach(s => assert.ok(s.includes('.html2pdf__overlay'), s));
});

test('both export paths flatten color() values on the html2canvas copy', () => {
    const hooks = js.match(/onclone: flattenReportCloneColors/g) || [];
    assert.strictEqual(hooks.length, 2);
    assert.ok(js.includes('function flattenReportCloneColors'));
});
