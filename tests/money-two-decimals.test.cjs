const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

// Money is stored in numeric(12,2), so the app has to hold the same two-decimal rule on screen:
// a typed 12.345 used to be shown as typed and saved as 12.35. Money fields are the ones marked
// data-number-field with step="0.01"; they now refuse a third decimal at submit time.

const root = path.join(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');

const slice = (source, startMarker, endMarker) => {
    const start = source.indexOf(startMarker);
    assert.ok(start > -1, `missing ${startMarker}`);
    const end = source.indexOf(endMarker, start);
    assert.ok(end > start, `missing ${endMarker}`);
    return source.slice(start, end);
};

const money = (() => {
    const source = [
        slice(stateSource, 'function toLatinDigits', 'function fmtNum'),
        slice(stateSource, 'function sanitizeNumberFieldValue', 'let numberFieldMirror'),
        slice(stateSource, 'const MONEY_FIELD_CEILING', 'let numberFieldMirror')
    ].join('\n');
    return vm.runInNewContext(`${source}\n({ exceedsTwoDecimals, exceedsMoneyCeiling, sanitizeNumberFieldValue })`, {});
})();

test('a third decimal is refused, two decimals pass', () => {
    assert.equal(money.exceedsTwoDecimals('12.345'), true);
    assert.equal(money.exceedsTwoDecimals('0.001'), true);
    assert.equal(money.exceedsTwoDecimals('12.35'), false);
    assert.equal(money.exceedsTwoDecimals('0.01'), false);
    assert.equal(money.exceedsTwoDecimals('12'), false);
    assert.equal(money.exceedsTwoDecimals('12.'), false);
    assert.equal(money.exceedsTwoDecimals(''), false);
});

test('trailing zeros are not extra precision', () => {
    assert.equal(money.exceedsTwoDecimals('1.500'), false);
    assert.equal(money.exceedsTwoDecimals('1.5'), false);
    assert.equal(money.exceedsTwoDecimals('1.000'), false);
    assert.equal(money.exceedsTwoDecimals('1.505'), true);
    assert.equal(money.exceedsTwoDecimals('12.3450'), true);
});

test('the rule reads Arabic-Indic digits itself, with no input event to normalise them', () => {
    assert.equal(money.exceedsTwoDecimals('١٢٫٣٤٥'), true);
    assert.equal(money.exceedsTwoDecimals('١٢٫٣٤'), false);
    assert.equal(money.exceedsTwoDecimals('١٬٢٣٤٫٥٦٧'), true);
});

test('Arabic-Indic decimals normalise to Latin and then obey the same rule', () => {
    const typed = money.sanitizeNumberFieldValue('٠٫٠١', null).value;
    assert.equal(typed, '0.01');
    assert.equal(money.exceedsTwoDecimals(typed), false);
    assert.equal(money.sanitizeNumberFieldValue('١٢٫٣٤٥', null).value, '12.345');
    assert.equal(money.exceedsTwoDecimals(money.sanitizeNumberFieldValue('١٢٫٣٤٥', null).value), true);
});

test('the rule is wired into every money field submit, not one handler', () => {
    assert.match(stateSource, /const MONEY_FIELD_SELECTOR = 'input\[data-number-field\]\[step="0\.01"\]';/);
    const submit = slice(stateSource, "document.addEventListener('submit'", '}, true);');
    assert.match(submit, /rejectExtraDecimals\(event\.target\)/);
    assert.match(slice(stateSource, 'const rejectExtraDecimals', "document.addEventListener('submit'"), /MONEY_FIELD_SELECTOR/);
});

test('the storage columns keep the same two decimals', () => {
    const migrations = fs.readdirSync(path.join(root, 'supabase', 'migrations'))
        .filter(name => name.endsWith('.sql'))
        .map(name => fs.readFileSync(path.join(root, 'supabase', 'migrations', name), 'utf8'))
        .join('\n');
    for (const table of ['income', 'expenses']) {
        const block = migrations.match(new RegExp(`create table public\\.${table} \\(([\\s\\S]*?)\\n\\);`));
        assert.ok(block, `missing create table public.${table}`);
        assert.match(block[1], /amount numeric\(12,2\)/);
    }
});

test('the money ceiling is numeric(12,2): 9,999,999,999.99 passes, one cent more does not', () => {
    for (const ok of ['0', '12.35', '9999999999', '9999999999.99', '9999999999.990', '٩٩٩٩٩٩٩٩٩٩٫٩٩', '', 'abc']) {
        assert.equal(money.exceedsMoneyCeiling(ok), false, ok);
    }
    for (const bad of ['10000000000', '9999999999.995', '10000000000.00', '123456789012', '-10000000000', '١٠٠٠٠٠٠٠٠٠٠']) {
        assert.equal(money.exceedsMoneyCeiling(bad), true, bad);
    }
});
