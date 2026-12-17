// @ts-check
// حزمة التطبيق بعد شاشة الدخول.
//
// شاشة الدخول كانت بتستنى 38 سكربت defer (نحو 420 كيلو مضغوط) قبل ما تقبل أي كتابة،
// مع إنها محتاجة 6 ملفات بس. السكربتات اللي مش محتاجة على شاشة الدخول بقت متوسمة في
// src/index.template.html بـtype="text/x-manzil-lazy" (المتصفح ما بينفذهاش ولا بيجيبها)،
// والملف ده بيحوّلها لسكربتات حقيقية بنفس ترتيبها بعد ما الصفحة تخلص parse،
// فالسلسلة الثقيلة تتحمّل في الخلفية والمستخدم بيكتب.
//
// window.manzilShellReady وعد بيخلص لما كلها تنفّذ (أو تفشل)، ومسار الدخول بيستناه
// قبل ما يبدأ، عشان مايبقاش فيه لحظة يدخل فيها المستخدم بالحزمة نصّ محمّلة.
(function () {
    const PLACEHOLDER = 'script[type="text/x-manzil-lazy"]';
    const placeholders = /** @type {HTMLScriptElement[]} */ (Array.from(document.querySelectorAll(PLACEHOLDER)));
    /** @type {(value: boolean) => void} */
    let resolveShell = () => {};
    const ready = new Promise((resolve) => { resolveShell = /** @type {any} */ (resolve); });
    window.manzilShellReady = ready;
    if (!placeholders.length) { resolveShell(true); return; }

    // أوراق الأنماط المؤجلة (style.css وds-* وغيرها) بتحكم شاشات التطبيق الداخلية، وبتوصل
    // بعد شاشة الدخول عن قصد. لو أي شاشة داخلية اتفتحت قبلها بترسم مرة بقواعد ناقصة ومرة
    // بالقواعد الكاملة، والمستخدم يشوف العناصر بتتحرك. فبنستنى تحميلها قبل ما نعلن الجاهزية،
    // وبسقف زمني عشان عطل في الشبكة ما يعلّقش الدخول.
    const STYLE_WAIT_MS = 4000;
    // الورقة بتتحمّل بـmedia="print" وjs/ui-prefs.js بيحوّلها لـall لما توصل. فالمهم مش وجود
    // link.sheet بس، المهم إنها بقت مطبَّقة فعلاً (media = all). بنستنى الحالة دي بحد أقصى.
    function whenStylesReady() {
        if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return Promise.resolve();
        const links = /** @type {HTMLLinkElement[]} */ (Array.from(document.querySelectorAll('link[data-defer-media]')));
        if (!links.length) return Promise.resolve();
        const allApplied = () => links.every((link) => link.media === 'all');
        if (allApplied()) return Promise.resolve();
        return new Promise((resolve) => {
            const started = Date.now();
            const tick = () => {
                if (allApplied() || Date.now() - started >= STYLE_WAIT_MS) { resolve(); return; }
                setTimeout(tick, 40);
            };
            setTimeout(tick, 40);
        });
    }

    // جهاز عليه جلسة محفوظة: فحص الجلسة في الإقلاع محتاج مكتبة Supabase نفسها. لو استنينا
    // الحقن العادي (بعد DOMContentLoaded وبأولوية منخفضة) التحميل بيتسلسل ورا الإقلاع، وده
    // كان بيكلّف ~٩٥٠ مللي على مسار «راجع بجلسة محفوظة». فبنبدأ تحميل المكتبة هنا فورًا
    // وبأولوية عالية. الزائر الجديد ما بيتأثرش: من غير جلسة مافيش تحميل مبكر ولا طلب زيادة.
    const SESSION_TOKEN_KEY = /^sb-.*-auth-token$/;
    function hasStoredSession() {
        try {
            for (let i = 0; i < localStorage.length; i += 1) {
                const key = localStorage.key(i);
                if (!key || !SESSION_TOKEN_KEY.test(key)) continue;
                const raw = localStorage.getItem(key);
                if (raw && raw !== 'null' && raw.length > 2) return true;
            }
        } catch (error) { /* التخزين ممنوع (تصفح خاص): نرجع للحقن العادي */ }
        return false;
    }

    let settled = false;
    let remaining = placeholders.length;
    const finish = () => {
        if (settled) return;
        settled = true;
        whenStylesReady().then(() => resolveShell(true));
    };
    const settleOne = () => {
        remaining -= 1;
        if (remaining <= 0) finish();
    };
    /** بيحوّل العنصر النائب لسكربت حقيقي بأولوية تحميل محددة. */
    const injectPlaceholder = (placeholder, priority) => {
        const src = placeholder.getAttribute('src');
        if (!src) { settleOne(); return; }
        const script = document.createElement('script');
        script.src = src;
        // async=false معناها «نفّذ بترتيب الإدخال»: نفس ترتيب الوسوم في الصفحة،
        // فمافيش موديول بيتنفّذ قبل اللي بيعتمد عليه.
        script.async = false;
        if ('fetchPriority' in script) /** @type {any} */ (script).fetchPriority = priority;
        // الهوك بيدي js/supabase.js إشارة إن مكتبة Supabase (أول سكربت في الحزمة) وصلت.
        script.addEventListener('load', () => {
            if (typeof window.manzilOnShellScriptLoaded === 'function') window.manzilOnShellScriptLoaded(src);
            settleOne();
        }, { once: true });
        script.addEventListener('error', settleOne, { once: true });
        document.body.appendChild(script);
    };

    // المكتبة أول سكربت في الحزمة ومالهاش تبعية، فبدء تحميلها لوحدها بدري ما بيكسرش ترتيب الباقي.
    const earlyLib = hasStoredSession()
        ? placeholders.find((placeholder) => String(placeholder.getAttribute('src') || '').includes('vendor/supabase.js'))
        : null;
    if (earlyLib) injectPlaceholder(earlyLib, 'high');

    const inject = () => {
        // مش بنستنى الأوراق هنا: تأخير بدء الحزمة كان بيمنع الإقلاع أوفلاين (offline-shell) لأن
        // الأوراق مش بتوصل والانتظار بياكل من مهلة التحميل. الانتظار في manzilShellReady تحت،
        // وهو اللي بيحكم دخول المستخدم للتطبيق.
        for (const placeholder of placeholders) {
            if (placeholder === earlyLib) continue;
            // أولوية منخفضة: صورة خلفية شاشة الدخول والخطوط تسبق الحزمة في الشبكة.
            injectPlaceholder(placeholder, 'low');
        }
    };

    // الحزمة كانت بتتحقن على DOMContentLoaded، وده بيحصل قبل أول رسم: إدخال ٣٠ وسم سكربت
    // + إعادة حساب التنسيق والـlayout اللي بيعمله التطبيق وقتها بيأخروا رسم شاشة الدخول
    // نفسه (~٤٠٠ مللي على الموبايل). فبنستنى أول إطارين (أول رسم خلص) وبعدها نحقن.
    // شاشة الدخول مش محتاجة الحزمة عشان تتكتب فيها؛ أي ضغطة عليها قبل وصولها بتتنفّذ لما
    // توصل من خلال window.manzilShellReady في js/app.js.
    const injectAfterFirstPaint = () => {
        if (typeof requestAnimationFrame !== 'function') { inject(); return; }
        requestAnimationFrame(() => { requestAnimationFrame(inject); });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', injectAfterFirstPaint, { once: true });
    else injectAfterFirstPaint();
})();
