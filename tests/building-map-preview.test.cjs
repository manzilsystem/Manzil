'use strict';

// معاينة موقع المبنى في الإعدادات: الملف js/places-data.js بيتحمّل lazy، فقبل وصوله
// الشاشة كانت بتقول «المكان ده بعيد عن الخريطة» وهو مركز البيانات نفسه.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const settingsSource = read('js/settings.js');
const placesSource = read('js/places-local.js');
const dataSource = read('js/places-data.js');

const BUILDING = { latitude: 30.71524, longitude: 31.2592 };
const BUILDING_LINK = `https://www.google.com/maps/place/برج+الهدي/@${BUILDING.latitude},${BUILDING.longitude},19z`;

const start = settingsSource.indexOf('function settingsEscapeHtml');
const end = settingsSource.indexOf('function useCurrentLocationForBuilding');
assert.ok(start > 0 && end > start, 'مش لاقي دوال المعاينة في js/settings.js');
const previewSource = settingsSource.slice(start, end);

function makePreview(options) {
    const withData = !options || options.withData !== false;
    const input = { value: (options && options.value) || BUILDING_LINK };
    const box = { innerHTML: '' };
    const sandbox = { console, Promise, setTimeout, encodeURIComponent, Number, String };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    sandbox.document = {
        getElementById: id => (id === 'settingsBuildingLocation' ? input : id === 'settingsBuildingLocationPreview' ? box : null)
    };
    vm.createContext(sandbox);
    if (withData) vm.runInContext(dataSource, sandbox);
    vm.runInContext(placesSource, sandbox);
    let resolveLoad = null;
    sandbox.manzilPlacesLoadLocalData = () => new Promise(resolve => { resolveLoad = resolve; });
    vm.runInContext(previewSource, sandbox);
    return {
        sandbox,
        input,
        box,
        render: () => vm.runInContext('renderBuildingLocationPreview()', sandbox),
        finishLoad: ok => {
            if (!sandbox.MANZIL_PLACES) vm.runInContext(dataSource, sandbox);
            resolveLoad(ok !== false);
        },
        pendingLoad: () => typeof resolveLoad === 'function'
    };
}

const settle = () => new Promise(resolve => setTimeout(resolve, 0));

test('قبل وصول ملف الشوارع: بتقول «بجيب خريطة الشوارع» مش «بعيد»', async () => {
    const preview = makePreview({ withData: false });
    preview.render();
    assert.ok(preview.box.innerHTML.includes('بجيب خريطة الشوارع'), preview.box.innerHTML);
    assert.ok(!preview.box.innerHTML.includes('بعيد'), 'الرسالة الغلط لسه بتظهر');
    assert.ok(!preview.box.innerHTML.includes('<svg'), 'رسمت خريطة من غير بيانات');
    assert.ok(preview.pendingLoad(), 'مطلبش تحميل ملف الشوارع');
});

test('أول ما ملف الشوارع يوصل: المعاينة بترسم الخريطة لوحدها', async () => {
    const preview = makePreview({ withData: false });
    preview.render();
    preview.finishLoad(true);
    await settle();
    assert.ok(preview.box.innerHTML.includes('<svg'), 'مرسمتش بعد التحميل');
    assert.ok(preview.box.innerHTML.includes('<polyline'), 'مفيش شوارع في الرسم');
    assert.ok(preview.box.innerHTML.includes(`${BUILDING.latitude}, ${BUILDING.longitude}`), 'الإحداثيات مش ظاهرة');
    assert.ok(!preview.box.innerHTML.includes('بعيد'), preview.box.innerHTML.slice(0, 200));
});

test('لو المدير غيّر الخانة والملف لسه بيحمّل: مفيش رسم بإحداثيات قديمة', async () => {
    const preview = makePreview({ withData: false });
    preview.render();
    preview.input.value = 'https://www.google.com/maps/place/القاهرة/@30.9,31.4,19z';
    preview.finishLoad(true);
    await settle();
    assert.ok(!preview.box.innerHTML.includes('<svg'), 'رسم بإحداثيات قديمة');
});

test('مع البيانات موجودة: رسم فوري من غير انتظار', () => {
    const preview = makePreview({ withData: true });
    preview.render();
    assert.ok(preview.box.innerHTML.includes('<svg'), 'مرسمتش');
    assert.ok(!preview.pendingLoad(), 'طلب تحميل والبيانات موجودة');
});

test('النقطة البعيدة فعلًا: رسالة «بعيد» بس مع البيانات موجودة', () => {
    const preview = makePreview({ withData: true, value: 'https://www.google.com/maps/place/القاهرة/@30.9,31.4,19z' });
    preview.render();
    assert.ok(preview.box.innerHTML.includes('بعيد عن الخريطة'), preview.box.innerHTML);
    assert.ok(!preview.box.innerHTML.includes('<svg'), 'رسمت نقطة بره النطاق');
});
