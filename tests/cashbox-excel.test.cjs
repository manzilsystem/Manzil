// Behavioral tests for the cashbox Excel export: fund movement for the chosen month plus that month's transfers.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const digitHelpers = require('./helpers/digits.cjs');

const monthsNames = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function loadModule() {
    const sandbox = {
        ...digitHelpers,
        state: {
            startingBalance: 1000,
            cashAccountBalances: { main: 1200, development: 100, emergency: 0 },
            income: [{ amount: 500, cashAccountCode: 'main', date: '2026-11-05T10:00:00Z', month: 'نوفمبر 2026' }],
            expenses: [{ amount: 200, cashAccountCode: 'main', month: 'نوفمبر 2026' }],
            cashTransfers: [
                { amount: 100, fromAccountCode: 'main', toAccountCode: 'development', transferredAt: '2026-11-10T09:00:00Z', notes: 'تطوير' },
                { amount: 50, fromAccountCode: 'main', toAccountCode: 'emergency', transferredAt: '2026-10-10T09:00:00Z', notes: 'قديم' }
            ]
        },
        monthsNames,
        appNow: ms => new Date(ms),
        getCurrentMonth: () => 'نوفمبر 2026',
        normalizeMonthLabel: value => String(value || '').trim(),
        esc: value => String(value),
        formatDate: value => String(value || ''),
        requireManager: () => true,
        exportReportExcel: (name, sheets) => { sandbox.captured = { name, sheets }; },
        toast: () => {},
        document: { getElementById: () => null },
        console, Number, JSON, String, Object, Array, Math
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'cashbox.js'), 'utf8'), sandbox);
    return code => vm.runInContext(code, sandbox);
}

test('the cashbox Excel export carries each fund movement for the chosen month and a totals row', () => {
    const run = loadModule();
    run(`document.getElementById = id => id === 'cashboxSummaryMonth' ? { value: 'نوفمبر 2026' } : null;
        exportCashboxExcel();`);
    const captured = run('captured');
    assert.equal(captured.name, 'manzil_cashbox_2026-11');
    assert.equal(captured.sheets.length, 2);
    const funds = captured.sheets[0].rows;
    assert.equal(JSON.stringify(funds[0]), JSON.stringify(['الصندوق', 'رصيد أول الشهر', 'التحصيلات', 'المصروفات', 'تحويلات واردة', 'تحويلات صادرة', 'صافي الحركة', 'رصيد آخر الشهر']));
    assert.equal(funds.length, 5, 'header, three funds and the totals row');
    // Opening carries everything before the month: the main fund starts at 1000 and the October transfer moved 50 out.
    assert.equal(JSON.stringify(funds[1]), JSON.stringify(['الخزنة الرئيسية', 950, 500, 200, 0, 100, 200, 1150]));
    assert.equal(JSON.stringify(funds[2]), JSON.stringify(['صندوق التطوير', 0, 0, 0, 100, 0, 100, 100]));
    assert.equal(JSON.stringify(funds[3]), JSON.stringify(['صندوق الصيانة الطارئة', 50, 0, 0, 0, 0, 0, 50]));
    assert.equal(JSON.stringify(funds[4]), JSON.stringify(['الإجمالي', 1000, 500, 200, 100, 100, 300, 1300]));
});

test('the cashbox Excel export lists only the chosen month in the internal transfers sheet', () => {
    const run = loadModule();
    run(`document.getElementById = id => id === 'cashboxSummaryMonth' ? { value: 'نوفمبر 2026' } : null;
        exportCashboxExcel();`);
    const transfers = run('captured').sheets[1].rows;
    assert.equal(JSON.stringify(transfers[0]), JSON.stringify(['التاريخ', 'من صندوق', 'إلى صندوق', 'المبلغ', 'السبب']));
    assert.equal(transfers.length, 2, 'header plus the November transfer only');
    assert.equal(JSON.stringify(transfers[1]), JSON.stringify(['2026-11-10', 'الخزنة الرئيسية', 'صندوق التطوير', 100, 'تطوير']));
});

test('the cashbox Excel export writes Latin numbers, never Arabic-Indic digits', () => {
    const run = loadModule();
    run(`document.getElementById = id => id === 'cashboxSummaryMonth' ? { value: 'نوفمبر 2026' } : null;
        exportCashboxExcel();`);
    const body = JSON.stringify(run('captured').sheets);
    assert.equal(/[٠-٩]/.test(body), false, 'spreadsheets carry Latin digits');
});
