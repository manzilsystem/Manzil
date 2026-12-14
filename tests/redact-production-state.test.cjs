'use strict';
// اللقطة المحفوظة في ريبو عام لازم تفضل بتقارن صح من غير ما تحمل أعداد ولا بصمات ولا ledger خام.

const test = require('node:test');
const assert = require('node:assert');
const { redactState } = require('../scripts/redact-production-state.cjs');
const { compareState } = require('../scripts/check-production-state.cjs');

const KEY = 'test-key-not-a-secret';
const RAW = [
    'object|private.helper', 'trigger|t_one', 'ledger|20261210170000',
    'count|residents|22', 'digest|income|aaa', 'invariant|none|0',
].join('\n');

test('الأعداد والبصمات والـledger بتتبدل ببصمة HMAC، وغيرها زي ما هو', () => {
    const out = redactState(RAW, KEY);
    assert.doesNotMatch(out, /\|22(\||$)|\|aaa|20261210170000/);
    assert.match(out, /^object\|private\.helper$/m);
    assert.match(out, /^invariant\|none\|0$/m);
    assert.match(out, /^count\|residents\|h:[0-9a-f]{24}$/m);
});

test('نفس المدخل ونفس المفتاح = نفس الناتج، ومفتاح تاني = ناتج تاني، والتكرار ما بيغيّرش حاجة', () => {
    assert.strictEqual(redactState(RAW, KEY), redactState(RAW, KEY));
    assert.notStrictEqual(redactState(RAW, KEY), redactState(RAW, 'other'));
    assert.strictEqual(redactState(redactState(RAW, KEY), KEY), redactState(RAW, KEY));
});

test('مفيش مفتاح = فشل صريح مش لقطة خام', () => {
    assert.throws(() => redactState(RAW, ''), /STATE_REDACTION_KEY/);
});

test('المقارنة على اللقطة المبصومة بتدي نفس الحكم: تغيّر بصمة غير متوقع، وملف هجرة من غير ledger غير متوقع', () => {
    process.env.STATE_REDACTION_KEY = KEY;
    try {
        const before = redactState(RAW, KEY);
        assert.strictEqual(compareState(before, before, {}, undefined).unexpected.length, 0);
        const changed = redactState(RAW.replace('digest|income|aaa', 'digest|income|zzz'), KEY);
        const result = compareState(before, changed, {}, undefined);
        assert.ok(result.unexpected.some(row => row.id === 'digest|income'));
        assert.doesNotMatch(JSON.stringify(result), /zzz|aaa/);
        const mayChange = compareState(before, changed, { digest_may_change: ['income'] }, undefined);
        assert.strictEqual(mayChange.unexpected.length, 0);
        const noLedger = redactState(RAW.replace('ledger|20261210170000', ''), KEY);
        assert.ok(compareState(before, noLedger, {}, undefined).unexpected.some(row => row.id.startsWith('ledger|')));
    } finally {
        delete process.env.STATE_REDACTION_KEY;
    }
});
