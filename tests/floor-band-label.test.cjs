const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const state = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const render = fs.readFileSync(path.join(root, 'js', 'render.js'), 'utf8');
const crud = fs.readFileSync(path.join(root, 'js', 'crud.js'), 'utf8');

// ليبل الدور بس هو اللي بيتغيّر: القيمة المخزنة (data-floor) والبحث والفلتر بيفضلوا على الرقم.
const source = state.slice(state.indexOf('const AR_FLOOR_ORDINALS'), state.indexOf('function floorBandLabel'));
const body = state.slice(state.indexOf('function floorBandLabel'), state.indexOf('function toLatinDigits'));
const { floorBandLabel } = vm.runInNewContext(
    `${source}\n${body}\n({ floorBandLabel })`,
    { toArabicDigits: value => String(value).replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]) }
);

test('every floor from one to ninety-nine is named in words, and anything else keeps its number', () => {
    assert.equal(floorBandLabel('1'), 'الدور الأول');
    assert.equal(floorBandLabel('2'), 'الدور الثاني');
    assert.equal(floorBandLabel('3'), 'الدور الثالث');
    assert.equal(floorBandLabel('4'), 'الدور الرابع');
    assert.equal(floorBandLabel('7'), 'الدور السابع');
    assert.equal(floorBandLabel('10'), 'الدور العاشر');
    assert.equal(floorBandLabel('11'), 'الدور الحادي عشر');
    assert.equal(floorBandLabel('12'), 'الدور الثاني عشر');
    assert.equal(floorBandLabel('13'), 'الدور الثالث عشر');
    assert.equal(floorBandLabel('19'), 'الدور التاسع عشر');
    assert.equal(floorBandLabel('20'), 'الدور العشرون');
    assert.equal(floorBandLabel('21'), 'الدور الحادي والعشرون');
    assert.equal(floorBandLabel('32'), 'الدور الثاني والثلاثون');
    assert.equal(floorBandLabel('40'), 'الدور الأربعون');
    assert.equal(floorBandLabel('99'), 'الدور التاسع والتسعون');
    assert.equal(floorBandLabel('100'), 'الدور ١٠٠');
});

test('a floor that is not a number keeps whatever the manager stored, and no floor says so', () => {
    assert.equal(floorBandLabel(''), 'بدون دور');
    assert.equal(floorBandLabel('أرضي'), 'الدور أرضي');
    assert.equal(floorBandLabel('2.5'), 'الدور ٢.٥');
});

test('the stored floor value and the search key are untouched by the label', () => {
    // data-floor and the floor filter keep the raw value; only the visible label is named.
    assert.match(render, /data-floor="\$\{esc\(floor\)\}"/);
    assert.match(render, /String\(item\.r\.floor \|\| ''\)\.toLocaleLowerCase\('ar-EG'\)/);
    assert.match(render, /const floorLabel = esc\(floorBandLabel\(floor\)\)/);
});

test('the apartment form names floors the same way, without changing what it stores', () => {
    // Same shared helper as the building map, so the two screens read alike.
    assert.match(crud, /function getFloorLabel\(floorNumber\) \{\s*return floorBandLabel\(floorNumber\);/);
    assert.doesNotMatch(crud, /return 'الدور ' \+ Number\(floorNumber\)/);
});
