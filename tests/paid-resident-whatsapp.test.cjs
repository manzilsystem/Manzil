const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const digitHelpers = require('./helpers/digits.cjs');

// The apartment card keeps only its visible controls plus the ⋮ menu; the WhatsApp
// actions (receipt, arrears reminder) live in the apartment's تفاصيل page, which is
// what these tests render.
const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'crud.js'), 'utf8');
const start = source.indexOf('function buildResidentProfileHtml(');
const end = source.indexOf(String.fromCharCode(10) + 'function ', start + 10);
assert.ok(start >= 0 && end > start, 'buildResidentProfileHtml source must exist');
const profileSource = source.slice(start, end);

function renderProfile({ paid, hasReceipt = true, priorDebt = !paid, phone = '01012345678' }) {
    const month = 'نوفمبر 2026';
    const resident = { id: 'resident-1', name: 'أحمد', apartmentNumber: '3', phone, monthlyAmount: 100 };
    const income = hasReceipt
        ? [{ id: 'payment-1', residentId: resident.id, month, date: '2026-11-04T10:00:00.000Z', amount: 100, paymentMethod: 'cash' }]
        : [];
    const sandbox = {
        resident,
        state: { residents: [resident], income, defaultSubscription: 100 },
        getCurrentMonth: () => month,
        getMonthlyDueAmountForMonth: () => 100,
        getSubscriptionAmountForMonth: () => 100,
        getMonthlyDuePaidAmount: () => (paid ? 100 : 0),
        getMonthOutstanding: () => (paid ? 0 : 100),
        isSubscriptionMonthOverdue: () => true,
        calculateCumulativeDebt: () => ({ totalDebt: priorDebt ? 100 : 0, count: priorDebt ? 1 : 0 }),
        getResidentAdjustments: () => [],
        getResidentBillingStartKey: () => '2024-01',
        monthKeyToLabel: value => String(value || ''),
        adjustmentMonthKeyToLabel: value => String(value || ''),
        getAdjustmentKindLabel: value => String(value || ''),
        displayMonth: value => String(value || ''),
        getIncomePaymentMethodLabel: value => String(value || ''),
        formatSubscriptionAmount: value => String(value ?? 0),
        formatDate: value => String(value || ''),
        esc: value => String(value ?? ''),
        ...digitHelpers,
        fmtNum: value => String(value ?? 0)
    };
    vm.runInNewContext(profileSource + String.fromCharCode(10) + 'result = buildResidentProfileHtml(resident);', sandbox, { filename: 'js/crud.js' });
    return sandbox.result;
}

test('a settled month with a receipt offers the WhatsApp receipt from تفاصيل', () => {
    const html = renderProfile({ paid: true });
    assert.match(html, /data-action="sendIncomeReceiptOnWhatsApp" data-args='\["payment-1"\]'/);
    assert.match(html, /إيصال السداد واتساب/);
    assert.doesNotMatch(html, /sendWhatsAppReminderFromProfile/);
});

test('a settled month without a receipt offers no WhatsApp action', () => {
    const html = renderProfile({ paid: true, hasReceipt: false });
    assert.doesNotMatch(html, /sendIncomeReceiptOnWhatsApp|sendWhatsAppReminderFromProfile/);
});

test('arrears keep the WhatsApp reminder in تفاصيل', () => {
    const html = renderProfile({ paid: false, hasReceipt: false });
    assert.match(html, /data-action="sendWhatsAppReminderFromProfile" data-args='\["resident-1"\]'/);
    assert.match(html, /تذكير بالمتأخرات/);
    assert.doesNotMatch(html, /sendIncomeReceiptOnWhatsApp/);
});

test('a settled month with older arrears keeps both the reminder and the receipt', () => {
    const html = renderProfile({ paid: true, priorDebt: true });
    assert.match(html, /data-action="sendWhatsAppReminderFromProfile"/);
    assert.match(html, /data-action="sendIncomeReceiptOnWhatsApp"/);
});

test('an apartment without a phone gets neither WhatsApp action', () => {
    const html = renderProfile({ paid: false, hasReceipt: false, phone: '' });
    assert.doesNotMatch(html, /sendIncomeReceiptOnWhatsApp|sendWhatsAppReminderFromProfile/);
});
