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
