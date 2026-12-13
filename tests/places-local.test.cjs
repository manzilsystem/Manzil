'use strict';

const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const fs = require('node:fs');

const root = path.join(__dirname, '..');
const placesSource = fs.readFileSync(path.join(root, 'js', 'places-local.js'), 'utf8');
const dataSource = fs.readFileSync(path.join(root, 'js', 'places-data.js'), 'utf8');
const indexSource = fs.readFileSync(path.join(root, 'js', 'places', 'index.js'), 'utf8');

// البرج: برج الهدي، شارع صادق، ميت غمر
const BUILDING = { latitude: 30.71524, longitude: 31.2592 };

function loadPlaces(regionFiles = []) {
    const sandbox = { module: { exports: {} }, window: null, console };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(dataSource, sandbox);
    vm.runInContext(indexSource, sandbox);
    for (const file of regionFiles) vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), sandbox);
    vm.runInContext(placesSource, sandbox);
    return { api: sandbox.module.exports, data: sandbox.MANZIL_PLACES, index: sandbox.MANZIL_PLACES_INDEX };
}

/** نسخة من غير ملف الشوارع — بتحاكي لحظة ما الشاشة بترسم قبل ما js/places-data.js يوصل. */
function loadPlacesEmpty() {
    const sandbox = { module: { exports: {} }, window: null, console };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(indexSource, sandbox);
    vm.runInContext(placesSource, sandbox);
    return { api: sandbox.module.exports };
}

const loaded = loadPlaces();
const places = loaded.api;

test('دليل الأماكن محمّل وفيه أماكن ميت غمر', () => {
    assert.ok(places.MANZIL_PLACE_TERMS.length > 10);
    const count = loaded.data.places.length;
    assert.ok(count > 500, `أماكن قليلة: ${count}`);
    assert.ok(loaded.data.streets.length > 50, 'مفيش شوارع للخريطة المصغّرة');
});

test('إحداثيات البرج جوه تغطية الدليل، والقاهرة بره لحد ما منطقتها تتحمّل', () => {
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

test('حالة الخريطة: جاهزة عند البرج، بعيدة عند القاهرة، ومفيش بيانات = بتتحمّل', () => {
    assert.equal(places.manzilMiniMapStatus(BUILDING.latitude, BUILDING.longitude), 'ready');
    assert.equal(places.manzilMiniMapStatus(30.9, 31.4), 'out-of-range');
    assert.equal(places.manzilMiniMapStatus(Number.NaN, 31.2592), 'invalid');
    const empty = loadPlacesEmpty();
    assert.equal(empty.api.manzilMiniMapStatus(BUILDING.latitude, BUILDING.longitude), 'loading');
    assert.equal(empty.api.manzilMiniMapSvg(BUILDING.latitude, BUILDING.longitude), '');
});

// ---- دليل Foursquare لمصر (js/places) ----

test('فهرس مناطق Foursquare: ميت غمر موجودة، وكل ملف مذكور على القرص', () => {
    assert.ok(loaded.index && Array.isArray(loaded.index.regions), 'مفيش فهرس');
    assert.ok(loaded.index.regions.length > 20, `مناطق قليلة: ${loaded.index.regions.length}`);
    const cities = new Set(loaded.index.regions.map(region => region[1]));
    assert.ok(cities.has('mit-ghamr'), 'ميت غمر مش في الفهرس');
    for (const city of ['cairo', 'alexandria', 'mansoura', 'tanta', 'luxor', 'aswan', 'hurghada']) {
        assert.ok(cities.has(city), `مدينة ناقصة: ${city}`);
    }
    let total = 0;
    for (const region of loaded.index.regions) {
        const [id, , bbox, count] = region;
        assert.ok(Array.isArray(bbox) && bbox.length === 4, `مربع غلط: ${id}`);
        assert.ok(count > 0 && count <= 4000, `${id}: ${count} مكان في ملف واحد`);
        assert.ok(fs.existsSync(path.join(root, 'js', 'places', `${id}.js`)), `ملف ناقص: ${id}`);
        total += count;
    }
    assert.ok(total > 100000, `إجمالي الأماكن قليل: ${total}`);
});

test('منطقة القاهرة: تحميلها بيغطي وسط البلد ويرجّع صيدلية حقيقية بمسافة', () => {
    const downtown = { latitude: 30.0444, longitude: 31.2357 };
    const region = loaded.index.regions.find(([, , bbox]) =>
        downtown.latitude >= bbox[0] && downtown.latitude <= bbox[2] && downtown.longitude >= bbox[1] && downtown.longitude <= bbox[3]);
    assert.ok(region, 'مفيش منطقة بتغطي وسط البلد');
    const withRegion = loadPlaces([`js/places/${region[0]}.js`]);
    assert.equal(withRegion.api.manzilPlacesCoverage(downtown.latitude, downtown.longitude), true);
    const pharmacies = withRegion.api.manzilNearestPlaces('فين أقرب صيدلية؟', downtown.latitude, downtown.longitude);
    assert.ok(pharmacies.length >= 1, 'مفيش صيدليات في وسط البلد');
    assert.ok(pharmacies[0].distanceKm < 6, `بعيدة: ${pharmacies[0].distanceKm}`);
    assert.ok(pharmacies.every((place, i) => i === 0 || place.distanceKm >= pharmacies[i - 1].distanceKm), 'الترتيب مش بالمسافة');
    assert.ok(pharmacies.every(place => place.name && place.name.trim()), 'اسم فاضي');
});

test('ميت غمر: Foursquare وOverture مع بعض من غير تكرار', () => {
    const mit = loaded.index.regions.filter(region => region[1] === 'mit-ghamr').map(region => `js/places/${region[0]}.js`);
    const withRegion = loadPlaces(mit);
    for (const term of ['فين أقرب صيدلية؟', 'فين أقرب سوبر ماركت؟', 'مطعم', 'كافيه', 'بنزين', 'بنك', 'مستشفى']) {
        const result = withRegion.api.manzilNearestPlaces(term, BUILDING.latitude, BUILDING.longitude);
        assert.ok(result.length >= 1, `مفيش نتيجة لـ${term}`);
        const names = result.map(place => `${place.name}@${place.latitude.toFixed(3)},${place.longitude.toFixed(3)}`);
        assert.equal(new Set(names).size, names.length, `${term}: نتايج مكررة`);
    }
    const pharmacies = withRegion.api.manzilNearestPlaces('صيدلية', BUILDING.latitude, BUILDING.longitude);
    assert.ok(pharmacies.some(place => place.source === 'overture'), 'دليل Overture المحلي مش داخل في البحث');
    assert.ok(pharmacies[0].distanceKm < 1, `أقرب صيدلية بعيدة: ${pharmacies[0].distanceKm}`);
});

test('بره تغطية المصدرين برضه بنرجع فاضي (بعدها Overpass)', () => {
    const far = loaded.index.regions.length ? { latitude: 22.0, longitude: 25.0 } : { latitude: 0, longitude: 0 };
    assert.equal(places.manzilNearestPlaces('صيدلية', far.latitude, far.longitude).length, 0);
});

test('مناطق قريبة من نقطة: بيرجع بس اللي مش متحمّل', () => {
    const near = places.manzilPlacesRegionsNear(BUILDING.latitude, BUILDING.longitude, 6);
    assert.ok(near.some(region => region.city === 'mit-ghamr'), 'منطقة ميت غمر مش مرشحة للتحميل');
    assert.ok(near.every(region => Array.isArray(region.bbox)), 'منطقة بدون مربع');
});

test('التغطية المحلية لوحدها مش كفاية: لازم منطقة Foursquare كمان تتحمّل', async () => {
    const sandbox = { module: { exports: {} }, console, setTimeout };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    const requested = [];
    sandbox.document = {
        createElement: () => ({
            async: false,
            onload: null,
            onerror: null,
            set src(value) { this._src = value; requested.push(value); },
            get src() { return this._src; }
        }),
        head: {
            appendChild(element) {
                const url = String(element._src || '').split('?')[0];
                try {
                    vm.runInContext(fs.readFileSync(path.join(root, url), 'utf8'), sandbox);
                } catch (error) {
                    if (element.onerror) element.onerror(error);
                    return;
                }
                if (element.onload) element.onload();
            }
        }
    };
    vm.createContext(sandbox);
    vm.runInContext(dataSource, sandbox);
    vm.runInContext(indexSource, sandbox);
    vm.runInContext(placesSource, sandbox);
    const api = sandbox.module.exports;
    // دليل Overture بيغطي البرج، بس منطقة Foursquare لسه مش محمّلة
    assert.equal(api.manzilPlacesCoverage(BUILDING.latitude, BUILDING.longitude), true);
    assert.equal(api.manzilPlacesRegionLoaded(BUILDING.latitude, BUILDING.longitude), false);
    assert.equal(await api.manzilPlacesEnsureCoverage(BUILDING.latitude, BUILDING.longitude, { timeoutMs: 200 }), true);
    assert.ok(requested.length >= 1, 'مفيش ملف منطقة اتحمّل');
    assert.equal(api.manzilPlacesRegionLoaded(BUILDING.latitude, BUILDING.longitude), true);
    const merged = api.manzilNearestPlaces('فين أقرب مستشفى؟', BUILDING.latitude, BUILDING.longitude);
    assert.ok(merged.some(place => place.source === 'foursquare'), 'Foursquare مش داخل في النتايج بعد التحميل');
});
