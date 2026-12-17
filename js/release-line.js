// @ts-check
// سطر الإصدار وختم التثبيت: بيتحمّل في سلسلة الإقلاع (مش مع js/settings.js) عشان فوتر شاشة الدخول
// يتكتب من أول لحظة، ولأن js/app.js بيختم الإصدار في initApp قبل ما شاشة الإعدادات توصل.
// The release line records when the current build was installed on this
// device. The stamp is written once per release (see stampCurrentRelease), so
// "آخر تحديث" never moves to the last time the page happened to be opened.
const RELEASE_STAMP_KEY = 'manzil-release-stamp';
const RELEASE_LINE_TIMEZONE = (typeof APP_TIME_ZONE === 'string' && APP_TIME_ZONE) ? APP_TIME_ZONE : 'Africa/Cairo';
const RELEASE_LINE_FORMAT = new Intl.DateTimeFormat('ar-EG-u-nu-latn', {
    timeZone: RELEASE_LINE_TIMEZONE,
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
});

function currentReleaseId() {
    return String(window.MANZIL_RELEASE || '').trim();
}

// الرقم اللي بيتعرض للمستخدم: v1.4.2، وجنبه بصمة البناء (manzil-xxxxxxxxxx) اللي شغالة فعلًا.
// البصمة بتفرق بين جلسة على نسخة قديمة وجلسة محدّثة، فبتظهر في فوتر الدخول زي ما هي.
function currentVersionLabel() {
    const readable = String(window.MANZIL_VERSION || '').trim();
    if (readable) return 'v' + readable;
    return currentReleaseId();
}

function readReleaseStamp() {
    try {
        const stored = JSON.parse(localStorage.getItem(RELEASE_STAMP_KEY) || 'null');
        return stored && typeof stored === 'object' ? stored : null;
    } catch {
        return null;
    }
}

// Called at app start (js/app.js). It writes a timestamp only when the release
// id on this device is new, so the value is the install moment of that build.
function stampCurrentRelease(now = new Date()) {
    const release = currentReleaseId();
    if (!release) return null;
    const stored = readReleaseStamp();
    if (stored && stored.release === release && stored.installedAt) return stored;
    const stamp = { release, installedAt: new Date(now).toISOString() };
    try {
        localStorage.setItem(RELEASE_STAMP_KEY, JSON.stringify(stamp));
    } catch {
        // Private browsing can refuse storage; the line falls back to the clock.
    }
    return stamp;
}

// authVersionLabel-early: fill the login footer version even before the settings panel mounts.
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') document.addEventListener('DOMContentLoaded', () => {
    const el = document.getElementById('authVersionLabel');
    if (!el) return;
    // بصمة الإصدار الحقيقي جنب رقم النسخة: أي حد يقدر يعرف هو على أنهي نسخة بالظبط.
    const versionLine = () => {
        const release = currentReleaseId();
        return 'الإصدار ' + (currentVersionLabel() || '—') + (release ? ' · ' + release : '');
    };
    const paint = () => { el.textContent = versionLine(); };
    paint();
    if (!String(window.MANZIL_VERSION || '').trim()) {
        fetch('./version.json', { cache: 'no-store' }).then(r => r.json()).then(v => {
            if (v && v.version) { window.MANZIL_VERSION = v.version; paint(); }
        }).catch(() => {});
    }
});
