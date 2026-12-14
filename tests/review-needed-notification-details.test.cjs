// إشعار «فيه بلاغ دفع مستني قرارك» لازم يقول المبلغ والشقة والشهر (14 ديسمبر 2026).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const MIGRATION = '20261214170000_review_needed_body_details.sql';
const sql = () => fs.readFileSync(path.join(__dirname, '..', 'supabase', 'migrations', MIGRATION), 'utf8');

test('نص الإشعار فيه الشقة واسم المالك والمبلغ والشهر', () => {
    const source = sql();
    assert.match(source, /create or replace function private\.review_needed_body\(p_building_id uuid\)/);
    assert.match(source, /'شقة ' \|\| apartment/);
    assert.match(source, /' — ' \|\| owner_name/);
    assert.match(source, /to_char\(amount, 'FM999999990\.00'\) \|\| ' ج\.م'/);
    assert.match(source, /coalesce\(' عن ' \|\| month_label, ''\)/);
    // الشهر YYYY-MM بيتحول لاسم عربي زي باقي التطبيق
    assert.match(source, /array\['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'\]/);
});

test('الدالتين اللي بيكتبوا النص بيستخدموا النص المشترك بدل العدّاد', () => {
    const source = sql();
    assert.match(source, /v_body := private\.review_needed_body\(v_building\.id\);/);
    assert.match(source, /v_body := private\.review_needed_body\(p_building_id\);/);
    // مفيش نص عدّاد قديم
    assert.doesNotMatch(source, /then 'بلاغ واحد بانتظار قرارك\./);
    assert.doesNotMatch(source, /' بلاغات بانتظار قرارك\./);
});

test('لحد ٣ بلاغات بالتفاصيل والباقي سطر واحد، والإشعار بيتقفل لما مفيش معلّق', () => {
    const source = sql();
    assert.match(source, /order by created_at desc limit 3/);
    assert.match(source, /' بلاغات تانية\.'/);
    assert.match(source, /set read_at = now\(\)/);
    assert.match(source, /and read_at is null/);
});

test('مفيش إعادة كتابة لصفوف قديمة: التحديث على غير المقروء بس', () => {
    const source = sql();
    const updates = source.match(/update public\.notifications[\s\S]*?;/g) || [];
    assert.ok(updates.length >= 1);
    for (const statement of updates) {
        assert.match(statement, /where building_id = /);
        assert.match(statement, /kind = 'review_needed'/);
    }
});
