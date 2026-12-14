// الفاعل في السجل الأمني: كل دالة بتكتب بمفتاح الخدمة لازم تمرّر مين طلب العملية.
// (14 ديسمبر 2026 — 165 صف من 459 كانوا بلا فاعل، و114 منهم من كتابات خدمة.)
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = (...parts) => fs.readFileSync(path.join(__dirname, '..', ...parts), 'utf8');
const fn = name => read('supabase', 'functions', name, 'index.ts');

const SERVICE_WRITERS = ['manage-owner-access', 'complete-owner-pin-change', 'backup-console'];

test('الهيدرين معرّفين في مكان واحد، والفاعل الفاضي بيرمي بدل ما يتسجل «النظام»', () => {
    const shared = read('supabase', 'functions', '_shared', 'audit-actor.ts');
    assert.match(shared, /export const AUDIT_ACTOR_ID_HEADER = 'x-manzil-actor-id'/);
    assert.match(shared, /export const AUDIT_ACTOR_NAME_HEADER = 'x-manzil-actor-name'/);
    assert.match(shared, /if \(!id\) throw new Error\('audit_actor_required'\)/);
    // الاسم بيتبعت base64: الهيدر الخام بيرفض أي قيمة غير ASCII (اسم عربي = 500).
    assert.match(shared, /export const AUDIT_ACTOR_NAME_B64_HEADER = 'x-manzil-actor-name-b64'/);
    assert.match(shared, /if \(name\) headers\[AUDIT_ACTOR_NAME_B64_HEADER\] = toBase64\(name\)/);
    assert.match(shared, /function toBase64\(value: string\): string/);
});

test('كل دالة خدمة بتبعت الفاعل والاسم على عميل الخدمة', () => {
    for (const name of SERVICE_WRITERS) {
        const source = fn(name);
        assert.match(source, /import \{ auditActorHeaders \} from '\.\.\/_shared\/audit-actor\.ts'/, `${name}: مفيش import`);
        assert.match(source, /auditActorHeaders\((?:callerData|auth)\.user\.id, auditActorName\)/, `${name}: مش بيمرّر الفاعل`);
        assert.match(source, /const auditActorName = \(\((?:callerData|auth)\.user\.user_metadata/, `${name}: مش بيقرا الاسم`);
    }
});

test('مفيش عميل خدمة في الدوال دي من غير هيدرز الفاعل', () => {
    for (const name of SERVICE_WRITERS) {
        const source = fn(name);
        const blocks = source.match(/createClient\([^)]*?(?:serviceRoleKey|serviceKey)[\s\S]{0,400}?\}\)/g) || [];
        assert.ok(blocks.length >= 1, `${name}: مفيش عميل خدمة`);
        for (const block of blocks) {
            assert.match(block, /auditActorHeaders/, `${name}: عميل خدمة من غير فاعل`);
        }
    }
});

test('مسار owner-credentials بيحمّل الفاعل على كل طلب خدمة', () => {
    const shared = read('supabase', 'functions', '_shared', 'owner-credentials.ts');
    assert.match(shared, /auditActor\?: \{ id: string; name\?: string \| null \}/);
    assert.match(shared, /actorHeaders\['x-manzil-actor-id'\] = auditActor\.id/);
    assert.match(shared, /actorHeaders\['x-manzil-actor-name-b64'\] = btoa\(binary\)/);
    assert.match(shared, /const writeHeaders = \{ \.\.\.serviceHeaders\(serviceRoleKey\), \.\.\.actorHeaders \}/);
    assert.match(shared, /method: 'POST', headers: writeHeaders/);
    for (const name of ['manage-owner-access', 'complete-owner-pin-change']) {
        assert.match(fn(name), /fetchBackend\(supabaseUrl, serviceRoleKey, publishableKey, \{ id: callerData\.user\.id, name: auditActorName \}\)/, `${name}: fetchBackend من غير فاعل`);
    }
});

test('دوال الدخول مش بتكتب جداول مسجلة في السجل الأمني', () => {
    for (const name of ['manager-login', 'owner-login']) {
        const source = fn(name);
        assert.doesNotMatch(source, /\.from\('(residents|profiles|building_members|buildings|income|expenses|receipts|cash_transfers|owner_payment_reports|platform_admins)'\)[\s\S]{0,80}?\.(insert|update|upsert|delete)\(/, `${name}: بتكتب جدول مسجل`);
    }
});

test('التريجر بيفكّ الاسم من base64 وبيتحقق من شكله قبل ما يفك', () => {
    const migration = read('supabase', 'migrations', '20261214160000_security_audit_actor_name_b64.sql');
    assert.match(migration, /when coalesce\(v_headers ->> 'x-manzil-actor-name-b64', ''\) ~ '\^\[A-Za-z0-9\+\/=\]\+\$'/);
    assert.match(migration, /then convert_from\(decode\(v_headers ->> 'x-manzil-actor-name-b64', 'base64'\), 'UTF8'\)/);
    // لسه فيه احتياطي للهيدر الخام لو ASCII
    assert.match(migration, /v_headers ->> 'x-manzil-actor-name'\s*\n\s*\)\), ''\);/);
    // مفيش أي كتابة على صفوف قديمة
    assert.doesNotMatch(migration, /update public\.security_audit\s+set/);
});
