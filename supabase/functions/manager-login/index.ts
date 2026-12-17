// تسجيل دخول المدير: التحقق من كلمة المرور عندنا، مش عند Auth.
//
// ليه: سوبابيز ما بتوفرش قفل على مستوى الحساب (الحد اللي عندها لكل IP بس)، والهوك
// الرسمي للتحقق من كلمة المرور متاح على خطة Pro. فبنعمل نفس اللي عملناه للمالك:
//   - كلمة المرور بتتحقق هنا (PBKDF2) قبل أي نداء لـ Auth، ومحاولات كل إيميل بتتعد
//     في manager_login_rate_limit: 5 محاولات فاشلة ← قفل 15 دقيقة.
//   - بعد أول دخول ناجح كلمة مرور Auth بتتحول لقيمة مشتقة سرية
//     HMAC(pepper, user_id:version) محدش بيكتبها، فاللي يضرب /auth/v1/token مباشرة
//     مش هيلاقي كلمة مرور يجربها.
//   - تغيير كلمة المرور عبر رابط الاستعادة بيكتب كلمة مرور Auth مباشرة، فساعتها
//     الهاش المخزّن بيبقى قديم؛ بنكتشف ده (Auth يقبل، الهاش لأ) وبنحدّث الهاش بدل ما
//     نقفل الحساب على صاحبه.
//
// نفس وحدة owner-credentials المشتركة مع owner-login، عشان المسار يفضل واحد ومُختبَر.

import { recordLoginDevice } from '../_shared/login-devices.ts'
import { fetchBackend, getPepper, hashPin, loginOwner, parseStoredPin } from '../_shared/owner-credentials.ts'

const appOrigin = Deno.env.get('APP_ORIGIN') || 'https://manzilsystem.github.io'
const corsHeaders = {
  'Access-Control-Allow-Origin': appOrigin,
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}

function json(status: number, body: Record<string, unknown>, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extraHeaders },
  })
}

function normalizeEmail(input: unknown): string | null {
  if (typeof input !== 'string') return null
  const email = input.trim().toLowerCase()
  if (email.length < 5 || email.length > 254) return null
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null
  return email
}

function normalizePassword(input: unknown): string | null {
  if (typeof input !== 'string') return null
  if (input.length < 1 || input.length > 128) return null
  return input
}

type JsonRecord = Record<string, unknown>

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

function serviceHeaders(serviceRoleKey: string): Record<string, string> {
  return {
    apikey: serviceRoleKey,
    Authorization: `Bearer ${serviceRoleKey}`,
    'Content-Type': 'application/json',
  }
}

const UPSTREAM_TIMEOUT_MS = 6000

async function selectRows(supabaseUrl: string, serviceRoleKey: string, path: string): Promise<JsonRecord[]> {
  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    headers: serviceHeaders(serviceRoleKey),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`${path.split('?')[0]} query failed: ${response.status}`)
  const body: unknown = await response.json()
  return Array.isArray(body) ? body as JsonRecord[] : []
}

async function callRateLimit(
  supabaseUrl: string,
  serviceRoleKey: string,
  body: JsonRecord,
): Promise<JsonRecord | null> {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/manager_login_rate_limit`, {
    method: 'POST',
    headers: serviceHeaders(serviceRoleKey),
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`manager_login_rate_limit failed: ${response.status}`)
  const parsed: unknown = await response.json()
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed as JsonRecord : null
}

/** LIKE wildcards inside an email would widen the lookup; escape them. */
function likeEscape(value: string): string {
  return value.replace(/([\\%_])/g, '\\$1')
}

export async function handleRequest(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  let payload: { email?: unknown; password?: unknown }
  try {
    payload = await request.json()
  } catch {
    return json(400, { error: 'invalid_request' })
  }

  const email = normalizeEmail(payload.email)
  const password = normalizePassword(payload.password)
  if (!email || !password) return json(400, { error: 'invalid_credentials' })

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') || '').replace(/\/+$/, '')
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
    return json(503, { error: 'login_unavailable' })
  }

  // العدّاد مفتاحه الإيميل (بـ HMAC) مش الحساب: إيميل غير مسجل بيتحسب برضه، فمحدش
  // يقدر يلف حول القفل بإيميلات عشوائية ولا يعرف من الرد لو الإيميل موجود.
  const keyHash = await hmacHex(serviceRoleKey, `manager:${email}`)
  let rateLimit: JsonRecord | null
  try {
    rateLimit = await callRateLimit(supabaseUrl, serviceRoleKey, { p_key: keyHash, p_action: 'attempt' })
  } catch (error) {
    console.error('Manager login rate limiter failed:', error)
    return json(503, { error: 'login_unavailable' })
  }
  if (rateLimit?.allowed !== true) {
    const retryAfter = Math.max(1, Number(rateLimit?.retry_after_seconds) || 900)
    return json(429, { error: 'rate_limited', retry_after_seconds: retryAfter }, { 'Retry-After': String(retryAfter) })
  }

  const releaseAttempt = async (context = '') => {
    try {
      await callRateLimit(supabaseUrl, serviceRoleKey, { p_key: keyHash, p_action: 'release' })
    } catch (error) {
      console.error(`Could not release manager login attempt${context}:`, error)
    }
  }

  let profile: JsonRecord | undefined
  try {
    profile = (await selectRows(
      supabaseUrl,
      serviceRoleKey,
      `profiles?select=id,email&email=ilike.${encodeURIComponent(likeEscape(email))}&limit=1`,
    )).find(row => String(row.email || '').toLowerCase() === email)
  } catch (error) {
    await releaseAttempt(' after profile lookup failure')
    console.error('Manager profile lookup failed:', error)
    return json(503, { error: 'login_unavailable' })
  }
  if (!profile) return json(401, { error: 'invalid_credentials' })

  const userId = String(profile.id)
  const backend = fetchBackend(supabaseUrl, serviceRoleKey, publishableKey, undefined, request.headers.get('user-agent'))
  const pepper = getPepper()

  let outcome = await loginOwner(backend, { userId, email, pin: password, pepper })

  if (outcome.kind === 'invalid') {
    // كلمة المرور اتغيرت من برّه المسار (رابط استعادة كلمة المرور بيكتب كلمة مرور
    // Auth مباشرة والهاش القديم بيفضل). Auth هي اللي بتقول لنا إن كلمة المرور صح:
    // بنحدّث الهاش وبنكرر مرة واحدة، بدل ما نقفل الحساب على صاحبه.
    try {
      const legacy = await backend.signIn(email, password)
      if (legacy.ok && legacy.tokens) {
        const parsed = parseStoredPin(await backend.getCredential(userId))
        if (parsed) {
          const version = await backend.changeCredential(userId, parsed.version, await hashPin(password))
          if (version !== null) {
            outcome = await loginOwner(backend, { userId, email, pin: password, pepper })
          }
        }
      }
    } catch (error) {
      console.error('Manager credential re-sync failed:', error)
    }
  }

  if (outcome.kind === 'invalid') return json(401, { error: 'invalid_credentials' })
  if (outcome.kind === 'unavailable') {
    await releaseAttempt(` after ${outcome.reason}`)
    console.error('Manager login unavailable:', outcome.reason)
    return json(503, { error: 'login_unavailable' })
  }

  // الدخول نجح، فتصفير العدّاد مشي حاله: فشله ميقفلش صاحب كلمة المرور الصح.
  try {
    await callRateLimit(supabaseUrl, serviceRoleKey, { p_key: keyHash, p_action: 'success' })
  } catch (error) {
    console.error('Manager login rate limiter reset failed (login continues):', error)
  }

  // تنبيه «دخول من جهاز جديد»: بعد نجاح الجلسة وبس، ومابيرميش ولا بيأخّر الدخول.
  await recordLoginDevice(supabaseUrl, serviceRoleKey, userId, request.headers)

  return json(200, {
    session: {
      access_token: outcome.tokens.access_token,
      refresh_token: outcome.tokens.refresh_token,
    },
  })
}

if (import.meta.main) {
  Deno.serve(handleRequest)
}
