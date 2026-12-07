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

const root = path.join(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const excelSource = fs.readFileSync(path.join(root, 'js', 'reports', 'shared', 'excel-exporter.js'), 'utf8');
const reportsSource = __readReportsBundle();

/** Pull one top-level function (or const) out of a source file so the test uses the shipped code, not a copy. */
function extract(source, name) {
    const start = source.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, `${name} not found`);
    let depth = 0;
    let index = source.indexOf('{', start);
    const from = index;
    for (; index < source.length; index += 1) {
        if (source[index] === '{') depth += 1;
        else if (source[index] === '}') {
            depth -= 1;
            if (depth === 0) return source.slice(start, index + 1);
        }
    }
    throw new Error(`${name} body never closed (${from})`);
}

const sandbox = { APP_TIME_ZONE: 'Africa/Cairo' };
vm.createContext(sandbox);
vm.runInContext(`
${extract(stateSource, 'toLatinDigits')}
${extract(stateSource, 'formatDate')}
${extract(excelSource, 'exportCellDate')}
${extract(excelSource, 'normalizeExportRows')}
${extract(excelSource, 'isExcelDateValue')}
${extract(excelSource, 'coerceExcelDate')}
${extract(excelSource, 'latinizeExcelTextCells')}
const EXCEL_DATE_FORMAT = 'yyyy-mm-dd';
${extract(reportsSource, 'escapeCsvCell')}
${extract(reportsSource, 'buildCsv')}
`, sandbox);

test('an ISO timestamp in a cell becomes the Cairo date the screen shows, in Latin digits', () => {
    // 22:40 UTC is 00:40 in Cairo the next day, which is exactly the case that made a file disagree with its preview.
    assert.equal(sandbox.exportCellDate('2026-11-03T22:40:37.157+00:00'), '4 نوفمبر 2026');
    assert.equal(sandbox.exportCellDate('2026-11-03T09:00:00.000Z'), '3 نوفمبر 2026');
    assert.match(sandbox.exportCellDate('2026-12-01T12:00:00.000Z'), /^[0-9]+ /, 'digits stay Latin in a file');
});

test('values that are not ISO timestamps pass through untouched', () => {
    const untouched = [
        45678,                 // an Excel serial date
        '03/11/2026',          // a dd/mm/yyyy date
        '2026-11-03',          // a plain ISO day, no time
        'شقة 3',               // Arabic label
        'A-1234',              // an apartment-like code
        1234.5,                // a plain number
        '200.00',
        '',
        null,
        undefined
    ];
    untouched.forEach(value => assert.equal(sandbox.exportCellDate(value), value, String(value)));
});

test('buildCsv writes the converted date and leaves the rest of the row alone', () => {
    const csv = sandbox.buildCsv([
        ['الشقة', 'المستحق', 'آخر تحصيل'],
        ['شقة 3', '200.00', '2026-11-03T22:40:37.157+00:00'],
        ['شقة 5', '0.00', '—']
    ]);
    assert.ok(csv.startsWith('\uFEFF'), 'BOM kept');
    const lines = csv.replace('\uFEFF', '').split('\r\n');
    assert.equal(lines[1], '"شقة 3","200.00","4 نوفمبر 2026"');
    assert.equal(lines[2], '"شقة 5","0.00","—"');
    assert.doesNotMatch(csv, /T22:40:37/, 'no raw timestamp survives into the file');
});

test('every export path goes through the one normalizer', () => {
    // الإكسل بيكتب أنواع الأعمدة الأول (عشان التاريخ يبقى خلية تاريخ حقيقية)، وبعدها بيلاتن كل نص
    // بنفس exportCellDate. CSV بيفضل على normalizeExportRows.
    assert.match(excelSource, /latinizeExcelTextCells\(sheet\);/, 'Excel sheets are latinized after typing');
    assert.match(excelSource, /toLatinDigits\(exportCellDate\(cell\.v\)\)/, 'Excel text cells reuse the same date normalizer');
    assert.match(reportsSource, /normalizeExportRows\(rows\)/, 'CSV rows are normalized');
});

test('Excel writes a raw ISO cell as a real date and leaves no Arabic-Indic digits', () => {
    // شبكة مصغّرة بنفس شكل ورقة الإكسل: خلية ISO، خلية تاريخ عربي، ونص عادي.
    sandbox.XLSX = {
        utils: {
            decode_range: () => ({ s: { r: 0, c: 0 }, e: { r: 2, c: 1 } }),
            encode_cell: ({ r, c }) => String.fromCharCode(65 + c) + (r + 1)
        }
    };
    const sheet = {
        '!ref': 'A1:B3',
        A1: { t: 's', v: '2026-09-10T00:00:00.000Z' },
        B1: { t: 's', v: '١٠ سبتمبر ٢٠٢٦' },
        A2: { t: 's', v: '4 نوفمبر 2026' },
        B2: { t: 'n', v: 460, z: '#,##0.00' },
        A3: { t: 's', v: 'سبتمبر 2026' }
    };
    sandbox.latinizeExcelTextCells(sheet);
    assert.equal(sheet.A1.t, 'd', 'ISO becomes a real date cell');
    assert.equal(sheet.A1.z, 'yyyy-mm-dd');
    assert.equal(sheet.A1.v.getUTCFullYear(), 2026);
    assert.equal(sheet.B1.v, '10 سبتمبر 2026', 'Arabic-Indic digits become Latin');
    assert.equal(sheet.A2.v, '4 نوفمبر 2026', 'already-Latin text is untouched');
    assert.equal(sheet.B2.t, 'n', 'numbers are not touched');
    assert.equal(sheet.A3.v, 'سبتمبر 2026', 'month labels stay text');
});

test('normalizing twice changes nothing, so a second pass cannot damage a fixed date', () => {
    // #866 already formats the apartments CSV date before it reaches the exporter.
    // A second normalization runs over that value, so it must be a no-op there too.
    const rows = [
        ['الشقة', 'المستحق', 'آخر تحصيل', 'ملاحظة'],
        ['شقة 3', '200.00', '2026-11-03T22:40:37.157+00:00', '4 نوفمبر 2026'],
        ['شقة 5', '0.00', '—', '2026-11-03'],
        ['شقة 7', 1200, null, 'A-1234']
    ];
    const once = sandbox.normalizeExportRows(rows);
    const twice = sandbox.normalizeExportRows(once);
    assert.deepEqual(twice, once);
    assert.deepEqual(sandbox.normalizeExportRows(twice), once);
    // The date #866 produced survives the second pass unchanged.
    assert.equal(once[1][3], '4 نوفمبر 2026');
    assert.equal(once[1][2], '4 نوفمبر 2026');
});
