// بوابة المالك: أي شهر أو تاريخ على الشاشة بيتعرض بأرقام عربي-هندية (16 ديسمبر 2026)
//
// العيب: كارت البلاغ في «بلاغات الدفع» كان بيعرض لافتة الشهر من monthKeyToLabel زي ما هي،
// فالسطر كان «نوفمبر 2026 · أُرسل ٦ نوفمبر ٢٠٢٦» — سنة لاتينية جوه سطر باقيه عربي، وتحته
// سطر الحالة «اتسجلت في تحصيلات العمارة · ٧ نوفمبر ٢٠٢٦» بسنة عربية. نفس الحاجة في اختيار
// الشهر جوه نودال «بلّغ المدير بدفعة دفعتها»: «نوفمبر 2026 · ٣٥٠ ج.م».
//
// القاعدة: المخزّن يفضل لاتيني («نوفمبر 2026») لأنه مفتاح للدفعة والشهر، والعرض يعدي على
// displayMonth. التست ده بيفشل على الكود القديم لأن لافتة الشهر كانت بتطبع 2026.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const digitHelpers = require('./helpers/digits.cjs');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const LATIN_DIGIT = /[0-9]/;

function monthKeyToLabel(key) {
    const [year, month] = String(key || '').split('-').map(Number);
    return !year || !month || month < 1 || month > 12 ? '' : `${MONTHS[month - 1]} ${year}`;
}

function esc(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/** js/owner-payment-report.js في سياق مستقل: كارت البلاغ واختيارات الشهر. */
function loadOwnerForm() {
    const sandbox = {
        state: {},
        esc,
        monthKeyToLabel,
        fmtMoney: digitHelpers.fmtMoney,
        displayMonth: digitHelpers.displayMonth,
        toArabicDigits: digitHelpers.toArabicDigits,
        toLatinDigits: digitHelpers.toLatinDigits,
        fmtNumMessage: digitHelpers.fmtNumMessage,
        // التاريخ في الكارت نفسه بييجي من ownerPortalDate (Intl ar-EG) — عربي-هندي في التطبيق.
        ownerPortalDate: iso => (iso ? '٦ نوفمبر ٢٠٢٦' : ''),
        document: undefined,
        URL: { createObjectURL: () => '' },
        module: undefined
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext(read('js/owner-payment-report.js'), ctx, { filename: 'js/owner-payment-report.js' });
    return name => vm.runInContext(name, ctx);
}

/** js/owner-reports.js في سياق مستقل: كارت طابور المدير. */
function loadOwnerReports() {
    const sandbox = {
        state: { residents: [] },
        INCOME_PAYMENT_METHOD_LABELS: Object.freeze({ cash: 'نقدًا' }),
        monthKeyToLabel,
        getCurrentMonth: () => 'نوفمبر 2026',
        displayMonth: digitHelpers.displayMonth,
        toArabicDigits: digitHelpers.toArabicDigits,
        toArabicDigitsMessage: digitHelpers.toArabicDigitsMessage,
        fmtNum: digitHelpers.fmtNumDisplay,
        fmtNumMessage: digitHelpers.fmtNumMessage,
        fmtMoney: digitHelpers.fmtMoney,
        esc,
        arabicCount: (n, forms) => (Number(n) === 1 ? forms.one : forms.many),
        formatDate: iso => (iso ? '٦ نوفمبر ٢٠٢٦' : ''),
        document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
        setTimeout: () => 0,
        requireManager: () => true,
        toast: () => {},
        confirm: () => true,
        activeSession: { user: { id: 'manager-1' } },
        activeBuildingId: 'building-1',
        supabaseClient: null
    };
    const ctx = vm.createContext(sandbox);
    vm.runInContext(read('js/owner-reports.js'), ctx, { filename: 'js/owner-reports.js' });
    return name => vm.runInContext(name, ctx);
}

const ACCEPTED_REPORT = Object.freeze({
    id: 'rep-a', resident_id: 'r1', month: '2026-11', amount: 350, method: 'cash',
    status: 'accepted', created_at: '2026-11-06T09:00:00.000Z', decided_at: '2026-11-07T09:00:00.000Z',
    decision_reason: '', note: '', photo_path: ''
});

test('كارت البلاغ في بوابة المالك بيعرض الشهر عربي-هندي، والتاريخ اللي جنبه بنفس الشكل', () => {
    const fn = loadOwnerForm();
    const card = fn('ownerReportCardHtmlForOwner')(ACCEPTED_REPORT);
    const meta = card.match(/<p class="ow-muted ow-report-meta">([\s\S]*?)<\/p>/);
    assert.ok(meta, 'كارت البلاغ لازم يبقى فيه سطر الشهر والتاريخ');
    assert.doesNotMatch(meta[1], LATIN_DIGIT, `سطر الشهر والتاريخ فيه أرقام لاتينية: ${meta[1]}`);
    assert.match(meta[1], /نوفمبر ٢٠٢٦/);
    assert.match(meta[1], /أُرسل ٦ نوفمبر ٢٠٢٦/);
    // سطر الحالة تحته بنفس الشكل، فالاثنين مايتناقضوش في نفس الكارت.
    const status = card.match(/<p class="ow-report-line">([\s\S]*?)<\/p>/);
    assert.ok(status);
    assert.doesNotMatch(status[1], LATIN_DIGIT);
});

test('اختيار الشهر في نودال البلاغ بيعرض «نوفمبر ٢٠٢٦ · ٣٥٠ ج.م»، والـvalue يفضل المفتاح', () => {
    const fn = loadOwnerForm();
    const html = fn('ownerReportMonthOptions')({
        monthKey: '2026-11',
        months: [
            { key: '2026-11', label: 'نوفمبر 2026', amount: 350 },
            { key: '2026-10', label: 'أكتوبر 2026', amount: 120 }
        ]
    });
    const labels = [...html.matchAll(/>([^<>]+)<\/option>/g)].map(match => match[1]);
    assert.deepEqual(labels, ['نوفمبر ٢٠٢٦ · ٣٥٠ ج.م', 'أكتوبر ٢٠٢٦ · ١٢٠ ج.م', 'من غير شهر محدد']);
    assert.doesNotMatch(labels.join(' '), LATIN_DIGIT);
    // المفتاح اللي بيتحفظ في الداتابيز مايتغيّرش.
    assert.match(html, /value="2026-11"/);
    assert.match(html, /value="2026-10"/);
});

test('لافتة الشهر المخزّنة تفضل لاتينية لأنها مفتاح للدفعة والشهر، والعرض بس هو اللي بيتحوّل', () => {
    const fn = loadOwnerForm();
    assert.equal(fn('ownerReportFormMonthLabel')({ month: '2026-11' }), 'نوفمبر ٢٠٢٦');
    const reports = loadOwnerReports();
    assert.equal(reports('ownerReportMonthLabel')({ month: '2026-11' }), 'نوفمبر 2026');
    assert.equal(reports('ownerReportMonthDisplay')('نوفمبر 2026'), 'نوفمبر ٢٠٢٦');
});

test('كارت طابور المدير بيعرض نفس الشهر عربي-هندي', () => {
    const reports = loadOwnerReports();
    const card = reports('ownerReportCardHtml')(ACCEPTED_REPORT);
    assert.doesNotMatch(card, /نوفمبر 2026/);
    assert.match(card, /شهر نوفمبر ٢٠٢٦/);
});
