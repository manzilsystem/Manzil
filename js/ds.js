// @ts-check
/* =====================================================================
   Manzil Design System — طبقة التشغيل (v1)
   =====================================================================
   الـ CSS بيدّي الشكل، والملف ده بيدّي السلوك الموحّد اللي كل شاشة بتكرره:
   عرض المبلغ، رسالة الخطأ بالعربي، التأكيد قبل العملية الحساسة، حالة التحميل
   على الزر، خطأ الحقل، والتوست. وكمان البحث العام السريع.

   كل دالة بتشتغل لوحدها: لو التطبيق مش محمّل (زي صفحة التوثيق) بترجع لقيمة
   آمنة بدل ما ترمي. مفيش أي تغيير في دوال التطبيق القائمة — الملف بيغلّفها بس.
   ===================================================================== */
(function (global) {
    'use strict';

    const DS = /** @type {any} */ (global.DS || {});
    DS.version = '1.0.0';

    /** يحوّل لرقم آمن */
    function toNumber(value) {
        const n = Number(value);
        return Number.isFinite(n) ? n : 0;
    }

    /* -----------------------------------------------------------------
       المبالغ — مصدر واحد لعرض أي مبلغ في التطبيق
       التنسيق نفسه اللي التطبيق بيستخدمه (أرقام عربية-هندية، ج.م)،
       والاختيار بين صيغة مضغوطة ومضغوطة بكسور.
       ----------------------------------------------------------------- */
    DS.amount = function amount(value, options) {
        const opts = options || {};
        const n = toNumber(value);
        const withCurrency = opts.currency !== false;
        let text;
        if (typeof global.fmtMoneyExact === 'function') {
            text = opts.exact === false
                ? (typeof global.fmtNum === 'function' ? global.fmtNum(n) : String(n))
                : global.fmtMoneyExact(n);
        } else {
            // على صفحة التوثيق أو أي سياق من غير التطبيق
            text = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
        }
        return withCurrency ? text + ' ج.م' : text;
    };

    DS.number = function number(value) {
        if (typeof global.fmtNum === 'function') return global.fmtNum(toNumber(value));
        return new Intl.NumberFormat('en-US').format(toNumber(value));
    };

    DS.date = function date(iso) {
        if (typeof global.formatDate === 'function') return global.formatDate(iso);
        if (!iso) return '';
        const d = new Date(iso);
        return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('ar-EG');
    };

    /* -----------------------------------------------------------------
       رسائل الأخطاء — عربي مفهوم بدل نص الخدمة أو الكود
       ----------------------------------------------------------------- */
    DS.errors = {
        offline: 'لا يوجد اتصال بالإنترنت. لم يُحفظ أي تغيير. أعد المحاولة عند عودة الاتصال.',
        network: 'تعذّر الوصول للسيرفر. اتأكد من الاتصال وجرّب تاني.',
        auth: 'انتهت صلاحية الجلسة. سجّل الدخول من جديد.',
        permission: 'مالكش صلاحية للعملية دي.',
        duplicate: 'السجل موجود بالفعل. راجع البيانات قبل الحفظ.',
        validation: 'في بيانات ناقصة أو غير صحيحة. راجع الحقول المعلّمة.',
        notFound: 'السجل المطلوب مش موجود — ممكن يكون اتحذف.',
        server: 'حصل خطأ في السيرفر. جرّب تاني بعد شوية.',
        unknown: 'حصل خطأ غير متوقع. جرّب تاني، ولو استمر ابعت التفاصيل للدعم.'
    };

    /** بيحوّل أي خطأ (نص أو كائن) لرسالة عربية واحدة مفهومة */
    /* -----------------------------------------------------------------
       حالة خطأ موحّدة: أيقونة + عنوان + رسالة من الكتالوج + «حاول تاني» +
       «تفاصيل» تقنية مطوية. كل الشاشات بتستخدمها بدل ما كل واحدة تكتب
       رسالتها بنفسها.
       ----------------------------------------------------------------- */
    DS.errorState = function errorState(options) {
        const doc = global.document;
        if (!doc) return null;
        const opts = options || {};
        const el = doc.createElement('div');
        el.className = 'ds-state ds-state--error' + (opts.inline ? ' ds-state--inline' : '') + (opts.embedded ? ' ds-state--embedded' : '');
        el.setAttribute('role', 'alert');
        const icon = doc.createElement('span');
        icon.className = 'ds-state__icon';
        icon.innerHTML = '<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>';
        el.appendChild(icon);
        if (opts.title) {
            const title = doc.createElement('p');
            title.className = 'ds-state__title';
            title.textContent = opts.title;
            el.appendChild(title);
        }
        const text = doc.createElement('p');
        text.className = 'ds-state__text';
        text.textContent = opts.message || DS.errorMessage(opts.error);
        el.appendChild(text);
        if (typeof opts.retry === 'function') {
            const retry = doc.createElement('button');
            retry.type = 'button';
            retry.className = 'ds-btn ds-btn--secondary ds-btn--sm';
            retry.textContent = opts.retryLabel || 'حاول تاني';
            retry.addEventListener('click', () => opts.retry());
            el.appendChild(retry);
        }
        const detailsText = String(opts.details || '').trim();
        if (detailsText) {
            const details = doc.createElement('details');
            details.className = 'ds-state__details';
            const summary = doc.createElement('summary');
            summary.textContent = opts.detailsLabel || 'تفاصيل';
            const pre = doc.createElement('pre');
            pre.textContent = detailsText;
            details.append(summary, pre);
            el.appendChild(details);
        }
        if (opts.host) opts.host.replaceChildren(el);
        return el;
    };

    /* حالة تحميل من نفس عائلة .ds-state: نفس الأيقونة ونفس النص، عشان القايمة
       ما تقولش «مفيش بيانات» وهي لسه بتجيب. النسخة المختصرة تنفع جوه كارت أو قايمة. */
    DS.loadingState = function loadingState(options) {
        const doc = global.document;
        if (!doc) return null;
        const opts = options || {};
        const el = doc.createElement('div');
        el.className = 'ds-state ds-state--loading' + (opts.inline ? ' ds-state--inline' : '') + (opts.embedded ? ' ds-state--embedded' : '');
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        const icon = doc.createElement('span');
        icon.className = 'ds-state__icon';
        icon.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin" aria-hidden="true"></i>';
        el.appendChild(icon);
        if (opts.title) {
            const title = doc.createElement('p');
            title.className = 'ds-state__title';
            title.textContent = opts.title;
            el.appendChild(title);
        }
        const text = doc.createElement('p');
        text.className = 'ds-state__text';
        text.textContent = opts.message || 'لحظة… بنجيب البيانات';
        el.appendChild(text);
        if (opts.host) opts.host.replaceChildren(el);
        return el;
    };

    DS.errorMessage = function errorMessage(error) {
        if (global.navigator && global.navigator.onLine === false) return DS.errors.offline;
        const raw = String((error && (error.message || error.error_description || error.hint)) || error || '').toLowerCase();
        if (!raw) return DS.errors.unknown;
        if (raw.includes('failed to fetch') || raw.includes('networkerror') || raw.includes('network request failed') || raw.includes('failed to send a request')) return DS.errors.network;
        if (raw.includes('jwt') || raw.includes('session') || raw.includes('refresh token') || raw.includes('not authenticated')) return DS.errors.auth;
        if (raw.includes('row-level security') || raw.includes('permission') || raw.includes('not authorized') || raw.includes('forbidden') || raw.includes('401') || raw.includes('403')) return DS.errors.permission;
        if (raw.includes('duplicate key') || raw.includes('already exists') || raw.includes('unique constraint')) return DS.errors.duplicate;
        if (raw.includes('violates not-null') || raw.includes('invalid input') || raw.includes('violates check constraint')) return DS.errors.validation;
        if (raw.includes('no rows') || raw.includes('not found') || raw.includes('0 rows')) return DS.errors.notFound;
        if (raw.includes('500') || raw.includes('502') || raw.includes('503') || raw.includes('timeout') || raw.includes('timed out')) return DS.errors.server;
        return DS.errors.unknown;
    };

    /* -----------------------------------------------------------------
       التأكيد قبل العملية الحساسة
       بيرجع Promise<boolean>، ولو السبب مطلوب بيرجع النص أو null.
       بيمر على نافذة التأكيد الموحّدة في التطبيق لو موجودة.
       ----------------------------------------------------------------- */
    DS.confirm = function confirm(options) {
        const opts = options || {};
        if (typeof global.appConfirmRecord === 'function') return global.appConfirmRecord(opts);
        // خارج التطبيق (صفحة التوثيق): تأكيد المتصفح كخطة بديلة
        const text = (opts.title ? opts.title + '\n' : '') + (opts.message || '');
        const ok = typeof global.confirm === 'function' ? global.confirm(text) : false;
        return Promise.resolve(opts.needsReason ? (ok ? '' : null) : ok);
    };

    /* -----------------------------------------------------------------
       حالة التحميل على زر: الزر بيتقفل ويبان عليه السبينر، وبيرجع لحاله
       ----------------------------------------------------------------- */
    DS.busy = function busy(button, work) {
        const el = /** @type {HTMLElement | null} */ (button);
        if (!el) return Promise.resolve(typeof work === 'function' ? work() : work);
        if (el.dataset.dsBusy === '1') return Promise.resolve(undefined);
        const wasDisabled = el.hasAttribute('disabled');
        el.dataset.dsBusy = '1';
        el.classList.add('is-loading');
        el.setAttribute('aria-busy', 'true');
        if (!wasDisabled) el.setAttribute('disabled', '');
        const restore = () => {
            delete el.dataset.dsBusy;
            el.classList.remove('is-loading');
            el.removeAttribute('aria-busy');
            if (!wasDisabled) el.removeAttribute('disabled');
        };
        return Promise.resolve(typeof work === 'function' ? work() : work).finally(restore);
    };

    /* -----------------------------------------------------------------
       خطأ الحقل: رسالة عربية تحت الحقل + aria-invalid + ربط بـ aria-describedby
       ----------------------------------------------------------------- */
    DS.fieldError = function fieldError(field, message) {
        const input = /** @type {HTMLElement | null} */ (field);
        if (!input || typeof input.setAttribute !== 'function') return;
        // الحاوية: .ds-field في الـDS، وأي حاوية حقل تانية في التطبيق (label أو div) بترجع للأب المباشر
        const wrap = /** @type {HTMLElement | null} */ (input.closest('.ds-field') || input.parentElement);
        let slot = wrap ? /** @type {HTMLElement | null} */ (wrap.querySelector('.ds-field__error')) : null;
        if (!message) {
            input.removeAttribute('aria-invalid');
            if (wrap) wrap.classList.remove('is-invalid');
            if (slot) slot.textContent = '';
            return;
        }
        if (!slot && wrap) {
            slot = document.createElement('span');
            slot.className = 'ds-field__error';
            wrap.appendChild(slot);
        }
        input.setAttribute('aria-invalid', 'true');
        if (wrap) wrap.classList.add('is-invalid');
        if (slot) {
            slot.textContent = message;
            if (!slot.id) slot.id = 'ds-err-' + Math.random().toString(36).slice(2, 8);
            input.setAttribute('aria-describedby', slot.id);
        }
        if (typeof input.focus === 'function' && input.tabIndex >= 0) input.focus();
    };

    /* -----------------------------------------------------------------
       التوست: نفس توست التطبيق، وبيرجع لـ DS.toast لو التطبيق مش محمّل
       ----------------------------------------------------------------- */
    DS.toast = function toast(message, type, action) {
        if (typeof global.toast === 'function') return global.toast(message, type || 'success', action);
        return undefined;
    };

    /* -----------------------------------------------------------------
       البحث العام السريع
       -----------------------------------------------------------------
       بيدوّر في: الشاشات، الشقق والمالكين، آخر التحصيلات.
       بيفتح بـ Ctrl/Cmd+K أو بزرار البحث في الشاشة الرئيسية.
       ----------------------------------------------------------------- */
    const SEARCH_SECTIONS = [
        { id: 'dashboard', label: 'الرئيسية', icon: 'fa-house', sub: 'ملخص الشهر والمؤشرات' },
        { id: 'income', label: 'التحصيلات', icon: 'fa-hand-holding-dollar', sub: 'تسجيل ومتابعة المدفوعات' },
        { id: 'expenses', label: 'المصروفات', icon: 'fa-receipt', sub: 'تسجيل مصروفات العمارة' },
        { id: 'cashbox', label: 'الخزنة', icon: 'fa-vault', sub: 'أرصدة الخزائن والتحويلات' },
        { id: 'residents', label: 'الشقق', icon: 'fa-building', sub: 'ملفات الشقق والمالكين' },
        { id: 'reports', label: 'التقارير', icon: 'fa-chart-column', sub: 'كل التقارير وكشوف الحساب' }
    ];

    /* تطبيع عربي موحّد: أرقام عربية/فارسية → لاتينية، همزات (أ إ آ ٱ) → ا،
       ى → ي، ة → ه، تشكيل وتطويل، ومسافات متعددة. من غيره «٢٠٠» و«200»
       كانوا نتيجتين مختلفتين (٠ و٦) و«احمد» مش بيلاقي «أحمد». */
    const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
    const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';
    function normalizeDigits(value) {
        return String(value == null ? '' : value).replace(/[٠-٩۰-۹]/g, (digit) => {
            const i = ARABIC_DIGITS.indexOf(digit);
            return i >= 0 ? String(i) : String(PERSIAN_DIGITS.indexOf(digit));
        });
    }
    function normalizeArabic(value) {
        return normalizeDigits(value)
            .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
            .replace(/[أإآٱ]/g, 'ا')
            .replace(/ى/g, 'ي')
            .replace(/ة/g, 'ه')
            .replace(/\s+/g, ' ')
            .trim()
            .toLocaleLowerCase('ar-EG');
    }
    const normalize = (value) => normalizeArabic(value == null ? '' : value);
    /** لافتة الشقة على الشاشة: عربي دايمًا، والمطابقة فوق بتفضل على الرقم الخام. */
    const apartmentLabel = (value) => (typeof formatApartmentLabelArabic === 'function'
        ? formatApartmentLabelArabic(value)
        : 'شقة ' + String(value || '?'));

    // state في التطبيق معرّف بـ let على مستوى السكربت، فمش خاصية على window.
    // بنقراه من السكوب العام مباشرة، وبيرجع null على صفحة التوثيق.
    function appState() {
        try {
            return typeof state === 'object' && state ? state : null;
        } catch {
            return null;
        }
    }

    // البحث بيعرض شاشات وأسماء ومالكين — كلها إجراءات المدير. بنسأل نفس بوّابة الشريط
    // (canUseManagerScreens في js/app.js) بدل ما نكتب قايمة صلاحيات هنا.
    function canOpenManagerScreens() {
        try {
            return typeof global.canUseManagerScreens === 'function' && global.canUseManagerScreens() === true;
        } catch (error) {
            return false;
        }
    }

    // الشهر في نتيجة البحث بنفس صيغة باقي الشاشات: اسم عربي + أرقام عربية ("نوفمبر ٢٠٢٦")،
    // مش مفتاح "2026-11" الخام. لو الدالة مش موجودة (صفحة التوثيق) بنرجع للمفتاح زي ما هو.
    function searchMonthLabel(key) {
        const raw = String(key || '').trim();
        if (!raw) return '';
        const arabic = value => (typeof global.displayMonth === 'function' ? global.displayMonth(value) : value);
        try {
            if (typeof global.monthKeyToLabel === 'function') {
                const name = global.monthKeyToLabel(raw);
                if (name) return arabic(name);
            }
        } catch (error) {
            // بنكمل على النص زي ما هو.
        }
        // الحركة بتخزن الشهر كأفتة جاهزة («نوفمبر 2026») مش كمفتاح «2026-11»،
        // فكانت بتطلع لاتيني في البحث بينما كل الشاشات بتكتبها «نوفمبر ٢٠٢٦».
        return arabic(raw);
    }

    // حدود كل مجموعة في البحث. من غير استعلام بنعرض لمحة صغيرة (زي الأول)،
    // ومع استعلام بنعرض لحد الحد، والباقي ورا «عرض كل النتائج».
    const SEARCH_LIMITS = { residents: 8, receipts: 6, expenses: 5, notices: 5, ownerReports: 5, adjustments: 5, settings: 4, reports: 4 };
    const SEARCH_LIMITS_EMPTY = { residents: 4, receipts: 3 };

    // عدّاد نتائج البحث بصيغة عربية سليمة. «٥» بيتقري زي الصفر على الشاشة،
    // فالصيغة الكلامية أوضح: «لا نتائج» / «نتيجة واحدة» / «نتيجتين» / «٥ نتائج» / «١١ نتيجة».
    const SEARCH_RESULT_FORMS = { zero: 'لا نتائج', one: 'نتيجة واحدة', two: 'نتيجتين', few: 'نتائج', many: 'نتيجة' };
    function searchCountLabel(total) {
        const value = Math.max(0, Math.round(Number(total) || 0));
        if (typeof global.arabicCount === 'function') return global.arabicCount(value, SEARCH_RESULT_FORMS);
        if (value === 0) return SEARCH_RESULT_FORMS.zero;
        if (value === 1) return SEARCH_RESULT_FORMS.one;
        if (value === 2) return SEARCH_RESULT_FORMS.two;
        return DS.number(value) + ' ' + (value <= 10 ? SEARCH_RESULT_FORMS.few : SEARCH_RESULT_FORMS.many);
    }

    // إجمالي النتائج المطابقة، مش عدد الصفوف المرسومة: صف «عرض كل النتائج»
    // نفسه مش نتيجة، والنتايج اللي وراه لازم تتعد برضه.
    function searchResultTotal(groups) {
        return (groups || []).reduce((sum, group) => {
            if (!group || group.title === 'المزيد') return sum;
            return sum + (group.items ? group.items.length : 0) + (group.hidden || 0);
        }, 0);
    }

    // كتالوجات بتتقرا من نفس الـDOM اللي الشاشة بتقراه (أقسام الإعدادات وأسماء التقارير)،
    // عشان مايبقاش فيه قايمة مكررة هنا تتفرّق مع الوقت. لو الـDOM مش موجود بترجع [].
    function domItems(selector, map) {
        try {
            const doc = global.document;
            if (!doc || typeof doc.querySelectorAll !== 'function') return [];
            return [...doc.querySelectorAll(selector)].map(map).filter(item => item && item.label);
        } catch (error) {
            return [];
        }
    }

    // اسم القسم أو التقرير هو <b> جوه الزر، والوصف <small> أو badge. textContent بيلزقهم
    // مع بعض («الإيصالاترسالة الشكر والمعاينة»)، فبناخد نص الـ<b> لوحده، وبنرجع لأول
    // سطر من النص لو مفيش <b> (أي كتالوج تاني على نفس الـDOM).
    function catalogLabel(el) {
        try {
            const bold = el && typeof el.querySelector === 'function' ? el.querySelector('b') : null;
            const own = bold ? String(bold.textContent || '').replace(/\s+/g, ' ').trim() : '';
            if (own) return own;
        } catch (error) {
            // عنصر مش حقيقي (تست أو صفحة توثيق): بنكمل على النص العادي.
        }
        return String(el && el.textContent || '').replace(/\s+/g, ' ').trim();
    }

    // الوصف (small) بيفضل جزء من المطابقة زي الأول — بنبحث في الاسم والوصف — لكن
    // الصف بيعرض الاسم بس، فمفيش لزق على الشاشة.
    function catalogDesc(el) {
        try {
            const small = el && typeof el.querySelector === 'function' ? el.querySelector('small') : null;
            return small ? String(small.textContent || '').replace(/\s+/g, ' ').trim() : '';
        } catch (error) {
            return '';
        }
    }

    function searchStatusLabel(status) {
        try {
            if (typeof global.ownerReportStatusMeta === 'function') {
                const meta = global.ownerReportStatusMeta(status);
                if (meta && meta.label) return meta.label;
            }
        } catch (error) { /* تجاهل */ }
        return String(status || '');
    }

    function openNoticeBoard() {
        try {
            const box = global.document && global.document.getElementById('noticeBoardContent');
            const details = box && box.closest ? box.closest('details') : null;
            if (details) {
                details.open = true;
                if (typeof details.scrollIntoView === 'function') details.scrollIntoView({ block: 'center' });
            }
        } catch (error) { /* تجاهل */ }
    }

    const SEARCH_CASHBOXES = [
        { label: 'الخزنة الرئيسية', sub: 'كل التحصيلات والمصروفات النقدية', icon: 'fa-vault' },
        { label: 'صندوق التطوير', sub: 'اشتراكات التطوير وأرصدتها', icon: 'fa-sack-dollar' },
        { label: 'صندوق الصيانة الطارئة', sub: 'رصيد الطوارئ', icon: 'fa-triangle-exclamation' }
    ];

    /** رقم الشقة لازم يطابق بالكامل: البحث بـ«7» مايجيبش 17 و27. */
    function apartmentNumberMatches(query, apartmentNumber) {
        if (!query) return true;
        if (!/^\d+$/.test(String(query))) return false;
        return String(apartmentNumber == null ? '' : apartmentNumber).trim() === String(query);
    }

    /** الموبايل مايتطابقش برقم واحد: أقل حاجة ٤ أرقام، وإلا «7» كانت هتجيب كل موبايل فيه ٧. */
    function phoneMatchesQuery(query, phone) {
        const digits = String(query == null ? '' : query);
        if (!/^\d+$/.test(digits) || digits.length < 4) return false;
        return String(phone == null ? '' : phone).replace(/\D/g, '').includes(digits);
    }

    function buildResults(query, showAll) {
        // دور مش مدير: مفيش نتائج أصلاً، لأن كل نتيجة بتفتح شاشة أو ملف مدير.
        if (!canOpenManagerScreens()) return [];
        const q = normalize(query);
        const groups = [];
        const appData = appState();
        const appReady = appData !== null;

        const pushGroup = (title, items, key) => {
            if (!items.length) return;
            const cap = q ? (SEARCH_LIMITS[key] || 8) : (SEARCH_LIMITS_EMPTY[key] || 0);
            const shown = showAll ? items : items.slice(0, cap);
            if (!shown.length) return;
            groups.push({ title, items: shown, hidden: Math.max(0, items.length - shown.length) });
        };

        const sections = SEARCH_SECTIONS.filter(item => !q || normalize(item.label + ' ' + item.sub).includes(q));
        if (sections.length) groups.push({ title: 'الشاشات', items: sections.map(item => ({ title: item.label, sub: item.sub, icon: item.icon, run: () => global.switchTab && global.switchTab(item.id) })), hidden: 0 });

        if (appReady) {
            const residents = (appData.residents || [])
                .filter(person => {
                    if (!q) return true;
                    // رقم صافي: مطابقة كاملة لرقم الشقة، وموبايل من ٤ أرقام، أو اسم فيه نفس الرقم.
                    if (/^\d+$/.test(q)) {
                        return apartmentNumberMatches(q, person.apartmentNumber)
                            || phoneMatchesQuery(q, person.phone)
                            || normalize(String(person.name || '')).includes(q);
                    }
                    return normalize([person.name, 'شقه ' + String(person.apartmentNumber || ''), person.phone].join(' ')).includes(q);
                })
                .map(person => ({
                    title: String(person.name || 'بدون اسم'),
                    sub: apartmentLabel(person.apartmentNumber) + (person.phone ? ' · ' + person.phone : ''),
                    icon: 'fa-door-open',
                    run: () => global.openResidentProfile && global.openResidentProfile(person.id)
                }));
            pushGroup('الشقق والمالكين', residents, 'residents');

            // رقم الإيصال اللي المالك شافه في رسالته (أو المدير على الورق) لازم يلاقي الحركة:
            // قبل كده البحث كان بيلاقي الشقة والاسم والمبلغ بس، فمدير ماسك إيصال برقمه مكانش يعرف يوصله.
            const receiptRef = item => {
                if (typeof global.incomeReceiptReference === 'function') return global.incomeReceiptReference(item);
                return String(item && item.id ? item.id : '').replace(/[^a-z0-9]/gi, '').slice(0, 12).toUpperCase();
            };
            // الرقم المطبوع على الإيصال (٤ أرقام) هو اللي المالك ماسكه في إيده. بنقراه من
            // نفس تجميع الإيصالات اللي الشاشة بتستخدمه، فالبحث والإيصال ما يختلفوش أبدًا.
            const receiptNoById = new Map();
            if (typeof global.groupOwnerPaymentsIntoReceipts === 'function') {
                (appData.residents || []).forEach(person => {
                    const receipts = global.groupOwnerPaymentsIntoReceipts(person.id) || [];
                    receipts.forEach(receipt => {
                        const number = Number(receipt && receipt.receiptNo);
                        if (!Number.isInteger(number) || number <= 0) return;
                        (receipt.payments || []).forEach(payment => receiptNoById.set(String(payment.id), String(number).padStart(4, '0')));
                    });
                });
            }
            const receiptNo = item => receiptNoById.get(String(item && item.id)) || '';
            // الكلمات المطبوعة في صف التحصيل نفسه («تحصيل شهر … · إيصال 0007») كانت بره
            // المطابقة: مدير بيدوّر «إيصال» كان بيرجع صفر نتائج رغم إن كل صف مكتوب فيه
            // إيصال برقمه. المطابقة بقت على نفس الكلمات اللي المستخدم شايفها، مش على
            // الحقول الداخلية بس.
            const RECEIPT_DISPLAY_WORDS = 'تحصيل تحصيلات إيصال إيصالات';
            const receipts = (appData.income || [])
                .map(item => ({ item, person: (appData.residents || []).find(r => r.id === item.residentId) }))
                .filter(entry => {
                    if (!q) return true;
                    // نفس قاعدة الشقق: رقم صافي = مطابقة كاملة لرقم الشقة أو موبايل من ٤ أرقام
                    // أو نص فيه نفس الرقم. من غير كده «7» كانت بتجيب إيصالات شقة 17 و27.
                    if (/^\d+$/.test(q)) {
                        return (entry.person && apartmentNumberMatches(q, entry.person.apartmentNumber))
                            || (entry.person && phoneMatchesQuery(q, entry.person.phone))
                            || normalize([entry.item.month, entry.item.amount, entry.item.notes,
                                entry.item.id, receiptRef(entry.item), receiptNo(entry.item),
                                entry.person && entry.person.name, RECEIPT_DISPLAY_WORDS].join(' ')).includes(q);
                    }
                    return normalize([entry.item.month, entry.item.amount, entry.item.notes,
                        entry.item.id, receiptRef(entry.item), receiptNo(entry.item),
                        entry.person && entry.person.name, entry.person && ('شقه ' + String(entry.person.apartmentNumber || '')),
                        entry.person && entry.person.apartmentNumber, RECEIPT_DISPLAY_WORDS].join(' ')).includes(q);
                })
                .slice(0, q ? 6 : 3)
                .map(entry => {
                    const item = entry.item;
                    const person = entry.person;
                    return {
                        title: DS.amount(item.amount) + ' · ' + String(person ? person.name : 'محذوف'),
                        sub: 'تحصيل شهر ' + searchMonthLabel(item.month) + (person ? ' · ' + apartmentLabel(person.apartmentNumber) : '') + ' · إيصال ' + (receiptNo(item) || receiptRef(item)),
                        icon: 'fa-receipt',
                        run: () => global.openIncomeReceiptModal && global.openIncomeReceiptModal(String(item.id))
                    };
                });
            pushGroup('التحصيلات', receipts, 'receipts');

            // المصروفات كانت بره البحث العام: مدير بيدوّر على «كهرباء» أو على مبلغ
            // مصروف مش لاقي حاجة، رغم إن المصروف موجود. البحث العام المفروض يغطيها.
            const expenses = (appData.expenses || [])
                .filter(entry => !q || normalize([entry.title, entry.category, entry.amount,
                    searchMonthLabel(entry.month), entry.notes].join(' ')).includes(q))
                .map(entry => ({
                    title: DS.amount(entry.amount) + ' · ' + String(entry.title || 'مصروف'),
                    sub: 'مصروف شهر ' + searchMonthLabel(entry.month) + (entry.category ? ' · ' + String(entry.category) : ''),
                    icon: 'fa-money-bill-wave',
                    run: () => global.switchTab && global.switchTab('expenses')
                }));
            pushGroup('المصروفات', expenses, 'expenses');

            const notices = (appData.notices || [])
                .filter(notice => !q || normalize([notice.text, notice.date, 'إعلان', 'اعلان'].join(' ')).includes(q))
                .map(notice => ({
                    title: String(notice.text || '').replace(/\s+/g, ' ').slice(0, 60),
                    sub: 'إعلان' + (notice.date ? ' · ' + searchMonthLabel(String(notice.date).slice(0, 7)) : ''),
                    icon: 'fa-bullhorn',
                    run: () => { if (global.switchTab) global.switchTab('dashboard'); openNoticeBoard(); }
                }));
            pushGroup('الإعلانات', notices, 'notices');

            const ownerReports = (appData.ownerPaymentReports || [])
                .map(report => ({ report, person: (appData.residents || []).find(r => r.id === report.residentId) }))
                .filter(entry => !q || normalize([entry.report.amount, searchStatusLabel(entry.report.status), entry.report.note,
                    'بلاغ دفع', 'بلاغ', entry.person && entry.person.name, entry.person && entry.person.apartmentNumber].join(' ')).includes(q))
                .map(entry => ({
                    title: DS.amount(entry.report.amount) + ' · ' + String(entry.person ? entry.person.name : 'مالك'),
                    sub: 'بلاغ دفع · ' + searchStatusLabel(entry.report.status) + (entry.person ? ' · شقة ' + String(entry.person.apartmentNumber || '') : ''),
                    icon: 'fa-paper-plane',
                    run: () => global.switchTab && global.switchTab('income')
                }));
            pushGroup('بلاغات الملاك', ownerReports, 'ownerReports');

            const adjustments = (appData.adjustments || [])
                .map(adjustment => ({ adjustment, person: (appData.residents || []).find(r => r.id === adjustment.residentId) }))
                .filter(entry => !q || normalize([entry.adjustment.amount, searchMonthLabel(String(entry.adjustment.effectiveMonth || '').slice(0, 7)),
                    'تسوية', 'تسويه', 'رصيد سابق', entry.adjustment.kind === 'settlement' ? 'تسوية' : 'رصيد سابق',
                    entry.person && entry.person.name, entry.person && entry.person.apartmentNumber].join(' ')).includes(q))
                .map(entry => ({
                    title: DS.amount(entry.adjustment.amount) + ' · ' + String(entry.person ? entry.person.name : 'مالك'),
                    sub: (entry.adjustment.kind === 'settlement' ? 'تسوية رصيد سابق' : 'رصيد سابق محتسب')
                        + ' · ' + searchMonthLabel(String(entry.adjustment.effectiveMonth || '').slice(0, 7)),
                    icon: 'fa-scale-balanced',
                    run: () => global.openResidentProfile && global.openResidentProfile(entry.adjustment.residentId)
                }));
            pushGroup('التسويات', adjustments, 'adjustments');
        }

        const cashboxes = SEARCH_CASHBOXES
            .filter(box => !q || normalize(box.label + ' ' + box.sub).includes(q))
            .map(box => ({ title: box.label, sub: box.sub, icon: box.icon, run: () => global.switchTab && global.switchTab('cashbox') }));
        pushGroup('الصناديق', cashboxes, 'cashboxes');

        // الفهرس كان فيه أقسام الإعدادات بس، ومفيش مدخل باسم «الإعدادات» نفسه: المدير
        // بيكتب «إعدادات» أو «إعداد» وهو قاصد الشاشة، فكان بيرجع صفر نتائج رغم إن
        // الشاشة موجودة وكل أقسامها مفهرسة. المدخل ده بيفتح الإعدادات زي زر الشاشة.
        const settingsRoot = (!q || normalize('الإعدادات بيانات العمارة طرق التحصيل المظهر').includes(q))
            ? [{
                title: 'الإعدادات',
                sub: 'بيانات العمارة وطرق التحصيل والمظهر',
                icon: 'fa-sliders',
                run: () => { if (typeof global.openSettingsModal === 'function') global.openSettingsModal(); }
            }]
            : [];
        const settingsSections = settingsRoot.concat(domItems('[data-settings-nav]', el => ({
            key: el.getAttribute('data-settings-nav'),
            label: catalogLabel(el),
            desc: catalogDesc(el)
        })).filter(item => !q || normalize(item.label + ' ' + item.desc).includes(q))
            .map(item => ({
                title: item.label,
                sub: 'قسم في الإعدادات',
                icon: 'fa-gear',
                run: () => {
                    if (typeof global.openSettingsModal === 'function') global.openSettingsModal();
                    if (typeof global.switchSettingsTab === 'function') global.switchSettingsTab(item.key);
                }
            })));
        pushGroup('أقسام الإعدادات', settingsSections, 'settings');

        const reportNames = domItems('.report-index-item[data-report-nav]', el => ({
            key: el.getAttribute('data-report-nav'),
            label: catalogLabel(el),
            desc: catalogDesc(el)
        })).filter(item => !q || normalize(item.label + ' ' + item.desc).includes(q))
            .map(item => ({
                title: item.label,
                sub: 'تقرير',
                icon: 'fa-file-lines',
                run: () => {
                    if (global.switchTab) global.switchTab('reports');
                    if (typeof global.switchReportTab === 'function') global.switchReportTab(item.key);
                }
            }));
        pushGroup('التقارير', reportNames, 'reports');

        const hiddenTotal = groups.reduce((sum, group) => sum + (group.hidden || 0), 0);
        if (hiddenTotal && !showAll) {
            groups.push({
                title: 'المزيد',
                hidden: 0,
                items: [{
                    title: 'عرض كل النتائج',
                    sub: DS.number(hiddenTotal) + ' نتيجة كمان',
                    // fa-list مش موجود في ملف الخط اللي بيتبعت، فالمربع بيطلع فاضي؛
                    // fa-list-ul هو نفس المعنى وبيرسم فعلاً (متأكد بالصورة).
                    icon: 'fa-list-ul',
                    keepOpen: true,
                    run: () => {
                        searchState.showAll = true;
                        renderSearchResults(searchState.query, true);
                    }
                }]
            });
        }
        return groups;
    }

    const searchState = { open: false, results: [], index: 0, returnFocus: null, wired: false, query: '', showAll: false };

    function searchElements() {
        const root = global.document.getElementById('dsSearchModal');
        if (!root) return null;
        return {
            root,
            input: /** @type {HTMLInputElement | null} */ (root.querySelector('#dsSearchInput')),
            list: root.querySelector('#dsSearchResults'),
            count: root.querySelector('#dsSearchCount')
        };
    }

    function renderSearchResults(query, showAll) {
        const els = searchElements();
        if (!els || !els.list) return;
        searchState.results = [];
        searchState.index = 0;
        searchState.query = String(query == null ? '' : query);
        searchState.showAll = Boolean(showAll);
        const groups = buildResults(searchState.query, searchState.showAll);
        if (!groups.length) {
            els.list.innerHTML = '<div class="ds-state ds-state--empty"><span class="ds-state__icon"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i></span>'
                + '<p class="ds-state__title">مفيش نتائج</p><p class="ds-state__text">جرّب اسم مالك، رقم شقة، مبلغ، أو اسم شاشة.</p></div>';
            if (els.count) els.count.textContent = 'لا توجد نتائج';
            return;
        }
        const esc = (value) => String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
        let html = '';
        groups.forEach(group => {
            html += '<div class="ds-search__group"><p class="ds-search__group-title">' + esc(group.title) + '</p>';
            group.items.forEach(item => {
                const index = searchState.results.length;
                searchState.results.push(item);
                html += '<button type="button" class="ds-search__item" role="option" aria-selected="false" data-ds-search-index="' + index + '">'
                    + '<span class="ds-search__item-icon"><i class="fa-solid ' + esc(item.icon || 'fa-circle') + '" aria-hidden="true"></i></span>'
                    + '<span class="ds-search__item-text"><span class="ds-search__item-title">' + esc(item.title) + '</span>'
                    + (item.sub ? '<span class="ds-search__item-sub">' + esc(item.sub) + '</span>' : '')
                    + '</span></button>';
            });
            html += '</div>';
        });
        els.list.innerHTML = html;
        if (els.count) els.count.textContent = searchCountLabel(searchResultTotal(groups));
        highlightSearchResult(0);
    }

    function highlightSearchResult(index) {
        const els = searchElements();
        if (!els || !els.list) return;
        const items = [...els.list.querySelectorAll('.ds-search__item')];
        if (!items.length) return;
        const next = Math.max(0, Math.min(items.length - 1, index));
        searchState.index = next;
        items.forEach((item, i) => {
            const active = i === next;
            item.setAttribute('aria-selected', active ? 'true' : 'false');
            if (active && typeof item.scrollIntoView === 'function') item.scrollIntoView({ block: 'nearest' });
        });
    }

    function runSearchResult(index) {
        const item = searchState.results[index];
        if (!item) return;
        // «عرض كل النتائج» بيفضل فاتح النافذة ويكمّل فيها بدل ما يقفلها.
        if (!item.keepOpen) DS.search.close();
        if (typeof item.run === 'function') item.run();
    }

    DS.search = {
        open: function open() {
            if (!canOpenManagerScreens()) return;
            const els = searchElements();
            if (!els) return;
            searchState.returnFocus = global.document.activeElement;
            if (typeof global.setModalVisibility === 'function') global.setModalVisibility(els.root, true);
            else { els.root.classList.remove('hidden'); els.root.classList.add('is-open'); }
            els.root.removeAttribute('hidden');
            els.root.classList.add('is-open');
            searchState.open = true;
            if (els.input) {
                els.input.value = '';
                renderSearchResults('');
                els.input.focus();
                // فخّ التركيز في المودال بيوقف على زر الإغلاق بعد الفتح، فالكتابة
                // بعد Ctrl+K كانت بتروح له. بنرجّع التركيز للخانة بعد دورة رسم.
                const focusInput = () => { if (searchState.open && global.document.activeElement !== els.input) els.input.focus(); };
                if (typeof global.requestAnimationFrame === 'function') global.requestAnimationFrame(focusInput);
                global.setTimeout(focusInput, 0);
            }
        },
        close: function close() {
            const els = searchElements();
            if (!els) return;
            if (typeof global.setModalVisibility === 'function') global.setModalVisibility(els.root, false);
            els.root.classList.add('hidden');
            els.root.classList.remove('is-open');
            els.root.setAttribute('hidden', '');
            searchState.open = false;
            const back = searchState.returnFocus;
            searchState.returnFocus = null;
            if (back && typeof back.focus === 'function') back.focus();
        },
        toggle: function toggle() { if (searchState.open) DS.search.close(); else DS.search.open(); },
        isOpen: function isOpen() { return searchState.open; },
        /** للاختبارات والتوثيق: نفس اللي بيظهر في القايمة بدون فتح الواجهة */
        query: function query(text, showAll) { return buildResults(text, showAll); },
        /** للاختبارات: التطبيع العربي المستخدم في كل بحث */
        // للاختبارات: إجمالي النتائج (بما فيها المخفي) وصياغة العدّاد، بنفس اللي الفوتر بيعرضه.
        total: searchResultTotal,
        countLabel: searchCountLabel,
        normalize: normalize
    };

    function wireSearch() {
        if (searchState.wired) return;
        const doc = global.document;
        if (!doc) return;
        const els = searchElements();
        if (!els || !els.input || !els.list) return;
        searchState.wired = true;
        els.input.addEventListener('input', () => renderSearchResults(els.input.value));
        els.input.addEventListener('keydown', (event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); highlightSearchResult(searchState.index + 1); }
            else if (event.key === 'ArrowUp') { event.preventDefault(); highlightSearchResult(searchState.index - 1); }
            else if (event.key === 'Enter') { event.preventDefault(); runSearchResult(searchState.index); }
            else if (event.key === 'Escape') { event.preventDefault(); DS.search.close(); }
        });
        els.list.addEventListener('click', (event) => {
            const button = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (event.target).closest('[data-ds-search-index]'));
            if (!button) return;
            runSearchResult(Number(button.getAttribute('data-ds-search-index')));
        });
        els.root.addEventListener('click', (event) => {
            if (event.target === els.root) DS.search.close();
        });
        // إخفاء الزرار لدور مش مدير مش هنا: قواعد body.owner-mode في style.css هي اللي بتخفيه
        // (نفس القاعدة اللي بتخفي زرارات الهيدر التانية والشريط السفلي)، فمفيش حالة تتغيّر بعد التحميل.
        const trigger = doc.getElementById('dsSearchTrigger');
        if (trigger) trigger.addEventListener('click', () => DS.search.open());
        const closeBtn = doc.getElementById('dsSearchClose');
        if (closeBtn) closeBtn.addEventListener('click', () => DS.search.close());
        doc.addEventListener('keydown', (event) => {
            const isK = (event.key === 'k' || event.key === 'K') && (event.metaKey || event.ctrlKey);
            if (isK && canOpenManagerScreens()) { event.preventDefault(); DS.search.toggle(); }
        });
        // Escape بيتقفل البحث قبل أي مودال تاني، عشان مايقفلش اللي تحته
        doc.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && searchState.open) {
                event.stopPropagation();
                DS.search.close();
            }
        }, true);
    }

    if (typeof global.document !== 'undefined' && global.document) {
        if (global.document.readyState === 'loading') global.document.addEventListener('DOMContentLoaded', wireSearch, { once: true });
        else wireSearch();
    }

    global.DS = DS;
})(typeof window !== 'undefined' ? window : globalThis);
