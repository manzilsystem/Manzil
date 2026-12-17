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

process.env.TZ = 'UTC';
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const stateSource = read('js/state.js');
const crudSource = read('js/crud.js');
const supabaseSource = read('js/supabase.js');
const renderSource = read('js/render.js');
const reportsSource = __readReportsBundle();
const modals = read('src/partials/modals.html');
const migration = read('supabase/migrations/20261202000000_resident_billing_status.sql');
const fixedNow = new Date('2024-05-15T12:00:00.000Z');

class FixedDate extends Date {
    constructor(...args) { super(...(args.length ? args : [fixedNow])); }
    static now() { return fixedNow.getTime(); }
}

function loadState() {
    return vm.runInNewContext(
        `${stateSource}\n({ state, normalizeBillingStatus, isResidentSuspendedInMonth, getResidentCurrentBillingState,
            getSubscriptionAmountForMonth, getMonthlyDueAmountForMonth, calculateCumulativeDebt, residentBillingStatusNote, monthKeyToLabel, getSuspendedMonthsWithPayments, getSuspendPeriodRecords,
            getResidentBillingPeriods, getResidentBillingPeriod, closeResidentBillingPeriods,
            setRole: role => { currentUserRole = role; } })`,
        { Date: FixedDate },
        { filename: 'resident-billing-status.js' }
    );
}

function resident(overrides = {}) {
    return {
        id: 'r1', name: 'ساكن', apartmentNumber: '101', monthlyAmount: 100,
        createdAt: '2024-01-01T00:00:00.000Z',
        subscriptionRates: [{ effectiveMonth: '2024-01-01', monthlyAmount: 100 }],
        ...overrides
    };
}

const suspended = (since, review, extra = {}) => ({ status: 'suspended', sinceMonth: since, reviewMonth: review, reason: 'vacant', note: '', ...extra });

test('a suspension can be open with no return date, and a return month must still come after its start', () => {
    const app = loadState();
    // Open on purpose: the manager does not know when the flat comes back.
    assert.deepEqual(JSON.parse(JSON.stringify(app.normalizeBillingStatus({ status: 'suspended', sinceMonth: '2024-02-01', reason: 'vacant' }))),
        { status: 'suspended', sinceMonth: '2024-02-01', reviewMonth: null, reason: 'vacant', note: '' });
    // A return month, when one is given, still has to come after the start.
    assert.equal(app.normalizeBillingStatus(suspended('2024-02-01', '2024-02-01')), null);
    assert.equal(app.normalizeBillingStatus({ status: 'suspended', reason: 'vacant' }), null);
    assert.equal(app.normalizeBillingStatus({ status: 'active', sinceMonth: '2024-02-01', reviewMonth: '2024-05-01' }), null);
    assert.equal(app.normalizeBillingStatus({ status: 'exempt', sinceMonth: '2024-02-01', reviewMonth: '2024-05-01' }), null);
    assert.equal(app.normalizeBillingStatus({ status: 'paused', sinceMonth: '2024-02-01', reviewMonth: '2024-05-01' }), null);
    assert.deepEqual(JSON.parse(JSON.stringify(app.normalizeBillingStatus({
        status: 'suspended', sinceMonth: '2024-02', reviewMonth: '2024-08', reason: 'bogus', note: '  سفر  '
    }))), { status: 'suspended', sinceMonth: '2024-02-01', reviewMonth: '2024-08-01', reason: 'other', note: 'سفر' });
});

test('suspended months cost nothing and the apartment returns by itself in the review month', () => {
    const app = loadState();
    const apt = resident({ billingStatus: suspended('2024-02-01', '2024-08-01', { reason: 'dispute' }) });
    assert.equal(app.isResidentSuspendedInMonth(apt, '2024-01-01'), false);
    assert.equal(app.isResidentSuspendedInMonth(apt, '2024-02-01'), true);
    assert.equal(app.isResidentSuspendedInMonth(apt, '2024-07-01'), true);
    assert.equal(app.isResidentSuspendedInMonth(apt, '2024-08-01'), false);
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'يناير 2024'), 100);
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'مارس 2024'), 0);
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'أغسطس 2024'), 100);
    assert.equal(app.getResidentCurrentBillingState(apt), 'suspended');
    app.setRole('manager');
    assert.equal(app.residentBillingStatusNote(apt), 'معلّقة من فبراير ٢٠٢٤ حتى أغسطس ٢٠٢٤ · خلاف');
    app.setRole('owner');
    assert.equal(app.residentBillingStatusNote(apt), 'معلّقة من فبراير ٢٠٢٤ حتى أغسطس ٢٠٢٤', 'an owner never sees the reason');
    app.setRole('manager');

    const returned = resident({ billingStatus: suspended('2024-02-01', '2024-05-01') });
    assert.equal(app.getResidentCurrentBillingState(returned), 'active');
    assert.equal(app.residentBillingStatusNote(returned), '');
    const notStarted = resident({ billingStatus: suspended('2024-07-01', '2024-09-01') });
    assert.equal(app.getResidentCurrentBillingState(notStarted), 'active');
});

test('suspension stops new dues only: unpaid months from before it stay in arrears', () => {
    const app = loadState();
    // Now is May 15 2024. Suspended Feb 1 to Aug 1: January stays owed, Feb-May owe nothing.
    app.state.residents = [resident({ billingStatus: suspended('2024-02-01', '2024-08-01') })];
    const debt = app.calculateCumulativeDebt('r1');
    assert.equal(debt.count, 1);
    assert.equal(debt.totalDebt, 100);
    assert.deepEqual(Array.from(debt.unpaidMonths), ['يناير 2024']);
});

test('a settlement inside the suspended window does not bring a due back', () => {
    const app = loadState();
    const apt = resident({ billingStatus: suspended('2024-02-01', '2024-08-01') });
    app.state.residents = [apt];
    app.state.adjustments = [{ id: 'a1', residentId: 'r1', kind: 'settlement', effectiveMonth: '2024-03-01', amount: 250 }];
    assert.equal(app.getMonthlyDueAmountForMonth(apt, 'مارس 2024'), 0);
    assert.equal(app.getMonthlyDueAmountForMonth(apt, 'يناير 2024'), 100);
});

test('after the review month only the suspended months stay free', () => {
    const app = loadState();
    // Suspended Feb-Mar, back from April: January, April and May are owed (now is May 15).
    app.state.residents = [resident({ billingStatus: suspended('2024-02-01', '2024-04-01') })];
    const debt = app.calculateCumulativeDebt('r1');
    assert.equal(debt.unpaidMonths.length, 3);
    assert.equal(debt.totalDebt, 300);
});

test('an active apartment is unchanged', () => {
    const app = loadState();
    app.state.residents = [resident()];
    assert.equal(app.calculateCumulativeDebt('r1').count, 5);
    assert.equal(app.getResidentCurrentBillingState(resident()), 'active');
});

test('reports skip a suspended month unless a payment is already recorded on it', () => {
    // A suspended month owes nothing. A payment already recorded on that month keeps it, so the money stays
    // bound to the month it paid for instead of showing on one screen and vanishing from another.
    assert.match(reportsSource, /isResidentSuspendedInMonth\(resident, monthKey\)\) \{[\s\S]{0,500}getPaidAmountForMonth\(resident\.id, monthKeyToLabel\(monthKey\)\) > 0/);
});

function loadNeedsStart() {
    const match = crudSource.match(/function residentHasBillingStart[\s\S]*?function residentNeedsBillingStartForPrice[\s\S]*?\n}\n/);
    assert.ok(match, 'residentNeedsBillingStartForPrice exists');
    return vm.runInNewContext(`${match[0]}; residentNeedsBillingStartForPrice`, {
        getSubscriptionAmountForMonthKey: (r, key) => (r.rates || {})[key] ?? 0
    });
}

test('a price above zero is refused whenever the apartment has no billing start', () => {
    const needs = loadNeedsStart();
    assert.equal(needs({ rates: {} }, '2027-01', 500), true);
    assert.equal(needs({ rates: {}, billingStartMonth: '2027-01-01' }, '2027-01', 500), false);
    assert.equal(needs({ rates: {} }, '2027-01', 0), false);
    assert.equal(needs({ rates: { '2027-01': 200 } }, '2027-01', 500), true);
    assert.equal(needs({ rates: { '2027-01': 200 } , billingStartMonth: '2026-05-01'}, '2027-01', 500), false);
});

test('the rate form and the apartment edit form ask for the start month; the bulk price sheet is gone', () => {
    assert.match(crudSource, /residentNeedsBillingStartForPrice\(resident, effectiveMonth, monthlyAmount\)/);
    assert.match(crudSource, /residentNeedsBillingStartForPrice\(r, getLocalMonthKey\(\), monthlyAmount\)/);
    // A new apartment takes the month it was created in instead of asking for one.
    assert.match(crudSource, /resolveResidentBillingStart\(billingStartValue, !editingResidentId\)/);
    assert.doesNotMatch(crudSource + modals, /PriceSheet/);
    assert.match(modals, /id="subscriptionRateBillingStart"/);
});

test('status is stored beside the apartment and written only through its RPC', () => {
    assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.resident_billing_status\b/);
    // Reason and note live in their own manager-only table; the owner-readable table has neither column.
    const mainTable = migration.slice(migration.indexOf('CREATE TABLE IF NOT EXISTS public.resident_billing_status ('), migration.indexOf('CREATE TABLE IF NOT EXISTS public.resident_billing_status_details'));
    assert.doesNotMatch(mainTable.split('ALTER TABLE')[0], /reason|note/);
    assert.match(migration, /resident_billing_status_details_manager_read[\s\S]{0,200}USING \(private\.is_building_manager\(building_id\)\);/);
    assert.doesNotMatch(supabaseSource.slice(supabaseSource.indexOf("from('resident_billing_status')"), supabaseSource.indexOf("from('resident_billing_status')") + 140), /reason|note/);
    assert.match(supabaseSource, /residentBillingStatusDetailsQuery = isManager/);
    assert.match(migration, /CHECK \(status = 'suspended'\)/);
    assert.match(migration, /REVOKE ALL ON TABLE public\.resident_billing_status FROM PUBLIC, anon, authenticated;\s*GRANT SELECT/);
    assert.match(migration, /'manager_only'/);
    assert.match(migration, /REVOKE ALL ON FUNCTION public\.set_resident_billing_status\(uuid, uuid, text, date, date, text, text\) FROM PUBLIC, anon;/);
    assert.match(supabaseSource, /rpc\('set_resident_billing_status'/);
    assert.match(migration, /'vacant', 'dispute', 'temporary_waiver', 'other'/);
    assert.match(migration, /length\(note\) <= 500/);
    assert.doesNotMatch(supabaseSource, /from\('resident_billing_status'\)[\s\S]{0,120}\.(insert|update|upsert|delete)\(/);
    assert.match(supabaseSource, /isMissingBillingStatusTable/);
});

test('the apartments list shows suspended apartments without payment or reminder buttons', () => {
    assert.match(renderSource, /residentBillingStatusNote\(resident\)/);
    assert.match(renderSource, /key: 'suspended', label: 'معلّقة'/);
    assert.match(modals, /id="residentSuspendModal"/);
    for (const label of ['فاضية', 'خلاف', 'إعفاء مؤقت', 'أخرى']) assert.ok(modals.includes('>' + label + '</option>'), label);
    assert.match(modals, /id="residentSuspendNote"/);
    assert.doesNotMatch(modals + renderSource + crudSource, /معفاة|موقوفة مؤقتًا/);
});

test('the arrears nudge migration skips suspended apartments and only touches an installed nudge', () => {
    const nudge = read('supabase/migrations/20261202000100_arrears_nudge_skip_suspended.sql');
    assert.match(nudge, /to_regprocedure\('private\.queue_arrears_reminder_nudges\(\)'\) is null/);
    assert.match(nudge, /not exists \(\s+select 1\s+from public\.resident_billing_status suspended\s+where suspended\.resident_id = r\.id/);
    assert.match(nudge, /suspended\.since_month <= v_month_start\s+and v_month_start < suspended\.review_month/);
    assert.doesNotMatch(nudge, /cron\.schedule|add column/i);
    assert.equal(fs.existsSync(path.join(root, 'supabase', 'manual', '20261202_arrears_nudge_skip_suspended.sql')), false);
});

test('the billing-start guard suggests the current month and says it is asked once', () => {
    assert.match(crudSource, /function suggestResidentBillingStart\(\)[\s\S]{0,300}input\.value = getLocalMonthKey\(\)/);
    assert.match(crudSource, /مطلوب مرة واحدة بس للشقة دي/);
    // Only the edit form asks now: a new apartment is given its creation month on save.
    assert.equal((crudSource.match(/suggestResidentBillingStart\(\);/g) || []).length, 1);
});

test('automatic reminder views skip suspended apartments while the card keeps a manual reminder for old arrears', () => {
    const notices = read('js/notices.js');
    assert.match(notices, /function getAutomaticArrearsReminderReport\(\)[\s\S]{0,400}isResidentBillingSuspendedNow\(item\.resident\)/);
    assert.match(notices, /const report = getAutomaticArrearsReminderReport\(\);\s+const scoped/);
    assert.match(notices, /currentUserRole === 'manager' \? getAutomaticArrearsReminderReport\(\)/);
    assert.match(renderSource, /resident\.phone && debt\.count > 0 \? `<button[^`]*data-action="sendWhatsAppReminder"/);
    assert.match(read('js/assistant.js'), /getAutomaticArrearsReminderReport/);
});

test('the migration drops reason and note from the owner-readable table before the details table exists', () => {
    const drop = migration.indexOf('ALTER TABLE public.resident_billing_status DROP COLUMN IF EXISTS reason;');
    assert.ok(drop > 0 && migration.indexOf('DROP COLUMN IF EXISTS note;') > drop);
    assert.ok(drop < migration.indexOf('CREATE TABLE IF NOT EXISTS public.resident_billing_status_details ('));
});

test('a payment recorded on a suspended month keeps that month\'s due, so the money never vanishes', () => {
    const app = loadState();
    const apt = resident({ billingStatus: suspended('2024-02-01', '2024-08-01') });
    app.state.residents = [apt];
    app.state.income = [{ id: 'i1', residentId: 'r1', month: 'مارس 2024', amount: 100, purposeCode: 'subscription', date: '2024-03-05' }];
    // مارس عليه دفعة → مستحقه بيفضل ١٠٠ عشان الدفعة تفضل مربوطة بالشهر.
    assert.equal(app.getMonthlyDueAmountForMonth(apt, 'مارس 2024'), 100);
    // أبريل مفيش عليه دفعة → لسه صفر زي ما كان.
    assert.equal(app.getMonthlyDueAmountForMonth(apt, 'أبريل 2024'), 0);
    // والشهور قبل التعليق زي ما هي.
    assert.equal(app.getMonthlyDueAmountForMonth(apt, 'يناير 2024'), 100);
});

test('the suspension warning lists every suspended month that already carries a payment', () => {
    const app = loadState();
    const apt = resident({ billingStatus: suspended('2024-02-01', '2024-08-01') });
    app.state.residents = [apt];
    app.state.income = [
        { id: 'i1', residentId: 'r1', month: 'مارس 2024', amount: 100, purposeCode: 'subscription', date: '2024-03-05' },
        { id: 'i2', residentId: 'r1', month: 'مايو 2024', amount: 100, purposeCode: 'subscription', date: '2024-05-05' },
        // خارج نافذة التعليق، ومش اشتراك، وصفر → ما يظهروش.
        { id: 'i3', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription', date: '2024-01-05' },
        { id: 'i4', residentId: 'r1', month: 'أبريل 2024', amount: 100, purposeCode: 'other', date: '2024-04-05' },
        { id: 'i5', residentId: 'r1', month: 'يونيو 2024', amount: 0, purposeCode: 'subscription', date: '2024-06-05' }
    ];
    const months = Array.from(app.getSuspendedMonthsWithPayments(apt));
    assert.deepEqual(months, ['مارس 2024', 'مايو 2024']);
    assert.deepEqual(Array.from(app.getSuspendedMonthsWithPayments(resident())), [], 'شقة مش موقوفة مفيش تحذير');
});

test('saving a suspension warns first about every money record inside the period, not payments only', () => {
    // التحذير القديم كان بيعدّ الدفعات بس ويسيب التسويات والخصومات والأرصدة السابقة،
    // فالرقم كان بيضيع من غير ما حد يشوفه.
    assert.match(crudSource, /getSuspendPeriodRecords\(resident, next\.sinceMonth, next\.reviewMonth\)/);
    assert.match(crudSource, /suspendPeriodWarningText\(periodRecords, next\)/);
    assert.doesNotMatch(crudSource, /الدفعة هتفضل محسوبة على الشهر ده/);
});

test('the suspension warning is shown in the app confirm dialog, not the browser box', () => {
    // التحذير كان بيطلع في confirm() بتاع المتصفح: صندوق أجنبي على التطبيق، ومنسّقش زي
    // باقي التأكيدات المالية. دلوقتي بيتعرض في appConfirmRecord بنفس النص بالحرف.
    assert.match(crudSource, /typeof appConfirmRecord === 'function'/);
    assert.match(crudSource, /await appConfirmRecord\(\{/);
    assert.match(crudSource, /message: warning,/);
    assert.match(crudSource, /focusCancel: true/);
    assert.doesNotMatch(crudSource, /!confirm\(suspendPeriodWarningText/);
    // لسه فيه fallback للمتصفح لو النافذة مش موجودة (بيئات الاختبار)، بس مش هو الأساسي.
    const styled = crudSource.indexOf('await appConfirmRecord({');
    const fallback = crudSource.indexOf('? confirm(warning) : false');
    assert.ok(styled > 0 && fallback > styled, 'النافذة المنسّقة هي الأساس والـconfirm fallback بعدها');
    // والنص بيحافظ على أسطره جوه النافذة.
    assert.match(read('css/style.css'), /#appConfirmModal \.app-confirm-message \{[^}]*white-space: pre-line/);
    // النبرة المحايدة بتشيل كلاس app-confirm-message، فالقاعدة لازم تكون على العنصر نفسه.
    assert.match(read('css/style.css'), /#appConfirmModal #appConfirmMessage \{ white-space: pre-line; \}/);
});

test('the suspension period records cover payments, settlements, discounts and waivers inside the window', () => {
    const app = loadState();
    const apt = resident({ billingStatus: suspended('2024-02-01', '2024-08-01') });
    app.state.residents = [apt];
    app.state.income = [
        { id: 'i1', residentId: 'r1', month: 'مارس 2024', amount: 100, purposeCode: 'subscription' },
        { id: 'i2', residentId: 'r1', month: 'أبريل 2024', amount: 50, purposeCode: 'settlement' },
        // بره النافذة أو مش فلوس → ما يظهروش
        { id: 'i3', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription' },
        { id: 'i4', residentId: 'r1', month: 'مايو 2024', amount: 0, purposeCode: 'subscription' },
        { id: 'i5', residentId: 'r2', month: 'مارس 2024', amount: 100, purposeCode: 'subscription' }
    ];
    app.state.adjustments = [
        { id: 'a1', residentId: 'r1', effectiveMonth: '2024-06-01', kind: 'discount', amount: 40 },
        { id: 'a2', residentId: 'r1', effectiveMonth: '2024-07-01', kind: 'waiver', amount: 30 },
        { id: 'a3', residentId: 'r1', effectiveMonth: '2024-01-01', kind: 'discount', amount: 10 }
    ];
    const records = Array.from(app.getSuspendPeriodRecords(apt, '2024-02-01', '2024-08-01'));
    assert.deepEqual(records.map(item => item.what), ['دفعة', 'دفعة', 'خصم', 'إعفاء']);
    assert.deepEqual(records.map(item => item.amount), [100, 50, 40, 30]);
    // تعليق مفتوح: مفيش شهر رجوع، فكل حاجة من البداية داخلة.
    assert.equal(Array.from(app.getSuspendPeriodRecords(apt, '2024-02-01', null)).length, 4);
    assert.deepEqual(Array.from(app.getSuspendPeriodRecords(apt, '', '2024-08-01')), []);
});

test('the month charge itself follows the payment rule, so the statement agrees with the cards', () => {
    const app = loadState();
    const apt = resident({ billingStatus: suspended('2024-02-01', '2024-08-01') });
    app.state.residents = [apt];
    app.state.income = [{ id: 'i1', residentId: 'r1', month: 'مارس 2024', amount: 100, purposeCode: 'subscription', date: '2024-03-05' }];
    // كشف الحساب بياخد المستحق من getSubscriptionAmountForMonth، فلازم يقول ١٠٠ على مارس زي الكروت.
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'مارس 2024'), 100);
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'أبريل 2024'), 0);
    assert.equal(app.getMonthlyDueAmountForMonth(apt, 'مارس 2024'), 100);
    assert.equal(app.getMonthlyDueAmountForMonth(apt, 'أبريل 2024'), 0);
});

// ---- تعليق مفتوح: من غير ميعاد رجوع، ولحد ما المدير يرجّع الشقة بنفسه ----

test('an open suspension has no end date and keeps the apartment out of billing for as long as it lasts', () => {
    const app = loadState();
    const apt = resident({ billingStatus: suspended('2024-02-01', null) });
    app.state.residents = [apt];
    assert.equal(app.isResidentSuspendedInMonth(apt, '2024-03-01'), true);
    assert.equal(app.isResidentSuspendedInMonth(apt, '2029-12-01'), true, 'لسه معلّقة بعد سنين، من غير ميعاد');
    assert.equal(app.getResidentCurrentBillingState(apt), 'suspended');
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'مارس 2024'), 0);
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'مايو 2024'), 0);
    // الشهر اللي قبل التعليق بس هو اللي عليه مستحق.
    assert.deepEqual(Array.from(app.calculateCumulativeDebt('r1').unpaidMonths), ['يناير 2024']);
    app.setRole('manager');
    // من غير ميعاد رجوع، سطر الكارت بيقول «الرجوع: مفتوح» زي عمود «الرجوع» في القايمة.
    assert.equal(app.residentBillingStatusNote(apt), 'معلّقة من فبراير ٢٠٢٤ · الرجوع: مفتوح · فاضية');
    app.setRole('owner');
    assert.equal(app.residentBillingStatusNote(apt), 'معلّقة من فبراير ٢٠٢٤ · الرجوع: مفتوح');
});

test('bringing an apartment back closes the period at the return month and never bills a suspended month', () => {
    const app = loadState();
    // معلّقة من فبراير من غير ميعاد، ورجعت في مايو (النهارده ١٥ مايو ٢٠٢٤).
    const apt = resident({ billingStatus: suspended('2024-02-01', null) });
    apt.billingPeriods = app.closeResidentBillingPeriods(app.getResidentBillingPeriods(apt), '2024-05-01');
    apt.billingStatus = app.getResidentBillingPeriod(apt);
    app.state.residents = [apt];
    // فبراير ومارس وأبريل معفيين نهائيًا، يناير ومايو عليهم مستحق. مفيش أي أثر رجعي.
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'مارس 2024'), 0);
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'أبريل 2024'), 0);
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'مايو 2024'), 100);
    const debt = app.calculateCumulativeDebt('r1');
    assert.deepEqual(Array.from(debt.unpaidMonths), ['يناير 2024', 'مايو 2024']);
    assert.equal(debt.totalDebt, 200, 'لو الإرجاع حمّل الشهور المعلّقة كان الدين بقى 500');
    assert.equal(app.getResidentCurrentBillingState(apt), 'active');
    assert.equal(app.residentBillingStatusNote(apt), '');
});

test('a second suspension keeps the months the first one freed, and the period list keeps both', () => {
    const app = loadState();
    const apt = resident({ billingPeriods: [suspended('2024-02-01', '2024-04-01'), suspended('2024-05-01', null)] });
    app.state.residents = [apt];
    assert.equal(app.getResidentBillingPeriods(apt).length, 2);
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'مارس 2024'), 0, 'فبراير ومارس من الفترة الأولى');
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'أبريل 2024'), 100, 'أبريل بين الفترتين: مستحق');
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'مايو 2024'), 0, 'مايو بداية الفترة التانية');
    assert.deepEqual(Array.from(app.calculateCumulativeDebt('r1').unpaidMonths), ['يناير 2024', 'أبريل 2024']);
});

test('the migration makes the return date optional and every reader treats a missing one as still paused', () => {
    const open = read('supabase/migrations/20261216010000_open_resident_suspension.sql');
    assert.match(open, /ALTER COLUMN review_month DROP NOT NULL/);
    assert.match(open, /PRIMARY KEY \(resident_id, since_month\)/);
    assert.match(open, /resident_billing_status_one_open_idx/);
    assert.match(open, /review_month IS NULL\s+OR \(/);
    assert.match(open, /resident_suspension_overlap/);
    // الثلاثة اللي بيقروا النافذة (متأخرات، تذكير المتأخرات، إشعار الاشتراك) لازم يعتبروا الفترة المفتوحة سارية.
    assert.equal((open.match(/\(suspended\.review_month is null or/g) || []).length, 3);
    // والإرجاع بيقفل الفترة في شهر الرجوع بدل ما يمسحها.
    assert.match(open, /SET review_month = v_close_month/);
    assert.doesNotMatch(open, /IF p_status = 'active' THEN\s+DELETE FROM public\.resident_billing_status/);
});

// ---- إرجاع في نفس شهر التعليق، ورسالة فشل الحفظ ----

test('returning in the same month the flat was suspended drops the period instead of failing', () => {
    const app = loadState();
    const apt = resident({ billingStatus: suspended('2024-05-01', null) });
    // الشقة اتعلقت في مايو نفسه، واترجع في نفس الشهر: مفيش شهر معفى، فالفترة بتتشال.
    const closed = app.closeResidentBillingPeriods(app.getResidentBillingPeriods(apt), '2024-05-01');
    assert.deepEqual(Array.from(closed), []);
    apt.billingPeriods = closed;
    apt.billingStatus = app.getResidentBillingPeriod(apt);
    app.state.residents = [apt];
    assert.equal(app.getResidentCurrentBillingState(apt), 'active');
    assert.equal(app.getSubscriptionAmountForMonth(apt, 'مايو 2024'), 100);
});

test('the resume fix closes only periods that start before the return month', () => {
    const fix = read('supabase/migrations/20261216020000_resume_same_month_suspension.sql');
    assert.match(fix, /CREATE OR REPLACE FUNCTION private\.set_resident_billing_status/);
    assert.match(fix, /AND \(review_month IS NULL OR review_month > v_close_month\)\s+AND since_month < v_close_month;/);
    assert.match(fix, /AND \(review_month <= since_month OR since_month >= v_close_month\);/);
    assert.match(fix, /GRANT EXECUTE ON FUNCTION private\.set_resident_billing_status/);
    // ممنوع أي لمس للسكيما أو الهجرة القديمة من هنا.
    assert.doesNotMatch(fix, /ALTER TABLE|CREATE TABLE|CREATE INDEX/);
});

test('a failed save tells the manager the reason instead of «try again»', () => {
    const match = crudSource.match(/function residentBillingStatusErrorMessage[\s\S]*?\n}\n/);
    assert.ok(match, 'residentBillingStatusErrorMessage exists');
    const message = vm.runInNewContext(`${match[0]}; residentBillingStatusErrorMessage`);
    const returning = null;
    const suspending = { status: 'suspended', sinceMonth: '2026-12-01', reviewMonth: null };
    assert.match(message({ code: '23P01', message: 'resident_suspension_overlap' }, suspending), /بتتقاطع/);
    assert.match(message({ code: '23514', message: 'new row violates check constraint "resident_billing_status_months_check"' }, returning), /نفس شهر التعليق/);
    assert.match(message({ code: '22023', message: 'invalid_resident_billing_status' }, suspending), /مش مظبوطة/);
    assert.match(message({ code: '42501', message: 'manager_only' }, suspending), /مدير المبنى/);
    assert.match(message({ code: 'P0001', message: 'billing_status_not_saved' }, suspending), /الاتصال/);
    assert.equal(message({ code: 'XX000', message: 'boom' }, suspending), 'حالة الشقة ما اتحفظتش. حدّث الصفحة وجرّب تاني.');
    // مفيش أي تفاصيل تقنية بتوصل للمستخدم.
    for (const error of [{ code: '23514', message: 'check' }, { code: '42501', message: 'manager_only' }]) {
        assert.doesNotMatch(message(error, suspending), /23514|42501|constraint|manager_only|RPC/i);
    }
    assert.match(crudSource, /toast\(residentBillingStatusErrorMessage\(error, nextStatus\), 'error'\)/);
});

test('the suspension warning is the only confirm message that carries line breaks, and it keeps them', () => {
    // نص التحذير متعدد الأسطر بالتصميم (سطر لكل سجل)، فقاعدة pre-line على العنصر نفسه
    // هي اللي بتحفظه في أي نبرة. أي رسالة تانية في التطبيق سطر واحد.
    const at = crudSource.indexOf('function suspendPeriodWarningText');
    const builder = crudSource.slice(at, at + 900);
    assert.match(builder, /lines\.join\('\\n'\)/, 'التحذير بيتبني سطر لكل سجل');
    const files = ['js/crud.js', 'js/cashbox.js', 'js/state.js', 'js/app.js', 'js/settings.js'];
    const multiline = [];
    for (const file of files) {
        const src = read(file);
        for (const call of src.split('appConfirmRecord({').slice(1)) {
            const cut = call.indexOf('acceptLabel');
            const head = call.slice(0, cut > -1 ? cut : 400);
            if (/message:\s*`[^`]*\n[^`]*`/.test(head)) multiline.push(file);
        }
    }
    assert.deepEqual(multiline, [], 'مفيش رسالة تأكيد تانية فيها سطور جوه القالب');
});
