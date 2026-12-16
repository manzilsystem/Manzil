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
const digitHelpers = require('./helpers/digits.cjs');

const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, 'js', name), 'utf8');

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const ownerReports = read('owner-reports.js');
const app = read('app.js');
const access = read('access.js');
const reports = __readReportsBundle();
const crud = read('crud.js');
const css = fs.readFileSync(path.join(root, 'css', 'style.css'), 'utf8');

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const METHODS = Object.freeze({ cash: 'نقدًا', wallet: 'محفظة إلكترونية', instapay: 'InstaPay', bank_transfer: 'تحويل بنكي' });

function monthKeyToLabel(key) {
    const [year, month] = String(key || '').split('-').map(Number);
    return !year || !month || month < 1 || month > 12 ? '' : `${MONTHS[month - 1]} ${year}`;
}

function arabicCount(n, forms) {
    const count = Number(n) || 0;
    if (count === 0) return forms.zero;
    if (count === 1) return forms.one;
    if (count === 2) return forms.two;
    return String(count) + ' ' + (count <= 10 ? forms.few : forms.many);
}

function esc(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** The module is a plain browser script: it is loaded into a context and driven by name. */
function loadOwnerReports(residents = []) {
    const sandbox = {
        state: { residents },
        INCOME_PAYMENT_METHOD_LABELS: METHODS,
        monthKeyToLabel,
        getCurrentMonth: () => 'نوفمبر 2026',
        arabicCount,
        esc,
        formatDate: iso => (iso ? '٢ ديسمبر ٢٠٢٦' : ''),
        document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
        setTimeout: () => 0,
        requireManager: () => true,
        toast: () => {},
        confirm: () => true,
        activeSession: { user: { id: 'manager-1' } },
        activeBuildingId: 'building-1',
        supabaseClient: null,
        ...digitHelpers,
        // الأرقام في الواجهة عربية-هندية زي التطبيق.
        fmtNum: digitHelpers.fmtNumDisplay,
        fmtNumMessage: digitHelpers.fmtNumMessage,
        toArabicDigitsMessage: digitHelpers.toArabicDigitsMessage,
        formatApartmentLabelMessage: digitHelpers.formatApartmentLabelMessage,
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext(ownerReports, ctx, { filename: 'js/owner-reports.js' });
    return {
        ctx,
        run: code => vm.runInContext(code, ctx),
        fn: name => vm.runInContext(name, ctx)
    };
}

const PENDING_REPORT = {
    id: 'a1b2c3d4-0000-0000-0000-000000000001',
    building_id: 'building-1',
    resident_id: 'r1',
    month: '2026-11',
    amount: 350,
    method: 'instapay',
    note: 'تحويل بنكي',
    photo_path: 'building-1/transfer.jpg',
    status: 'pending',
    reported_by: 'owner-user',
    decided_by: null,
    decided_at: null,
    decision_reason: null,
    created_at: '2026-12-01T09:00:00.000Z'
};

test('the owner-report queue sits at the top of the arrears panel and never prints', () => {
    const panel = html.slice(html.indexOf('id="arrearsPanel"'), html.indexOf('id="auditLogPanel"'));
    assert.ok(panel.includes('id="ownerReportsQueue"'), 'the queue must live inside the arrears panel');
    assert.match(panel, /<div id="ownerReportsQueue" class="owner-reports-queue no-print">/);
    assert.match(panel, /data-action="refreshOwnerReportsQueue"/);
    assert.match(panel, /id="ownerReportsList"/);
    assert.match(panel, /القبول بيسجل الدفعة بنفس فحوصات التحصيل/);
    assert.doesNotMatch(panel, /onclick=|onchange=/);
});

test('every queue control is reachable through the CSP dispatcher', () => {
    for (const action of ['acceptOwnerPaymentReport', 'rejectOwnerPaymentReport', 'retryOwnerReportLink', 'refreshOwnerReportsQueue']) {
        assert.match(app, new RegExp(`'${action}',`), `${action} must be in DELEGATED_ACTIONS`);
    }
    assert.match(ownerReports, /data-action="acceptOwnerPaymentReport"/);
    assert.match(ownerReports, /data-action="rejectOwnerPaymentReport"/);
    assert.match(ownerReports, /data-action="retryOwnerReportLink"/);
});

test('opening the arrears report loads the queue, and the notification path lands there', () => {
    assert.match(reports, /if \(tab === 'arrears' && typeof refreshOwnerReportsQueue === 'function'\) refreshOwnerReportsQueue\(\)/);
    assert.match(access, /const route = managerNotificationRoute\(raw\)/);
    assert.match(access, /url\.searchParams\.get\('tab'\)/);
    assert.match(access, /url\.searchParams\.get\('report'\)/);
    assert.match(access, /focusOwnerReportsQueue/);
});

test('the notification route turns the stored action_path into tab + report', () => {
    const source = access.slice(access.indexOf('function managerNotificationRoute'), access.indexOf('function requestOwnerPinOnWhatsApp'));
    const sandbox = { location: { origin: 'https://app.example' }, URL };
    const ctx = vm.createContext(sandbox);
    vm.runInContext(source, ctx);
    const route = vm.runInContext("managerNotificationRoute('/?tab=reports&report=arrears')", ctx);
    assert.deepEqual(JSON.parse(JSON.stringify(route)), { tab: 'reports', report: 'arrears', focus: 'ownerReports' });
    assert.equal(vm.runInContext("managerNotificationRoute('#tab-reports')", ctx), null);
    assert.equal(vm.runInContext("managerNotificationRoute('')", ctx), null);
});

test('accepting a report reuses the collection core instead of a parallel save', () => {
    assert.match(ownerReports, /await submitIncomePayment\(ownerReportIncomeInput\(report, purpose\), \{ openReceipt: false \}\)/);
    assert.match(ownerReports, /supabaseClient\.rpc\('accept_owner_payment_report', \{/);
    assert.match(ownerReports, /supabaseClient\.rpc\('reject_owner_payment_report', \{/);
    // The core has to hand back the rows it saved, otherwise the report cannot be linked to them.
    assert.match(crud, /const openReceipt = options\.openReceipt !== false;/);
    assert.match(crud, /if \(openReceipt && !assistantFromChat && typeof openIncomeReceiptModal === 'function'/);
    assert.match(crud, /\/\/ صفوف الدفعة اللي اتسجلت فعلاً — قبول بلاغ المالك بيربطها بالبلاغ\.\n    return rows;/);
    assert.match(crud, /return submitIncomePayment\(\{/);
});

test('a month report becomes a subscription payment and anything else an "other" payment', () => {
    const { fn } = loadOwnerReports([{ id: 'r1', name: 'أحمد', apartmentNumber: '3' }]);
    const input = fn('ownerReportIncomeInput')(PENDING_REPORT, 'subscription');
    assert.equal(input.residentId, 'r1');
    assert.equal(input.amount, 350);
    assert.equal(input.purpose, 'subscription');
    assert.deepEqual([...input.selectedMonths], ['نوفمبر 2026']);
    assert.equal(input.month, 'نوفمبر 2026');
    assert.equal(input.paymentMethod, 'instapay');
    assert.equal(input.cashAccountCode, 'main');

    const other = fn('ownerReportIncomeInput')(PENDING_REPORT, 'other');
    assert.equal(other.purpose, 'other');
    assert.deepEqual([...other.selectedMonths], []);
    assert.equal(other.month, 'نوفمبر 2026', 'the row still carries the month it was reported for');

    const noMonth = fn('ownerReportIncomeInput')({ ...PENDING_REPORT, month: null }, 'subscription');
    assert.equal(noMonth.purpose, 'other');
    assert.equal(noMonth.month, 'نوفمبر 2026', 'with no month the payment lands on the current month');

    const unknownMethod = fn('ownerReportIncomeInput')({ ...PENDING_REPORT, method: 'cheque' }, 'subscription');
    assert.equal(unknownMethod.paymentMethod, 'cash');
});

test('the payment note names the report so the income row explains where it came from', () => {
    const { fn } = loadOwnerReports();
    const note = fn('ownerReportIncomeNote')(PENDING_REPORT);
    assert.match(note, /قبول بلاغ دفعة المالك/);
    assert.match(note, /شهر نوفمبر 2026/);
    assert.match(note, /ملاحظة المالك: تحويل بنكي/);
    assert.match(note, /مع البلاغ صورة/);
    assert.match(note, /بلاغ a1b2c3d4/);
    assert.ok(fn('ownerReportIncomeNote')({ ...PENDING_REPORT, note: 'س'.repeat(600) }).length <= 500);
});

test('an accepted report with no linked payments still renders — the link is not a precondition', () => {
    const { fn, run } = loadOwnerReports([{ id: 'r1', name: 'أحمد', apartmentNumber: '3' }]);
    run('ownerReportsLinks = new Map()');
    const card = fn('ownerReportCardHtml')({ ...PENDING_REPORT, status: 'accepted', decided_at: '2026-12-02T10:00:00.000Z' });
    assert.match(card, /شقة 3 · أحمد/);
    assert.match(card, /٣٥٠ ج\.م/);
    assert.match(card, /owner-report-badge-emerald/);
    assert.match(card, /مقبول/);
    assert.match(card, /مقبول من غير روابط دفعات/);
    assert.doesNotMatch(card, /acceptOwnerPaymentReport|rejectOwnerPaymentReport/);

    run('ownerReportsLinks = new Map([["a1b2c3d4-0000-0000-0000-000000000001", ["inc-1", "inc-2"]]])');
    const linked = fn('ownerReportCardHtml')({ ...PENDING_REPORT, status: 'accepted', decided_at: '2026-12-02T10:00:00.000Z' });
    assert.match(linked, /مربوط بـدفعتين/);
    run('ownerReportsLinks = new Map([["a1b2c3d4-0000-0000-0000-000000000001", ["inc-1", "inc-2", "inc-3"]]])');
    assert.match(fn('ownerReportCardHtml')({ ...PENDING_REPORT, status: 'accepted', decided_at: '2026-12-02T10:00:00.000Z' }), /مربوط بـ3 دفعات/);
});

test('a pending report offers accept and reject with the report id, a rejected one shows the reason', () => {
    const { fn } = loadOwnerReports([{ id: 'r1', name: 'أحمد', apartmentNumber: '3' }]);
    const pending = fn('ownerReportCardHtml')(PENDING_REPORT);
    assert.match(pending, /data-action="acceptOwnerPaymentReport" data-args='\[&quot;a1b2c3d4-0000-0000-0000-000000000001&quot;\]'/);
    assert.match(pending, /data-action="rejectOwnerPaymentReport"/);
    assert.match(pending, /owner-report-badge-amber/);

    const rejected = fn('ownerReportCardHtml')({
        ...PENDING_REPORT, status: 'rejected', decided_at: '2026-12-02T10:00:00.000Z', decision_reason: 'مش تحويل بنكي'
    });
    assert.match(rejected, /owner-report-badge-rose/);
    assert.match(rejected, /مش تحويل بنكي/);
    assert.doesNotMatch(rejected, /acceptOwnerPaymentReport/);
});

test('the queue is compact on phones and horizontal from tablet up', () => {
    assert.match(css, /\.owner-report-btn \{[^}]*min-height: 2\.75rem/);
    assert.match(css, /@media \(min-width: 640px\) \{\s*\.owner-report-card \{ grid-template-columns: minmax\(0, 1fr\) auto;/);
    assert.match(css, /\.owner-report-apt \{[^}]*overflow-wrap: anywhere/);
    assert.match(css, /\.owner-report-amount \{[^}]*white-space: nowrap/);
});

test('the report marker leads the payment note so a long owner note cannot cut it', () => {
    const { fn } = loadOwnerReports();
    const long = fn('ownerReportIncomeNote')({ ...PENDING_REPORT, note: 'س'.repeat(480) });
    assert.ok(long.length <= 500, 'note stays inside the 500 limit');
    assert.ok(long.startsWith('بلاغ a1b2c3d4'), 'the marker leads, so the duplicate guard can always find it');
    assert.match(long, /ملاحظة المالك: سس/);

    const short = fn('ownerReportIncomeNote')(PENDING_REPORT);
    assert.ok(short.startsWith('بلاغ a1b2c3d4'));
    assert.match(short, /تحويل بنكي/);
});

test('the reject step is an inline optional reason, and confirming sends it to the RPC', () => {
    const { fn, run } = loadOwnerReports([{ id: 'r1', name: 'أحمد', apartmentNumber: '3' }]);
    run("ownerReportsRejecting = 'a1b2c3d4-0000-0000-0000-000000000001'");
    const form = fn('ownerReportCardHtml')(PENDING_REPORT);
    assert.match(form, /id="ownerReportReason"/);
    assert.match(form, /سبب الرفض \(اختياري\)/);
    assert.match(form, /data-action="confirmOwnerReportReject"/);
    assert.match(form, /data-action="cancelOwnerReportReject"/);
    assert.doesNotMatch(form, /data-action="acceptOwnerPaymentReport"/);
    assert.match(ownerReports, /p_reason: reason \|\| null/);
    for (const action of ['confirmOwnerReportReject', 'cancelOwnerReportReject', 'notifyOwnerOfReportDecision']) {
        assert.match(app, new RegExp(`'${action}',`), `${action} must be in DELEGATED_ACTIONS`);
    }
});

test('a decided report offers the owner message, and it never goes through the server', () => {
    const { fn } = loadOwnerReports([{ id: 'r1', name: 'أحمد', apartmentNumber: '3', phone: '201000000001' }]);
    const card = fn('ownerReportCardHtml')({ ...PENDING_REPORT, status: 'rejected', decided_at: '2026-12-02T10:00:00.000Z' });
    assert.match(card, /data-action="notifyOwnerOfReportDecision"/);
    assert.match(card, /ابعت القرار للساكن على واتساب/);
    assert.match(ownerReports, /kind: 'report_decision'/);
    assert.match(ownerReports, /openWhatsAppWithLog\(entry\)/);
    assert.match(ownerReports, /https:\/\/wa\.me\/\$\{phone\}\?text=/);
    assert.doesNotMatch(ownerReports, /functions\.invoke|fetch\(/);
});

test('the decision message names the month and amount, and carries a reason only when there is one', () => {
    const { fn } = loadOwnerReports([{ id: 'r1', name: 'أحمد', apartmentNumber: '3' }]);
    const accepted = fn('ownerReportDecisionMessage')({ ...PENDING_REPORT, status: 'accepted' });
    assert.match(accepted, /مرحبًا أحمد،/);
    // الشهر في الرسالة عربي-هندي زي المبلغ، واللافتة المخزّنة نفسها لاتينية.
    assert.match(accepted, /تم قبول بلاغ الدفعة عن نوفمبر ٢٠٢٦ بمبلغ ٣٥٠ ج\.م/);
    assert.doesNotMatch(accepted, /[0-9]/, 'رسالة القرار كلها بأرقام عربي-هندية');
    assert.match(accepted, /شقة ٣/);

    const rejectedNoReason = fn('ownerReportDecisionMessage')({ ...PENDING_REPORT, status: 'rejected' });
    assert.match(rejectedNoReason, /مااتقبلش\. برجاء التواصل مع إدارة العمارة/);
    assert.doesNotMatch(rejectedNoReason, /مااتقبلش:/);

    const rejectedWithReason = fn('ownerReportDecisionMessage')({ ...PENDING_REPORT, status: 'rejected', decision_reason: 'مفيش تحويل' });
    assert.match(rejectedWithReason, /مااتقبلش: مفيش تحويل\./);
});

test('the kind migration is additive and carries its rollback', () => {
    const sql = fs.readFileSync(path.join(root, 'supabase', 'migrations', '20261202160000_whatsapp_report_decision_kind.sql'), 'utf8');
    assert.match(sql, /drop constraint if exists whatsapp_message_log_kind_check/);
    assert.match(sql, /check \(kind in \('receipt', 'reminder', 'report_decision'\)\)/);
    assert.match(sql, /-- ROLLBACK/);
    assert.match(sql, /delete from public\.whatsapp_message_log where kind = 'report_decision'/);
    assert.doesNotMatch(sql, /add column|drop table|alter column/i);
});

// ---- ساكن مالهوش حساب: الكارت بيقول للمدير يبعتهوله القرار (14 ديسمبر 2026) ----
const DECIDED_REJECTED = {
    ...PENDING_REPORT,
    status: 'rejected',
    decided_at: '2026-12-02T10:00:00.000Z',
    decision_reason: 'مفيش تحويل'
};
const RESIDENT_NO_ACCOUNT = { id: 'r1', name: 'ساكن بلا حساب', apartmentNumber: '971', phone: '01000000971', userId: null };
const RESIDENT_WITH_ACCOUNT = { id: 'r1', name: 'ساكن عنده حساب', apartmentNumber: '971', phone: '01000000971', userId: 'user-1' };

function cardWith(resident) {
    const harness = loadOwnerReports([resident]);
    return harness.fn('ownerReportCardHtml')(DECIDED_REJECTED);
}

test('كارت البلاغ المحسوم لساكن بلا حساب بيقول «ابعتله القرار» وبيفضل فيه زرار واتساب', () => {
    const card = cardWith(RESIDENT_NO_ACCOUNT);
    assert.match(card, /<p class="owner-report-no-account">المالك مالهوش حساب — ابعتله القرار<\/p>/);
    assert.match(card, /data-action="notifyOwnerOfReportDecision"/);
});

test('لو الساكن بلا حساب وبلا رقم، الكارت بيقول «محتاج رقم موبايل» ومفيش زرار بيودي على طريق مسدود', () => {
    const card = cardWith({ ...RESIDENT_NO_ACCOUNT, phone: '' });
    assert.match(card, /<p class="owner-report-no-account">المالك مالهوش حساب — محتاج رقم موبايل<\/p>/);
    assert.doesNotMatch(card, /data-action="notifyOwnerOfReportDecision"/);
});

test('الساكن اللي عنده حساب مابيتكتبش عليه سطر، والزرار بيفضل زي ما هو', () => {
    const card = cardWith(RESIDENT_WITH_ACCOUNT);
    assert.doesNotMatch(card, /owner-report-no-account/);
    assert.match(card, /data-action="notifyOwnerOfReportDecision"/);
});

test('البلاغ المعلّق مابيتكتبش عليه سطر «مالهوش حساب» — القرار لسه ماحصلش', () => {
    const harness = loadOwnerReports([RESIDENT_NO_ACCOUNT]);
    assert.doesNotMatch(harness.fn('ownerReportCardHtml')(PENDING_REPORT), /owner-report-no-account/);
});

test('الزرار بيسجّل الرسالة زي الأول وبيحمل مرجع البلاغ', () => {
    assert.match(ownerReports, /receiptRef: String\(report\.id\)/);
    assert.match(ownerReports, /openWhatsAppWithLog\(entry\)/);
    assert.doesNotMatch(ownerReports, /log: false/);
});
