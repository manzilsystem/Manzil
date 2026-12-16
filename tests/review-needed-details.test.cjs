// إشعار المدير «فيه بلاغ دفع مستني قرارك»: أقدم بلاغ بالتفصيل + عدّاد قرارات الملاك (16 ديسمبر 2026)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const MIG = '20261216110000_review_needed_oldest_report_and_decision_queue.sql';
const sql = () => read('supabase', 'migrations', MIG);

test('النص بيقول أقدم بلاغ معلّق بس: شقة · مبلغ · شهر', () => {
    const s = sql();
    assert.match(s, /'شقة ' \|\| private\.arabic_digits\(coalesce\(nullif\(btrim\(res\.apartment_number\), ''\), '—'\)\)/);
    assert.match(s, /private\.arabic_digits\(to_char\(r\.amount, 'FM999999990\.00'\)\) \|\| ' ج\.م'/);
    assert.match(s, /' · ' \|\| private\.arabic_digits\(to_char\(r\.amount/);
    // أقدم واحد: ترتيب بالتاريخ وبعده المعرّف، صف واحد
    assert.match(s, /order by r\.created_at, r\.id\n\s+limit 1/);
    // الشهر من YYYY-MM لعربي زي باقي التطبيق، بالسنة عربي-هندي
    assert.match(s, /array\['يناير','فبراير','مارس'/);
    assert.match(s, /substring\(r\.month from 6 for 2\)::int/);
    assert.match(s, /private\.arabic_digits\(substring\(r\.month from 1 for 4\)\)/);
});

test('الأرقام عربية-هندية من هيلبر واحد، والكسر «٫»', () => {
    const s = sql();
    assert.match(s, /create or replace function private\.arabic_digits\(p_text text\)/);
    assert.match(s, /translate\(coalesce\(p_text, ''\), '0123456789\.', '٠١٢٣٤٥٦٧٨٩٫'\)/);
    // العدّاد والباقي كمان عربي-هندي
    assert.match(s, /private\.arabic_digits\(v_count::text\)/);
    assert.match(s, /private\.arabic_digits\(\(v_count - 1\)::text\)/);
    assert.match(s, /private\.arabic_digits\(v_decisions::text\)/);
});

test('أكتر من بلاغ: الأول بالتفصيل والباقي عدد', () => {
    const s = sql();
    assert.match(s, /when v_count = 1 then 'بلاغ واحد مستني قرارك: '/);
    assert.match(s, /when v_count = 2 then 'بلاغين مستنيين قرارك، أقدمهم: '/);
    assert.match(s, /' بلاغات مستنية قرارك، أقدمهم: '/);
    assert.match(s, /' بلاغات تانية\.'/);
    assert.match(s, /' بلاغًا تاني\.'/);
});

test('قرارات الملاك المستنية دخلت نفس الإشعار', () => {
    const s = sql();
    assert.match(s, /from public\.whatsapp_message_log w/);
    assert.match(s, /w\.kind = 'report_decision'/);
    assert.match(s, /w\.result = 'pending'/);
    // الإشعار بيطلع كمان لما يبقى فيه قرار مستني من غير بلاغات معلّقة
    assert.match(s, /continue when v_count = 0 and v_decisions = 0/);
    assert.match(s, /'وفيه قرار مالك مستني إرسال على واتساب — افتح البلاغات واضغط «ابعت القرار على واتساب»\.'/);
    assert.match(s, /'وفيه قرارين مستنيين إرسال على واتساب/);
    assert.match(s, /' قرارات مستنية إرسال على واتساب/);
    assert.match(s, /' قرارًا مستني إرسال على واتساب/);
    // نفس زرار الشاشة بالنص
    const ownerReports = read('js', 'owner-reports.js');
    assert.ok(ownerReports.includes('ابعت القرار على واتساب'), 'زرار الطابور بنفس النص');
});

test('بيفضل بلاغ واحد لكل عمارة في اليوم بنفس المفتاح ومسار الشاشة', () => {
    const s = sql();
    assert.match(s, /'review_needed:' \|\| to_char\(now\(\) at time zone 'Africa\/Cairo', 'YYYY-MM-DD'\)/);
    assert.match(s, /'\/\?tab=reports&report=arrears'/);
    assert.match(s, /'review_needed',/);
    assert.match(s, /on conflict do nothing/);
});

test('الحماية والصلاحيات زي الأصل', () => {
    const s = sql();
    assert.match(s, /security definer/);
    assert.match(s, /auth\.uid\(\) is null or private\.is_building_manager\(b\.id\)/);
    assert.match(s, /revoke all on function private\.arabic_digits\(text\) from public, anon, authenticated/);
    assert.match(s, /revoke all on function public\.notify_review_needed_if_needed\(integer\) from public, anon/);
    assert.match(s, /grant execute on function public\.notify_review_needed_if_needed\(integer\) to authenticated, service_role/);
});
