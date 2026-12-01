const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const stateSource = read('js/state.js');
const excelSource = read('js/reports/shared/excel-exporter.js');
const extendedSource = read('js/reports/extended/reports-extended.js');
const reportsSource = read('js/reports.js');

/** Pull one top-level function out of a source file, so the test runs the shipped code. */
function extract(source, name) {
    const start = source.indexOf(`function ${name}(`);
    assert.notEqual(start, -1, `${name} not found`);
    let depth = 0;
    let index = source.indexOf('{', start);
    for (; index < source.length; index += 1) {
        if (source[index] === '{') depth += 1;
        else if (source[index] === '}') {
            depth -= 1;
            if (depth === 0) return source.slice(start, index + 1);
        }
    }
    throw new Error(`${name} body never closed`);
}

const sandbox = { APP_TIME_ZONE: 'Africa/Cairo' };
vm.createContext(sandbox);
vm.runInContext(`
${extract(stateSource, 'toLatinDigits')}
${extract(stateSource, 'formatDate')}
${extract(excelSource, 'exportCellDate')}
${extract(excelSource, 'normalizeExportRows')}
${extract(reportsSource, 'escapeCsvCell')}
${extract(reportsSource, 'buildCsv')}
${extract(extendedSource, 'apartmentsCsvRows')}
`, sandbox);

/** The report shape both the preview renderer and the CSV builder read. */
const report = {
    rangeLabel: 'يناير 2026 – فبراير 2026',
    fromMonth: 'يناير 2026',
    toMonth: 'فبراير 2026',
    totals: { unitCount: 3, dueCents: 60000, paidCents: 35000, remainingCents: 25000, rate: 58 },
    rows: [
        { label: 'شقة 1', dueCents: 20000, paidCents: 20000, remainingCents: 0, rate: 100, lastPaymentDate: '2026-01-05T21:30:00.000+00:00' },
        { label: 'شقة 2', dueCents: 20000, paidCents: 10000, remainingCents: 10000, rate: 50, lastPaymentDate: '2026-01-31T22:15:00.000+00:00' },
        { label: 'شقة 3', dueCents: 20000, paidCents: 5000, remainingCents: 15000, rate: 25, lastPaymentDate: '' }
    ]
};

const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);

test('the exported totals row is the sum of the exported rows, to the piastre', () => {
    const rows = sandbox.apartmentsCsvRows(report);
    const body = rows.slice(4, 4 + report.rows.length);
    const totalRow = rows[rows.length - 1];
    assert.equal(totalRow[0], 'الإجمالي');
    assert.equal(totalRow[1], (sum(report.rows, 'dueCents') / 100).toFixed(2));
    assert.equal(totalRow[2], (sum(report.rows, 'paidCents') / 100).toFixed(2));
    assert.equal(totalRow[3], (sum(report.rows, 'remainingCents') / 100).toFixed(2));
    // every row's three amounts agree with each other and with the totals
    body.forEach(row => {
        assert.equal(Number(row[2]) + Number(row[3]), Number(row[1]), 'paid + remaining = due for ' + row[0]);
    });
    assert.equal(Number(totalRow[1]), body.reduce((total, row) => total + Number(row[1]), 0));
    assert.equal(Number(totalRow[2]), body.reduce((total, row) => total + Number(row[2]), 0));
    assert.equal(Number(totalRow[3]), body.reduce((total, row) => total + Number(row[3]), 0));
});

test('the rate in the file is the same percentage the screen shows', () => {
    const rows = sandbox.apartmentsCsvRows(report);
    report.rows.forEach((row, index) => {
        const cell = rows[4 + index][4];
        assert.equal(cell, row.rate === null ? '' : `${row.rate}%`, 'rate for ' + row.label);
        assert.equal(Number(cell.replace('%', '')), Math.round((row.paidCents / row.dueCents) * 100), 'rate matches paid/due for ' + row.label);
    });
});

test('the date column is the date the screen shows, never a raw timestamp', () => {
    const rows = sandbox.apartmentsCsvRows(report);
    // The preview renders formatDate(lastPaymentDate); the file must say the same thing.
    assert.equal(sandbox.exportCellDate(rows[4][5]), sandbox.toLatinDigits(sandbox.formatDate(report.rows[0].lastPaymentDate)));
    assert.equal(sandbox.exportCellDate(rows[5][5]), sandbox.toLatinDigits(sandbox.formatDate(report.rows[1].lastPaymentDate)));
    // 21:30 UTC is the same Cairo day, 22:15 UTC is already the next one — both follow the Cairo clock.
    assert.equal(sandbox.exportCellDate(rows[4][5]), '5 يناير 2026');
    assert.equal(sandbox.exportCellDate(rows[5][5]), '1 فبراير 2026');
    // apartmentsCsvRows keeps the raw value; buildCsv is what a manager actually downloads.
    const file = sandbox.buildCsv(rows);
    assert.doesNotMatch(file, /T\d{2}:\d{2}:\d{2}/, 'no ISO timestamp survives into the file');
    assert.match(file, /"5 يناير 2026"/);
    assert.match(file, /"1 فبراير 2026"/);
    assert.equal(rows[6][5], '');
});

test('a report with no apartments still exports a coherent, empty table', () => {
    const empty = { rangeLabel: 'يناير 2026', totals: { unitCount: 0, dueCents: 0, paidCents: 0, remainingCents: 0, rate: null }, rows: [] };
    const rows = sandbox.apartmentsCsvRows(empty);
    const totalRow = rows[rows.length - 1];
    assert.equal(totalRow[0], 'الإجمالي');
    assert.equal(totalRow[1], '0.00');
    assert.equal(totalRow[4], '');
    assert.doesNotMatch(JSON.stringify(rows), /NaN|undefined|null/);
});
