const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const digitHelpers = require('./helpers/digits.cjs');
const { floorHelpers } = require('./helpers/floors.cjs');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'render.js'), 'utf8');
const start = source.indexOf('function residentLastPayment(');
const end = source.indexOf(String.fromCharCode(10) + 'function clearResidentFilters(', start);
assert.ok(start >= 0 && end > start, 'the apartment sheet source must exist');
const sheetSource = source.slice(start, end);

/** Opens the apartment sheet in a sandbox and returns the markup it wrote. */
function renderSheet({ paid, priorDebt = !paid, phone = '01012345678' }) {
    const body = { innerHTML: '' };
    const resident = { id: 'resident-1', name: 'أحمد', apartmentNumber: '3', floor: '1', phone, monthlyAmount: 100 };
    const income = paid
        ? [{ id: 'payment-1', residentId: resident.id, month: 'نوفمبر 2026', date: '2026-11-04T10:00:00.000Z', amount: 100 }]
        : [];
    const sandbox = {
        ...floorHelpers,
        state: { residents: [resident], income, defaultSubscription: 100 },
        document: { getElementById: id => (id === 'apartmentSheetBody' ? body : { textContent: '' }) },
        getMonthOutstanding: () => (paid ? 0 : 100),
        getMonthlyDuePaidAmount: () => (paid ? 100 : 0),
        calculateCumulativeDebt: () => ({ totalDebt: priorDebt ? 100 : 0, count: priorDebt ? 1 : 0 }),
        getCurrentMonth: () => 'نوفمبر 2026',
        getResidentCurrentBillingState: () => 'active',
        isSubscriptionMonthOverdue: () => true,
        displayMonth: month => String(month || ''),
        esc: value => String(value ?? ''),
        toast: () => {},
        openModal: () => {},
        requireManager: () => true,
        ...digitHelpers,
        arabicCount: value => String(value ?? 0),
        ARREARS_MONTH_FORMS: {},
        fmtNum: value => String(value ?? 0)
    };
    vm.runInNewContext(
        sheetSource + String.fromCharCode(10) + "openApartmentSheet('resident-1');",
        sandbox,
        { filename: 'js/render.js' }
    );
    return body.innerHTML;
}

const actionsOf = html => [...html.matchAll(/data-action="([A-Za-z]+)"/g)].map(match => match[1]).sort();

test('the sheet reminds, edits, suspends and opens the apartment file, nothing else', () => {
    assert.deepEqual(actionsOf(renderSheet({ paid: false })), [
        'editResident',
        'openResidentProfile',
        'openResidentSuspendModal',
        'sendWhatsAppReminder'
    ]);
});

test('recording a payment is not offered on the sheet: it lives in the collections screen', () => {
    for (const paid of [true, false]) assert.doesNotMatch(renderSheet({ paid }), /quickPayResident|تسجيل دفع/);
});

test('calling and receipts live in the apartment file, not on the sheet', () => {
    for (const paid of [true, false]) {
        const html = renderSheet({ paid });
        assert.doesNotMatch(html, /href="tel:|sendIncomeReceiptOnWhatsApp|<span>إيصال<\/span>|<span>اتصال<\/span>/);
    }
});

test('an apartment in arrears keeps the WhatsApp reminder', () => {
    const html = renderSheet({ paid: false });
    assert.match(html, /data-action="sendWhatsAppReminder" data-args='\["resident-1"\]'/);
    assert.match(html, /<span>تذكير<\/span>/);
});

test('a settled apartment shows no reminder for a month it already paid', () => {
    assert.doesNotMatch(renderSheet({ paid: true }), /sendWhatsAppReminder/);
});

test('a paid month keeps the reminder while older months are still owed', () => {
    assert.match(renderSheet({ paid: true, priorDebt: true }), /sendWhatsAppReminder/);
});

test('an apartment without a phone shows no WhatsApp action and keeps the rest', () => {
    const html = renderSheet({ paid: false, phone: '' });
    assert.doesNotMatch(html, /sendWhatsAppReminder|href="tel:/);
    assert.match(html, /data-action="openResidentProfile"/);
    assert.match(html, /data-action="editResident"/);
});
