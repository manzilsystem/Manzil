const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const digitHelpers = require('./helpers/digits.cjs');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const access = read('js/access.js');
const sw = read('sw.js');

function createOwnerAccess(role = 'owner', phone = '01012345678', extra = {}) {
    const opened = [];
    const messages = [];
    const printDocument = { html: '', listeners: {}, open() {}, write(value) { this.html += value; }, close() {}, getElementById(id) { return { addEventListener: (type, fn) => { printDocument.listeners[id + ':' + type] = fn; } }; } };
    const printWindow = {
        document: printDocument,
        focus() { this.focused = true; },
        print() { this.printed = true; },
        close() { this.closed = true; },
        opener: {}
    };
    const state = {
        managerPhone: phone,
        managerName: 'محمد المدير',
        buildingName: 'عمارة النور',
        residents: [{ id: 'unit-1', name: 'أحمد', apartmentNumber: '3' }],
        income: [
            { id: 'payment-1', residentId: 'unit-1', amount: 100, month: 'أكتوبر 2026', paymentMethod: 'instapay', date: '2026-11-04T10:00:00.000Z', notes: 'دفعة موزعة ABC123 (1/2)' },
            { id: 'payment-2', residentId: 'unit-1', amount: 50, month: 'نوفمبر 2026', paymentMethod: 'instapay', date: '2026-11-04T10:00:00.000Z', notes: 'دفعة موزعة ABC123 (2/2)' },
            { id: 'payment-3', residentId: 'unit-1', amount: 25, month: 'سبتمبر 2026', paymentMethod: 'cash', date: '2026-10-01T10:00:00.000Z', notes: 'سداد منفصل' },
            { id: 'foreign-payment', residentId: 'unit-2', amount: 999, month: 'أكتوبر 2026', paymentMethod: 'cash', date: '2026-11-04T10:00:00.000Z', notes: 'دفعة موزعة ABC123 (1/2)' },
            { id: 'other-note-payment', residentId: 'unit-1', amount: 999, month: 'ديسمبر 2026', paymentMethod: 'cash', date: '2026-11-04T10:00:00.000Z', notes: 'ملاحظة دفعة موزعة ABC123 (1/2) - ليست علامة دفعة مجمعة' }
        ]
    };
    const sandbox = {
        state,
        currentUserRole: role,
        currentResidentId: 'unit-1',
        activeSession: { user: { id: 'owner-user-1' } },
        activeBuildingId: 'building-1',
        esc: value => String(value ?? '').replace(/[&<>"']/g, character => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        })[character]),
        document: { addEventListener() {} },
        updateAccessSwitchButton() {},
        toast: (message, type) => messages.push({ message, type }),
        window: { open: url => { opened.push(url); return printWindow; } },
        setTimeout: callback => { callback(); return 0; },
        ...digitHelpers, fmtNum: value => String(value ?? 0),
        fmtMoney: value => `${String(value ?? 0)} ج.م`,
        fmtMoneyExact: value => String(value ?? 0),
        formatDate: () => '04/11/2026',
        getIncomePaymentMethodLabel: method => method === 'instapay' ? 'InstaPay' : 'نقدًا',
        getReceiptThankYouMessage: () => 'شكراً لالتزامكم.',
        encodeURIComponent,
        ...extra
    };
    const api = vm.runInNewContext(
        access + String.fromCharCode(10) + '({ groupOwnerPaymentsIntoReceipts, getOwnerManagerWhatsAppPhone, contactOwnerManager, reportOwnerPayment, ownerPortalDate, printOwnerReceipt, receiptMonthStatus, buildReceiptDocument })',
        sandbox,
        { filename: 'js/access.js' }
    );
    return { api, opened, messages, state, printDocument, printWindow };
}

test('owner receipts combine distributed collections into one receipt and remain scoped to the current unit', () => {
    const { api } = createOwnerAccess();
    const receipts = api.groupOwnerPaymentsIntoReceipts('unit-1');
    assert.equal(receipts.length, 3);

    const distributed = receipts.find(receipt => receipt.reference === 'ABC123');
    assert.ok(distributed);
    assert.equal(distributed.totalAmount, 150);
    assert.equal(distributed.payments.length, 2);
    assert.equal(distributed.payments.map(payment => payment.month).join('|'), 'أكتوبر 2026|نوفمبر 2026');

    const separate = receipts.find(receipt => receipt.reference === 'PAYMENT3');
    assert.ok(separate);
    assert.equal(separate.totalAmount, 25);
    assert.ok(receipts.every(receipt => receipt.payments.every(payment => payment.residentId === 'unit-1')));
    const unrelated = receipts.find(receipt => receipt.payments.some(payment => payment.id === 'other-note-payment'));
    assert.ok(unrelated);
    assert.equal(unrelated.payments.length, 1);
    assert.equal(unrelated.totalAmount, 999);
});

test('owner portal includes receipts, monthly arrears detail and direct manager contact', () => {
    assert.match(access, /function groupOwnerPaymentsIntoReceipts\(residentId\)/);
    assert.match(access, /aria-labelledby="ownerReceiptsTitle"/);
    assert.match(access, /إيصالات دفعاتك/);
    assert.match(access, /الشهور المتأخرة/);
    assert.match(access, /function contactOwnerManager\(\)/);
    assert.match(access, /href="tel:\$\{esc\(managerPhoneTel\)\}"/);
    assert.match(access, /data-action="contactOwnerManager"/);
    assert.match(access, /currentUserRole !== 'owner'/);
});

test('owner can contact the building manager through the configured WhatsApp number', () => {
    const { api, opened } = createOwnerAccess();
    assert.equal(api.getOwnerManagerWhatsAppPhone(), '201012345678');
    api.contactOwnerManager();

    assert.equal(opened.length, 1);
    const url = new URL(opened[0]);
    assert.equal(url.pathname, '/201012345678');
    const message = url.searchParams.get('text');
    assert.match(message, /عمارة النور/);
    assert.match(message, /الشقة: شقة ٣/);
    assert.match(message, /أحمد/);
});

test('manager cannot use the owner-only contact action and missing manager phone is handled', () => {
    const manager = createOwnerAccess('manager');
    manager.api.contactOwnerManager();
    assert.equal(manager.opened.length, 0);

    const missingPhone = createOwnerAccess('owner', '');
    missingPhone.api.contactOwnerManager();
    assert.equal(missingPhone.opened.length, 0);
    assert.match(missingPhone.messages[0].message, /رقم مدير العمارة غير مسجل/);
});

test('owner can report a payment to the manager on WhatsApp with amount and month', () => {
    assert.match(access, /data-action="reportOwnerPaymentFromButton" data-pass="element"/);
    const { api, opened } = createOwnerAccess();
    api.reportOwnerPayment('350', 'نوفمبر 2026');
    assert.equal(opened.length, 1);
    const url = new URL(opened[0]);
    assert.equal(url.pathname, '/201012345678');
    const message = url.searchParams.get('text');
    assert.match(message, /دفعت ٣٥٠ ج\.م عن شهر نوفمبر ٢٠٢٦/);
    assert.doesNotMatch(message, /[0-9]/, 'رسالة المالك للمدير كلها بأرقام عربي-هندية');
    assert.match(message, /الشقة: شقة ٣/);
    const noAmount = createOwnerAccess();
    noAmount.api.reportOwnerPayment('abc', '');
    assert.doesNotMatch(new URL(noAmount.opened[0]).searchParams.get('text'), /ج\.م/);
    const manager = createOwnerAccess('manager');
    manager.api.reportOwnerPayment('100', 'x');
    assert.equal(manager.opened.length, 0);
});

test('the report button names the arrears months when this month is already paid', () => {
    const text = (...args) => {
        const { api, opened } = createOwnerAccess();
        api.reportOwnerPayment(...args);
        return new URL(opened[0]).searchParams.get('text');
    };
    const one = text('300', '', 'أكتوبر 2026');
    assert.match(one, /دفعت ٣٠٠ ج\.م عن متأخرات شهر أكتوبر ٢٠٢٦\./);
    assert.doesNotMatch(one, /ديسمبر/);
    assert.doesNotMatch(one, /[0-9]/, 'شهور المتأخرات في الرسالة بأرقام عربي-هندية');
    assert.match(text('300', '', 'أكتوبر 2026|نوفمبر 2026'), /عن متأخرات شهور أكتوبر ٢٠٢٦ ونوفمبر ٢٠٢٦\./);
    assert.match(text('900', '', 'يناير 2026|فبراير 2026|مارس 2026|أبريل 2026'), /عن متأخرات من يناير ٢٠٢٦ إلى أبريل ٢٠٢٦ \(٤ أشهر\)\./);
    const months = n => Array.from({ length: n }, (_, i) => 'شهر' + (i + 1)).join('|');
    assert.match(text('900', '', months(10)), /(١٠ أشهر)/);
    assert.match(text('900', '', months(11)), /(١١ شهرًا)/);
    // With something left this month the message still names that month.
    assert.match(text('100', 'ديسمبر 2026', ''), /دفعت ١٠٠ ج\.م عن شهر ديسمبر ٢٠٢٦\./);
    // The report carries the total due now: this month's remainder and the earlier arrears together.
    assert.match(text('13800', 'نوفمبر 2026', 'يناير 2026|فبراير 2026'), /دفعت ١٣٬٨٠٠ ج\.م عن شهر نوفمبر ٢٠٢٦ ومتأخرات شهور يناير ٢٠٢٦ وفبراير ٢٠٢٦\./);
    // The button hands over the earlier arrears months; the month itself only when it has something left or no arrears exist.
    assert.match(access, /data-arrears="\$\{esc\(previousArrears > 0 \? reportArrearsMonths : ''\)\}"/);
});

test('the owner portal date is the Cairo date whatever the device time zone', () => {
    const { api } = createOwnerAccess();
    // 22:30 UTC on 31 Dec is already 1 Jan in Cairo (UTC+2).
    assert.match(api.ownerPortalDate('2026-12-31T22:30:00Z'), /٢٠٢٧/);
    assert.match(api.ownerPortalDate('2026-12-31T20:30:00Z'), /٢٠٢٦/);
    assert.equal(api.ownerPortalDate(''), '');
});

test('owner can print a unit-scoped receipt with all distributed months and save it as PDF', () => {
    const { api, opened, printDocument, printWindow } = createOwnerAccess();
    const receipt = api.groupOwnerPaymentsIntoReceipts('unit-1').find(item => item.reference === 'ABC123');
    api.printOwnerReceipt(receipt.id);

    assert.equal(opened[0], '');
    assert.match(printDocument.html, /إيصال استلام/);
    assert.match(printDocument.html, /عمارة النور/);
    assert.match(printDocument.html, /أحمد/);
    assert.match(printDocument.html, /الشقة<\/div><div class="value">شقة 3/);
    assert.match(printDocument.html, /أكتوبر ٢٠٢٦/);
    assert.match(printDocument.html, /نوفمبر ٢٠٢٦/);
    assert.match(printDocument.html, /المبلغ المستلم/);
    assert.match(printDocument.html, /150 ج.م/);
    assert.match(printDocument.html, /<button type="button" id="receiptPrintButton">/);
    assert.doesNotMatch(printDocument.html, /\bon(?:click|load|error)=/i, 'the receipt document carries no inline handlers');
    printWindow.printed = false;
    printDocument.listeners['receiptPrintButton:click']();
    assert.equal(printWindow.printed, true, 'the print button is wired from the opener');
    // الورقة لازم تكون A4 صريحة، وإلا المعاينة والطبع بياخدوا مقاس الطابعة الافتراضي.
    assert.match(printDocument.html, /@page \{ size:A4; margin:10mm; \}/);
    assert.match(printDocument.html, /thead \{ display:table-header-group/);
    assert.match(printDocument.html, /<tr class="closing-row"><td colspan="4" class="closing">[\s\S]*class="total"[\s\S]*<footer>[\s\S]*<\/footer>\s*<\/td><\/tr><\/tbody>/);
    assert.doesNotMatch(printDocument.html, /999/);
    assert.equal(printWindow.opener, null);
    assert.equal(printWindow.focused, true);
    assert.equal(printWindow.printed, true);
});

test('printing owner receipts is unavailable to the manager role', () => {
    const { api, opened } = createOwnerAccess('manager');
    api.printOwnerReceipt('any-receipt');
    assert.equal(opened.length, 0);
});

test('owner portal feature refreshes the installed application cache', () => {
    assert.match(sw, /CACHE_NAME = 'manzil-[0-9a-f]{10}'/);
});

test('owner portal keeps one numeral style and folds the payment details inside the month sheet', () => {
    assert.match(access, /toLocaleDateString\('ar-EG'/);
    assert.doesNotMatch(access.slice(access.indexOf('function renderOwnerPortal'), access.indexOf('portal.classList.remove', access.indexOf('portal.innerHTML = `'))), /\$\{(?:esc\()?formatDate\(/, 'portal cards use the Latin-digit date helper');
    const portal = access.slice(access.indexOf('portal.innerHTML = `'));
    // قرار (أ): سطر الإشعارات اتشال من البوابة خلاص، والقائمة بقت جوّه لوحة الجرس.
    assert.doesNotMatch(portal, /ow-strip|ownerNotificationsTitle/, 'the notification strip is gone from the portal');
    assert.match(portal, /<details class="ow-fold ow-pay"/);
    // بند م٢ من مراجعة صاحب المشروع: «كيف أدفع؟» قبل زر الإبلاغ — المالك بيدور على طريقة
    // الدفع الأول، والإبلاغ عن دفعة دفعها هو الخطوة اللي بعدها. الزر لسه بره الطية.
    assert.ok(portal.indexOf('ow-fold ow-pay') < portal.indexOf('reportOwnerPaymentFromButton'), 'payment instructions come before the report button');
    assert.ok(portal.indexOf('</details>') < portal.indexOf('reportOwnerPaymentFromButton'), 'the report button stays outside the fold');
    assert.ok(portal.indexOf('ow-fold ow-pay') < portal.indexOf('ownerReceiptsTitle'), 'the month sheet leads, receipts follow');
});

test('a receipt shows, per month, what was paid before it and what is left after it', () => {
    const due = new Map([['نوفمبر 2026', 200], ['ديسمبر 2026', 200]]);
    const { api, state } = createOwnerAccess('owner', '01012345678', {
        getMonthlyDueAmountForMonth: (_resident, month) => due.get(month) || 0,
        isSubscriptionIncome: payment => payment.purposeCode !== 'settlement',
        getSettlementAdjustmentForMonth: (_residentId, month) => month === 'يناير 2027' ? { id: 'settle-1' } : null
    });
    const pay = (id, amount, month, date, extra = {}) => ({ id, residentId: 'unit-1', amount, month, paymentMethod: 'cash', date, notes: '', ...extra });
    state.income = [
        pay('adv', 140, 'نوفمبر 2026', '2026-10-20T09:00:00.000Z'),
        pay('later', 60, 'نوفمبر 2026', '2026-11-05T09:00:00.000Z'),
        pay('other-unit', 500, 'نوفمبر 2026', '2026-10-01T09:00:00.000Z', { residentId: 'unit-2' }),
        pay('dec', 50, 'ديسمبر 2026', '2026-11-05T09:00:00.000Z'),
        pay('jan', 10, 'يناير 2027', '2026-11-05T09:00:00.000Z')
    ];
    const resident = state.residents[0];
    const receiptFor = id => api.groupOwnerPaymentsIntoReceipts('unit-1').find(receipt => receipt.payments.some(payment => payment.id === id));
    // The advance: nothing before it, 60 left for November.
    assert.deepEqual(JSON.parse(JSON.stringify(api.receiptMonthStatus(receiptFor('adv'), resident))), [{ month: 'نوفمبر 2026', paidBefore: 0, remaining: 60 }]);
    // The later payment: 140 before it, nothing left.
    assert.deepEqual(JSON.parse(JSON.stringify(api.receiptMonthStatus(receiptFor('later'), resident))), [{ month: 'نوفمبر 2026', paidBefore: 140, remaining: 0 }]);
    // Other units never count, and a month with a prior-balance settlement is not shown.
    assert.deepEqual(JSON.parse(JSON.stringify(api.receiptMonthStatus(receiptFor('dec'), resident))), [{ month: 'ديسمبر 2026', paidBefore: 0, remaining: 150 }]);
    assert.deepEqual(JSON.parse(JSON.stringify(api.receiptMonthStatus(receiptFor('jan'), resident))), []);
    const html = api.buildReceiptDocument(receiptFor('later'), resident, 'manager');
    assert.match(html, /مدفوع مسبقاً لهذا الشهر/);
    assert.match(html, /المتبقي بعد الدفعة/);
    assert.match(html, /<tr class="status status-row"><td colspan="4"><div class="srow"><span>نوفمبر [^<]+<\/span><span>140 ج\.م<\/span><span>0 ج\.م<\/span>/);
    assert.doesNotMatch(api.buildReceiptDocument(receiptFor('jan'), resident, 'manager'), /مدفوع مسبقاً لهذا الشهر/);
});
