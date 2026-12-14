// السجل الأمني: الفاعل من الطبقة اللي عارفة الحقيقة + مصدر الفاعل (14 ديسمبر 2026).
//
// المقاس على الإنتاج قبل الهجرة: 165 صف من 459 بدون فاعل، و114 من 147 اتكتبوا
// بعد هجرة 13 ديسمبر — لأن التريجر كان بياخد الفاعل من JWT بس.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const MIGRATION = '20261214150000_security_audit_actor_source.sql';
const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
const sql = () => read('supabase', 'migrations', MIGRATION);
const ui = () => read('js', 'security-audit.js');

function between(source, startPattern, endPattern) {
    const start = source.search(startPattern);
    assert.notEqual(start, -1, `مش لاقي ${startPattern}`);
    const rest = source.slice(start);
    const end = rest.search(endPattern);
    assert.notEqual(end, -1, `مش لاقي نهاية ${endPattern}`);
    return rest.slice(0, end);
}

test('العمودين الجداد موجودين ومصدر الفاعل محصور في ثلاث قيم', () => {
    const source = sql();
    assert.match(source, /alter table public\.security_audit add column if not exists actor_name text/);
    assert.match(source, /alter table public\.security_audit add column if not exists actor_source text/);
    assert.match(source, /check \(actor_source is null or actor_source in \('jwt', 'service', 'system'\)\)/);
});

test('الفاعل بيتحل: JWT أولًا، وبعدها app.actor_id والهيدر', () => {
    const trigger = between(sql(), /create or replace function private\.log_security_audit\(\)/i, /create or replace function public\.security_audit_feed/i);
    assert.match(trigger, /v_actor_id := coalesce\(\s*\n\s*\(v_claims ->> 'sub'\)::uuid,\s*\n\s*auth\.uid\(\),\s*\n\s*nullif\(current_setting\('app\.actor_id', true\), ''\)::uuid,\s*\n\s*nullif\(v_headers ->> 'x-manzil-actor-id', ''\)::uuid\s*\n\s*\)/);
    assert.match(trigger, /v_claims ->> 'actor_name',\s*\n\s*current_setting\('app\.actor_name', true\),\s*\n\s*v_headers ->> 'x-manzil-actor-name'/);
});

test('المصدر بيتحدد صريح: jwt / service / system — ومفيش صف فاضي', () => {
    const trigger = between(sql(), /create or replace function private\.log_security_audit\(\)/i, /create or replace function public\.security_audit_feed/i);
    assert.match(trigger, /v_actor_source := case\s*\n\s*when \(v_claims ->> 'sub'\) is not null or auth\.uid\(\) is not null then 'jwt'\s*\n\s*when v_actor_id is not null or v_actor_name is not null then 'service'\s*\n\s*else 'system'\s*\n\s*end/);
    assert.match(trigger, /insert into public\.security_audit \(\s*\n\s*actor_id, actor_name, actor_source/);
    assert.match(trigger, /v_actor_id,\s*\n\s*v_actor_name,\s*\n\s*v_actor_source,/);
});

test('حفظ «قبل/بعد» للأعمدة المتغيرة لسه موجود (مش بنلمس التاريخ)', () => {
    const trigger = between(sql(), /create or replace function private\.log_security_audit\(\)/i, /create or replace function public\.security_audit_feed/i);
    assert.doesNotMatch(trigger, /v_before := null;/);
    assert.match(trigger, /into v_before\s*\n\s*from jsonb_each\(v_before\) n/);
    // مفيش أي كتابة على صفوف قديمة في الهجرة
    assert.doesNotMatch(sql(), /update public\.security_audit\s+set/);
});

test('الـfeed بيرجّع الاسم والمصدر، والاسم الصريح بيتقدّم على سلسلة البروفايل', () => {
    const feed = between(sql(), /create or replace function public\.security_audit_feed\(/i, /end;\s*\n\$function\$;/i);
    assert.match(feed, /'actor_name', k\.actor_name,/);
    assert.match(feed, /'actor_source', k\.actor_source,/);
    assert.match(feed, /when coalesce\(btrim\(s\.actor_name\), ''\) <> '' then btrim\(s\.actor_name\)\s*\n\s*when s\.actor_id is null then 'النظام'/);
});

test('الشاشة بتفرّق بين المصادر وبتعرض أزواج عمود/قبل/بعد', () => {
    const source = ui();
    assert.match(source, /function securityAuditActorSourceLabel/);
    assert.match(source, /jwt: 'من الجلسة', service: 'بالنيابة', system: 'النظام'/);
    assert.match(source, /function securityAuditChangePairs/);
    assert.match(source, /const explicit = row && row\.actor_name \? String\(row\.actor_name\)\.trim\(\) : '';/);
    assert.match(source, /<th>العمود<\/th>/);
    assert.match(source, /pairs\.map\(pair => `<tr>/);
    // لسه بيعرض المبلغ لو مفيش أعمدة متغيرة مسجلة
    assert.match(source, /nested\.amount/);
});
