// قرار بلاغ الدفع لازم يوصل للساكن اللي كان بلا حساب بوابة (13 ديسمبر 2026).
//
// المشكلة: تريجر notify_owner_report_decision كان بيرجع بدري لما residents.user_id فاضي،
// فالقرار كان بيتسجل في صف البلاغ والسجل الأمني وخلاص — الإشعار كان بيضيع.
//
// التصميم النهائي:
//   ١) بانِي واحد للنص: private.owner_report_decision_notification(report_id)
//   ٢) التريجر بينده البانِي (نفس السلوك القديم + حماية الفشل)
//   ٣) تريجر الربط بيعوّض كل بلاغ محسوم لسه مالوش إشعار، بنفس البانِي
// ومفيش أي تغيير في schema: قيد notifications_target_check زي ما هو.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const MIGRATION = '20261213140000_owner_report_decision_without_account.sql';
const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');

const sql = () => read('supabase', 'migrations', MIGRATION);

function section(source, startPattern, endPattern) {
    const start = source.search(startPattern);
    assert.notEqual(start, -1, `مش لاقي ${startPattern}`);
    const rest = source.slice(start);
    const end = rest.search(endPattern);
    assert.notEqual(end, -1, `مش لاقي نهاية ${endPattern}`);
    return rest.slice(0, end);
}

test('فيه بانِي واحد للإشعار، ومفيش كوبي تاني من النص', () => {
    const source = sql();
    const builder = section(
        source,
        /create or replace function private\.owner_report_decision_notification\(p_report_id uuid\)/,
        /revoke all on function private\.owner_report_decision_notification/
    );

    assert.match(builder, /security definer/);
    assert.match(builder, /set search_path = ''/);
    // البانِي بياخد رقم البلاغ، مش بيقرا من NEW — عشان يشتغل من التريجر ومن التعويض.
    assert.doesNotMatch(builder, /\bnew\./i);
    assert.match(source, /revoke all on function private\.owner_report_decision_notification\(uuid\) from public, anon, authenticated/);
});

test('التريجر مبقاش فيه نص الإشعار، بينده البانِي بس', () => {
    const source = sql();
    const trigger = section(
        source,
        /create or replace function private\.notify_owner_report_decision\(\)/,
        /revoke all on function private\.notify_owner_report_decision/
    );

    assert.match(trigger, /perform private\.owner_report_decision_notification\(new\.id\)/);
    // مفيش نسخة تانية من النص ولا من المفتاح جوه التريجر
    assert.doesNotMatch(trigger, /insert into public\.notifications/i);
    assert.doesNotMatch(trigger, /اتقبل بلاغ الدفعة/);
    assert.doesNotMatch(trigger, /owner_report_decision:/);
    // ونفس حماية الفشل: إشعار فاشل مايفشلش قرار المدير
    assert.match(trigger, /exception\s*\n\s*when others then/);
});

test('ساكن بلا حساب: البانِي مابيكتبش إشعار (القرار نفسه محفوظ في صف البلاغ)', () => {
    const source = sql();
    const builder = section(
        source,
        /create or replace function private\.owner_report_decision_notification\(p_report_id uuid\)/,
        /revoke all on function private\.owner_report_decision_notification/
    );

    assert.match(builder, /select resident\.user_id, resident\.apartment_number\s*\n\s*into v_user, v_apartment/);
    assert.match(builder, /if v_user is null then\s*\n\s*return;\s*\n\s*end if;/);
    assert.match(builder, /status not in \('accepted', 'rejected'\)/);
});

test('الإشعار بيحافظ على هويته: نفس المفتاح ونفس مسار الواجهة', () => {
    const source = sql();
    const builder = section(
        source,
        /create or replace function private\.owner_report_decision_notification\(p_report_id uuid\)/,
        /revoke all on function private\.owner_report_decision_notification/
    );

    assert.match(builder, /'owner_report_decision:' \|\| p_report_id::text/);
    assert.match(builder, /on conflict \(building_id, target_scope, dedupe_key\) do update set updated_at = now\(\)/);
    assert.match(builder, /v_report\.building_id,/);
    assert.match(builder, /v_report\.resident_id,/);
    assert.match(builder, /'#owner-receipts'/);
    assert.match(builder, /'#owner-reports'/);
});

test('نص القرار فيه المبلغ والشهر ورقم الشقة والسبب', () => {
    const builder = section(
        sql(),
        /create or replace function private\.owner_report_decision_notification\(p_report_id uuid\)/,
        /revoke all on function private\.owner_report_decision_notification/
    );

    assert.match(builder, /to_char\(v_report\.amount, 'FM999999990\.00'\)/);
    assert.match(builder, /v_month := \(array\['يناير'/);
    assert.match(builder, /coalesce\(' · شقة ' \|\| v_apartment, ''\)/);
    assert.match(builder, /coalesce\(': ' \|\| v_reason, ''\)/);
    assert.match(builder, /اتقبل بلاغ الدفعة بمبلغ/);
    assert.match(builder, /اترفض/);
});

test('ربط الحساب بيعوّض البلاغات المحسومة اللي فاتت، من غير ما يوقف الربط', () => {
    const source = sql();
    const backfill = section(
        source,
        /create or replace function private\.backfill_owner_notifications_on_unit_link\(\)/,
        /^\$function\$;/m
    );

    assert.match(backfill, /report\.status in \('accepted', 'rejected'\)/);
    assert.match(backfill, /perform private\.owner_report_decision_notification\(v_report\)/);
    // نفس البانِي اللي التريجر بينده — مفيش insert مباشر في التعويض
    assert.doesNotMatch(backfill, /insert into public\.notifications/i);
    assert.match(backfill, /when others then\s*\n\s*raise warning/);
    // ولسه بيعوّض إشعارات التحصيل زي الأول
    assert.match(backfill, /perform private\.sync_owner_income_notification\(/);
});

test('مفيش أي تغيير في schema أو في قيد الإشعارات', () => {
    // الكود من غير التعليقات: التعليق بيشرح القيد، مش بيعدّله.
    const code = sql().replace(/--[^\n]*/g, '');

    assert.doesNotMatch(code, /alter table/i);
    assert.doesNotMatch(code, /drop constraint/i);
    assert.doesNotMatch(code, /create table/i);
    assert.doesNotMatch(code, /notifications_target_check/);
    // كل الـDML اللي في الميجريشن جوه جسم دالة، مش جملة مستقلة
    const outsideFunctions = code.replace(/\$\$[\s\S]*?\$\$/g, '').replace(/\$function\$[\s\S]*?\$function\$/g, '');
    assert.doesNotMatch(outsideFunctions, /insert into|update public\./i);
    const created = code.match(/create or replace function/gi) || [];
    assert.equal(created.length, 3, 'الميجريشن بيعرّف تلات دوال بس');
});

test('زرار واتساب اسمه بيقول للساكن، ولسه من غير أي إرسال من السيرفر', () => {
    const client = read('js', 'owner-reports.js');
    assert.match(client, /ابعت القرار للساكن على واتساب/);
    assert.match(client, /data-action="notifyOwnerOfReportDecision"/);
    assert.match(client, /https:\/\/wa\.me\/\$\{phone\}\?text=/);
    assert.match(client, /kind: 'report_decision'/);
    assert.doesNotMatch(client, /functions\.invoke\('send-|fetch\(['"]https:\/\/api/);
});
