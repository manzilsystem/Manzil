// ملف مؤقت لإثبات إن بوابة النشر بتوقف النشر لما check يفشل. بيتشال بعد التجربة.
const test = require('node:test');
const assert = require('node:assert');

test('gate proof: this test is meant to fail', () => {
    assert.strictEqual(1, 2, 'فشل متعمد لإثبات إن بوابة النشر بتمنع النشر');
});
