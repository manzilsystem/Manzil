// قرار بلاغ ساكن بلا حساب: رسالة واتساب تتسجل في السجل (14 ديسمبر 2026)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (...p) => fs.readFileSync(path.join(__dirname, '..', ...p), 'utf8');
const MIG = '20261214020000_report_decision_whatsapp_queue.sql';
const sql = () => read('supabase', 'migrations', MIG);

test('السجل بقى يقبل صف معلّق بدون رقم', () => {
    const s = sql();
    assert.match(s, /alter column phone drop not null/);
    assert.match(s, /check \(result in \('pending', 'opened', 'confirmed', 'failed'\)\)/);
    assert.match(s, /check \(phone is null or char_length\(phone\) between 6 and 20\)/);
});

test('بيسجّل قرار البلاغ مرة واحدة لكل بلاغ، وبالشقة والاسم', () => {
    const s = sql();
    assert.match(s, /create or replace function private\.queue_owner_report_decision_whatsapp\(p_report_id uuid\)/);
    assert.match(s, /w\.kind = 'report_decision'\s*\n\s*and w\.receipt_ref = p_report_id::text/);
    assert.match(s, /'report_decision', v_report\.resident_id,/);
    assert.match(s, /p_report_id::text, left\(coalesce\(v_apartment, ''\), 40\)/);
    assert.match(s, /'pending', v_report\.decided_by\)/);
});

test('بيسجّل للساكن اللي مالهوش حساب بس، ومابيسجلش لو عنده حساب', () => {
    const s = sql();
    assert.match(s, /if v_user is not null then\s*\n\s*return;/);
    assert.match(s, /if v_report\.status not in \('accepted', 'rejected'\) then\s*\n\s*return;/);
});

test('الصف بيتسجل للمالك اللي مفيش له رقم بس — لو عنده رقم الزرار بيسجّل وقت الإرسال', () => {
    const s = sql();
    assert.match(s, /if v_phone is not null and char_length\(v_phone\) between 6 and 20 then\s*\n\s*return;\s*\n\s*end if;/);
    assert.match(s, /null, 'pending', v_report\.decided_by\)/);
});

test('التريجر بينادي التسجيل بعد الإشعار، والفشل مايوقفش القرار', () => {
    const s = sql();
    assert.match(s, /perform private\.owner_report_decision_notification\(new\.id\);\s*\n\s*perform private\.queue_owner_report_decision_whatsapp\(new\.id\);/);
    assert.match(s, /exception\s*\n\s*when others then/);
    assert.match(s, /revoke all on function private\.queue_owner_report_decision_whatsapp\(uuid\) from public, anon, authenticated/);
});
