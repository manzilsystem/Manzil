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
    assert.match(shared, /if \(name\) headers\[AUDIT_ACTOR_NAME_HEADER\] = name/);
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
