// إشعار المدير «فيه بلاغ دفع مستني قرارك» لازم يقول المبلغ والشقة والشهر (14 ديسمبر 2026)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const MIG = '20261214010000_review_needed_report_details.sql';
const sql = () => read('supabase', 'migrations', MIG);

test('النص بيتبني من صفوف البلاغات: شقة + مبلغ + شهر', () => {
    const s = sql();
    assert.match(s, /'شقة ' \|\| coalesce\(nullif\(btrim\(res\.apartment_number\), ''\), '—'\)/);
    assert.match(s, /to_char\(r\.amount, 'FM999999990\.00'\) \|\| ' ج\.م'/);
    // تحويل الشهر من YYYY-MM لعربي زي باقي التطبيق
    assert.match(s, /array\['يناير','فبراير','مارس'/);
    assert.match(s, /substring\(r\.month from 6 for 2\)::int/);
});

test('بيفضل بلاغ واحد لكل عمارة في اليوم بنفس المفتاح ومسار الشاشة', () => {
    const s = sql();
    assert.match(s, /'review_needed:' \|\| to_char\(now\(\) at time zone 'Africa\/Cairo', 'YYYY-MM-DD'\)/);
    assert.match(s, /'\/\?tab=reports&report=arrears'/);
    assert.match(s, /'review_needed',/);
    assert.match(s, /on conflict do nothing/);
});

test('بسّط العدد: أول ٣ بلاغات + الباقي عدد', () => {
    const s = sql();
    assert.match(s, /limit 3/);
    assert.match(s, /when v_count <= 3 then/);
    assert.match(s, /' بلاغات تانية\. افتح البلاغات وقرر فيهم\.'/);
    // بلاغ واحد صياغته مفردة
    assert.match(s, /when v_count = 1 then 'بلاغ واحد بانتظار قرارك: '/);
});

test('الحماية والصلاحيات زي الأصل', () => {
    const s = sql();
    assert.match(s, /security definer/);
    assert.match(s, /auth\.uid\(\) is null or private\.is_building_manager\(b\.id\)/);
    assert.match(s, /revoke all on function public\.notify_review_needed_if_needed\(integer\) from public, anon/);
    assert.match(s, /grant execute on function public\.notify_review_needed_if_needed\(integer\) to authenticated, service_role/);
});
