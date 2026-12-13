'use strict';

// البحث العام: «7» يجيب إيصالات شقة 7 بس، مش إيصالات 17 و27.
// نفس قاعدة فلتر الشقق اللي في #1626، مطبقة على مجموعة التحصيلات.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ds = fs.readFileSync(path.join(__dirname, '..', 'js', 'ds.js'), 'utf8');
const receiptsBlock = ds.slice(ds.indexOf('const receipts = (appData.income || [])'), ds.indexOf('const expenses = (appData.expenses || [])'));

test('فلتر الإيصالات بيستخدم مطابقة رقم الشقة الكاملة', () => {
    assert.match(receiptsBlock, /if \(\/\^\\d\+\$\/\.test\(q\)\) \{/);
    assert.match(receiptsBlock, /apartmentNumberMatches\(q, entry\.person\.apartmentNumber\)/);
});

test('فلتر الإيصالات بيستخدم مطابقة الموبايل من ٤ أرقام', () => {
    assert.match(receiptsBlock, /phoneMatchesQuery\(q, entry\.person\.phone\)/);
});

test('الرقم الصافي مابيطابقش رقم الشقة كجزء من نص', () => {
    const numericBranch = receiptsBlock.slice(receiptsBlock.indexOf('if (/^\\d+$/.test(q)) {'), receiptsBlock.indexOf('return normalize([entry.item.month, entry.item.amount, entry.item.notes,\n                        entry.item.id'));
    assert.ok(numericBranch.length > 0, 'numeric branch not found');
    assert.doesNotMatch(numericBranch, /'شقه ' \+ String\(entry\.person\.apartmentNumber/);
    assert.doesNotMatch(numericBranch, /entry\.person && entry\.person\.apartmentNumber\][^)]*\)\.includes\(q\)/);
});

test('البحث النصي لسه جزئي زي ما هو', () => {
    assert.match(receiptsBlock, /return normalize\(\[entry\.item\.month, entry\.item\.amount, entry\.item\.notes,[\s\S]*?'شقه ' \+ String\(entry\.person\.apartmentNumber \|\| ''\)[\s\S]*?\)\.includes\(q\);/);
});
