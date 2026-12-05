const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const digits = require('./helpers/digits.cjs');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('screen money: whole amounts carry no fraction, fractional amounts carry exactly two digits', () => {
    assert.equal(digits.fmtMoneyExact(3600), '٣٬٦٠٠');
    assert.equal(digits.fmtMoneyExact(0.5), '٠٫٥٠');
    assert.equal(digits.fmtMoneyExact(12345.5), '١٢٬٣٤٥٫٥٠');
    assert.equal(digits.fmtMoneyExact(1234767.25), '١٬٢٣٤٬٧٦٧٫٢٥');
    assert.equal(digits.fmtMoneyExact(0), '٠');
    assert.equal(digits.fmtMoneyExact(null), '٠');
});

test('fmtMoney uses the two-decimal helper and fmtMoneyRaw keeps Latin digits with two decimals', () => {
    const source = read('js/state.js');
    assert.match(source, /function fmtMoney\(value\) \{ return `\$\{fmtMoneyExact\(value\)\} ج\.م`; \}/);
    const raw = source.slice(source.indexOf('function fmtMoneyRaw'), source.indexOf('function esc('));
    assert.match(raw, /fmtNumRaw\(amount\)/);
    assert.match(raw, /minimumFractionDigits: 2/);
    assert.equal(/toArabicDigits/.test(raw), false, 'fmtMoneyRaw must stay Latin');
});

test('every money amount built from cents on the collection and settlement paths uses the two-decimal helper', () => {
    const crud = read('js/crud.js');
    assert.equal(/fmtNum\([^)]*Cents \/ 100\)/.test(crud), false, 'cents must not reach fmtNum directly');
    // Find the cent amounts instead of pinning line numbers: any edit to crud.js moved them and
    // the test failed for the wrong reason. A cent amount that is shown as money (it carries the
    // currency in the same line) must go through the two-decimal helper; a plain number that is
    // only assigned or compared is not display.
    const centLines = crud.split('\n').filter(line => /Cents\s*\/\s*100/.test(line));
    assert.ok(centLines.length >= 9, `found ${centLines.length} cent amounts, expected the collection and settlement paths`);
    for (const line of centLines) {
        if (!line.includes('ج.م')) continue;
        assert.match(line, /fmtMoneyExact\(|formatSubscriptionAmount\(/, `every shown cent amount must use the two-decimal helper: ${line.trim()}`);
    }
});
