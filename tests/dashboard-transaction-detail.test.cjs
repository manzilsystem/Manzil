const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const digitHelpers = require('./helpers/digits.cjs');

const root = path.join(__dirname, '..');
const render = fs.readFileSync(path.join(root, 'js/render.js'), 'utf8');

/** A fake element that keeps whatever the sheet writes into it. */
function fakeElement() {
    return {
        innerHTML: '',
        textContent: '',
        children: [],
        attrs: {},
        classList: { removed: [], remove(name) { this.removed.push(name); } },
        setAttribute(name, value) { this.attrs[name] = value; },
        replaceChildren() { this.children = []; }
    };
}

function loadSheet() {
    const elements = {};
    const element = id => (elements[id] ||= fakeElement());
    const start = render.indexOf('function renderTransactionDetail(');
    const end = render.indexOf('/** زر «افتح الشاشة الكاملة» جوه لوحة التفاصيل. */', start);
    const sandbox = {
        document: { getElementById: element },
        state: {
            managerName: 'محمد عادل',
            residents: [{ id: 'r1', name: 'أحمد سمير', apartmentNumber: '12' }]
        },
        esc: value => String(value ?? ''),
        fmtNum: digitHelpers.fmtNumDisplay,
        toArabicDigits: digitHelpers.toArabicDigits,
        displayMonth: digitHelpers.displayMonth,
        formatDate: () => '٥ ديسمبر ٢٠٢٦',
        dashDetailMoney: value => `<b>${digitHelpers.fmtNumMessage(value)} ج.م</b>`,
        getIncomePurposeLabel: () => 'اشتراك شهري',
        getIncomePaymentMethodLabel: () => 'فودافون كاش',
        getCashAccountLabel: () => 'الخزنة الرئيسية',
        incomeReceiptReference: digitHelpers.incomeReceiptReference,
        stripIncomeBatchNote: notes => String(notes || ''),
        JSON
    };
    vm.runInNewContext(`${render.slice(start, end)}\nthis.renderTransactionDetail = renderTransactionDetail;`, sandbox);
    return { api: sandbox, element };
}

test('tapping one movement on the dashboard opens its own detail sheet', () => {
    assert.match(render, /data-action="openTransactionDetail"/, 'the recent list opens the sheet, not the whole tab');
    assert.match(render, /function openTransactionDetail\(kind, id\)/);
    assert.doesNotMatch(
        render.slice(render.indexOf('function renderDashRecent'), render.indexOf('function renderDashRecent') + 2000),
        /dash-op[^`]*data-action="switchTab"/,
        'a recent movement no longer jumps to the tab'
    );
});

test('the detail sheet names the date, type, amount, flat, resident, method, receipt and who recorded it', () => {
    const { api, element } = loadSheet();
    api.renderTransactionDetail(true, {
        id: 'i1', residentId: 'r1', amount: 1250.5, month: 'نوفمبر ٢٠٢٦', date: '2026-12-05',
        purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'vodafone_cash',
        notes: 'دفعة موزعة AB12CD34 (1/2)'
    });
    const body = element('dashDetailBody').innerHTML;
    for (const label of ['التاريخ', 'النوع', 'المبلغ', 'الشقة', 'المستأجر', 'طريقة الدفع', 'رقم الإيصال', 'سجّلها']) {
        if (label === 'المبلغ') continue; // the amount sits in the summary line above the fields
        assert.ok(body.includes(`>${label}<`), `the sheet shows «${label}»`);
    }
    assert.match(element('dashDetailSummary').innerHTML, /١٬٢٥٠٫٥ ج\.م/);
    assert.match(body, /شقة ١٢/);
    assert.match(body, /أحمد سمير/);
    assert.match(body, /فودافون كاش/);
    assert.match(body, /محمد عادل/);
    // The receipt number is an identifier a person reads back and copies, so it stays Latin.
    assert.match(body, /AB12CD34/);
    assert.equal(element('dashDetailTitle').textContent, 'تفاصيل الحركة');
    assert.equal(element('dashDetailAction').textContent, 'افتح التحصيلات');
});

test('an expense sheet shows its own fields and sends the manager to the expenses tab', () => {
    const { api, element } = loadSheet();
    api.renderTransactionDetail(false, {
        id: 'e1', title: 'صيانة الأسانسير', amount: 800, month: 'نوفمبر ٢٠٢٦',
        date: '2026-12-04', category: 'صيانة', notes: 'فاتورة رقم 44'
    });
    const body = element('dashDetailBody').innerHTML;
    assert.match(body, /صيانة الأسانسير/);
    assert.match(body, /مصروف · صيانة/);
    assert.match(body, /فاتورة رقم 44/);
    assert.match(element('dashDetailSummary').innerHTML, /٨٠٠ ج\.م/);
    assert.equal(element('dashDetailAction').textContent, 'افتح المصروفات');
    assert.deepEqual(JSON.parse(element('dashDetailAction').attrs['data-args']), ['expenses']);
});
