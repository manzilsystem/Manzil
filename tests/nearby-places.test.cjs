const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const assistant = read('js/assistant.js');
const groq = read('js/assistant-groq.js');
const fn = read('supabase/functions/assistant-groq/index.ts');

test('الأماكن الحقيقية: الدليل المحلي الأول، وبعده nearby، وجملة واضحة لما مفيش مكان', () => {
    const bridge = groq.match(/globalThis\.assistantPlacesAnswer = async function[\s\S]*?\n        \};/);
    assert.ok(bridge, 'assistantPlacesAnswer must stay in js/assistant-groq.js');
    assert.match(bridge[0], /action: 'nearby'/, 'بيطلب الإجراء nearby من الدالة');
    assert.match(bridge[0], /if \(!data \|\| data\.error !== 'no_places'\) return null/, 'فشل الخدمة نفسها = fallback صامت');
    assert.match(bridge[0], /manzilNearestPlaces\(term, latitude, longitude\)/, 'الدليل المحلي بيتسأل قبل الشبكة');
    assert.match(bridge[0], /مفيش .* في دليل الأماكن القريب من/, 'مفيش نتيجة = جملة واضحة للمستخدم من غير لوم الخريطة');
    assert.match(bridge[0], /localAnswer\.html/, 'ولينك البحث بيفضل معاها');
    assert.match(bridge[0], /https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=/, 'لينك جوجل مابس على المكان نفسه');
    assert.match(bridge[0], /encodeURIComponent\(coords\)/, 'اللينك بالإحداثيات');
    assert.doesNotMatch(bridge[0], /toast\(/, 'ما بيقولش للمستخدم إن فيه خطأ');
});

test('الأماكن الحقيقية: الرد المحلي (لينك البحث) بيفضل لو الجسر ما رجّعش حاجة', () => {
    assert.match(assistant, /assistantGlobalFunction\('assistantPlacesAnswer'\)/);
    const block = assistant.match(/if \(localAnswer && localAnswer\.id === 'places' && typeof placesAnswer === 'function'\)[\s\S]*?\n    \}/);
    assert.ok(block, 'places dispatch block must exist');
    assert.match(block[0], /if \(!remote \|\| typeof remote\.html !== 'string'/, 'مفيش استبدال لو الجسر رجع فاضي');
    assert.match(assistant, /placeTerm: term,\n        placeArea: area,/, 'الرد المحلي شايل الكلمة والمنطقة للبحث');
});

test('سؤال قبل تحميل بيانات المبنى: بنستنى الإحداثيات ونقول «لحظة» بدل موقع افتراضي', () => {
    const bridge = groq.match(/globalThis\.assistantPlacesAnswer = async function[\s\S]*?\n        \};/);
    assert.ok(bridge, 'assistantPlacesAnswer must stay in js/assistant-groq.js');
    assert.match(groq, /async function assistantWaitForBuildingLocation\(timeoutMs = 4000\)/, 'دالة انتظار الحالة');
    assert.match(bridge[0], /await assistantWaitForBuildingLocation\(\)/, 'الجسر بيستنى الإحداثيات');
    assert.match(bridge[0], /لحظة، بجيب موقع البرج/, 'لسه مش متاحة = «لحظة» مش مكان غلط');
    const guardIndex = bridge[0].indexOf('لحظة، بجيب موقع البرج');
    const fetchIndex = bridge[0].indexOf("action: 'nearby'");
    assert.ok(guardIndex > 0 && fetchIndex > guardIndex, 'الحماية قبل أي طلب شبكة');
    assert.doesNotMatch(bridge[0], /assistantPlaceArea\(\)[\s\S]*القاهرة/, 'مفيش رجوع لموقع افتراضي');
});

test('دليل Overture بيتحمّل عند الحاجة بس، مش مع الصفحة', () => {
    const { readShell } = require('./helpers/shell.cjs');
    const template = readShell();
    assert.ok(template.indexOf('js/places-local.js') > 0, 'سكربت البحث لسه مع الصفحة');
    assert.strictEqual(template.indexOf('js/places-data.js'), -1, 'الملف الكبير مش في وسوم الصفحة');
    assert.match(read('js/places-local.js'), /script\.src = 'js\/places-data\.js'/, 'التحميل بيتم من places-local');
    assert.match(read('js/assistant-groq.js'), /await manzilPlacesLoadLocalData\(\)/, 'المساعد بينتظر البيانات قبل القراءة');
    assert.match(read('js/places-data.js'), /window\.MANZIL_PLACES = \{/);
});

test('الدالة بتستخدم OpenStreetMap المجاني: Nominatim للإحداثيات وOverpass للأماكن، بكاش ووقت حد', () => {
    assert.match(fn, /https:\/\/nominatim\.openstreetmap\.org\/search/);
    assert.match(fn, /overpass-api\.de\/api\/interpreter/);
    assert.match(fn, /PLACES_CACHE_TTL_MS = 60 \* 60 \* 1000/, 'كاش ساعة للنتائج');
    assert.match(fn, /GEOCODE_CACHE_TTL_MS = 24 \* 60 \* 60 \* 1000/, 'كاش يوم للإحداثيات');
    assert.match(fn, /PLACES_TIMEOUT_MS = 8000/, 'وقت حد قصير');
    assert.match(fn, /PLACES_MAX_RESULTS = 3/);
    assert.match(fn, /AbortSignal\.timeout\(PLACES_TIMEOUT_MS\)/);
    assert.match(fn, /if \(body\?\.action === 'nearby'\) return nearbyAnswer\(body\)/);
    assert.match(fn, /if \(body\?\.action === 'geocode'\) return geocodeAnswer\(body\)/);
    assert.match(fn, /PLACES_RADIUS_STEPS = \[5000, 10000, 20000\]/, 'النطاق بيوسّع ٥ ثم ١٠ ثم ٢٠ كم');
    assert.match(fn, /return json\(200, \{ error: 'no_places', radiusMeters:/, 'فاضي في كل النطاقات = error بالنطاق الأكبر');
    const nearbyBlock = fn.slice(fn.indexOf('const NOMINATIM_SEARCH_URL'), fn.indexOf('async function geocodeAnswer'));
    assert.ok(nearbyBlock.length > 500, 'block found');
    assert.doesNotMatch(nearbyBlock, /api[_-]?key|token/i, 'مفيش أي مفتاح أو حساب في مسار الأماكن');
});

test('إحداثيات البرج بتتحفظ مع الإعدادات وبتتحمّل مع البرج', () => {
    assert.match(read('js/state.js'), /buildingCity:'', buildingLatitude:null, buildingLongitude:null,/);
    const supabase = read('js/supabase.js');
    assert.ok(supabase.includes('manager_phone,city,latitude,longitude,default_subscription'));
    assert.match(supabase, /latitude: Number\.isFinite\(Number\(state\.buildingLatitude\)\)/);
    assert.match(supabase, /buildingLatitude: Number\.isFinite\(Number\(building\.latitude\)\)/);
    const settings = read('js/settings.js');
    assert.match(settings, /assistantGeocodeCity/);
    assert.match(settings, /state\.buildingLatitude = coords && Number\.isFinite/);
    const migration = read('supabase/migrations/20261207200000_buildings_coordinates.sql');
    assert.match(migration, /add column if not exists latitude double precision/);
    assert.match(migration, /add column if not exists longitude double precision/);
    assert.match(migration, /'city', 'latitude', 'longitude'/, 'المفتاحين في قائمة المفاتيح المسموحة');
    assert.match(migration, /latitude = NULLIF\(p_payload#>>'\{building,latitude\}', ''\)::double precision/);
});
