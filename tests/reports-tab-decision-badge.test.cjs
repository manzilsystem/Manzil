// عدّاد قرارات الملاك المستنية على تاب التقارير (16 ديسمبر 2026)
//
// صف القرار في whatsapp_message_log (report_decision + pending) بيتكتب من التريجر،
// ومفيش حاجة كانت بتفكّر المدير إنه يضغط «ابعت القرار على واتساب». العدّاد ده هو التذكير:
// رقم ظاهر على تاب التقارير، ونفس العدد دخل نص إشعار «محتاج مراجعة».
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const nav = read('src/partials/bottom-nav.html');
const ownerReports = read('js/owner-reports.js');
const supabase = read('js/supabase.js');
const css = read('css/style.css');

test('التقارير عليها عدّاد في الشريط، ومخفي في الأصل', () => {
    const button = nav.match(/<button[^>]*id="btn-reports"[\s\S]*?<\/button>/);
    assert.ok(button, 'زرار تاب التقارير لازم يفضل موجود');
    assert.match(button[0], /<span class="tab-icon-wrap"><i [^>]*><\/i><span id="reportsTabBadge" class="tab-badge" hidden><\/span><\/span>/,
        'العدّاد جوه غلاف الأيقونة: عنصر فاضي ومخفي لحد ما يبقى فيه قرارات مستنية');
    assert.ok(nav.indexOf('id="reportsTabBadge"') > nav.indexOf('id="btn-reports"'), 'العدّاد جوه زرار التقارير');
});

test('العدّاد بيقرا عدد صفوف القرارات المستنية من السجل', () => {
    assert.match(ownerReports, /function refreshReportsTabDecisionBadge\(\)/);
    assert.match(ownerReports, /\.from\('whatsapp_message_log'\)\s*\n\s*\.select\('id', \{ count: 'exact', head: true \}\)/);
    assert.match(ownerReports, /\.eq\('kind', 'report_decision'\)/);
    assert.match(ownerReports, /\.eq\('result', 'pending'\)/);
    // رقم بس، مش صفوف: مفيش حد لعدد الصفوف يخلي العدّاد غلط
    assert.match(ownerReports, /head: true/);
});

test('العدّاد بيترسم عربي-هندي وبيتخفي على صفر', () => {
    assert.match(ownerReports, /badge\.textContent = count \? toArabicDigits\(String\(count\)\) : ''/);
    assert.match(ownerReports, /badge\.hidden = count === 0/);
    // قراءة المدير بس
    assert.match(ownerReports, /currentUserRole !== 'manager'/);
});

test('العدّاد بيتحدث مع الجرس وبعد الإرسال وفتح الطابور', () => {
    // مع تحديث الإشعارات (نفس لحظة تحديث الجرس)
    assert.match(supabase, /if \(typeof refreshReportsTabDecisionBadge === 'function'\) refreshReportsTabDecisionBadge\(\);/);
    // بعد ما صف القرار يتعلّم opened/confirmed/failed
    const mark = ownerReports.match(/async function markPendingReportDecision[\s\S]*?\n\}/);
    assert.ok(mark, 'markPendingReportDecision موجودة');
    assert.match(mark[0], /refreshReportsTabDecisionBadge\(\);/);
    // ومع تحديث طابور البلاغات
    const queue = ownerReports.match(/async function refreshOwnerReportsQueue[\s\S]*?\n\}/);
    assert.ok(queue, 'refreshOwnerReportsQueue موجودة');
    assert.match(queue[0], /refreshReportsTabDecisionBadge\(\);/);
});

test('شكل العدّاد: شارة صغيرة فوق الأيقونة، ومخفية بـhidden', () => {
    assert.match(css, /nav\[aria-label="التنقل الرئيسي"\] \.tab-btn \.tab-icon-wrap \{ position: relative; display: inline-flex; \}/);
    assert.match(css, /nav\[aria-label="التنقل الرئيسي"\] \.tab-btn \.tab-badge \{/);
    assert.match(css, /nav\[aria-label="التنقل الرئيسي"\] \.tab-btn \.tab-badge\[hidden\] \{ display: none; \}/);
    assert.match(css, /background: var\(--ds-danger\)/);
});

test('مفيش كتابة في السجل من العدّاد — قراءة عدد بس', () => {
    const badgeFn = ownerReports.match(/async function refreshReportsTabDecisionBadge[\s\S]*?\n\}/);
    assert.ok(badgeFn, 'الدالة موجودة');
    assert.equal(/\.insert\(|\.update\(|\.upsert\(|\.delete\(/.test(badgeFn[0]), false, 'العدّاد مايكتبش في السجل');
});
