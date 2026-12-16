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

    let settled = false;
    let remaining = placeholders.length;
    const finish = () => {
        if (settled) return;
        settled = true;
        resolveShell(true);
    };
    const settleOne = () => {
        remaining -= 1;
        if (remaining <= 0) finish();
    };
    const inject = () => {
        for (const placeholder of placeholders) {
            const src = placeholder.getAttribute('src');
            if (!src) { settleOne(); continue; }
            const script = document.createElement('script');
            script.src = src;
            // async=false معناها «نفّذ بترتيب الإدخال»: نفس ترتيب الوسوم في الصفحة،
            // فمافيش موديول بيتنفّذ قبل اللي بيعتمد عليه.
            script.async = false;
            // أولوية منخفضة: صورة خلفية شاشة الدخول والخطوط تسبق الحزمة في الشبكة.
            if ('fetchPriority' in script) /** @type {any} */ (script).fetchPriority = 'low';
            // الهوك بيدي js/supabase.js إشارة إن مكتبة Supabase (أول سكربت في الحزمة) وصلت.
            script.addEventListener('load', () => {
                if (typeof window.manzilOnShellScriptLoaded === 'function') window.manzilOnShellScriptLoaded(src);
                settleOne();
            }, { once: true });
            script.addEventListener('error', settleOne, { once: true });
            document.body.appendChild(script);
        }
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inject, { once: true });
    else inject();
})();
