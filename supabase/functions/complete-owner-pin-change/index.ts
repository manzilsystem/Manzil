import { changeOwnerPin, deriveAuthPassword, fetchBackend, getPepper } from '../_shared/owner-credentials.ts'

import { createClient } from 'npm:@supabase/supabase-js@2'

const appOrigin = Deno.env.get('APP_ORIGIN') || 'https://manzilsystem.github.io'
const corsHeaders = {
  'Access-Control-Allow-Origin': appOrigin,
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function normalizePin(input: unknown, allowTemporary = false): string | null {
  if (typeof input !== 'string') return null
  const pin = input.trim()
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776))
  return (allowTemporary ? /^(?:\d{6}|\d{8})$/ : /^\d{6}$/).test(pin) ? pin : null
}

function isE164Phone(phone: unknown): phone is string {
  return typeof phone === 'string' && /^\+[1-9]\d{7,14}$/.test(phone)
}

function authEmailForPhone(phone: string): string {
  return `${phone.slice(1)}@phone-login.manzil.invalid`
}

/**
 * A PIN change revokes every session for the owner, including the one making the
 * request. Mint a fresh session with the new credential so the app the owner is
 * already holding keeps working; the caller falls back to a clean sign-out when
 * this returns null.
 */
async function mintSession(
  supabaseUrl: string, serviceRoleKey: string, publishableKey: string, email: string, password: string,
): Promise<{ access_token: string; refresh_token: string } | null> {
  try {
    const result = await fetchBackend(supabaseUrl, serviceRoleKey, publishableKey).signIn(email, password)
    return result.ok && result.tokens ? result.tokens : null
  } catch (error) {
    console.error('PIN change session mint failed:', error)
    return null
  }
}

async function hashPhone(phone: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(phone))
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function handleRequest(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const authorization = request.headers.get('Authorization') || ''
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7).trim() : ''
  if (!token) return json(401, { error: 'unauthorized' })

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const publishableKey = Deno.env.get('SUPABASE_ANON_KEY')
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
    return json(500, { error: 'server_configuration_error' })
  }

  const callerClient = createClient(supabaseUrl, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  })
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(token)
  if (callerError || !callerData.user) return json(401, { error: 'unauthorized' })

  let payload: { current_pin?: unknown; new_pin?: unknown }
  try {
    payload = await request.json()
  } catch {
    return json(400, { error: 'invalid_request' })
  }

  const currentPin = normalizePin(payload.current_pin, true)
  const newPin = normalizePin(payload.new_pin)
  if (!currentPin || !newPin) return json(400, { error: 'invalid_pin_format' })
  if (currentPin === newPin) return json(400, { error: 'pin_must_change' })

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: profile, error: profileError } = await admin
    .from('profiles')
    .select('phone, must_change_pin')
    .eq('id', callerData.user.id)
    .maybeSingle()
  if (profileError) return json(500, { error: 'profile_lookup_failed' })
  if (!profile || profile.must_change_pin !== true || !isE164Phone(profile.phone)) {
    return json(403, { error: 'pin_change_not_required' })
  }

  const { data: membership, error: membershipError } = await admin
    .from('building_members')
    .select('user_id')
    .eq('user_id', callerData.user.id)
    .eq('role', 'owner')
    .limit(1)
    .maybeSingle()
  if (membershipError) return json(500, { error: 'membership_lookup_failed' })
  if (!membership) return json(403, { error: 'owner_only' })

  const phoneHash = await hashPhone(profile.phone, serviceRoleKey)
  const { data: rateLimit, error: rateLimitError } = await admin.rpc('owner_login_rate_limit', {
    p_phone_hash: phoneHash,
    p_action: 'attempt',
  })
  if (rateLimitError) return json(503, { error: 'login_unavailable' })
  if (rateLimit?.allowed !== true) {
    const retryAfter = Math.max(1, Number(rateLimit?.retry_after_seconds) || 900)
    return new Response(JSON.stringify({ error: 'rate_limited', retry_after_seconds: retryAfter }), {
      status: 429,
      headers: { ...corsHeaders, 'Content-Type': 'application/json', 'Retry-After': String(retryAfter) },
    })
  }

  const releaseAttempt = async () => {
    const { error } = await admin.rpc('owner_login_rate_limit', { p_phone_hash: phoneHash, p_action: 'release' })
    if (error) console.error('Could not release PIN attempt:', error)
  }
  // The credential layer verifies the current PIN, then commits the new hash and
  // the first-login gate (must_change_pin = false) in one database transaction.
  const outcome = await changeOwnerPin(
    fetchBackend(supabaseUrl, serviceRoleKey, publishableKey),
    {
      userId: callerData.user.id, email: authEmailForPhone(profile.phone),
      currentPin, newPin, pepper: getPepper(),
    },
  )
  if (outcome.kind === 'invalid_current') return json(400, { error: 'invalid_current_pin' })
  if (outcome.kind === 'conflict') {
    await releaseAttempt()
    return json(409, { error: 'pin_change_conflict' })
  }
  if (outcome.kind === 'unavailable') {
    console.error('Owner PIN change unavailable:', outcome.reason)
    await releaseAttempt()
    return json(503, { error: 'login_unavailable' })
  }
  const { error: rateLimitResetError } = await admin.rpc('owner_login_rate_limit', {
    p_phone_hash: phoneHash,
    p_action: 'success',
  })
  if (rateLimitResetError) console.error('PIN change limiter reset failed:', rateLimitResetError)

  if (outcome.kind === 'ok' && !outcome.sessionsRevoked) {
    // The PIN change stands; the next login repairs the Auth password and revokes then.
    console.error('owner_pin_change_session_revoke_pending (login will heal)')
  }

  if (outcome.kind === 'legacy_no_pepper') {
    // No server-side credentials configured: the pre-M5 behavior (Auth password = PIN).
    let passwordError: { status?: number; message?: string } | null = null
    try {
      passwordError = (await admin.auth.admin.updateUserById(callerData.user.id, { password: newPin })).error
    } catch (error) {
      console.error('Auth credential update request failed without a confirmed outcome:', error)
      return json(503, { error: 'pin_update_status_unknown' })
    }
    if (passwordError) {
      const status = Number(passwordError.status || 0)
      if ([400, 401, 403, 422, 429].includes(status)) return json(400, { error: 'pin_update_failed' })
      console.error('Auth credential update outcome is unknown:', passwordError)
      return json(503, { error: 'pin_update_status_unknown' })
    }
    const { data: updatedProfile, error: updateError } = await admin
      .from('profiles').update({ must_change_pin: false })
      .eq('id', callerData.user.id).eq('must_change_pin', true).select('id').maybeSingle()
    if (updateError || !updatedProfile) return json(500, { error: 'pin_updated_retry_required' })
    const legacyTokens = await mintSession(supabaseUrl, serviceRoleKey, publishableKey, authEmailForPhone(profile.phone), newPin)
    return json(200, legacyTokens ? { ok: true, session: legacyTokens } : { ok: true, reauth_required: true })
  }

  const pepper = getPepper()
  const tokens = pepper && outcome.version !== null
    ? await mintSession(
      supabaseUrl, serviceRoleKey, publishableKey,
      authEmailForPhone(profile.phone),
      await deriveAuthPassword(pepper, callerData.user.id, outcome.version),
    )
    : null
  if (!tokens) console.error('owner_pin_change_reauth_required (session could not be renewed)')
  return json(200, tokens ? { ok: true, session: tokens } : { ok: true, reauth_required: true })
}

if (import.meta.main) {
  Deno.serve(handleRequest)
}
