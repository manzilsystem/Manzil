// تنبيه «دخول من جهاز جديد»: بصمة الجهاز وتسجيل الدخول.
//
// البصمة مش سر ولا معرّف دائم: sha256 من (user agent مطبَّع + المنصة + لغة المتصفح).
// تطبيع الـUA بيشيل أرقام الإصدارات عشان تحديث المتصفح ما يخليش نفس الجهاز «جديد».
// مفيش IP كامل — بادئة /24 (أو /48 لـIPv6) كإشارة ضعيفة بس.
//
// كل النداء بيتلف في try/catch عند المستدعي: الدخول أهم من الإشعار، وأي فشل هنا
// مايقدرش يأخّر الجلسة ولا يمنعها.

export type DeviceTouchResult = 'first_device' | 'candidate' | 'known' | 'notified' | 'no_building' | 'invalid' | 'unavailable'

/** تطبيع الـUA: حروف صغيرة، إصدارات محذوفة، مسافات مضغوطة، وحد أقصى للطول. */
export function normalizeUserAgent(raw: string | null | undefined): string {
    const value = String(raw || '').toLowerCase()
    if (!value) return ''
    return value
        // إصدارات المتصابح والنظام بتتغير كل تحديث، ومش جزء من هوية الجهاز.
        .replace(/\d+(?:[._]\d+)*/g, '')
        .replace(/[^a-z\u0600-\u06ff/;,.()\- ]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 200)
}

/** المنصة التقريبية من الـUA. */
export function devicePlatform(raw: string | null | undefined): string {
    const ua = String(raw || '').toLowerCase()
    if (!ua) return 'unknown'
    if (ua.includes('android')) return 'android'
    if (ua.includes('iphone') || ua.includes('ipod')) return 'ios'
    if (ua.includes('ipad') || (ua.includes('macintosh') && ua.includes('mobile'))) return 'ipados'
    if (ua.includes('windows')) return 'windows'
    if (ua.includes('macintosh') || ua.includes('mac os x')) return 'macos'
    if (ua.includes('cros')) return 'chromeos'
    if (ua.includes('linux')) return 'linux'
    return 'unknown'
}

/** أول لغة في Accept-Language، بدون الأوزان. */
export function primaryLanguage(raw: string | null | undefined): string {
    const first = String(raw || '').split(',')[0]?.split(';')[0]?.trim().toLowerCase() || ''
    return /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/.test(first) ? first : ''
}

/** بادئة العنوان: /24 لـIPv4 و/48 لـIPv6. مفيش عنوان كامل. */
export function clientIpPrefix(raw: string | null | undefined): string {
    const first = String(raw || '').split(',')[0]?.trim() || ''
    if (!first) return ''
    if (first.includes(':')) {
        const groups = first.split(':').filter(Boolean)
        return groups.length >= 4 ? groups.slice(0, 4).join(':') + '::/48' : ''
    }
    const octets = first.split('.')
    if (octets.length !== 4 || octets.some(part => !/^\d{1,3}$/.test(part))) return ''
    return `${octets[0]}.${octets[1]}.${octets[2]}.0/24`
}

async function sha256Hex(value: string): Promise<string> {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

/** بصمة الجهاز من الهيدرز اللي السيرفر شايفها. */
export async function deviceFingerprint(headers: Headers): Promise<{ fingerprint: string; platform: string; uaFamily: string; ipPrefix: string }> {
    const ua = headers.get('user-agent') || ''
    const platform = devicePlatform(ua)
    const uaFamily = normalizeUserAgent(ua)
    const language = primaryLanguage(headers.get('accept-language'))
    const ipPrefix = clientIpPrefix(headers.get('x-forwarded-for') || headers.get('cf-connecting-ip'))
    const fingerprint = await sha256Hex(`${uaFamily}|${platform}|${language}`)
    return { fingerprint, platform, uaFamily, ipPrefix }
}

/**
 * بيسجل دخول الجهاز وبيرجع حالة التسجيل. مابيرميش أبدًا: أي فشل بيرجع 'unavailable'
 * عشان المستدعي يكمل الدخول عادي.
 */
export async function recordLoginDevice(
    supabaseUrl: string,
    serviceRoleKey: string,
    userId: string,
    headers: Headers,
    timeoutMs = 4000,
): Promise<DeviceTouchResult> {
    try {
        if (!supabaseUrl || !serviceRoleKey || !userId) return 'unavailable'
        const { fingerprint, platform, uaFamily, ipPrefix } = await deviceFingerprint(headers)
        const response = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/login_device_touch`, {
            method: 'POST',
            headers: {
                apikey: serviceRoleKey,
                authorization: `Bearer ${serviceRoleKey}`,
                'content-type': 'application/json',
            },
            body: JSON.stringify({
                p_user_id: userId,
                p_fingerprint: fingerprint,
                p_ua_family: uaFamily,
                p_platform: platform,
                p_ip_prefix: ipPrefix,
            }),
            signal: AbortSignal.timeout(timeoutMs),
        })
        if (!response.ok) return 'unavailable'
        const result = await response.json().catch(() => null)
        const status = typeof result === 'string' ? result : ''
        return (['first_device', 'candidate', 'known', 'notified', 'no_building', 'invalid'] as const).includes(status as never)
            ? status as DeviceTouchResult
            : 'unavailable'
    } catch (error) {
        console.error('Login device record failed (login continues):', error)
        return 'unavailable'
    }
}
