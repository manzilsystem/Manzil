'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');

const root = path.join(__dirname, '..');
const placesSource = fs.readFileSync(path.join(root, 'js', 'places-local.js'), 'utf8');
const dataSource = fs.readFileSync(path.join(root, 'js', 'places-data.js'), 'utf8');

// البرج: برج الهدي، شارع صادق، ميت غمر
const BUILDING = { latitude: 30.71524, longitude: 31.2592 };

function loadPlaces() {
    const sandbox = { module: { exports: {} }, window: null, console };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(dataSource, sandbox);
    vm.runInContext(placesSource, sandbox);
    return { api: sandbox.module.exports, data: sandbox.MANZIL_PLACES };
}

const loaded = loadPlaces();
const places = loaded.api;

test('دليل الأماكن محمّل وفيه أماكن ميت غمر', () => {
    assert.ok(places.MANZIL_PLACE_TERMS.length > 10);
    const count = loaded.data.places.length;
    assert.ok(count > 500, `أماكن قليلة: ${count}`);
    assert.ok(loaded.data.streets.length > 50, 'مفيش شوارع للخريطة المصغّرة');
});

test('إحداثيات البرج جوه تغطية الدليل، والقاهرة بره', () => {
    assert.equal(places.manzilPlacesCoverage(BUILDING.latitude, BUILDING.longitude), true);
    assert.equal(places.manzilPlacesCoverage(30.0444, 31.2357), false);
    assert.equal(places.manzilPlacesCoverage(null, undefined), false);
});

test('أقرب صيدلية: اسم حقيقي ومسافة أقل من كيلومتر', () => {
    const result = places.manzilNearestPlaces('فين أقرب صيدلية؟', BUILDING.latitude, BUILDING.longitude);
    assert.ok(result.length >= 1, 'مفيش صيدليات');
    assert.ok(result[0].distanceKm < 1, `أبعد من المتوقع: ${result[0].distanceKm}`);
    assert.ok(/صيدل|pharmacy/i.test(result[0].name), `اسم غريب: ${result[0].name}`);
    assert.ok(result.every((place, index) => index === 0 || place.distanceKm >= result[index - 1].distanceKm), 'الترتيب مش بالمسافة');
});

test('أقرب سوبر ماركت: أسماء سوبر ماركت حقيقية مش مصانع', () => {
    const result = places.manzilNearestPlaces('فين أقرب سوبر ماركت؟', BUILDING.latitude, BUILDING.longitude);
    assert.ok(result.length >= 1, 'مفيش سوبر ماركت');
    assert.ok(result.every(place => place.distanceKm < 2), 'أبعد من كيلومترين');
    assert.ok(/ماركت|سوبر|بقال|أسواق|اسواق|market/i.test(result[0].name), `اسم غريب: ${result[0].name}`);
});

test('«صيدليه» و«صيدلية» بيدّوا نفس النتيجة', () => {
    const a = places.manzilNearestPlaces('صيدليه', BUILDING.latitude, BUILDING.longitude);
    const b = places.manzilNearestPlaces('صيدلية', BUILDING.latitude, BUILDING.longitude);
    assert.deepEqual(a.map(x => x.name), b.map(x => x.name));
});

test('المطاعم والكافيهات والمخابز ليها نتايج من الدليل', () => {
    for (const term of ['مطعم', 'كافيه', 'مخبز', 'مستشفى', 'بنزين', 'بنك']) {
        const result = places.manzilNearestPlaces(term, BUILDING.latitude, BUILDING.longitude);
        assert.ok(result.length >= 1, `مفيش نتيجة لـ${term}`);
        assert.ok(result[0].distanceKm < 6, `${term}: ${result[0].distanceKm} كم`);
    }
});

test('بره تغطية الدليل بنرجع فاضي (بعدها Overpass)', () => {
    assert.equal(places.manzilNearestPlaces('صيدلية', 30.0444, 31.2357).length, 0);
});

test('قراءة لينك خرائط جوجل بأنواعه', () => {
    const cases = [
        ['https://www.google.com/maps/@30.71524,31.2592,17z', 30.71524, 31.2592],
        ['https://maps.google.com/?q=30.71524,31.2592', 30.71524, 31.2592],
        ['https://www.google.com/maps/place/Burj/@30.7152,31.2592,17z/data=!3m1!4b1!4m5!3m4!1s0x0:0x0!8m2!3d30.71524!4d31.2592', 30.71524, 31.2592],
        ['https://www.google.com/maps/search/?api=1&query=30.71524,31.2592', 30.71524, 31.2592],
        ['30.71524, 31.2592', 30.71524, 31.2592],
        ['الإحداثيات ٣٠.٧١٥٢٤، ٣١.٢٥٩٢', 30.71524, 31.2592]
    ];
    for (const [input, lat, lon] of cases) {
        const parsed = places.manzilParseMapLocation(input);
        assert.ok(parsed, `مقدرتش أقرأ: ${input}`);
        assert.ok(Math.abs(parsed.latitude - lat) < 1e-4, `${input} → ${parsed.latitude}`);
        assert.ok(Math.abs(parsed.longitude - lon) < 1e-4, `${input} → ${parsed.longitude}`);
    }
});

test('اللينك المختصر والنص الفاضي بيرجعوا null (رسالة واضحة للمدير)', () => {
    assert.equal(places.manzilParseMapLocation('https://maps.app.goo.gl/abc123'), null);
    assert.equal(places.manzilParseMapLocation('شارع صادق ميت غمر'), null);
    assert.equal(places.manzilParseMapLocation(''), null);
    assert.equal(places.manzilParseMapLocation(null), null);
    assert.equal(places.manzilParseMapLocation('999,999'), null);
});

test('تنسيق الإحداثيات للخانة', () => {
    assert.equal(places.manzilFormatCoordinates(30.71524, 31.2592), '30.71524, 31.2592');
    assert.equal(places.manzilFormatCoordinates(null, 1), '');
});

test('الخريطة المصغّرة SVG: بتترسم عند البرج وبترجع فاضي بعيد', () => {
    const svg = places.manzilMiniMapSvg(BUILDING.latitude, BUILDING.longitude);
    assert.ok(svg.startsWith('<svg'), 'مفيش SVG');
    assert.ok(svg.includes('polyline'), 'مفيش شوارع');
    assert.ok(svg.length < 120000, `SVG كبير: ${svg.length}`);
    assert.equal(places.manzilMiniMapSvg(30.9, 31.4), '');
});
