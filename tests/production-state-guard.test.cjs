'use strict';
// فحص مقارنة حالة الإنتاج: الهدف إن «الفرق غير المتوقع» يطلع أحمر بصدق،
// والفرق اللي الهجرة بتقوله يطلع متوقع.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { compareState } = require('../scripts/check-production-state.cjs');

const BASE = [
    'object|private.point_expense_notification_at_movement',
    'object|private.close_collection_due_notifications',
    'trigger|notifications_point_expense_at_movement',
    'ledger|20261210170000',
    'count|residents|22',
    'count|notifications|16',
    'digest|income|aaa',
    'digest|notifications|bbb',
    'invariant|work_notifications_without_path|0',
].join('\n');

function run(afterText, expectations = {}) {
    return compareState(BASE, afterText, expectations, null);
}

test('حالة مطابقة ما فيهاش ولا فرق غير متوقع', () => {
    const result = run(BASE);
    assert.deepStrictEqual(result.unexpected, []);
    assert.deepStrictEqual(result.expected, []);
});

test('أوبجكت جديد أو صف ledger جديد يعتبروا فرق متوقع', () => {
    const after = `${BASE}\nobject|private.brand_new_helper\ntrigger|notifications_new_trigger\nledger|20261210190000`;
    const result = run(after);
    assert.deepStrictEqual(result.unexpected, []);
    assert.strictEqual(result.expected.length, 3);
});

test('أوبجكت اختفى = غير متوقع', () => {
    const after = BASE.split('\n').filter(line => !line.includes('close_collection_due_notifications')).join('\n');
    const result = run(after);
    assert.strictEqual(result.unexpected.length, 1);
    assert.match(result.unexpected[0].id, /close_collection_due_notifications/);
});

test('صف ledger اختفى = غير متوقع', () => {
    const after = BASE.split('\n').filter(line => !line.startsWith('ledger|')).join('\n');
    const result = run(after);
    assert.ok(result.unexpected.some(row => row.id === 'ledger|20261210170000'));
});

test('بصمة اتغيّرت لجدول مش مسموح = غير متوقع', () => {
    const after = BASE.replace('digest|income|aaa', 'digest|income|zzz');
    const result = run(after);
    assert.strictEqual(result.unexpected.length, 1);
    assert.match(result.unexpected[0].id, /digest\|income/);
});

test('بصمة اتغيّرت لجدول الهجرة قالت إنه ممكن يتغيّر = متوقع', () => {
    const after = BASE.replace('digest|notifications|bbb', 'digest|notifications|zzz');
    const result = run(after, { digest_may_change: ['notifications'] });
    assert.deepStrictEqual(result.unexpected, []);
    assert.strictEqual(result.expected.length, 1);
});

test('عدّاد صفوف اتغيّر في جدول مش مسموح = غير متوقع', () => {
    const after = BASE.replace('count|residents|22', 'count|residents|23');
    const result = run(after);
    assert.strictEqual(result.unexpected.length, 1);
    assert.match(result.unexpected[0].id, /count\|residents/);
});

test('invariant مش صفر = غير متوقع', () => {
    const after = BASE.replace('invariant|work_notifications_without_path|0', 'invariant|work_notifications_without_path|3');
    const result = run(after);
    assert.strictEqual(result.unexpected.length, 1);
    assert.match(result.unexpected[0].reason, /صفر/);
});

test('ملف هجرة على main ومفيش صف في الـledger = drift غير متوقع', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
    fs.writeFileSync(path.join(dir, '20261210190000_point_expense_notification_at_movement.sql'), 'select 1;');
    fs.writeFileSync(path.join(dir, '20261210170000_close_collection_due_when_cleared.sql'), 'select 1;');
    const result = compareState(BASE, BASE, {}, dir);
    assert.strictEqual(result.unexpected.length, 1);
    assert.match(result.unexpected[0].id, /20261210190000/);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('ملفات مش هجرات في المجلد ما بتتحسبش نسخ', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
    fs.writeFileSync(path.join(dir, 'README.md'), 'x');
    fs.writeFileSync(path.join(dir, '20261210170000_close_collection_due_when_cleared.sql'), 'select 1;');
    const result = compareState(BASE, BASE, {}, dir);
    assert.deepStrictEqual(result.unexpected, []);
    fs.rmSync(dir, { recursive: true, force: true });
});

// ---- استثناء صريح لهجرة على main ومش مطبقة عن قصد (14 ديسمبر 2026) ----
const EXCEPTION = {
    version: '20261210190000',
    reason_ar: 'سبب مكتوب بالعربي',
    reason_en: 'written reason in English',
    decided_on: '2026-12-14'
};

function withMigration(version) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'migrations-'));
    fs.writeFileSync(path.join(dir, `${version}_x.sql`), 'select 1;');
    return dir;
}

test('هجرة مسجّلة استثناء بسبب وتاريخ: مش غير متوقعة، وبتظهر في تقرير لوحدها', () => {
    const dir = withMigration('20261210190000');
    const result = compareState(BASE, BASE, { not_applied_on_purpose: [EXCEPTION] }, dir);
    assert.deepStrictEqual(result.unexpected, []);
    assert.strictEqual(result.notApplied.length, 1);
    assert.match(result.notApplied[0].id, /20261210190000/);
    assert.match(result.notApplied[0].reason, /2026-12-14/);
    assert.match(result.notApplied[0].reason, /سبب مكتوب بالعربي/);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('استثناء من غير سبب عربي = غير متوقع، والهجرة نفسها تفضل drift', () => {
    const dir = withMigration('20261210190000');
    const broken = { ...EXCEPTION, reason_ar: '   ' };
    const result = compareState(BASE, BASE, { not_applied_on_purpose: [broken] }, dir);
    assert.ok(result.unexpected.some(row => /exception\|20261210190000/.test(row.id)));
    assert.ok(result.unexpected.some(row => /ledger\|20261210190000/.test(row.id)));
    assert.deepStrictEqual(result.notApplied, []);
    fs.rmSync(dir, { recursive: true, force: true });
});

test('استثناء من غير تاريخ قرار أو بتاريخ مش صحيح = غير متوقع', () => {
    const dir = withMigration('20261210190000');
    for (const decided_on of ['', '14/12/2026', 'ديسمبر']) {
        const result = compareState(BASE, BASE, { not_applied_on_purpose: [{ ...EXCEPTION, decided_on }] }, dir);
        assert.ok(result.unexpected.some(row => /exception\|/.test(row.id)), decided_on);
    }
    fs.rmSync(dir, { recursive: true, force: true });
});

test('الاستثناء الحقيقي في ops/production-expectations.json مكتمل وواضح', () => {
    const doc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'ops/production-expectations.json'), 'utf8'));
    const list = doc.not_applied_on_purpose;
    assert.ok(Array.isArray(list) && list.length === 1);
    for (const entry of list) {
        assert.match(entry.version, /^\d{14}$/);
        assert.match(entry.reason_ar, /MFA/);
        assert.match(entry.reason_en, /MFA/);
        assert.match(entry.decided_on, /^\d{4}-\d{2}-\d{2}$/);
        assert.match(entry.reason_ar, /مش مطبقة على الإنتاج عن قصد/);
    }
    assert.strictEqual(list[0].version, '20261211210000');
    assert.strictEqual(list[0].decided_on, '2026-12-14');
});

test('الـworkflow بينقل الاستثناءات للتقرير، ومابيخبّيهاش', () => {
    const workflow = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'production-state-after-merge.yml'), 'utf8');
    assert.match(workflow, /not_applied_on_purpose: \(\$doc\.not_applied_on_purpose \/\/ \[\]\)/);
});

test('after-only: مفيش «قبل»، الفحوص اللي ملهاش لازمة بيه بتشتغل والنتيجة بتتوصف جزئي', () => {
    const migrationsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mig-'));
    fs.writeFileSync(path.join(migrationsDir, '20261210170000_a.sql'), '-- a');
    fs.writeFileSync(path.join(migrationsDir, '20261210180000_b.sql'), '-- b');
    const result = compareState('', BASE, {}, migrationsDir, { afterOnly: true });
    assert.strictEqual(result.afterOnly, true);
    assert.deepStrictEqual(result.unexpected.map(row => row.id), ['ledger|20261210180000']);
    const bad = BASE.replace('invariant|work_notifications_without_path|0', 'invariant|work_notifications_without_path|3');
    assert.ok(compareState('', bad, {}, undefined, { afterOnly: true }).unexpected.length >= 1);
});

test('القيم القديمة والجديدة والعدّاد مابيتطبعوش في أي سبب فرق', () => {
    const before = BASE;
    const after = BASE.replace('digest|income|aaa', 'digest|income|SECRETVAL9').replace('count|residents|22', 'count|residents|987654').replace('invariant|work_notifications_without_path|0', 'invariant|work_notifications_without_path|424242');
    const text = JSON.stringify(compareState(before, after, {}, undefined));
    assert.doesNotMatch(text, /SECRETVAL9|987654|424242|aaa|\|22/);
});

test('الريبو عام: مفيش workflow بيرفع artifact بحالة الإنتاج، ومفيش cat لقيم في اللوج', () => {
    const dir = path.join(__dirname, '..', '.github', 'workflows');
    for (const name of ['production-state-after-merge.yml', 'migration-backup-gate.yml']) {
        const text = fs.readFileSync(path.join(dir, name), 'utf8');
        assert.doesNotMatch(text, /upload-artifact/, name);
        assert.doesNotMatch(text, /ops-production-state\.sql[^\n]*before/, name);
    }
    const after = fs.readFileSync(path.join(dir, 'production-state-after-merge.yml'), 'utf8');
    assert.doesNotMatch(after, /cat \/tmp\/(after|before|expectations)/);
});

test('فشل قراية الإنتاج ما بيطبعش رسالة الخطأ الخام، والفحص مابيعدّيش على ملف فاضي', () => {
    const text = fs.readFileSync(path.join(__dirname, '..', '.github', 'workflows', 'production-state-after-merge.yml'), 'utf8');
    assert.match(text, /ops-production-state\.sql > \/tmp\/after\.txt 2>\/dev\/null/);
    assert.match(text, /test -s \/tmp\/after\.txt/);
    assert.doesNotMatch(text, /set -x|xtrace/);
});
