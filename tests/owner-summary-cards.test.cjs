const { test } = require('node:test');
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
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');

test('the owner summary asks for the phone card hook', () => {
    assert.match(read('js/reports/extended/reports-owner-statements.js'), /wrapClass: 'owner-summary-cards'/);
    assert.match(__readReportsBundle(), /options\.wrapClass/);
});

test('the card hook gets its column titles as labels', () => {
    assert.match(__readReportsBundle(), /\.owner-summary-cards:not\(\[data-labelled\]\)/);
});

test('the cards stop at 480px and never reach the export sheet', () => {
    const css = read('css/style.css');
    const block = css.match(/@media screen and \(max-width: 480px\) \{[\s\S]*?owner-summary-cards[\s\S]*?\n\}/);
    assert.ok(block, 'missing the 480px owner summary card block');
    assert.match(block[0], /\.owner-summary-cards thead \{ display: none; \}/);
    assert.match(block[0], /data-report-export-stage/);
    assert.match(block[0], /\.sheet-wrap\.owner-summary-cards > \.sheet-table:not\(\.sheet-kpi\) td \{ border: 0/);
});
