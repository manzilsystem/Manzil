// رسائل قرار البلاغ لسكان مالهمش حساب: القرار مايضيعش في صمت (14 ديسمبر 2026).
//
// القاعدة بتسجّل صف result='pending' في whatsapp_message_log لما البلاغ يتحسم ومالك
// الشقة مالوش حساب ولا رقم. قبل كده مفيش أي حاجة في الشاشة كانت بتقراه.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
const js = () => read('js', 'owner-reports.js');
const partial = () => read('src', 'partials', 'main-tabs.html');

test('الشاشة بتقرا الصفوف المعلقة واللي اتفتحت ومش مؤكدة', () => {
    const source = js();
    assert.match(source, /from\('whatsapp_message_log'\)/);
    assert.match(source, /\.eq\('kind', 'report_decision'\)/);
    assert.match(source, /\.in\('result', \['pending', 'opened'\]\)/);
    assert.match(source, /let pendingDecisionMessages = \[\];/);
});

test('كل صف بيعرض الشقة والاسم والقرار والمبلغ والشهر والتاريخ', () => {
    const source = js();
    assert.match(source, /const decision = status === 'accepted' \? 'مقبول' : status === 'rejected' \? 'مرفوض' : 'قرار';/);
    assert.match(source, /const amount = report && Number\.isFinite\(Number\(report\.amount\)\) \? fmtMoney\(Number\(report\.amount\)\) : '—';/);
    assert.match(source, /const month = report && typeof ownerReportMonthLabel === 'function' \? ownerReportMonthLabel\(report\) : '';/);
    assert.match(source, /const apartment = row\.apartment \|\| \(report && ownerReportResident\(report\)\?\.apartmentNumber\) \|\| '';/);
    assert.match(source, /const name = row\.owner_name \|\| \(report && ownerReportResident\(report\)\?\.name\) \|\| '';/);
});

test('فيه رقم: يفتح واتساب ويسجل opened ثم confirmed. مفيش رقم: يطلب إضافته', () => {
    const source = js();
    assert.match(source, /const url = `https:\/\/wa\.me\/\$\{phone\}\?text=\$\{encodeURIComponent\(ownerReportDecisionMessage\(report\)\)\}`;/);
    assert.match(source, /await setPendingDecisionResult\(row\.id, 'opened'\)/);
    assert.match(source, /await setPendingDecisionResult\(row\.id, 'confirmed'\)/);
    assert.match(source, /toast\('مفيش رقم لصاحب الشقة\. ضيف الرقم من بيانات الشقة الأول\.', 'error'\)/);
    assert.match(source, /if \(typeof editResident === 'function'\) \{ editResident\(id\); return; \}/);
});

test('الصفوف المعلقة بتتحمّل مع تحديث البلاغات، والقسم مخفي لما مفيش صفوف', () => {
    const source = js();
    assert.match(source, /renderOwnerReportsQueue\(\);\s*\n\s*await refreshPendingDecisionMessages\(\);/);
    assert.match(source, /if \(!pendingDecisionMessages\.length\) \{\s*\n\s*host\.hidden = true;/);
    assert.match(partial(), /id="pendingDecisionMessages"/);
    assert.match(partial(), /id="pendingDecisionList"/);
    assert.match(partial(), /id="pendingDecisionCount"/);
    assert.match(partial(), /رسائل قرار مستنية إرسال/);
});

test('مفيش إرسال من السيرفر: الرسالة بتفتح من واتساب المدير وبس', () => {
    const source = js();
    assert.doesNotMatch(source, /functions\/v1\/.*whatsapp/i);
    assert.doesNotMatch(source, /sendWhatsApp/i);
    assert.match(source, /window\.open\(url, '_blank', 'noopener,noreferrer'\);/);
});
