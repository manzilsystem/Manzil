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
const vm = require('node:vm');
const digits = require('./helpers/digits.cjs');

const root = path.join(__dirname, '..');
const ARABIC_INDIC = /[\u0660-\u0669\u06F0-\u06F9\u066B\u066C]/;
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const jsFiles = dir => fs.readdirSync(path.join(root, dir), { withFileTypes: true })
    .flatMap(entry => entry.isDirectory() ? jsFiles(path.join(dir, entry.name)) : (entry.name.endsWith('.js') ? [path.join(dir, entry.name)] : []));

test('display digits are Arabic-Indic and the data helpers go back to Latin', () => {
    assert.equal(digits.fmtNumDisplay(1250.5), '١٬٢٥٠٫٥');
    assert.equal(digits.fmtNumRaw(1250.5), '1,250.5');
    assert.equal(digits.toLatinDigits('١٬٢٥٠٫٥ ج.م ٣٠ نوفمبر ٢٠٢٦'), '1,250.5 ج.م 30 نوفمبر 2026');
});

test('guard: CSV and Excel write cells exactly as given (no rewrite), so exports match main', () => {
    const source = __readReportsBundle();
    const start = source.indexOf('function escapeCsvCell');
    const end = source.indexOf('function downloadCsv');
    const api = vm.runInNewContext(`${source.slice(start, end)}\n({ buildCsv })`, {});
    const rows = [['شهر', 'المبلغ'], ['نوفمبر ٢٠٢٦', '1,250.5 ج.م'], [1, 250.5]];
    assert.equal(api.buildCsv(rows), '\uFEFF' + '"شهر","المبلغ"\r\n"نوفمبر ٢٠٢٦","1,250.5 ج.م"\r\n"1","250.5"');
    assert.match(read('js/reports/shared/excel-exporter.js'), /aoa_to_sheet\(rows,/);
});

test('guard: audit text, CSV and Excel row builders never call a display formatter', () => {
    const offenders = [];
    const display = /\b(fmtNum|fmtMoney|fmtCashMoney|arabicCount|displayMonth)\(/;
    for (const file of jsFiles('js')) {
        const text = read(file);
        for (const call of text.matchAll(/logAction\(/g)) {
            const statement = text.slice(call.index, text.indexOf(';\n', call.index));
            if (display.test(statement)) offenders.push(`${file}: ${statement.slice(0, 60)}`);
        }
        const heads = [...text.matchAll(/\n(?:async )?function (\w+)\(/g)];
        heads.forEach((head, index) => {
            const body = text.slice(head.index, index + 1 < heads.length ? heads[index + 1].index : text.length);
            if (/downloadCsv\(|exportReportExcel\(|exportReportWithDetailExcel\(|buildCsv\(|rows\.push\(\[/.test(body) && display.test(body)) offenders.push(`${file}:${head[1]}`);
        });
    }
    assert.deepEqual(offenders, []);
});

test('guard: audit log details and the backup file keep Latin digits', () => {
    const state = read('js/state.js');
    assert.match(state, /details: auditDetails, date:/);
    const backup = read('js/backup.js');
    const body = backup.slice(backup.indexOf('function exportJSON'), backup.indexOf('function isValidBackup('));
    assert.doesNotMatch(body, /fmtNum|fmtMoney|arabicCount|toArabicDigits|toLocale/);
    const payloadState = { buildingName: 'عمارة', residents: [{ name: 'أحمد', apartmentNumber: '1' }], income: [{ amount: 500, month: 'نوفمبر 2026' }], expenses: [], notices: [] };
    let captured = '';
    const sandbox = {
        state: payloadState,
        requireManager: () => true,
        toast() {},
        Blob: class { constructor(parts) { captured = parts.join(''); } },
        URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
        setTimeout() {},
        document: { createElement: () => ({ click() {} }) }
    };
    vm.runInNewContext(`${body}\nexportJSON();`, sandbox);
    assert.doesNotMatch(captured, ARABIC_INDIC);
    assert.deepEqual(JSON.parse(captured).data, payloadState);
});

test('number-field sanitizer normalizes Arabic and Persian digits without moving the caret', () => {
    const source = read('js/state.js');
    const start = source.indexOf('function sanitizeNumberFieldValue');
    const end = source.indexOf('let numberFieldMirror', start);
    const api = vm.runInNewContext(source.slice(start, end) + '\n({sanitizeNumberFieldValue})', { toLatinDigits: digits.toLatinDigits });
    for (const [raw, expected] of [
        ['٣٥٠', '350'], ['۱٬۲۵۰٫۵۰', '1250.50'], ['١،٢٥٠', '1250'],
        ['12.5.5abc', '12.55'], ['-5', '-5'], ['5-3', '5-3'],
        ['1e3', '1e3'], ['1E3', '1E3'], ['1e-2', '1e-2']
    ]) assert.equal(api.sanitizeNumberFieldValue(raw, null).value, expected);
    assert.equal(api.sanitizeNumberFieldValue('٥٠٠', 1).caret, 1);
    assert.equal(api.sanitizeNumberFieldValue('١٬٢٥٠', 2).caret, 1);
});

test('phones and account identifiers are stored with Latin digits whatever keyboard typed them', () => {
    const source = read('js/state.js');
    const start = source.indexOf('function latinIdentifierDigits');
    const end = source.indexOf('function fmtNumRaw', start);
    const api = vm.runInNewContext(source.slice(start, end) + '\n({latinIdentifierDigits})', {});
    assert.equal(api.latinIdentifierDigits('٠١٠١٢٣٤٥٦٧٨'), '01012345678');
    assert.equal(api.latinIdentifierDigits('+٩٧١ ٥٠ ١٢٣ ٤٥٦٧'), '+971 50 123 4567');
    assert.equal(api.latinIdentifierDigits('۰۹۳۵۱۲۳۴۵۶۷'), '09351234567');
    assert.equal(api.latinIdentifierDigits('+44 7911 123456'), '+44 7911 123456');
});
