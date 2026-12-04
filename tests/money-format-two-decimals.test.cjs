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
    for (const line of [3001, 3010, 3020, 3049, 3074, 3113, 3163, 3169, 3551]) {
        const text = crud.split('\n')[line - 1] || '';
        assert.match(text, /fmtMoneyExact\(/, `js/crud.js:${line} must use fmtMoneyExact`);
    }
});
