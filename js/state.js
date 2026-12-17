// @ts-check
const monthsNames = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

/* Display digits are Arabic-Indic (٠١٢٣). Anything that leaves the screen as data (WhatsApp text,
   CSV and Excel cells, copied messages) goes back through toLatinDigits at its single sink. */
/**
 * Documents that leave the app (PDF files, the receipt print window) must read exactly as before the
 * Arabic-Indic display change. While a document is being built this flag turns every display formatter
 * back to Latin digits, so one switch covers all of its helpers.
 */
let rawDigitsDepth = 0;
function withRawDigits(build) {
    rawDigitsDepth += 1;
    try { return build(); } finally { rawDigitsDepth -= 1; }
}
function toArabicDigits(value) { if (typeof rawDigitsDepth !== 'undefined' && rawDigitsDepth > 0) return String(value ?? ''); return String(value ?? '').replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]); }
// أسماء الأدوار بالترتيب (الأول..العاشر)؛ اللي بعد كده بيرجع لرقمه. العرض بس:
// القيمة المخزنة في data-floor والبحث والفلتر بيفضلوا على الرقم زي ما هما.
const AR_FLOOR_ORDINALS = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع', 'العاشر'];
// صيغة الوحدة في الأعداد المركّبة (الحادي عشر، الحادي والعشرون) — من غير «ال» التعريف على الجزء الأول.
const AR_ORDINAL_UNITS = ['الحادي', 'الثاني', 'الثالث', 'الرابع', 'الخامس', 'السادس', 'السابع', 'الثامن', 'التاسع'];
const AR_ORDINAL_TENS = ['العشرون', 'الثلاثون', 'الأربعون', 'الخمسون', 'الستون', 'السبعون', 'الثمانون', 'التسعون'];

/** اسم الدور بالحروف لأي رقم من ١ لـ٩٩: الحادي عشر، الثاني عشر، الحادي والعشرون… وفوق كده بيرجع لرقمه. */
function arFloorOrdinal(number) {
    if (!Number.isInteger(number) || number < 1 || number > 99) return '';
    if (number <= 10) return AR_FLOOR_ORDINALS[number - 1];
    if (number < 20) return AR_ORDINAL_UNITS[number - 11] + ' عشر';
    const unit = number % 10;
    const tens = AR_ORDINAL_TENS[Math.floor(number / 10) - 2];
    return unit ? AR_ORDINAL_UNITS[unit - 1] + ' و' + tens : tens;
}

/** @param {string|number} floor */
function floorBandLabel(floor) {
    const value = floor == null ? '' : String(floor).trim();
    if (!value) return 'بدون دور';
    const word = arFloorOrdinal(Number(value));
    if (word) return `الدور ${word}`;
    return `الدور ${toArabicDigits(value)}`;
}
function toLatinDigits(value) {
    return String(value ?? '')
        .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776))
        .replace(/٬/g, ',').replace(/٫/g, '.');
}
/** Latin digits for data: the old fmtNum, used where a person does not read the number on screen. */
// Display only: stored month labels (e.g. 'فبراير 2024') stay Latin in data.
function displayMonth(label) { return toArabicDigits(String(label ?? '')); }

/** Phones and numbers that identify an account are stored with Latin digits whatever keyboard typed them. */
function latinIdentifierDigits(value) {
    return String(value ?? '')
        .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776));
}

/** ITU-assigned country calling codes (E.164). A "+" number whose code is missing here is accepted with a soft warning, never rejected. */
const PHONE_CALLING_CODES = new Set(('1 7 20 27 30 31 32 33 34 36 39 40 41 43 44 45 46 47 48 49 51 52 53 54 55 56 57 58 60 61 62 63 64 65 66 81 82 84 86 90 91 92 93 94 95 98 '
    + '210 211 212 213 214 215 216 217 218 219 220 221 222 223 224 225 226 227 228 229 230 231 232 233 234 235 236 237 238 239 240 241 242 243 244 245 246 247 248 249 250 251 252 253 254 255 256 257 258 260 261 262 263 264 265 266 267 268 269 290 291 297 298 299 '
    + '350 351 352 353 354 355 356 357 358 359 370 371 372 373 374 375 376 377 378 379 380 381 382 383 385 386 387 389 420 421 423 '
    + '500 501 502 503 504 505 506 507 508 509 590 591 592 593 594 595 596 597 598 599 670 672 673 674 675 676 677 678 679 680 681 682 683 685 686 687 688 689 690 691 692 '
    + '800 808 850 852 853 855 856 870 871 872 873 874 878 880 881 882 883 886 960 961 962 963 964 965 966 967 968 970 971 972 973 974 975 976 977 979 991 992 993 994 995 996 998').split(' '));

/** One place that reads a typed phone. Returns { ok, e164, reason, warning }.
 *  reason (when not ok): empty | letters | short | long | egPrefix | redundantZero | noCountry | badCode.
 *  Egyptian mobiles must be 010/011/012/015. International numbers: + and 8-15 digits, never rejected on country code alone. */
function analyzePhone(input) {
    const raw = latinIdentifierDigits(input).trim();
    if (!raw) return { ok: false, e164: null, reason: 'empty', warning: '' };
    let v = raw.replace(/[\s().\-‎‏]/g, '');
    if (!v) return { ok: false, e164: null, reason: 'empty', warning: '' };
    if (/[^\d+]/.test(v) || v.indexOf('+', 1) > 0) return { ok: false, e164: null, reason: 'letters', warning: '' };
    const fail = reason => ({ ok: false, e164: null, reason, warning: '' });
    const egyptian = national => {
        // national = digits after country code 20 (or after the leading 0)
        if (national.startsWith('0')) return fail('redundantZero');
        if (national.startsWith('1')) {
            if (national.length < 10) return fail('short');
            if (national.length > 10) return fail('long');
            if (!/^1[0125]/.test(national)) return fail('egPrefix');
        } else if (national.length < 8) return fail('short');
        else if (national.length > 10) return fail('long');
        return { ok: true, e164: '+20' + national, reason: '', warning: '' };
    };
    if (v.startsWith('00')) v = '+' + v.slice(2);
    if (!v.startsWith('+')) {
        if (/^01/.test(v)) return egyptian(v.slice(1));
        if (/^1\d+$/.test(v) && v.length <= 10) return egyptian(v);
        if (/^20\d{10}$/.test(v)) return egyptian(v.slice(2));
        if (/^0/.test(v)) return fail('noCountry');
        // رقم دولي مكتوب بكود الدولة بدون + (زي 966562913998). أقل طول مقبول 11 رقمًا
        // عشان رقم محلي من غير كود الدولة ما يتقريش غلط كرقم دولة تانية.
        if (v.length >= 11 && v.length <= 15) {
            if (v.slice(0, 2) === '20') return egyptian(v.slice(2));
            const known = [1, 2, 3].some(n => PHONE_CALLING_CODES.has(v.slice(0, n)));
            return { ok: true, e164: '+' + v, reason: '', warning: known ? '' : 'unknownCode' };
        }
        return fail('noCountry');
    }
    const digits = v.slice(1);
    if (!digits) return fail('empty');
    if (digits.startsWith('0')) return fail('badCode');
    if (digits.startsWith('20')) return egyptian(digits.slice(2));
    if (digits.length < 8) return fail('short');
    if (digits.length > 15) return fail('long');
    const known = [1, 2, 3].some(n => PHONE_CALLING_CODES.has(digits.slice(0, n)));
    return { ok: true, e164: '+' + digits, reason: '', warning: known ? '' : 'unknownCode' };
}

const PHONE_REASON_TEXT = {
    empty: 'اكتب رقم الهاتف',
    letters: 'الرقم فيه حروف أو رموز، اكتب أرقامًا فقط',
    short: 'الرقم أقصر من المطلوب',
    long: 'الرقم أطول من المطلوب',
    egPrefix: 'الرقم المصري لازم يبدأ بـ 010 أو 011 أو 012 أو 015',
    redundantZero: 'بعد +20 احذف الصفر (مثال +201012345678)',
    noCountry: 'اكتب الرقم بكود الدولة، مثال: +966562913998 أو 01012345678',
    badCode: 'كود الدولة بعد + لا يبدأ بصفر'
};

/** Short Egyptian-Arabic reason for a rejected phone, '' when it is fine. */
function phoneProblemText(input) {
    const result = analyzePhone(input);
    return result.ok ? '' : (PHONE_REASON_TEXT[result.reason] || '');
}

/** Apartments (other than excludeId) that already carry this number as owner or tenant phone. Used for a warning only, never a block. */
function findPhoneDuplicates(input, residents, excludeId) {
    const target = analyzePhone(input).e164;
    if (!target) return [];
    const found = [];
    for (const r of residents || []) {
        if (!r || r.id === excludeId) continue;
        const owner = analyzePhone(r.phone).e164 === target;
        const tenant = analyzePhone(r.tenantPhone).e164 === target;
        if (owner || tenant) found.push({ apartment: r.apartmentNumber, role: owner ? 'owner' : 'tenant' });
    }
    return found;
}

function fmtNumRaw(n) { return (Number(n) || 0).toLocaleString('en-US'); }
/** المبالغ السالبة: علامة الطرح لازم تلزق في الرقم. في نص عربي (RTL) العلامة بتتنقل لآخر
    السطر وتبان كأنها شرطة زيادة بعد الوحدة، فبنحط الرقم كله في عزل LTR (U+2066 … U+2069)
    عشان العلامة تفضل على شمال أول خانة. العرض بس؛ القيمة نفسها ما بتتغيرش. */
function isolateNegativeNumber(text) {
    const value = String(text ?? '');
    return value.startsWith('-') ? `\u2066${value}\u2069` : value;
}
function fmtNum(n) { if (typeof rawDigitsDepth !== 'undefined' && rawDigitsDepth > 0) return fmtNumRaw(n); return isolateNegativeNumber(toArabicDigits(fmtNumRaw(n)).replace(/,/g, '٬').replace(/\./g, '٫')); }
/** رقم في نص بيطلع لحد بره التطبيق: رسالة واتساب، إعلان للملاك، نص بيتنسخ. عربي دايمًا،
    حتى لو النص اتبنى جوّه withRawDigits. الأرقام اللي بتتنسخ أو بتتطلب (تليفون، رقم إيصال، رمز دخول)
    بتفضل لاتينية زي ما هي. */
/** أي أرقام في نص بيطلع لحد بره التطبيق: عربي دايمًا، حتى جوّه withRawDigits (الأرقام اللي بتتنسخ
    أو بتتطلب — تليفون، رقم إيصال، رمز دخول — بتفضل لاتينية بقصد). */
function toArabicDigitsMessage(value) {
    return String(value ?? '').replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
}
function fmtNumMessage(n) {
    return toArabicDigitsMessage(fmtNumRaw(n)).replace(/,/g, '٬').replace(/\./g, '٫');
}
/**
 * مبلغ بالجنيه: الصحيح من غير كسور، والكسر بخانتين بالظبط (٠٫٥٠ و١٢٬٣٤٥٫٥٠ مش ٠٫٥ و١٢٬٣٤٥٫٥).
 * نفس قاعدة fmtCashMoney في الخزنة، ومرجعها الوحيد هنا.
 */
function fmtMoneyExact(value) {
    const amount = Number(value) || 0;
    // نفس قاعدة fmtCashMoney: التقريب لخانتين قبل السؤال، عشان الكسر الأصغر من
    // نصف قرش يتقرّب لصفر بدل ما يطلع بثلاث خانات عشرية.
    const roundedAmount = Math.round(amount * 100) / 100;
    const whole = Number.isInteger(roundedAmount);
    const raw = () => roundedAmount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (typeof rawDigitsDepth !== 'undefined' && rawDigitsDepth > 0) return whole ? fmtNumRaw(roundedAmount) : raw();
    return isolateNegativeNumber(whole ? fmtNum(roundedAmount) : toArabicDigits(raw()).replace(/,/g, '٬').replace(/\./g, '٫'));
}

/**
 * عدد + معدود بالعربي الصح، بقاعدة واحدة لكل المعدودات:
 * ٠ → صيغة «لا …» · ١ → المفرد · ٢ → المثنى · ٣–١٠ → «٣ جمع» · ١١–٩٩ → «١١ تمييز منصوب» · ١٠٠+ → «١٠٠ مفرد».
 * forms: { zero, one, two, few, many, hundred }، و«adj» اختياري لصفة تتبع المعدود في نفس الحالة.
 * options.raw: أرقام لاتينية (سطور التدقيق) بدل العربية.
 */
function arCountLabel(count, forms, options) {
    const value = Math.max(0, Math.round(Number(count) || 0));
    const key = value === 0 ? 'zero' : value === 1 ? 'one' : value === 2 ? 'two' : value <= 10 ? 'few' : value <= 99 ? 'many' : 'hundred';
    const number = options && options.raw ? fmtNumRaw(value) : fmtNum(value);
    let text;
    if (key === 'zero') text = forms.zero || '';
    else if (key === 'one') text = forms.one;
    else if (key === 'two') text = forms.two;
    else if (key === 'few') text = `${number} ${forms.few}`;
    else if (key === 'many') text = `${number} ${forms.many}`;
    else text = `${number} ${forms.hundred || forms.many}`;
    if (text && forms.adj && forms.adj[key]) text += ` ${forms.adj[key]}`;
    return text;
}

/** صيغ المعدودات المتكررة في شاشات الفلوس (تحصيل، مصروف، إشعارات). */
const AR_COUNT_FORMS = {
    months: { zero: 'لا شهور', one: 'شهر واحد', two: 'شهرين', few: 'شهور', many: 'شهرًا', hundred: 'شهر' },
    payments: { zero: 'لا دفعات', one: 'دفعة واحدة', two: 'دفعتين', few: 'دفعات', many: 'دفعة', hundred: 'دفعة' },
    units: { zero: 'لا شقق', one: 'شقة واحدة', two: 'شقتين', few: 'شقق', many: 'شقة', hundred: 'شقة' },
    days: { zero: 'لا أيام', one: 'يوم واحد', two: 'يومين', few: 'أيام', many: 'يومًا', hundred: 'يوم' },
    items: { zero: 'لا بنود', one: 'بند واحد', two: 'بندين', few: 'بنود', many: 'بندًا', hundred: 'بند' },
    itemsExtra: {
        zero: 'لا بنود', one: 'بند واحد', two: 'بندين', few: 'بنود', many: 'بندًا', hundred: 'بند',
        adj: { one: 'إضافي', two: 'إضافيين', few: 'إضافية', many: 'إضافيًا', hundred: 'إضافي' }
    },
    minutes: { zero: 'لا دقائق', one: 'دقيقة واحدة', two: 'دقيقتين', few: 'دقائق', many: 'دقيقة', hundred: 'دقيقة' }
};

function arMonthsLabel(count, options) { return arCountLabel(count, AR_COUNT_FORMS.months, options); }
function arPaymentsLabel(count, options) { return arCountLabel(count, AR_COUNT_FORMS.payments, options); }
function arUnitsLabel(count, options) { return arCountLabel(count, AR_COUNT_FORMS.units, options); }
function arDaysLabel(count, options) { return arCountLabel(count, AR_COUNT_FORMS.days, options); }
function arItemsLabel(count, options) { return arCountLabel(count, AR_COUNT_FORMS.items, options); }
function arItemsExtraLabel(count, options) { return arCountLabel(count, AR_COUNT_FORMS.itemsExtra, options); }
function arMinutesLabel(count, options) { return arCountLabel(count, AR_COUNT_FORMS.minutes, options); }
/**
 * Number + noun with correct Arabic agreement: 0, 1, 2, 3-10 (plural), 11+ (singular).
 * forms = { zero, one, two, few, many }; `few` and `many` take the number as a prefix.
 */
function arabicCount(n, forms, fmt = fmtNum) {
    const count = Number(n) || 0;
    if (count === 0) return forms.zero;
    if (count === 1) return forms.one;
    if (count === 2) return forms.two;
    return fmt(count) + ' ' + (count <= 10 ? forms.few : forms.many);
}
/** Same wording with Latin digits, for audit text and anything that is stored or sent. */
function arabicCountRaw(n, forms) { return arabicCount(n, forms, fmtNumRaw); }

/* ===== Notification centre: one order and one grouping for every surface =====
   الترتيب المعتمد: الفلوس، بعدها الاشتراكات، بعدها بلاغات الملاك، بعدها اللي محتاج مراجعة.
   التجميع إلزامي: إشعارات نفس المجموعة بتظهر في صف واحد بعدّاد بدل صفوف متكررة. */
const NOTIFICATION_BUCKETS = ['money', 'subscriptions', 'reports', 'review', 'other'];
const NOTIFICATION_BUCKET_LABELS = {
    money: 'الفلوس',
    subscriptions: 'الاشتراكات',
    reports: 'بلاغات الملاك',
    review: 'محتاج مراجعة',
    other: ''
};

/** مجموعة الإشعار: بلاغات الملاك بتوصل بنوع payment، فمسار الإشعار هو اللي بيفرّقها عن حركات الفلوس. */
function notificationBucket(notification) {
    const kind = String(notification?.kind || '');
    const path = String(notification?.actionPath || '');
    if (/[?&]tab=reports\b/.test(path) || /[?&]report=/.test(path)) return 'reports';
    if (kind === 'payment' || kind === 'partial' || kind === 'unpaid' || kind === 'expense' || kind === 'collection_due') return 'money';
    if (kind === 'subscription') return 'subscriptions';
    if (kind === 'login_new_device') return 'review';
    if (kind === 'review_needed' || kind === 'backup_stale' || kind === 'announcement') return 'review';
    return 'other';
}

function notificationBucketRank(bucket) {
    const index = NOTIFICATION_BUCKETS.indexOf(String(bucket || ''));
    return index === -1 ? NOTIFICATION_BUCKETS.length : index;
}

/** نفس القايمة بترتيب المركز: المجموعة الأول، وبعدها الأحدث الأول. */
function sortManagerNotifications(list) {
    return (Array.isArray(list) ? list.slice() : []).sort((a, b) => {
        const byBucket = notificationBucketRank(notificationBucket(a)) - notificationBucketRank(notificationBucket(b));
        if (byBucket) return byBucket;
        return new Date(b?.createdAt || 0).getTime() - new Date(a?.createdAt || 0).getTime();
    });
}

/** التجميع: كل مجموعة بترجع مرة واحدة بقايمة إشعاراتها، الأحدث الأول جوه كل مجموعة. */
function groupManagerNotifications(list) {
    const groups = [];
    const seen = new Map();
    for (const notification of sortManagerNotifications(list)) {
        const bucket = notificationBucket(notification);
        let group = seen.get(bucket);
        if (!group) {
            group = { bucket, label: NOTIFICATION_BUCKET_LABELS[bucket] || '', items: [] };
            seen.set(bucket, group);
            groups.push(group);
        }
        group.items.push(notification);
    }
    return groups;
}
const APARTMENT_FORMS = { zero: 'لا توجد شقق', one: 'شقة واحدة', two: 'شقتان', few: 'شقق', many: 'شقة' };
const FLOOR_FORMS = { zero: 'لا أدوار', one: 'دور واحد', two: 'دوران', few: 'أدوار', many: 'دورًا' };

/* ===== Number fields =====
   Chrome's native number inputs swallow Arabic-Indic digits at the keyboard, so every
   amount/count field is a text input marked data-number-field that keeps its original
   min/max/step/required attributes and a numeric inputmode. This layer keeps the old
   behaviour: typed, pasted or IME-committed text is normalised to Latin digits with one
   decimal mark and no letters, and the same required/range/step rules are reported with
   the browser's own messages. `required` stays native (it works on text inputs); min,
   max and step are mirrored onto a detached native number input so the exact localised
   validation message is reused verbatim. */
const NUMBER_FIELD_SELECTOR = 'input[data-number-field]';
/** Money fields carry step="0.01": a third decimal is a typo, not an amount. */
const MONEY_FIELD_SELECTOR = 'input[data-number-field][step="0.01"]';

/** numeric(12,2): ten integer digits and two decimals. */
const MONEY_FIELD_CEILING = 9999999999.99;
const MONEY_CEILING_MESSAGE_TEXT = 'المبلغ كبير جدًا: الحد الأقصى ';
/** The ceiling note as it reads on screen: Arabic-Indic digits like the rest of the app. */
function moneyCeilingMessage() { return MONEY_CEILING_MESSAGE_TEXT + fmtNum(MONEY_FIELD_CEILING) + ' ج.م.'; }
const MONEY_TWO_DECIMALS_MESSAGE = 'المبلغ بخانتين عشريتين كحد أقصى (مثال: 12.35).';

/**
 * The amount a form preview may use: the typed number, or NaN when the field holds a value
 * the save would refuse (past numeric(12,2) or with a third decimal). NaN keeps every preview
 * empty instead of computing a balance from a rejected figure.
 * @param {string} fieldId
 * @returns {number}
 */
function acceptedMoneyFieldAmount(fieldId) {
    const field = typeof document !== 'undefined' ? document.getElementById(fieldId) : null;
    const raw = field ? /** @type {HTMLInputElement} */ (field).value : '';
    if (exceedsMoneyCeiling(raw) || exceedsTwoDecimals(raw)) return NaN;
    return Number(raw);
}

/** Show or clear the inline note under a money field; it pushes the content below it down. */
function syncMoneyFieldInlineError(field) {
    if (!field || typeof field.insertAdjacentElement !== 'function') return;
    const message = field.validationMessage === MONEY_TWO_DECIMALS_MESSAGE || field.validationMessage === moneyCeilingMessage() ? field.validationMessage : '';
    const key = (field.id || 'money') + '-inline-error';
    const existing = document.getElementById(key);
    if (!message || !field.getClientRects().length) { if (existing) existing.remove(); field.removeAttribute('aria-describedby'); return; }
    let note = existing;
    if (!note) {
        note = document.createElement('span');
        note.id = key;
        note.className = 'money-field-error';
        note.setAttribute('role', 'alert');
        const parent = field.parentElement;
        const host = parent && /flex|grid/.test(getComputedStyle(parent).display) ? parent : field;
        host.insertAdjacentElement('afterend', note);
    }
    note.textContent = message;
    field.setAttribute('aria-describedby', key);
}

/**
 * True when the number is past what a money column can hold (numeric(12,2)).
 * @param {string} value
 * @returns {boolean}
 */
function exceedsMoneyCeiling(value) {
    const text = toLatinDigits(String(value == null ? '' : value)).replace(/,/g, '').trim();
    if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return false;
    return Math.abs(Number(text)) > MONEY_FIELD_CEILING;
}

/**
 * True when the value carries more than two decimal places. The app stores money in
 * numeric(12,2), so 12.345 would be shown as typed and saved as 12.35.
 * @param {string} value
 * @returns {boolean}
 */
function exceedsTwoDecimals(value) {
    // Read the digits ourselves: the rule must hold even when the value arrives without an
    // input event (a restored draft, a programmatic fill), so Arabic-Indic digits and the
    // Arabic decimal mark are converted here rather than assumed already normalised.
    const text = toLatinDigits(String(value == null ? '' : value)).replace(/,/g, '').trim();
    const match = /^-?\d*\.(\d+)$/.exec(text);
    if (!match) return false;
    // Trailing zeros are not extra precision: 1.500 is one and a half, 1.505 is not.
    return match[1].replace(/0+$/, '').length > 2;
}

/**
 * Normalise text for a number field and map the caret onto the result.
 * Arabic-Indic and Persian digits become Latin, ٫ becomes '.', thousands marks and
 * letters are dropped, at most one '.' survives. Signs and exponent markers stay
 * visible but invalid, so unsupported input cannot become a different amount.
 * @param {string} raw
 * @param {number | null | undefined} caret selectionStart in raw
 * @returns {{ value: string, caret: number }}
 */
function sanitizeNumberFieldValue(raw, caret) {
    const src = toLatinDigits(raw == null ? '' : String(raw));
    let out = '';
    let dotSeen = false;
    let newCaret = -1;
    for (let i = 0; i < src.length; i += 1) {
        if (i === caret) newCaret = out.length;
        const ch = src[i];
        if (ch >= '0' && ch <= '9') out += ch;
        else if (ch === '.' && !dotSeen) { dotSeen = true; out += ch; }
        else if (ch === '-' || ch === 'e' || ch === 'E') out += ch;
    }
    if (caret == null || caret >= src.length) newCaret = out.length;
    else if (newCaret < 0) newCaret = out.length;
    return { value: out, caret: newCaret };
}

let numberFieldMirror = null;
/** One detached native number input reused to compute the browser's own validation messages. */
function getNumberFieldMirror() {
    if (numberFieldMirror) return numberFieldMirror;
    const mirror = document.createElement('input');
    mirror.type = 'number';
    mirror.tabIndex = -1;
    mirror.setAttribute('aria-hidden', 'true');
    mirror.style.cssText = 'position:absolute;left:-9999px;top:0;width:1px;height:1px;visibility:hidden;pointer-events:none';
    // Detached: a positioned offscreen probe creates RTL page overflow.
    numberFieldMirror = mirror;
    return mirror;
}

/**
 * One Arabic wording for every native validity state. The browser fills its own bubble from
 * validationMessage, which follows the browser's language: on an English-locale browser the
 * manager was reading an English sentence on an Arabic screen.
 */
const ARABIC_VALIDATION_MESSAGES = {
    valueMissing: 'الحقل ده مطلوب.',
    badInput: 'اكتب رقمًا صحيحًا.',
    email: 'اكتب بريدًا صحيحًا.',
    pattern: 'الصيغة غير صحيحة.',
    invalid: 'القيمة غير صحيحة.'
};

/** The Arabic message for a field's current validity, bounds included. */
function arabicValidationMessage(field) {
    const validity = field && field.validity;
    if (!validity) return ARABIC_VALIDATION_MESSAGES.invalid;
    if (validity.valueMissing) return ARABIC_VALIDATION_MESSAGES.valueMissing;
    if (validity.typeMismatch) return field.type === 'email' ? ARABIC_VALIDATION_MESSAGES.email : ARABIC_VALIDATION_MESSAGES.pattern;
    if (validity.badInput) return ARABIC_VALIDATION_MESSAGES.badInput;
    if (validity.patternMismatch) return ARABIC_VALIDATION_MESSAGES.pattern;
    if (validity.tooShort && field.minLength > 0) return `لازم ${toArabicDigits(field.minLength)} حرف على الأقل.`;
    if (validity.tooLong && field.maxLength > 0) return `الحد الأقصى ${toArabicDigits(field.maxLength)} حرف.`;
    return arabicRangeMessage(field);
}

/** Range wording with the field's own min/max, so the number in the message is the real bound. */
function arabicRangeMessage(field, validity = field && field.validity) {
    const min = field && field.getAttribute ? field.getAttribute('min') : null;
    const max = field && field.getAttribute ? field.getAttribute('max') : null;
    if (validity && validity.rangeUnderflow && min != null && min !== '') return `القيمة لازم تكون ${toArabicDigits(min)} أو أكثر.`;
    if (validity && validity.rangeOverflow && max != null && max !== '') return `القيمة لازم تكون ${toArabicDigits(max)} أو أقل.`;
    if (validity && validity.stepMismatch) return 'القيمة مش على الخطوات المسموحة.';
    return ARABIC_VALIDATION_MESSAGES.invalid;
}

/**
 * Put the Arabic wording on every field the browser would otherwise complain about in its own
 * language: `required` on the login, recovery and PIN screens had no custom message at all.
 * The message is cleared as soon as the field is edited, so the bubble is never stale, and only
 * messages this hook set are cleared — a money field keeps its own note.
 */
function installArabicValidationMessages(doc) {
    if (!doc || typeof doc.addEventListener !== 'function' || doc.__arabicValidationReady) return;
    doc.__arabicValidationReady = true;
    doc.addEventListener('invalid', event => {
        const field = /** @type {any} */ (event.target);
        if (!field || typeof field.setCustomValidity !== 'function' || !field.validity) return;
        // A field that already carries a note (a money field's own, or ours from this same
        // check) keeps it; the input/change hook clears ours the moment the value changes.
        if (field.validity.customError) return;
        field.setCustomValidity(arabicValidationMessage(field));
        field.dataset.arabicValidity = '1';
    }, true);
    const clear = event => {
        const field = /** @type {any} */ (event.target);
        if (!field || typeof field.setCustomValidity !== 'function' || field.dataset?.arabicValidity !== '1') return;
        field.setCustomValidity('');
        delete field.dataset.arabicValidity;
    };
    doc.addEventListener('input', clear, true);
    doc.addEventListener('change', clear, true);
}

if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') installArabicValidationMessages(document);

/**
 * Refresh a number field's custom validity from its current value. Empty stays native
 * (required reports valueMissing on its own); an unparseable remnant reports badInput;
 * anything else is handed to the native mirror so min/max/step messages match verbatim.
 * @param {HTMLInputElement} field
 */
function refreshNumberFieldValidity(field) {
    if (!field || typeof field.setCustomValidity !== 'function') return;
    const raw = field.value;
    if (raw === '') { field.setCustomValidity(''); return; }
    if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) || !Number.isFinite(Number(raw))) {
        // A native number field reports badInput here and its message is not reachable
        // programmatically, so the field gets the Arabic one instead of the browser's.
        field.setCustomValidity(ARABIC_VALIDATION_MESSAGES.badInput);
        return;
    }
    const mirror = getNumberFieldMirror();
    for (const attr of ['min', 'max', 'step']) {
        const value = field.getAttribute(attr);
        if (value == null) mirror.removeAttribute(attr); else mirror.setAttribute(attr, value);
    }
    mirror.value = raw;
    const { valid, stepMismatch, rangeUnderflow, rangeOverflow } = mirror.validity;
    // Min, max and required keep the browser's own message. A value that only breaks the step
    // (a third decimal on a money field) gets the clearer two-decimal note when the field shows.
    const onlyStep = !valid && stepMismatch && !rangeUnderflow && !rangeOverflow;
    if (onlyStep && field.getClientRects().length && exceedsTwoDecimals(raw)) {
        field.setCustomValidity(MONEY_TWO_DECIMALS_MESSAGE);
        syncMoneyFieldInlineError(field);
        return;
    }
    // The mirror's own message comes in the browser's language; the range is known here,
    // so the field gets the Arabic wording with the real bound in it.
    if (!valid) { field.setCustomValidity(arabicRangeMessage(field, mirror.validity)); return; }
    // Only a value the field's own min/max/step already accepts reaches this note, so the
    // browser's messages keep priority over it.
    if (field.matches(MONEY_FIELD_SELECTOR) && field.getClientRects().length && exceedsMoneyCeiling(raw)) {
        field.setCustomValidity(moneyCeilingMessage());
        syncMoneyFieldInlineError(field);
        return;
    }
    field.setCustomValidity('');
    syncMoneyFieldInlineError(field);
}

/** Canonicalise a trailing decimal on a complete number, without clearing invalid input. */
function normalizeNumberFieldOnBlur(field) {
    let value = field.value;
    if (/^-?\d+\.$/.test(value)) value = value.slice(0, -1);
    // Keep incomplete input invalid. Clearing it could trigger a default amount.
    if (value !== field.value) field.value = value;
    refreshNumberFieldValidity(field);
}

/** @param {Event} event @returns {HTMLInputElement | null} */
function numberFieldEventTarget(event) {
    const field = /** @type {HTMLInputElement | null} */ (event.target);
    if (!field || typeof field.matches !== 'function' || !field.matches(NUMBER_FIELD_SELECTOR)) return null;
    return field;
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    const sanitizeNumberFieldEvent = event => {
        const field = numberFieldEventTarget(event);
        if (!field) return;
        const next = sanitizeNumberFieldValue(field.value, field.selectionStart);
        if (next.value !== field.value) {
            field.value = next.value;
            try { field.setSelectionRange(next.caret, next.caret); } catch (err) { /* selection unsupported */ }
        }
        refreshNumberFieldValidity(field);
    };
    document.addEventListener('input', event => {
        if (/** @type {InputEvent} */ (event).isComposing) return;
        sanitizeNumberFieldEvent(event);
    }, true);
    document.addEventListener('compositionend', sanitizeNumberFieldEvent, true);
    document.addEventListener('focusout', event => {
        const field = numberFieldEventTarget(event);
        if (field) normalizeNumberFieldOnBlur(field);
    }, true);
    // Programmatic assignments and reset() do not fire input. Recheck immediately
    // before native validation, including implicit Enter and requestSubmit().
    const refreshForm = form => {
        form.querySelectorAll(NUMBER_FIELD_SELECTOR).forEach(field => refreshNumberFieldValidity(field));
    };
    const rejectInvalidSyntax = root => {
        if (!root) return false;
        const fields = root.querySelectorAll(NUMBER_FIELD_SELECTOR);
        for (const field of fields) {
            if (field.disabled || field.value === '') continue;
            if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(field.value)) {
                refreshNumberFieldValidity(field);
                field.reportValidity();
                return true;
            }
        }
        return false;
    };
    // novalidate forms keep their existing business validation, but must never
    // let Number('1e3') turn unsupported exponent entry into a saved amount.
    const rejectExtraDecimals = root => {
        if (!root || typeof root.querySelectorAll !== 'function') return false;
        for (const field of root.querySelectorAll(MONEY_FIELD_SELECTOR)) {
            if (field.disabled || field.value === '') continue;
            // A field nobody can see (a hidden tenant rent box, a collapsed section) must never
            // block the save silently: its leftover value is not what the manager is submitting.
            if (!field.getClientRects().length) continue;
            if (!exceedsTwoDecimals(field.value) && !exceedsMoneyCeiling(field.value)) continue;
            refreshNumberFieldValidity(field);
            // The note sits under the field (inline); a floating bubble would cover the field below it.
            if (typeof field.focus === 'function') field.focus();
            return true;
        }
        return false;
    };
    // The browser's bubble for our two money notes would float over the next field; the inline note replaces it.
    document.addEventListener('invalid', event => {
        const field = /** @type {HTMLInputElement} */ (event.target);
        if (!field || typeof field.matches !== 'function' || !field.matches(MONEY_FIELD_SELECTOR)) return;
        if (field.validationMessage === MONEY_TWO_DECIMALS_MESSAGE || field.validationMessage === moneyCeilingMessage()) {
            event.preventDefault();
            syncMoneyFieldInlineError(field);
        }
    }, true);
    document.addEventListener('submit', event => {
        if (rejectExtraDecimals(event.target) || rejectInvalidSyntax(event.target)) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }, true);
    document.addEventListener('click', event => {
        const target = /** @type {Element} */ (event.target);
        const button = target.closest?.('button, input[type="submit"], input[type="image"]');
        const form = /** @type {HTMLButtonElement | null} */ (button)?.form;
        if (form) refreshForm(form);
        if (button?.id === 'settingsSaveButton' && rejectInvalidSyntax(document.getElementById('settingsModal'))) {
            event.preventDefault();
            event.stopImmediatePropagation();
        }
    }, true);
    document.addEventListener('keydown', event => {
        if (event.key === 'Enter') {
            const form = /** @type {HTMLInputElement} */ (event.target)?.form;
            if (form) refreshForm(form);
        }
    }, true);
    if (typeof HTMLFormElement !== 'undefined') {
        for (const method of ['checkValidity', 'reportValidity', 'requestSubmit']) {
            const native = HTMLFormElement.prototype[method];
            if (typeof native !== 'function') continue;
            HTMLFormElement.prototype[method] = function (...args) {
                refreshForm(this);
                return native.apply(this, args);
            };
        }
    }
    if (typeof HTMLInputElement !== 'undefined') {
        for (const method of ['checkValidity', 'reportValidity']) {
            const native = HTMLInputElement.prototype[method];
            HTMLInputElement.prototype[method] = function (...args) {
                if (this.matches(NUMBER_FIELD_SELECTOR)) refreshNumberFieldValidity(this);
                return native.apply(this, args);
            };
        }
    }

}

function toCents(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

function fmtMoney(value) { return `${fmtMoneyExact(value)} ج.م`; }
function fmtMoneyRaw(value) {
    const amount = Number(value) || 0;
    const whole = Math.round(amount * 100) % 100 === 0;
    return `${whole ? fmtNumRaw(amount) : amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ج.م`;
}

// التعريف الوحيد لـesc في التطبيق كله. أي ملف تاني بيستخدمها من هنا، ومفيش نسخة
// تانية في مكان تاني (كانت فيه نسخة في reports/shared/comparison.js واتشالت).
function esc(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}

function generateId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();

    const bytes = new Uint8Array(16);
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
        crypto.getRandomValues(bytes);
    } else {
        for (let i = 0; i < bytes.length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const recentToasts = new Map();
/** Keep toasts clear of the sticky header controls, whatever height the header has right now. */
function placeToastBelowHeader(container) {
    if (!container || !container.style || typeof document.querySelector !== 'function') return;
    const bodyClasses = document.body && document.body.classList;
    // A sheet sits in the middle of the screen with the dimmed page above it. Anything the toast
    // lands on there is either the sheet's own title bar or a line of its text, so it goes to the
    // empty strip at the very top instead of over the header it used to cover.
    const dialog = document.querySelector('[role="dialog"][aria-modal="true"]:not(.hidden)');
    if (dialog) { container.style.top = ''; return; }
    // بند ٢٥: توست المالك مكانه تحت (قاعدة الـCSS)، والـinline top كان بيغلبها ويغطي الهيدر.
    if (bodyClasses && bodyClasses.contains('owner-mode')) { container.style.top = ''; return; }
    const header = document.querySelector('header.sticky');
    const bottom = header ? Math.ceil(header.getBoundingClientRect().bottom) : 0;
    container.style.top = Math.max(12, bottom + 8) + 'px';
}

// أي خطأ من القاعدة بيتحول لرسالة عربية واحدة مفهومة قبل ما يظهر للمستخدم.
//
// النصوص اللي زي «permission denied for table income» أو «violates row-level
// security policy» أو «relation "x" does not exist» مش رسائل للمستخدم: مابتقولوش
// هو يعمل إيه، وبتكشف شكل النظام الداخلي. القاعدة هنا: النص الخام يتسجل في
// الكونسول بس، والشاشة تشوف رسالة عربية. المترجم ده نقطة واحدة بتمر عليها كل
// رسائل الخطأ (toast وshowSupabaseError)، فأي كود مستقبلي مايقدرش يهرّب نص خام.
const RAW_DB_ERROR_PATTERN = /permission denied|row-level security|violates |duplicate key|relation "|column "|syntax error|invalid input syntax|null value in column|PGRST\d|JWT expired|invalid jwt|not_authenticated|does not exist|could not find the function|schema cache|deadlock|statement timeout|failed to fetch|networkerror/i;
const USER_ERROR_FALLBACK = 'حصل خطأ غير متوقع. حاول تاني، ولو اتكرر ابعتلنا وقت الحادثة.';
const USER_ERROR_OFFLINE = 'تعذر الاتصال بالإنترنت. اتأكد من الشبكة وحاول تاني.';

function isRawDatabaseError(message) {
    return RAW_DB_ERROR_PATTERN.test(String(message || ''));
}

/** نص الخطأ اللي المستخدم يشوفه: عربي دايمًا لو الأصل كان خطأ قاعدة. */
function manzilUserError(message, fallback = USER_ERROR_FALLBACK) {
    const raw = typeof message === 'string' ? message : String(message?.message || '');
    if (!raw) return fallback;
    if (!isRawDatabaseError(raw)) return raw;
    try { console.error('Manzil: خطأ خام من القاعدة اتحوّل لرسالة عربية —', raw); } catch { /* console blocked */ }
    if (typeof isBrowserOffline === 'function') {
        try { if (isBrowserOffline()) return USER_ERROR_OFFLINE; } catch { /* ignore */ }
    }
    return fallback;
}

function toast(msg, type = 'success', action) {
    // رسالة الخطأ بتعدي على المترجم قبل العرض (النجاح/المعلومات زي ما هما).
    if (type === 'error') msg = manzilUserError(msg);
    const toastKey = type + '|' + msg;
    const toastNow = Date.now();
    // Explicit save feedback (success) is never swallowed; only repeated errors/info are deduped.
    const dedupable = type !== 'success' && !action;
    if (dedupable && recentToasts.has(toastKey) && toastNow - recentToasts.get(toastKey) < 3000) return;
    recentToasts.set(toastKey, toastNow);
    if (recentToasts.size > 50) recentToasts.forEach((time, key) => { if (toastNow - time >= 3000) recentToasts.delete(key); });
    // الشكل من الـDesign System (.ds-toast)، والنص والسلوك زي ما هما: نفس الرسائل،
    // نفس مدة الظهور، نفس منع التكرار. الحالة مش لون لوحدها، معاها أيقونة.
    const variants = { success: 'ds-toast', error: 'ds-toast ds-toast--danger', info: 'ds-toast ds-toast--info' };
    const hasAction = !!(action && action.label && typeof action.onClick === 'function');
    const el = document.createElement('div');
    el.className = `toast ${variants[type]||variants.info}${hasAction ? ' ds-toast--stack' : ''} pointer-events-auto`;
    el.textContent = msg;
    const dismiss = () => { el.style.opacity = '0'; el.style.transition = 'all 0.3s'; setTimeout(() => el.remove(), 300); };
    if (hasAction) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'toast-action block mx-auto mt-2 min-h-[44px] px-4 rounded-xl bg-white/20 font-black underline';
        button.textContent = action.label;
        button.addEventListener('click', () => { dismiss(); action.onClick(); });
        el.appendChild(button);
    }
    const toastContainer = document.getElementById('toastContainer');
    placeToastBelowHeader(toastContainer);
    toastContainer.appendChild(el);
    setTimeout(dismiss, hasAction ? 7000 : 2500);
}

const OFFLINE_SAVE_MESSAGE = 'لا يوجد اتصال بالإنترنت. لم يُحفظ أي تغيير. أعد المحاولة عند عودة الاتصال.';

function isBrowserOffline() {
    return typeof navigator !== 'undefined' && navigator.onLine === false;
}

// Shared gate for every explicit change to building data. navigator.onLine only says the
// browser has no network: it cannot prove the server is reachable, so an online browser can
// still fail and is handled by each call's own error path.
function requireOnlineForWrite() {
    if (!isBrowserOffline()) return true;
    if (typeof updateOfflineBanner === 'function') updateOfflineBanner();
    toast(OFFLINE_SAVE_MESSAGE, 'error');
    return false;
}

/* نافذة تأكيد واحدة للتطبيق بدل confirm()/prompt() بتاعة المتصفح: نفس الشكل على الموبايل
   والديسكتوب، زر إغلاق فوق، Escape والخلفية بيقفلوا (عن طريق closeModal)، وزر التأكيد بلون الخطر.
   اللي مفتوح دلوقتي محفوظ هنا، وappConfirmAccept هو اللي بيحلّه بالقيمة اللي المتصل مستنيها. */
let appConfirmPending = null;

function appConfirmIsOpen() { return appConfirmPending !== null; }

/* بترجّع Promise: true لو اتأكد، false لو اتقفلت من غير تأكيد.
   ولما يكون السبب مطلوب (needsReason) بترجّع نص السبب أو null. */
function appConfirmRecord(options) {
    const opts = options || {};
    const needsReason = opts.needsReason === true;
    const modal = typeof document !== 'undefined' ? document.getElementById('appConfirmModal') : null;
    if (!modal) return Promise.resolve(needsReason ? null : false);
    // نافذة واحدة بس: لو فيه واحدة مفتوحة بتتقفل كإلغاء قبل ما الجديدة تفتح.
    const stale = appConfirmPending;
    if (stale) { appConfirmPending = null; stale.resolve(stale.needsReason ? null : false); }
    const title = document.getElementById('appConfirmTitle');
    const message = document.getElementById('appConfirmMessage');
    const reasonWrap = document.getElementById('appConfirmReasonWrap');
    const reason = /** @type {HTMLTextAreaElement} */ (document.getElementById('appConfirmReason'));
    const submit = /** @type {HTMLButtonElement} */ (document.getElementById('appConfirmSubmit'));
    if (title) title.textContent = opts.title || 'تأكيد الحذف';
    // نبرة الرسالة: الحذف خطر (أحمر)، والحركة المالية العادية محايدة.
    if (message) {
        message.textContent = opts.message || '';
        const danger = opts.tone !== 'neutral';
        if (message.classList) {
            message.classList.toggle('app-confirm-message', danger);
            message.classList.toggle('ds-confirm__message', danger);
        }
    }
    if (reasonWrap) reasonWrap.classList.toggle('hidden', !needsReason);
    if (reason) {
        reason.value = '';
        // نص السبب بيتغيّر مع نوع العملية (حذف/تحويل) بدل ما يفضل «سبب الحذف» دايمًا.
        const reasonLabel = opts.reasonLabel || 'سبب الحذف (إلزامي، هيتسجل في سجل التدقيق)';
        reason.setAttribute('aria-label', reasonLabel);
        reason.setAttribute('placeholder', reasonLabel);
    }
    if (submit) {
        submit.textContent = opts.acceptLabel || 'تأكيد الحذف';
        submit.disabled = needsReason;
        // الحركة المالية العادية مش خطر: الزر الأساسي مش أحمر.
        const neutral = opts.tone === 'neutral';
        submit.classList.toggle('ds-btn--danger', !neutral);
        submit.classList.toggle('ds-btn--primary', neutral);
    }
    return new Promise(resolve => {
        appConfirmPending = { needsReason, resolve };
        if (typeof openModal === 'function') openModal('appConfirmModal');
        else { modal.classList.remove('hidden'); modal.classList.add('flex'); modal.removeAttribute('inert'); modal.setAttribute('aria-hidden', 'false'); }
        // في العمليات المالية الافتراضي هو الإلغاء: التركيز على الإغلاق، فـEnter
        // ما بينفّذش حركة بالغلط.
        const closeBtn = typeof modal.querySelector === 'function'
            ? /** @type {HTMLElement|null} */ (modal.querySelector('.ds-modal__close'))
            : null;
        const focusTarget = opts.focusCancel === true ? (closeBtn || submit) : (needsReason ? reason : submit);
        const doFocus = () => { if (focusTarget && typeof focusTarget.focus === 'function') focusTarget.focus(); };
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(doFocus); else doFocus();
    });
}

/* بتقفل النافذة بجواب واحد بس، وبتفضّي الحالة قبل closeModal علشان مفيش حل مرتين. */
function appConfirmResolve(value) {
    const pending = appConfirmPending;
    if (!pending) return false;
    appConfirmPending = null;
    if (typeof closeModal === 'function') closeModal('appConfirmModal');
    pending.resolve(value);
    return true;
}

/* الزرار بيعكس الشرط بصريًا: مقفول لحد ما السبب يبقى ٣ حروف على الأقل. */
function appConfirmReasonInput() {
    const pending = appConfirmPending;
    if (!pending || !pending.needsReason) return;
    const reason = /** @type {HTMLTextAreaElement} */ (document.getElementById('appConfirmReason'));
    const submit = /** @type {HTMLButtonElement} */ (document.getElementById('appConfirmSubmit'));
    const valid = reason ? String(reason.value || '').trim().length >= 3 : false;
    if (submit) submit.disabled = !valid;
}

/* زر التأكيد: السبب المطلوب لازم ٣ حروف على الأقل، ولو أقل النافذة بتفضل مفتوحة. */
function appConfirmAccept() {
    const pending = appConfirmPending;
    if (!pending) return;
    if (!pending.needsReason) { appConfirmResolve(true); return; }
    const reason = /** @type {HTMLTextAreaElement} */ (document.getElementById('appConfirmReason'));
    const trimmed = reason ? String(reason.value || '').trim() : '';
    if (trimmed.length < 3) {
        toast('لازم تكتب سبب الحذف (٣ حروف على الأقل).', 'error');
        if (reason && typeof reason.focus === 'function') reason.focus();
        return;
    }
    appConfirmResolve(trimmed);
}

/* closeModal بينده الدالة دي لما النافذة تتقفل بالـX أو Escape أو الخلفية: يعني إلغاء. */
function appConfirmModalClosed() {
    const pending = appConfirmPending;
    if (!pending) return;
    appConfirmPending = null;
    pending.resolve(pending.needsReason ? null : false);
}

/* حماية إجبارية: سبب الحذف لازم نص حقيقي مكتوب. أي حاجة تانية (Promise من نداء قديم من غير
   await، أو undefined، أو كائن) معناها إن الحذف يتوقف فورًا بدل ما يعدّي بسبب مش صحيح.
   الحادثة اللي حصلت فعلًا: كود متزامن استلم Promise واعتبره سببًا وكمّل الحذف. */
function isValidDeletionReason(value) {
    return typeof value === 'string' && value.trim().length >= 3;
}

function confirmRecordDeletion(label) {
    return appConfirmRecord({
        title: 'تأكيد الحذف',
        message: `سيتم حذف ${label} نهائيًا من السجلات والتقارير، ولا يمكن التراجع عن هذا الإجراء.`,
        acceptLabel: 'حذف نهائي'
    });
}

/* حذف تحصيل أو مصروف بيغيّر الخزنة والتقارير، فبنسأل عن سبب مكتوب ونسجّله في سجل التدقيق
   مع تفاصيل السجل. الإلغاء أو سبب فاضي = مفيش حذف. */
function promptRecordDeletionReason(label) {
    return appConfirmRecord({
        title: 'سبب الحذف',
        message: `سبب حذف ${label} إلزامي، وهيتسجل في سجل التدقيق مع تفاصيل السجل.`,
        needsReason: true,
        acceptLabel: 'تأكيد الحذف'
    });
}

/* تاريخ + وقت لسجل العمليات: المراجعة محتاجة تعرف العملية حصلت الساعة كام، مش اليوم بس. */
function formatDateTime(iso) { if (!iso) return ''; try { const d = new Date(iso); const tz = (typeof APP_TIME_ZONE === 'string' && APP_TIME_ZONE) ? APP_TIME_ZONE : 'Africa/Cairo'; const loc = (typeof rawDigitsDepth !== 'undefined' && rawDigitsDepth > 0) ? 'ar-EG-u-nu-latn' : 'ar-EG'; if (Number.isNaN(d.getTime())) return ''; return d.toLocaleDateString(loc,{timeZone: tz, year:'numeric',month:'short',day:'numeric'}) + ' · ' + d.toLocaleTimeString(loc,{timeZone: tz, hour:'numeric', minute:'2-digit'}); } catch(e){ return ''; } }
function formatDate(iso) { if (!iso) return ''; try { const d = new Date(iso); const tz = (typeof APP_TIME_ZONE === 'string' && APP_TIME_ZONE) ? APP_TIME_ZONE : 'Africa/Cairo'; return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString((typeof rawDigitsDepth !== 'undefined' && rawDigitsDepth > 0) ? 'ar-EG-u-nu-latn' : 'ar-EG',{timeZone: tz, year:'numeric',month:'short',day:'numeric'}); } catch(e){ return ''; } }
/* Current time for every month, arrears and due-date calculation. The device clock is not trusted:
   the date is read in Africa/Cairo whatever the device timezone is, and when the device clock is
   far from the server clock (Date header of a Supabase response) the server time is used instead.
   The returned Date carries the Cairo wall clock in its local fields, so getFullYear, getMonth and
   getDate keep working with the month deadlines built from new Date(year, month, day). */
const APP_TIME_ZONE = 'Africa/Cairo';
const CLOCK_SKEW_LIMIT_MS = 5 * 60 * 1000;
let clockOffsetMs = 0;
const CAIRO_CLOCK_FORMAT = new Intl.DateTimeFormat('en-GB', { timeZone: APP_TIME_ZONE, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });

/** @param {number} [instantMs] real instant; defaults to the corrected device clock */
function appNow(instantMs) {
    const instant = Number.isFinite(instantMs) ? Number(instantMs) : new Date().getTime() + clockOffsetMs;
    /** @type {Record<string, number>} */
    const p = {};
    CAIRO_CLOCK_FORMAT.formatToParts(new Date(instant)).forEach(part => { if (part.type !== 'literal') p[part.type] = Number(part.value); });
    return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second, ((instant % 1000) + 1000) % 1000);
}

/** Calendar day (YYYY-MM-DD) in Cairo. Read from the local fields of appNow(), which carry the Cairo
    wall clock, never from toISOString(): that converts through the device timezone and flips the day early or late. */
function appDayKey(now = appNow()) {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

/** Month key (YYYY-MM) in Cairo, read from the local fields of appNow(). */
function appMonthKey(now = appNow()) {
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

/**
 * The month a new apartment's first subscription rate starts from, read on the Cairo clock.
 * A device in another timezone used to start the price a month early when the apartment was
 * created just after Cairo midnight.
 */
function residentFirstRateMonthKey(billingStartMonth, now = appNow()) {
    const createdMonthKey = `${appMonthKey(now)}-01`;
    const start = normalizeBillingStartMonth(billingStartMonth);
    return start && start < createdMonthKey ? start : createdMonthKey;
}

/** Sets the offset between the server and the device. Differences under the limit are ignored. */
function applyServerClock(serverMs, deviceMs) {
    const skew = Number(serverMs) - Number(deviceMs);
    const next = Number.isFinite(skew) && Math.abs(skew) > CLOCK_SKEW_LIMIT_MS ? skew : 0;
    const changed = next !== clockOffsetMs;
    clockOffsetMs = next;
    renderClockSkewWarning();
    return changed;
}

function renderClockSkewWarning() {
    if (typeof document === 'undefined' || !document.body) return;
    let bar = document.getElementById('clockSkewWarning');
    if (!clockOffsetMs) { bar?.remove(); return; }
    const minutes = Math.round(Math.abs(clockOffsetMs) / 60000);
    const amount = minutes >= 2880 ? `${fmtNum(Math.round(minutes / 1440))} يوم` : minutes >= 120 ? `${fmtNum(Math.round(minutes / 60))} ساعة` : `${fmtNum(minutes)} دقيقة`;
    const direction = clockOffsetMs > 0 ? 'متأخرة' : 'متقدمة';
    if (!bar) {
        bar = document.createElement('div');
        bar.id = 'clockSkewWarning';
        bar.setAttribute('role', 'alert');
        document.body.prepend(bar);
    }
    bar.innerHTML = '';
    const text = document.createElement('span');
    text.textContent = `ساعة جهازك ${direction} عن الوقت الحقيقي بحوالي ${amount}. الحساب بالوقت الصحيح، وصحّح التاريخ والوقت في الجهاز.`;
    const close = document.createElement('button');
    close.type = 'button';
    close.setAttribute('aria-label', 'إغلاق');
    close.textContent = '×';
    close.addEventListener('click', () => bar.remove());
    bar.append(text, close);
}

/** Reads the server time from the Date header of a Supabase response (PostgREST exposes it to the browser).
    Only runs with a signed-in session: the request is then a normal 200, never a 401 in the console. */
async function syncServerClock(accessToken) {
    const token = accessToken || (typeof activeSession !== 'undefined' && activeSession?.access_token) || '';
    if (!token || typeof fetch !== 'function' || typeof SUPABASE_URL === 'undefined' || typeof SUPABASE_PUBLISHABLE_KEY === 'undefined') return false;
    try {
        const sent = new Date().getTime();
        const response = await fetch(`${SUPABASE_URL}/rest/v1/profiles?select=id&limit=0`, { method: 'HEAD', cache: 'no-store', headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${token}` } });
        const received = new Date().getTime();
        const header = response.headers.get('date');
        const serverMs = header ? Date.parse(header) : NaN;
        if (!Number.isFinite(serverMs)) return false;
        // The header has one-second resolution; compare it with the middle of the round trip.
        const changed = applyServerClock(serverMs + 500, (sent + received) / 2);
        if (changed && typeof renderAll === 'function') renderAll();
        return true;
    } catch (_error) {
        return false;
    }
}
// الحزمة بتتحمّل بعد DOMContentLoaded (js/shell-loader.js): لو الصفحة خلصت بنشغّل المؤقّت على طول.
function startServerClockSync() { setInterval(() => syncServerClock(), 30 * 60 * 1000); }
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startServerClockSync, { once: true });
    else if (document.readyState === 'interactive' || document.readyState === 'complete') startServerClockSync();
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncServerClock(); });
}

/* الشهر الحالي والنسبة والمتأخرات كلها تُحسب لحظة الرسم. تطبيق مفتوح على جهاز الكمبيوتر ليلة رأس الشهر
   كان يفضل شايف «نوفمبر» في ملخص الشهر الحالي بينما عم عبده، اللي بيحسب لحظة السؤال، يقول «ديسمبر».
   نقارن يوم القاهرة عند كل مزامنة ساعة وعند الرجوع للتطبيق وكل دقيقة، ونعيد الرسم بس لما اليوم يتغير فعلاً. */
let lastRenderedDayKey = null;
function refreshOnCairoDayChange() {
    if (typeof document === 'undefined' || typeof appDayKey !== 'function') return false;
    const day = appDayKey();
    if (lastRenderedDayKey === null) { lastRenderedDayKey = day; return false; }
    if (day === lastRenderedDayKey) return false;
    // نموذج مفتوح يملك الشاشة: ما نرسمش تحته. نحاول تاني في الدورة اللي بعدها.
    const openDialogs = typeof document.querySelectorAll === 'function'
        ? Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]'))
        : [];
    if (openDialogs.some(dialog => !dialog.classList.contains('hidden'))) return false;
    lastRenderedDayKey = day;
    if (typeof renderAll === 'function') renderAll();
    return true;
}
function startCairoDayWatch() {
    refreshOnCairoDayChange();
    setInterval(refreshOnCairoDayChange, 60 * 1000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') refreshOnCairoDayChange(); });
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startCairoDayWatch, { once: true });
    else if (document.readyState === 'interactive' || document.readyState === 'complete') startCairoDayWatch();
}

function getCurrentMonth() { const d = appNow(); return `${monthsNames[d.getMonth()]} ${d.getFullYear()}`; }

/** أسماء فيها لقب قبل الشرطة: «أ / محمود» و«د/محمد» بيتعرضوا بنفس المسافة «أ/محمود».
    التوحيد في العرض بس — الاسم المخزّن ما بيتغيّرش. */
function formatPersonName(name) {
    return String(name ?? '').replace(/\s*\/\s*/g, '/').trim();
}

function formatApartmentLabel(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return 'شقة —';
    // Apartment numbers stay as stored, in Latin digits, exactly as the lists and receipts showed them before.
    return /^شقة(?:\s|$)/.test(raw) ? raw : `شقة ${raw}`;
}

/** The same label on screen, where every displayed number uses Arabic-Indic digits. Receipts and
    stored records keep formatApartmentLabel and stay Latin. */
function formatApartmentLabelArabic(value) {
    return toArabicDigits(formatApartmentLabel(value));
}

/** ليبل الشقة في رسالة بتطلع للمستأجر أو المالك: عربي دايمًا، ولو النص اتبنى جوّه withRawDigits كمان. */
function formatApartmentLabelMessage(value) {
    return toArabicDigitsMessage(formatApartmentLabel(value));
}

function stripIncomeBatchNote(notes) {
    const text = String(notes || '').trim();
    const match = text.match(/^دفعة موزعة\s+[A-Z0-9]+\s+\(\d+\/\d+\)(?:\s*·\s*([\s\S]*))?$/i);
    return match ? String(match[1] || '').trim() : text;
}

function sortMonthLabels(labels) {
    return Array.from(new Set((labels || []).filter(Boolean))).sort((a, b) => {
        const keyA = monthLabelToKey(a) || '';
        const keyB = monthLabelToKey(b) || '';
        return keyA.localeCompare(keyB);
    });
}

// Filters read newest first: a month list is scanned from the month you are in
// backwards, never alphabetically.
function sortMonthLabelsDesc(labels) {
    // Two labels can name the same month with different digits («نوفمبر ٢٠٢٦» vs «نوفمبر 2026»);
    // the filter must offer that month once.
    const seen = new Set();
    return sortMonthLabels(labels).reverse().filter(label => {
        const key = monthLabelToKey(label) || label;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

const INCOME_PAYMENT_METHOD_LABELS = Object.freeze({
    cash: 'نقدًا',
    wallet: 'محفظة إلكترونية',
    instapay: 'InstaPay',
    bank_transfer: 'تحويل بنكي'
});

const INCOME_PURPOSE_LABELS = Object.freeze({
    subscription: 'اشتراك شهري',
    services: 'أخرى',
    development: 'تطوير',
    emergency: 'صيانة طارئة',
    penalty: 'أخرى',
    donation: 'أخرى',
    other: 'أخرى',
    settlement: 'سداد تسوية'
});

const INCOME_PURPOSE_FORM_CODES = Object.freeze(['subscription', 'development', 'emergency', 'settlement', 'other']);

const INCOME_PURPOSE_DEFAULT_CASH_ACCOUNT = Object.freeze({
    subscription: 'main',
    services: 'main',
    development: 'development',
    emergency: 'emergency',
    penalty: 'main',
    donation: 'main',
    other: 'main',
    settlement: 'main'
});

const INCOME_PURPOSE_LOCKED_CASH_ACCOUNT = Object.freeze({
    subscription: true,
    services: false,
    development: true,
    emergency: true,
    penalty: true,
    donation: true,
    other: false,
    settlement: false
});

function normalizeIncomePurpose(purpose) {
    const value = String(purpose || '').trim();
    return Object.prototype.hasOwnProperty.call(INCOME_PURPOSE_LABELS, value) ? value : 'subscription';
}

function getIncomePurposeLabel(purpose) {
    return INCOME_PURPOSE_LABELS[normalizeIncomePurpose(purpose)];
}

function getIncomePurposeFormCode(purpose) {
    const normalized = normalizeIncomePurpose(purpose);
    return INCOME_PURPOSE_FORM_CODES.includes(normalized) ? normalized : 'other';
}

function isSubscriptionIncome(payment) {
    return normalizeIncomePurpose(payment?.purposeCode) === 'subscription';
}

/** رقم الإيصال اللي المستأجر شافه في رسالته: مرجع الدفعة الموزعة لو الحركة جزء منها، وإلا أول ١٢ حرف من رقم الحركة.
    مرجع واحد للرسالة ولوحة التفاصيل، عشان الرقمين ما يختلفوش. */
function incomeReceiptReference(item) {
    const match = String(item?.notes || '').match(/دفعة موزعة\s+([A-Z0-9]+)/i);
    if (match) return match[1];
    return String(item?.id || '').replace(/[^a-z0-9]/gi, '').slice(0, 12).toUpperCase();
}


function getIncomePurposeCashAccount(purpose) {
    return INCOME_PURPOSE_DEFAULT_CASH_ACCOUNT[getIncomePurposeFormCode(purpose)];
}

function isIncomePurposeCashAccountLocked(purpose) {
    return INCOME_PURPOSE_LOCKED_CASH_ACCOUNT[getIncomePurposeFormCode(purpose)] === true;
}

function populateIncomePurposeOptions(select, selectedPurpose = '') {
    if (!select) return;
    const current = getIncomePurposeFormCode(selectedPurpose);
    select.innerHTML = INCOME_PURPOSE_FORM_CODES
        .map(purpose => '<option value="' + esc(purpose) + '">' + esc(INCOME_PURPOSE_LABELS[purpose]) + '</option>')
        .join('');
    select.value = current;
}

const DEFAULT_PAYMENT_SETTINGS = Object.freeze({
    cash: { enabled: true },
    wallet: { enabled: true, provider: '', accountName: '', number: '' },
    instapay: { enabled: true, accountName: '', address: '' },
    bank_transfer: { enabled: true, bankName: '', accountName: '', accountNumber: '', iban: '' }
});

/** مبنى جديد لم يُضبط بعد: وسائل الدفع الإلكترونية المفعّلة بلا أي بيانات تُعرض موقوفة،
 *  حتى لا يمنع أول حفظ للإعدادات بسبب حقول فارغة. المباني القائمة تبقى كما هي تمامًا. */
function applyNewBuildingPaymentDefaults(settings, isNewBuilding) {
    const normalized = normalizePaymentSettings(settings);
    const empty = (method, fields) => fields.every(field => !String(method[field] || '').trim());
    const walletEmpty = empty(normalized.wallet, ['provider', 'accountName', 'number']);
    const instapayEmpty = empty(normalized.instapay, ['accountName', 'address']);
    const bankEmpty = empty(normalized.bank_transfer, ['bankName', 'accountName', 'accountNumber', 'iban']);
    // إعدادات لم يلمسها أحد (الثلاث وسائل مفعّلة وفارغة كما في الافتراضي) تُعرض موقوفة حتى لو كان للمبنى تحصيلات.
    const untouched = normalized.wallet.enabled && normalized.instapay.enabled && normalized.bank_transfer.enabled && walletEmpty && instapayEmpty && bankEmpty;
    if (isNewBuilding !== true && !untouched) return normalized;
    if (normalized.wallet.enabled && walletEmpty) normalized.wallet.enabled = false;
    if (normalized.instapay.enabled && instapayEmpty) normalized.instapay.enabled = false;
    if (normalized.bank_transfer.enabled && bankEmpty) normalized.bank_transfer.enabled = false;
    return normalized;
}

function normalizePaymentSettings(value) {
    const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    const text = (input, max = 120) => String(input ?? '').trim().slice(0, max);
    const method = key => source[key] && typeof source[key] === 'object' && !Array.isArray(source[key])
        ? source[key]
        : {};
    const cash = method('cash');
    const wallet = method('wallet');
    const instapay = method('instapay');
    const bank = method('bank_transfer');
    return {
        cash: { enabled: cash.enabled !== false },
        wallet: {
            enabled: wallet.enabled !== false,
            provider: text(wallet.provider, 60),
            accountName: text(wallet.accountName, 120),
            number: text(wallet.number, 32)
        },
        instapay: {
            enabled: instapay.enabled !== false,
            accountName: text(instapay.accountName, 120),
            address: text(instapay.address, 120)
        },
        bank_transfer: {
            enabled: bank.enabled !== false,
            bankName: text(bank.bankName, 100),
            accountName: text(bank.accountName, 120),
            accountNumber: text(bank.accountNumber, 48),
            iban: text(bank.iban, 64)
        }
    };
}

function getIncomePaymentMethodLabel(method) {
    return INCOME_PAYMENT_METHOD_LABELS[method] || 'غير محدد';
}

function isIncomePaymentMethodEnabled(method) {
    if (!Object.prototype.hasOwnProperty.call(INCOME_PAYMENT_METHOD_LABELS, method)) return false;
    const settings = normalizePaymentSettings(state.paymentSettings);
    return settings[method]?.enabled === true;
}

function populatePaymentMethodOptions(select, selectedMethod = '', preserveUnavailable = false) {
    if (!select) return;
    const current = String(selectedMethod || '');
    const settings = normalizePaymentSettings(state.paymentSettings);
    const options = Object.entries(INCOME_PAYMENT_METHOD_LABELS)
        .filter(([method]) => settings[method]?.enabled || (preserveUnavailable && method === current))
        .map(([method, label]) => {
            const unavailable = !settings[method]?.enabled;
            const suffix = unavailable ? ' (غير مفعّل حاليًا)' : '';
            return '<option value="' + esc(method) + '">' + esc(label + suffix) + '</option>';
        });
    select.innerHTML = '<option value="">اختر طريقة الدفع</option>' + options.join('');
    if (current && options.length) select.value = current;
}

function getSubscriptionDueDeadline(monthLabel) {
    const key = monthLabelToKey(monthLabel);
    if (!key) return null;
    const [year, month] = key.split('-').map(Number);
    const dueDay = Math.min(28, Math.max(1, Number(state.subscriptionDueDay) || 1));
    const graceDays = Math.min(31, Math.max(0, Number(state.subscriptionGraceDays) || 0));
    const deadline = new Date(year, month - 1, dueDay + graceDays + 1, 0, 0, 0, 0);
    return Number.isNaN(deadline.getTime()) ? null : deadline;
}

function isSubscriptionMonthOverdue(monthLabel, now = appNow()) {
    const deadline = getSubscriptionDueDeadline(monthLabel);
    const current = now instanceof Date ? now : new Date(now);
    return Boolean(deadline && Number.isFinite(current.getTime()) && current >= deadline);
}

const MS_PER_DAY = 86400000;

function getSubscriptionDueDate(monthLabel) {
    const key = monthLabelToKey(monthLabel);
    if (!key) return null;
    const [year, month] = key.split('-').map(Number);
    const dueDay = Math.min(28, Math.max(1, Number(state.subscriptionDueDay) || 1));
    const due = new Date(year, month - 1, dueDay, 0, 0, 0, 0);
    return Number.isNaN(due.getTime()) ? null : due;
}

// Overdue days are counted from the month label plus the due day plus the grace
// period (never from the payment date), so every screen shows the same figure.
function getSubscriptionOverdueDays(monthLabel, now = appNow()) {
    const deadline = getSubscriptionDueDeadline(monthLabel);
    const current = now instanceof Date ? now : new Date(now);
    if (!deadline || !Number.isFinite(current.getTime()) || current < deadline) return 0;
    return Math.floor((current.getTime() - deadline.getTime()) / MS_PER_DAY) + 1;
}

function formatOverdueDuration(days) {
    const value = Math.max(0, Math.floor(Number(days) || 0));
    if (value <= 0) return '';
    if (value === 1) return 'يوم واحد';
    if (value === 2) return 'يومان';
    const arabic = fmtNumMessage(value);
    if (value <= 10) return `${arabic} أيام`;
    return `${arabic} يومًا`;
}

const MANZIL_THEME_LIST = ['dark', 'light'];
const MANZIL_THEME_NAMES = { dark:'ليلي', light:'نهاري' };
const MANZIL_THEME_COLORS = { dark:'#0b1020', light:'#f3f6fc' };

/** نهاري أو ليلي فقط. أي قيمة قديمة أو غير معروفة (زمردي، محيطي...) تُقرأ كليلي دون تعديل المخزَّن؛ الفارغ يبقى null. */
function normalizeThemeName(value) {
    if (value === null || value === undefined || value === '') return null;
    return value === 'light' ? 'light' : 'dark';
}

/** الأسماء الافتراضية اللي بتتكتب في buildings.manager_name لما المدير مايكتبش اسمه.
    الورق الرسمي لازم يطلع باسم صاحبه، مش باسم النظام. */
const MANZIL_DEFAULT_MANAGER_NAMES = ['مدير النظام', 'مدير العمارة'];

/** الاسم اللي يتخزّن في buildings.manager_name: الاسم الحقيقي فقط. الاسمان الافتراضيان يتحوّلان لفاضي. */
function storableManagerName(value) {
    const name = String(value || '').trim();
    return MANZIL_DEFAULT_MANAGER_NAMES.includes(name) ? '' : name;
}

/** اسم المدير للمالك: الاسم الحقيقي المخزّن فقط (ماينفعش اسم حساب المالك نفسه)، وإلا «مدير العمارة». */
function ownerFacingManagerName() {
    return storableManagerName(typeof state !== 'undefined' && state && state.managerName) || 'مدير العمارة';
}

/** اسم المدير للعرض والطباعة: الاسم الحقيقي، وإلا اسم الحساب، وإلا القيمة الافتراضية. */
function managerDisplayName(fallback = '—') {
    const name = String((typeof state !== 'undefined' && state && state.managerName) || '').trim();
    const account = typeof currentProfileName === 'string' ? currentProfileName.trim() : '';
    if (name && !MANZIL_DEFAULT_MANAGER_NAMES.includes(name)) return name;
    if (account && !MANZIL_DEFAULT_MANAGER_NAMES.includes(account)) return account;
    return name || fallback;
}

function resolveUserTheme(buildingTheme, profileTheme, role) {
    if (role === 'owner') {
        const own = normalizeThemeName(profileTheme);
        if (own) return own;
    }
    return normalizeThemeName(buildingTheme) || 'dark';
}

function applyThemeToDocument(theme) {
    const next = normalizeThemeName(theme) || 'dark';
    /* <html> كمان: ui-prefs.js بيحط الثيم عليه قبل أول رسم، فلازم الاتنين يتغيروا مع بعض */
    document.documentElement.setAttribute('data-theme', next);
    document.body.setAttribute('data-theme', next);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', MANZIL_THEME_COLORS[next]);
    updateQuickThemeButton(next);
    return next;
}

/** زر واحد بأيقونة واحدة تقول الوضع الحالي: شمس واضحة في النهاري، وقمر واضح في الليلي.
    الأيقونتان SVG مرسومتان هنا لا خطًا من مكتبة، لأن شمس Font Awesome على 14 بكسل تُقرأ كترس
    الإعدادات تمامًا، فيظهر في الهيدر ترسان متطابقان. */
function updateQuickThemeButton(theme) {
    if (typeof document.getElementById !== 'function') return;
    const icon = document.getElementById('quickThemeIcon');
    const button = document.getElementById('quickThemeBtn');
    if (!icon || !button) return;
    const isLight = theme === 'light';
    icon.className = 'quick-theme-icon ' + (isLight ? 'is-sun' : 'is-moon');
    button.setAttribute('data-mode', isLight ? 'light' : 'dark');
    const actionLabel = isLight ? 'التبديل إلى الوضع الليلي' : 'التبديل إلى الوضع النهاري';
    button.setAttribute('aria-label', actionLabel);
    button.setAttribute('title', actionLabel);
}

function toggleQuickTheme() {
    /* <html> هو مصدر الحقيقة: ui-prefs.js بيكتبه قبل أول رسم، و<body> مبقاش مصدر لأي حاجة */
    const current = normalizeThemeName(document.documentElement.getAttribute('data-theme'))
        || normalizeThemeName(typeof state !== 'undefined' && state ? state.currentTheme : null)
        || 'dark';
    const next = current === 'light' ? 'dark' : 'light';
    if (currentUserRole === 'owner' && typeof setOwnerTheme === 'function') return setOwnerTheme(next);
    return setTheme(next);
}

let state = {
    buildingName:'', managerName:'', managerPhone:'', buildingCity:'', buildingLatitude:null, buildingLongitude:null, defaultSubscription:0, startingBalance:0,
    floorCount:0, apartmentsPerFloor:0,
    paymentSettings: normalizePaymentSettings(DEFAULT_PAYMENT_SETTINGS),
    subscriptionDueDay:1, subscriptionGraceDays:0, paymentAllocationPolicy:'oldest_first',
    arrearsRemindersEnabled:true, arrearsReminderDay:5,
    currentTheme:'dark',
    residents:[], income:[], expenses:[], notices:[], ownerNotifications:[], managerNotifications:[], auditLogs:[],
    adjustments: [],
    cashAccountBalances: { main: 0, development: 0, emergency: 0 }, cashTransfers: [], lastUpdated:0
};
const DEFAULT_RECEIPT_THANK_YOU = 'شكراً لالتزامكم، ونسعد دائماً بخدمتكم.';
// NULL means the building has not migrated its legacy device-only value yet.
state.receiptThankYouTemplate = state.receiptThankYouTemplate ?? null;
state.reminderMessageTemplate = state.reminderMessageTemplate ?? null;
function getReceiptSettingsKey() {
    const buildingId = typeof activeBuildingId === 'undefined' ? 'default' : (activeBuildingId || 'default');
    return `manzil:${buildingId}:receipt-thank-you`;
}
function getReceiptThankYouMessage() {
    if (state.receiptThankYouTemplate !== null && state.receiptThankYouTemplate !== undefined) {
        return String(state.receiptThankYouTemplate).trim() || DEFAULT_RECEIPT_THANK_YOU;
    }
    try { return String(localStorage.getItem(getReceiptSettingsKey()) || '').trim() || DEFAULT_RECEIPT_THANK_YOU; }
    catch { return DEFAULT_RECEIPT_THANK_YOU; }
}

const DEFAULT_REMINDER_TEMPLATE = 'مرحباً {name}،\nنذكركم بسداد مستحقات {building}.\nإجمالي المتأخرات: {amount} ج.م ({count_label}).\nالشهور المستحقة: {months}\nشكراً لتعاونكم.';
// Three ready-made voices for the arrears reminder. «رسمي» is the long-standing default text, so nothing changes until the manager picks another one.
const REMINDER_TONES = {
    gentle: {
        label: 'لطيف',
        hint: 'دافي وعلى قد الذوق',
        template: 'أهلاً {name} 🌷\nبس تذكير بسيط بمستحقات {building}: {amount} ج.م ({count_label}).\nالشهور: {months}\nلو ينفع تسددها في أقرب وقت يبقى جميل، وتسلم على ذوقك.'
    },
    formal: {
        label: 'رسمي',
        hint: 'محترم ومباشر',
        template: DEFAULT_REMINDER_TEMPLATE
    },
    firm: {
        label: 'حازم',
        hint: 'واضح وبدون لف',
        template: '{name}، المطلوب سداده في {building}: {amount} ج.م عن {count_label} ({months}).\nلازم يتسدد في أقرب وقت عشان مصاريف العمارة تمشي.\nلو عندك ظرف عرّفنا النهارده.'
    }
};
const DEFAULT_REMINDER_TONE = 'formal';
function getReminderToneKey() {
    const buildingId = typeof activeBuildingId === 'undefined' ? 'default' : (activeBuildingId || 'default');
    return 'manzil:' + buildingId + ':arrears-reminder-tone';
}
function getReminderTone() {
    try {
        const value = String(localStorage.getItem(getReminderToneKey()) || '');
        return Object.prototype.hasOwnProperty.call(REMINDER_TONES, value) ? value : DEFAULT_REMINDER_TONE;
    } catch {
        return DEFAULT_REMINDER_TONE;
    }
}
function setReminderTone(tone) {
    if (!Object.prototype.hasOwnProperty.call(REMINDER_TONES, tone)) return false;
    try { localStorage.setItem(getReminderToneKey(), tone); } catch { return false; }
    return true;
}
/** Text used when the manager has not written a custom message: the chosen tone. */
function getDefaultReminderTemplate() {
    return REMINDER_TONES[getReminderTone()].template;
}
function getReminderTemplateKey() {
    const buildingId = typeof activeBuildingId === 'undefined' ? 'default' : (activeBuildingId || 'default');
    return 'manzil:' + buildingId + ':arrears-reminder-template';
}
function getReminderMessageTemplate() {
    if (state.reminderMessageTemplate !== null && state.reminderMessageTemplate !== undefined) {
        return String(state.reminderMessageTemplate).trim().slice(0, 500) || getDefaultReminderTemplate();
    }
    try {
        const value = String(localStorage.getItem(getReminderTemplateKey()) || '').trim();
        return value.slice(0, 500) || getDefaultReminderTemplate();
    } catch {
        return getDefaultReminderTemplate();
    }
}
function renderReminderTemplate(template, values) {
    return String(template || DEFAULT_REMINDER_TEMPLATE).replace(/\{([a-z_]+)\}/gi, (match, key) =>
        Object.prototype.hasOwnProperty.call(values, key.toLowerCase()) ? String(values[key.toLowerCase()] ?? '') : ''
    );
}

let editingResidentId = null;
var currentUserRole = null;
var currentResidentId = null;
var currentProfileName = null;
var currentProfilePhone = null;

function logAction(action, details) {
    const auditDetails = typeof assistantAuditDetails === 'function' ? assistantAuditDetails(details) : details;
    state.auditLogs.unshift({ id: generateId(), action, details: auditDetails, date: new Date().toISOString() });
    if (state.auditLogs.length > 200) state.auditLogs = state.auditLogs.slice(0, 200);
}

function cloneStateSnapshot() {
    return JSON.parse(JSON.stringify(state));
}

let saveRollbackPendingCount = 0;
let saveRollbackBaseline = null;
let saveExecutionQueue = Promise.resolve();

function hasPendingStateSave() {
    return saveRollbackPendingCount > 0;
}

function enqueueStateSave(requestId = null) {
    const queuedSave = saveExecutionQueue.then(() => saveState(requestId));
    saveExecutionQueue = queuedSave.then(() => undefined, () => undefined);
    return queuedSave;
}

async function saveWithRollback(previousState, requestId = null) {
    if (saveRollbackPendingCount === 0) saveRollbackBaseline = previousState;
    saveRollbackPendingCount += 1;
    const attemptedState = cloneStateSnapshot();

    let saved = false;
    try {
        saved = await enqueueStateSave(requestId);
    } catch (error) {
        console.error('Save operation failed:', error);
    }

    if (saved) {
        saveRollbackBaseline = attemptedState;
    }
    saveRollbackPendingCount -= 1;

    if (!saved && saveRollbackPendingCount === 0) {
        state = saveRollbackBaseline || previousState;
    }
    // مسح تخزين نماذج التقارير المؤقت في الحالتين: عند نجاح الحفظ، وعند التراجع بعد فشله،
    // لأن تقريرًا فُتح أثناء الحفظ قد يكون محسوبًا من بيانات لم تُعتمد.
    if (typeof clearReportModelCache === 'function') clearReportModelCache();
    else if (typeof window !== 'undefined' && typeof window.clearReportModelCache === 'function') window.clearReportModelCache();
    if (saveRollbackPendingCount === 0) {
        saveRollbackBaseline = null;
    }

    if (typeof renderAll === 'function') renderAll();
    return saved;
}

function getPaidAmountForMonth(residentId, month) {
    const paidCents = state.income.reduce((sum, payment) => {
        if (payment.residentId !== residentId || payment.month !== month) return sum;
        if (!isSubscriptionIncome(payment)) return sum;
        const amount = Number(payment.amount);
        return sum + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0);
    }, 0);
    return paidCents / 100;
}
// One canonical month label ("نوفمبر 2026") for every place a month string enters the app.
// Folds the spellings people type (ابريل/اغسطس/اكتوبر without hamza, Arabic-Indic digits,
// extra spaces) into the names in monthsNames. Anything it cannot read is returned trimmed.
function normalizeMonthLabel(month) {
    const text = String(month ?? '').trim()
        .replace(/[\u0660-\u0669]/g, d => String(d.charCodeAt(0) - 0x660))
        .replace(/[\u06F0-\u06F9]/g, d => String(d.charCodeAt(0) - 0x6F0))
        .replace(/\u0640/g, '');
    const [rawName, year, ...rest] = text.split(/\s+/);
    if (!rawName || rest.length || !/^\d{4}$/.test(year || '')) return text;
    const name = rawName.replace(/[إآٱ]/g, 'أ');
    const folded = value => value.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي');
    const index = monthsNames.findIndex(candidate => folded(candidate) === folded(name));
    return index < 0 ? text : `${monthsNames[index]} ${year}`;
}

/**
 * شكل واحد لكل شهر في البرنامج: «ديسمبر 2026» (أسماء عربية + أرقام لاتينية).
 * بياخد أي شكل (أرقام عربية/فارسية، مسافات زيادة، «2026-12»، «2026-12-01»)
 * ويرجّع الشكل المتخزن نفسه، أو '' لو مش شهر مفهوم.
 */
function canonicalMonthLabel(value) {
    const text = String(value ?? '').trim();
    const iso = text.match(/^(\d{4})-(\d{1,2})(?:-01)?$/);
    if (iso) {
        const index = Number(iso[2]);
        return index >= 1 && index <= 12 ? `${monthsNames[index - 1]} ${iso[1]}` : '';
    }
    const normalized = normalizeMonthLabel(text);
    return monthLabelToKey(normalized) ? normalized : '';
}

/**
 * نص الشهر نفسه بيتكرر كتير: أي مبنى عنده شهور قليلة، وفحص الدقة بيسأل عن الشهر مرة لكل دفعة. الحساب
 * دالة نقية من نص الشهر، فالكاش ما بيفسدش، والحد الأقصى بيمنعه يكبر بلا سقف.
 */
const MONTH_LABEL_KEY_CACHE_LIMIT = 512;
const monthLabelKeyCache = new Map();

function monthLabelToKey(month) {
    const cacheKey = typeof month === 'string' ? month : String(month ?? '');
    const cached = monthLabelKeyCache.get(cacheKey);
    if (cached !== undefined) return cached;
    const computed = computeMonthLabelKey(cacheKey);
    if (monthLabelKeyCache.size >= MONTH_LABEL_KEY_CACHE_LIMIT) monthLabelKeyCache.clear();
    monthLabelKeyCache.set(cacheKey, computed);
    return computed;
}

function computeMonthLabelKey(month) {
    const [name, year] = normalizeMonthLabel(month).split(/\s+/);
    const index = monthsNames.indexOf(name);
    if (index < 0 || !/^\d{4}$/.test(year || '')) return null;
    return `${year}-${String(index + 1).padStart(2, '0')}-01`;
}

function monthKeyToLabel(monthKey) {
    const [year, month] = String(monthKey || '').split('-').map(Number);
    if (!year || !month || month < 1 || month > 12) return '';
    return `${monthsNames[month - 1]} ${year}`;
}

function normalizeBillingStartMonth(value) {
    const match = String(value || '').trim().match(/^(\d{4})-(0[1-9]|1[0-2])(?:-01)?$/);
    return match ? `${match[1]}-${match[2]}-01` : null;
}

/**
 * Billing start for a resident form: what the manager typed, or for a new apartment the month it is
 * created in. A new apartment never saves without one, so its stored value matches the month the app
 * already assumes when the field is empty; an existing apartment keeps an empty field empty.
 */
function resolveResidentBillingStart(value, isNew, now = appNow()) {
    const typed = normalizeBillingStartMonth(value);
    if (typed) return typed;
    if (!isNew) return null;
    const date = now && typeof now.getTime === 'function' ? now : new Date(now);
    if (!Number.isFinite(date.getTime())) return null;
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

function getResidentBillingStartKey(resident) {
    const stored = normalizeBillingStartMonth(resident?.billingStartMonth);
    if (stored) return stored;
    // The creation month is read on the Cairo wall clock like every other date in the app.
    // Reading it off the device clock moved a resident created just after Cairo midnight back a
    // month on any device west of Cairo, which invented a whole month of arrears.
    const parsed = new Date(resident?.createdAt || Date.now());
    if (Number.isNaN(parsed.getTime())) return null;
    const created = typeof appNow === 'function' ? appNow(parsed.getTime()) : parsed;
    return `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-01`;
}

/**
 * The earliest month that already carries a subscription payment for this resident, when it falls before
 * `monthKey`. A payment on a month the apartment no longer bills from disappears from the annual summary,
 * the apartments report and the resident statement while it stays in the period report and the cashbox, so
 * the billing start may not move past it.
 * @param {string} residentId
 * @param {string} monthKey 'YYYY-MM-01'
 * @returns {string|null}
 */
function getFirstPaidMonthBefore(residentId, monthKey) {
    const limit = normalizeBillingStartMonth(monthKey);
    if (!residentId || !limit) return null;
    let earliest = null;
    (Array.isArray(state.income) ? state.income : []).forEach(payment => {
        if (payment.residentId !== residentId) return;
        if (typeof isSubscriptionIncome === 'function' && !isSubscriptionIncome(payment)) return;
        if (!(Number(payment.amount) > 0)) return;
        const key = monthLabelToKey(payment.month);
        if (!key || key >= limit) return;
        if (!earliest || key < earliest) earliest = key;
    });
    return earliest;
}

/**
 * A billing-start change that would leave an existing payment behind. Returns the first paid month, or null
 * when the change is safe. An apartment already in that state keeps its other edits: only a change that
 * newly pushes the start past a payment is refused.
 * @param {any} resident
 * @param {string} nextStartKey 'YYYY-MM-01'
 * @param {string} [previousStartKey] 'YYYY-MM-01'
 * @returns {string|null}
 */
function getBillingStartPaymentConflict(resident, nextStartKey, previousStartKey = '') {
    if (!resident) return null;
    const next = normalizeBillingStartMonth(nextStartKey);
    if (!next) return null;
    const paid = getFirstPaidMonthBefore(resident.id, next);
    if (!paid) return null;
    const previous = normalizeBillingStartMonth(previousStartKey);
    if (previous && paid < previous) return null;
    return paid;
}

/** The one Arabic message for a refused billing-start change, so every form says the same thing. */
function billingStartPaymentConflictMessage(paidMonthKey) {
    const label = typeof displayMonth === 'function' ? displayMonth(monthKeyToLabel(paidMonthKey)) : monthKeyToLabel(paidMonthKey);
    return `بداية المحاسبة لا يمكن أن تكون بعد أول دفعة مسجلة (${label}). لو سيبتها بعد الشهر ده، الدفعة هتختفي من ملخص السنة وتقرير الشقق وكشف الحساب. صحّح الدفعة الأول (شهرها أو مبلغها)، أو خلّي بداية المحاسبة ${label} أو قبله.`;
}

// Apartment billing status: active (default) or suspended («معلّقة»). A suspension is a period that
// starts in a month and, while it is open, has no return date at all: the apartment stays out of
// billing until the manager brings it back. When it does return, the period closes at the return
// month and every month before that stays free, so a manual return never bills a suspended month.
const RESIDENT_SUSPEND_REASONS = { vacant: 'فاضية', dispute: 'خلاف', temporary_waiver: 'إعفاء مؤقت', other: 'أخرى' };

function normalizeBillingStatus(value) {
    if (!value || typeof value !== 'object' || value.status !== 'suspended') return null;
    const sinceMonth = normalizeBillingStartMonth(value.sinceMonth);
    if (!sinceMonth) return null;
    const hasReview = !(value.reviewMonth === undefined || value.reviewMonth === null || value.reviewMonth === '');
    const reviewMonth = hasReview ? normalizeBillingStartMonth(value.reviewMonth) : null;
    // An open suspension (reviewMonth null) is valid on purpose: no return date was given yet.
    if (hasReview && (!reviewMonth || reviewMonth <= sinceMonth)) return null;
    const reason = Object.prototype.hasOwnProperty.call(RESIDENT_SUSPEND_REASONS, value.reason) ? value.reason : 'other';
    const note = String(value.note || '').trim().slice(0, 500);
    return { status: 'suspended', sinceMonth, reviewMonth, reason, note };
}

/**
 * Every suspension period on an apartment, oldest first. One apartment can be suspended more than
 * once over its life, so the periods are kept side by side instead of overwriting each other.
 * An older backup (or a row written before periods existed) carries a single `billingStatus`.
 * @param {any} resident
 * @returns {Array<{status:string,sinceMonth:string,reviewMonth:string|null,reason:string,note:string}>}
 */
function getResidentBillingPeriods(resident) {
    // An apartment that carries the period list is read from it, even when the list is empty: an empty
    // list means «مفيش تعليق», not «اقرأ الحالة القديمة».
    if (resident && Array.isArray(resident.billingPeriods)) {
        return resident.billingPeriods.map(normalizeBillingStatus).filter(Boolean)
            .sort((a, b) => a.sinceMonth.localeCompare(b.sinceMonth));
    }
    const single = normalizeBillingStatus(resident && resident.billingStatus);
    return single ? [single] : [];
}

/**
 * Brings the apartment back in a month: every period still open (or starting later) closes at that month,
 * and a period that ends up with no free month at all is dropped. Months before the return stay free.
 * @param {any[]} periods
 * @param {string} returnMonth 'YYYY-MM-01'
 */
function closeResidentBillingPeriods(periods, returnMonth) {
    return (periods || [])
        .map(period => (!period.reviewMonth || period.reviewMonth > returnMonth) ? { ...period, reviewMonth: returnMonth } : period)
        .filter(period => !period.reviewMonth || period.reviewMonth > period.sinceMonth);
}

function billingMonthKeyOf(value) {
    const date = value instanceof Date ? value : new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

/**
 * The period that decides the apartment's state now: the one covering today, else the open one
 * (an open suspension always holds the apartment out of billing), else the next one still to start,
 * else the newest one. This is what the card, the sheet and the modal read.
 * @param {any} resident
 * @param {any} [now]
 */
function getResidentBillingPeriod(resident, now = appNow()) {
    const periods = getResidentBillingPeriods(resident);
    if (!periods.length) return null;
    const todayKey = billingMonthKeyOf(now);
    const covering = periods.find(period => period.sinceMonth <= todayKey && (!period.reviewMonth || todayKey < period.reviewMonth));
    if (covering) return covering;
    const open = periods.find(period => !period.reviewMonth);
    if (open) return open;
    const upcoming = periods.find(period => period.sinceMonth > todayKey);
    if (upcoming) return upcoming;
    return periods[periods.length - 1];
}

// monthKey is 'YYYY-MM-01'. True when that month is inside any of the apartment's suspension windows.
function isResidentSuspendedInMonth(resident, monthKey) {
    const key = normalizeBillingStartMonth(monthKey);
    if (!key) return false;
    return getResidentBillingPeriods(resident)
        .some(period => period.sinceMonth <= key && (!period.reviewMonth || key < period.reviewMonth));
}

// Today's state: suspended while a period covers today; an open period never ends by itself.
function getResidentCurrentBillingState(resident, now = appNow()) {
    const todayKey = billingMonthKeyOf(now);
    if (!todayKey) return 'active';
    return isResidentSuspendedInMonth(resident, todayKey) ? 'suspended' : 'active';
}

// Short line for cards and profiles, e.g. «معلّقة من ديسمبر 2026 · فاضية» (with «حتى …» once a return month is set).
function residentBillingStatusNote(resident, now = appNow()) {
    if (getResidentCurrentBillingState(resident, now) !== 'suspended') return '';
    const status = getResidentBillingPeriod(resident, now);
    if (!status) return '';
    // The reason is manager-only; an owner's portal never gets it (see resident_billing_status_details).
    const showReason = typeof currentUserRole === 'undefined' || currentUserRole === 'manager';
    // أرقام الشهور على الشاشة عربي-هندي زي عمود «معلّقة من» في القايمة بالظبط.
    const since = `معلّقة من ${displayMonth(monthKeyToLabel(status.sinceMonth))}`;
    // سطر الرجوع زي عمود «الرجوع» في قايمة الشقق المعلّقة: تاريخ لو محدد، و«مفتوح» لو لسه.
    const until = status.reviewMonth ? ` حتى ${displayMonth(monthKeyToLabel(status.reviewMonth))}` : ' · الرجوع: مفتوح';
    return `${since}${until}${showReason ? ` · ${RESIDENT_SUSPEND_REASONS[status.reason]}` : ''}`;
}

function isResidentBillingSuspendedNow(resident, now = appNow()) {
    return getResidentCurrentBillingState(resident, now) === 'suspended';
}

function getSubscriptionAmountForMonth(resident, month) {
    if (!resident) return 0;
    const monthKey = monthLabelToKey(month);
    // A suspended month is free, unless it already carries a payment: then it keeps its charge so the
    // money stays bound to the month it paid for. One rule for every screen (statement, cards, reports).
    if (monthKey && isResidentSuspendedInMonth(resident, monthKey)
        && Math.round(getPaidAmountForMonth(resident.id, month) * 100) <= 0) return 0;
    return getSubscriptionRateForMonth(resident, month);
}

// The rate history alone, ignoring suspension: a suspended month that already carries a payment keeps its
// due, so the payment stays bound to the month it paid for.
function getSubscriptionRateForMonth(resident, month) {
    if (!resident) return 0;
    const monthKey = monthLabelToKey(month);
    const rates = Array.isArray(resident.subscriptionRates) ? resident.subscriptionRates : [];
    if (!monthKey || !rates.length) return Number(resident.monthlyAmount ?? state.defaultSubscription) || 0;
    const applicable = rates
        .filter(rate => /^\d{4}-\d{2}-01$/.test(rate.effectiveMonth) && rate.effectiveMonth <= monthKey)
        .sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth));
    return applicable.length
        ? Math.max(0, Number(applicable[applicable.length - 1].monthlyAmount) || 0)
        : 0;
}

/**
 * Months inside a suspension window that already carry a recorded payment. Suspending such a flat keeps
 * those payments bound to their months, so the manager sees them before saving instead of losing the money.
 * @param {any} resident
 * @param {any} [status]
 * @returns {string[]} month labels, oldest first
 */
function getSuspendedMonthsWithPayments(resident, status = getResidentBillingPeriod(resident)) {
    if (!resident || !status) return [];
    const since = String(status.sinceMonth || '').slice(0, 7);
    // An open suspension has no end yet: every payment from its start month on is inside the window.
    const review = status.reviewMonth ? String(status.reviewMonth).slice(0, 7) : '9999-12';
    if (!since) return [];
    const labels = new Set();
    (Array.isArray(state.income) ? state.income : []).forEach(payment => {
        if (payment.residentId !== resident.id) return;
        if (typeof isSubscriptionIncome === 'function' && !isSubscriptionIncome(payment)) return;
        if (!(Number(payment.amount) > 0)) return;
        const key = monthLabelToKey(payment.month);
        if (!key || key.slice(0, 7) < since || key.slice(0, 7) >= review) return;
        labels.add(payment.month);
    });
    return Array.from(labels).sort((a, b) => String(monthLabelToKey(a)).localeCompare(String(monthLabelToKey(b))));
}

// كل السجلات المالية اللي بتقع جوّه فترة التعليق: دفعات (اشتراك أو تسوية) وأي تسوية/خصم/إعفاء.
// الشهر المعلّق مش مستحق، فالسجلات دي بتفضل مسجلة من غير شهر تحسب عليه — لازم تتحذّر قبل التعليق،
// مش الدفعات بس. بيرجّع { key, what, amount } مرتب بالمفتاح.
const SUSPEND_PERIOD_KIND_LABELS = Object.freeze({ settlement: 'تسوية', discount: 'خصم', waiver: 'إعفاء' });

function getSuspendPeriodRecords(resident, sinceKey, reviewKey) {
    if (!resident) return [];
    const since = String(sinceKey || '').slice(0, 7);
    if (!since) return [];
    // تعليق مفتوح ملهوش آخر: كل حاجة من شهر البداية داخل النافذة.
    const review = reviewKey ? String(reviewKey).slice(0, 7) : '9999-12';
    const inside = key => Boolean(key) && key.slice(0, 7) >= since && key.slice(0, 7) < review;
    const records = [];
    for (const payment of (Array.isArray(state.income) ? state.income : [])) {
        if (payment.residentId !== resident.id) continue;
        if (payment.purposeCode && !['subscription', 'settlement'].includes(payment.purposeCode)) continue;
        if (!(Number(payment.amount) > 0)) continue;
        const key = monthLabelToKey(payment.month);
        if (!inside(key)) continue;
        records.push({ key, what: 'دفعة', amount: Number(payment.amount) || 0 });
    }
    for (const adjustment of (Array.isArray(state.adjustments) ? state.adjustments : [])) {
        if (adjustment.residentId !== resident.id) continue;
        if (!(Number(adjustment.amount) > 0)) continue;
        const key = String(adjustment.effectiveMonth || '');
        if (!inside(key)) continue;
        records.push({ key, what: SUSPEND_PERIOD_KIND_LABELS[adjustment.kind] || 'تسوية', amount: Number(adjustment.amount) || 0 });
    }
    return records.sort((a, b) => String(a.key).localeCompare(String(b.key)));
}

function getSettlementAdjustmentForMonth(residentId, month) {
    const monthKey = monthLabelToKey(month);
    if (!residentId || !monthKey) return null;
    return (Array.isArray(state.adjustments) ? state.adjustments : []).find(adjustment =>
        adjustment.residentId === residentId
        && adjustment.effectiveMonth === monthKey
        && adjustment.kind === 'settlement'
    ) || null;
}

// Balance the resident carried from before the app, recorded as paid without cash ('prior_balance').
function getPriorBalanceAdjustmentForMonth(residentId, month) {
    const monthKey = monthLabelToKey(month);
    if (!residentId || !monthKey) return null;
    return (Array.isArray(state.adjustments) ? state.adjustments : []).find(adjustment =>
        adjustment.residentId === residentId
        && adjustment.effectiveMonth === monthKey
        && adjustment.kind === 'prior_balance'
    ) || null;
}

// Prior-balance settlement is on unless state.priorBalanceEnabled is false. The field is
// absent by default, so backups and exports stay identical to before; set it to false to turn the feature off.
function getPriorBalanceAmountForMonth(residentId, month) {
    if (state.priorBalanceEnabled === false) return 0;
    const adjustment = getPriorBalanceAdjustmentForMonth(residentId, month);
    const amount = Number(adjustment?.amount);
    return Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0;
}

// Cash the building actually received for the month: subscription payments plus settlement
// payments. A prior balance never counts here, it did not go through the cashbox.
function getMonthlyCashPaidAmount(residentId, month) {
    const settlement = getSettlementAdjustmentForMonth(residentId, month);
    const cents = Math.round(getPaidAmountForMonth(residentId, month) * 100)
        + (settlement ? Math.round(getSettlementPaidAmount(settlement.id) * 100) : 0);
    return cents / 100;
}

// Most a prior balance can be for the month: the due after discounts, minus the cash and the
// settlement payments already received, minus any other prior balance row. Never below 0.
function getPriorBalanceMaxAmount(residentId, month, excludeAdjustmentId = '') {
    const resident = (Array.isArray(state.residents) ? state.residents : []).find(item => item.id === residentId);
    const monthKey = monthLabelToKey(month);
    if (!resident || !monthKey) return 0;
    const dueCents = Math.round(getMonthlyDueAmountForMonth(resident, month) * 100);
    const cashCents = Math.round(getMonthlyCashPaidAmount(residentId, month) * 100);
    const otherCents = (Array.isArray(state.adjustments) ? state.adjustments : []).reduce((sum, adjustment) => {
        if (adjustment.residentId !== residentId || adjustment.effectiveMonth !== monthKey
            || adjustment.kind !== 'prior_balance' || adjustment.id === excludeAdjustmentId) return sum;
        const amount = Number(adjustment.amount);
        return sum + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0);
    }, 0);
    return Math.max(0, dueCents - cashCents - otherCents) / 100;
}

function getSettlementPaidAmount(adjustmentId, excludeIncomeId = '') {
    if (!adjustmentId) return 0;
    const paidCents = (Array.isArray(state.income) ? state.income : []).reduce((sum, payment) => {
        if (payment.id === excludeIncomeId
            || payment.purposeCode !== 'settlement'
            || payment.settlementAdjustmentId !== adjustmentId) return sum;
        const amount = Number(payment.amount);
        return sum + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0);
    }, 0);
    return paidCents / 100;
}

function getSettlementRemainingAmount(adjustment, excludeIncomeId = '') {
    if (!adjustment || adjustment.kind !== 'settlement') return 0;
    const totalCents = Math.max(0, Math.round((Number(adjustment.amount) || 0) * 100));
    // Product rule: user approved 2026-11-26 02:22 EET ("ما نحسبلوش مرتين")
    // and 02:38 EET ("موافقك يابطل").
    // Subscription payments recorded for the
    // settlement's month count against the agreed amount, so a resident who paid
    // part of the subscription before the agreement only owes the difference.
    const month = monthKeyToLabel(String(adjustment.effectiveMonth || '').slice(0, 7));
    const subscriptionCents = Math.round(getPaidAmountForMonth(adjustment.residentId, month) * 100);
    const paidCents = Math.round(getSettlementPaidAmount(adjustment.id, excludeIncomeId) * 100);
    const priorCents = Math.round(getPriorBalanceAmountForMonth(adjustment.residentId, month) * 100);
    return Math.max(0, totalCents - subscriptionCents - paidCents - priorCents) / 100;
}

function getMonthlyDueAmountForMonth(resident, month) {
    if (!resident) return 0;
    // A suspended month owes nothing, even when a settlement exists for it — unless a payment is already
    // recorded on that month. Then the month keeps its due so the money stays bound to the month it paid
    // for instead of vanishing from every report; the suspension applies to the next due month.
    const suspendedKey = monthLabelToKey(month);
    const suspended = Boolean(suspendedKey && isResidentSuspendedInMonth(resident, suspendedKey));
    if (suspended && Math.round(getPaidAmountForMonth(resident.id, month) * 100) <= 0) return 0;
    const settlement = getSettlementAdjustmentForMonth(resident.id, month);
    if (settlement) return Math.max(0, Number(settlement.amount) || 0);
    const due = Number(suspended ? getSubscriptionRateForMonth(resident, month) : getSubscriptionAmountForMonth(resident, month)) || 0;
    const adjusted = Number(getAdjustmentAmountForMonth(resident.id, month)) || 0;
    return Math.max(0, Math.round((due - adjusted) * 100)) / 100;
}

/**
 * اللي يتقال تحت رقم «المتبقي» لما يكون صفر. شهر مش عليه تكلفة (اشتراك صفر، إعفاء كامل،
 * شقة معلّقة) مش «مسدد» — هو ببساطة مفيش عليه مستحق. بيرجّع '' لما يكون فيه مستحق،
 * فالنداء اللي بيستخدمه يفضل يقول «تم السداد» في الحالة العادية.
 */
function getZeroDueMonthNote(resident, month) {
    if (!resident) return '';
    const key = monthLabelToKey(month);
    if (key && typeof isResidentSuspendedInMonth === 'function' && isResidentSuspendedInMonth(resident, key)) {
        return 'الشقة معلّقة هذا الشهر';
    }
    return Math.round(getMonthlyDueAmountForMonth(resident, month) * 100) <= 0 ? 'لا مستحق هذا الشهر' : '';
}

function getMonthlyDuePaidAmount(residentId, month) {
    // A prior balance is paid without cash, so it counts here and never in getMonthlyCashPaidAmount.
    const priorCents = Math.round(getPriorBalanceAmountForMonth(residentId, month) * 100);
    const settlement = getSettlementAdjustmentForMonth(residentId, month);
    if (!settlement) return (Math.round(getPaidAmountForMonth(residentId, month) * 100) + priorCents) / 100;
    // Product rule: user approved 2026-11-26 02:22 EET ("ما نحسبلوش مرتين")
    // and 02:38 EET ("موافقك يابطل").
    // Earlier subscription payments for the
    // month still count against the settled due; settlement payments add on top.
    const paidCents = Math.round(getPaidAmountForMonth(residentId, month) * 100)
        + Math.round(getSettlementPaidAmount(settlement.id) * 100)
        + priorCents;
    return paidCents / 100;
}

function getAdjustmentAmountForMonth(residentId, month) {
    const monthKey = monthLabelToKey(month);
    if (!residentId || !monthKey) return 0;
    const adjustments = Array.isArray(state.adjustments) ? state.adjustments : [];
    const adjustedCents = adjustments.reduce((sum, adjustment) => {
        if (adjustment.residentId !== residentId || adjustment.effectiveMonth !== monthKey
            || !['waiver', 'discount'].includes(adjustment.kind)) return sum;
        const amount = Number(adjustment.amount);
        return sum + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0);
    }, 0);
    return adjustedCents / 100;
}

/**
 * The one collection figure every screen reads (dashboard, period report, apartments, Amm Abdo).
 * Rate = sum over apartments of min(paid, due) / sum of due: an apartment that paid more than its
 * due (an advance or an earlier balance) never lifts another apartment's shortfall.
 * «المسدد» = cash + prior balance settled; the cash part and the prior balance part stay visible.
 * @param {string[]} months month labels
 * @param {{ residentId?: string }} [options]
 * @returns {{ dueCents: number, paidCents: number, cashCents: number, priorBalanceCents: number, countedCents: number, outstandingCents: number, rate: number | null, dueUnits: number, paidUnits: number, partialUnits: number, unpaidUnits: number }}
 */
function getCollectionStatsForMonths(months, options = {}) {
    // عدّاد الشقق جنب المبالغ: شقة ليها مستحق في الشهر تتحسب مرة واحدة، وتتقسم مسددة/جزئية/ما دفعتش.
    const stats = { dueCents: 0, paidCents: 0, cashCents: 0, priorBalanceCents: 0, countedCents: 0, outstandingCents: 0, rate: null,
        dueUnits: 0, paidUnits: 0, partialUnits: 0, unpaidUnits: 0 };
    const residents = (Array.isArray(state.residents) ? state.residents : [])
        .filter(resident => !options.residentId || resident.id === options.residentId);
    (Array.isArray(months) ? months : []).forEach(month => {
        const monthKey = monthLabelToKey(month);
        residents.forEach(resident => {
            if (typeof isResidentActiveInMonth === 'function' && !isResidentActiveInMonth(resident, monthKey)) return;
            const dueCents = Math.round(getMonthlyDueAmountForMonth(resident, month) * 100);
            const paidCents = Math.round(getMonthlyDuePaidAmount(resident.id, month) * 100);
            const priorCents = Math.round(getPriorBalanceAmountForMonth(resident.id, month) * 100);
            stats.dueCents += dueCents;
            stats.paidCents += paidCents;
            stats.priorBalanceCents += priorCents;
            stats.cashCents += paidCents - priorCents;
            stats.countedCents += Math.min(paidCents, dueCents);
            stats.outstandingCents += Math.max(0, dueCents - paidCents);
            if (dueCents > 0) {
                stats.dueUnits += 1;
                if (paidCents >= dueCents) stats.paidUnits += 1;
                else if (paidCents > 0) stats.partialUnits += 1;
                else stats.unpaidUnits += 1;
            }
        });
    });
    stats.rate = stats.dueCents > 0 ? Math.round((stats.countedCents / stats.dueCents) * 100) : null;
    return stats;
}

function getMonthCollectionStats(month, options = {}) {
    return getCollectionStatsForMonths([month], options);
}

function getMonthOutstanding(resident, month) {
    if (!resident) return 0;
    const dueCents = Math.round(getMonthlyDueAmountForMonth(resident, month) * 100);
    const paidCents = Math.round(getMonthlyDuePaidAmount(resident.id, month) * 100);
    return Math.max(0, dueCents - paidCents) / 100;
}

/**
 * «لا مستحق»: the month's own subscription is 0 and nothing touches it: no payment, no waiver or
 * discount, no settlement, no prior balance, and the flat is not suspended. A month that was
 * forgiven or covered in full stays «مسدد»: it had a due and was settled.
 * @param {any} resident
 * @param {string} month
 * @returns {boolean}
 */
function isMonthNoDue(resident, month) {
    if (!resident || !month) return false;
    const key = monthLabelToKey(month);
    if (!key || isResidentSuspendedInMonth(resident, key)) return false;
    if (getSettlementAdjustmentForMonth(resident.id, month) || getPriorBalanceAdjustmentForMonth(resident.id, month)) return false;
    if (Number(getAdjustmentAmountForMonth(resident.id, month)) > 0) return false;
    if (Number(getMonthlyDuePaidAmount(resident.id, month)) > 0) return false;
    const original = Number(getSubscriptionAmountForMonth(resident, month));
    return Number.isFinite(original) && original <= 0;
}

function calculateCumulativeDebt(residentId, now = appNow()) {
    const resident = state.residents.find(r => r.id === residentId);
    if (!resident) return { count: 0, totalDebt: 0, unpaidMonths: [], unpaidMonthDetails: [], daysOverdue: 0, oldestMonth: null };
    const startKey = getResidentBillingStartKey(resident);
    if (!startKey) return { count: 0, totalDebt: 0, unpaidMonths: [], unpaidMonthDetails: [], daysOverdue: 0, oldestMonth: null };
    // Suspended months owe nothing (getMonthlyDueAmountForMonth returns 0 for them); unpaid months from before the
    // suspension stay in arrears.
    const [startYear, startMonth] = startKey.split('-').map(Number);
    const cursor = new Date(startYear, startMonth - 1, 1);
    const allMonths = [];
    while (cursor <= now) { allMonths.push(`${monthsNames[cursor.getMonth()]} ${cursor.getFullYear()}`); cursor.setMonth(cursor.getMonth()+1); }
    const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const unpaidMonths = allMonths
        .map(month => ({ month, key: monthLabelToKey(month), amount: getMonthOutstanding(resident, month) }))
        .filter(item => item.amount > 0 && (
            (item.key || '').slice(0, 7) < currentMonthKey
            || isSubscriptionMonthOverdue(item.month, now)
        ));
    const unpaidMonthDetails = unpaidMonths.map(item => {
        const detail = {
            month: item.month,
            monthKey: item.key,
            amount: item.amount,
            daysOverdue: getSubscriptionOverdueDays(item.month, now)
        };
        // Only present when a prior-balance settlement already covers part of this month.
        const priorBalance = getPriorBalanceAmountForMonth(resident.id, item.month);
        if (priorBalance > 0) detail.priorBalance = priorBalance;
        return detail;
    });
    const totalDebtCents = unpaidMonths.reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
    const daysOverdue = unpaidMonthDetails.reduce((max, item) => Math.max(max, item.daysOverdue), 0);
    return {
        count: unpaidMonths.length,
        totalDebt: totalDebtCents / 100,
        unpaidMonths: unpaidMonthDetails.map(item => item.month),
        unpaidMonthDetails,
        daysOverdue,
        oldestMonth: unpaidMonthDetails[0]?.month || null
    };
}

function calculateSelectedMonthsAllocation(residentId, selectedMonths, amount, futureMonths = 12) {
    const resident = state.residents.find(item => item.id === residentId);
    const amountCents = Number.isFinite(Number(amount)) ? Math.round(Number(amount) * 100) : 0;
    const invalid = { allocations: [], totalAllocated: 0, remainingAmount: Math.max(0, amountCents) / 100, remainingCents: Math.max(0, amountCents), invalid: true };
    if (!resident || amountCents <= 0 || !Array.isArray(selectedMonths) || !selectedMonths.length) {
        return invalid;
    }
    const createdKey = getResidentBillingStartKey(resident);
    const selectedKeys = [];
    for (const month of selectedMonths) {
        const key = monthLabelToKey(month);
        if (!key || selectedKeys.includes(key)) continue;
        if (createdKey && key < createdKey) {
            return { allocations: [], totalAllocated: 0, remainingAmount: amountCents / 100, remainingCents: amountCents, invalid: true, invalidStart: true };
        }
        selectedKeys.push(key);
    }
    if (!selectedKeys.length) return invalid;
    selectedKeys.sort((a, b) => a.localeCompare(b));

    const targets = selectedKeys.slice();
    const futureLimit = Math.min(24, Math.max(0, Number(futureMonths) || 0));
    const [lastYear, lastMonth] = selectedKeys[selectedKeys.length - 1].split('-').map(Number);
    const cursor = new Date(Date.UTC(lastYear, lastMonth - 1, 1));
    for (let offset = 0; offset < futureLimit; offset += 1) {
        cursor.setUTCMonth(cursor.getUTCMonth() + 1);
        const key = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-01`;
        if (!targets.includes(key)) targets.push(key);
    }

    const allocations = [];
    let remainingCents = amountCents;
    for (const key of targets) {
        if (remainingCents <= 0) break;
        const [year, monthNumber] = key.split('-').map(Number);
        const monthLabel = `${monthsNames[monthNumber - 1]} ${year}`;
        const outstandingCents = Math.max(0, Math.round(getMonthOutstanding(resident, monthLabel) * 100));
        if (outstandingCents <= 0 || getSettlementAdjustmentForMonth(resident.id, monthLabel)) continue;
        const allocationCents = Math.min(remainingCents, outstandingCents);
        allocations.push({ month: monthLabel, amount: allocationCents / 100, amountCents: allocationCents });
        remainingCents -= allocationCents;
    }

    return {
        allocations,
        totalAllocated: (amountCents - remainingCents) / 100,
        remainingAmount: remainingCents / 100,
        remainingCents,
        startMonth: allocations[0]?.month || null,
        invalid: false,
        horizonExceeded: remainingCents > 0
    };
}

/**
 * تحذيرات الدفعة قبل الحفظ. مش منع: الزيادة بترحّل لشهر جاي، والمدير هو اللي يقرر.
 * spillCents: قد إيه من المبلغ رايح على شهر تاني. duplicate: صف مطابق في آخر ١٠ دقايق.
 */
/**
 * تحذير الدفعة المكررة فقط: نفس الشقة والشهر والمبلغ في آخر ١٠ دقايق.
 * توزيع المبلغ على شهور عليها مستحقات هو السلوك الصح، ومفيش تحذير عليه —
 * التحذير الوحيد التاني في المسار هو منع الحفظ لما جزء من المبلغ ما يتوزّعش (شوف handleIncomeSubmit).
 */
function getIncomePaymentWarning(residentId, month, amount) {
    const amountCents = Math.round((Number(amount) || 0) * 100);
    const windowStart = Date.now() - 10 * 60 * 1000;
    const duplicate = (state.income || []).find(row => row.residentId === residentId && row.month === month
        && Math.round((Number(row.amount) || 0) * 100) === amountCents
        && Date.parse(row.date || '') >= windowStart) || null;
    return { duplicate };
}

/** «قبل دقيقة» / «قبل دقيقتين» / «قبل ٥ دقايق» / «قبل ١٥ دقيقة». */
function buildIncomeDuplicateWarningText(amount, monthLabel, minutes) {
    const count = Math.max(1, Math.round(Number(minutes) || 0));
    const ago = arabicCount(count, { zero: 'أقل من دقيقة', one: 'دقيقة', two: 'دقيقتين', few: 'دقايق', many: 'دقيقة' });
    return `فيه دفعة ${fmtNum(amount)} على ${monthLabel} مسجلة قبل ${ago} — متأكد إنها مش تكرار؟`;
}

function calculateIncomeAllocationPreview(residentId, amount, selectedMonth, maxMonths = 120, policyOverride = '', selectedMonths = null) {
    if (Array.isArray(selectedMonths) && selectedMonths.length) {
        return calculateSelectedMonthsAllocation(residentId, selectedMonths, amount, 12);
    }
    const resident = state.residents.find(item => item.id === residentId);
    const amountCents = Number.isFinite(Number(amount)) ? Math.round(Number(amount) * 100) : 0;
    const selectedKey = monthLabelToKey(selectedMonth);
    if (!resident || amountCents <= 0 || !selectedKey) {
        return { allocations: [], totalAllocated: 0, remainingAmount: Math.max(0, amountCents) / 100, remainingCents: Math.max(0, amountCents), invalid: true };
    }

    const createdKey = getResidentBillingStartKey(resident) || selectedKey;
    if (selectedKey < createdKey) {
        return { allocations: [], totalAllocated: 0, remainingAmount: amountCents / 100, remainingCents: amountCents, invalid: true, invalidStart: true };
    }

    const priorUnpaid = calculateCumulativeDebt(residentId).unpaidMonths
        .map(month => ({ month, key: monthLabelToKey(month) }))
        .filter(item => item.key && item.key <= selectedKey);
    const startKey = priorUnpaid[0]?.key || selectedKey;
    const allocations = [];
    let remainingCents = amountCents;
    const limit = Number.isInteger(maxMonths) && maxMonths > 0 ? Math.min(maxMonths, 240) : 120;
    const monthKeys = [];

    const allocationPolicy = policyOverride || state.paymentAllocationPolicy;
    if (allocationPolicy === 'selected_month_first') {
        monthKeys.push(selectedKey);
        priorUnpaid
            .filter(item => item.key < selectedKey)
            .sort((a, b) => a.key.localeCompare(b.key))
            .forEach(item => monthKeys.push(item.key));
        const [year, monthNumber] = selectedKey.split('-').map(Number);
        const cursor = new Date(Date.UTC(year, monthNumber - 1, 1));
        for (let offset = 0; offset < limit; offset += 1) {
            const key = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-01`;
            if (key !== selectedKey) monthKeys.push(key);
            cursor.setUTCMonth(cursor.getUTCMonth() + 1);
        }
    } else {
        const [year, monthNumber] = startKey.split('-').map(Number);
        const cursor = new Date(Date.UTC(year, monthNumber - 1, 1));
        for (let offset = 0; offset < limit; offset += 1) {
            monthKeys.push(`${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}`);
            cursor.setUTCMonth(cursor.getUTCMonth() + 1);
        }
    }

    for (const key of monthKeys) {
        if (remainingCents <= 0) break;
        const [year, monthNumber] = key.split('-').map(Number);
        const monthLabel = `${monthsNames[monthNumber - 1]} ${year}`;
        const outstandingCents = Math.max(0, Math.round(getMonthOutstanding(resident, monthLabel) * 100));
        if (outstandingCents > 0 && !getSettlementAdjustmentForMonth(resident.id, monthLabel)) {
            const allocationCents = Math.min(remainingCents, outstandingCents);
            allocations.push({ month: monthLabel, amount: allocationCents / 100, amountCents: allocationCents });
            remainingCents -= allocationCents;
        }
    }

    return {
        allocations,
        totalAllocated: (amountCents - remainingCents) / 100,
        remainingAmount: remainingCents / 100,
        remainingCents,
        startMonth: allocations[0]?.month || null,
        invalid: false,
        horizonExceeded: remainingCents > 0
    };
}

function getArrearsBucket(monthCount) {
    if (monthCount <= 1) return 'شهر واحد';
    if (monthCount <= 3) return '2–3 أشهر';
    return '4 أشهر فأكثر';
}

/** نفس تصنيف التأخر لكن بصيغة القراءة على الشاشة والورق؛ مفاتيح التصنيف نفسها تفضل لاتينية للتصدير. */
function arrearsBucketLabelDisplay(bucket) {
    return toArabicDigits(String(bucket || ''));
}

function buildArrearsReport(filters = {}, now = appNow()) {
    const residentId = String(filters.residentId || '');
    const fromKey = filters.fromMonth ? `${filters.fromMonth}-01` : '';
    const toKey = filters.toMonth ? `${filters.toMonth}-01` : '';
    const statusBuckets = {
        one: 'شهر واحد',
        two_three: '2–3 أشهر',
        four_plus: '4 أشهر فأكثر'
    };
    if (fromKey && toKey && fromKey > toKey) {
        return {
            residents: [], totalDebt: 0, overdueResidents: 0, overdueMonths: 0,
            buckets: { 'شهر واحد': 0, '2–3 أشهر': 0, '4 أشهر فأكثر': 0 },
            invalidRange: true
        };
    }

    const residents = state.residents
        .filter(resident => !residentId || resident.id === residentId)
        .map(resident => {
            const debt = calculateCumulativeDebt(resident.id, now);
            const unpaidMonths = (debt.unpaidMonthDetails || [])
                .map(item => ({
                    month: item.month,
                    monthKey: item.monthKey || monthLabelToKey(item.month),
                    amount: item.amount,
                    daysOverdue: item.daysOverdue || 0,
                    ...(item.priorBalance > 0 ? { priorBalance: item.priorBalance } : {})
                }))
                .filter(item => (!fromKey || (item.monthKey && item.monthKey >= fromKey))
                    && (!toKey || (item.monthKey && item.monthKey <= toKey)))
                .map(({ month, amount, daysOverdue, priorBalance }) => ({ month, amount, daysOverdue, ...(priorBalance > 0 ? { priorBalance } : {}) }));
            const count = unpaidMonths.length;
            const totalCents = unpaidMonths.reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
            const daysOverdue = unpaidMonths.reduce((max, item) => Math.max(max, item.daysOverdue), 0);
            return {
                resident,
                count,
                totalDebt: totalCents / 100,
                daysOverdue,
                bucket: getArrearsBucket(count),
                unpaidMonths
            };
        })
        .filter(item => item.count > 0)
        .filter(item => !filters.status || filters.status === 'all' || item.bucket === statusBuckets[filters.status])
        .sort((a, b) => b.totalDebt - a.totalDebt || String(a.resident.apartmentNumber || '').localeCompare(String(b.resident.apartmentNumber || ''), 'ar', { numeric: true }));

    const buckets = { 'شهر واحد': 0, '2–3 أشهر': 0, '4 أشهر فأكثر': 0 };
    residents.forEach(item => { buckets[item.bucket] += 1; });
    return {
        residents,
        totalDebt: residents.reduce((sum, item) => sum + Math.round(item.totalDebt * 100), 0) / 100,
        overdueResidents: residents.length,
        overdueMonths: residents.reduce((sum, item) => sum + item.count, 0),
        buckets,
        invalidRange: false
    };
}

/**
 * الشهور اللي مستحقة ولسه مسدّدة جزئيًا وفي نفس الوقت جوه مهلة السماح: مش متأخرات لسه،
 * لكنها بتظهر «غير محصّل» في تقرير الفترة. محسوبة من إعدادات المبنى (يوم الاستحقاق + أيام السماح)،
 * ومش مكتوبة بالكود، وبترجع فاضية لو مفيش شهر جوه المهلة فعلًا.
 */
function getGraceWindowUnpaidMonths(now = appNow()) {
    const today = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
    const dueDay = Math.min(31, Math.max(1, Number(state.subscriptionDueDay) || 1));
    const graceDays = Math.min(31, Math.max(0, Number(state.subscriptionGraceDays) || 0));
    const currentKey = monthLabelToKey(getCurrentMonth());
    if (!currentKey) return [];
    const [year, month] = currentKey.split('-').map(Number);
    const previousKey = month === 1 ? `${year - 1}-12-01` : `${year}-${String(month - 1).padStart(2, '0')}-01`;
    const months = [];
    [currentKey, previousKey].forEach(key => {
        const [y, m] = key.split('-').map(Number);
        const daysInMonth = new Date(y, m, 0).getDate();
        const dueDate = new Date(y, m - 1, Math.min(dueDay, daysInMonth));
        const lastGraceDate = new Date(dueDate.getTime());
        lastGraceDate.setDate(lastGraceDate.getDate() + graceDays);
        lastGraceDate.setHours(23, 59, 59, 999);
        if (today < dueDate || today > lastGraceDate) return;
        const label = monthKeyToLabel(key);
        let unpaidCents = 0;
        (Array.isArray(state.residents) ? state.residents : []).forEach(resident => {
            if (typeof isResidentActiveInMonth === 'function' && !isResidentActiveInMonth(resident, key)) return;
            const due = Number(typeof getMonthlyDueAmountForMonth === 'function'
                ? getMonthlyDueAmountForMonth(resident, label)
                : resident.monthlyAmount) || 0;
            const paid = Number(typeof getMonthlyDuePaidAmount === 'function'
                ? getMonthlyDuePaidAmount(resident.id, label)
                : 0) || 0;
            unpaidCents += Math.max(0, Math.round(due * 100) - Math.round(paid * 100));
        });
        if (unpaidCents <= 0) return;
        months.push({
            monthKey: key,
            monthLabel: label,
            lastGraceLabel: `${lastGraceDate.getDate()} ${monthsNames[lastGraceDate.getMonth()]}`,
            unpaid: unpaidCents / 100
        });
    });
    return months;
}

/** سطر واحد يقول للمستخدم ليه الشهر ده مش متأخرات لسه؛ فاضي لو مفيش شهر جوه المهلة. */
function graceWindowUnpaidNotice(now = appNow()) {
    const months = getGraceWindowUnpaidMonths(now);
    if (!months.length) return '';
    // الشهر وآخر يوم عرض بس: البيانات نفسها (`monthLabel` / `lastGraceLabel`) تفضل زي ما هي.
    const parts = months.map(item => `${displayMonth(item.monthLabel)} مستحق ولسه في مهلة السماح لحد ${toArabicDigits(item.lastGraceLabel)}، فمش محسوب متأخرات لسه`);
    return parts.join(' · ') + '.';
}

function getActiveBuildingMonths() {
    const set = new Set([getCurrentMonth()]);
    state.income.forEach(i => { if (i.month) set.add(i.month); });
    state.expenses.forEach(e => { if (e.month) set.add(e.month); });
    return sortMonthLabels(Array.from(set));
}

function getRecentMonthLabels(count = 12) {
    const total = Math.max(1, Number(count) || 1);
    const cursor = appNow();
    cursor.setDate(1);
    const labels = [];
    for (let offset = 0; offset < total; offset += 1) {
        labels.unshift(`${monthsNames[cursor.getMonth()]} ${cursor.getFullYear()}`);
        cursor.setMonth(cursor.getMonth() - 1);
    }
    return labels;
}

function getBuildingMonthOptions(count = 12) {
    return sortMonthLabels(getActiveBuildingMonths().concat(getRecentMonthLabels(count)));
}

// Expense month lists also offer the month after the current one, so an expense
// dated to next month (e.g. a December expense logged in late November) can be
// recorded before the calendar rolls over. Other month selects stay as-is.
function getExpenseMonthOptions(count = 12) {
    const cursor = appNow();
    cursor.setDate(1);
    cursor.setMonth(cursor.getMonth() + 1);
    const nextMonth = `${monthsNames[cursor.getMonth()]} ${cursor.getFullYear()}`;
    return sortMonthLabels(getBuildingMonthOptions(count).concat(nextMonth));
}

function getIncomeMonthLabels(resident, includeMonths = []) {
    const set = new Set(getActiveBuildingMonths());
    getRecentMonthLabels(12).forEach(month => set.add(month));
    includeMonths.filter(Boolean).forEach(month => set.add(month));
    if (!resident) return sortMonthLabels(Array.from(set));

    state.income
        .filter(payment => payment.residentId === resident.id && payment.month)
        .forEach(payment => set.add(payment.month));

    const candidates = [];
    const billingStartKey = getResidentBillingStartKey(resident);
    if (billingStartKey) {
        const [year, month] = billingStartKey.split('-').map(Number);
        candidates.push(new Date(year, month - 1, 1));
    }
    (Array.isArray(resident.subscriptionRates) ? resident.subscriptionRates : []).forEach(rate => {
        const [year, month] = String(rate.effectiveMonth || '').split('-').map(Number);
        if (year && month) candidates.push(new Date(year, month - 1, 1));
    });
    if (!candidates.length) return sortMonthLabels(Array.from(set));

    const now = appNow();
    const oldestAllowed = new Date(now.getFullYear(), now.getMonth() - 119, 1);
    let start = new Date(Math.min(...candidates.map(date => date.getTime())));
    if (start < oldestAllowed) start = oldestAllowed;
    const cursor = new Date(start.getFullYear(), start.getMonth(), 1);
    while (cursor <= now) {
        set.add(`${monthsNames[cursor.getMonth()]} ${cursor.getFullYear()}`);
        cursor.setMonth(cursor.getMonth() + 1);
    }
    return sortMonthLabels(Array.from(set));
}

function getIncomeCollectionMonthLabels(resident, futureMonths = 12, includeMonths = []) {
    if (!resident) return sortMonthLabels(Array.isArray(includeMonths) ? includeMonths.filter(Boolean) : []);
    const now = appNow();
    const currentStart = new Date(now.getFullYear(), now.getMonth(), 1);
    let start = currentStart;
    const billingStartKey = getResidentBillingStartKey(resident);
    if (billingStartKey) {
        const [year, month] = billingStartKey.split('-').map(Number);
        const billingStart = new Date(year, month - 1, 1);
        if (billingStart < start) start = billingStart;
    }
    let firstUnpaid = null;
    const scan = new Date(start);
    while (scan < currentStart) {
        const label = `${monthsNames[scan.getMonth()]} ${scan.getFullYear()}`;
        if (getMonthOutstanding(resident, label) > 0) { firstUnpaid = new Date(scan); break; }
        scan.setMonth(scan.getMonth() + 1);
    }
    start = firstUnpaid || currentStart;
    const future = Math.min(24, Math.max(0, Number(futureMonths) || 0));
    const end = new Date(now.getFullYear(), now.getMonth() + future, 1);
    const labels = [];
    const cursor = new Date(start);
    while (cursor <= end) {
        labels.push(`${monthsNames[cursor.getMonth()]} ${cursor.getFullYear()}`);
        cursor.setMonth(cursor.getMonth() + 1);
    }
    (Array.isArray(includeMonths) ? includeMonths : []).filter(Boolean).forEach(month => labels.push(month));
    return sortMonthLabels(labels);
}

function getIncomeMonthOptionLabel(resident, month) {
    if (!resident || !month) return month || '';
    const outstanding = getMonthOutstanding(resident, month);
    if (outstanding <= 0) return `${displayMonth(month)} · ${isMonthNoDue(resident, month) ? 'لا مستحق' : 'مسدد'}`;
    const key = monthLabelToKey(month);
    const currentKey = monthLabelToKey(getCurrentMonth());
    const overdue = isSubscriptionMonthOverdue(month) || Boolean(key && currentKey && key < currentKey);
    return `${displayMonth(month)} · ${overdue ? 'متأخر' : 'مستحق'} ${fmtMoney(outstanding)}`;
}

function getResidentCollectionSummary(resident) {
    if (!resident) return null;
    const debt = calculateCumulativeDebt(resident.id);
    const currentMonth = getCurrentMonth();
    const lastPayment = state.income
        .filter(payment => payment.residentId === resident.id)
        .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())[0] || null;
    return {
        debt,
        currentMonth,
        currentSubscription: getSubscriptionAmountForMonth(resident, currentMonth),
        currentOutstanding: getMonthOutstanding(resident, currentMonth),
        lastPayment
    };
}

/* تفضيل الواجهة بيفضل على الجهاز ده مهما حصل للسحابة: بنطبّقه ونحفظه محليًا الأول، وبعدين
   بنحاول نزامنه. فشل المزامنة مايرجّعش الثيم — بيقول للمستخدم إنه على الجهاز ده بس. */
async function setTheme(theme) {
    if (currentUserRole !== 'manager') { toast('تغيير الإعدادات متاح للمدير فقط','error'); return; }
    const next = normalizeThemeName(theme) || 'dark';
    const previous = normalizeThemeName(state.currentTheme) || 'dark';
    if (next === previous) return;
    state.currentTheme = next;
    applyThemeToDocument(next);
    updateThemeSelection();
    rememberLocalTheme(next);
    // المزامنة بـRPC صغير بيلمس buildings.current_theme بس، مش حفظ كامل — الحفظ الكامل كان
    // بيربط التفضيل بنسخة البيانات ويسبب «البيانات اتغيّرت من جهاز تاني». فشل المزامنة مايرجّعش
    // الثيم: التفضيل محفوظ على الجهاز وهيتزامن أول ما يكون فيه اتصال.
    try {
        if (typeof supabaseClient === 'undefined' || !activeBuildingId) throw new Error('no building');
        const { error } = await supabaseClient.rpc('set_building_theme', {
            p_building_id: activeBuildingId,
            p_theme: next
        });
        if (error) throw error;
        rememberThemeSynced(next);
    } catch (error) {
        toast('المظهر محفوظ على الجهاز ده بس، وهيتزامن أول ما يكون فيه اتصال', 'error');
        console.error('Theme sync error:', error);
    }
}


/** بعد مزامنة ناجحة: بنسجّل إن تفضيل الجهاز بقى مطابق للسيرفر. */
function rememberThemeSynced(theme) {
    const prefs = typeof window !== 'undefined' ? /** @type {any} */ (window).ManzilUiPrefs : null;
    if (prefs && typeof prefs.markSynced === 'function') return prefs.markSynced(theme);
    return null;
}

/** بيكتب الثيم في تفضيلات الجهاز (localStorage) عن طريق ui-prefs.js. */
function rememberLocalTheme(theme) {
    const next = normalizeThemeName(theme);
    if (!next) return null;
    const prefs = typeof window !== 'undefined' ? /** @type {any} */ (window).ManzilUiPrefs : null;
    if (prefs && typeof prefs.write === 'function') return prefs.write({ theme: next, needsSync: true });
    return null;
}


/* حقل الشهر/التاريخ: عنصر عربي واحد (`.ar-date`) مبني من قوائم يوم/شهر/سنة. مفيش input تاريخ أصلي.
   القيمة دايمًا نص ISO ("2026-11" أو "2026-11-30") عبر `.value`، والحقل الفاضي أو الناقص قيمته "". */
const AR_MONTH_NAMES = Array.from({ length: 12 }, (_, index) =>
    new Intl.DateTimeFormat('ar-EG-u-ca-gregory', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2026, index, 1))));
const AR_NUMBER = new Intl.NumberFormat('ar-EG', { useGrouping: false });
const AR_DATE_PARTS = { day: 'اليوم', month: 'الشهر', year: 'السنة' };

/** @param {number} year @param {number} month 1-12 */
function arDateDaysInMonth(year, month) { return new Date(Date.UTC(year, month, 0)).getUTCDate(); }

/** @param {string} value @param {boolean} withDay */
function parseArDateValue(value, withDay) {
    const match = (withDay ? /^(\d{4})-(\d{2})-(\d{2})$/ : /^(\d{4})-(\d{2})$/).exec(String(value || ''));
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = withDay ? Number(match[3]) : 1;
    if (month < 1 || month > 12 || day < 1 || day > arDateDaysInMonth(year, month)) return null;
    return { year, month, day };
}

/** @param {HTMLElement} el */
function buildArDate(el) {
    if (el.dataset.arReady) return;
    el.dataset.arReady = '1';
    const withDay = el.dataset.kind === 'date';
    const label = el.getAttribute('aria-label') || '';
    const required = el.hasAttribute('required');
    /** @type {Record<string, HTMLSelectElement>} */
    const selects = {};
    (withDay ? ['day', 'month', 'year'] : ['month', 'year']).forEach(part => {
        const select = document.createElement('select');
        select.className = 'app-input border rounded-xl px-2 py-2.5 text-sm';
        select.dataset.part = part;
        select.required = required;
        select.setAttribute('aria-label', `${label} - ${AR_DATE_PARTS[part]}`);
        selects[part] = select;
        el.appendChild(select);
    });
    const bounds = () => ({
        min: parseArDateValue(el.getAttribute('min') || '', withDay) || parseArDateValue((el.getAttribute('min') || '').slice(0, withDay ? 10 : 7), withDay),
        max: parseArDateValue(el.getAttribute('max') || '', withDay)
    });
    const fill = (select, items, placeholder, selected) => {
        select.textContent = '';
        const empty = document.createElement('option');
        empty.value = '';
        empty.textContent = placeholder;
        select.appendChild(empty);
        items.forEach(item => {
            const option = document.createElement('option');
            option.value = String(item.value);
            option.textContent = item.text;
            if (item.disabled) option.disabled = true;
            select.appendChild(option);
        });
        select.value = selected && items.some(item => String(item.value) === selected) ? selected : '';
    };
    const render = (/** @type {{year?: string, month?: string, day?: string}} */ keep) => {
        el.removeAttribute('aria-invalid');
        delete el.dataset.arInvalid;
        const { min, max } = bounds();
        const thisYear = new Date().getFullYear();
        const picked = {
            year: keep.year ?? selects.year.value,
            month: keep.month ?? selects.month.value,
            day: keep.day ?? (selects.day ? selects.day.value : '')
        };
        const from = Math.min(min ? min.year : thisYear - 5, picked.year ? Number(picked.year) : thisYear);
        const to = Math.max(max ? max.year : thisYear + 10, picked.year ? Number(picked.year) : thisYear);
        const years = [];
        for (let y = from; y <= to; y += 1) years.push({ value: y, text: AR_NUMBER.format(y), disabled: (min && y < min.year) || (max && y > max.year) });
        fill(selects.year, years, 'السنة', picked.year);
        const year = Number(selects.year.value) || 0;
        const months = AR_MONTH_NAMES.map((name, index) => ({
            value: index + 1, text: name,
            disabled: Boolean(year && ((min && (year < min.year || (year === min.year && index + 1 < min.month))) || (max && (year > max.year || (year === max.year && index + 1 > max.month)))))
        }));
        fill(selects.month, months, 'الشهر', picked.month);
        if (selects.day) {
            const month = Number(selects.month.value) || 0;
            const count = year && month ? arDateDaysInMonth(year, month) : 31;
            // يوم مش موجود في الشهر الجديد (31 ثم فبراير) بيتظبط لآخر يوم في الشهر بدل ما الحقل يفضى:
            // الفاضي كان بيتحفظ null، يعني المستخدم يشوف التاريخ اختفى من غير ما يعرف.
            let day = Number(picked.day) || 0;
            if (day > count) day = count;
            if (day) {
                if (min && year === min.year && month === min.month && day < min.day) day = min.day;
                if (max && year === max.year && month === max.month && day > max.day) day = max.day;
            }
            const days = [];
            for (let d = 1; d <= count; d += 1) {
                const before = min && year === min.year && month === min.month && d < min.day;
                const after = max && year === max.year && month === max.month && d > max.day;
                days.push({ value: d, text: AR_NUMBER.format(d), disabled: Boolean(before || after) });
            }
            fill(selects.day, days, 'اليوم', day ? String(day) : '');
        }
    };
    Object.defineProperty(el, 'value', {
        configurable: true,
        get() {
            // قيمة مرفوضة = فاضي: من غير كده الحفظ كان بياخد القيمة الصالحة القديمة بصمت
            // والمستخدم فاكر إنه كتب تاريخ تاني.
            if (el.dataset.arInvalid) return '';
            const year = selects.year.value;
            const month = selects.month.value;
            const day = selects.day ? selects.day.value : '01';
            if (!year || !month || !day) return '';
            const pad = n => String(n).padStart(2, '0');
            return withDay ? `${year}-${pad(month)}-${pad(day)}` : `${year}-${pad(month)}`;
        },
        set(next) {
            const raw = String(next ?? '').trim();
            // بنقبل التاريخ الكامل اللي جاي من الـDB كمان (YYYY-MM-DDTHH:mm...) بالجزء الأول منه.
            const parsed = parseArDateValue(raw, withDay)
                || (raw.length > (withDay ? 10 : 7) ? parseArDateValue(raw.slice(0, withDay ? 10 : 7), withDay) : null);
            if (!parsed && raw) {
                // قيمة مش مفهومة ما بتتحولش بصمت لفاضي من غير أثر: بنعلّم الحقل إن قيمته غلط،
                // والقوائم بتفضى عشان اللي شايفه يطابق اللي هيتحفظ ('' مش تاريخ قديم).
                el.setAttribute('aria-invalid', 'true');
                el.dataset.arInvalid = raw;
                Object.values(selects).forEach(select => { select.value = ''; });
                return;
            }
            el.removeAttribute('aria-invalid');
            delete el.dataset.arInvalid;
            render(parsed ? { year: String(parsed.year), month: String(parsed.month), day: String(parsed.day) } : { year: '', month: '', day: '' });
        }
    });
    // العنصر نفسه span، فـfocus() عليه مبيعملش حاجة: بنحوّلها لأول قائمة جوه الخانة.
    Object.defineProperty(el, 'focus', {
        configurable: true,
        value(options) {
            const first = selects.day || selects.month;
            if (first && typeof first.focus === 'function') first.focus(options);
        }
    });
    Object.defineProperty(el, 'blur', {
        configurable: true,
        value() { Object.values(selects).forEach(select => { if (typeof select.blur === 'function') select.blur(); }); }
    });
    Object.defineProperty(el, 'min', { configurable: true, get() { return el.getAttribute('min') || ''; }, set(next) { if (next) el.setAttribute('min', String(next)); else el.removeAttribute('min'); } });
    Object.defineProperty(el, 'max', { configurable: true, get() { return el.getAttribute('max') || ''; }, set(next) { if (next) el.setAttribute('max', String(next)); else el.removeAttribute('max'); } });
    Object.defineProperty(el, 'disabled', { configurable: true, get() { return el.hasAttribute('disabled'); }, set(next) { el.toggleAttribute('disabled', Boolean(next)); } });
    const sync = () => Object.values(selects).forEach(select => { select.disabled = el.hasAttribute('disabled'); });
    new MutationObserver(records => {
        if (records.some(record => record.attributeName === 'disabled')) sync();
        if (records.some(record => record.attributeName === 'min' || record.attributeName === 'max')) render({});
    }).observe(el, { attributes: true, attributeFilter: ['min', 'max', 'disabled'] });
    selects.year.addEventListener('change', () => render({}));
    selects.month.addEventListener('change', () => render({}));
    render({ year: '', month: '', day: '' });
    sync();
}

function buildArDates(root) {
    (root || document).querySelectorAll('.ar-date').forEach(buildArDate);
}

// js/assistant.js (~380KB) مش لازم يتحمّل عشان التطبيق يفتح: بيتحمّل أول مرة المستخدم يفتح المساعد
// أو يضغط زرار تبعّه، وبعد كده بيفضل في الصفحة. الـservice worker لسه بيخزّنه مع الـshell،
// فبنبني الرابط بنفس توكن الإصدار اللي sw.js مخزّنه بيه عشان يفتح من الكاش أوفلاين.
let manzilAssistantLoadPromise = null;
function manzilLoadAssistant(timeoutMs) {
    const holder = typeof window !== 'undefined' ? window : null;
    if (!holder || typeof document === 'undefined' || !document) return Promise.resolve(false);
    if (typeof holder.openAssistantModal === 'function') return Promise.resolve(true);
    if (manzilAssistantLoadPromise) return manzilAssistantLoadPromise;
    manzilAssistantLoadPromise = new Promise(resolve => {
        const script = document.createElement('script');
        let settled = false;
        const finish = ok => {
            if (settled) return;
            settled = true;
            script.onload = null;
            script.onerror = null;
            // فشل التحميل ما يتقفلش: الضغطة الجاية بتحاول تاني بدل ما الزرار يفضل ميّت.
            if (!ok) manzilAssistantLoadPromise = null;
            resolve(ok);
        };
        script.async = true;
        const release = String(holder.MANZIL_RELEASE || '').trim();
        script.src = release ? 'js/assistant.js?v=' + release : 'js/assistant.js';
        script.onload = () => finish(true);
        script.onerror = () => finish(false);
        const wait = Number(timeoutMs) > 0 ? Number(timeoutMs) : 15000;
        if (typeof setTimeout === 'function') setTimeout(() => finish(false), wait);
        const parent = document.head || document.body || document.documentElement;
        if (parent && typeof parent.appendChild === 'function') parent.appendChild(script);
        else finish(false);
    });
    return manzilAssistantLoadPromise;
}

// js/reports.js (~228KB) والستة موديولات بتوعه (~250KB) مش لازم يتحمّلوا عشان التطبيق يفتح:
// بيتحمّلوا أول ما حد يدخل التقارير، وبعد كده بيفضلوا في الصفحة. الموديولات الستة بتضيف
// تابات في REPORT_TABS وقت التحميل، فالترتيب مهم: reports.js الأول وبعدين الباقي زي ما هو.
const MANZIL_REPORT_SCRIPTS = [
    'js/reports.js',
    'js/reports/extended/reports-extended.js',
    'js/reports/extended/reports-insights.js',
    'js/reports/extended/reports-collection-curve.js',
    'js/reports/extended/reports-annual-summary.js',
    'js/reports/extended/reports-owner-statements.js',
    'js/reports/extended/reports-cashbox-forecast.js'
];
let manzilReportsLoadPromise = null;

function manzilReportsReady() {
    return typeof window !== 'undefined' && window.__manzilReportsReady === true;
}

function manzilLoadReports() {
    const holder = typeof window !== 'undefined' ? window : null;
    if (!holder || typeof document === 'undefined' || !document) return Promise.resolve(false);
    if (manzilReportsReady()) return Promise.resolve(true);
    if (manzilReportsLoadPromise) return manzilReportsLoadPromise;
    const release = String(holder.MANZIL_RELEASE || '').trim();
    const loadOne = file => new Promise(resolve => {
        const script = document.createElement('script');
        script.async = false;
        script.src = release ? file + '?v=' + release : file;
        script.onload = () => resolve(true);
        script.onerror = () => resolve(false);
        const parent = document.head || document.body || document.documentElement;
        if (parent && typeof parent.appendChild === 'function') parent.appendChild(script);
        else resolve(false);
    });
    manzilReportsLoadPromise = (async () => {
        for (const file of MANZIL_REPORT_SCRIPTS) {
            const ok = await loadOne(file);
            // فشل التحميل ما يتقفلش: الضغطة الجاية بتحاول تاني بدل ما التقارير تفضل ميّتة.
            if (!ok) { manzilReportsLoadPromise = null; return false; }
        }
        holder.__manzilReportsReady = true;
        return true;
    })();
    return manzilReportsLoadPromise;
}

// بعد ما التقارير تتحمّل: بنعيد بناء الحاجات اللي كانت مستنية الملفات دي.
let manzilReportsSettled = false;
function manzilFinishReportsLoad() {
    // مرة واحدة بس: إعادة الرسم بعد التحميل بتبدّل عناصر الصفحة، فلو اتكررت بتبوّظ أي
    // عنصر حد ماسكه في إيده (زي تست بيصوّر سجل النشاط).
    if (manzilReportsSettled) return;
    manzilReportsSettled = true;
    // قوائم الشهور بتاعة التقارير المشتقة (الخزنة الرئيسي، الشقق، التحليلات…) بتتملى من
    // populateSelects، واللي بيدور قبل ما الموديولات دي تتحمّل فمابيلاقيهاش. لازم نعيد
    // بناء القوائم بعد التحميل، وإلا التقرير بيفتح بقوائم فاضية ورسالة «الفترة غير صحيحة».
    if (typeof populateSelects === 'function') populateSelects();
    if (typeof renderAuditLog === 'function') renderAuditLog();
    if (typeof renderArrearsReport === 'function') renderArrearsReport();
    const panel = document.getElementById('tab-reports');
    if (panel && !panel.classList.contains('hidden')) {
        if (typeof initReportTemplatesUI === 'function') initReportTemplatesUI();
        if (typeof runReportQualityCheck === 'function') runReportQualityCheck();
        // نعرض نفس التاب اللي المستخدم فاتحه بدل ما نرجّع الواجهة لأول تاب.
        const active = /** @type {HTMLElement | null} */ (document.querySelector('[data-report-nav].is-active'));
        const tab = active && active.dataset ? active.dataset.reportNav : '';
        if (tab && typeof switchReportTab === 'function') switchReportTab(tab);
    }
}

// تحميل هادي بعد ما الصفحة تخلص، عشان سجل النشاط والتقارير يبقوا جاهزين قبل ما حد يحتاجهم.
function manzilPreloadReports() {
    // لو التقارير اتحمّلت خلاص (حد فتح التاب بدري)، مفيش داعي لتحميل ولا إعادة رسم تانية.
    const run = () => {
        if (manzilReportsReady()) return;
        manzilLoadReports().then(ok => { if (ok) manzilFinishReportsLoad(); });
    };
    if (typeof setTimeout === 'function') setTimeout(run, 4000);
}

function startPostLoadWork() {
    buildArDates();
    manzilPreloadReports();
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startPostLoadWork, { once: true });
    else if (document.readyState === 'interactive' || document.readyState === 'complete') startPostLoadWork();
}
