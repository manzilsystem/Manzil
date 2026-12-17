// قسم «الأجهزة» في الإعدادات: كل جهاز داخل على الحساب، وآخر نشاط له، وإخراج جهاز واحد.
//
// المصدر هو auth.sessions عن طريق دالتين في قاعدة البيانات (my_login_devices و
// revoke_login_device). مفيش تخزين محلي ومفيش تتبع إضافي: آخر نشاط هو آخر تجديد
// للرمز، والجهاز هو الـuser-agent اللي الجلسة اتسجلت بيه.
//
// الجلسات القديمة اللي اتسجلت قبل ما الدوال تبعت الـuser-agent بتظهر كـ«جهاز غير
// معروف»، وده صحيح: مفيش بيانات تقول إنها من أنهي جهاز.
// نوع الجهاز بكلمة عربية بدل أيقونة: خط أيقونات التطبيق مجموعة مختارة من الأيقونات
// المستخدمة، وأيقونات اللابتوب/التابلت مش فيها، فالكلمة أصدق وبتنطق في كل المتصفحات.
const DEVICE_KINDS = {
    android: 'موبايل',
    ios: 'موبايل',
    ipados: 'تابلت',
    windows: 'كمبيوتر',
    macos: 'كمبيوتر',
    chromeos: 'كمبيوتر',
    linux: 'كمبيوتر',
    unknown: 'جهاز'
};

/** المنصة من الـuser-agent. الآيفون والآيباد قبل الماك لأن الاتنين بيقولوا Mac OS X. */
function devicePlatformKey(userAgent) {
    const ua = String(userAgent || '').toLowerCase();
    if (!ua) return 'unknown';
    if (ua.includes('android')) return 'android';
    if (ua.includes('iphone') || ua.includes('ipod')) return 'ios';
    if (ua.includes('ipad') || (ua.includes('macintosh') && ua.includes('mobile'))) return 'ipados';
    if (ua.includes('windows')) return 'windows';
    if (ua.includes('cros')) return 'chromeos';
    if (ua.includes('macintosh') || ua.includes('mac os x')) return 'macos';
    if (ua.includes('linux') || ua.includes('x11')) return 'linux';
    return 'unknown';
}

const DEVICE_PLATFORM_NAMES = {
    android: 'أندرويد',
    ios: 'آيفون',
    ipados: 'آيباد',
    windows: 'ويندوز',
    macos: 'ماك',
    chromeos: 'كروم بوك',
    linux: 'لينكس',
    unknown: 'جهاز غير معروف'
};

/** المتصفح من الـuser-agent. الترتيب مهم: كروم وإيدج بيكتبوا Safari في نفس النص. */
function deviceBrowserKey(userAgent) {
    const ua = String(userAgent || '');
    if (!ua) return '';
    const lower = ua.toLowerCase();
    if (lower.includes('edg/') || lower.includes('edga/') || lower.includes('edgios/')) return 'edge';
    if (lower.includes('opr/') || lower.includes('opera')) return 'opera';
    if (lower.includes('samsungbrowser')) return 'samsung';
    if (lower.includes('firefox/') || lower.includes('fxios/')) return 'firefox';
    if (lower.includes('chrome/') || lower.includes('crios/')) return 'chrome';
    if (lower.includes('safari/')) return 'safari';
    return '';
}

const DEVICE_BROWSER_NAMES = {
    edge: 'إيدج',
    opera: 'أوبرا',
    samsung: 'سامسونج إنترنت',
    firefox: 'فايرفوكس',
    chrome: 'كروم',
    safari: 'سفاري'
};

/** اسم الجهاز اللي بيتعرض للمستخدم + أيقونته. */
function deviceLabel(userAgent) {
    const platform = devicePlatformKey(userAgent);
    const browser = deviceBrowserKey(userAgent);
    const browserName = DEVICE_BROWSER_NAMES[browser] || '';
    return {
        platform,
        browser,
        kind: DEVICE_KINDS[platform] || DEVICE_KINDS.unknown,
        title: browserName
            ? `${DEVICE_PLATFORM_NAMES[platform]} · ${browserName}`
            : DEVICE_PLATFORM_NAMES[platform]
    };
}

/** صيغة العدد العربي: ١ / ٢ / ٣–١٠ / ١١ وأكتر. */
function deviceCountText(count, forms) {
    const n = Math.max(0, Math.trunc(Number(count) || 0));
    const digits = typeof toArabicDigits === 'function' ? toArabicDigits(n) : String(n);
    if (n === 1) return forms[0];
    if (n === 2) return forms[1];
    if (n <= 10) return `${digits} ${forms[2]}`;
    return `${digits} ${forms[3]}`;
}

/** «آخر نشاط»: نص قصير مفهوم، ومفيش تواريخ طويلة على الموبايل. */
function deviceActivityLabel(value, nowMs) {
    const stamp = Date.parse(String(value || ''));
    if (!Number.isFinite(stamp)) return 'غير معروف';
    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    const seconds = Math.round((now - stamp) / 1000);
    if (seconds < 0) return 'دلوقتي';
    if (seconds < 60) return 'دلوقتي';
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `من ${deviceCountText(minutes, ['دقيقة', 'دقيقتين', 'دقايق', 'دقيقة'])}`;
    const hours = Math.round(minutes / 60);
    if (hours < 24) return `من ${deviceCountText(hours, ['ساعة', 'ساعتين', 'ساعات', 'ساعة'])}`;
    const days = Math.round(hours / 24);
    if (days === 1) return 'امبارح';
    if (days < 30) return `من ${deviceCountText(days, ['يوم', 'يومين', 'أيام', 'يوم'])}`;
    const date = new Date(stamp);
    const month = date.toLocaleDateString('ar-EG', { month: 'long' });
    const day = typeof toArabicDigits === 'function' ? toArabicDigits(date.getDate()) : date.getDate();
    const year = typeof toArabicDigits === 'function' ? toArabicDigits(date.getFullYear()) : date.getFullYear();
    return `${day} ${month} ${year}`;
}

/**
 * صفوف جاهزة للعرض: اسم الجهاز، آخر نشاط، عدد الجلسات، وهل هو الجهاز الحالي.
 * الحالي الأول دايمًا، وبعده الأحدث نشاطًا.
 */
function deviceRowsForDisplay(rows, nowMs) {
    const list = Array.isArray(rows) ? rows : [];
    const now = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    return list
        .filter(row => row && typeof row === 'object' && typeof row.device_key === 'string')
        .map(row => {
            const label = deviceLabel(row.user_agent);
            const sessions = Math.max(1, Math.trunc(Number(row.session_count) || 1));
            return {
                key: row.device_key,
                title: label.title,
                kind: label.kind,
                platform: label.platform,
                current: row.is_current === true,
                sessions,
                activity: deviceActivityLabel(row.last_active_at, now),
                activityAt: Date.parse(String(row.last_active_at || '')) || 0
            };
        })
        .sort((a, b) => {
            if (a.current !== b.current) return a.current ? -1 : 1;
            return b.activityAt - a.activityAt;
        });
}

/** ملخص الجهاز في سطر واحد تحت الاسم. */
function deviceSummaryText(device) {
    const parts = [`آخر نشاط: ${device.activity}`];
    if (device.sessions > 1) {
        parts.push(deviceCountText(device.sessions, ['جلسة', 'جلستين', 'جلسات', 'جلسة']));
    }
    return parts.join(' · ');
}

function deviceRpc(name, args) {
    if (typeof supabaseClient === 'undefined' || !supabaseClient || typeof supabaseClient.rpc !== 'function') {
        return Promise.reject(new Error('no_client'));
    }
    return supabaseClient.rpc(name, args);
}

function deviceErrorMessage(error) {
    if (typeof DS !== 'undefined' && DS && typeof DS.errorMessage === 'function') return DS.errorMessage(error);
    return 'تعذر تحميل الأجهزة. جرّب تاني.';
}

let settingsDevicesLoading = false;

/** بيقرا الأجهزة من قاعدة البيانات ويرسمها. بيرجع الصفوف أو null لو فشل. */
async function loadSettingsDevices() {
    const host = document.getElementById('settingsDevicesList');
    if (!host) return null;
    if (settingsDevicesLoading) return null;
    settingsDevicesLoading = true;
    const note = document.getElementById('settingsDevicesNote');
    if (note) note.textContent = '';
    host.innerHTML = '<p class="settings-help">جارٍ تحميل الأجهزة…</p>';
    try {
        const { data, error } = await deviceRpc('my_login_devices');
        if (error) throw error;
        renderSettingsDevices(Array.isArray(data) ? data : []);
        return data;
    } catch (error) {
        host.innerHTML = '';
        const box = document.createElement('p');
        box.className = 'settings-help settings-device-error';
        box.setAttribute('role', 'alert');
        box.textContent = deviceErrorMessage(error);
        host.appendChild(box);
        const chip = document.getElementById('settingsDevicesCountChip');
        if (chip) chip.textContent = 'مش متاح دلوقتي';
        return null;
    } finally {
        settingsDevicesLoading = false;
    }
}

/** رسم الصفوف. منفصلة عن النداء عشان الاختبارات ترسم من غير شبكة. */
function renderSettingsDevices(rows) {
    const host = document.getElementById('settingsDevicesList');
    if (!host) return;
    const devices = deviceRowsForDisplay(rows, typeof appNow === 'function' ? appNow().getTime() : Date.now());
    host.innerHTML = '';

    const chip = document.getElementById('settingsDevicesCountChip');
    if (chip) {
        chip.textContent = devices.length
            ? deviceCountText(devices.length, ['جهاز واحد', 'جهازين', 'أجهزة', 'جهاز'])
            : 'مفيش أجهزة';
    }

    if (!devices.length) {
        const empty = document.createElement('p');
        empty.className = 'settings-help';
        empty.textContent = 'مفيش جلسات مفتوحة على حسابك دلوقتي.';
        host.appendChild(empty);
        return;
    }

    devices.forEach(device => {
        const row = document.createElement('article');
        row.className = 'settings-device' + (device.current ? ' is-current' : '');
        row.dataset.deviceKey = device.key;

        const kind = document.createElement('span');
        kind.className = 'settings-device-kind';
        kind.textContent = device.kind;

        const copy = document.createElement('div');
        copy.className = 'settings-device-copy';
        const head = document.createElement('div');
        head.className = 'settings-device-head';
        const name = document.createElement('b');
        name.className = 'settings-device-name';
        name.textContent = device.title;
        head.appendChild(name);
        if (device.current) {
            const badge = document.createElement('span');
            badge.className = 'settings-device-badge';
            badge.textContent = 'الجهاز ده';
            head.appendChild(badge);
        }
        const summary = document.createElement('p');
        summary.className = 'settings-device-summary';
        summary.textContent = deviceSummaryText(device);
        copy.append(head, summary);

        row.append(kind, copy);

        if (device.current) {
            const keep = document.createElement('p');
            keep.className = 'settings-device-note';
            keep.textContent = 'تقدر تقفل الجلسة دي من «قفل الجلسة وتبديل المستخدم» في قسم الحساب.';
            row.appendChild(keep);
        } else {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'settings-secondary-button is-danger settings-device-revoke';
            button.dataset.deviceKey = device.key;
            button.textContent = 'اطرد الجهاز ده';
            button.addEventListener('click', () => revokeSettingsDevice(device.key, device.title, button));
            row.appendChild(button);
        }

        host.appendChild(row);
    });
}

/** إخراج جهاز واحد بعد تأكيد. بيرجع true لو اتقفل، وfalse لو المستخدم لغى أو فشل. */
async function revokeSettingsDevice(deviceKey, label, button) {
    const key = String(deviceKey || '');
    if (!/^[0-9a-f]{64}$/.test(key)) return false;
    const name = String(label || 'الجهاز ده');
    const confirmed = typeof appConfirmRecord === 'function'
        ? await appConfirmRecord({
            title: 'إخراج الجهاز',
            message: `هتقفل الجلسة على «${name}». الجهاز مش هيرجع يفتح إلا لما تدخل من جديد بكلمة المرور. باقي أجهزتك مش هتتأثر.`,
            acceptLabel: 'اطرد الجهاز'
        })
        : false;
    if (confirmed !== true) return false;

    if (button) button.disabled = true;
    try {
        const { data, error } = await deviceRpc('revoke_login_device', { p_device_key: key });
        if (error) throw error;
        const revoked = Number(data) || 0;
        await loadSettingsDevices();
        // بعد إعادة التحميل: التحميل بيفضي رسالة الحالة، فالنتيجة تتكتب بعده.
        const note = document.getElementById('settingsDevicesNote');
        if (note) {
            note.textContent = revoked > 0
                ? `اتقفلت الجلسة على «${name}». لو الجهاز مفتوح، هيطلع لوحده خلال ساعة على الأكثر.`
                : 'الجهاز مش موجود في جلساتك دلوقتي، يمكن يكون خرج قبليها.';
        }
        if (typeof toast === 'function') {
            toast(revoked > 0 ? 'اتقفلت الجلسة على الجهاز ده' : 'الجهاز مش موجود دلوقتي');
        }
        return revoked > 0;
    } catch (error) {
        if (typeof toast === 'function') toast(deviceErrorMessage(error), 'error');
        if (button) button.disabled = false;
        return false;
    }
}

/** زر «تحديث» في القسم. */
function refreshSettingsDevices() {
    return loadSettingsDevices();
}
