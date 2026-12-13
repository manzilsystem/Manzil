// السجل الأمني: «مين» بالاسم، المبالغ في «قبل/بعد»، وضوضاء أقل (13 ديسمبر 2026).
//
// المشاكل المقاسة على الإنتاج وقت الإصلاح (311 صف):
//   • 259 صف باسم فاضي → الشاشة كانت بتكتب «مستخدم».
//   • before_row فاضي في 268 صف، فعمود «قبل» ماكانش بيقول المبلغ القديم.
//   • 178 صف «تعديل» كل اللي فيهم updated_at + 44 صف مكرر لنفس الحفظة.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const MIGRATION = '20261213190000_security_audit_actor_and_money.sql';
const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
const sql = () => read('supabase', 'migrations', MIGRATION);

function between(source, startPattern, endPattern) {
    const start = source.search(startPattern);
    assert.notEqual(start, -1, `مش لاقي ${startPattern}`);
    const rest = source.slice(start);
    const end = rest.search(endPattern);
    assert.notEqual(end, -1, `مش لاقي نهاية ${endPattern}`);
    return rest.slice(0, end);
}

test('التريجر بيسجّل القيم القديمة للأعمدة اللي اتغيرت (مش null)', () => {
    const trigger = between(sql(), /create or replace function private\.log_security_audit\(\)/, /revoke all on function private\.log_security_audit/);
    // القيمة القديمة بتتقرا من v_before للأعمدة اللي اتغيرت بس
    assert.match(trigger, /select private\.security_audit_scrub\(jsonb_object_agg\(n\.key, n\.value\)\)\s*\n\s*into v_before\s*\n\s*from jsonb_each\(v_before\) n\s*\n\s*where n\.key = any \(v_changed\)/);
    // ومفيش أي مسح لـ«قبل» في مسار التعديل
    assert.doesNotMatch(trigger, /v_before := null;/);
    // و«بعد» لسه الأعمدة اللي اتغيرت بس
    assert.match(trigger, /into v_after\s*\n\s*from jsonb_each\(v_after\) n\s*\n\s*where n\.key = any \(v_changed\)/);
});

test('الأسرار بتتشال من «قبل» و«بعد» الاتنين', () => {
    const trigger = between(sql(), /create or replace function private\.log_security_audit\(\)/, /revoke all on function private\.log_security_audit/);
    const scrubs = trigger.match(/private\.security_audit_scrub\(/g) || [];
    assert.ok(scrubs.length >= 4, 'لازم إخفاء الأسرار في كل المسارات (تعديل/إضافة/حذف)');
});

test('نفس الحفظة = صف واحد: دمج داخل نفس الترنزاكشن', () => {
    const source = sql();
    const trigger = between(source, /create or replace function private\.log_security_audit\(\)/, /revoke all on function private\.log_security_audit/);
    assert.match(source, /alter table public\.security_audit add column if not exists xact_id bigint/);
    assert.match(source, /create index if not exists security_audit_xact_idx/);
    assert.match(trigger, /v_xact := pg_current_xact_id\(\)::text::bigint/);
    // بيدور على صف سابق لنفس الصف في نفس الترنزاكشن، ويدمج بدل ما يضيف
    assert.match(trigger, /where s\.xact_id = v_xact\s*\n\s*and s\.table_name = tg_table_name\s*\n\s*and s\.row_id = v_row_id/);
    assert.match(trigger, /update public\.security_audit s\s*\n\s*set after_row = coalesce\(s\.after_row, '\{\}'::jsonb\) \|\| coalesce\(v_after, '\{\}'::jsonb\)/);
    assert.match(trigger, /before_row = coalesce\(v_before, '\{\}'::jsonb\) \|\| coalesce\(s\.before_row, '\{\}'::jsonb\)/);
});

test('الضوضاء التاريخية مستبعدة، و updated_at لوحده مش حدث', () => {
    const trigger = between(sql(), /create or replace function private\.log_security_audit\(\)/, /revoke all on function private\.log_security_audit/);
    assert.match(trigger, /where changed\.column_name not in \('updated_at', 'created_at', 'state_version'\)/);

    const feed = between(sql(), /create or replace function public\.security_audit_feed\(/, /grant execute on function public\.security_audit_feed/);
    assert.match(feed, /and not \(\s*\n\s*s\.operation = 'UPDATE'/);
    assert.match(feed, /where name not in \('updated_at', 'created_at', 'state_version'\)/);
});

test('الفاعل بيتحسب في القاعدة: اسم ← جوال ← بريد ← حساب محذوف', () => {
    const feed = between(sql(), /create or replace function public\.security_audit_feed\(/, /grant execute on function public\.security_audit_feed/);
    assert.match(feed, /when s\.actor_id is null then 'النظام'/);
    assert.match(feed, /when coalesce\(btrim\(p\.full_name\), ''\) <> '' then btrim\(p\.full_name\)/);
    assert.match(feed, /when coalesce\(btrim\(p\.phone\), ''\) <> '' then btrim\(p\.phone\)/);
    assert.match(feed, /@phone-login\.manzil\.invalid'\s*\n\s*then split_part\(p\.email, '@', 1\)/);
    assert.match(feed, /when coalesce\(btrim\(p\.email\), ''\) <> '' then btrim\(p\.email\)/);
    assert.match(feed, /else 'حساب محذوف'/);
    // مفيش كلمة عامة زي «مستخدم» كقيمة نهائية
    assert.doesNotMatch(feed, /then 'مستخدم'/);
});

test('التصنيف للفلترة، و«المهم» = فلوس + صلاحيات + إعدادات', () => {
    const feed = between(sql(), /create or replace function public\.security_audit_feed\(/, /grant execute on function public\.security_audit_feed/);
    assert.match(feed, /'income', 'expenses', 'receipts', 'cash_transfers', 'owner_payment_reports'\)\s*\n\s*then 'money'/);
    assert.match(feed, /then 'residents'/);
    assert.match(feed, /'building_members', 'profiles', 'platform_admins'\)\s*\n\s*then 'access'/);
    assert.match(feed, /s\.table_name = 'buildings'\s*\n\s*then 'settings'/);
    assert.match(feed, /p_category = 'important' and b\.category in \('money', 'access', 'settings'\)/);
});

test('الدالة محمية: مدير أو platform admin بس، وبنفس نطاق RLS', () => {
    const feed = between(sql(), /create or replace function public\.security_audit_feed\(/, /grant execute on function public\.security_audit_feed/);
    assert.match(feed, /security definer/);
    assert.match(feed, /raise exception 'not_authenticated' using errcode = '28000'/);
    assert.match(feed, /raise exception 'manager_only' using errcode = '42501'/);
    assert.match(feed, /v_admin := public\.is_platform_admin\(\)/);
    assert.match(feed, /and \(v_admin or private\.is_building_manager\(s\.building_id\)\)/);
    // مفيش اعتماد على دوال MFA المؤجلة
    assert.doesNotMatch(feed, /is_manager_or_admin/);
    assert.match(sql(), /revoke all on function public\.security_audit_feed\(integer, text, text, integer\) from public, anon/);
});

test('الشاشة بتقرا من الدالة، ومفيش «مستخدم» ولا قراءة مباشرة للجدول', () => {
    const ui = read('js', 'security-audit.js');
    assert.match(ui, /rpc\('security_audit_feed'/);
    assert.doesNotMatch(ui, /from\('security_audit'\)/);
    assert.doesNotMatch(ui, /return row\.actor_id \? 'مستخدم' : 'النظام'/);
    assert.match(ui, /actor_label/);
    assert.match(ui, /securityAuditCategoryLabel/);
    // مبلغ الإيصال جوه payload.amount
    assert.match(ui, /nested\.amount/);
    assert.match(ui, /payload\.monthly_amount/);

    const partial = read('src', 'partials', 'main-tabs.html');
    assert.match(partial, /id="securityAuditCategory"/);
    assert.match(partial, /value="important" selected/);
    assert.match(partial, /المهم \(فلوس وصلاحيات وإعدادات\)/);
});
