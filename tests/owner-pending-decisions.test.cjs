// قرار بلاغ ساكن بلا حساب: الصف المعلّق في سجل واتساب بيظهر للمدير (15 ديسمبر 2026)
//
// المشكلة: التريجر بيسجّل صف «قرار مستني رقم» في whatsapp_message_log من 14 ديسمبر،
// لكن مفيش أي كود بيقرأ الجدول، فالصف كان بيتكتب ومحدش بيشوفه، والساكن اللي بلا حساب
// وبلا رقم كان القرار بيقف عنده بلا أي مسار.
//
// التصميم: الشاشة بتقرأ الصفوف المعلّقة (kind = report_decision، result = pending)،
// وبتعرضها فوق بلاغات الملاك. لو الساكن بقى له رقم، بيظهر زرار الإرسال (نفس نص رسالة
// القرار وwa.me). ولو لسه بلا رقم، بيظهر «أضف رقم» اللي بيفتح تعديل بيانات الشقة.
// الإرسال بيحدّث صف القرار نفسه (result + updated_at) ومابيضيفش صف جديد ومابيبعتش من السيرفر.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(root, ...parts), 'utf8');
const ownerReports = read('js', 'owner-reports.js');
const app = read('js', 'app.js');
const notices = read('js', 'notices.js');
// نفس cleanPhone الحقيقي بدل نسخة مزيّفة: الرقم المصري 01… بيتحول 20… زي التطبيق.
const cleanPhoneSource = notices.slice(
    notices.indexOf('function cleanPhone('),
    notices.indexOf('// ---- WhatsApp: record a send')
);

const REPORT_ID = '11111111-1111-4111-8111-111111111111';
const LOG_ID = '22222222-2222-4222-8222-222222222222';
const RESIDENT_ID = '33333333-3333-4333-8333-333333333333';

function esc(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

function load(extra = {}) {
    const opened = [];
    const toasts = [];
    const updates = [];
    const edits = [];
    const asked = [];
    const sandbox = {
        state: {
            buildingName: 'برج الهدي',
            residents: [
                { id: RESIDENT_ID, name: 'أحمد مجدي', apartmentNumber: '12', phone: '', userId: null }
            ]
        },
        esc,
        formatDate: () => '15 ديسمبر 2026',
        arabicCount: count => String(count),
        fmtMoney: amount => String(amount),
        fmtNumMessage: amount => String(amount),
        toArabicDigitsMessage: value => String(value),
        monthKeyToLabel: () => '',
        toast: (message, tone) => toasts.push({ message, tone }),
        requireManager: () => true,
        editResident: id => edits.push(id),
        askWhatsAppSent: (entry, answer) => { asked.push({ entry, answer }); },
        window: { open: url => opened.push(url) },
        document: { getElementById: () => null, querySelector: () => null, querySelectorAll: () => [] },
        supabaseClient: {
            from: () => ({
                update: row => ({
                    eq: async (column, value) => { updates.push({ row, column, value }); return { error: null }; }
                })
            })
        },
        ...extra
    };
    vm.runInNewContext(
        cleanPhoneSource
        + ownerReports + '\nthis.ownerPendingDecisionHtml = ownerPendingDecisionHtml;'
        + 'this.notifyPendingReportDecision = notifyPendingReportDecision;'
        + 'this.markPendingReportDecision = markPendingReportDecision;'
        + 'this.addOwnerReportPhone = addOwnerReportPhone;'
        + 'this.setPending = list => { ownerPendingDecisionsCache = list; };',
        sandbox
    );
    return { sandbox, opened, toasts, updates, edits, asked };
}

function decidedReport(status = 'rejected') {
    return {
        id: REPORT_ID, resident_id: RESIDENT_ID, status, amount: 200, month: '2026-12',
        decided_at: '2026-12-15T08:00:00Z', decision_reason: 'مفيش تحويل'
    };
}

function pendingEntry(report) {
    return {
        log: {
            id: LOG_ID, resident_id: RESIDENT_ID, receipt_ref: REPORT_ID,
            apartment: '12', owner_name: 'أحمد مجدي', created_at: '2026-12-15T08:00:00Z'
        },
        report
    };
}

test('الشاشة بتقرأ صفوف القرارات المعلّقة من سجل واتساب، قراءة بس', () => {
    assert.match(ownerReports, /\.from\('whatsapp_message_log'\)/);
    assert.match(ownerReports, /\.eq\('kind', 'report_decision'\)/);
    assert.match(ownerReports, /\.eq\('result', 'pending'\)/);
    // مفيش أي كتابة من الشاشة في السجل غير تحديث الصف الموجود
    assert.doesNotMatch(ownerReports, /from\('whatsapp_message_log'\)[\s\S]{0,120}?\.insert\(/);
});

test('الصف بيظهر باسم واضح فوق بلاغات الملاك', () => {
    assert.match(ownerReports, /قرارات مستنية رقم/);
    assert.match(ownerReports, /قرار مستني رقم/);
    const { sandbox } = load();
    const html = sandbox.ownerPendingDecisionHtml(pendingEntry(decidedReport()));
    assert.match(html, /أحمد مجدي/);
    assert.match(html, /قرار مستني رقم/);
});

test('ساكن بلا رقم: بيظهر «أضف رقم» ومفيش زرار إرسال', () => {
    const { sandbox, edits } = load();
    const html = sandbox.ownerPendingDecisionHtml(pendingEntry(decidedReport()));
    assert.match(html, /data-action="addOwnerReportPhone"/);
    assert.match(html, /أضف رقم/);
    assert.doesNotMatch(html, /notifyPendingReportDecision/);
    assert.match(html, /مفيش رقم موبايل للساكن/);

    sandbox.addOwnerReportPhone(RESIDENT_ID);
    assert.deepStrictEqual(edits, [RESIDENT_ID]);
});

test('ساكن بقى له رقم: بيظهر زرار الإرسال بدل «أضف رقم»', () => {
    const { sandbox } = load({
        state: {
            buildingName: 'برج الهدي',
            residents: [{ id: RESIDENT_ID, name: 'أحمد مجدي', apartmentNumber: '12', phone: '01012345678', userId: null }]
        }
    });
    const html = sandbox.ownerPendingDecisionHtml(pendingEntry(decidedReport()));
    assert.match(html, /data-action="notifyPendingReportDecision"/);
    assert.match(html, /ابعت القرار على واتساب/);
    assert.doesNotMatch(html, /addOwnerReportPhone/);
    assert.match(html, /الرقم جاهز/);
});

test('بلاغ مش موجود: الصف بيقول كده ومفيش زرار يبعت حاجة', () => {
    const { sandbox } = load();
    const html = sandbox.ownerPendingDecisionHtml(pendingEntry(null));
    assert.match(html, /البلاغ مش موجود/);
    assert.doesNotMatch(html, /data-action="notifyPendingReportDecision"/);
});

test('الإرسال بيفتح wa.me بنفس نص القرار وبيعلّم الصف opened على السيرفر', async () => {
    const { sandbox, opened, updates, asked } = load({
        state: {
            buildingName: 'برج الهدي',
            residents: [{ id: RESIDENT_ID, name: 'أحمد مجدي', apartmentNumber: '12', phone: '01012345678', userId: null }]
        }
    });
    sandbox.setPending([pendingEntry(decidedReport())]);
    await sandbox.notifyPendingReportDecision(LOG_ID);

    assert.equal(opened.length, 1);
    assert.match(opened[0], /^https:\/\/wa\.me\/201012345678\?text=/);
    assert.match(decodeURIComponent(opened[0]), /بلاغ الدفعة/);
    assert.match(decodeURIComponent(opened[0]), /200/);

    assert.equal(updates.length, 1);
    assert.equal(updates[0].column, 'id');
    assert.equal(updates[0].value, LOG_ID);
    assert.equal(updates[0].row.result, 'opened');
    // الأعمدة الوحيدة اللي الجدول بيسمح بتحديثها
    assert.deepStrictEqual(Object.keys(updates[0].row).sort(), ['result', 'updated_at']);

    assert.equal(asked.length, 1);
    assert.equal(asked[0].entry.kind, 'report_decision');
});

test('ساكن بلا رقم: مفيش إرسال ولا تحديث للسجل، ورسالة واضحة للمدير', async () => {
    const { sandbox, opened, updates, toasts } = load();
    sandbox.setPending([pendingEntry(decidedReport())]);
    await sandbox.notifyPendingReportDecision(LOG_ID);
    assert.equal(opened.length, 0);
    assert.equal(updates.length, 0);
    assert.match(toasts[0].message, /مفيش رقم واتساب صحيح/);
});

test('لو RLS رفض تحديث السجل: الرسالة بتفتح بس المدير بيشوف إن السجل مااتحدثش', async () => {
    const { sandbox, opened, toasts, asked } = load({
        state: {
            buildingName: 'برج الهدي',
            residents: [{ id: RESIDENT_ID, name: 'أحمد مجدي', apartmentNumber: '12', phone: '01012345678', userId: null }]
        },
        supabaseClient: {
            from: () => ({
                update: () => ({
                    eq: async () => ({ error: { message: 'new row violates row-level security policy' } })
                })
            })
        }
    });
    sandbox.setPending([pendingEntry(decidedReport())]);
    await sandbox.notifyPendingReportDecision(LOG_ID);

    // الرسالة فتحت في واتساب فعلًا
    assert.equal(opened.length, 1);
    // والسجل مااتحدثش، فالمدير لازم يشوف السطر صريح بدل ما يسكت
    assert.equal(toasts.length, 1);
    assert.match(toasts[0].message, /اتبعت على واتساب، بس السجل مااتحدثش/);
    assert.match(toasts[0].message, /الصف هيفضل ظاهر/);
    assert.equal(toasts[0].tone, 'error');
    // ولو المدير جاوب على سؤال «اتبعتت؟» والتحديث رفض تاني، برضه بيشوف السطر
    await asked[0].answer('confirmed');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(toasts.length, 2);
    assert.match(toasts[1].message, /السجل مااتحدثش/);
});

test('الأكشنين مسجلين في DELEGATED_ACTIONS عشان مايبقوش أزرار ميتة', () => {
    assert.match(app, /'addOwnerReportPhone',/);
    assert.match(app, /'notifyPendingReportDecision',/);
});

test('مفيش هجرة جديدة لهذا البند: التغيير واجهة بس', () => {
    const files = fs.readdirSync(path.join(root, 'supabase', 'migrations'))
        .filter(name => /report_decision|whatsapp/.test(name));
    const newest = files
        .map(name => String(name).slice(0, 14))
        .filter(stamp => /^\d{14}$/.test(stamp))
        .sort()
        .pop();
    assert.ok(newest <= '20261214020000', 'فيه هجرة أحدث من 20261214020000: ' + newest);
});
