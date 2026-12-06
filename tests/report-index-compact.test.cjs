const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

test('report index cards sit two per row on phones, icon over the name', () => {
    const start = css.indexOf('Phones: the index becomes two columns');
    assert.ok(start > 0, 'the phone rule for the report index is missing');
    const block = css.slice(start, start + 1200);
    assert.match(block, /@media \(max-width: 639\.98px\)/);
    assert.match(block, /\.report-index-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    assert.match(block, /\.report-index-copy small, \.report-index-state \{ display: none; \}/);
    assert.match(block, /flex-direction: column/);
});

test('the report index keeps three even columns on wide screens', () => {
    const start = css.indexOf('Wide screens: three columns');
    assert.ok(start > 0, 'the wide-screen column rule for the report index is missing');
    const block = css.slice(start, start + 400);
    assert.match(block, /@media \(min-width: 1280px\)/);
    assert.match(block, /\.report-index-grid \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
});
