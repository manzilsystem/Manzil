// @ts-check
// التحقق بخطوتين (TOTP) لحساب المدير — واجهة الشاشة والإعدادات.
//
// الحارس الحقيقي في قاعدة البيانات (trigger require_mfa على جداول الفلوس والسكان
// والأعضاء): الجلسة اللي ماعدّتش التحقق مبتقدرش تكتب حاجة، حتى لو حد لفّ على
// الشاشة. اللي هنا بيعرض الخطوة ويبعتها للدالة، وبيتعامل مع الرد بوضوح.

const MFA_BACKUP_CODE_PATTERN = /^[A-Z2-7]{5}-?[A-Z2-7]{5}$/;

function mfaNormalizeCode(input) {
    return String(input || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').trim();
}

function mfaLooksLikeBackupCode(code) {
    return MFA_BACKUP_CODE_PATTERN.test(mfaNormalizeCode(code));
}

/** كل الأخطاء من الدالة بتوصل هنا كرسالة عربية واحدة مفهومة. */
function mfaErrorMessage(result, fallback = 'تعذر التحقق. حاول تاني.') {
    const reason = String(result?.reason || '');
    if (reason === 'invalid_code') {
        const left = Number(result?.attempts_left);
        return Number.isFinite(left) && left > 0
            ? `الرمز غلط. باقي ${typeof toArabicDigits === 'function' ? toArabicDigits(left) : left} محاولة قبل القفل المؤقت.`
            : 'الرمز غلط.';
    }
    if (reason === 'rate_limited') {
        const seconds = Math.max(1, Number(result?.retry_after_seconds) || 900);
        const minutes = Math.ceil(seconds / 60);
        return `تم إيقاف المحاولات مؤقتًا بعد ٥ رموز غلط. حاول بعد ${typeof toArabicDigits === 'function' ? toArabicDigits(minutes) : minutes} دقيقة، أو استخدم رمز احتياطي.`;
    }
    if (reason === 'code_already_used') {
        return 'الرمز ده اتستخدم حالًا. استنى لحد ما يتغير (٣٠ ثانية) وجرّب الرمز الجديد.';
    }
    if (reason === 'no_session') {
        return 'الجلسة مش مكتملة. اقفل الصفحة وسجّل الدخول من جديد.';
    }
    return fallback;
}

async function mfaRpc(name, args = {}) {
    const { data, error } = await supabaseClient.rpc(name, args);
    if (error) throw error;
    return data || {};
}

// ---------- خطوة الدخول ----------

const manzilMfa = (() => {
    let overlay = null;
    let pendingResolve = null;
    let pendingReject = null;

    function buildOverlay() {
        if (overlay) return overlay;
        const node = document.createElement('div');
        node.id = 'mfaGate';
        node.className = 'fixed inset-0 bg-slate-950/85 backdrop-blur-md hidden items-center justify-center z-[60] p-4';
        node.setAttribute('role', 'dialog');
        node.setAttribute('aria-modal', 'true');
        node.setAttribute('aria-labelledby', 'mfaGateTitle');
        node.innerHTML = `
            <div class="app-card border rounded-3xl shadow-2xl w-full max-w-md p-6 text-center" dir="rtl">
                <span class="settings-section-icon" aria-hidden="true"><i class="fa-solid fa-shield-halved"></i></span>
                <h3 id="mfaGateTitle" class="mt-3 text-lg font-bold">التحقق بخطوتين</h3>
                <p class="mt-2 text-sm opacity-80" id="mfaGateHint">افتح تطبيق المصادقة (Google Authenticator أو أي تطبيق TOTP) واكتب الرمز الحالي المكوّن من ٦ أرقام.</p>
                <input id="mfaGateInput" class="w-full app-input border rounded-xl px-3 py-3 text-center tracking-[0.4em] text-lg mt-4" inputmode="numeric" autocomplete="one-time-code" maxlength="13" aria-label="رمز التحقق">
                <p id="mfaGateError" class="mt-3 text-sm text-rose-600 min-h-[1.25rem]" role="alert"></p>
                <button type="button" id="mfaGateSubmit" class="mfa-primary">تحقق</button>
                <button type="button" id="mfaGateBackup" class="mfa-link">استخدم رمز احتياطي</button>
                <button type="button" id="mfaGateCancel" class="mfa-link">تسجيل الخروج</button>
            </div>`;
        document.body.appendChild(node);

        const input = /** @type {HTMLInputElement} */ (node.querySelector('#mfaGateInput'));
        const submit = /** @type {HTMLButtonElement} */ (node.querySelector('#mfaGateSubmit'));
        const errorNode = /** @type {HTMLElement} */ (node.querySelector('#mfaGateError'));
        const hint = /** @type {HTMLElement} */ (node.querySelector('#mfaGateHint'));
        const backupBtn = /** @type {HTMLButtonElement} */ (node.querySelector('#mfaGateBackup'));
        const cancelBtn = /** @type {HTMLButtonElement} */ (node.querySelector('#mfaGateCancel'));
        let usingBackup = false;
        let busy = false;

        const setBusy = (value) => {
            busy = value;
            submit.disabled = value;
            submit.textContent = value ? 'جاري التحقق…' : 'تحقق';
        };

        // الزر بيبدّل بين وضع رمز التطبيق ووضع الرمز الاحتياطي، ونصه لازم يوصف
        // الوضع اللي هتروح له مش الوضع اللي إنت فيه.
        backupBtn.addEventListener('click', () => {
            usingBackup = !usingBackup;
            input.value = '';
            errorNode.textContent = '';
            if (usingBackup) {
                input.setAttribute('maxlength', '11');
                input.classList.remove('tracking-[0.4em]');
                input.classList.add('tracking-[0.2em]');
                hint.textContent = 'اكتب واحد من الرموز الاحتياطية العشرة اللي حفظتها وقت التفعيل (زي ABCDE-12345). كل رمز بيشتغل مرة واحدة.';
                backupBtn.textContent = 'استخدم رمز التطبيق';
            } else {
                input.setAttribute('maxlength', '13');
                input.classList.remove('tracking-[0.2em]');
                input.classList.add('tracking-[0.4em]');
                hint.textContent = 'افتح تطبيق المصادقة (Google Authenticator أو أي تطبيق TOTP) واكتب الرمز الحالي المكوّن من ٦ أرقام.';
                backupBtn.textContent = 'استخدم رمز احتياطي';
            }
            input.focus();
        });

        const attempt = async () => {
            if (busy) return;
            const code = mfaNormalizeCode(input.value);
            if (usingBackup ? !mfaLooksLikeBackupCode(code) : !/^\d{6}$/.test(code)) {
                errorNode.textContent = usingBackup ? 'الرمز الاحتياطي شكله مش صح (٥ حروف/أرقام - ٥).' : 'اكتب ٦ أرقام.';
                return;
            }
            errorNode.textContent = '';
            setBusy(true);
            try {
                const result = await mfaRpc('manager_mfa_verify', { p_code: code });
                if (result.ok) {
                    hide();
                    const resolve = pendingResolve;
                    pendingResolve = null; pendingReject = null;
                    resolve?.(true);
                    return;
                }
                errorNode.textContent = mfaErrorMessage(result);
                input.value = '';
                input.focus();
            } catch (error) {
                errorNode.textContent = 'تعذر الاتصال. تأكد من الإنترنت وحاول تاني.';
            } finally {
                setBusy(false);
            }
        };

        submit.addEventListener('click', attempt);
        input.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') { event.preventDefault(); attempt(); }
        });
        cancelBtn.addEventListener('click', async () => {
            hide();
            const reject = pendingReject;
            pendingResolve = null; pendingReject = null;
            try { await supabaseClient.auth.signOut(); } catch {}
            reject?.(new Error('mfa_cancelled'));
        });

        overlay = node;
        return node;
    }

    function show() {
        const node = buildOverlay();
        node.classList.remove('hidden');
        node.classList.add('flex');
        const input = /** @type {HTMLInputElement} */ (node.querySelector('#mfaGateInput'));
        input.value = '';
        const errorNode = /** @type {HTMLElement} */ (node.querySelector('#mfaGateError'));
        if (errorNode) errorNode.textContent = '';
        setTimeout(() => input?.focus(), 50);
    }

    function hide() {
        if (!overlay) return;
        overlay.classList.add('hidden');
        overlay.classList.remove('flex');
    }

    return {
        /**
         * بعد الدخول: لو الحساب مفعّل عليه العامل والجلسة مش متحققة، بيقفل الشاشة
         * لحد ما الرمز يتقبل. بيرجع true لو الجلسة عدّت، أو لو العامل مش مفعّل.
         */
        async require() {
            // الميزة مش موجودة على السيرفر: مفيش داعي لنداء بيرجّع 404 مع كل دخول.
            if (!(await mfaFeatureAvailable())) return true;
            let status;
            try {
                status = await mfaRpc('manager_mfa_status');
            } catch {
                return true; // فشل قراءة الحالة مش سبب لقفل المدير برّه التطبيق
            }
            if (!status?.enabled || status.session_verified) return true;
            show();
            return new Promise((resolve, reject) => {
                pendingResolve = resolve;
                pendingReject = reject;
            });
        },
        status: () => mfaRpc('manager_mfa_status'),
        /** كشف وجود الميزة (بيتنادى عند فتح الإعدادات). */
        detect: () => mfaFeatureAvailable(),
        renderSettings,
        normalizeCode: mfaNormalizeCode
    };
})();

// ---------- قسم «الأمان» في الإعدادات ----------

function mfaPanelMessage(text, tone = 'info') {
    const panel = document.getElementById('mfaPanelMessage');
    if (!panel) return;
    panel.textContent = text || '';
    panel.className = 'text-sm mt-3 ' + (tone === 'error' ? 'text-rose-600' : tone === 'success' ? 'text-emerald-600' : 'opacity-80');
}

function mfaRenderCodes(codes, container) {
    const box = container || document.getElementById('mfaBackupCodesBox');
    if (!box) return;
    box.innerHTML = '';
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 gap-2 mt-3';
    codes.forEach((code) => {
        const item = document.createElement('code');
        item.className = 'block rounded-lg border px-2 py-2 text-center text-sm tracking-wider';
        item.textContent = code;
        grid.appendChild(item);
    });
    box.appendChild(grid);
    const actions = document.createElement('div');
    actions.className = 'flex flex-wrap gap-2 mt-3';
    const copy = document.createElement('button');
    copy.type = 'button';
    copy.className = 'rounded-lg border px-3 py-2 text-sm';
    copy.textContent = 'نسخ الرموز';
    copy.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(codes.join('\n'));
            mfaPanelMessage('اتنسخت. احفظها في مكان آمن — مش هتظهر تاني.', 'success');
        } catch {
            mfaPanelMessage('النسخ مش متاح. اكتبهم بإيدك قبل ما تقفل الصفحة.', 'error');
        }
    });
    const download = document.createElement('button');
    download.type = 'button';
    download.className = 'rounded-lg border px-3 py-2 text-sm';
    download.textContent = 'تنزيل كملف';
    download.addEventListener('click', () => {
        const blob = new Blob([codes.join('\n')], { type: 'text/plain' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'manzil-backup-codes.txt';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    actions.append(copy, download);
    box.appendChild(actions);
}

// كشف وجود الميزة: لو قاعدة البيانات لسه مافيهاش دوال التحقق بخطوتين (الهجرة
// مش مطبقة — الوضع الحالي على الإنتاج)، بنخفي القسم بالكامل بدل ما نعرض رسالة خطأ
// في شاشة المستخدم. الميزة مؤجلة بقرار محمد، فمفيش داعي تبان أصلًا.
// بنشيل العناصر من الـDOM خالص (مش بس hidden): الكارت المخفي بيفضل بيتحسب في
// شبكة الإعدادات وبيبان فاضي في بعض الحالات.
function mfaHideSecurityUi() {
    const card = document.getElementById('settings-tab-security');
    if (card) card.remove();
    const nav = document.querySelector('.settings-nav-item[data-settings-nav="security"]');
    if (nav) nav.remove();
    const panel = document.getElementById('settings-panel-security');
    if (panel) panel.remove();
}

// كشف وجود الميزة مرة واحدة لكل جلسة: بنسأل السيرفر، ولو الدالة مش موجودة
// (الهجرة مش مطبقة) بنشيل قسم الأمان من الشاشة. النتيجة بتتخزن في الذاكرة.
let mfaFeatureState = null;  // null = لسه، true = متاحة، false = مش موجودة
// الميزة مؤجلة بقرار محمد، فالهجرة مش مطبّقة على الإنتاج وكل نداء لـmanager_mfa_status
// بيرجّع 404. من غير كاش، الكشف بيتكرر مع كل فتحة إعدادات (ومع كل إعادة تحميل)، فالقرار
// بيتخزن للجلسة كلها: مرة واحدة بس بنسأل السيرفر.
const MFA_FEATURE_CACHE_KEY = 'manzil:mfa:feature-available';
function mfaReadFeatureCache() {
    try {
        const raw = sessionStorage.getItem(MFA_FEATURE_CACHE_KEY);
        if (raw === '1') return true;
        if (raw === '0') return false;
    } catch {
        // تخزين مقفول (تصفح خاص): بنكمل من غير كاش، والكشف في الذاكرة لسه شغال.
    }
    return null;
}
function mfaWriteFeatureCache(available) {
    try {
        sessionStorage.setItem(MFA_FEATURE_CACHE_KEY, available ? '1' : '0');
    } catch {
        // نفس الحالة: الكاش تحسين، مش شرط للتشغيل.
    }
}
async function mfaFeatureAvailable() {
    if (mfaFeatureState !== null) return mfaFeatureState;
    const cached = mfaReadFeatureCache();
    if (cached !== null) {
        mfaFeatureState = cached;
        if (!cached) mfaHideSecurityUi();
        return cached;
    }
    try {
        await mfaRpc('manager_mfa_status');
        mfaFeatureState = true;
    } catch {
        mfaFeatureState = false;
        mfaHideSecurityUi();
    }
    mfaWriteFeatureCache(mfaFeatureState);
    return mfaFeatureState;
}

async function renderSettings() {
    const panel = document.getElementById('mfaSecurityPanel');
    if (!panel) return;
    if (!(await mfaFeatureAvailable())) return;
    panel.innerHTML = '<p class="text-sm opacity-70">جاري التحميل…</p>';
    let status;
    try {
        status = await mfaRpc('manager_mfa_status');
    } catch {
        // اختفت في النص (اتصال أو صلاحية): بنشيل القسم بدل ما نعرض خطأ.
        mfaHideSecurityUi();
        return;
    }
    const chip = document.getElementById('mfaStatusChip');
    if (chip) {
        chip.innerHTML = status.enabled
            ? '<i class="fa-solid fa-shield-halved" aria-hidden="true"></i> مفعّل'
            : '<i class="fa-solid fa-shield" aria-hidden="true"></i> غير مفعّل';
    }
    panel.innerHTML = '';

    const card = document.createElement('div');
    card.className = 'app-card border rounded-2xl p-4';
    const title = document.createElement('h5');
    title.className = 'font-bold';
    title.textContent = status.enabled ? 'التحقق بخطوتين مفعّل' : 'التحقق بخطوتين غير مفعّل';
    const body = document.createElement('p');
    body.className = 'text-sm opacity-80 mt-2';
    body.textContent = status.enabled
        ? `بعد كلمة المرور بيطلب رمز ٦ أرقام من تطبيق المصادقة. رموز احتياطية متبقية: ${typeof toArabicDigits === 'function' ? toArabicDigits(status.backup_codes_left) : status.backup_codes_left}.`
        : 'فعّله عشان كلمة المرور لوحدها ماتبقاش كافية للدخول على الفلوس وبيانات السكان.';
    card.append(title, body);

    if (!status.enabled) {
        // تنبيه واضح، مش منع: الحساب ده بيشوف بيانات كل العمارة، والميزة اختيارية
        // عشان ماتقفش محمد وهو بيسجل تحصيل بالليل.
        const warn = document.createElement('div');
        warn.className = 'rounded-xl border px-3 py-2 mt-3 text-sm';
        warn.setAttribute('role', 'status');
        warn.textContent = 'تنبيه: حسابك مش محمي بالتحقق بخطوتين. الحساب ده بيشوف بيانات كل العمارة وبيتحكم في التحصيلات والمصروفات، فكلمة المرور لوحدها هي الحماية الوحيدة. التفعيل بياخد دقيقتين وبيتم مرة واحدة.';
        card.appendChild(warn);
    }

    const message = document.createElement('p');
    message.id = 'mfaPanelMessage';
    message.className = 'text-sm mt-3';
    card.appendChild(message);
    mfaScrollPanelToTop();

    if (!status.enabled && !status.pending) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mfa-primary';
        btn.textContent = 'تفعيل التحقق بخطوتين';
        btn.addEventListener('click', async () => {
            btn.disabled = true;
            try {
                const result = await mfaRpc('manager_mfa_enroll');
                mfaRenderEnroll(card, result.secret, result.otpauth_url);
            } catch {
                mfaPanelMessage('تعذر بدء التفعيل. حاول تاني.', 'error');
            } finally {
                btn.disabled = false;
            }
        });
        card.appendChild(btn);
    } else if (status.pending) {
        const note = document.createElement('p');
        note.className = 'text-sm mt-3';
        note.textContent = 'فيه تفعيل بدأ ومستني تأكيد بالرمز. أعد التفعيل لو مش شايف السر.';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'mfa-primary';
        btn.textContent = 'بدء التفعيل من جديد';
        btn.addEventListener('click', async () => {
            try {
                const result = await mfaRpc('manager_mfa_enroll');
                mfaRenderEnroll(card, result.secret, result.otpauth_url);
            } catch {
                mfaPanelMessage('تعذر بدء التفعيل.', 'error');
            }
        });
        card.append(note, btn);
    } else {
        const row = document.createElement('div');
        row.className = 'flex flex-wrap gap-2 mt-4';
        const regen = document.createElement('button');
        regen.type = 'button';
        regen.className = 'rounded-xl border px-4 py-2 text-sm';
        regen.textContent = 'رموز احتياطية جديدة';
        regen.addEventListener('click', () => mfaAskCode('تأكيد توليد رموز جديدة', 'اكتب رمز التطبيق أو رمز احتياطي', async (code) => {
            const result = await mfaRpc('manager_mfa_regenerate_codes', { p_code: code });
            if (!result.ok) { mfaPanelMessage(mfaErrorMessage(result), 'error'); return false; }
            mfaPanelMessage('الرموز القديمة بقت لاغية. احفظ الجديدة دلوقتي.', 'success');
            mfaRenderCodes(result.backup_codes || []);
            return true;
        }));
        const disable = document.createElement('button');
        disable.type = 'button';
        disable.className = 'rounded-xl border px-4 py-2 text-sm text-rose-600';
        disable.textContent = 'تعطيل التحقق بخطوتين';
        disable.addEventListener('click', () => mfaAskCode('تعطيل التحقق بخطوتين', 'اكتب رمز التطبيق أو رمز احتياطي', async (code) => {
            const result = await mfaRpc('manager_mfa_disable', { p_code: code });
            if (!result.ok) { mfaPanelMessage(mfaErrorMessage(result), 'error'); return false; }
            mfaPanelMessage('اتعطّل. الحساب رجع بكلمة المرور بس — يُفضّل ترجّعه فورًا.', 'success');
            setTimeout(() => renderSettings(), 1200);
            return true;
        }));
        row.append(regen, disable);
        card.appendChild(row);
    }

    panel.appendChild(card);
}

// مولد QR محلي (vendor/qrcode.js) بيتحمّل أول مرة بس، عشان الشاشة تشتغل أوفلاين
// ومن غير أي CDN (الـCSP مابيسمحش بغيره).
let qrLoaderPromise = null;
function ensureQrCode() {
    if (typeof window.qrcode === 'function') return Promise.resolve(true);
    if (qrLoaderPromise) return qrLoaderPromise;
    qrLoaderPromise = new Promise(resolve => {
        const script = document.createElement('script');
        script.src = 'vendor/qrcode.js';
        script.defer = true;
        script.onload = () => resolve(typeof window.qrcode === 'function');
        script.onerror = () => resolve(false);
        document.head.appendChild(script);
    });
    return qrLoaderPromise;
}

/** نسخ نص للحافظة، مع بديل للمتصفحات اللي بتمنع clipboard. */
async function mfaCopyText(text) {
    try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            await navigator.clipboard.writeText(text);
            return true;
        }
    } catch { /* fall through */ }
    try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(area);
        return ok;
    } catch {
        return false;
    }
}

// النصوص الطويلة (السر والرابط) بتلتف كاملة: مفيش سكرول أفقي مخفي ولا حروف مستخبية.
function mfaLongText(element) {
    element.style.whiteSpace = 'pre-wrap';
    element.style.wordBreak = 'break-all';
    element.style.overflowWrap = 'anywhere';
    element.style.direction = 'ltr';
    element.style.textAlign = 'center';
    element.style.maxWidth = '100%';
    element.style.overflowX = 'visible';
    element.style.letterSpacing = '0.08em';
    element.style.lineHeight = '1.6';
    return element;
}

// الكارت بيطول لما يتحول لشاشة التسجيل، ولو الصفحة كانت متسكرلة من الكارت اللي
// فوق، العنوان بيطلع فوق الشاشة ويبان «مقصوص من فوق». بنرجّع السكرول لأوله.
function mfaScrollPanelToTop() {
    const scroller = document.getElementById('settings-content');
    if (scroller && typeof scroller.scrollTo === 'function') {
        scroller.scrollTo({ top: 0, behavior: 'auto' });
    }
}

function mfaRenderEnroll(card, secret, otpauthUrl) {
    card.innerHTML = '';
    mfaScrollPanelToTop();
    const title = document.createElement('h5');
    title.className = 'font-bold text-start leading-relaxed';
    title.style.textAlign = 'start';
    title.textContent = '١) امسح رمز QR أو اكتب السر في تطبيق المصادقة';

    // رمز QR: يتلقط بالكاميرا أسرع وأسهل من الكتابة اليدوية.
    const qrBox = document.createElement('div');
    qrBox.id = 'mfaQrBox';
    qrBox.className = 'mx-auto mt-3 rounded-xl bg-white p-3 w-fit max-w-full';
    qrBox.setAttribute('aria-label', 'رمز QR لتسجيل تطبيق المصادقة');
    qrBox.style.display = 'none';
    card.append(title, qrBox);
    ensureQrCode().then(available => {
        if (!available) return;
        try {
            const qr = window.qrcode(0, 'M');
            qr.addData(otpauthUrl);
            qr.make();
            qrBox.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
            const svg = qrBox.querySelector('svg');
            if (svg) { svg.style.width = 'min(70vw, 220px)'; svg.style.height = 'auto'; svg.style.display = 'block'; }
            qrBox.style.display = 'block';
        } catch { /* QR مش متاح: السر والرابط لسه كفاية */ }
    });

    const secretLabel = document.createElement('p');
    secretLabel.className = 'mt-4 text-sm font-bold';
    secretLabel.textContent = 'أو اكتب السر ده في التطبيق:';
    const secretBox = document.createElement('code');
    secretBox.className = 'block w-full rounded-lg border px-3 py-2 mt-2';
    mfaLongText(secretBox);
    secretBox.textContent = secret;
    const copyRow = document.createElement('div');
    copyRow.className = 'mt-2 flex flex-wrap gap-2';
    const copySecret = document.createElement('button');
    copySecret.type = 'button';
    copySecret.className = 'rounded-xl border px-3 py-2 text-sm';
    copySecret.textContent = 'انسخ السر';
    const copyUrl = document.createElement('button');
    copyUrl.type = 'button';
    copyUrl.className = 'rounded-xl border px-3 py-2 text-sm';
    copyUrl.textContent = 'انسخ الرابط';
    const copyNote = document.createElement('p');
    copyNote.className = 'text-xs mt-2 opacity-80';
    copyNote.setAttribute('role', 'status');
    copySecret.addEventListener('click', async () => {
        copyNote.textContent = (await mfaCopyText(secret)) ? 'اتنسخ السر.' : 'تعذر النسخ — اكتبه من الصندوق فوق.';
    });
    copyUrl.addEventListener('click', async () => {
        copyNote.textContent = (await mfaCopyText(otpauthUrl)) ? 'اتنسخ الرابط.' : 'تعذر النسخ — استخدم رمز QR.';
    });
    copyRow.append(copySecret, copyUrl);

    const url = document.createElement('p');
    url.className = 'text-xs mt-3 opacity-80';
    mfaLongText(url);
    url.textContent = otpauthUrl;

    const step2 = document.createElement('p');
    step2.className = 'mt-4 text-sm font-bold text-start';
    step2.style.textAlign = 'start';
    step2.textContent = '٢) اكتب الرمز اللي ظهر في التطبيق:';
    card.append(secretLabel, secretBox, copyRow, copyNote, url, step2);

    const input = document.createElement('input');
    input.className = 'w-full app-input border rounded-xl px-3 py-3 text-center tracking-[0.4em] text-lg mt-2';
    input.inputMode = 'numeric';
    input.maxLength = 6;
    input.setAttribute('aria-label', 'رمز التطبيق');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mfa-primary';
    btn.textContent = 'تأكيد التفعيل';
    const message = document.createElement('p');
    message.id = 'mfaPanelMessage';
    message.className = 'text-sm mt-3';
    const codesBox = document.createElement('div');
    codesBox.id = 'mfaBackupCodesBox';

    btn.addEventListener('click', async () => {
        btn.disabled = true;
        try {
            const result = await mfaRpc('manager_mfa_confirm', { p_code: mfaNormalizeCode(input.value) });
            if (!result.ok) {
                message.textContent = mfaErrorMessage(result, 'الرمز مش صح. جرّب الرمز اللي بعده.');
                message.className = 'text-sm mt-3 text-rose-600';
                return;
            }
            card.innerHTML = '';
            const done = document.createElement('h5');
            done.className = 'font-bold text-emerald-600';
            done.textContent = 'اتفعّل. دي رموزك الاحتياطية — تظهر مرة واحدة بس';
            const hint = document.createElement('p');
            hint.className = 'text-sm opacity-80 mt-2';
            hint.textContent = 'كل رمز بيشتغل مرة واحدة، وبيستخدموا لو ضاع الموبايل. احفظهم في مكان آمن.';
            const freshCodesBox = document.createElement('div');
            freshCodesBox.id = 'mfaBackupCodesBox';
            card.append(done, hint, freshCodesBox);
            mfaRenderCodes(result.backup_codes || [], freshCodesBox);
            const chip = document.getElementById('mfaStatusChip');
            if (chip) chip.innerHTML = '<i class="fa-solid fa-shield-halved" aria-hidden="true"></i> مفعّل';
        } catch {
            message.textContent = 'تعذر التأكيد. حاول تاني.';
            message.className = 'text-sm mt-3 text-rose-600';
        } finally {
            btn.disabled = false;
        }
    });

    // العناصر دي اتضافت بالترتيب فوق (العنوان، QR، السر، النسخ، الرابط). هنا بنضيف
    // اللي بعدها بس — إعادة إضافة عنصر موجود بتنقله لآخر الكارت وبتلخبط الترتيب.
    card.append(input, btn, message, codesBox);
    input.focus();
}

/** نافذة صغيرة تطلب رمز قبل أي عملية حساسة (تعطيل/توليد رموز). */
function mfaAskCode(title, hint, handler) {
    const overlay = document.createElement('div');
    overlay.className = 'fixed inset-0 bg-slate-950/80 backdrop-blur-md flex items-center justify-center z-[70] p-4';
    overlay.innerHTML = `
        <div class="app-card border rounded-2xl shadow-2xl w-full max-w-sm p-5" dir="rtl">
            <h4 class="font-bold"></h4>
            <p class="text-sm opacity-80 mt-2"></p>
            <input class="w-full app-input border rounded-xl px-3 py-3 text-center tracking-[0.3em] mt-3" maxlength="11" aria-label="رمز التأكيد">
            <p class="text-sm mt-2 min-h-[1.25rem] text-rose-600"></p>
            <div class="flex gap-2 mt-2">
                <button type="button" class="mfa-primary flex-1">تأكيد</button>
                <button type="button" class="flex-1 rounded-xl border px-3 py-2">إلغاء</button>
            </div>
        </div>`;
    overlay.querySelector('h4').textContent = title;
    overlay.querySelector('p').textContent = hint;
    const input = /** @type {HTMLInputElement} */ (overlay.querySelector('input'));
    const err = overlay.querySelectorAll('p')[1];
    const [ok, cancel] = overlay.querySelectorAll('button');
    const close = () => overlay.remove();
    cancel.addEventListener('click', close);
    ok.addEventListener('click', async () => {
        ok.disabled = true;
        try {
            const done = await handler(mfaNormalizeCode(input.value));
            if (done) close();
        } catch {
            err.textContent = 'تعذر الاتصال. حاول تاني.';
        } finally {
            ok.disabled = false;
        }
    });
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok.click(); });
    document.body.appendChild(overlay);
    input.focus();
}

window.manzilMfa = manzilMfa;
