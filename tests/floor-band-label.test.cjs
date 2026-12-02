const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const render = fs.readFileSync(path.join(root, 'js', 'render.js'), 'utf8');

// ليبل الدور بس هو اللي بيتغيّر: القيمة المخزنة (data-floor) والبحث والفلتر بيفضلوا على الرقم.
const source = render.slice(render.indexOf('const AR_FLOOR_ORDINALS'), render.indexOf('function floorBandLabel'));
const body = render.slice(render.indexOf('function floorBandLabel'), render.indexOf('/**\n * The apartments page is a building map:'));
const { floorBandLabel } = vm.runInNewContext(
    `${source}\n${body}\n({ floorBandLabel })`,
    { toArabicDigits: value => String(value).replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]) }
);

test('floors one to ten are named in order and everything above keeps its number', () => {
    assert.equal(floorBandLabel('1'), 'الدور الأول');
    assert.equal(floorBandLabel('2'), 'الدور الثاني');
    assert.equal(floorBandLabel('3'), 'الدور الثالث');
    assert.equal(floorBandLabel('4'), 'الدور الرابع');
    assert.equal(floorBandLabel('7'), 'الدور السابع');
    assert.equal(floorBandLabel('10'), 'الدور العاشر');
    assert.equal(floorBandLabel('11'), 'الدور ١١');
    assert.equal(floorBandLabel('12'), 'الدور ١٢');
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
