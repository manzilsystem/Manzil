/* منطق داشبورد صاحب المنصة اللي مابيلمسش أي حاجة خارجية: أرقام عربية، ترتيب، تقطيع صفحات،
   فلترة، واشتقاق حالة العقار. الملف ده نقي (بيدخل بيانات ويطلع بيانات) عشان الاختبارات
   تشغله من غير متصفح ولا سوبابيز. */
(function (root) {
    'use strict';

    const AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
    const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

    /** الأرقام اللاتينية تتحول عربي للعرض فقط؛ البيانات والحسابات زي ما هي. */
    function ar(value) {
        if (value === null || value === undefined) return '';
        return String(value).replace(/[0-9]/g, digit => AR_DIGITS[Number(digit)]);
    }

    /** فاصل آلاف عربي (٬) زي بقية التطبيق. */
    function arGrouped(value) {
        const number = Math.round(Number(value) || 0);
        const digits = String(Math.abs(number));
        let out = '';
        for (let i = 0; i < digits.length; i += 1) {
            if (i > 0 && (digits.length - i) % 3 === 0) out += '٬';
            out += digits[i];
        }
        return `${number < 0 ? '-' : ''}${ar(out)}`;
    }

    function money(value) { return `${arGrouped(value)} ج`; }

    /** نسبة التحصيل: null معناها «مفيش مستحق» مش صفر. */
    function pct(rate) { return rate === null || rate === undefined ? '—' : `${ar(Math.round(rate))}٪`; }

    function monthName(index) { return MONTHS[index] || ''; }

    function monthLabel(date) { return `${MONTHS[date.getMonth()]} ${date.getFullYear()}`; }

    /* تحية ثابتة زي ما طلب صاحب المنصة: تحية الإسلام، مفيش أي حساب للساعة. */
    const GREETING = 'السلام عليكم';

    function greeting() { return GREETING; }

    function dateLine(date) {
        return `${WEEKDAYS[date.getDay()]} ${ar(date.getDate())} ${MONTHS[date.getMonth()]} · نظرة على المنصة`;
    }

    function clockLine(date) {
        const hours = date.getHours();
        const minutes = String(date.getMinutes()).padStart(2, '0');
        const suffix = hours < 12 ? 'ص' : 'م';
        const hour12 = hours % 12 === 0 ? 12 : hours % 12;
        return `${ar(hour12)}:${ar(minutes)} ${suffix}`;
    }

    function days(count) {
        const n = Math.max(0, Math.round(Number(count) || 0));
        if (n === 0) return 'النهارده';
        if (n === 1) return 'يوم';
        if (n === 2) return 'يومين';
        if (n <= 10) return `${ar(n)} أيام`;
        return `${ar(n)} يوم`;
    }

    /**
     * حالة العقار مشتقة من بياناته الحقيقية — مفيش عمود «حالة» في الداتابيز:
     * مفيش شقق أو مفيش مدير = قيد التجهيز، كل الشقق معلّقة = متوقف، غير كده نشط.
     */
    function deriveStatus(stats) {
        const apartments = Number(stats.apartments) || 0;
        const suspended = Number(stats.suspended) || 0;
        const managers = Number(stats.managers) || 0;
        if (apartments === 0 || managers === 0) return { key: 'wait', label: 'قيد التجهيز' };
        if (suspended >= apartments) return { key: 'off', label: 'متوقف' };
        return { key: 'on', label: 'نشط' };
    }

    /** ترتيب «يحتاج انتباه»: بنود المتابعة أولاً، وبعدها التحصيل الأقل. */
    function attentionScore(stats) {
        const followups = Array.isArray(stats.followups) ? stats.followups.length : 0;
        const rate = stats.rate === null || stats.rate === undefined ? 100 : Number(stats.rate);
        return (followups * 10) + (100 - rate) + ((Number(stats.arrearsCount) || 0) * 4);
    }

    const SORTS = {
        att: (a, b) => attentionScore(b) - attentionScore(a),
        col: (a, b) => {
            const ra = a.rate === null || a.rate === undefined ? 101 : a.rate;
            const rb = b.rate === null || b.rate === undefined ? 101 : b.rate;
            return ra - rb;
        },
        sus: (a, b) => (Number(b.suspended) || 0) - (Number(a.suspended) || 0) || attentionScore(b) - attentionScore(a)
    };

    function sortBuildings(list, mode) {
        const comparator = SORTS[mode] || SORTS.att;
        return (Array.isArray(list) ? list.slice() : []).sort(comparator);
    }

    function topBuildings(list, mode, count = 3) {
        return sortBuildings(list, mode).slice(0, Math.max(0, count));
    }

    /** بحث بسيط على الاسم والمنطقة والمدير — نفس خانة البحث في الهيدر. */
    function matchesQuery(query, fields) {
        const needle = String(query || '').trim().toLowerCase();
        if (!needle) return true;
        return (Array.isArray(fields) ? fields : [fields]).some(field => String(field || '').toLowerCase().includes(needle));
    }

    function filterBuildings(list, query) {
        return (Array.isArray(list) ? list : []).filter(item => matchesQuery(query, [item.name, item.city, item.managerName]));
    }

    function pageCount(total, size) {
        const perPage = Math.max(1, Number(size) || 10);
        return Math.max(1, Math.ceil(Math.max(0, Number(total) || 0) / perPage));
    }

    /** صفحة واحدة من قائمة، مع حدود العرض «عرض ١–١٠ من ١٢». */
    function paginate(list, page, size) {
        const items = Array.isArray(list) ? list : [];
        const perPage = Math.max(1, Number(size) || 10);
        const pages = pageCount(items.length, perPage);
        const current = Math.min(Math.max(1, Number(page) || 1), pages);
        const start = (current - 1) * perPage;
        const slice = items.slice(start, start + perPage);
        return {
            items: slice, page: current, pages, total: items.length,
            from: items.length ? start + 1 : 0, to: start + slice.length
        };
    }

    const PRIORITY_ORDER = { hi: 0, md: 1, lo: 2 };

    function sortFollowups(items) {
        return (Array.isArray(items) ? items.slice() : []).sort((a, b) => {
            const byPriority = (PRIORITY_ORDER[a.priority] ?? 3) - (PRIORITY_ORDER[b.priority] ?? 3);
            if (byPriority !== 0) return byPriority;
            return (Number(b.weight) || 0) - (Number(a.weight) || 0);
        });
    }

    /** مسار شريط التحصيل (SVG) من نسب آخر كام شهر — بيانات حقيقية مش شكل. */
    function trendPath(rates) {
        const values = (Array.isArray(rates) ? rates : []).map(rate => (rate === null || rate === undefined ? 0 : Math.max(0, Math.min(100, Number(rate)))));
        if (values.length < 2) return { area: '', line: '' };
        const width = 280;
        const height = 46;
        const step = width / (values.length - 1);
        const points = values.map((rate, index) => `${Math.round(index * step)},${Math.round(height - 4 - ((height - 10) * rate) / 100)}`);
        const line = `M${points.join(' L')}`;
        return { area: `${line} L${width},${height} L0,${height} Z`, line };
    }

    /* ---------------- عقار جديد ---------------- */

    /** أرقام لاتينية بس — للمقارنة بين صيغ الرقم، مش للعرض. */
    function digitsOf(value) {
        return String(value === null || value === undefined ? '' : value).replace(/[^0-9]/g, '');
    }

    /**
     * البحث عن حساب برقم جوال. الأرقام المخزّنة دولية (+2010…) واللي بتتكتب في
     * الشاشة محلية (010…)، فالمقارنة على الأرقام وآخر ١٠ منها.
     * بترجع { status: 'found' | 'inactive' | 'none' | 'invalid', profile }.
     */
    function findAccountByPhone(profiles, phone) {
        const key = digitsOf(phone);
        if (key.length < 8) return { status: 'invalid', profile: null };
        const tail = key.slice(-10);
        const list = Array.isArray(profiles) ? profiles : [];
        const match = list.find(profile => {
            const stored = digitsOf(profile && profile.phone);
            return stored.length >= 8 && stored.slice(-10) === tail;
        });
        if (!match) return { status: 'none', profile: null };
        const active = !match.status || match.status === 'active';
        return { status: active ? 'found' : 'inactive', profile: match };
    }

    /** عدد الشقق اللي هتتولد من التوزيع (أدوار × شقق لكل دور). */
    function apartmentsFromLayout(floors, perFloor) {
        const f = Math.max(0, Math.round(Number(floors) || 0));
        const p = Math.max(0, Math.round(Number(perFloor) || 0));
        return f * p;
    }

    /**
     * تحقق حقول «عقار جديد» قبل النداء: نفس شروط الدالة في قاعدة البيانات
     * (اسم ٢..١٢٠، مدينة لحد ٨٠، توزيع ٠/٠ أو ١..١٠٠ للاتنين).
     * بيرجع null لو سليم، أو { field, message } بأول مشكلة.
     */
    function validateNewBuilding(input) {
        const data = input || {};
        const name = String(data.name || '').trim();
        const city = String(data.city || '').trim();
        const floors = Number(data.floors);
        const perFloor = Number(data.perFloor);
        if (name.length < 2) return { field: 'name', message: 'اكتب اسم العقار (حرفين على الأقل).' };
        if (name.length > 120) return { field: 'name', message: 'اسم العقار أطول من ١٢٠ حرف.' };
        if (city.length > 80) return { field: 'city', message: 'اسم المدينة أطول من ٨٠ حرف.' };
        const layoutOk = value => Number.isInteger(value) && value >= 0 && value <= 100;
        if (!layoutOk(floors) || !layoutOk(perFloor)) {
            return { field: 'layout', message: 'عدد الأدوار والشقق لكل دور لازم رقم صحيح من ٠ لـ١٠٠.' };
        }
        if ((floors === 0) !== (perFloor === 0)) {
            return { field: 'layout', message: 'حدد عدد الأدوار والشقق لكل دور مع بعض، أو سيب الاتنين ٠.' };
        }
        return null;
    }

    /** ملخص التجهيز: «٣ من ٥ خلصوا» + هل العقار جاهز بالكامل. */
    function setupSummary(items) {
        const list = Array.isArray(items) ? items : [];
        const total = list.length;
        const done = list.filter(item => item && item.ok).length;
        return { done, total, ready: total > 0 && done === total, text: `${ar(done)} من ${ar(total)} خلصوا` };
    }

    /* رسايل أخطاء الدالة في قاعدة البيانات: الكود اللي بيرجع في نص الخطأ. */
    const NEW_BUILDING_ERRORS = {
        platform_admin_only: 'العملية دي لصاحب المنصة بس.',
        invalid_building_name: 'اسم العقار غير صالح.',
        invalid_building_city: 'اسم المدينة أطول من المسموح.',
        invalid_building_apartment_layout: 'عدد الأدوار والشقق لكل دور غير صالح.',
        manager_account_required: 'اختر حساب المدير الأساسي.',
        manager_account_not_found: 'مفيش حساب بالرقم ده.',
        manager_account_inactive: 'الحساب ده مش نشط — لازم يتفعّل الأول.'
    };

    function newBuildingErrorMessage(raw) {
        const text = String(raw || '');
        const code = Object.keys(NEW_BUILDING_ERRORS).find(key => text.includes(key));
        return code ? NEW_BUILDING_ERRORS[code] : 'تعذر إنشاء العقار. حاول تاني.';
    }

    root.PlatformCore = {
        ar, arGrouped, money, pct, monthName, monthLabel, greeting, dateLine, clockLine, days,
        deriveStatus, attentionScore, sortBuildings, topBuildings, filterBuildings, matchesQuery,
        paginate, pageCount, sortFollowups, trendPath,
        digitsOf, findAccountByPhone, apartmentsFromLayout, validateNewBuilding, newBuildingErrorMessage,
        setupSummary
    };
})(typeof window !== 'undefined' ? window : globalThis);
