'use strict';

// عنوان «حركة الصناديق الشهرية» على الموبايل: لازم يبان كامل في سطر واحد.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');

test('عنوان حركة الصناديق بيصغر وبيفضل سطر واحد على ≤430', () => {
    const block = css.match(/@media \(max-width: 430px\) \{[\s\S]*?\n\}/g) || [];
    const rule = block.find(chunk => chunk.includes('.cashbox-card-title'));
    assert.ok(rule, 'مفيش قاعدة للموبايل');
    assert.match(rule, /\.cashbox-card-title \{ font-size: var\(--font-85\); white-space: nowrap; \}/);
});

test('القاعدة الأساسية للعنوان لسه زي ما هي على الشاشات الكبيرة', () => {
    assert.match(css, /\.cashbox-card-title \{ font-size: var\(--font-90\); font-weight: var\(--weight-800\); line-height: var\(--leading-140\); \}/);
});
