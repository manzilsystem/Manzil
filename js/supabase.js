// @ts-check
const SUPABASE_URL = 'https://musvcrkljccubwbcrtjs.supabase.co';
// المفتاح ده علني بطبيعته (sb_publishable_*): الحماية الفعلية في RLS على الجداول، والعميل لازم
// يعرفه عشان يتصل. مكتوب literal واحد مش مقسوم: التقسيم مكان بيحمي حاجة، وكان بيخلي أدوات فحص
// الأسرار ما تشوفوش — فلو حد حط مفتاح سري حقيقي بنفس الأسلوب كان هيفوت الفحص كمان.
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_ysHOFQfwUFZDlqT6RrOqHA_vGSHrNZs';
// عميل Supabase: مكتبته (vendor/supabase.js، 56 كيلو مضغوط) بقت تتحمّل مع حزمة التطبيق بعد شاشة الدخول.
// الزائر الجديد مش محتاجها خالص ليعرض شاشة الدخول ويكتب فيها؛ اللي عنده جلسة محفوظة بيستناها
// قبل ما يشوف الشاشة (نفس سلوكه القديم بالحرف، من غير وميض). العميل بيتعمل أول ما المكتبة توصل.
let supabaseClient = null;
let supabaseLibSettled = false;
/** @type {(value: boolean) => void} */
let resolveSupabaseLib = () => {};
const supabaseLibReady = new Promise((resolve) => { resolveSupabaseLib = /** @type {any} */ (resolve); });
window.manzilSupabaseConfig = { url: SUPABASE_URL, key: SUPABASE_PUBLISHABLE_KEY };
// الحزمة بتتأجل بعد شاشة الدخول، وjs/state.js هو اللي بيعرّف currentUserRole. الملف ده بيشتغل
// في الإقلاع، فبنضمن إن الاسم موجود قبل أي قراءة أو إسناد. state.js بعد كده بيعمل نفس الإعلان
// على نفس الخاصية العامة، فمفيش تعارض ومفيش تغيير في السلوك.
if (typeof currentUserRole === 'undefined') window.currentUserRole = null;

/** يستنى مكتبة Supabase (بسقف زمني) قبل أي استخدام للعميل. بترجع true لو العميل جاهز. */
function manzilWhenSupabaseReady(timeoutMs = 15000) {
    if (supabaseClient) return Promise.resolve(true);
    return Promise.race([
        supabaseLibReady,
        new Promise((resolve) => setTimeout(() => resolve(Boolean(supabaseClient)), timeoutMs))
    ]);
}

/** js/shell-loader.js بينده الدالة دي بعد تحميل كل سكربت من الحزمة: أول ما المكتبة توصل بنعمل العميل. */
function manzilOnShellScriptLoaded(src) {
    if (!src || !String(src).includes('vendor/supabase.js') || supabaseLibSettled) return;
    supabaseLibSettled = true;
    if (!window.supabase || typeof window.supabase.createClient !== 'function') { resolveSupabaseLib(false); return; }
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
    resolveSupabaseLib(true);
}
window.manzilOnShellScriptLoaded = manzilOnShellScriptLoaded;
// لو المكتبة كانت محمّلة أصلًا (تحميل سابق أو بيئة اختبار)، العميل بيتعمل فورًا.
if (window.supabase && typeof window.supabase.createClient === 'function') manzilOnShellScriptLoaded('vendor/supabase.js');

/** هل فيه جلسة محفوظة على الجهاز؟ فحص متزامن رخيص من localStorage — مش نداء شبكة.
 *  هو اللي بيقرر إذا كانت شاشة الدخول محتاجة مكتبة Supabase في الإقلاع ولا لأ. */
function hasStoredSupabaseSession() {
    try {
        for (let i = 0; i < localStorage.length; i += 1) {
            const key = localStorage.key(i);
            if (!key || !/^sb-.*-auth-token$/.test(key)) continue;
            const raw = localStorage.getItem(key);
            if (raw && raw !== 'null' && raw.length > 2) return true;
        }
    } catch { /* التصفح الخاص بيرفض التخزين */ }
    return false;
}
let activeSession = null;
// رسالة تبقى ظاهرة على شاشة الدخول حتى لو جاء حدث SIGNED_OUT بعدها ومسح نص الرسالة.
// صلاحية قصيرة: تُمسح بعد انقضاء المدة حتى لا تظهر رسالة قديمة عند خروج لاحق غير مرتبط.
const AUTH_NOTICE_TTL_MS = 30000;
let pendingAuthNotice = '';
let pendingAuthNoticeAt = 0;
function setAuthNotice(message) {
    pendingAuthNotice = message;
    pendingAuthNoticeAt = Date.now();
}
// يُقرأ دون مسح فوري: حدث SIGNED_OUT يصل مرتين (متزامن ثم مؤجل) وكلاهما يجب أن يعرض الرسالة.
// لكن القراءة بعد انتهاء الصلاحية تمسح الرسالة حتى لا تظهر في خروج لاحق لا علاقة له بها.
function peekAuthNotice() {
    if (pendingAuthNotice && Date.now() - pendingAuthNoticeAt > AUTH_NOTICE_TTL_MS) {
        clearAuthNotice();
    }
    return pendingAuthNotice;
}
function clearAuthNotice() {
    pendingAuthNotice = '';
    pendingAuthNoticeAt = 0;
}
let activeBuildingId = null;
let supabaseStateLoaded = false;
let authLoading = false;
let ownerMustChangePin = false;
// 'first' = the forced change after the PIN migration; 'voluntary' = the owner asked for it from
// their own settings. Same modal and same server function, different words and a different exit.
let ownerPinChangeMode = 'first';
let authLoginMode = 'manager';
let authGeneration = 0;
let passwordRecoveryPending = false;
const PASSWORD_RECOVERY_STORAGE_KEY = 'manzil.passwordRecoveryPending';

function supabaseIncomePurpose(purpose) {
    const value = String(purpose || '').trim();
    if (typeof normalizeIncomePurpose === 'function') return normalizeIncomePurpose(value);
    return ['subscription', 'services', 'development', 'emergency', 'penalty', 'donation', 'other', 'settlement'].includes(value) ? value : 'subscription';
}

function setPasswordRecoveryPending(pending) {
    passwordRecoveryPending = Boolean(pending);
    try {
        if (passwordRecoveryPending) localStorage.setItem(PASSWORD_RECOVERY_STORAGE_KEY, String(Date.now()));
        else localStorage.removeItem(PASSWORD_RECOVERY_STORAGE_KEY);
    } catch {}
}

function hasPendingPasswordRecovery() {
    try {
        const storedAt = Number(localStorage.getItem(PASSWORD_RECOVERY_STORAGE_KEY));
        if (!Number.isFinite(storedAt) || storedAt <= 0 || storedAt > Date.now() + 60000) {
            localStorage.removeItem(PASSWORD_RECOVERY_STORAGE_KEY);
            return false;
        }
        return true;
    } catch {
        return passwordRecoveryPending;
    }
}
let persistedAuditLogIds = new Set();
let activeBuildingVersion = 1;
let ownerNotificationsChannel = null;
let managerNotificationsChannel = null;
let pendingBuildingSelection = null;

function sessionIdentityOf(session) {
    if (!session) return '';
    return String(session.refresh_token || session.access_token || '');
}

function isCurrentAuthSession(session, generation) {
    if (!session || !activeSession) return false;
    if (session.user?.id !== activeSession.user?.id) return false;
    // «نفس الجلسة» مش «نفس الحساب» بس: رمز التحديث بيفضل ثابت مع تجديد الـaccess token،
    // وبيتغيّر لو المستخدم دخل من جديد. الاعتماد على العدّاد لوحده كان بيلغي التحميل لما
    // يوصل حدث قديم من جلسة سابقة، مع إن الجلسة الحالية ما اتغيّرتش.
    const identity = sessionIdentityOf(session);
    if (identity) return identity === sessionIdentityOf(activeSession);
    return generation === authGeneration;
}

// جلسة حقيقية عند العميل، مش متغير في التطبيق.
//
// loadState() كانت بتقرر «فيه جلسة» من activeSession، والطلبات نفسها بيمشيها
// supabaseClient بالتوكن اللي شايله هو. لو العميل مالوش توكن صالح (جلسة اتلغت،
// تجديد فشل، أو لسه ما استلمش التوكن)، الطلبات بتروح بالـanon — والـanon مالها
// أي صلاحية على جداول المبنى، فرد القاعدة بيبقى «permission denied for table …»
// (حادثة 14 ديسمبر 2026: audit_logs ظهرت على شاشة الدخول).
//
// عشان كده أي قراءة للبيانات بتبدأ بتأكيد إن العميل شايل توكن صالح لنفس المستخدم.
let lastLoadSkippedNoSession = false;
async function refreshClientSession() {
    try {
        const { data, error } = await supabaseClient.auth.refreshSession();
        if (error) return null;
        const session = data?.session || null;
        if (!session?.access_token) return null;
        if (!activeSession || activeSession.user?.id === session.user?.id) activeSession = session;
        return session;
    } catch {
        return null;
    }
}

async function hasLiveClientSession(expectedUserId) {
    try {
        const { data, error } = await supabaseClient.auth.getSession();
        if (error) return false;
        let session = data?.session || null;
        if (!session?.access_token || !session.user?.id) return false;
        if (expectedUserId && session.user.id !== expectedUserId) return false;
        // التوكن لازم يكون صالح دلوقتي، مش موجود بس: طلب بتوكن منتهي بيرجع بلا صلاحية.
        const expiresAt = Number(session.expires_at) || 0;
        if (!expiresAt || expiresAt * 1000 <= Date.now() + 30 * 1000) {
            session = await refreshClientSession();
            if (!session) return false;
            if (expectedUserId && session.user?.id !== expectedUserId) return false;
        }
        return true;
    } catch {
        return false;
    }
}

// حالة الجلسة كما يراها التطبيق نفسه، مش كما يراها الـDOM. صفحة التحديث
// (js/sw-register.js) بتسأل الدالة دي قبل أي إعادة تحميل: الكلاس session-locked
// معناه «مودال الدخول ظاهر»، مش «مفيش جلسة»، وبيبقى موجود طول الإقلاع.
if (typeof window !== 'undefined') {
    window.manzilSessionSnapshot = () => ({
        hasSession: Boolean(activeSession),
        authLoading: Boolean(authLoading)
    });
    if (typeof window.manzilAppReady === 'undefined') window.manzilAppReady = false;
}

function markAppReady() {
    if (typeof window !== 'undefined') window.manzilAppReady = true;
}

function setAuthModal(visible, message = '', tone = '') {
    const modal = document.getElementById('pinLockModal');
    if (!modal) return;
    document.body.classList.toggle('session-locked', visible);
    // setModalVisibility derives modal-open (syncScrollLocks in app.js owns it) from the open dialogs.
    setModalVisibility(modal, visible);
    const error = document.getElementById('pinErrorMsg');
    if (error) {
        // الرسالة إما نص واحد، أو {text, example}: سطر المطلوب وتحته سطر المثال الأصغر.
        const payload = message && typeof message === 'object' ? message : { text: message };
        const text = String(payload.text || '');
        const example = String(payload.example || '');
        const textNode = document.getElementById('pinErrorText');
        const exampleNode = document.getElementById('pinErrorExample');
        if (textNode) textNode.textContent = text;
        else error.textContent = text;
        if (exampleNode) {
            exampleNode.textContent = example;
            exampleNode.classList.toggle('hidden', !example);
        }
        error.classList.toggle('hidden', !text && !example);
        // Waiting for activation is information, not an error: no alarm colour.
        const informational = typeof isPendingActivationMessage === 'function' && isPendingActivationMessage(text);
        // نبرة السطر تتحدد بكلاس على نفس العنصر: تقدّم، نجاح، خبر، وإلا خطأ.
        const statusTone = !text ? '' : informational ? 'info' : (tone === 'progress' || tone === 'success' || tone === 'info' ? tone : 'error');
        error.classList.toggle('text-rose-400', !informational);
        error.classList.toggle('text-indigo-300', informational);
        error.classList.toggle('is-status-progress', statusTone === 'progress');
        error.classList.toggle('is-status-ok', statusTone === 'success' || statusTone === 'info');
        error.setAttribute('role', informational ? 'status' : 'alert');
    }
    if (visible) {
        const savedMode = readSavedLoginMode();
        if (savedMode && savedMode !== authLoginMode) setLoginMode(savedMode);
        setTimeout(() => document.getElementById('authIdentifier')?.focus(), 100);
    } else if (typeof clearOwnerPinRequestConfirmation === 'function') {
        // المالك دخل التطبيق: تأكيد طلب الرقم السري مبقى مالوش لزمة على شاشة الدخول.
        clearOwnerPinRequestConfirmation();
    }
}

/**
 * True when the owner-login call never got an answer from the server (offline, DNS, timeout),
 * as opposed to the server answering "wrong PIN". supabase-js reports that as FunctionsFetchError,
 * with no HTTP response attached.
 */
function isOwnerLoginNetworkFailure(error, details) {
    if (!error) return false;
    if (error.name === 'FunctionsFetchError') return true;
    if (error.name === 'FunctionsHttpError' || error.name === 'FunctionsRelayError') return false;
    const status = Number(error.context?.status);
    return !(status > 0) && !details?.error;
}

function showSupabaseError(message, example = '') {
    // رسالة الخطأ على شاشة الدخول: عربي دايمًا، والتفاصيل الخام في الكونسول بس.
    const text = typeof manzilUserError === 'function' ? manzilUserError(message) : message;
    setAuthModal(true, example ? { text, example } : text);
}

/** عزل اتجاهي لرقم لاتيني جوّه جملة عربية (LRI…PDI) عشان الأرقام والرموز ما تتقلبش. */
function isolateLtr(value) {
    return `\u2066${value}\u2069`;
}

/** تفريغ رسالة الخطأ من غير ما يمسح سطريها (النص + المثال). */
function clearAuthErrorText() {
    const error = document.getElementById('pinErrorMsg');
    const textNode = document.getElementById('pinErrorText');
    const exampleNode = document.getElementById('pinErrorExample');
    if (textNode) textNode.textContent = '';
    if (exampleNode) {
        exampleNode.textContent = '';
        exampleNode.classList.add('hidden');
    }
    if (error) {
        // عنصر قديم من غير سطرين (نسخة كاش): التنظيف العادي يكفي.
        if (!textNode && !exampleNode) error.textContent = '';
        error.classList.add('hidden');
    }
}

// خطأ تحميل البيانات على شاشة الدخول: المستخدم بيشوف رسالة عربية واحدة مفهومة،
// والتفاصيل الخام بتتنطبع في الكونسول بس. السبب: نص زي
// «permission denied for table audit_logs» (قراءة من غير جلسة، أي بالـanon) كان
// بيطلع للمستخدم على شاشة الدخول زي ما هو — 14 ديسمبر 2026.
const AUTH_LOAD_FAILED_MESSAGE = 'تعذر تحميل بيانات المبنى. اتأكد من الاتصال وحاول تدخل تاني.';
const AUTH_LOAD_OFFLINE_MESSAGE = 'تعذر الاتصال بالإنترنت. اتأكد من الشبكة وحاول تاني.';
/** رسالة الحالة المقصودة (حساب مجمّد/مرفوض/مش مرتبط) لو الخطأ معلّم userMessage. */
function userFacingLoadMessage(loadError) {
    return loadError && /** @type {any} */ (loadError).userMessage ? String(loadError.message || '') : '';
}

// سبب فشل آخر محاولة لإعادة التحميل بالجلسة الحالية. من غيره الخطأ بيتحوّل لـfalse
// والواجهة بتقول «تعذر تحميل بيانات المبنى» حتى لو الحساب مجمّد وله رسالة مقصودة.
/** @type {any} */
let lastReloadLoadError = null;

function authLoadFailureMessage(loadError) {
    try { console.error('Manzil: تعذر تحميل البيانات بعد الدخول', loadError); } catch { /* console blocked */ }
    if (typeof isBrowserOffline === 'function') {
        try { if (isBrowserOffline()) return AUTH_LOAD_OFFLINE_MESSAGE; } catch { /* ignore */ }
    }
    return AUTH_LOAD_FAILED_MESSAGE;
}

// The lock screen opens on the account type this device used last; the manager stays the fallback.
const LOGIN_MODE_STORAGE_KEY = 'manzilLoginMode';
function readSavedLoginMode() {
    try {
        const saved = localStorage.getItem(LOGIN_MODE_STORAGE_KEY);
        return saved === 'owner' || saved === 'manager' ? saved : '';
    } catch (error) {
        return '';
    }
}

function setLoginMode(mode) {
    const nextMode = mode === 'owner' ? 'owner' : 'manager';
    const changed = nextMode !== authLoginMode;
    authLoginMode = nextMode;
    try { localStorage.setItem(LOGIN_MODE_STORAGE_KEY, nextMode); } catch (error) { /* private mode: the screen still works */ }
    const isOwner = authLoginMode === 'owner';
    const identifierLabel = document.getElementById('authIdentifierLabel');
    const passwordLabel = document.getElementById('authPasswordLabel');
    const identifier = /** @type {HTMLInputElement | null} */ (document.getElementById('authIdentifier'));
    const password = /** @type {HTMLInputElement | null} */ (document.getElementById('authPassword'));
    const title = document.getElementById('pinLockTitle');
    const hint = document.getElementById('pinLockHint');
    const passwordToggle = document.getElementById('authPasswordToggle');
    const ownerHelp = document.getElementById('ownerLoginHelp');
    const managerRecovery = document.getElementById('managerRecoveryBtn');
    const managerSignup = document.getElementById('managerSignupLink');

    if (identifierLabel) identifierLabel.textContent = isOwner ? 'رقم الجوال المسجل للشقة' : 'البريد الإلكتروني للمدير';
    if (passwordLabel) passwordLabel.textContent = isOwner ? 'PIN المالك' : 'كلمة مرور المدير';
    if (identifier) {
        identifier.setAttribute?.('data-login-mode', isOwner ? 'owner' : 'manager');
        identifier.setAttribute?.('placeholder', isOwner ? 'الرقم المسجل عند إدارة العمارة' : 'البريد الإلكتروني للمدير');
        identifier.setAttribute?.('aria-label', isOwner ? 'رقم الجوال المسجل للشقة' : 'البريد الإلكتروني للمدير');
        identifier.setAttribute?.('inputmode', isOwner ? 'tel' : 'email');
        identifier.setAttribute?.('autocomplete', isOwner ? 'tel' : 'username');
        identifier.setAttribute?.('type', isOwner ? 'tel' : 'email');
    }
    if (password) {
        password.setAttribute?.('placeholder', isOwner ? 'PIN المالك — 6 أو 8 أرقام' : 'كلمة مرور المدير');
        password.setAttribute?.('aria-label', isOwner ? 'PIN المالك — 6 أرقام دائم أو 8 أرقام مؤقت' : 'كلمة مرور المدير');
        if (isOwner) password.setAttribute?.('inputmode', 'numeric');
        else password.removeAttribute?.('inputmode');
        if (isOwner) password.setAttribute?.('maxlength', '8');
        else password.removeAttribute?.('maxlength');
        password.setAttribute?.('autocomplete', 'current-password');
    }
    if (title) title.textContent = isOwner ? 'دخول مالك الشقة' : 'دخول مدير المبنى';
    if (hint) hint.textContent = isOwner
        ? 'استخدم الرمز المؤقت من 8 أرقام لأول دخول، ثم اختر PIN دائمًا من 6 أرقام.'
        : 'استخدم البريد الإلكتروني وكلمة مرور الحساب الإداري.';
    if (passwordToggle) passwordToggle.setAttribute('aria-label', isOwner ? 'إظهار PIN المالك' : 'إظهار كلمة المرور');
    if (ownerHelp) ownerHelp.classList.toggle('hidden', !isOwner);
    if (managerRecovery) managerRecovery.classList.toggle('hidden', isOwner);
    if (managerSignup) managerSignup.classList.toggle('hidden', isOwner);
    // تأكيد طلب الرقم السري بيفضل ظاهر في وضع المالك بس، ومستقل عن قسم المساعدة:
    // clearAuthenticatedState بيندي setLoginMode، ولولا كده كان القسم والتأكيد بيختفوا مع بعض.
    if (typeof refreshOwnerPinRequestConfirmation === 'function') refreshOwnerPinRequestConfirmation();

    for (const [id, selected] of /** @type {[string, boolean][]} */ ([['loginModeManager', !isOwner], ['loginModeOwner', isOwner]])) {
        const button = document.getElementById(id);
        if (!button) continue;
        button.setAttribute('aria-pressed', String(selected));
        button.className = 'auth-mode-button';
    }

    if (changed) {
        if (identifier) identifier.value = '';
        if (password) password.value = '';
        clearAuthErrorText();
    }
    return authLoginMode;
}

// The manager may check what they typed before submitting; the value itself never leaves the field.
function toggleAuthPasswordVisibility() {
    const password = /** @type {HTMLInputElement | null} */ (document.getElementById('authPassword'));
    const toggle = document.getElementById('authPasswordToggle');
    if (!password) return;
    const show = password.type === 'password';
    password.type = show ? 'text' : 'password';
    if (toggle) {
        toggle.setAttribute('aria-pressed', String(show));
        const icon = toggle.querySelector('i');
        if (icon) icon.className = show ? 'fa-solid fa-eye-slash' : 'fa-solid fa-eye';
        toggle.setAttribute('aria-label', `${show ? 'إخفاء' : 'إظهار'} ${authLoginMode === 'owner' ? 'PIN المالك' : 'كلمة المرور'}`);
    }
}

async function requestManagerPasswordReset() {
    const identifier = /** @type {HTMLInputElement | null} */ (document.getElementById('authIdentifier'));
    const email = identifier?.value.trim() || '';
    if (!/^\S+@\S+\.\S+$/.test(email)) {
        showSupabaseError('اكتب بريد المدير أولًا ثم اختر «نسيت كلمة مرور المدير؟».');
        identifier?.focus();
        return;
    }
    const button = /** @type {HTMLButtonElement | null} */ (document.getElementById('managerRecoveryBtn'));
    if (button) { button.disabled = true; button.textContent = 'جاري إرسال رابط الاستعادة...'; }
    try {
        const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: window.location.href });
        if (error) throw error;
        clearAuthNotice();
        setAuthModal(true, 'تم إرسال رابط استعادة كلمة المرور إلى بريد المدير. افحص البريد الوارد والرسائل غير المرغوبة.', 'success');
    } catch {
        showSupabaseError('تعذر إرسال رابط الاستعادة. تحقق من البريد والاتصال ثم حاول مجددًا.');
    } finally {
        if (button) { button.disabled = false; button.textContent = 'نسيت كلمة مرور المدير؟ أرسل رابط استعادة إلى البريد'; }
    }
}

/** Reader for the number typed on the login screen. analyzePhone (state.js) is tried first so a
 *  number typed with its country code and no "+" (966562913998) is accepted like the stored one.
 *  The old lenient rules stay underneath as a fallback: any stored legacy number the strict rules
 *  call odd (01312345678, +2001012345678) still logs in exactly as before, so no owner is locked out. */
function normalizeOwnerPhone(input) {
    const typed = normalizePinDigits(String(input || '').trim());
    if (typeof analyzePhone === 'function') {
        const parsed = analyzePhone(typed);
        if (parsed.ok) return parsed.e164;
    }
    let value = typed.replace(/[\s().-]/g, '');
    if (value.startsWith('00')) value = `+${value.slice(2)}`;
    if (value.startsWith('0') && /^01\d{9}$/.test(value)) value = `+20${value.slice(1)}`;
    else if (/^1\d{9}$/.test(value)) value = `+20${value}`;
    else if (/^20\d{10}$/.test(value)) value = `+${value}`;
    else if (!value.startsWith('+')) return null;
    return /^\+[1-9]\d{7,14}$/.test(value) ? value : null;
}

function normalizePinDigits(input) {
    return String(input || '').replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776));
}

function toSupabaseTimestamp(value) {
    const source = value === null || value === undefined || value === '' ? Date.now() : value;
    const date = new Date(source);
    if (Number.isNaN(date.getTime())) throw new TypeError('Invalid timestamp for Supabase');
    return date.toISOString();
}

function getBuildingPaymentSettings(value) {
    if (typeof normalizePaymentSettings === 'function') {
        return normalizePaymentSettings(value);
    }
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {
        cash: { enabled: true },
        wallet: { enabled: true, provider: '', accountName: '', number: '' },
        instapay: { enabled: true, accountName: '', address: '' },
        bank_transfer: { enabled: true, bankName: '', accountName: '', accountNumber: '', iban: '' }
    };
}

function mapResident(row) {
    return {
        id: row.id,
        userId: row.user_id || null,
        name: row.name,
        apartmentNumber: row.apartment_number,
        floor: row.floor || '',
        phone: row.phone || '',
        monthlyAmount: Number(row.monthly_amount) || 0,
        isRented: false,
        tenantName: '',
        tenantPhone: '',
        leaseStart: null,
        leaseEnd: null,
        rentAmount: null,
        depositAmount: null,
        notes: row.notes || '',
        createdAt: row.created_at,
        billingStartMonth: row.billing_start_month || null,
        subscriptionRates: [],
        subscriptionRateHistory: []
    };
}

function isMissingBillingStatusTable(error) {
    if (!error) return false;
    const text = `${error.code || ''} ${error.message || ''}`;
    return /42P01|PGRST205|resident_billing_status/.test(text) && /42P01|PGRST205|does not exist|schema cache/i.test(text);
}

// Suspension («معلّقة») is written through its own RPC, never through the building snapshot.
// status: a normalized {status:'suspended', sinceMonth, reviewMonth|null, reason, note} or null to bring the
// apartment back. Returning passes options.returnMonth so the period closes at that month and no suspended
// month is ever billed again; options.removePeriod drops one period outright (a backup restore that has to
// match the file exactly, or a suspension saved on the wrong month).
async function setResidentBillingStatusRemote(residentId, status, options = {}) {
    if (!supabaseClient || !activeBuildingId) throw new Error('no_active_building');
    const removePeriod = status ? null : (options.removePeriod || null);
    const { data, error } = await supabaseClient.rpc('set_resident_billing_status', {
        p_building_id: activeBuildingId,
        p_resident_id: residentId,
        p_status: status ? 'suspended' : (removePeriod ? 'remove' : 'active'),
        p_since_month: status ? status.sinceMonth : removePeriod,
        p_review_month: status ? status.reviewMonth : (removePeriod ? null : (options.returnMonth || null)),
        p_reason: status ? status.reason : null,
        p_note: status ? (status.note || null) : null
    });
    if (error) throw error;
    if (!data || data.ok !== true) throw new Error('billing_status_not_saved');
    // Adopt the new version only when nothing else saved in between; otherwise the next save conflicts and reloads.
    if (Number(data.version) === Number(activeBuildingVersion) + 1) activeBuildingVersion = Number(data.version);
    return data;
}

function attachResidentSubscriptionHistory(residents, rateRows = [], changeRows = []) {
    const ratesByResident = new Map();
    const changesByResident = new Map();

    for (const row of rateRows) {
        if (!row?.resident_id || !row.effective_month) continue;
        const rates = ratesByResident.get(row.resident_id) || [];
        rates.push({
            effectiveMonth: String(row.effective_month).slice(0, 10),
            monthlyAmount: Number(row.monthly_amount) || 0
        });
        ratesByResident.set(row.resident_id, rates);
    }

    for (const row of changeRows) {
        if (!row?.resident_id || !row.changed_at) continue;
        const changes = changesByResident.get(row.resident_id) || [];
        changes.push({
            id: row.id,
            effectiveMonth: String(row.effective_month).slice(0, 10),
            previousMonthlyAmount: row.previous_monthly_amount == null
                ? null
                : Number(row.previous_monthly_amount),
            newMonthlyAmount: Number(row.new_monthly_amount) || 0,
            changeType: row.change_type,
            changedAt: row.changed_at,
            changedBy: row.changed_by || null
        });
        changesByResident.set(row.resident_id, changes);
    }

    const now = appNow();
    const currentMonthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;

    return residents.map(resident => {
        const subscriptionRates = (ratesByResident.get(resident.id) || [])
            .sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth));
        let currentRate = null;
        for (const rate of subscriptionRates) {
            if (rate.effectiveMonth > currentMonthStart) break;
            currentRate = rate;
        }
        return {
            ...resident,
            monthlyAmount: currentRate ? currentRate.monthlyAmount : resident.monthlyAmount,
            subscriptionRates,
            subscriptionRateHistory: (changesByResident.get(resident.id) || [])
                .sort((a, b) => String(b.changedAt).localeCompare(String(a.changedAt)))
        };
    });
}

function mapIncome(row) {
    return { id: row.id, residentId: row.resident_id, amount: Number(row.amount) || 0, month: normalizeMonthLabel(row.month), notes: row.notes || '', paymentMethod: row.payment_method || null, cashAccountCode: row.cash_account_code || 'main', purposeCode: supabaseIncomePurpose(row.purpose_code), settlementAdjustmentId: row.settlement_adjustment_id || null, date: row.paid_at };
}

function mapExpense(row) {
    return {
        id: row.id, title: row.title, amount: Number(row.amount) || 0,
        category: row.category || 'أخرى', month: normalizeMonthLabel(row.month), notes: row.notes || '',
        cashAccountCode: row.cash_account_code || 'main', date: row.spent_at
    };
}

function mapResidentAdjustment(row) {
    return {
        id: row.id,
        residentId: row.resident_id,
        effectiveMonth: row.effective_month,
        kind: row.kind,
        amount: Number(row.amount) || 0,
        reason: row.reason || '',
        createdAt: row.created_at
    };
}

function mapCashTransfer(row) {
    return {
        id: row.id,
        fromAccountCode: row.from_account_code,
        toAccountCode: row.to_account_code,
        amount: Number(row.amount) || 0,
        notes: row.notes || '',
        transferredAt: row.transferred_at
    };
}

async function refreshCashboxSummary() {
    if (currentUserRole !== 'manager' || !activeBuildingId) return false;
    const buildingId = activeBuildingId;
    const { data, error } = await supabaseClient.rpc('get_cashbox_summary', {
        p_building_id: buildingId
    });
    if (error) throw error;
    if (currentUserRole !== 'manager' || activeBuildingId !== buildingId) return false;

    const summary = normalizeCashboxSummary(data);
    state.cashAccountBalances = summary.balances;
    state.cashTransfers = summary.transfers.map(mapCashTransfer);
    return true;
}

function mapNotice(row) {
    return { id: row.id, text: row.text, date: row.created_at };
}

function mapNotification(row) {
    return {
        id: row.id,
        buildingId: row.building_id,
        // الشقة اللي الإشعار بيتخصها (null لإشعارات الحساب/المبنى): بيها بنعرف نكتب شارة الشقة.
        targetResidentId: row.target_resident_id || null,
        title: row.title,
        body: row.body,
        kind: row.kind,
        severity: row.severity,
        actionPath: row.action_path || '',
        readAt: row.read_at || null,
        createdAt: row.created_at
    };
}

function mapAudit(row) {
    return {
        id: row.id, action: row.action, details: row.details || '',
        actorId: row.actor_id || null, actorName: row.actor?.full_name || '', date: row.created_at
    };
}

async function supabaseQuery(table, columns = '*') {
    const { data, error } = await supabaseClient.from(table).select(columns);
    if (error) throw error;
    return data || [];
}

// Stored sequential receipt numbers (audit H2). A missing table or a failed read keeps the
// last known numbers and receipts fall back to their reference code.
let receiptNumberMap = new Map();
// F9: نسخة بيانات الإيصال لحظة إصداره (payload)، عشان الإيصال المطبوع مايتغيّرش بعد كده.
let receiptPayloadMap = new Map();

function receiptNumberFor(groupKey) {
    return receiptNumberMap.get(String(groupKey || '')) || null;
}

function receiptPayloadFor(groupKey) {
    return receiptPayloadMap.get(String(groupKey || '')) || null;
}

async function loadReceiptNumbers() {
    if (!activeBuildingId) return;
    const buildingId = activeBuildingId;
    try {
        const next = new Map();
        const nextPayloads = new Map();
        // عمود payload بيتضاف بالهجرة؛ لو السيرفر لسه ماعندهوش بنقرا الأرقام بس.
        let columns = 'group_key,receipt_no,payload';
        for (let offset = 0; ; offset += 1000) {
            let { data, error } = await supabaseClient.from('receipts')
                .select(columns)
                .eq('building_id', buildingId)
                .order('receipt_no', { ascending: true })
                .range(offset, offset + 999);
            if (error && columns.includes('payload')) {
                columns = 'group_key,receipt_no';
                offset = -1000;
                next.clear();
                nextPayloads.clear();
                continue;
            }
            if (error) throw error;
            const page = data || [];
            page.forEach(row => {
                const key = String(row.group_key);
                next.set(key, Number(row.receipt_no));
                if (row.payload && typeof row.payload === 'object') nextPayloads.set(key, row.payload);
            });
            if (page.length < 1000) break;
        }
        if (activeBuildingId === buildingId) {
            receiptNumberMap = next;
            receiptPayloadMap = nextPayloads;
        }
    } catch (error) {
        // Numbers are a display extra; never block loading or saving.
    }
}

/* F14: بلاغ الدفعة لازم يتسجل في القاعدة قبل أي حاجة، مش رسالة واتساب وخلاص.
   السيرفر بيمنع التكرار (نفس الشقة/الشهر/المبلغ/اليوم) وبيبعت إشعار لكل مديري العمارة. */
async function recordOwnerPaymentReport({ buildingId, residentId, amount, monthKey, method, note, photoPath = null }) {
    if (!buildingId || !residentId) return { ok: false, reason: 'missing' };
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return { ok: false, reason: 'invalid_amount' };
    try {
        const { data, error } = await supabaseClient.rpc('owner_report_payment', {
            p_building_id: buildingId,
            p_resident_id: residentId,
            p_amount: Math.round(value * 100) / 100,
            p_month: monthKey || null,
            p_method: method || null,
            p_note: note || null,
            p_photo_path: photoPath || null
        });
        if (error) return { ok: false, reason: String(error.message || error.code || 'rpc_failed') };
        return { ok: true, id: data };
    } catch (error) {
        return { ok: false, reason: String(error?.message || 'rpc_failed') };
    }
}

/* صورة إثبات الدفع: بتترفع على Supabase Storage بتاعنا (باكيت خاص)، مش على واتساب.
   المسار <building_id>/<resident_id>/<file> هو نفس الشكل اللي سياسات التخزين و
   شرط الدالة على السيرفر بيتوقعوه. */
const OWNER_PAYMENT_PROOF_BUCKET = 'owner-payment-proofs';
const OWNER_PAYMENT_PROOF_MAX_BYTES = 5 * 1024 * 1024;
const OWNER_PAYMENT_PROOF_MIME = Object.freeze(['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']);

function ownerPaymentProofExtension(file) {
    const fromName = String(file?.name || '').split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5);
    if (fromName === 'jpg' || fromName === 'jpeg' || fromName === 'png' || fromName === 'webp' || fromName === 'heic' || fromName === 'heif') return fromName;
    const fromType = String(file?.type || '').toLowerCase();
    if (fromType === 'image/png') return 'png';
    if (fromType === 'image/webp') return 'webp';
    if (fromType === 'image/heic') return 'heic';
    if (fromType === 'image/heif') return 'heif';
    return 'jpg';
}

/**
 * رفع صورة الإثبات. بترجع مسار الملف (اللي بيتخزن في photo_path) أو سبب فشل.
 * الفحص هنا قبل الرفع عشان المالك يشوف سبب واضح بدل خطأ من الخادم.
 */
async function uploadOwnerPaymentProof({ buildingId, residentId, file }) {
    if (!buildingId || !residentId || !file) return { ok: false, reason: 'missing' };
    const type = String(file.type || '').toLowerCase();
    if (type && !OWNER_PAYMENT_PROOF_MIME.includes(type)) return { ok: false, reason: 'unsupported_type' };
    if (Number(file.size) > OWNER_PAYMENT_PROOF_MAX_BYTES) return { ok: false, reason: 'too_large' };
    if (!Number(file.size)) return { ok: false, reason: 'empty_file' };
    const path = buildingId + '/' + residentId + '/' + Date.now() + '-' + Math.random().toString(36).slice(2, 8) + '.' + ownerPaymentProofExtension(file);
    try {
        const { error } = await supabaseClient.storage
            .from(OWNER_PAYMENT_PROOF_BUCKET)
            .upload(path, file, { contentType: type || 'image/jpeg', upsert: false, cacheControl: '3600' });
        if (error) return { ok: false, reason: String(error.message || 'upload_failed') };
        return { ok: true, path };
    } catch (error) {
        return { ok: false, reason: String(error?.message || 'upload_failed') };
    }
}

/* بلاغات المالك لشقة واحدة، الأحدث الأول. RLS بتسمح للمالك بشقته وللمدير بعمارته. */
async function loadOwnerPaymentReportsForResident(buildingId, residentId, limit = 20) {
    if (!buildingId || !residentId) return null;
    try {
        const { data, error } = await supabaseClient
            .from('owner_payment_reports')
            .select('id,month,amount,note,photo_path,status,decided_at,decision_reason,created_at')
            .eq('building_id', buildingId)
            .eq('resident_id', residentId)
            .order('created_at', { ascending: false })
            .limit(limit);
        if (error) return null;
        return Array.isArray(data) ? data : [];
    } catch (error) {
        return null;
    }
}

/* بلوب صورة الإثبات: القراءة من التخزين بتمر بالتوكن بتاع الجلسة، والصورة بتتعرض
   من blob: (مسموح في CSP) بدل رابط عام — الباكيت خاص. */
async function downloadOwnerPaymentProof(path) {
    if (!path) return null;
    try {
        const { data, error } = await supabaseClient.storage.from(OWNER_PAYMENT_PROOF_BUCKET).download(String(path));
        if (error || !data) return null;
        return data;
    } catch (error) {
        return null;
    }
}

async function supabaseQueryAllById(table, columns = '*', pageSize = 1000) {
    const rows = [];
    for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await supabaseClient.from(table)
            .select(columns)
            .order('id', { ascending: true })
            .range(offset, offset + pageSize - 1);
        if (error) throw error;
        const page = data || [];
        rows.push(...page);
        if (page.length < pageSize) return rows;
    }
}

function assistantChatScopeKey() {
    return currentUserRole === 'owner'
        ? `owner-${String(typeof currentResidentId === 'string' ? currentResidentId : '')}`
        : 'manager';
}

function assistantChatResidentId() {
    return currentUserRole === 'owner' && typeof currentResidentId === 'string' && currentResidentId
        ? currentResidentId
        : null;
}

async function loadAssistantChatHistory() {
    if (!activeSession?.user?.id || !activeBuildingId) return null;
    const scopeKey = assistantChatScopeKey();
    const { data: conversation, error: conversationError } = await supabaseClient
        .from('assistant_conversations')
        .select('id,context,updated_at')
        .eq('building_id', activeBuildingId)
        .eq('scope_key', scopeKey)
        .limit(1)
        .maybeSingle();
    if (conversationError) throw conversationError;
    if (!conversation) return { messages: [], context: {}, cleared: false };
    let messagesQuery = supabaseClient
        .from('assistant_messages')
        .select('sender_type,body,created_at,metadata')
        .eq('conversation_id', conversation.id)
        .order('created_at', { ascending: false })
        .limit(30);
    const chatEpoch = typeof conversation.context?.chat_epoch === 'string' ? conversation.context.chat_epoch : null;
    if (chatEpoch) messagesQuery = messagesQuery.eq('metadata->>chat_epoch', chatEpoch);
    const { data: messages, error: messagesError } = await messagesQuery;
    if (messagesError) throw messagesError;
    // Fetch the newest 30 rows, then restore chronological order for the chat.
    // Ascending + limit used to load the oldest 30 and drop recent messages.
    const ordered = (messages || []).slice().reverse();
    // A conversation that carries a chat epoch has been cleared at least once. When nothing has been written
    // since, that is a deliberately empty chat, which is not the same as a store that was never filled.
    return { messages: ordered, context: conversation.context || {}, cleared: Boolean(chatEpoch) && ordered.length === 0 };
}

// A clear on another device can land between the epoch read and the insert below, which would leave the new
// message outside the current epoch: every device would then read the chat as cleared and the user's own words
// would vanish from it. The append re-reads the epoch after writing and stamps the message again when it moved,
// so the words stay in the chat. The limit only bounds the loop; a clear is rare and two in a row rarer.
const ASSISTANT_EPOCH_RESTAMP_LIMIT = 3;

function assistantChatEpoch(context) {
    return context && typeof context.chat_epoch === 'string' ? context.chat_epoch : null;
}

async function appendAssistantChatMessage(senderType, body, metadata = {}) {
    if (!activeSession?.user?.id || !activeBuildingId) return false;
    const scopeKey = assistantChatScopeKey();
    const { data: conversation, error: conversationError } = await supabaseClient
        .from('assistant_conversations')
        .upsert({
            building_id: activeBuildingId,
            user_id: activeSession.user.id,
            resident_id: assistantChatResidentId(),
            scope_key: scopeKey,
            title: 'عم عبده'
        }, { onConflict: 'building_id,user_id,scope_key' })
        .select('id,context')
        .single();
    if (conversationError) throw conversationError;
    const insertWithEpoch = epoch => supabaseClient
        .from('assistant_messages')
        .insert({
            conversation_id: conversation.id,
            building_id: activeBuildingId,
            sender_id: senderType === 'user' ? activeSession.user.id : null,
            sender_type: senderType === 'user' ? 'user' : 'assistant',
            body: String(body || '').slice(0, 12000),
            metadata: {
                ...(metadata && typeof metadata === 'object' ? metadata : {}),
                ...(epoch ? { chat_epoch: epoch } : {})
            }
        });
    let epoch = assistantChatEpoch(conversation.context);
    for (let attempt = 0; attempt < ASSISTANT_EPOCH_RESTAMP_LIMIT; attempt += 1) {
        const { error: messageError } = await insertWithEpoch(epoch);
        if (messageError) throw messageError;
        const { data: latest, error: latestError } = await supabaseClient
            .from('assistant_conversations')
            .select('context')
            .eq('id', conversation.id)
            .maybeSingle();
        if (latestError) throw latestError;
        const current = assistantChatEpoch(latest && latest.context);
        if (current === epoch) return true;
        epoch = current;
    }
    return true;
}

async function clearAssistantChatHistory() {
    if (!activeSession?.user?.id || !activeBuildingId) return false;
    const scopeKey = assistantChatScopeKey();
    const { data: conversation, error: conversationError } = await supabaseClient
        .from('assistant_conversations')
        .upsert({
            building_id: activeBuildingId,
            user_id: activeSession.user.id,
            resident_id: assistantChatResidentId(),
            scope_key: scopeKey,
            title: 'عم عبده'
        }, { onConflict: 'building_id,user_id,scope_key' })
        .select('id,context')
        .single();
    if (conversationError) throw conversationError;
    const chatEpoch = typeof crypto?.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const { error: clearError } = await supabaseClient
        .from('assistant_conversations')
        .update({ context: { ...(conversation.context || {}), period: null, residentId: null, chat_epoch: chatEpoch } })
        .eq('id', conversation.id);
    if (clearError) throw clearError;
    return true;
}

window.manzilAssistantChatStore = Object.freeze({
    isAvailable: () => Boolean(activeSession?.user?.id && activeBuildingId),
    load: loadAssistantChatHistory,
    append: appendAssistantChatMessage,
    clear: clearAssistantChatHistory
});

// Mobile browsers freeze the realtime socket while the app is in the background, so a notification can
// arrive (and push) without the list knowing. Refetch the list when the app wakes up or a push lands.
const NOTIFICATIONS_REFRESH_MIN_GAP_MS = 5000;
let notificationsRefreshInFlight = false;
let notificationsRefreshedAt = 0;
/* حالة تحميل الإشعارات: 'loading' قبل ما الطلب يخلص، 'ready' لما تبقى القايمة
   هي الحقيقة، و'error' لو الطلب فشل. الواجهة بتفرّق بين التلاتة عشان ما تقولش
   «مفيش إشعارات» وهي لسه بتجيب أو الطلب وقع. */
let notificationsLoadState = 'ready';
let notificationsLoadError = null;

/** إعادة رسم سطح الإشعارات المفتوح بس (لوحة المدير أو لوحة المالك).
    لو مفيش لوحة مفتوحة مفيش حاجة تترسم — نفس عقد المسار القديم. */
function renderNotificationsSurface() {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const id = currentUserRole === 'owner' ? 'ownerNotificationsMenu' : 'managerNotificationsMenu';
    const menu = document.getElementById(id);
    if (!menu || menu.classList.contains('hidden')) return;
    if (currentUserRole === 'owner') {
        if (typeof renderOwnerNotificationsMenu === 'function') renderOwnerNotificationsMenu();
    } else if (typeof renderManagerNotifications === 'function') {
        renderManagerNotifications();
    }
}

async function refreshNotificationsFromServer(options = {}) {
    const role = currentUserRole;
    if ((role !== 'owner' && role !== 'manager') || !activeSession?.user?.id || !activeBuildingId || !supabaseStateLoaded) return false;
    // مفيش طلب هيتعمل دلوقتي (أوفلاين أو الطلب الأخير لسه قريب): الحالة اللي عندنا
    // هي آخر حقيقة معروفة، فبنطلع من «بيتحمّل» بدل ما نعلّق الواجهة عليه.
    if (typeof navigator !== 'undefined' && navigator.onLine === false) { notificationsLoadState = 'ready'; renderNotificationsSurface(); return false; }
    if (notificationsRefreshInFlight) return false;
    const now = Date.now();
    if (!options.force && now - notificationsRefreshedAt < NOTIFICATIONS_REFRESH_MIN_GAP_MS) { notificationsLoadState = 'ready'; renderNotificationsSurface(); return false; }
    notificationsRefreshInFlight = true;
    notificationsRefreshedAt = now;
    notificationsLoadState = 'loading';
    notificationsLoadError = null;
    renderNotificationsSurface();
    const session = activeSession;
    const buildingId = activeBuildingId;
    try {
        let query = supabaseClient.from('notifications')
            .select('id,building_id,target_user_id,target_resident_id,kind,title,body,severity,action_path,read_at,created_at')
            .eq('building_id', buildingId);
        query = role === 'owner' ? query.eq('target_user_id', session.user.id) : query.is('target_user_id', null);
        const { data, error } = await query.order('created_at', { ascending: false }).limit(50);
        if (error) throw error;
        // The user may have signed out or switched building while the request ran.
        if (activeSession !== session || activeBuildingId !== buildingId || currentUserRole !== role) return false;
        const list = (data || []).map(mapNotification);
        if (role === 'owner') {
            state.ownerNotifications = list;
            if (typeof renderOwnerPortal === 'function') renderOwnerPortal();
        } else {
            state.managerNotifications = list;
            if (typeof renderManagerNotifications === 'function') renderManagerNotifications();
            // نفس لحظة تحديث الجرس: عدّاد قرارات الملاك المستنية على تاب التقارير.
            if (typeof refreshReportsTabDecisionBadge === 'function') refreshReportsTabDecisionBadge();
        }
        return true;
    } catch (error) {
        console.warn('Could not refresh notifications:', error);
        notificationsLoadError = error;
        notificationsLoadState = 'error';
        return false;
    } finally {
        notificationsRefreshInFlight = false;
        if (notificationsLoadState === 'loading') notificationsLoadState = 'ready';
        renderNotificationsSurface();
    }
}

function setupNotificationsAutoRefresh() {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function'
        || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') refreshNotificationsFromServer();
    });
    window.addEventListener('focus', () => refreshNotificationsFromServer());
    window.addEventListener('online', () => refreshNotificationsFromServer({ force: true }));
    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.addEventListener('message', event => {
            if (event.data?.type === 'manzil-push-received') refreshNotificationsFromServer({ force: true });
        });
    }
}
setupNotificationsAutoRefresh();

function stopOwnerNotificationsRealtime() {
    if (!ownerNotificationsChannel) return;
    const channel = ownerNotificationsChannel;
    ownerNotificationsChannel = null;
    if (typeof supabaseClient.removeChannel === 'function') {
        supabaseClient.removeChannel(channel).catch(error => {
            console.warn('Could not stop owner notification realtime channel:', error);
        });
    }
}

function subscribeOwnerNotificationsRealtime() {
    stopOwnerNotificationsRealtime();
    if (currentUserRole !== 'owner' || !activeSession?.user?.id || !supabaseClient.channel) return;
    const userId = activeSession.user.id;
    ownerNotificationsChannel = supabaseClient
        .channel(`owner-notifications:${userId}`)
        .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `target_user_id=eq.${userId}`
        }, payload => {
            const row = payload.new;
            if (!row || row.building_id !== activeBuildingId) return;
            const notification = mapNotification(row);
            const index = state.ownerNotifications.findIndex(item => item.id === notification.id);
            if (index >= 0) state.ownerNotifications[index] = notification;
            else state.ownerNotifications.unshift(notification);
            state.ownerNotifications = state.ownerNotifications.slice(0, 50);
            renderOwnerPortal();
        })
        .on('postgres_changes', {
            event: 'UPDATE',
            schema: 'public',
            table: 'notifications',
            filter: `target_user_id=eq.${userId}`
        }, payload => {
            const row = payload.new;
            if (!row || row.building_id !== activeBuildingId) return;
            const notification = mapNotification(row);
            const index = state.ownerNotifications.findIndex(item => item.id === notification.id);
            if (index >= 0) state.ownerNotifications[index] = notification;
            else state.ownerNotifications.unshift(notification);
            renderOwnerPortal();
        })
        .subscribe(status => {
            if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                console.warn('Owner notification realtime channel status:', status);
            }
        });
}

function stopManagerNotificationsRealtime() {
    if (!managerNotificationsChannel) return;
    const channel = managerNotificationsChannel;
    managerNotificationsChannel = null;
    if (typeof supabaseClient.removeChannel === 'function') {
        supabaseClient.removeChannel(channel).catch(error => {
            console.warn('Could not stop manager notification realtime channel:', error);
        });
    }
}

function subscribeManagerNotificationsRealtime() {
    stopManagerNotificationsRealtime();
    if (currentUserRole !== 'manager' || !activeSession?.user?.id || !supabaseClient.channel || !activeBuildingId) return;
    const applyRow = row => {
        if (!row || row.building_id !== activeBuildingId || row.target_user_id !== null) return;
        const notification = mapNotification(row);
        state.managerNotifications = Array.isArray(state.managerNotifications) ? state.managerNotifications : [];
        const index = state.managerNotifications.findIndex(item => item.id === notification.id);
        if (index >= 0) state.managerNotifications[index] = notification;
        else state.managerNotifications.unshift(notification);
        state.managerNotifications = state.managerNotifications.slice(0, 50);
        if (typeof renderManagerNotifications === 'function') renderManagerNotifications();
    };
    managerNotificationsChannel = supabaseClient
        .channel(`manager-notifications:${activeBuildingId}`)
        .on('postgres_changes', {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `building_id=eq.${activeBuildingId}`
        }, payload => applyRow(payload.new))
        .on('postgres_changes', {
            event: 'UPDATE',
            schema: 'public',
            table: 'notifications',
            filter: `building_id=eq.${activeBuildingId}`
        }, payload => applyRow(payload.new))
        .subscribe(status => {
            if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
                console.warn('Manager notification realtime channel status:', status);
            }
        });
}

function escapeBuildingLabel(value) {
    return String(value || '').replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    })[character]);
}

// Set only while reloading the building the user is already working in (after a save conflict).
// The building chooser must never open then: a form that is still open holds this building's data.
let preferredBuildingIdForReload = null;

/* تبديل العقار النشط في التطبيق من غير خروج ولا إعادة تحميل للصفحة.
   بيمشي على نفس مسار الإقلاع (loadState بيقرأ preferredBuildingIdForReload)، وبيرجّع false
   لو المستخدم مش عضو في العقار أو التحميل فشل — وساعتها بنرجّع الحالة القديمة زي ما كانت. */
async function switchActiveBuilding(buildingId) {
    if (!buildingId || buildingId === activeBuildingId) return false;
    const prior = { id: activeBuildingId, version: activeBuildingVersion, role: currentUserRole, state };
    preferredBuildingIdForReload = buildingId;
    try {
        const loaded = await loadState();
        if (!loaded || activeBuildingId !== buildingId) {
            activeBuildingId = prior.id;
            activeBuildingVersion = prior.version;
            currentUserRole = prior.role;
            state = prior.state;
            return false;
        }
        await openAuthenticatedApp();
        return true;
    } catch (error) {
        activeBuildingId = prior.id;
        activeBuildingVersion = prior.version;
        currentUserRole = prior.role;
        state = prior.state;
        return false;
    } finally {
        preferredBuildingIdForReload = null;
    }
}

async function reloadCurrentBuildingState() {
    const buildingId = activeBuildingId;
    if (!buildingId) return false;
    preferredBuildingIdForReload = buildingId;
    const prior = { state, version: activeBuildingVersion, role: currentUserRole };
    try {
        showBootSkeletons();
        const loaded = await loadState();
        if (!!loaded && activeBuildingId === buildingId) return true;
        // Something else switched buildings mid-reload: put the original
        // building and its data back so a retry cannot save into another one.
        activeBuildingId = buildingId;
        activeBuildingVersion = prior.version;
        currentUserRole = prior.role;
        state = prior.state;
        return false;
    } catch (error) {
        activeBuildingId = buildingId;
        activeBuildingVersion = prior.version;
        currentUserRole = prior.role;
        state = prior.state;
        throw error;
    } finally {
        clearBootSkeletons();
        preferredBuildingIdForReload = null;
    }
}

async function chooseBuildingMembership(memberships, session, generation) {
    if (!Array.isArray(memberships) || memberships.length === 0) return null;
    if (preferredBuildingIdForReload) {
        return memberships.find(item => item.building_id === preferredBuildingIdForReload) || null;
    }
    if (memberships.length === 1) return memberships[0];

    const buildingIds = memberships.map(item => item.building_id);
    const { data: buildings, error } = await supabaseClient.from('buildings')
        .select('id,name').in('id', buildingIds);
    if (!isCurrentAuthSession(session, generation)) return null;
    if (error) throw error;

    const names = new Map((buildings || []).map(building => [building.id, building.name || 'مبنى بدون اسم']));
    const select = document.getElementById('buildingContextSelect');
    const modal = document.getElementById('buildingContextModal');
    if (!select || !modal) throw new Error('واجهة اختيار المبنى غير متاحة.');

    select.innerHTML = memberships.map(membership => {
        const name = names.get(membership.building_id);
        if (!name) throw new Error('تعذر تحميل اسم أحد المباني المرتبطة بالحساب.');
        const roleLabel = membership.role === 'manager' ? 'مدير' : 'مالك';
        return '<option value="' + escapeBuildingLabel(membership.building_id) + '">' +
            escapeBuildingLabel(name) + ' — ' + roleLabel + '</option>';
    }).join('');

    return new Promise(resolve => {
        pendingBuildingSelection = { memberships, session, generation, resolve };
        setModalVisibility(modal, true);
        select.focus?.();
    });
}

function confirmBuildingSelection() {
    const pending = pendingBuildingSelection;
    if (!pending) return false;
    if (!isCurrentAuthSession(pending.session, pending.generation)) {
        pendingBuildingSelection = null;
        const modal = document.getElementById('buildingContextModal');
        setModalVisibility(modal, false);
        pending.resolve(null);
        return false;
    }
    const selectedId = /** @type {HTMLSelectElement | null} */ (document.getElementById('buildingContextSelect'))?.value;
    const membership = pending.memberships.find(item => item.building_id === selectedId);
    if (!membership) return false;

    pendingBuildingSelection = null;
    const modal = document.getElementById('buildingContextModal');
    setModalVisibility(modal, false);
    pending.resolve(membership);
    return true;
}

// أخطاء الصلاحية/التوكن: سببها إن الطلب خرج بلا جلسة صالحة، مش إن المستخدم عمل حاجة.
function isAuthOrPermissionError(error) {
    const code = String(error?.code || '');
    const status = Number(error?.status || error?.statusCode || 0);
    const message = String(error?.message || '');
    if (code === '42501' || code === 'PGRST301' || code === '28000') return true;
    if (status === 401 || status === 403) return true;
    return /permission denied|jwt expired|invalid jwt|not authenticated|not_authenticated/i.test(message);
}

/**
 * التحميل بيمشي على ~٢٠ استعلام بعد بوابة واحدة. الجلسة ممكن تتغيّر في النص
 * (تجديد التوكن في تاب تاني، تسجيل خروج في تاب تاني، فشل تجديد)، فالاستعلامات
 * اللي بعدها بتخرج بلا توكن وترجع «permission denied for table …». هنا بنجدد
 * الجلسة ونعيد التحميل مرة واحدة بدل ما نعرض خطأ قاعدة بيانات للمستخدم.
 */
/**
 * بعد إصدار رمز المالك اللي بيتغيّر فعلاً هو سطر الشقة (user_id/phone) وسطر ملف المالك
 * في profiles. تحميل الحالة كلها بعد الإصدار (19 طلب) كان بيأخّر ظهور الرمز من غير
 * داعي، فبنقرأ السطر اللي اتغيّر وبنحدّثه في الحالة. بيرجّع true/false زي loadState عشان
 * نفس مسار رسائل الخطأ يفضل شغّال.
 */
async function refreshResidentAfterOwnerAccess(residentId) {
    if (!activeBuildingId || !residentId) return false;
    // نفس بوابة loadState: مفيش قراءة ولا عرض رمز على جلسة ضاعت في النص.
    try {
        if (!activeSession || !(await hasLiveClientSession(activeSession.user.id))) return false;
        const { data: row, error } = await supabaseClient
            .from('residents')
            .select('id,user_id,name,apartment_number,floor,phone,monthly_amount,created_at,billing_start_month')
            .eq('building_id', activeBuildingId)
            .eq('id', residentId)
            .maybeSingle();
        if (error || !row) return false;
        const residents = Array.isArray(state.residents) ? state.residents : [];
        const index = residents.findIndex(item => item.id === residentId);
        if (index < 0) return false;
        const previous = residents[index];
        const mapped = mapResident(row);
        // سجل الاشتراك مش جزء من قراءة الشقة، فبيفضل زي ما هو.
        residents[index] = {
            ...previous,
            ...mapped,
            subscriptionRates: previous.subscriptionRates || [],
            subscriptionRateHistory: previous.subscriptionRateHistory || []
        };
        // ملف المالك: قراءة للتحقق بس؛ فشلها ما يمنعش عرض الرمز (RLS على profiles).
        if (mapped.userId) {
            try {
                await supabaseClient.from('profiles')
                    .select('id,full_name,phone,must_change_pin')
                    .eq('id', mapped.userId)
                    .maybeSingle();
            } catch { /* best effort */ }
        }
        return true;
    } catch {
        return false;
    }
}

async function loadState() {
    try {
        return await loadStateOnce();
    } catch (error) {
        if (!isAuthOrPermissionError(error)) throw error;
        if (!(await refreshClientSession())) {
            lastLoadSkippedNoSession = true;
            return false;
        }
        return await loadStateOnce();
    }
}

async function loadStateOnce() {
    const session = activeSession;
    const generation = authGeneration;
    if (!session) return false;
    // بوابة الجلسة الحقيقية: مفيش أي قراءة قبل التأكد إن العميل شايل توكن صالح.
    if (!(await hasLiveClientSession(session.user.id))) {
        lastLoadSkippedNoSession = true;
        return false;
    }
    lastLoadSkippedNoSession = false;
    const { data: memberships, error: membershipError } = await supabaseClient
        .from('building_members').select('building_id, role').eq('user_id', session.user.id).order('building_id');
    if (!isCurrentAuthSession(session, generation)) return false;
    if (membershipError) throw membershipError;
    if (!memberships?.length) {
        const pendingMessage = typeof resolveMemberlessSignupMessage === 'function' ? await resolveMemberlessSignupMessage(session) : '';
        // رسالة مقصودة للمستخدم (حساب مجمّد / مرفوض / مش مرتبط بمبنى). لازم توصل زي ما هي،
        // مش تتحوّل لرسالة «تعذر تحميل بيانات المبنى» اللي بتخلّي المستخدم يفتكر النت فاصل.
        const membershipError = /** @type {Error & { userMessage?: boolean }} */ (
            new Error(pendingMessage || 'لا يوجد مبنى مرتبط بهذا الحساب. اطلب من المدير ربط الحساب أولاً.'));
        membershipError.userMessage = true;
        throw membershipError;
    }
    const membership = await chooseBuildingMembership(memberships, session, generation);
    if (!membership || !isCurrentAuthSession(session, generation)) return false;
    activeBuildingId = membership.building_id;
    activeBuildingVersion = 1;
    currentUserRole = membership.role;
    // Owners wait for their profile first (must_change_pin blocks every data read). Managers have no
    // such gate, so the profile, building and data queries below all go out in one parallel round.
    const profileRequest = () => supabaseClient.from('profiles')
        .select('must_change_pin,theme_preference,full_name,phone').eq('id', session.user.id).maybeSingle();
    let ownerProfileResult = null;
    if (currentUserRole === 'owner') {
        ownerProfileResult = await profileRequest();
        if (!isCurrentAuthSession(session, generation)) return false;
        if (ownerProfileResult.error) throw ownerProfileResult.error;
    }
    const gateProfile = ownerProfileResult?.data || null;
    // تغيير المبنى أو الدور يعني بيانات مختلفة: امسح نماذج التقارير المخزنة.
    if (typeof clearReportModelCache === 'function') clearReportModelCache();
    ownerMustChangePin = currentUserRole === 'owner' && gateProfile?.must_change_pin === true;
    currentProfileName = typeof gateProfile?.full_name === 'string' ? gateProfile.full_name.trim() || null : null;
    currentProfilePhone = typeof gateProfile?.phone === 'string' ? gateProfile.phone.trim() || null : null;
    if (ownerMustChangePin) {
        stopOwnerNotificationsRealtime();
        stopManagerNotificationsRealtime();
        if (typeof state !== 'undefined') state = {
            ...state, buildingName: '', managerName: '', managerPhone: '', buildingCity: '', buildingLatitude: null, buildingLongitude: null, defaultSubscription: 0,
            startingBalance: 0, floorCount: 0, apartmentsPerFloor: 0,
            residents: [], income: [], expenses: [], notices: [], ownerNotifications: [], managerNotifications: [], auditLogs: [],
            adjustments: [],
            cashAccountBalances: { main: 0, development: 0, emergency: 0 }, cashTransfers: [],
            currentTheme: 'dark', paymentSettings: getBuildingPaymentSettings(null), subscriptionDueDay: 1, subscriptionGraceDays: 0, paymentAllocationPolicy: 'oldest_first', receiptThankYouTemplate: null, reminderMessageTemplate: null, lastUpdated: Date.now()
        };
        persistedAuditLogIds = new Set();
        currentResidentId = null;
        supabaseStateLoaded = false;
        // access.js بيتحمّل مع حزمة التطبيق؛ لو لسه ما وصلش، بوابة المالك مش مرسومة أصلاً.
        if (typeof clearOwnerPortal === 'function') clearOwnerPortal();
        // render.js بيتحمّل مع حزمة التطبيق: مفيش حاجة مرسومة قبل ما توصل.
        if (typeof renderAll === 'function') renderAll();
        return true;
    }
    const buildingColumns = 'id,name,manager_name,manager_phone,city,latitude,longitude,default_subscription,starting_balance,current_theme,payment_settings,subscription_due_day,subscription_grace_days,payment_allocation_policy,receipt_thank_you_template,arrears_reminder_template,floor_count,apartments_per_floor,state_version';
    // The arrears reminder schedule columns ship as manual SQL that may not be applied yet; a missing
    // column (PGRST204 / 42703) must never break loading the building, so that case falls back to the
    // plain column list. Normal case: one request instead of two.
    const buildingRequest = async () => {
        const combined = await supabaseClient.from('buildings')
            .select(buildingColumns + ',arrears_reminders_enabled,arrears_reminder_day')
            .eq('id', membership.building_id).single();
        if (!combined.error) return { building: combined.data, reminderColumns: true };
        if (combined.error.code !== 'PGRST204' && combined.error.code !== '42703') throw combined.error;
        const plain = await supabaseClient.from('buildings').select(buildingColumns).eq('id', membership.building_id).single();
        if (plain.error) throw plain.error;
        return { building: plain.data, reminderColumns: false };
    };
    const notificationsColumns = 'id,building_id,target_user_id,target_resident_id,kind,title,body,severity,action_path,read_at,created_at';
    const notificationsQuery = currentUserRole === 'owner'
        ? supabaseClient.from('notifications')
            .select(notificationsColumns)
            .eq('building_id', activeBuildingId)
            .eq('target_user_id', session.user.id)
            .order('created_at', { ascending: false })
            .limit(50)
        : currentUserRole === 'manager'
            ? supabaseClient.from('notifications')
                .select(notificationsColumns)
                .eq('building_id', activeBuildingId)
                .is('target_user_id', null)
                .order('created_at', { ascending: false })
                .limit(50)
            : Promise.resolve({ data: [], error: null });
    const cashboxSummaryQuery = currentUserRole === 'manager'
        ? supabaseClient.rpc('get_cashbox_summary', { p_building_id: activeBuildingId })
        : Promise.resolve({ data: null, error: null });
    const isManager = currentUserRole === 'manager';
    // user_id لازم في الدورين: بوابة المالك بتفلتر شققه بحسابه هو (ownerUnits في
    // access.js) عشان ما تعرضش شقق حد تاني لو حالة مدير فضلت على نفس الجهاز.
    // من غيره الفلتر بيرجّع صفر شقق، وشريط تبديل الشقق ما بيترسمش أبدًا.
    const residentColumns = isManager
        ? 'id,user_id,name,apartment_number,floor,phone,monthly_amount,created_at,billing_start_month'
        : 'id,user_id,name,apartment_number,floor,monthly_amount,created_at,billing_start_month';
    const incomeColumns = isManager
        ? 'id,resident_id,amount,month,notes,payment_method,cash_account_code,purpose_code,settlement_adjustment_id,paid_at'
        : 'id,resident_id,amount,month,notes,payment_method,cash_account_code,purpose_code,settlement_adjustment_id,paid_at';
    const expenseColumns = 'id,title,amount,category,month,notes,cash_account_code,spent_at';
    const noticeColumns = 'id,text,created_at';
    const auditColumns = 'id,action,details,actor_id,created_at,actor:profiles!audit_logs_actor_id_fkey(full_name)';
    // الأحدث أولًا: المراجعة اليومية بتبدأ من آخر عملية. من غير ترتيب كانت بترجع بترتيب
    // الإدخال، فأحدث العمليات كانت آخر الصفحة ورا «عرض المزيد» (الجرد، ١٣ ديسمبر ٢٠٢٦).
    const auditLogsQuery = isManager
        ? supabaseClient.from('audit_logs').select(auditColumns)
            .order('created_at', { ascending: false })
            .then(({ data, error }) => { if (error) throw error; return data || []; })
        : Promise.resolve([]);
    const subscriptionRatesQuery = supabaseClient.from('resident_subscription_rates')
        .select('resident_id,effective_month,monthly_amount')
        .eq('building_id', activeBuildingId)
        .order('effective_month', { ascending: true });
    const subscriptionRateHistoryQuery = isManager
        ? supabaseClient.from('resident_subscription_rate_changes')
            .select('id,resident_id,effective_month,previous_monthly_amount,new_monthly_amount,change_type,changed_at,changed_by')
            .eq('building_id', activeBuildingId)
            .order('changed_at', { ascending: false })
        : Promise.resolve({ data: [], error: null });
    const residentLeaseDetailsQuery = isManager
        ? supabaseClient.from('resident_lease_details')
            .select('resident_id,is_rented,tenant_name,tenant_phone,lease_start,lease_end,rent_amount,deposit_amount')
            .eq('building_id', activeBuildingId)
        : Promise.resolve({ data: [], error: null });
    // Apartment billing status (suspended). One row per suspension period, and a period may be open
    // (review_month null) when no return date is known. A missing table (migration not applied yet) means
    // every apartment is active; any other error stops the load rather than billing a paused apartment.
    const residentBillingStatusQuery = supabaseClient.from('resident_billing_status')
        .select('resident_id,status,since_month,review_month')
        .eq('building_id', activeBuildingId)
        .order('since_month', { ascending: true });
    // Reason and note are manager-only (own table, own policy); an owner never loads them.
    const residentBillingStatusDetailsQuery = isManager
        ? supabaseClient.from('resident_billing_status_details')
            .select('resident_id,since_month,reason,note')
            .eq('building_id', activeBuildingId)
        : Promise.resolve({ data: [], error: null });
    const residentAdjustmentsQuery = supabaseClient.from('resident_adjustments')
        .select('id,resident_id,effective_month,kind,amount,reason,created_at')
        .eq('building_id', activeBuildingId)
        .order('effective_month', { ascending: true });
    const [
        residents, income, expenses, notices, auditLogs, residentNotes,
        notificationsResult, cashboxSummaryResult,
        subscriptionRatesResult, subscriptionRateHistoryResult, residentAdjustmentsResult,
        residentLeaseDetailsResult, , , managerProfileResult, buildingBundle, residentBillingStatusResult, residentBillingStatusDetailsResult
    ] = await Promise.all([
        supabaseQuery('residents', residentColumns),
        supabaseQueryAllById('income', incomeColumns),
        isManager ? supabaseQuery('expenses', expenseColumns) : Promise.resolve([]),
        supabaseQuery('notices', noticeColumns),
        auditLogsQuery,
        currentUserRole === 'manager' ? supabaseQuery('resident_internal_notes', 'resident_id,notes') : Promise.resolve([]),
        notificationsQuery,
        cashboxSummaryQuery,
        subscriptionRatesQuery,
        subscriptionRateHistoryQuery,
        residentAdjustmentsQuery,
        residentLeaseDetailsQuery,
        loadReceiptNumbers(),
        typeof loadArrearsRemindersSent === 'function' ? loadArrearsRemindersSent() : Promise.resolve(),
        ownerProfileResult || profileRequest(),
        buildingRequest(),
        residentBillingStatusQuery,
        residentBillingStatusDetailsQuery
    ]);
    if (!isCurrentAuthSession(session, generation)) return false;
    if (managerProfileResult.error) throw managerProfileResult.error;
    const profile = managerProfileResult.data;
    currentProfileName = typeof profile?.full_name === 'string' ? profile.full_name.trim() || null : null;
    const building = buildingBundle.building;
    activeBuildingVersion = Number(building.state_version) || 1;
    let arrearsRemindersEnabled = true;
    let arrearsReminderDay = 5;
    if (buildingBundle.reminderColumns) {
        arrearsRemindersEnabled = building.arrears_reminders_enabled !== false;
        arrearsReminderDay = Math.min(28, Math.max(1, Number(building.arrears_reminder_day) || 5));
    }
    if (notificationsResult.error) throw notificationsResult.error;
    if (cashboxSummaryResult.error) throw cashboxSummaryResult.error;
    if (subscriptionRatesResult.error) throw subscriptionRatesResult.error;
    if (subscriptionRateHistoryResult.error) throw subscriptionRateHistoryResult.error;
    if (residentAdjustmentsResult.error) throw residentAdjustmentsResult.error;
    if (residentLeaseDetailsResult.error) throw residentLeaseDetailsResult.error;
    const billingStatusMissing = isMissingBillingStatusTable(residentBillingStatusResult.error)
        || isMissingBillingStatusTable(residentBillingStatusDetailsResult.error);
    if (residentBillingStatusResult.error && !billingStatusMissing) throw residentBillingStatusResult.error;
    if (residentBillingStatusDetailsResult.error && !billingStatusMissing) throw residentBillingStatusDetailsResult.error;
    const billingDetailsByPeriod = new Map((billingStatusMissing ? [] : (residentBillingStatusDetailsResult.data || []))
        .map(row => [`${row.resident_id}|${row.since_month}`, row]));
    const billingPeriodsByResident = new Map();
    (billingStatusMissing ? [] : (residentBillingStatusResult.data || [])).forEach(row => {
        const detail = billingDetailsByPeriod.get(`${row.resident_id}|${row.since_month}`);
        const period = normalizeBillingStatus({
            status: row.status, sinceMonth: row.since_month, reviewMonth: row.review_month,
            reason: detail?.reason, note: detail?.note
        });
        if (!period) return;
        if (!billingPeriodsByResident.has(row.resident_id)) billingPeriodsByResident.set(row.resident_id, []);
        billingPeriodsByResident.get(row.resident_id).push(period);
    });
    const cashboxSummary = currentUserRole === 'manager'
        ? normalizeCashboxSummary(cashboxSummaryResult.data)
        : { balances: { main: 0, development: 0, emergency: 0 }, transfers: [] };
    // إعادة تحميل البيانات من السيرفر تستبدل الحالة بالكامل.
    if (typeof clearReportModelCache === 'function') clearReportModelCache();
    /* تفضيل الواجهة على الجهاز بيحسم مع السيرفر بقاعدة الأحدث-يكسب قبل ما الحالة تتبني. */
    const serverTheme = resolveUserTheme(building.current_theme, profile?.theme_preference, currentUserRole);
    const uiPrefs = typeof window !== 'undefined' ? /** @type {any} */ (window).ManzilUiPrefs : null;
    const themeOnLoad = uiPrefs && typeof uiPrefs.resolveTheme === 'function'
        ? uiPrefs.resolveTheme(serverTheme)
        : { theme: serverTheme, source: 'server', needsSync: false };
    if (uiPrefs && typeof uiPrefs.write === 'function') {
        const patch = { theme: themeOnLoad.theme, needsSync: themeOnLoad.needsSync === true };
        if (themeOnLoad.source === 'server') patch.syncedFrom = themeOnLoad.theme;
        uiPrefs.write(patch);
    }
    if (typeof state !== 'undefined') state = {
        ...state,
        buildingName: building.name || 'Manzil',
        managerName: building.manager_name || '',
        managerPhone: building.manager_phone || '',
        buildingCity: building.city || '',
        buildingLatitude: Number.isFinite(Number(building.latitude)) && building.latitude !== null ? Number(building.latitude) : null,
        buildingLongitude: Number.isFinite(Number(building.longitude)) && building.longitude !== null ? Number(building.longitude) : null,
        defaultSubscription: Number(building.default_subscription) || 0,
        startingBalance: Number(building.starting_balance) || 0,
        currentTheme: themeOnLoad.theme,
        paymentSettings: applyNewBuildingPaymentDefaults(building.payment_settings, !Number(building.floor_count) && !Number(building.apartments_per_floor) && residents.length === 0 && income.length === 0),
        subscriptionDueDay: Math.min(28, Math.max(1, Number(building.subscription_due_day) || 1)),
        subscriptionGraceDays: Math.min(31, Math.max(0, Number(building.subscription_grace_days) || 0)),
        paymentAllocationPolicy: ['oldest_first', 'selected_month_first'].includes(building.payment_allocation_policy) ? building.payment_allocation_policy : 'oldest_first',
        arrearsRemindersEnabled,
        arrearsReminderDay,
        receiptThankYouTemplate: building.receipt_thank_you_template ?? null,
        reminderMessageTemplate: building.arrears_reminder_template ?? null,
        floorCount: Number(building.floor_count) || 0,
        apartmentsPerFloor: Number(building.apartments_per_floor) || 0,
        residents: attachResidentSubscriptionHistory(residents.map(mapResident), subscriptionRatesResult.data || [], subscriptionRateHistoryResult.data || []),
        income: income.map(mapIncome), expenses: expenses.map(mapExpense),
        adjustments: (residentAdjustmentsResult.data || []).map(mapResidentAdjustment),
        notices: notices.map(mapNotice),
        ownerNotifications: currentUserRole === 'owner' ? (notificationsResult.data || []).map(mapNotification) : [],
        managerNotifications: currentUserRole === 'manager' ? (notificationsResult.data || []).map(mapNotification) : [],
        auditLogs: auditLogs.map(mapAudit),
        cashAccountBalances: cashboxSummary.balances,
        cashTransfers: cashboxSummary.transfers.map(mapCashTransfer),
        lastUpdated: Date.now()
    };
    state.residents.forEach(resident => {
        const periods = billingPeriodsByResident.get(resident.id) || [];
        resident.billingPeriods = periods;
        resident.billingStatus = periods.length && typeof getResidentBillingPeriod === 'function'
            ? getResidentBillingPeriod({ billingPeriods: periods })
            : (periods[periods.length - 1] || null);
    });
    if (currentUserRole === 'manager') {
        const notesByResident = new Map(residentNotes.map(row => [row.resident_id, row.notes || '']));
        const leaseDetailsByResident = new Map((residentLeaseDetailsResult.data || []).map(row => [row.resident_id, row]));
        state.residents.forEach(resident => {
            resident.notes = notesByResident.get(resident.id) || '';
            const lease = leaseDetailsByResident.get(resident.id);
            if (!lease) return;
            resident.isRented = lease.is_rented === true;
            resident.tenantName = lease.tenant_name || '';
            resident.tenantPhone = lease.tenant_phone || '';
            resident.leaseStart = lease.lease_start || null;
            resident.leaseEnd = lease.lease_end || null;
            resident.rentAmount = lease.rent_amount == null ? null : Number(lease.rent_amount);
            resident.depositAmount = lease.deposit_amount == null ? null : Number(lease.deposit_amount);
        });
    }
    persistedAuditLogIds = new Set(auditLogs.map(row => row.id));
    // مالك بأكتر من شقة: البوابة بتفتح على الشقة اللي اختارها آخر مرة، وإلا أول شقة.
    currentResidentId = currentUserRole === 'owner'
        ? resolveOwnerResidentId(state.residents, session.user.id)
        : null;
    if (currentUserRole === 'manager' && typeof initializeCashboxAccountingSnapshot === 'function') {
        initializeCashboxAccountingSnapshot();
    }
    supabaseStateLoaded = true;
    updateOfflineBanner();
    subscribeOwnerNotificationsRealtime();
    subscribeManagerNotificationsRealtime();
    if (typeof syncPushSubscription === 'function') syncPushSubscription();
    // بلاغات دفعات المالك: بتتحمّل مع حالة المالك عشان تظهر في بوابة المالك من أول رسم.
    if (currentUserRole === 'owner' && typeof loadOwnerPaymentReportsForOwner === 'function') {
        await loadOwnerPaymentReportsForOwner();
    }
    return true;
}

// Offline (audit M6): data already loaded stays readable and edits to building data are refused up
// front with a clear message instead of failing after retries. This adds no new persistent private
// cache on the device. Existing storage is unchanged: a pending cash transfer in sessionStorage is
// kept for a same-request retry. The banner is scoped to building edits only. Not gated: sign-in and
// account writes, theme, notification read marks, push subscriptions, assistant history and arrears
// reminder marks. The check is browser connectivity (navigator.onLine), not backend reachability: an
// online browser with an unreachable server fails through each call's own error path. After an
// ambiguous save the screen is rolled back locally, but the server may have committed, so refresh
// before retrying.
const OFFLINE_BANNER_ID = 'offlineBanner';

function syncOfflineBannerHeight() {
    if (typeof document === 'undefined' || !document.documentElement || !document.documentElement.style) return;
    const banner = document.getElementById(OFFLINE_BANNER_ID);
    const height = banner && banner.getBoundingClientRect ? Math.ceil(banner.getBoundingClientRect().height) : 0;
    document.documentElement.style.setProperty('--offline-banner-h', height + 'px');
}

// The banner sits in the page flow at the top (like the clock warning), so it pushes the layout down
// instead of covering the header. It is sticky, and the sticky app header moves down by its measured
// height (--offline-banner-h), so nothing is hidden at any width, even when the text wraps.
function updateOfflineBanner() {
    if (typeof document === 'undefined' || !document.body) return;
    let banner = document.getElementById(OFFLINE_BANNER_ID);
    const show = typeof isBrowserOffline === 'function' && isBrowserOffline() && supabaseStateLoaded;
    if (!show) {
        if (banner) banner.remove();
        if (document.body.classList) document.body.classList.remove('offline-banner-on');
        syncOfflineBannerHeight();
        return;
    }
    if (!banner) {
        banner = document.createElement('div');
        banner.id = OFFLINE_BANNER_ID;
        banner.setAttribute('role', 'status');
        banner.setAttribute('aria-live', 'polite');
        banner.textContent = 'غير متصل بالإنترنت: العرض فقط ولن تُحفظ تعديلات العمارة';
        document.body.prepend(banner);
        if (typeof ResizeObserver === 'function') new ResizeObserver(syncOfflineBannerHeight).observe(banner);
    }
    if (document.body.classList) document.body.classList.add('offline-banner-on');
    syncOfflineBannerHeight();
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('offline', updateOfflineBanner);
    window.addEventListener('online', updateOfflineBanner);
    window.addEventListener('resize', syncOfflineBannerHeight);
}

async function saveState() {
    if (currentUserRole !== 'manager' || !activeSession || !activeBuildingId || !supabaseStateLoaded) {
        if (currentUserRole === 'owner') toast('حساب المالك للعرض فقط', 'error');
        return false;
    }

    if (typeof requireOnlineForWrite === 'function' && !requireOnlineForWrite()) return false;

    // شهر بأي شكل غير المتخزن (أرقام عربية، «2026-12»، مسافات) يتحول للشكل الواحد
    // قبل الحفظ، ولو مش مفهوم بنرفض الحفظ بدل ما ندخل صف مايتفلترش بعد كده.
    const badMonthRow = (state.income || []).find(row => !canonicalMonthLabel(row.month))
        || (state.expenses || []).find(row => !canonicalMonthLabel(row.month));
    if (badMonthRow) {
        if (typeof toast === 'function') toast(`شهر غير مفهوم: «${badMonthRow.month ?? ''}». اختار الشهر من القايمة وحاول تاني.`, 'error');
        return false;
    }

    state.lastUpdated = Date.now();
    const requestId = arguments[0] || generateId();
    let payload;
    try {
        payload = {
        building: {
            name: state.buildingName || 'Manzil',
            manager_name: (typeof storableManagerName === 'function' ? storableManagerName(state.managerName) : String(state.managerName || '').trim()),
            manager_phone: state.managerPhone || null,
            city: String(state.buildingCity || '').trim(),
            latitude: Number.isFinite(Number(state.buildingLatitude)) ? Number(state.buildingLatitude) : null,
            longitude: Number.isFinite(Number(state.buildingLongitude)) ? Number(state.buildingLongitude) : null,
            default_subscription: Number(state.defaultSubscription) || 0,
            starting_balance: Number(state.startingBalance) || 0,
            current_theme: state.currentTheme || 'dark',
            payment_settings: getBuildingPaymentSettings(state.paymentSettings),
            subscription_due_day: Math.min(28, Math.max(1, Number(state.subscriptionDueDay) || 1)),
            subscription_grace_days: Math.min(31, Math.max(0, Number(state.subscriptionGraceDays) || 0)),
            payment_allocation_policy: ['oldest_first', 'selected_month_first'].includes(state.paymentAllocationPolicy) ? state.paymentAllocationPolicy : 'oldest_first'
        },
        residents: state.residents.map(r => ({
            id: r.id, user_id: r.userId || null, name: r.name,
            apartment_number: r.apartmentNumber, floor: r.floor || null, phone: r.phone || null,
            monthly_amount: Number(r.monthlyAmount) || 0, notes: r.notes || null,
            created_at: toSupabaseTimestamp(r.createdAt),
            billing_start_month: r.billingStartMonth || null,
            ...(r.isRented !== undefined ? {
                is_rented: r.isRented === true,
                tenant_name: r.tenantName || null,
                tenant_phone: r.tenantPhone || null,
                lease_start: r.leaseStart || null,
                lease_end: r.leaseEnd || null,
                rent_amount: r.rentAmount === '' || r.rentAmount == null ? null : Number(r.rentAmount),
                deposit_amount: r.depositAmount === '' || r.depositAmount == null ? null : Number(r.depositAmount)
            } : {})
        })),
        income: state.income.map(i => ({
            id: i.id, resident_id: i.residentId, amount: Number(i.amount) || 0,
            month: canonicalMonthLabel(i.month), notes: i.notes || null, payment_method: i.paymentMethod || null,
            cash_account_code: i.cashAccountCode || 'main',
            purpose_code: supabaseIncomePurpose(i.purposeCode),
            settlement_adjustment_id: i.settlementAdjustmentId || null,
            paid_at: toSupabaseTimestamp(i.date)
        })),
        expenses: state.expenses.map(e => ({
            id: e.id, title: e.title, amount: Number(e.amount) || 0,
            category: e.category || 'أخرى', month: canonicalMonthLabel(e.month), notes: e.notes || null,
            cash_account_code: e.cashAccountCode || 'main', spent_at: toSupabaseTimestamp(e.date)
        })),
        notices: state.notices.map(n => ({
            id: n.id, text: n.text, created_at: toSupabaseTimestamp(n.date)
        })),
        audit_logs: state.auditLogs.filter(l => !persistedAuditLogIds.has(l.id)).map(l => ({
            id: l.id, action: l.action, details: l.details || null,
            created_at: toSupabaseTimestamp(l.date)
        })),
        subscription_rates: state.residents.flatMap(resident =>
            (Array.isArray(resident.subscriptionRates) ? resident.subscriptionRates : []).map(rate => ({
                resident_id: resident.id,
                effective_month: rate.effectiveMonth,
                monthly_amount: Number(rate.monthlyAmount)
            }))
        ),
        resident_adjustments: (Array.isArray(state.adjustments) ? state.adjustments : []).map(adjustment => ({
            id: adjustment.id,
            resident_id: adjustment.residentId,
            effective_month: adjustment.effectiveMonth,
            kind: adjustment.kind,
            amount: Number(adjustment.amount) || 0,
            reason: adjustment.reason || '',
            created_at: toSupabaseTimestamp(adjustment.createdAt)
        }))
        };
    } catch (error) {
        console.error('Could not prepare Supabase snapshot:', error);
        toast('تعذر تجهيز البيانات للحفظ. راجع التواريخ والحقول ثم حاول مجددًا.', 'error');
        return false;
    }

    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
            const { data, error } = await supabaseClient.rpc('persist_building_snapshot', {
                p_building_id: activeBuildingId,
                p_expected_version: activeBuildingVersion,
                p_request_id: requestId,
                p_payload: payload
            });
            if (error) throw error;
            if (data?.conflict) {
                showVersionConflictDialog();
                return false;
            }
            if (!data?.ok || !Number.isInteger(Number(data.version))) {
                throw new Error('Invalid persistence response');
            }
            activeBuildingVersion = Number(data.version);
            loadReceiptNumbers();
            payload.audit_logs.forEach(row => persistedAuditLogIds.add(row.id));
            if (typeof syncCashboxBalancesAfterSnapshot === 'function') {
                syncCashboxBalancesAfterSnapshot();
            }
            return true;
        } catch (error) {
            lastError = error;
            if (attempt === 0) {
                await new Promise(resolve => setTimeout(resolve, 350));
                // The first attempt may or may not have been committed (the retry reuses the same
                // idempotency key). If the connection is gone now, stop and say it is unconfirmed.
                if (typeof isBrowserOffline === 'function' && isBrowserOffline()) {
                    updateOfflineBanner();
                    toast('انقطع الاتصال أثناء الحفظ ولم نتأكد منه. بعد عودة الاتصال حدّث البيانات للتحقق قبل إعادة المحاولة.', 'error');
                    return false;
                }
            }
        }
    }

    console.error('Atomic Supabase save failed:', lastError);
    toast('تعذر تأكيد الحفظ. أعد تحميل البيانات للتحقق من آخر نسخة محفوظة قبل إعادة المحاولة.', 'error');
    return false;
}

// A save is refused when another device saved first (state_version moved). Say so in a dialog the
// user cannot miss, and offer a refresh. Forms stay open with what was typed; rollback only
// restores the data, not the inputs.
function showVersionConflictDialog(options = {}) {
    const body = document.getElementById('versionConflictBody');
    const keep = document.getElementById('versionConflictKeep');
    const status = document.getElementById('versionConflictStatus');
    const refresh = document.getElementById('versionConflictRefresh');
    const cancel = document.getElementById('versionConflictCancel');
    if (!body || !refresh || !cancel) {
        toast('حد تاني عدّل البيانات من جهاز آخر، والتغيير ده ما اتحفظش. حدّث الصفحة وأعد المحاولة.', 'error');
        return;
    }
    const refreshed = options.refreshed === true;
    const what = options.what || 'التغيير اللي عملته';
    body.textContent = refreshed
        ? `حد تاني عدّل البيانات من جهاز آخر بعد ما فتحت الشاشة، ف${what} ما اتنفذش. حدّثنا البيانات لآخر نسخة.`
        : `حد تاني عدّل البيانات من جهاز آخر بعد ما فتحت الشاشة، ف${what} ما اتحفظش. ده علشان ما نمسحش تعديله. دوس «تحديث» نجيب آخر نسخة، وبعدها راجع واحفظ تاني.`;
    if (keep) {
        keep.textContent = refreshed
            ? 'راجع الأرقام الجديدة وأعد العملية لو لسه محتاجها.'
            : 'لو كنت بتكتب في نموذج، اللي كتبته لسه قدامك. أي تغيير تاني عملته من غير نموذج (زي حذف) لازم تعمله تاني بعد التحديث.';
    }
    if (status) status.textContent = '';
    refresh.classList.toggle('hidden', refreshed);
    cancel.textContent = refreshed ? 'حسنًا' : 'إلغاء';
    openModal('versionConflictModal');
}

function dismissVersionConflict() {
    closeModal('versionConflictModal');
}

let versionConflictRefreshing = false;
async function refreshAfterVersionConflict() {
    if (versionConflictRefreshing) return;
    versionConflictRefreshing = true;
    const refresh = /** @type {HTMLButtonElement | null} */ (document.getElementById('versionConflictRefresh'));
    const status = document.getElementById('versionConflictStatus');
    if (refresh) { refresh.disabled = true; refresh.textContent = 'جارٍ التحديث...'; }
    if (status) status.textContent = '';
    try {
        if (!await reloadCurrentBuildingState()) throw new Error('Could not reload the same building after a version conflict');
        renderAll();
        closeModal('versionConflictModal');
        if (currentUserRole !== 'manager') {
            // Role changed while the dialog was up: no form can be saved any more.
            getOpenModals().forEach(modal => closeModal(modal.id));
        }
        toast('تم تحديث البيانات لآخر نسخة. راجع اللي كتبته واحفظ تاني.', 'success');
    } catch (error) {
        console.error('Refresh after version conflict failed:', error);
        if (status) status.textContent = 'التحديث ما نجحش. اتأكد من الاتصال وجرب تاني.';
    } finally {
        versionConflictRefreshing = false;
        if (refresh) { refresh.disabled = false; refresh.textContent = 'تحديث'; }
    }
}

function clearAuthenticatedState() {
    if (typeof closeModal === 'function') closeModal('versionConflictModal');
    stopIdleWatch();
    stopOwnerNotificationsRealtime();
    stopManagerNotificationsRealtime();
    if (typeof resetAssistantSessionForAuthChange === 'function') resetAssistantSessionForAuthChange();
    authGeneration += 1;
    if (pendingBuildingSelection) {
        const pending = pendingBuildingSelection;
        pendingBuildingSelection = null;
        pending.resolve(null);
    }
    const buildingModal = document.getElementById('buildingContextModal');
    if (buildingModal) {
        setModalVisibility(buildingModal, false);
    }
    activeSession = null;
    // Discard any uncertain cash-transfer draft bound to the outgoing building.
    // A pending request from a previous manager/session must never be restored
    // for a different identity or building.
    if (typeof clearCashTransferPending === 'function' && activeBuildingId) {
        clearCashTransferPending(activeBuildingId);
    }
    activeBuildingId = null;
    activeBuildingVersion = 1;
    supabaseStateLoaded = false;
    updateOfflineBanner();
    authLoading = false;
    // لا تبقى نماذج تقارير الجلسة السابقة بعد تسجيل الخروج أو تغيير الهوية.
    if (typeof clearReportModelCache === 'function') clearReportModelCache();
    ownerMustChangePin = false;
    currentUserRole = null;
    currentResidentId = null;
    currentProfileName = null;
    persistedAuditLogIds = new Set();
    if (typeof state !== 'undefined') state = {
        ...state,
        buildingName: '', managerName: '', managerPhone: '', buildingCity: '', buildingLatitude: null, buildingLongitude: null, defaultSubscription: 0,
        startingBalance: 0, floorCount: 0, apartmentsPerFloor: 0,
        residents: [], income: [], expenses: [], notices: [], ownerNotifications: [], auditLogs: [],
        adjustments: [],
        cashAccountBalances: { main: 0, development: 0, emergency: 0 }, cashTransfers: [],
        currentTheme: 'dark', paymentSettings: getBuildingPaymentSettings(null), subscriptionDueDay: 1, subscriptionGraceDays: 0, paymentAllocationPolicy: 'oldest_first', lastUpdated: 0
    };
    document.body.classList.remove('owner-mode');
    if (typeof clearOwnerPortal === 'function') clearOwnerPortal();
    const pinChangeModal = document.getElementById('ownerPinChangeModal');
    if (pinChangeModal) {
        setModalVisibility(pinChangeModal, false);
    }
    const tempPinModal = document.getElementById('ownerTempPinModal');
    if (tempPinModal) {
        setModalVisibility(tempPinModal, false);
    }
    for (const id of ['authIdentifier', 'authPassword', 'currentOwnerPin', 'newOwnerPin', 'confirmOwnerPin', 'ownerTempPinValue']) {
        const input = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
        if (input) input.value = '';
    }
    // Signing out keeps the account type this device last used; the manager stays the fallback.
    setLoginMode(readSavedLoginMode() || 'manager');
    // render.js بيتحمّل مع حزمة التطبيق: لو لسه ما وصلش مفيش حاجة مرسومة تتشال.
    if (typeof renderAll === 'function') { try { renderAll(); } catch (error) { console.error('Could not clear rendered session data:', error); } }
    const status = document.getElementById('syncStatus');
    if (status) status.textContent = 'الجلسة مقفلة';
    // كاش بيانات العمارة ميفضلش على الجهاز بعد القفل أو الخروج.
    purgeBuildingCaches();
    updateAccessSwitchButton();
}

async function signOutLocally() {
    // Stop this device receiving the account's push notifications before the session ends.
    if (typeof releasePushForSignOut === 'function') { try { await releasePushForSignOut(); } catch { /* best effort */ } }
    try {
        const { error } = await supabaseClient.auth.signOut({ scope: 'local' });
        return error || null;
    } catch (error) {
        return error;
    }
}

// الخروج اللي المستخدم بيطلبه بنفسه (قفل الجلسة / تبديل المستخدم): بيبطّل جلسات
// الحساب كلها على السيرفر (scope: 'global')، فأي توكن اتسرق من جهاز تاني بيموت معاه.
// مسارات التنظيف الداخلية (خطأ تحميل، استعادة كلمة مرور ملغاة) تفضل 'local' عشان
// عطل شبكة على جهاز واحد ميعملش خروج لباقي الأجهزة.
async function signOutEverywhere() {
    if (typeof releasePushForSignOut === 'function') { try { await releasePushForSignOut(); } catch { /* best effort */ } }
    try {
        const { error } = await supabaseClient.auth.signOut({ scope: 'global' });
        return error || null;
    } catch (error) {
        return error;
    }
}

// قفل الخمول بيمسح جلسة التاب ده بس: التوكن اللي في المتصفح يتبطّل ويتشال، وباقي
// الأجهزة اللي صاحبها سايبها مفتوحة تفضل زي ما هي.
async function signOutThisDevice() {
    if (typeof releasePushForSignOut === 'function') { try { await releasePushForSignOut(); } catch { /* best effort */ } }
    try {
        const { error } = await supabaseClient.auth.signOut({ scope: 'local' });
        return error || null;
    } catch (error) {
        return error;
    }
}

function showPasswordRecoveryModal() {
    const modal = document.getElementById('passwordRecoveryModal');
    if (!modal) {
        setAuthModal(true, 'تعذر فتح شاشة تغيير كلمة المرور. أعد فتح رابط الاستعادة.');
        return;
    }
    for (const id of ['recoveryNewPassword', 'recoveryConfirmPassword']) {
        const input = /** @type {HTMLInputElement | null} */ (document.getElementById(id));
        if (!input) continue;
        input.value = '';
        input.setCustomValidity('');
        // الحقل عليه minlength="12"، ورسالة المتصفح الافتراضية إنجليزية ومش بتقول الحد.
        // بنخليها بنفس كلام التحقق في الجافاسكريبت عشان المستخدم يشوف نفس الرسالة.
        if (!input.dataset.minLengthWired) {
            input.dataset.minLengthWired = '1';
            input.addEventListener('invalid', () => {
                input.setCustomValidity('يجب أن تتكون كلمة المرور من 12 حرفًا على الأقل.');
            });
            input.addEventListener('input', () => input.setCustomValidity(''));
        }
    }
    const error = document.getElementById('passwordRecoveryError');
    if (error) { error.textContent = ''; error.classList.add('hidden'); }
    setAuthModal(false);
    document.body.classList.add('session-locked');
    setModalVisibility(modal, true);
    setTimeout(() => document.getElementById('recoveryNewPassword')?.focus(), 100);
}

function hidePasswordRecoveryModal() {
    const modal = document.getElementById('passwordRecoveryModal');
    if (!modal) return;
    setModalVisibility(modal, false);
}

async function cancelPasswordRecovery() {
    setPasswordRecoveryPending(false);
    hidePasswordRecoveryModal();
    clearAuthenticatedState();
    await signOutLocally();
    setAuthModal(true, 'تم إلغاء استعادة كلمة المرور. سجّل الدخول أو اطلب رابط استعادة جديدًا.', 'info');
}

async function submitPasswordRecovery(event) {
    event.preventDefault();
    if (!passwordRecoveryPending || !activeSession) {
        setAuthModal(true, 'انتهت صلاحية رابط الاستعادة. اطلب رابطًا جديدًا.');
        hidePasswordRecoveryModal();
        return;
    }
    const password = /** @type {HTMLInputElement | null} */ (document.getElementById('recoveryNewPassword'))?.value || '';
    const confirmation = /** @type {HTMLInputElement | null} */ (document.getElementById('recoveryConfirmPassword'))?.value || '';
    const errorElement = document.getElementById('passwordRecoveryError');
    const button = /** @type {HTMLButtonElement | null} */ (document.getElementById('passwordRecoverySubmit'));
    const showError = message => {
        if (errorElement) { errorElement.textContent = message; errorElement.classList.remove('hidden'); }
    };
    if (password.length < 12 || password.length > 128) {
        showError('يجب أن تتكون كلمة المرور من 12 حرفًا على الأقل.');
        return;
    }
    if (password !== confirmation) {
        showError('كلمتا المرور غير متطابقتين.');
        return;
    }
    if (button) { button.disabled = true; button.textContent = 'جارٍ حفظ كلمة المرور...'; }
    try {
        const { error } = await supabaseClient.auth.updateUser({ password });
        if (error) throw error;
        setPasswordRecoveryPending(false);
        hidePasswordRecoveryModal();
        clearAuthenticatedState();
        // مسار دخول مختلف: نُسقط أي رسالة خروج معلّقة حتى لا يعرضها حدث SIGNED_OUT هنا.
        clearAuthNotice();
        await signOutLocally();
        setAuthModal(true, 'تم تغيير كلمة المرور بنجاح. سجّل الدخول باستخدام كلمة المرور الجديدة.', 'success');
    } catch (error) {
        console.error('Password recovery update failed:', error);
        showError('تعذر تغيير كلمة المرور. قد يكون الرابط منتهي الصلاحية؛ اطلب رابط استعادة جديدًا.');
    } finally {
        if (button) { button.disabled = false; button.textContent = 'حفظ كلمة المرور'; }
    }
}

/**
 * الجلسة ممكن تتغيّر وهي بتحمّل (تجديد توكن، أو جلسة أحدث من نفس الحساب)، فالتحميل بيتلغي
 * و`isCurrentAuthSession` بترجع false. قبل كده كنا بنرجّع المستخدم لشاشة الدخول من غير كلمة
 * حتى لو كلمة المرور صح. هنا بنعيد التحميل مرة واحدة بالجلسة الحالية، وبس لو نفس المستخدم.
 * @param {string} expectedUserId
 */
async function reloadStateWithCurrentSession(expectedUserId) {
    const current = activeSession;
    lastReloadLoadError = null;
    if (!current || !expectedUserId || current.user?.id !== expectedUserId) return false;
    try {
        const loaded = await loadState();
        if (!loaded) return false;
        return isCurrentAuthSession(current, authGeneration);
    } catch (error) {
        // الخطأ محفوظ مش متجاهل: رسالة الحالة المقصودة (حساب مجمّد/مرفوض) لازم توصل للشاشة.
        lastReloadLoadError = error;
        return false;
    }
}

/** يستنى حزمة التطبيق اللي js/shell-loader.js بيحمّلها بعد شاشة الدخول.
 *  بسقف زمني: عطل في الشبكة مايخليش زرار الدخول معلّق للأبد. */
function waitForAppShell(timeoutMs) {
    const shell = window.manzilShellReady;
    if (!shell) return Promise.resolve(true);
    return Promise.race([
        shell,
        new Promise(resolve => setTimeout(() => resolve(false), timeoutMs))
    ]);
}

async function submitSupabaseLogin(event) {
    event.preventDefault();
    if (authLoading) return;
    authLoading = true;
    const button = event.submitter || event.target.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    // الدخول المباشر بعد «قفل التطبيق»: ننتظر انتهاء الخروج حتى لا يلغي الدخول الجديد.
    if (lockInFlight) { setAuthModal(true, 'جاري التحقق...', 'progress'); try { await lockInFlight; } catch {} }
    const previousUserId = activeSession?.user?.id || null;
    setAuthModal(true, 'جاري التحقق...', 'progress');
    let authRequestFailed = false;
    try {
        const identifier = /** @type {HTMLInputElement} */ (document.getElementById('authIdentifier')).value.trim();
        // أي محاولة دخول جديدة (مدير أو مالك) تُسقط رسالة الخروج المعلّقة حتى لا تلتبس على نتيجتها.
        clearAuthNotice();
        let password = /** @type {HTMLInputElement} */ (document.getElementById('authPassword')).value;
        const isManagerEmail = identifier.includes('@');
        if (authLoginMode === 'manager' && !isManagerEmail) {
            showSupabaseError('دخول المدير يحتاج البريد الإلكتروني وكلمة المرور', 'اختر «مالك الشقة» إذا كان لديك رقم جوال وPIN');
            return;
        }
        if (authLoginMode === 'owner' && isManagerEmail) {
            showSupabaseError('دخول مالك الشقة يستخدم رقم الجوال المسجل، وليس البريد الإلكتروني.');
            return;
        }
        const phone = isManagerEmail ? null : normalizeOwnerPhone(identifier);
        if (!isManagerEmail) password = normalizePinDigits(password);
        if (!isManagerEmail && !phone) {
            showSupabaseError(
                'اكتب رقم الجوال بكود الدولة أو بريد المدير',
                `مثال: ${isolateLtr('+966562913998')} أو ${isolateLtr('01012345678')}`
            );
            return;
        }
        if (authLoginMode === 'owner' && !/^(?:\d{6}|\d{8})$/.test(password)) {
            showSupabaseError('PIN المالك يجب أن يتكون من 6 أرقام أو 8 أرقام للرمز المؤقت.');
            return;
        }
        // مكتبة Supabase بتتحمّل مع حزمة التطبيق: قبل أي نداء شبكة لازم تكون وصلت.
        // لو ماوصلتش (شبكة مقطوعة مثلًا) بنقولها للمستخدم على طول بنفس رسالة التعذر.
        if (!supabaseClient && !(await manzilWhenSupabaseReady(10000))) {
            showSupabaseError('تعذر الاتصال، تأكد من الإنترنت وحاول مرة أخرى.');
            return;
        }
        let data;
        let error;
        if (isManagerEmail) {
            // كلمة مرور المدير بتتحقق في دالة manager-login مش عند Auth مباشرة: القفل بعد
            // المحاولات الفاشلة موجود هناك بس (Auth ما عندهاش قفل على مستوى الحساب)،
            // وبعد أول دخول كلمة مرور Auth بتتحول لقيمة مشتقة محدش بيكتبها.
            authRequestFailed = true;
            const response = await supabaseClient.functions.invoke('manager-login', {
                body: { email: identifier, password }
            });
            authRequestFailed = false;
            data = response.data;
            error = response.error;
            if (error) {
                let details = data || {};
                if (error.context && typeof error.context.clone === 'function') {
                    try { details = await error.context.clone().json(); } catch {}
                }
                if (details?.error === 'rate_limited') {
                    const retrySeconds = Math.max(1, Number(details.retry_after_seconds) || 900);
                    const retryMinutes = Math.ceil(retrySeconds / 60);
                    showSupabaseError(`تم إيقاف محاولات الدخول مؤقتًا بسبب تكرار كلمة مرور غير صحيحة. حاول بعد ${retryMinutes} دقيقة.`);
                } else if (details?.error === 'invalid_credentials' || Number(error.context?.status) === 401) {
                    showSupabaseError('البريد الإلكتروني أو كلمة المرور غير صحيحة.');
                } else if (isOwnerLoginNetworkFailure(error, details)) {
                    showSupabaseError('تعذر الاتصال، تأكد من الإنترنت وحاول مرة أخرى.');
                } else {
                    showSupabaseError('خدمة الدخول غير متاحة مؤقتًا. حاول لاحقًا.');
                }
                return;
            }
            if (!data?.session?.access_token || !data?.session?.refresh_token) {
                showSupabaseError('لم تُنشأ جلسة دخول. حاول مجددًا.');
                return;
            }
            // الدخول نجح: قبل ما الجلسة تتفتح والتطبيق يرسم، لازم حزمة التطبيق تكون وصلت.
            // الانتظار هنا مش قبل التحقق، عشان رسالة «تعذر الاتصال» تظهر فورًا لما الشبكة تقطع.
            if (window.manzilShellReady) await waitForAppShell(10000);
            const managerSession = await supabaseClient.auth.setSession({
                access_token: data.session.access_token,
                refresh_token: data.session.refresh_token
            });
            if (managerSession.error || !managerSession.data?.session) {
                showSupabaseError('تعذر إنشاء جلسة الدخول. تحقق من الاتصال وحاول مجددًا.');
                return;
            }
            data = managerSession.data;
            error = null;
            // كلمة المرور لوحدها مش كفاية لو الحساب مفعّل عليه التحقق بخطوتين: الجلسة
            // بتتقفل هنا على خطوة الرمز، والحارس في قاعدة البيانات بيمنع أي كتابة
            // على الفلوس قبلها حتى لو حد لفّ على الشاشة.
            if (window.manzilMfa) {
                try {
                    const passed = await window.manzilMfa.require();
                    if (!passed) {
                        showSupabaseError('لازم رمز التحقق بخطوتين لإكمال الدخول.');
                        return;
                    }
                } catch {
                    showSupabaseError('تم إلغاء الدخول. سجّل الدخول من جديد لما يكون معاك رمز التحقق.');
                    return;
                }
            }
        } else {
            authRequestFailed = true;
            const response = await supabaseClient.functions.invoke('owner-login', {
                body: { phone, pin: password }
            });
            authRequestFailed = false;
            data = response.data;
            error = response.error;
            if (error) {
                let details = data || {};
                if (error.context && typeof error.context.clone === 'function') {
                    try { details = await error.context.clone().json(); } catch {}
                }
                if (details?.error === 'rate_limited') {
                    const retrySeconds = Math.max(1, Number(details.retry_after_seconds) || 900);
                    const retryMinutes = Math.ceil(retrySeconds / 60);
                    showSupabaseError(`تم إيقاف محاولات الدخول مؤقتًا بسبب تكرار PIN غير صحيح. حاول بعد ${retryMinutes} دقيقة.`);
                } else if (details?.error === 'login_unavailable') {
                    showSupabaseError('خدمة دخول المالك غير متاحة مؤقتًا. حاول لاحقًا.');
                } else if (isOwnerLoginNetworkFailure(error, details)) {
                    // No answer from the server is not a wrong PIN: the owner would keep retyping a good one.
                    showSupabaseError('تعذر الاتصال، تأكد من الإنترنت وحاول مرة أخرى.');
                } else if (details?.error === 'invalid_credentials' || Number(error.context?.status) === 401) {
                    showSupabaseError('رقم الجوال أو PIN غير صحيح.');
                } else {
                    // A 5xx, a proxy page, an empty 404: the server failed, not the PIN. Telling the
                    // owner the PIN is wrong would send them to ask for a new one for nothing.
                    showSupabaseError('خدمة دخول المالك غير متاحة مؤقتًا. حاول لاحقًا.');
                }
                return;
            }
            if (!data?.session?.access_token || !data?.session?.refresh_token) {
                showSupabaseError('لم تُنشأ جلسة دخول للمالك. حاول مجددًا.');
                return;
            }
            // الدخول نجح: قبل ما الجلسة تتفتح والتطبيق يرسم، لازم حزمة التطبيق تكون وصلت.
            // الانتظار هنا مش قبل التحقق، عشان رسالة «تعذر الاتصال» تظهر فورًا لما الشبكة تقطع.
            if (window.manzilShellReady) await waitForAppShell(10000);
            const sessionResult = await supabaseClient.auth.setSession({
                access_token: data.session.access_token,
                refresh_token: data.session.refresh_token
            });
            if (sessionResult.error || !sessionResult.data?.session) {
                showSupabaseError('تعذر إنشاء جلسة المالك. تحقق من الاتصال وحاول مجددًا.');
                return;
            }
            data = sessionResult.data;
            error = null;
        }
        if (error) {
            showSupabaseError('بيانات الدخول غير صحيحة أو الحساب غير مرتبط بمبنى.');
            return;
        }
        if (previousUserId && previousUserId !== data?.session?.user?.id) {
            clearAuthenticatedState();
        }
        activeSession = data?.session || null;
        if (!activeSession) {
            showSupabaseError('لم تُنشأ جلسة دخول. تحقق من بيانات الحساب وحاول مجددًا.');
            return;
        }
        const session = activeSession;
        const generation = authGeneration;
        let loaded = await loadState();
        if (!loaded && lastLoadSkippedNoSession) {
            // المصادقة نجحت (فيه session)، واللي فشل هو تجهيز العميل بالتوكن. محاولة تانية
            // قبل أي رسالة، عشان ما نقولش «لم تُنشأ جلسة» والمستخدم داخل فعلًا.
            loaded = await loadState();
            if (!loaded && lastLoadSkippedNoSession) {
                clearAuthenticatedState();
                showSupabaseError('الدخول نجح لكن تجهيز الجلسة اتأخر. اضغط «تسجيل الدخول» تاني.');
                return;
            }
        }
        if (!loaded || !isCurrentAuthSession(session, generation)) {
            // جلسة اتغيّرت أثناء التحميل: محاولة تانية بالجلسة الحالية قبل أي رجوع للدخول.
            const recovered = await reloadStateWithCurrentSession(session.user?.id);
            if (!recovered) {
                clearAuthenticatedState();
                showSupabaseError(userFacingLoadMessage(lastReloadLoadError) || 'تعذر تحميل بيانات المبنى، جرّب تدخل تاني.');
                return;
            }
        }
        if (ownerMustChangePin) {
            setAuthModal(false);
            showFirstOwnerPinChange();
            return;
        }
        await openAuthenticatedApp();
    } catch (loadError) {
        await signOutLocally();
        clearAuthenticatedState();
        showSupabaseError(authRequestFailed
            ? 'تعذر الاتصال بخدمة المصادقة. تحقق من الاتصال وحاول مجددًا.'
            : (userFacingLoadMessage(loadError) || authLoadFailureMessage(loadError)));
    } finally {
        authLoading = false;
        if (button) button.disabled = false;
    }
}

// The same dialog serves two jobs: the forced change after the PIN migration and the owner's own
// change from their settings. The words and the cancel button follow the mode; the fields, the
// validation and the server call are identical, so a voluntary change is held to the same rules.
function applyOwnerPinChangeMode(mode) {
    ownerPinChangeMode = mode === 'voluntary' ? 'voluntary' : 'first';
    const first = ownerPinChangeMode === 'first';
    const title = document.getElementById('ownerPinChangeTitle');
    const intro = document.getElementById('ownerPinChangeIntro');
    const submit = document.getElementById('ownerPinChangeSubmit');
    const cancel = document.getElementById('ownerPinChangeCancel');
    if (title) title.textContent = first ? 'غيّر الرمز المؤقت' : 'تغيير الرقم السري';
    if (intro) intro.textContent = first
        ? 'أدخل PIN الحالي (6 أرقام للحسابات الحالية أو 8 أرقام إذا كان مؤقتًا)، ثم اختر PIN جديدًا من 6 أرقام ولا تشاركه مع أحد.'
        : 'أدخل رقمك السري الحالي، ثم اختر رقمًا جديدًا من 6 أرقام. الرقم القديم يبطل فورًا وكل جهاز داخل بحسابك يحتاج الرقم الجديد.';
    if (submit) submit.textContent = first ? 'حفظ الرمز والدخول' : 'حفظ الرقم الجديد';
    if (cancel) cancel.classList.toggle('hidden', first);
}

function openOwnerPinChange() {
    const modal = document.getElementById('ownerPinChangeModal');
    if (!modal) return;
    const form = modal.querySelector('form');
    if (form) form.reset();
    const error = document.getElementById('ownerPinChangeError');
    if (error) { error.textContent = ''; error.classList.add('hidden'); }
    applyOwnerPinChangeMode('voluntary');
    setModalVisibility(modal, true);
    setTimeout(() => document.getElementById('currentOwnerPin')?.focus(), 100);
}

function closeOwnerPinChange() {
    const modal = document.getElementById('ownerPinChangeModal');
    if (!modal) return;
    setModalVisibility(modal, false);
    const form = modal.querySelector('form');
    if (form) form.reset();
    applyOwnerPinChangeMode('first');
}

function showFirstOwnerPinChange(message = '') {
    const modal = document.getElementById('ownerPinChangeModal');
    const error = document.getElementById('ownerPinChangeError');
    if (!modal) return;
    if (ownerPinChangeMode !== 'voluntary') applyOwnerPinChangeMode('first');
    setModalVisibility(modal, true);
    if (error) {
        error.textContent = message;
        error.classList.toggle('hidden', !message);
    }
    setTimeout(() => document.getElementById('currentOwnerPin')?.focus(), 100);
}

async function submitFirstOwnerPinChange(event) {
    event.preventDefault();
    const currentPin = normalizePinDigits(/** @type {HTMLInputElement} */ (document.getElementById('currentOwnerPin')).value);
    const pin = normalizePinDigits(/** @type {HTMLInputElement} */ (document.getElementById('newOwnerPin')).value);
    const confirmPin = normalizePinDigits(/** @type {HTMLInputElement} */ (document.getElementById('confirmOwnerPin')).value);
    if (!/^(?:\d{6}|\d{8})$/.test(currentPin)) return showFirstOwnerPinChange('أدخل PIN الحالي من 6 أرقام أو 8 أرقام إذا كان مؤقتًا.');
    if (!/^\d{6}$/.test(pin)) return showFirstOwnerPinChange('PIN يجب أن يتكون من 6 أرقام.');
    if (pin !== confirmPin) return showFirstOwnerPinChange('الرمزان غير متطابقين.');
    if (pin === currentPin) return showFirstOwnerPinChange('اختر PIN جديدًا يختلف عن الرمز الحالي.');

    const button = event.submitter || event.target.querySelector('button[type="submit"]');
    if (button) button.disabled = true;
    let data;
    let error;
    try {
        ({ data, error } = await supabaseClient.functions.invoke('complete-owner-pin-change', {
            body: { current_pin: currentPin, new_pin: pin }
        }));
    } catch {
        if (button) button.disabled = false;
        showFirstOwnerPinChange('تعذر الاتصال بخدمة تغيير PIN. تحقق من الاتصال وحاول مجددًا.');
        return;
    }
    if (error || !data?.ok) {
        if (button) button.disabled = false;
        let errorDetails = data || {};
        if (error?.context && typeof error.context.clone === 'function') {
            try { errorDetails = await error.context.clone().json(); } catch {}
        }
        const errorCode = errorDetails?.error || data?.error;
        if (errorCode === 'rate_limited') {
            const retryMinutes = Math.ceil(Math.max(1, Number(errorDetails.retry_after_seconds) || 900) / 60);
            showFirstOwnerPinChange(`تم إيقاف المحاولات مؤقتًا بسبب تكرار PIN غير صحيح. حاول بعد ${retryMinutes} دقيقة.`);
            return;
        }
        if (errorCode === 'pin_updated_retry_required') {
            const session = activeSession;
            const generation = authGeneration;
            try {
                const loaded = await loadState();
                if (!loaded || !isCurrentAuthSession(session, generation)) {
                    clearAuthenticatedState();
                    setAuthModal(true);
                    return;
                }
                if (!ownerMustChangePin) {
                    const modal = document.getElementById('ownerPinChangeModal');
                    setModalVisibility(modal, false);
                    event.target.reset();
                    await openAuthenticatedApp();
                    return;
                }
            } catch (stateError) {
                console.warn('Could not verify owner PIN completion state:', stateError);
            }
            /** @type {HTMLInputElement} */ (document.getElementById('currentOwnerPin')).value = pin;
            /** @type {HTMLInputElement} */ (document.getElementById('newOwnerPin')).value = '';
            /** @type {HTMLInputElement} */ (document.getElementById('confirmOwnerPin')).value = '';
            showFirstOwnerPinChange('تم تحديث PIN، لكن تعذر تأكيد فتح الحساب. جرّب إكمال الدخول باستخدام PIN الجديد.');
            return;
        }
        if (errorCode === 'pin_update_status_unknown') {
            /** @type {HTMLInputElement} */ (document.getElementById('currentOwnerPin')).value = pin;
            /** @type {HTMLInputElement} */ (document.getElementById('newOwnerPin')).value = '';
            /** @type {HTMLInputElement} */ (document.getElementById('confirmOwnerPin')).value = '';
            showFirstOwnerPinChange('تعذر التأكد من نتيجة تحديث PIN. جرّب PIN الجديد كرمز حالي؛ وإذا لم يقبله النظام، أدخل PIN السابق. لن تُفتح البيانات قبل اكتمال التحقق.');
            return;
        }
        if (errorCode === 'pin_update_failed') {
            showFirstOwnerPinChange('لم يتم تغيير PIN. تحقق من الرمز الحالي وحاول مرة أخرى.');
            return;
        }
        showFirstOwnerPinChange('تعذر التحقق من PIN الحالي أو إكمال التغيير. راجع الرمز وحاول مجددًا.');
        return;
    }
    // تغيير PIN يُبطل كل جلسات المالك، بما فيها الجلسة التي أجرت التغيير. الدالة تصدر جلسة
    // جديدة بالاعتماد الجديد؛ نتبنّاها حتى يستمر التطبيق بعد أول تحديث للرمز.
    // بقاء الجلسة يتطلب جلسة جديدة وصلت فعلًا ونجح تبنّيها. الدالة القديمة (قبل نشر النسخة
    // الجديدة) ترد {ok:true} فقط، وتحديث كلمة المرور فيها يُبطل رمز التحديث: البقاء كان يعني
    // موتًا صامتًا للجلسة بعد نحو ساعة، لذلك نخرج برسالة واضحة كما في reauth_required.
    const sessionOffered = Boolean(data.session?.access_token && data.session?.refresh_token);
    let renewed = false;
    if (sessionOffered) {
        try {
            const result = await supabaseClient.auth.setSession({
                access_token: data.session.access_token,
                refresh_token: data.session.refresh_token
            });
            if (!result.error && result.data?.session) {
                activeSession = result.data.session;
                renewed = true;
            }
        } catch {}
    }
    if (!renewed) {
        setAuthNotice('تم تغيير PIN. سجّل الدخول بالرمز الجديد لإكمال فتح الحساب.');
        try { await supabaseClient.auth.signOut(); } catch {}
        clearAuthenticatedState();
        setModalVisibility(document.getElementById('ownerPinChangeModal'), false);
        event.target.reset();
        setAuthModal(true, 'تم تغيير PIN. سجّل الدخول بالرمز الجديد لإكمال فتح الحساب.');
        return;
    }
    const session = activeSession;
    const generation = authGeneration;
    let loaded;
    try {
        loaded = await loadState();
    } catch {
        setAuthNotice('تم تغيير PIN. سجّل الدخول بالرمز الجديد لإكمال فتح الحساب.');
        try { await supabaseClient.auth.signOut(); } catch {}
        clearAuthenticatedState();
        setModalVisibility(document.getElementById('ownerPinChangeModal'), false);
        event.target.reset();
        setAuthModal(true, peekAuthNotice());
        return;
    }
    if (!loaded || !isCurrentAuthSession(session, generation)) {
        clearAuthenticatedState();
        setAuthModal(true);
        return;
    }
    ownerMustChangePin = false;
    if (ownerPinChangeMode === 'voluntary') toast('تم تغيير الرقم السري. أي جهاز تاني كان داخل بحسابك محتاج الرقم الجديد.');
    setModalVisibility(document.getElementById('ownerPinChangeModal'), false);
    event.target.reset();
    applyOwnerPinChangeMode('first');
    await openAuthenticatedApp();
}

// عمر الجلسة على الجهاز: سوبابيز على الخطة المجانية مش بتسمح بتحديد عمر لـ refresh token
// (sessions_timebox و inactivity_timeout على Pro بس — اتأكدنا: 402). فبنعمل نفس الحد في
// التطبيق: أول ما الجلسة تعدّي 30 يوم بنعمل خروج كامل من الحساب على السيرفر ونطلب دخول
// تاني. الحد ده بيتطبق لحظة فتح التطبيق؛ التوكن نفسه لسه صالح على السيرفر لو حد سرقه،
// عشان كده بنبطّله بالخروج الكامل بدل ما نكتفي بمسحه محليًا.
const SESSION_AGE_KEY = 'manzil.sessionStartedAt';
const SESSION_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

function sessionAgeExceeded() {
    try {
        const started = Number(localStorage.getItem(SESSION_AGE_KEY) || 0);
        if (!started) { localStorage.setItem(SESSION_AGE_KEY, String(Date.now())); return false; }
        return Date.now() - started > SESSION_MAX_AGE_MS;
    } catch { return false; }
}

// قفل الجلسة عند الخمول: سوبابيز على الخطة المجانية مش بتسمح بتحديد مدة خمول على
// السيرفر (sessions_inactivity_timeout على Pro — اتأكدنا: 402)، فبنقفل من التطبيق
// بعد 30 دقيقة من غير أي استخدام. القفل بيمسح التوكن من التاب ده بس (scope: 'local')
// عشان جهاز المدير في المكتب ما يطلّعش باقي أجهزته من الجلسة؛ الخروج اليدوي هو اللي
// بيفضل 'global' (signOutEverywhere) وبيبطّل جلسات الحساب كلها.
const IDLE_LIMIT_MS = 30 * 60 * 1000;
const IDLE_WARN_MS = 5 * 60 * 1000;
const IDLE_CHECK_MS = 60 * 1000;
const IDLE_ACTIVITY_KEY = 'manzil.lastActivityAt';
const IDLE_ACTIVITY_EVENTS = ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll'];

// بيانات العمارة المالية اللي بتتخزن كاش في المتصفح (تقارير، خزنة، نسخ، شهري، مساعد).
// على جهاز مشترك: بعد قفل الجلسة أو الخروج الكاش لازم يختفي، وتفضل تفضيلات الجهاز بس.
const BUILDING_CACHE_PREFIXES = [
    'manzil_apartments_',
    'manzil_cashflow_',
    'manzil_cashbox_',
    'manzil_collection_curve_',
    'manzil_expense_variance_',
    'manzil_payment_behavior_',
    'manzil_payment_methods_',
    'manzil_owner_statements_',
    'manzil_annual_summary_',
    'manzil_monthly_close_',
    'manzil_audit_log_',
    'manzil.backup-console.v1.',
    'manzil:cash-transfer-pending:',
    'manzil-assistant-chat',
    'manzil-assistant-context',
    'manzil-assistant-cleared'
];

function purgeBuildingCaches() {
    if (typeof localStorage === 'undefined' || typeof localStorage.key !== 'function') return 0;
    let removed = 0;
    try {
        const keys = [];
        for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index);
            if (key) keys.push(key);
        }
        keys.forEach(key => {
            if (!BUILDING_CACHE_PREFIXES.some(prefix => key.startsWith(prefix))) return;
            localStorage.removeItem(key);
            removed += 1;
        });
    } catch { /* storage unavailable */ }
    return removed;
}
let idleTimer = null;
let idleWarned = false;
let idleLockInFlight = false;

let idleLastWrite = 0;

function recordIdleActivity(force) {
    const now = Date.now();
    idleWarned = false;
    // الكتابة في localStorage متزامنة؛ بنحدّها مرة كل ١٥ ثانية عشان السكرول واللمس
    // ميعملوش كتابة مع كل حدث. أقصى انزياح عن الوقت الحقيقي ١٥ ثانية من ٣٠ دقيقة.
    if (!force && now - idleLastWrite < 15000) return;
    idleLastWrite = now;
    try { localStorage.setItem(IDLE_ACTIVITY_KEY, String(now)); } catch { /* storage unavailable */ }
}

// بنسجّل وقت نشاط قديم بشكل مقصود: لما التاب يرجع ظاهر بعد غياب أطول من المهلة،
// بنحط البداية على أول نافذة التحذير (المهلة ناقص ٥ دقايق) عشان يظهر التحذير فورًا
// والقفل يستنى ٥ دقايق رد بدل ما يقفل الجلسة في وش المستخدم أول ما يرجع.
function setLastIdleActivity(at) {
    idleLastWrite = at;
    try { localStorage.setItem(IDLE_ACTIVITY_KEY, String(at)); } catch { /* storage unavailable */ }
}

// التاب المخفي مش استخدام ولا خمول: المستخدم مش قاعد قصاد الشاشة، فمايصحّش نعدّ
// الوقت ده خمول ونقفل عليه.
function idleTabHidden() {
    return typeof document !== 'undefined' && Boolean(document.visibilityState) && document.visibilityState !== 'visible';
}

function idleElapsedMs() {
    let last = 0;
    try { last = Number(localStorage.getItem(IDLE_ACTIVITY_KEY) || 0); } catch { last = 0; }
    if (!Number.isFinite(last) || last <= 0) { recordIdleActivity(true); return 0; }
    return Date.now() - last;
}

function idleExpired() {
    return Boolean(activeSession) && idleElapsedMs() >= IDLE_LIMIT_MS;
}

// غلاف عشان مستمع الحدث ميبعتش الـEvent كوسيط force.
function onIdleActivity() {
    recordIdleActivity(false);
}

function stopIdleWatch() {
    if (idleTimer) { clearInterval(idleTimer); idleTimer = null; }
    if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        IDLE_ACTIVITY_EVENTS.forEach(name => document.removeEventListener(name, onIdleActivity, true));
        document.removeEventListener('visibilitychange', onIdleVisibilityChange);
    }
    idleWarned = false;
}

// التابات في الخلفية بتوقف المؤقتات، فلما المستخدم يرجع للصفحة بنفحص فورًا. لو الغياب
// طول عن المهلة، بنبدأ بنافذة التحذير (٥ دقايق بزرار «أنا موجود») مش قفل فوري: المستخدم
// كان بره التاب، مش قاعد بيسيب جلسة مفتوحة.
function onIdleVisibilityChange() {
    if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
    if (!activeSession) return;
    if (idleElapsedMs() >= IDLE_LIMIT_MS) {
        idleWarned = false;
        setLastIdleActivity(Date.now() - (IDLE_LIMIT_MS - IDLE_WARN_MS));
    }
    return checkIdleSession();
}

function startIdleWatch() {
    stopIdleWatch();
    recordIdleActivity(true);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
        IDLE_ACTIVITY_EVENTS.forEach(name => document.addEventListener(name, onIdleActivity, { passive: true, capture: true }));
        document.addEventListener('visibilitychange', onIdleVisibilityChange);
    }
    idleTimer = setInterval(() => { void checkIdleSession(); }, IDLE_CHECK_MS);
}

async function lockIdleSession() {
    if (idleLockInFlight) return;
    idleLockInFlight = true;
    try {
        stopIdleWatch();
        clearAuthenticatedState();
        setAuthModal(true, 'جاري قفل الجلسة...');
        lockSignOutPending = true;
        try { await signOutThisDevice(); } catch { /* best effort */ } finally { lockSignOutPending = false; }
        try { localStorage.removeItem(IDLE_ACTIVITY_KEY); } catch { /* storage unavailable */ }
        try { localStorage.removeItem(SESSION_AGE_KEY); } catch { /* storage unavailable */ }
        purgeBuildingCaches();
        if (authLoading) return;
        setAuthModal(true, 'تم قفل الجلسة تلقائيًا بعد ٣٠ دقيقة بدون استخدام. سجّل الدخول من جديد.');
    } finally {
        idleLockInFlight = false;
    }
}

async function checkIdleSession() {
    if (!activeSession) return false;
    if (idleTabHidden()) return false;
    const elapsed = idleElapsedMs();
    if (elapsed < IDLE_LIMIT_MS) {
        if (elapsed >= IDLE_LIMIT_MS - IDLE_WARN_MS && !idleWarned) {
            idleWarned = true;
            if (typeof toast === 'function') {
                toast('هيتم قفل الجلسة خلال ٥ دقايق لو مفيش استخدام.', 'info', { label: 'أنا موجود', onClick: () => recordIdleActivity(true) });
            }
        }
        return false;
    }
    await lockIdleSession();
    return true;
}

async function openAuthenticatedApp() {
    if (!activeSession) {
        setAuthModal(true);
        return;
    }
    if (sessionAgeExceeded()) {
        clearAuthenticatedState();
        setAuthModal(true, 'انتهت مدة الجلسة على هذا الجهاز (30 يومًا). سجّل الدخول مرة أخرى.');
        signOutEverywhere().catch(() => {});
        return;
    }
    if (idleExpired()) {
        await lockIdleSession();
        return;
    }
    setAuthModal(false);
    markAppReady();
    startIdleWatch();
    document.body.classList.remove('owner-mode');
    applyThemeToDocument(state.currentTheme);
    renderAll();
    /* لو الجهاز شايل تفضيل لسه ما اتزامنش، بنحاول مرة عند الإقلاع؛ وحدث online بيكمّل بعد كده. */
    const bootPrefs = typeof window !== 'undefined' ? /** @type {any} */ (window).ManzilUiPrefs : null;
    if (bootPrefs && typeof bootPrefs.sync === 'function') bootPrefs.sync();
    if (currentUserRole === 'owner') {
        document.body.classList.add('owner-mode');
        renderOwnerPortal();
    }
    updateAccessSwitchButton();
    if (typeof refreshSignupAdminEntry === 'function') refreshSignupAdminEntry();
    const status = document.getElementById('syncStatus');
    if (status) status.textContent = currentUserRole === 'manager' ? 'مدير' : 'حساب مالك';
}

let lockInFlight = null;
// True only while the lock button's own signOut is running: the SIGNED_OUT it causes is expected,
// the lock already cleared the UI, and it must never clear a session created afterwards.
let lockSignOutPending = false;

async function lockCurrentSession() {
    if (lockInFlight) return lockInFlight;
    lockInFlight = (async () => {
        clearAuthenticatedState();
        setAuthModal(true, 'جاري قفل الجلسة...');
        lockSignOutPending = true;
        let error;
        try { error = await signOutEverywhere(); } finally { lockSignOutPending = false; }
        try { localStorage.removeItem(SESSION_AGE_KEY); } catch { /* storage unavailable */ }
        // A login submitted while the lock was finishing owns the modal now.
        if (authLoading) return;
        setAuthModal(true, error ? 'تم قفل الواجهة، لكن تعذر إنهاء الجلسة على السيرفر. أعد الاتصال ثم سجّل الخروج مرة أخرى.' : '');
    })();
    try { await lockInFlight; } finally { lockInFlight = null; }
}

function updateAccessSwitchButton() {
    const button = document.getElementById('accessSwitchBtn');
    if (button) button.classList.toggle('hidden', !activeSession);
    if (typeof syncManagerNotificationsControl === 'function') syncManagerNotificationsControl();
}

async function initSupabaseApp() {
    try {
        passwordRecoveryPending = passwordRecoveryPending || hasPendingPasswordRecovery();
    } catch {}
    document.body.classList.add('session-locked');
    window.addEventListener?.('storage', event => {
        if (event.key !== PASSWORD_RECOVERY_STORAGE_KEY) return;
        if (event.newValue && hasPendingPasswordRecovery()) {
            passwordRecoveryPending = true;
            if (activeSession) {
                const session = activeSession;
                const modal = document.getElementById('passwordRecoveryModal');
                if (!modal || modal.classList.contains('hidden')) {
                    clearAuthenticatedState();
                    activeSession = session;
                    showPasswordRecoveryModal();
                }
            }
            return;
        }
        if (!event.newValue && passwordRecoveryPending) {
            passwordRecoveryPending = false;
            hidePasswordRecoveryModal();
            if (activeSession) {
                clearAuthenticatedState();
                signOutLocally().finally(() => setAuthModal(true, 'انتهت عملية استعادة كلمة المرور. سجّل الدخول مجددًا.'));
            }
        }
    });
    // مفيش جلسة محفوظة: شاشة الدخول مش محتاجة مكتبة Supabase خالص، فبنعرضها فورًا.
    // مستمع الجلسة بيتسجّل أول ما المكتبة توصل مع حزمة التطبيق، فدخول المستخدم بعدها بيشتغل عادي.
    if (!hasStoredSupabaseSession()) {
        clearAuthenticatedState();
        setAuthModal(true);
        markAppReady();
        // المكتبة موجودة أصلًا (تحميل سابق أو بيئة اختبار): نكمّل نفس المسار القديم بالكامل.
        if (supabaseClient) { await resumeSupabaseWiring(); return; }
        // وإلا: الشاشة ظاهرة خلاص، وبنسجّل مستمع الجلسة أول ما المكتبة توصل من غير ما نلمس الشاشة
        // (نداء setAuthModal تاني كان بيرجّع التركيز لحقل البريد ويقاطع اللي بيكتب).
        manzilWhenSupabaseReady(20000).then((ready) => { if (ready) resumeSupabaseWiring(true); });
        return;
    }
    // فيه جلسة محفوظة: بنستنى المكتبة وبعدها نفحص الجلسة قبل عرض أي شاشة — نفس السلوك القديم.
    await manzilWhenSupabaseReady(15000);
    await resumeSupabaseWiring();
}

// تركيب عميل Supabase: مستمع الجلسة ثم فحص الجلسة المحفوظة. بيتنده بعد ما المكتبة توصل.
let supabaseWiringDone = false;
async function resumeSupabaseWiring(loginAlreadyShown = false) {
    if (supabaseWiringDone || !supabaseClient) return;
    supabaseWiringDone = true;
    supabaseClient.auth.onAuthStateChange((event, session) => {
        if (session?.access_token && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) setTimeout(() => { if (typeof syncServerClock === 'function') syncServerClock(session.access_token); }, 0);
        // نافذة الدخول بتملك الحالة: أي حدث بيوصل فيها — حتى SIGNED_OUT متأخر من جلسة قديمة،
        // أو SIGNED_IN من setSession نفسه — ميعملش أي تغيير في الجلسة ولا في العدّاد. الدخول
        // هو اللي بيقرر بعد ما يخلص، وأحداث ما بعد الدخول بتشتغل عادي.
        if (authLoading) return;
        if (event === 'PASSWORD_RECOVERY' && session) {
            setPasswordRecoveryPending(true);
            clearAuthenticatedState();
            activeSession = session;
            showPasswordRecoveryModal();
            return;
        }
        if (session && passwordRecoveryPending) {
            const modal = document.getElementById('passwordRecoveryModal');
            if (!modal || modal.classList.contains('hidden')) {
                clearAuthenticatedState();
                activeSession = session;
                showPasswordRecoveryModal();
            } else {
                activeSession = session;
            }
            return;
        }
        if (!session && passwordRecoveryPending) {
            setPasswordRecoveryPending(false);
            hidePasswordRecoveryModal();
        }
        const previousUserId = activeSession?.user?.id || null;
        const nextUserId = session?.user?.id || null;
        const userChanged = Boolean(previousUserId && nextUserId && previousUserId !== nextUserId);
        const loginInProgress = authLoading;
        // Decided now, not inside the timer: a throttled background tab can delay the timer past a new login.
        const signedOutByLock = !session && lockSignOutPending;
        const shouldLoadSession = Boolean(
            session && !loginInProgress &&
            // INITIAL_SESSION معناها جلسة موجودة أصلًا وقت فتح الصفحة: رجوع من رابط تأكيد الإيميل
            // أو من رابط استعادة كلمة المرور، أو جلسة محفوظة. لازم تفتح التطبيق زي SIGNED_IN.
            (userChanged || ((event === 'SIGNED_IN' || event === 'INITIAL_SESSION') && !previousUserId))
        );

        if (signedOutByLock) return;
        if (!session || userChanged) {
            authGeneration += 1;
            setAuthModal(true, userChanged ? 'جاري تبديل الحساب...' : peekAuthNotice());
        }

        setTimeout(async () => {
            if (!session) {
                // SIGNED_OUT arrives late (after the lock button already cleared the UI, or while a new
                // login is in flight). With no session left to clear, wiping again would empty the fields
                // the user just typed and reset authLoading under a running login.
                if (!activeSession || authLoading) {
                    if (!authLoading) setAuthModal(true, peekAuthNotice());
                    return;
                }
                clearAuthenticatedState();
                setAuthModal(true, peekAuthNotice());
                return;
            }

            if (shouldLoadSession) {
                // رجوع بجلسة محفوظة بيفتح التطبيق على طول (من غير شاشة دخول)، فالحزمة لازم تكون وصلت.
                if (window.manzilShellReady) await waitForAppShell(15000);
                clearAuthenticatedState();
                activeSession = session;
                const generation = authGeneration;
                try {
                    const loaded = await loadState();
                    if (passwordRecoveryPending) return;
                    if (!loaded && lastLoadSkippedNoSession) {
                        // مفيش جلسة عند العميل: شاشة الدخول، من غير رسالة خطأ — مفيش خطأ حصل.
                        clearAuthenticatedState();
                        setAuthModal(true);
                        return;
                    }
                    if (!loaded || !isCurrentAuthSession(session, generation)) {
                        const recovered = await reloadStateWithCurrentSession(session.user?.id);
                        if (!recovered) {
                            clearAuthenticatedState();
                            setAuthModal(true, userFacingLoadMessage(lastReloadLoadError) || 'تعذر تحميل بيانات المبنى، جرّب تدخل تاني.');
                            return;
                        }
                    }
                    if (ownerMustChangePin) {
                        setAuthModal(false);
                        showFirstOwnerPinChange();
                    } else {
                        await openAuthenticatedApp();
                    }
                } catch (loadError) {
                    await signOutLocally();
                    clearAuthenticatedState();
                    showSupabaseError(userFacingLoadMessage(loadError) || authLoadFailureMessage(loadError));
                }
                return;
            }

            activeSession = session;
        }, 0);
    });
    let data;
    let error;
    try {
        ({ data, error } = await supabaseClient.auth.getSession());
    } catch {
        if (passwordRecoveryPending) {
            if (activeSession) showPasswordRecoveryModal();
            else showSupabaseError('تعذر التحقق من رابط الاستعادة بسبب الاتصال. أعد المحاولة بعد عودة الاتصال.');
            return;
        }
        clearAuthenticatedState();
        showSupabaseError('تعذر الاتصال بخدمة المصادقة. تحقق من الاتصال ثم أعد المحاولة.');
        return;
    }
    if (passwordRecoveryPending) {
        activeSession = data?.session || activeSession;
        if (activeSession) {
            showPasswordRecoveryModal();
        } else {
            setPasswordRecoveryPending(false);
            clearAuthenticatedState();
            setAuthModal(true, 'انتهت صلاحية رابط الاستعادة. اطلب رابطًا جديدًا.');
        }
        return;
    }
    if (error) {
        clearAuthenticatedState();
        showSupabaseError('تعذر الاتصال بخدمة المصادقة. تحقق من الاتصال ثم أعد المحاولة.');
        return;
    }
    activeSession = data.session;
    if (activeSession) {
        const session = activeSession;
        const generation = authGeneration;
        try {
            const loaded = await loadState();
            if (passwordRecoveryPending) return;
            if (!loaded && lastLoadSkippedNoSession) {
                clearAuthenticatedState();
                setAuthModal(true);
                return;
            }
            if (!loaded || !isCurrentAuthSession(session, generation)) {
                clearAuthenticatedState();
                setAuthModal(true);
                return;
            }
            if (ownerMustChangePin) { setAuthModal(false); showFirstOwnerPinChange(); }
            else await openAuthenticatedApp();
        }
        catch (loadError) {
            await signOutLocally();
            clearAuthenticatedState();
            showSupabaseError(userFacingLoadMessage(loadError) || authLoadFailureMessage(loadError));
        }
    } else {
        clearAuthenticatedState();
        if (!loginAlreadyShown) setAuthModal(true);
    }
    // الإقلاع خلص: شاشة الدخول أو التطبيق المفتوح. قبل كده ممنوع أي reload للتحديث.
    markAppReady();
}
