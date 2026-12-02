/* تفضيلات الواجهة الخاصة بالجهاز: الثيم اليوم، وأي تفضيل عرض لاحقًا.
   الملف بيتحمّل في <head> من غير defer، فبيطبّق الثيم على <html> قبل أول رسم — بما فيهم شاشة
   قفل الـPIN — عشان الجهاز ما يبدأش بثيم ويقلب على التاني بعد ثانية.
   بيانات الشغل مش هنا خالص: دي بتتحفظ في Supabase عن طريق saveState. */
const MANZIL_UI_PREFS_KEY = 'manzilUiPrefs'
const MANZIL_UI_THEME_COLORS = { dark: '#0b1020', light: '#f3f6fc' }

function readUiPrefs() {
    try {
        const raw = localStorage.getItem(MANZIL_UI_PREFS_KEY)
        const parsed = raw ? JSON.parse(raw) : null
        return parsed && typeof parsed === 'object' ? parsed : {}
    } catch (error) {
        return {}
    }
}

function writeUiPrefs(patch) {
    const next = Object.assign({}, readUiPrefs(), patch || {})
    next.updatedAt = Date.now()
    try {
        localStorage.setItem(MANZIL_UI_PREFS_KEY, JSON.stringify(next))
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

const initialUiTheme = normalizeUiTheme(readUiPrefs().theme)
if (initialUiTheme) applyLocalTheme(initialUiTheme)

window.ManzilUiPrefs = { read: readUiPrefs, write: writeUiPrefs, theme: () => normalizeUiTheme(readUiPrefs().theme), apply: applyLocalTheme }
