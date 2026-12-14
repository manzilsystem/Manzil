const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const index = read('index.html');
const template = read('src/index.template.html');
const header = read('src/partials/header.html');
const partial = read('src/partials/ds-search.html');

test('the search partial ships inside the page, not only in the docs preview', () => {
    // البارتشال كان موجود في الريبو بس مش متضمّن في القالب، فالمودال مكانش بيوصل للمستخدم خالص.
    assert.match(template, /@include ds-search\.html/);
    assert.match(index, /id="dsSearchModal"/);
    assert.match(index, /id="dsSearchInput"/);
    assert.match(index, /id="dsSearchResults"/);
    assert.match(partial, /role="dialog"/);
    assert.match(partial, /aria-modal="true"/);
});

test('one visible trigger opens the search and it is wired to the same id', () => {
    assert.match(header, /id="dsSearchTrigger"[^>]*aria-controls="dsSearchModal"/);
    assert.match(header, /id="dsSearchTrigger"[^>]*aria-label="بحث في التطبيق"/);
    assert.match(index, /id="dsSearchTrigger"/);
    // زرار واحد بس: مفيش نسخة تانية في مكان تاني.
    assert.equal((index.match(/id="dsSearchTrigger"/g) || []).length, 1);
});

test('the trigger sits with the header buttons, one shape with them', () => {
    const trigger = header.slice(header.indexOf('id="dsSearchTrigger"') - 120, header.indexOf('id="dsSearchTrigger"') + 320);
    assert.match(trigger, /app-card border p-2\.5 rounded-xl/);
    // جنب زرار الثيم، مش في مكان لوحده.
    assert.ok(header.indexOf('dsSearchTrigger') < header.indexOf('quickThemeBtn'));
});

test('the search never offers a screen the bottom nav would refuse to open', () => {
    const app = read('js/app.js');
    const ds = read('js/ds.js');
    // مصدر واحد للصلاحية: الدالة معرّفة مرة واحدة في app.js، والشريط والبحث بيسألوها.
    assert.equal((app.match(/function canUseManagerScreens\(/g) || []).length, 1);
    assert.match(app, /function switchTab\(tab\) \{\s*\n\s*if \(!canUseManagerScreens\(\)\)/);
    // البحث بيسأل نفس البوّابة قبل ما يبني أي نتيجة، وقبل ما يفتح النافذة.
    assert.match(ds, /function canOpenManagerScreens\(\)[\s\S]{0,240}global\.canUseManagerScreens\(\)/);
    assert.match(ds, /function buildResults\(query(?:, showAll)?\) \{\s*\n\s*\/\/[^\n]*\n\s*if \(!canOpenManagerScreens\(\)\) return \[\];/);
    assert.match(ds, /open: function open\(\) \{\s*\n\s*if \(!canOpenManagerScreens\(\)\) return;/);
    // الزرار نفسه بيتخفي بنفس قاعدة owner-mode اللي بتخفي زرارات الهيدر والشريط، والاختصار محكوم بالبوّابة.
    const css = read('css/style.css');
    const headerRule = css.match(/body\.owner-mode header \.container > div:last-child > button:not\([^)]*\)[^{]*\{[^}]*\}/);
    assert.ok(headerRule, 'owner-mode header button rule not found');
    assert.doesNotMatch(headerRule[0], /dsSearchTrigger/);
    assert.match(ds, /if \(isK && canOpenManagerScreens\(\)\)/);
});

test('the receipt result shows the month name, not the raw month key', () => {
    const ds = read('js/ds.js');
    // الشهر في نتيجة البحث لازم يعدي على monthKeyToLabel زي باقي الشاشات، مش "2026-11".
    assert.match(ds, /function searchMonthLabel\(key\)[\s\S]{0,400}global\.monthKeyToLabel/);
    // اللافتة الجاهزة («نوفمبر 2026») والمفتاح («2026-11») الاتنين لازم يعدّوا على displayMonth.
    assert.match(ds, /typeof global\.displayMonth === 'function' \? global\.displayMonth\(value\)/);
    assert.match(ds, /return arabic\(name\);/);
    assert.match(ds, /return arabic\(raw\);/);
    assert.match(ds, /'تحصيل شهر ' \+ searchMonthLabel\(item\.month\)/);
    assert.doesNotMatch(ds, /'تحصيل شهر ' \+ String\(item\.month \|\| ''\)/);
});
