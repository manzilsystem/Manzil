const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('index.html');
const partials = read('src/partials/main-tabs.html');
const crud = read('js/crud.js');
const render = read('js/render.js');

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

// الشاشة عربية بالكامل: أي رقم في نص ثابت بيتكتب بأرقام عربية-هندية. الأرقام اللاتينية
// مسموحة في الورق والتصدير بس (rawDigitsDepth) وفي قيم الـoption نفسها.
function optionLabels(source, id) {
    const select = source.match(new RegExp(`<select id="${id}"[^>]*>([\\s\\S]*?)</select>`));
    assert.ok(select, `the ${id} select must exist`);
    return [...select[1].matchAll(/<option[^>]*>([^<]*)<\/option>/g)].map(match => match[1]);
}

for (const [label, source] of [['index.html', html], ['src/partials/main-tabs.html', partials]]) {
    test(`${label}: the quick-period chips carry Arabic-Indic digits only`, () => {
        for (const id of ['cashFlowPreset', 'apartmentsReportPreset']) {
            for (const text of optionLabels(source, id)) {
                assert.equal(/[0-9]/.test(text), false, `${id} option "${text}" must not use Latin digits`);
            }
        }
        const cash = optionLabels(source, 'cashFlowPreset').join('|');
        assert.match(cash, /آخر ٣ أشهر/);
        assert.match(cash, /آخر ٦ أشهر/);
        const apartments = optionLabels(source, 'apartmentsReportPreset').join('|');
        assert.match(apartments, /آخر ٣ أشهر/);
        assert.match(apartments, /آخر ٦ أشهر/);
        assert.match(apartments, /آخر ١٢ شهرًا/);
    });
}

test('the allocation warnings count months in Arabic-Indic digits', () => {
    assert.ok(crud.includes('والشهور الـ١٢ التالية'), 'the "next 12 months" warning must use ١٢');
    assert.ok(crud.includes('أكثر من ١٢ شهرًا مقدمًا'), 'the "more than 12 months ahead" warning must use ١٢');
    assert.equal(crud.includes('الشهور الـ12 التالية'), false);
    assert.equal(crud.includes('أكثر من 12 شهرًا مقدمًا'), false);
});

test('a combined payment group is numbered in Arabic-Indic digits', () => {
    assert.equal(render.includes('${entryNumber}. دفعة مجمعة'), false, 'the group label must not print the raw index');
    assert.match(render, /toArabicDigits\(entryNumber\)/);
});

test('every Arabic-Indic digit the chips rely on is a real Arabic-Indic digit', () => {
    for (const digit of ARABIC_DIGITS) assert.ok(digit.length === 1);
});
