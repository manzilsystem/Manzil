// تصدير CSV لمراجعة الإقفال الشهري: نفس أرقام الشاشة وExcel، من نفس اللقطة.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const digitHelpers = require('./helpers/digits.cjs');

function loadModule() {
    const captured = { downloads: [], toasts: [] };
    const sandbox = {
        state: { buildingName: 'عمارة الاختبار' },
        ...digitHelpers,
        fmtNum: value => String(value),
        esc: value => String(value),
        renderReportHeader: () => '',
        renderReportStatTiles: () => '',
        renderSheetBlock: () => '',
        renderChartFoldContainer: () => '',
        renderReportNotes: () => '',
        document: { getElementById: () => null },
        REPORT_PDF_PALETTE: { sky: '#0ea5e9', emerald: '#10b981', rose: '#f43f5e', amber: '#f59e0b' },
        requireManager: () => true,
        toast: (message, tone) => captured.toasts.push({ message, tone }),
        downloadCsv: (filename, rows) => captured.downloads.push({ filename, rows }),
        exportRows: rows => rows,
        reportBasisLabel: () => 'تاريخ الدفع',
        reportBasisNote: () => 'يحسب بتاريخ الدفع والصرف الفعلي بتوقيت القاهرة',
        formatDate: () => '2026-12-11',
        activeBuildingId: 'b1',
        console, Number, JSON, Date
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'monthly-close.js'), 'utf8'), sandbox);
    return { run: code => vm.runInContext(code, sandbox), captured };
}

const fixture = {
    month: '2026-11',
    time_zone: 'Africa/Cairo',
    reconciled: true,
    totals: { opening_balance: 1000, income: 500, expenses: 200, transfers_in: 0, transfers_out: 0, net_movement: 300, closing_balance: 1300 },
    accounts: {
        main: { opening_balance: 700, income: 500, expenses: 200, transfers_in: 0, transfers_out: 0, net_movement: 300, closing_balance: 1000 },
        development: { opening_balance: 300, income: 0, expenses: 0, transfers_in: 0, transfers_out: 0, net_movement: 0, closing_balance: 300 }
    }
};

test('monthly close CSV carries the same summary and fund table as the Excel export', () => {
    const { run, captured } = loadModule();
    run(`monthlyCloseLastReport = { data: ${JSON.stringify(fixture)}, buildingId: 'b1', monthKey: '2026-11-01' };`);
    run('exportMonthlyCloseCsv()');
    assert.equal(captured.downloads.length, 1);
    const { filename, rows } = captured.downloads[0];
    assert.equal(filename, 'manzil_monthly_close_2026-11.csv');
    const flat = rows.map(row => row.join('|'));
    assert.ok(flat.some(line => line.startsWith('الأساس|تاريخ الدفع')), 'the basis line has to be in the file');
    assert.ok(flat.includes('رصيد أول الشهر|1000'));
    assert.ok(flat.includes('التحصيلات|500'));
    assert.ok(flat.includes('المصروفات|200'));
    assert.ok(flat.includes('صافي الحركة|300'));
    assert.ok(flat.includes('رصيد آخر الشهر|1300'));
    assert.ok(flat.includes('المطابقة|مطابق'));
    // three funds in monthlyCloseAccounts: main, development, and the emergency fund with no row.
    const header = flat.find(line => line.startsWith('الصندوق|رصيد أول الشهر'));
    assert.ok(header, 'the fund table header must be present');
    const totalLine = flat.find(line => line.startsWith('الإجمالي|'));
    assert.equal(totalLine, 'الإجمالي|1000|500|200|0|0|300|1300');
    const fundRows = flat.slice(flat.indexOf(header) + 1, flat.indexOf(totalLine));
    assert.equal(fundRows.length, 3, 'every fund the screen shows must have a row, including the zero one');
    assert.ok(fundRows.some(line => line.startsWith('صندوق الصيانة الطارئة|0')), 'a fund with no data prints zeros, not NaN');
    assert.doesNotMatch(flat.join('\n'), /NaN|undefined/);
});

test('monthly close CSV refuses to export without a fresh review', () => {
    const { run, captured } = loadModule();
    run('monthlyCloseLastReport = null;');
    run('exportMonthlyCloseCsv()');
    assert.equal(captured.downloads.length, 0);
    assert.equal(captured.toasts.length, 1);
    assert.equal(captured.toasts[0].tone, 'error');
});

test('the CSV button is wired and gated like the Excel one', () => {
    const root = path.join(__dirname, '..');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const app = fs.readFileSync(path.join(root, 'js', 'app.js'), 'utf8');
    const source = fs.readFileSync(path.join(root, 'js', 'monthly-close.js'), 'utf8');
    assert.match(html, /id="monthlyCloseCsvBtn"[^>]*data-on="click" data-action="exportMonthlyCloseCsv"[^>]*disabled/);
    assert.match(app, /'exportMonthlyCloseCsv'/);
    assert.equal((source.match(/monthlyCloseCsvBtn/g) || []).length, 2, 'disabled in the HTML, then looked up to disable on invalidate and while loading');
    assert.match(source, /if \(csvButton\) csvButton\.disabled = false;/, 'the review has to enable it');
});
