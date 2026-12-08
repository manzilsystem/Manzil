const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const state = read('js/state.js');
const html = read('index.html');

test('report modules load on demand instead of with the app shell', () => {
    assert.doesNotMatch(html, /src="js\/reports\.js/);
    assert.match(state, /'js\/reports\/extended\/reports-extended\.js'/);
});

test('the report month filters are refilled once the report modules arrive', () => {
    const start = state.indexOf('function manzilFinishReportsLoad');
    assert.ok(start > 0, 'manzilFinishReportsLoad is missing');
    const body = state.slice(start, state.indexOf('function manzilPreloadReports'));
    // populateSelects is what fills cashFlowFrom/cashFlowTo and the other derived report
    // filters. It runs before the modules exist, so the load finish has to run it again.
    assert.match(body, /populateSelects\(\)/);
    assert.ok(
        body.indexOf('populateSelects()') < body.indexOf('switchReportTab'),
        'the refill must happen before the report tab is switched again'
    );
});

test('the main cashbox report leaves its month lists empty for the app to fill', () => {
    for (const id of ['cashFlowFrom', 'cashFlowTo']) {
        const select = html.match(new RegExp(`<select id="${id}"[^>]*>[\\s\\S]*?</select>`));
        assert.ok(select, `${id} is missing from index.html`);
        assert.doesNotMatch(select[0], /<option/, `${id} must not ship hard-coded months`);
    }
});
