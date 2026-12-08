'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const clientSource = fs.readFileSync(path.join(root, 'js', 'assistant-groq.js'), 'utf8');

function load() {
    const sandbox = { module: { exports: {} } };
    vm.runInNewContext(clientSource, sandbox);
    return sandbox.module.exports;
}

// نصوص حقيقية من كارت المحرك (شقة ما دفعتش ديسمبر، والعمارة فيها ١٤٠٠ لسه في فترة السماح).
const UNPAID_CARD = 'اشتراك ديسمبر ٢٠٠ ج.م مدفوع ديسمبر ٠ ج.م المتبقي ديسمبر ٢٠٠ ج.م إجمالي المتأخرات ٠ ج.م شهور متأخرة ٠';
const ARREARS_CARD = 'إجمالي المتأخرات ٠ ج.م شقق عليها متأخرات ٠ متبقي ديسمبر ٢٠٢٦ (لسه في فترة السماح) ١٬٤٠٠ ج.م على ١٠ شقق مفيش حاجة عدّت فترة السماح';
const PAID_CARD = 'اشتراك ديسمبر ٢٠٠ ج.م مدفوع ديسمبر ٢٠٠ ج.م المتبقي ديسمبر ٠ ج.م إجمالي المتأخرات ٠ ج.م';

test('a rewrite that says the unpaid flat paid is rejected', () => {
    const api = load();
    assert.equal(api.assistantGroqRewriteSupported('الاشتراك ٢٠٠ مدفوع، تمام.', UNPAID_CARD), false);
});

test('«الكل سدد» over a card that still owes money is rejected', () => {
    const api = load();
    assert.equal(api.assistantGroqRewriteSupported('مفيش شقق عليها مستحقات، الكل سدد.', ARREARS_CARD), false);
});

test('«مفيش أي متأخرات» over a card with money still owed is rejected', () => {
    const api = load();
    assert.equal(api.assistantGroqRewriteSupported('تمام يا باشا، مفيش أي متأخرات.', ARREARS_CARD), false);
});

test('«مفيش شقق عليها مستحقات» over a card with money still owed is rejected', () => {
    const api = load();
    assert.equal(api.assistantGroqRewriteSupported('مفيش شقق عليها مستحقات.', ARREARS_CARD), false);
    assert.equal(api.assistantGroqRewriteSupported('مفيش مستحقات على حد.', ARREARS_CARD), false);
});

test('an invented amount is rejected even when the wording is fine', () => {
    const api = load();
    assert.equal(api.assistantGroqRewriteSupported('المتأخرات ٥٬٠٠٠ ج.م على ١٠ شقق.', ARREARS_CARD), false);
});

test('a rewrite that stays inside the card numbers is allowed', () => {
    const api = load();
    assert.equal(api.assistantGroqRewriteSupported(
        'لسه فيه ١٬٤٠٠ ج.م على ١٠ شقق عن ديسمبر ٢٠٢٦، ودي لسه في فترة السماح.', ARREARS_CARD), true);
    assert.equal(api.assistantGroqRewriteSupported(
        'الشقة دفعت ٢٠٠ ج.م، ومفيش عليها متأخرات.', PAID_CARD), true);
});

test('a rewrite with no card to check against is left alone', () => {
    const api = load();
    assert.equal(api.assistantGroqRewriteSupported('أي كلام', ''), true);
    assert.equal(api.assistantGroqRewriteSupported('', UNPAID_CARD), true);
});
