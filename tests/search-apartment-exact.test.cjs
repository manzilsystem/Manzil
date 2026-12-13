'use strict';

// البحث العام: «7» لازم يجيب شقة 7 بس، مش 17 و27.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ds = fs.readFileSync(path.join(__dirname, '..', 'js', 'ds.js'), 'utf8');

test('فيه مطابقة كاملة لرقم الشقة بدل substring', () => {
    assert.match(ds, /function apartmentNumberMatches\(query, apartmentNumber\)/);
    assert.match(ds, /if \(!\/\^\\d\+\$\/\.test\(String\(query\)\)\) return false;/);
    assert.match(ds, /return String\(apartmentNumber == null \? '' : apartmentNumber\)\.trim\(\) === String\(query\);/);
});

test('فلتر الشقق: رقم صافي = مطابقة كاملة، والموبايل مش أقل من ٤ أرقام', () => {
    const block = ds.slice(ds.indexOf('const residents = (appData.residents || [])'), ds.indexOf('if (residents.length)'));
    assert.match(block, /if \(\/\^\\d\+\$\/\.test\(q\)\) \{/);
    assert.match(block, /apartmentNumberMatches\(q, person\.apartmentNumber\)/);
    assert.match(block, /phoneMatchesQuery\(q, person\.phone\)/);
    assert.match(ds, /function phoneMatchesQuery\(query, phone\) \{[\s\S]*?digits\.length < 4/);
});

test('البحث النصي لسه جزئي زي ما هو', () => {
    const block = ds.slice(ds.indexOf('const residents = (appData.residents || [])'), ds.indexOf('if (residents.length)'));
    assert.match(block, /return normalize\(\[person\.name, 'شقه ' \+ String\(person\.apartmentNumber \|\| ''\), person\.phone\]\.join\(' '\)\)\.includes\(q\);/);
});
