// @ts-check
// دليل أماكن التطبيق — بحث محلي جوه التطبيق، بلا مفتاح وبلا حساب.
//
// مصدرين:
// ١) Foursquare OS Places (Apache-2.0) — دليل مصر: ملف لكل منطقة في js/places/ بيتحمّل عند
//    الحاجة بس (الفهرس js/places/index.js صغير وجاي مع الصفحة). المولّد:
//    scripts/places/build_foursquare_places.py
// ٢) Overture Maps Places (CDLA-Permissive-2.0) + شوارع OpenStreetMap — js/places-data.js،
//    محصور في مربع حوالين ميت غمر، وبيفضل شغال كاحتياطي ومن غير شبكة.
//
// البحث بيجمع المصدرين (Foursquare الأول)، بيشيل التكرار، وبيحسب المسافة من إحداثيات المبنى
// المحفوظة في الإعدادات، فالسؤال «فين أقرب صيدلية؟» بيترد عليه بأسماء حقيقية ومسافات.
// لو المبنى بره تغطية المصدرين، الدوال بترجع فاضي والمحرك بيرجع لـOverpass زي الأول.

/** @typedef {{name:string, category:string, address:string, phone:string, latitude:number, longitude:number, confidence:number, strong?:boolean, distanceKm?:number, source?:string}} ManzilPlace */

const MANZIL_PLACES_MAX_RESULTS = 3;
const MANZIL_PLACES_MAX_KM = 6;
// أقصى انتظار لملف منطقة Foursquare واحد قبل ما نكمّل بالمصدر المحلي التاني.
const MANZIL_PLACES_REGION_TIMEOUT_MS = 4000;

// الكلمة اللي المستخدم بيقولها → تصنيفات Overture + نمط على الاسم العربي.
// الأخص الأول: «سوبر ماركت» قبل «ماركت»، و«عيادة» قبل «مستشفى» مالهاش علاقة.
/** @type {Array<{pattern:RegExp, categories:string[], names?:RegExp, label:string}>} */
const MANZIL_PLACE_TERMS = [
    { pattern: /صيدل|فارماسي|دوا|ادويه|pharmacy/i, categories: ['pharmacy_and_drug_store'], names: /صيدل|فارماس|pharmacy|دروج|drug/i, label: 'صيدلية' },
    { pattern: /مستشف|مستوصف|hospital/i, categories: ['hospital', 'specialized_medical_facility', 'outpatient_care_facility'], label: 'مستشفى' },
    { pattern: /عياد|دكتور|طبيب|دكاتره|clinic|doctor/i, categories: ['health_care', 'dental_clinic', 'specialized_health_care', 'pediatric_clinic', 'medical_service', 'vision_or_eye_care_clinic', 'physical_medicine_and_rehabilitation', 'surgery', 'behavioral_or_mental_health_clinic', 'reproductive_perinatal_and_womens_care'], label: 'عيادة' },
    { pattern: /معمل|تحليل|تحاليل|lab/i, categories: ['diagnostics_imaging_or_lab_service', 'medical_service'], names: /معمل|تحليل|لاب|lab/i, label: 'معمل تحاليل' },
    { pattern: /سوبر ?ماركت|سوبرماركت|ماركت|بقال|جمل|تموين|جمعيه|grocery|supermarket/i, categories: ['food_and_beverage_store', 'discount_store', 'department_store', 'supermarket', 'grocery_store', 'convenience_store'], names: /ماركت|سوبر|بقال|جمل|تموين|اسواق|أسواق|mini ?market|grocery/i, strong: /سوبر ?ماركت|ماركت|بقال|mini ?market|grocery|اسواق|أسواق/i, label: 'سوبر ماركت' },
    { pattern: /جزار|لحوم|لحمه|كوارع/i, categories: [], names: /جزار|لحوم|لحمه|كوارع/i, label: 'جزار' },
    { pattern: /خضار|فاكه|سوق خضار/i, categories: ['farmers_market'], names: /خضار|فاكه|سوق/i, label: 'خضار وفاكهة' },
    { pattern: /فراخ|دواجن|سمك|اسماك|أسماك/i, categories: [], names: /فراخ|دواجن|سمك|أسماك|اسماك/i, label: 'محل' },
    { pattern: /مطعم|اكل|أكل|فاست|برجر|مشوي|مشويات|restaurant|food/i, categories: ['restaurant', 'casual_eatery', 'fast_food_restaurant', 'food_service', 'food_truck_stand', 'food_and_drink'], label: 'مطعم' },
    { pattern: /كافيه|كافي|قهوه|قهوة|قهاوي|cafe|coffee/i, categories: ['cafe', 'coffee_shop', 'smoothie_juice_bar', 'bar'], label: 'كافيه' },
    { pattern: /مخبز|فرن|عيش|حلوان|حلويات|مخبوزات|bakery/i, categories: ['bakery'], names: /مخبز|فرن|عيش|حلوان|حلويات|مخبوزات|زلابيا|bakery/i, label: 'مخبز' },
    { pattern: /عطار|عطاره|عطارة|اعشاب|أعشاب/i, categories: [], names: /عطار|عطاره|عطارة|اعشاب|أعشاب/i, label: 'عطارة' },
    { pattern: /بنزين|وقود|محطه|محطة|بنزينه|بنزينة|fuel|gas/i, categories: ['gas_station', 'fueling_station'], label: 'محطة بنزين' },
    { pattern: /بنك|bank/i, categories: ['bank_or_credit_union'], label: 'بنك' },
    { pattern: /صراف|اتم|atm/i, categories: ['atm', 'bank_or_credit_union'], label: 'صراف آلي' },
    { pattern: /مدرسه|مدرسة|حضانه|حضانة|جامعه|جامعة|school|university/i, categories: ['place_of_learning', 'elementary_school', 'middle_school', 'high_school', 'preschool', 'college_university', 'specialty_school'], names: /مدرسه|مدرسة|ثانويه|ابتدائيه|اعداديه|حضانه|حضانة|جامعه|جامعة|school|college/i, strong: /مدرسه|مدرسة|ثانويه|ابتدائيه|اعداديه|حضانه|حضانة/i, label: 'مدرسة' },
    { pattern: /مسجد|جامع|mosque/i, categories: ['muslim_place_of_worship'], label: 'مسجد' },
    { pattern: /ملابس|هدوم|جزمه|جزمة|فساتين|fashion|clothes/i, categories: ['fashion_and_apparel_store'], label: 'محل ملابس' },
    { pattern: /كهربا|الكترون|إلكترون|موبايل|تليفون|اجهزه|أجهزة|electronics|mobile/i, categories: ['electronics_store'], label: 'محل إلكترونيات' },
    { pattern: /ادوات|أدوات|حدايد|سباك|خشب|دهان|بويه|مواسير|hardware/i, categories: ['hardware_home_and_garden_store'], label: 'محل أدوات' },
    { pattern: /حلاق|كوافير|تجميل|باربر|barber|salon/i, categories: ['personal_care_and_beauty_store', 'personal_or_beauty_service', 'wellness_service'], label: 'كوافير' },
    { pattern: /فندق|hotel/i, categories: ['lodging', 'hotel'], label: 'فندق' },
    { pattern: /مغسله|مغسلة|دراي|laundry/i, categories: ['laundry_service'], label: 'مغسلة' },
    { pattern: /مطبعه|مطبعة|print/i, categories: ['printing_service'], label: 'مطبعة' },
    { pattern: /مول|سوق|mall|market/i, categories: ['shopping_mall', 'farmers_market', 'shopping'], label: 'سوق' }
];

/** توحيد الحروف العربية: الألف والياء والتاء المربوطة والتشكيل، عشان «صيدليه» تساوي «صيدلية». */
function manzilNormalizeArabicText(value) {
    return String(value == null ? '' : value)
        .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ؤ/g, 'و')
        .replace(/ئ/g, 'ي')
        .replace(/ة/g, 'ه')
        .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776))
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}

// دليل Overture (js/places-data.js، ~270KB) مش محتاجينه في التحميل الأول: بنجيبه أول مرة
// يُسأل فيها سؤال أماكن، وبعد كده بيفضل في الصفحة. الفهرس الصغير لـFoursquare لسه جاي مع الصفحة.
let manzilPlacesLocalDataPromise = null;
/** يحمّل دليل Overture المحلي عند الحاجة بس. بيرجّع true لو البيانات بقت متاحة. */
function manzilPlacesLoadLocalData(timeoutMs) {
    const holder = typeof globalThis !== 'undefined' ? globalThis : null;
    if (holder && holder.MANZIL_PLACES) return Promise.resolve(true);
    if (manzilPlacesLocalDataPromise) return manzilPlacesLocalDataPromise;
    manzilPlacesLocalDataPromise = new Promise(resolve => {
        const doc = typeof document !== 'undefined' ? document : null;
        if (!doc || typeof doc.createElement !== 'function') {
            resolve(false);
            return;
        }
        const script = doc.createElement('script');
        let settled = false;
        const finish = ok => {
            if (settled) return;
            settled = true;
            script.onload = null;
            script.onerror = null;
            resolve(ok);
        };
        script.async = true;
        script.src = 'js/places-data.js';
        script.onload = () => finish(true);
        script.onerror = () => finish(false);
        const wait = Number(timeoutMs) > 0 ? Number(timeoutMs) : MANZIL_PLACES_REGION_TIMEOUT_MS;
        if (typeof setTimeout === 'function') setTimeout(() => finish(false), wait);
        const parent = doc.head || doc.body || doc.documentElement;
        if (parent && typeof parent.appendChild === 'function') parent.appendChild(script);
        else finish(false);
    });
    return manzilPlacesLocalDataPromise;
}

function manzilPlacesData() {
    const holder = typeof globalThis !== 'undefined' ? globalThis : null;
    const data = holder && holder.MANZIL_PLACES;
    return data && Array.isArray(data.places) ? data : null;
}

/** مناطق Foursquare المحمّلة في الصفحة: {regionId: {city, bbox, places}} */
function manzilPlacesRegionData() {
    const holder = typeof globalThis !== 'undefined' ? globalThis : null;
    const regions = holder && holder.MANZIL_PLACES_REGIONS;
    return regions && typeof regions === 'object' ? regions : null;
}

/** فهرس مناطق Foursquare: {regions: [[id, cityId, bbox, count], ...]} */
function manzilPlacesIndexData() {
    const holder = typeof globalThis !== 'undefined' ? globalThis : null;
    const index = holder && holder.MANZIL_PLACES_INDEX;
    return index && Array.isArray(index.regions) ? index : null;
}

/** هل النقطة جوه مربع [minLat, minLon, maxLat, maxLon]، بهامش كيلومترات حواليه؟ */
function manzilPlacesBoxContains(bbox, latitude, longitude, marginKm) {
    if (!Array.isArray(bbox) || bbox.length < 4) return false;
    const minLat = Number(bbox[0]);
    const minLon = Number(bbox[1]);
    const maxLat = Number(bbox[2]);
    const maxLon = Number(bbox[3]);
    if (![minLat, minLon, maxLat, maxLon].every(value => Number.isFinite(value))) return false;
    const margin = Number(marginKm) > 0 ? Number(marginKm) : 0;
    const latPad = margin / 111;
    const lonPad = margin / (111.32 * Math.max(0.2, Math.cos((latitude * Math.PI) / 180)));
    return latitude >= minLat - latPad && latitude <= maxLat + latPad
        && longitude >= minLon - lonPad && longitude <= maxLon + lonPad;
}

/** هل فيه منطقة Foursquare محمّلة بتغطي النقطة دي؟ */
function manzilPlacesRegionLoaded(latitude, longitude) {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
    const regions = manzilPlacesRegionData();
    if (!regions) return false;
    for (const id of Object.keys(regions)) {
        const region = regions[id];
        if (region && manzilPlacesBoxContains(region.bbox, lat, lon, 0)) return true;
    }
    return false;
}

/** هل عندنا بيانات أماكن للنقطة دي (مربع Overture أو منطقة Foursquare محمّلة)؟ */
function manzilPlacesCoverage(latitude, longitude) {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
    const data = manzilPlacesData();
    if (data && manzilPlacesBoxContains(data.bbox, lat, lon, 0)) return true;
    const regions = manzilPlacesRegionData();
    if (regions) {
        for (const id of Object.keys(regions)) {
            const region = regions[id];
            if (region && manzilPlacesBoxContains(region.bbox, lat, lon, 0)) return true;
        }
    }
    return false;
}

/**
 * مناطق Foursquare اللي لسه متحمّلتش وجوه نطاق النقطة أو حواليه.
 * @returns {Array<{id:string, city:string, bbox:number[], count:number}>}
 */
function manzilPlacesRegionsNear(latitude, longitude, radiusKm) {
    const index = manzilPlacesIndexData();
    if (!index) return [];
    const loaded = manzilPlacesRegionData() || {};
    const radius = Number(radiusKm) > 0 ? Number(radiusKm) : MANZIL_PLACES_MAX_KM;
    const pending = [];
    for (const region of index.regions) {
        if (!Array.isArray(region) || region.length < 3) continue;
        const id = String(region[0]);
        if (loaded[id]) continue;
        if (!manzilPlacesBoxContains(region[2], latitude, longitude, radius)) continue;
        pending.push({ id, city: String(region[1] || ''), bbox: region[2], count: Number(region[3]) || 0 });
    }
    return pending;
}

/** يحمّل ملف منطقة واحدة كـscript من نفس الأصل (سياسة المحتوى بتسمح بالمصدر الذاتي بس). */
function manzilPlacesLoadRegion(regionId, timeoutMs) {
    return new Promise(resolve => {
        const doc = typeof document !== 'undefined' ? document : null;
        if (!doc || typeof doc.createElement !== 'function') {
            resolve(false);
            return;
        }
        const script = doc.createElement('script');
        let settled = false;
        const finish = ok => {
            if (settled) return;
            settled = true;
            script.onload = null;
            script.onerror = null;
            resolve(ok);
        };
        script.async = true;
        script.src = `js/places/${regionId}.js`;
        script.onload = () => finish(true);
        script.onerror = () => finish(false);
        const wait = Number(timeoutMs) > 0 ? Number(timeoutMs) : MANZIL_PLACES_REGION_TIMEOUT_MS;
        if (typeof setTimeout === 'function') setTimeout(() => finish(false), wait);
        const parent = doc.head || doc.body || doc.documentElement;
        if (parent && typeof parent.appendChild === 'function') parent.appendChild(script);
        else finish(false);
    });
}

/**
 * يتأكد إن بيانات النقطة متحمّلة، ويجيب ملفات المناطق الناقصة (أقرب أربع بحد أقصى).
 * @returns {Promise<boolean>} true لو بقى عندنا تغطية للنقطة.
 */
async function manzilPlacesEnsureCoverage(latitude, longitude, options) {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
    // الدليل المحلي (Overture) بيفضل شغال، بس برضه بنجيب منطقة Foursquare لو فيه واحدة
    // للنقطة دي، عشان البحث يجمع المصدرين بدل ما يكتفي بواحد.
    if (manzilPlacesRegionLoaded(lat, lon)) return true;
    const radius = options && Number(options.radiusKm) > 0 ? Number(options.radiusKm) : MANZIL_PLACES_MAX_KM;
    const timeoutMs = options && Number(options.timeoutMs) > 0 ? Number(options.timeoutMs) : MANZIL_PLACES_REGION_TIMEOUT_MS;
    const pending = manzilPlacesRegionsNear(lat, lon, radius)
        .sort((a, b) => manzilPlacesBoxDistanceKm(lat, lon, a.bbox) - manzilPlacesBoxDistanceKm(lat, lon, b.bbox));
    if (!pending.length) return false;
    await Promise.all(pending.slice(0, 4).map(region => manzilPlacesLoadRegion(region.id, timeoutMs)));
    return manzilPlacesRegionLoaded(lat, lon) || manzilPlacesCoverage(lat, lon);
}

/** بُعد النقطة عن مركز المربع بالكيلومتر (للترتيب بس). */
function manzilPlacesBoxDistanceKm(latitude, longitude, bbox) {
    if (!Array.isArray(bbox) || bbox.length < 4) return Infinity;
    const centerLat = (Number(bbox[0]) + Number(bbox[2])) / 2;
    const centerLon = (Number(bbox[1]) + Number(bbox[3])) / 2;
    if (!Number.isFinite(centerLat) || !Number.isFinite(centerLon)) return Infinity;
    return manzilDistanceKm(latitude, longitude, centerLat, centerLon);
}

function manzilDistanceKm(aLat, aLon, bLat, bLon) {
    const toRad = deg => (deg * Math.PI) / 180;
    const dLat = toRad(bLat - aLat);
    const dLon = toRad(bLon - aLon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** كلمة المستخدم → قاعدة التصنيفات، أو null لو مش عارفينها. */
function manzilPlaceTermRule(term) {
    const normalized = manzilNormalizeArabicText(term);
    if (!normalized) return null;
    return MANZIL_PLACE_TERMS.find(rule => rule.pattern.test(normalized) || rule.pattern.test(String(term))) || null;
}

/**
 * أقرب الأماكن من الدليل المحلي: Foursquare الأول وبعده Overture، من غير تكرار.
 * @returns {ManzilPlace[]} الأقرب أولًا، بحد أقصى ٣، أو [] لو المبنى بره التغطية أو مفيش تطابق.
 */
function manzilNearestPlaces(term, latitude, longitude, options) {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return [];
    if (!manzilPlacesCoverage(lat, lon)) return [];
    const rule = manzilPlaceTermRule(term);
    if (!rule) return [];
    const maxKm = Number(options && options.maxKm) > 0 ? Number(options.maxKm) : MANZIL_PLACES_MAX_KM;
    const limit = Number(options && options.limit) > 0 ? Number(options.limit) : MANZIL_PLACES_MAX_RESULTS;
    const categories = new Set(rule.categories || []);
    /** @type {Array<ManzilPlace & {normalized:string}>} */
    const matches = [];
    const consider = (row, source) => {
        if (!Array.isArray(row) || row.length < 6) return;
        const [name, category, address, phone, placeLat, placeLon] = row;
        const byCategory = categories.size > 0 && categories.has(String(category || ''));
        const byName = rule.names ? rule.names.test(String(name || '')) : false;
        if (!byCategory && !byName) return;
        const distanceKm = manzilDistanceKm(lat, lon, Number(placeLat), Number(placeLon));
        if (!Number.isFinite(distanceKm) || distanceKm > maxKm) return;
        const normalized = manzilNormalizeArabicText(name).replace(/\s+/g, ' ');
        // نفس المكان من المصدرين: بنسيب اللي جه الأول (Foursquare) ونكمّل بياناته الناقصة.
        const twin = matches.find(item => item.normalized === normalized && Math.abs(item.distanceKm - distanceKm) < 0.15);
        if (twin) {
            if (!twin.address && address) twin.address = String(address).trim();
            if (!twin.phone && phone) twin.phone = String(phone).trim();
            return;
        }
        matches.push({
            name: String(name || '').trim(),
            category: String(category || ''),
            address: String(address || '').trim(),
            phone: String(phone || '').trim(),
            latitude: Number(placeLat),
            longitude: Number(placeLon),
            confidence: Number(row[6]) || 0,
            strong: rule.strong ? rule.strong.test(String(name || '')) : false,
            distanceKm,
            normalized,
            source
        });
    };
    const regions = manzilPlacesRegionData();
    if (regions) {
        for (const id of Object.keys(regions)) {
            const region = regions[id];
            if (!region || !Array.isArray(region.places)) continue;
            for (const row of region.places) consider(row, 'foursquare');
        }
    }
    const data = manzilPlacesData();
    if (data) for (const row of data.places) consider(row, 'overture');
    matches.sort((a, b) => Number(b.strong) - Number(a.strong) || a.distanceKm - b.distanceKm || b.confidence - a.confidence);
    return matches.slice(0, limit).map(item => ({
        name: item.name,
        category: item.category,
        address: item.address,
        phone: item.phone,
        latitude: item.latitude,
        longitude: item.longitude,
        confidence: item.confidence,
        strong: item.strong,
        distanceKm: item.distanceKm,
        source: item.source
    }));
}

/**
 * يقرأ إحداثيات من نص المدير: لينك خرائط جوجل بأنواعه، أو إحداثيات مكتوبة.
 * بيرجع null لو النص مفيهوش إحداثيات (لينك مختصر مثلًا)، عشان الواجهة تقول للمدير يلزق لينك فيه الموقع.
 * @returns {{latitude:number, longitude:number}|null}
 */
function manzilParseMapLocation(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return null;
    const text = raw.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776));
    const valid = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon)
        && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180
        && !(lat === 0 && lon === 0);
    const build = (lat, lon) => (valid(lat, lon) ? { latitude: Math.round(lat * 1e6) / 1e6, longitude: Math.round(lon * 1e6) / 1e6 } : null);
    const num = pattern => {
        const match = pattern.exec(text);
        return match ? [Number(match[1]), Number(match[2])] : null;
    };
    let pair = null;
    // !3d30.71524!4d31.2592 — إحداثيات المكان نفسه في روابط الأماكن (أدق من @)
    pair = pair || num(/!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/);
    // .../@30.71524,31.2592,17z  — مركز العرض على خرائط جوجل
    pair = pair || num(/@(-?\d{1,3}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/);
    // ?q=30.7,31.2 / ?query= / ?ll= / ?center=
    pair = pair || num(/[?&](?:q|query|ll|center|destination|daddr)=(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/i);
    // /maps/search/30.7,+31.2 أو /maps/place/...
    pair = pair || num(/\/(-?\d{1,3}\.\d{3,}),\s*\+?(-?\d{1,3}\.\d{3,})/);
    // إحداثيات مكتوبة لوحدها: 30.71524, 31.2592
    pair = pair || num(/(-?\d{1,3}\.\d{3,})\s*[,،;]\s*(-?\d{1,3}\.\d{3,})/);
    if (!pair) return null;
    return build(pair[0], pair[1]);
}

/** نص الإحداثيات بالشكل اللي بيتحفظ في الخانة. */
function manzilFormatCoordinates(latitude, longitude) {
    if (latitude == null || longitude == null || latitude === '' || longitude === '') return '';
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return '';
    const trim = value => String(Number(value.toFixed(6)));
    return `${trim(lat)}, ${trim(lon)}`;
}

/** أقصى مسافة (بالمتر) بين النقطة ومركز بيانات الشوارع اللي بنرسم عندها. */
const MANZIL_MINI_MAP_RANGE_METERS = 1500;

/**
 * حالة الخريطة المصغّرة لنقطة، عشان الشاشة تفرّق بين «البيانات لسه بتتحمّل»
 * و«المكان بعيد فعلًا» — الملف (js/places-data.js) بيتحمّل lazy، فقبل وصوله
 * مفيش شوارع مش لأن النقطة بعيدة.
 * @returns {'ready'|'loading'|'out-of-range'|'invalid'}
 */
function manzilMiniMapStatus(latitude, longitude) {
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return 'invalid';
    const data = manzilPlacesData();
    if (!data || !Array.isArray(data.streets) || !data.streets.length) return 'loading';
    const center = data.center && Number.isFinite(Number(data.center[0])) ? [Number(data.center[0]), Number(data.center[1])] : [lat, lon];
    const mPerDegLat = 111132;
    const mPerDegLon = 111320 * Math.cos((lat * Math.PI) / 180);
    const dx = (lon - center[1]) * mPerDegLon;
    const dy = (lat - center[0]) * mPerDegLat;
    if (Math.abs(dx) > MANZIL_MINI_MAP_RANGE_METERS || Math.abs(dy) > MANZIL_MINI_MAP_RANGE_METERS) return 'out-of-range';
    return 'ready';
}

/**
 * خريطة مصغّرة SVG للشوارع حوالين نقطة، من غير أي طلب شبكة ولا صور خارجية
 * (سياسة المحتوى في التطبيق بتمنع الـiframe والصور من مواقع تانية).
 * @returns {string} كود SVG جاهز للحقن، أو '' لو مفيش بيانات شوارع.
 */
function manzilMiniMapSvg(latitude, longitude, options) {
    const data = manzilPlacesData();
    const lat = Number(latitude);
    const lon = Number(longitude);
    if (!data || !Array.isArray(data.streets) || !data.streets.length) return '';
    if (manzilMiniMapStatus(lat, lon) !== 'ready') return '';
    const width = Number(options && options.width) || 320;
    const height = Number(options && options.height) || 220;
    const spanMeters = Number(options && options.spanMeters) || 900;
    const mPerDegLat = 111132;
    const mPerDegLon = 111320 * Math.cos((lat * Math.PI) / 180);
    const center = data.center && Number.isFinite(Number(data.center[0])) ? [Number(data.center[0]), Number(data.center[1])] : [lat, lon];
    // الشوارع مخزّنة كإزاحات بالمتر من مركز البيانات.
    const dx = (lon - center[1]) * mPerDegLon;
    const dy = (lat - center[0]) * mPerDegLat;
    const scale = Math.min(width, height) / spanMeters;
    const toX = metersX => (width / 2 + (metersX - dx) * scale).toFixed(1);
    const toY = metersY => (height / 2 - (metersY - dy) * scale).toFixed(1);
    const paths = [];
    for (const line of data.streets) {
        if (!Array.isArray(line) || line.length < 2) continue;
        let points = '';
        let lastX = null;
        let lastY = null;
        for (const point of line) {
            if (!Array.isArray(point) || point.length < 2) continue;
            const x = Number(toX(Number(point[1])));
            const y = Number(toY(Number(point[0])));
            if (lastX != null && Math.abs(x - lastX) < 6 && Math.abs(y - lastY) < 6) continue;
            lastX = x;
            lastY = y;
            points += `${points ? ' ' : ''}${x},${y}`;
        }
        if (points.includes(' ')) paths.push(`<polyline points="${points}" />`);
    }
    if (!paths.length) return '';
    const marker = `<circle cx="${toX(0)}" cy="${toY(0)}" r="13" fill="#6366f1" fill-opacity="0.2" /><circle cx="${toX(0)}" cy="${toY(0)}" r="5" fill="#6366f1" stroke="#ffffff" stroke-width="1.5" />`;
    return `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="خريطة مصغّرة لموقع المبنى" xmlns="http://www.w3.org/2000/svg" style="color:#94a3b8"><rect x="0" y="0" width="${width}" height="${height}" fill="currentColor" fill-opacity="0.08" rx="12" /><g fill="none" stroke="currentColor" stroke-opacity="0.6" stroke-width="1.3" stroke-linecap="round">${paths.join('')}</g>${marker}</svg>`;
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
        MANZIL_PLACE_TERMS,
        manzilNormalizeArabicText,
        manzilPlaceTermRule,
        manzilNearestPlaces,
        manzilPlacesCoverage,
        manzilPlacesEnsureCoverage,
        manzilPlacesRegionsNear,
        manzilPlacesRegionLoaded,
        manzilParseMapLocation,
        manzilFormatCoordinates,
        manzilMiniMapStatus,
        manzilMiniMapSvg,
        manzilDistanceKm
    };
}
