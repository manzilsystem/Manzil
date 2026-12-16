/* تفضيلات الواجهة الخاصة بالجهاز: الثيم اليوم، وأي تفضيل عرض لاحقًا.
   الملف بيتحمّل في <head> من غير defer، فبيطبّق الثيم على <html> قبل أول رسم — بما فيهم شاشة
   قفل الـPIN — عشان الجهاز ما يبدأش بثيم ويقلب على التاني بعد ثانية.
   بيانات الشغل مش هنا خالص: دي بتتحفظ في Supabase عن طريق saveState. */
const MANZIL_UI_PREFS_KEY = 'manzilUiPrefs'
const MANZIL_LEGACY_THEME_KEY = 'manzil:platform:theme'
const MANZIL_UI_THEME_COLORS = { dark: '#0b1020', light: '#f3f6fc' }

function readUiPrefs() {
    try {
        const raw = localStorage.getItem(MANZIL_UI_PREFS_KEY)
        const parsed = raw ? JSON.parse(raw) : null
        if (parsed && typeof parsed === 'object') return parsed
    } catch (error) {
        /* Prefer the separately stored legacy theme when the newer preferences are unreadable. */
    }
    return {}
}

function readLegacyUiTheme() {
    try {
        return normalizeUiTheme(localStorage.getItem(MANZIL_LEGACY_THEME_KEY))
    } catch (error) {
        return null
    }
}

function writeUiPrefs(patch) {
    const next = Object.assign({}, readUiPrefs(), patch || {})
    next.updatedAt = Date.now()
    try {
        localStorage.setItem(MANZIL_UI_PREFS_KEY, JSON.stringify(next))
        const theme = normalizeUiTheme(next.theme)
        if (theme) localStorage.setItem(MANZIL_LEGACY_THEME_KEY, theme)
    } catch (error) {
        /* التخزين ممتلئ أو ممنوع (تصفح خاص): التفضيل بيتطبق للجلسة الحالية بس */
    }
    return next
}

function normalizeUiTheme(value) {
    if (value === 'light') return 'light'
    if (value === 'dark') return 'dark'
    return null
}

/** بيطبّق الثيم على <html>: كل توكنز الألوان معرّفة على [data-theme] فبتورث للصفحة كلها. */
function applyLocalTheme(theme) {
    const next = normalizeUiTheme(theme) || 'dark'
    document.documentElement.setAttribute('data-theme', next)
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', MANZIL_UI_THEME_COLORS[next])
    return next
}

const initialUiPrefs = readUiPrefs()
const currentUiTheme = normalizeUiTheme(initialUiPrefs.theme)
const initialUiTheme = currentUiTheme || readLegacyUiTheme()
if (initialUiTheme) {
    if (!currentUiTheme) writeUiPrefs({ theme: initialUiTheme })
    else {
        try { localStorage.setItem(MANZIL_LEGACY_THEME_KEY, initialUiTheme) } catch (error) { /* session-only theme */ }
    }
    applyLocalTheme(initialUiTheme)
}

/** قرار الثيم عند التحميل: الأحدث يكسب.
    - مفيش تفضيل محلي → السيرفر (جهاز جديد أو مستخدم جديد).
    - السيرفر اتغيّر من آخر مزامنة (serverTheme ≠ syncedFrom) → السيرفر، ويتكتب محليًا.
    - السيرفر زي آخر مزامنة أو أقدم → المحلي، ومحتاج مزامنة لفوق.
    - أوفلاين أو الجلسة مش محمّلة → المحلي زي ما هو، من غير أي رسالة فشل. */
function resolveThemeOnLoad(serverTheme, prefs) {
    const server = normalizeUiTheme(serverTheme) || 'dark'
    const stored = prefs && typeof prefs === 'object' ? prefs : readUiPrefs()
    const localTheme = normalizeUiTheme(stored.theme)
    if (!localTheme) return { theme: server, source: 'server', needsSync: false }
    const syncedFrom = normalizeUiTheme(stored.syncedFrom)
    if (syncedFrom && server !== syncedFrom) return { theme: server, source: 'server', needsSync: localTheme !== server }
    /* مفيش حاجة تترفع لو الجهاز أصلاً على نفس قيمة السيرفر — كل إقلاع مايعملش حفظ على الفاضي */
    return { theme: localTheme, source: 'local', needsSync: localTheme !== server }
}

/** بيتنادى بعد أي مزامنة ناجحة: بيسجّل قيمة السيرفر اللي التفضيل المحلي اتبنى عليها. */
function markThemeSynced(serverTheme) {
    return writeUiPrefs({ syncedFrom: normalizeUiTheme(serverTheme) || 'dark', needsSync: false })
}

/** مزامنة تفضيل الجهاز مع السحابة: عند الإقلاع لو أونلاين، وعند حدث online.
    saveState نفسها ما اتلمستش — هي بتحمل current_theme زي أي حفظ تاني. */
async function syncThemePreference() {
    const prefs = readUiPrefs()
    if (prefs.needsSync !== true) return false
    /* مفيش فرق بين اللي على الجهاز واللي اتزامن آخر مرة: مفيش داعي لأي كتابة */
    if (normalizeUiTheme(prefs.theme) === normalizeUiTheme(prefs.syncedFrom)) return false
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false
    if (typeof supabaseStateLoaded === 'undefined' || !supabaseStateLoaded) return false
    if (typeof currentUserRole === 'undefined' || currentUserRole !== 'manager') return false
    if (typeof saveState !== 'function') return false
    const theme = normalizeUiTheme(prefs.theme) || 'dark'
    if (typeof state !== 'undefined' && state) state.currentTheme = theme
    let saved = false
    try {
        saved = await saveState()
    } catch (error) {
        saved = false
    }
    if (saved) markThemeSynced(theme)
    return Boolean(saved)
}

if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', () => { syncThemePreference() })
}

window.ManzilUiPrefs = { read: readUiPrefs, write: writeUiPrefs, theme: () => normalizeUiTheme(readUiPrefs().theme), apply: applyLocalTheme, resolveTheme: resolveThemeOnLoad, markSynced: markThemeSynced, sync: syncThemePreference }

function applyDeferredStylesheets() {
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return
    const links = document.querySelectorAll('link[data-defer-media]')
    for (let i = 0; i < links.length; i += 1) {
        const link = links[i]
        const apply = () => { link.media = 'all' }
        if (link.sheet) { apply(); continue }
        link.addEventListener('load', apply)
        link.addEventListener('error', apply)
    }
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function' && document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyDeferredStylesheets)
} else {
    applyDeferredStylesheets()
}

/* جلسة محفوظة على الجهاز: مكتبة Supabase هتكون محتاجة في الإقلاع نفسه (فحص الجلسة قبل شاشة
   الدخول)، فبنبدأ تحميلها من هنا بالتوازي مع بقية <head> بدل ما js/shell-loader.js يطلبها بعد
   الإقلاع ويتسلسل التحميل وراه. الرابط بناخده من العنصر النائب نفسه عشان البصمة (?v=) تبقى
   مطابقة، فالطلب واحد مش اتنين. الزائر الجديد ما بيدفعش حاجة: من غير جلسة ما بيتطلبش الملف. */
;(function preloadSupabaseForStoredSession() {
    try {
        let hasSession = false
        for (let i = 0; i < localStorage.length; i += 1) {
            const key = localStorage.key(i)
            if (!key || !/^sb-.*-auth-token$/.test(key)) continue
            const raw = localStorage.getItem(key)
            if (raw && raw !== 'null' && raw.length > 2) { hasSession = true; break }
        }
        if (!hasSession) return
        const placeholder = document.querySelector('script[type="text/x-manzil-lazy"][src*="vendor/supabase.js"]')
        const href = placeholder && placeholder.getAttribute('src')
        if (!href) return
        if (document.querySelector('link[rel="preload"][as="script"][href="' + href + '"]')) return
        const link = document.createElement('link')
        link.rel = 'preload'
        link.as = 'script'
        link.href = href
        if ('fetchPriority' in link) link.fetchPriority = 'high'
        document.head.appendChild(link)
    } catch (error) { /* التخزين ممنوع (تصفح خاص): الإقلاع العادي بيتولى التحميل */ }
})()
