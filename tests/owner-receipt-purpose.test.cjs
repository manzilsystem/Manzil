const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('the closed receipt row names its type next to the date and payment method', () => {
    const access = read('js/access.js');
    assert.match(access, /<bdi class="ow-rcpt-kind">\$\{esc\(receipt\.purposeSummary\)\}<\/bdi>/);
    assert.match(access, /esc\(getIncomePaymentMethodLabel\(receipt\.paymentMethod\)\)\} · <bdi class="ow-rcpt-kind">/);
    assert.match(access, /<div><dt>الغرض<\/dt><dd>\$\{esc\(receipt\.purposeSummary\)\}<\/dd><\/div>/);
});

test('the type is styled so it reads apart from the muted meta line', () => {
    const css = read('css/style.css');
    const rule = css.match(/\.ow-rcpt-kind \{[^}]*\}/);
    assert.ok(rule, 'the .ow-rcpt-kind rule must exist');
    assert.match(rule[0], /font-weight: var\(--weight-800\)/);
    assert.match(rule[0], /color: var\(--text-main\)/);
});
