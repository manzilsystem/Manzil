// Server-side owner PIN credentials (audit M5). See the migration
// 20261201040000_owner_pin_credentials.sql for the state model.
//
// A stored hash row means the PIN is verified here, and the owner's Auth
// password is D_v = HMAC(pepper, "owner-auth:v2:" + user_id + ":" + version),
// a secret nobody types. Owners without a row keep the legacy behavior
// (Auth password = PIN) until their next login.
//
// The flows below talk to a small Backend interface so every interleaving and
// failure boundary can be tested deterministically with an in-memory fake.
// The edge functions plug in fetchBackend(), which uses plain PostgREST/Auth calls.

export const PBKDF2_ITERATIONS = 150000
export const MIN_ITERATIONS = 100000
export const MAX_ITERATIONS = 600000
const encoder = new TextEncoder()

export type HashRecord = { pin_hash: string; salt: string; iterations: number }
export type StoredPin = HashRecord & { version: number }
export type SignInResult = { ok: boolean; status: number; userId?: string; tokens?: { access_token: string; refresh_token: string } }

export interface Backend {
  getCredential(userId: string): Promise<unknown>
  /** Insert if absent. Returns the new version, or null when a row already exists. */
  createCredential(userId: string, hash: HashRecord): Promise<number | null>
  /** Upsert with version + 1 and must_change_pin = true, atomically. Returns the version. */
  resetCredential(userId: string, hash: HashRecord): Promise<number>
  /** CAS on expectedVersion (null = insert if absent) and must_change_pin = false, atomically. Null when it lost. */
  changeCredential(userId: string, expectedVersion: number | null, hash: HashRecord): Promise<number | null>
  /** Short lease so only one login at a time repairs the Auth password of a user at a version. */
  acquireRepair(userId: string, version: number): Promise<boolean>
  /** Frees the lease as soon as the holder is done (it also expires on its own). */
  releaseRepair(userId: string, version: number): Promise<void>
  signIn(email: string, password: string): Promise<SignInResult>
  /** Test hook: wait between sign-in polls while another login repairs. */
  sleep?(ms: number): Promise<void>
  setAuthPassword(userId: string, password: string): Promise<boolean>
}

function toHex(bytes: ArrayBuffer | Uint8Array): string {
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('')
}

function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2))
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16)
  return out
}

export function getPepper(): string | null {
  const pepper = Deno.env.get('OWNER_AUTH_PEPPER') || ''
  return pepper.length >= 32 ? pepper : null
}

// 64 hex characters: within Auth's password limits and never typed by anyone.
export async function deriveAuthPassword(pepper: string, userId: string, version: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  )
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(`owner-auth:v2:${userId}:${version}`)))
}

async function pbkdf2(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256,
  )
  return toHex(bits)
}

export async function hashPin(pin: string): Promise<HashRecord> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)))
  return { pin_hash: await pbkdf2(pin, salt, PBKDF2_ITERATIONS), salt: toHex(salt), iterations: PBKDF2_ITERATIONS }
}

/** Fail-closed shape check. Anything unexpected is not a credential. */
export function parseStoredPin(raw: unknown): StoredPin | null {
  if (!raw || typeof raw !== 'object') return null
  const row = raw as Record<string, unknown>
  const iterations = Number(row.iterations)
  const version = Number(row.version)
  if (typeof row.pin_hash !== 'string' || !/^[0-9a-f]{64}$/.test(row.pin_hash)) return null
  if (typeof row.salt !== 'string' || !/^[0-9a-f]{32}$/.test(row.salt)) return null
  if (!Number.isInteger(iterations) || iterations < MIN_ITERATIONS || iterations > MAX_ITERATIONS) return null
  if (!Number.isSafeInteger(version) || version < 1) return null
  return { pin_hash: row.pin_hash, salt: row.salt, iterations, version }
}

export async function verifyPin(pin: string, stored: StoredPin): Promise<boolean> {
  const actual = await pbkdf2(pin, fromHex(stored.salt), stored.iterations)
  if (actual.length !== stored.pin_hash.length) return false
  let diff = 0
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ stored.pin_hash.charCodeAt(i)
  return diff === 0
}

// A row that exists but fails validation is "unavailable", never "no row":
// falling back to the legacy path would turn corruption into a guessable account.
type Loaded = { kind: 'none' } | { kind: 'row'; row: StoredPin } | { kind: 'bad' }
async function load(b: Backend, userId: string): Promise<Loaded> {
  const raw = await b.getCredential(userId)
  if (raw === null || raw === undefined) return { kind: 'none' }
  const row = parseStoredPin(raw)
  return row ? { kind: 'row', row } : { kind: 'bad' }
}

export type Tokens = { access_token: string; refresh_token: string }
export type LoginOutcome =
  | { kind: 'ok'; tokens: Tokens }
  | { kind: 'invalid' }
  | { kind: 'unavailable'; reason: string }

const isCredentialRejection = (status: number) => status === 400 || status === 401

/**
 * Login with a PIN. Never returns a session that was minted against a credential
 * version that changed during the attempt: it re-reads the row after signing in and
 * loops (at most two passes) when the version moved.
 */
export async function loginOwner(
  b: Backend, args: { userId: string; email: string; pin: string; pepper: string | null },
): Promise<LoginOutcome> {
  const { userId, email, pin, pepper } = args
  try {
    for (let pass = 0; pass < 2; pass++) {
      const loaded = await load(b, userId)
      if (loaded.kind === 'bad') return { kind: 'unavailable', reason: 'corrupt_credential_row' }

      if (loaded.kind === 'row') {
        if (!pepper) return { kind: 'unavailable', reason: 'missing_pepper' }
        const { row } = loaded
        if (!(await verifyPin(pin, row))) return { kind: 'invalid' }
        const derived = await deriveAuthPassword(pepper, userId, row.version)
        let result = await b.signIn(email, derived)
        if (!result.ok && isCredentialRejection(result.status)) {
          // Heals interruption, pepper rotation and reset boundaries: the PIN matched.
          // The PUT revokes refresh tokens, so only the lease holder performs it. Others
          // wait for the holder and sign in with the repaired password.
          if (await b.acquireRepair(userId, row.version)) {
            try {
              if (!(await b.setAuthPassword(userId, derived))) return { kind: 'unavailable', reason: 'auth_repair_failed' }
              result = await b.signIn(email, derived)
            } finally {
              try { await b.releaseRepair(userId, row.version) } catch (error) { console.error('owner repair lease release failed (expires on its own):', error) }
            }
          } else {
            const wait = b.sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)))
            for (let i = 0; i < 6 && !result.ok; i++) {
              await wait(500)
              result = await b.signIn(email, derived)
            }
          }
        }
        if (!result.ok || !result.tokens) return { kind: 'unavailable', reason: `auth_signin_${result.status}` }
        const again = await load(b, userId)
        if (again.kind !== 'row' || again.row.version !== row.version) continue
        return { kind: 'ok', tokens: result.tokens }
      }

      // Legacy owner: the Auth password is the PIN.
      const legacy = await b.signIn(email, pin)
      if (!legacy.ok) {
        return isCredentialRejection(legacy.status)
          ? { kind: 'invalid' }
          : { kind: 'unavailable', reason: `auth_signin_${legacy.status}` }
      }
      if (!legacy.tokens) return { kind: 'unavailable', reason: 'auth_no_tokens' }
      if (!pepper) return { kind: 'ok', tokens: legacy.tokens }

      const version = await b.createCredential(userId, await hashPin(pin))
      if (version === null) continue // someone else created or reset the row: discard this session
      // From here on a row exists, so any failure is a 503 that the next login heals.
      const derived = await deriveAuthPassword(pepper, userId, version)
      if (!(await b.setAuthPassword(userId, derived))) return { kind: 'unavailable', reason: 'migration_password_failed' }
      const fresh = await b.signIn(email, derived)
      if (!fresh.ok || !fresh.tokens) return { kind: 'unavailable', reason: 'migration_signin_failed' }
      const again = await load(b, userId)
      if (again.kind !== 'row' || again.row.version !== version) continue
      return { kind: 'ok', tokens: fresh.tokens }
    }
    return { kind: 'unavailable', reason: 'credential_changed_during_login' }
  } catch (error) {
    return { kind: 'unavailable', reason: `backend_error:${error instanceof Error ? error.message : 'unknown'}` }
  }
}

async function putWithRetry(b: Backend, userId: string, password: string): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try { if (await b.setAuthPassword(userId, password)) return true } catch (error) {
      console.error('owner Auth password sync failed:', error)
    }
  }
  return false
}

async function revokeAfterChange(b: Backend, userId: string, pepper: string, version: number): Promise<ChangeOutcome> {
  const sessionsRevoked = await putWithRetry(b, userId, await deriveAuthPassword(pepper, userId, version))
  return { kind: 'ok', version, sessionsRevoked }
}

export type ChangeOutcome =
  | { kind: 'ok'; version: number | null; sessionsRevoked: boolean }
  | { kind: 'legacy_no_pepper' } // verified current PIN, no pepper configured: caller keeps the pre-M5 behavior
  | { kind: 'invalid_current' }
  | { kind: 'conflict' }
  | { kind: 'unavailable'; reason: string }

/**
 * First-login PIN change. The hash change and must_change_pin = false commit
 * atomically (one RPC), so a retry can never strand the gate. Then the Auth password
 * is set to D_new (best-effort): an Auth admin password change revokes the user's
 * refresh tokens, so every session ends and the owner logs in once with the new PIN.
 * If that PUT fails the PIN change still stands and the next login repairs the password
 * (that repair PUT revokes the old sessions too).
 */
export async function changeOwnerPin(
  b: Backend, args: { userId: string; email: string; currentPin: string; newPin: string; pepper: string | null },
): Promise<ChangeOutcome> {
  const { userId, email, currentPin, newPin, pepper } = args
  try {
    const loaded = await load(b, userId)
    if (loaded.kind === 'bad') return { kind: 'unavailable', reason: 'corrupt_credential_row' }
    if (loaded.kind === 'row') {
      if (!pepper) return { kind: 'unavailable', reason: 'missing_pepper' }
      if (!(await verifyPin(currentPin, loaded.row))) return { kind: 'invalid_current' }
      const version = await b.changeCredential(userId, loaded.row.version, await hashPin(newPin))
      return version === null ? { kind: 'conflict' } : await revokeAfterChange(b, userId, pepper, version)
    }
    // Legacy owner without a row: the current PIN is the Auth password.
    const check = await b.signIn(email, currentPin)
    if (!check.ok) {
      return isCredentialRejection(check.status)
        ? { kind: 'invalid_current' }
        : { kind: 'unavailable', reason: `auth_signin_${check.status}` }
    }
    // The email must belong to the caller: a PIN that opens another account proves nothing.
    if (check.userId !== undefined && check.userId !== userId) return { kind: 'invalid_current' }
    if (!pepper) return { kind: 'legacy_no_pepper' }
    const version = await b.changeCredential(userId, null, await hashPin(newPin))
    return version === null ? { kind: 'conflict' } : await revokeAfterChange(b, userId, pepper, version)
  } catch (error) {
    return { kind: 'unavailable', reason: `backend_error:${error instanceof Error ? error.message : 'unknown'}` }
  }
}

export type ResetOutcome =
  | { kind: 'ok'; version: number; authSynced: boolean }
  | { kind: 'unavailable'; reason: string }

/**
 * Manager reset. The credential commit is the success boundary. The Auth password
 * PUT is best-effort: a failure never hides the temporary PIN, because login heals it.
 */
export async function resetOwnerPin(
  b: Backend, args: { userId: string; tempPin: string; pepper: string | null },
): Promise<ResetOutcome> {
  const { userId, tempPin, pepper } = args
  try {
    if (!pepper) {
      // A pepper-less reset of an owner with a row would leave the hash stale.
      const loaded = await load(b, userId)
      if (loaded.kind !== 'none') return { kind: 'unavailable', reason: loaded.kind === 'bad' ? 'corrupt_credential_row' : 'missing_pepper' }
      return { kind: 'unavailable', reason: 'no_pepper_use_legacy' }
    }
    const version = await b.resetCredential(userId, await hashPin(tempPin))
    // The PUT also revokes the owner's refresh tokens. Retried once; if it still fails the
    // reset stands and the owner's first login repairs it (that repair revokes them too).
    const authSynced = await putWithRetry(b, userId, await deriveAuthPassword(pepper, userId, version))
    return { kind: 'ok', version, authSynced }
  } catch (error) {
    return { kind: 'unavailable', reason: `backend_error:${error instanceof Error ? error.message : 'unknown'}` }
  }
}

function serviceHeaders(serviceRoleKey: string): Record<string, string> {
  return { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' }
}

/**
 * Production backend: plain PostgREST and Auth calls (no supabase-js in the bundle).
 *
 * clientUserAgent: الـuser-agent بتاع الجهاز اللي بيسجّل الدخول. الدالة بتشتغل على
 * السيرفر، فـGoTrue بيشوف Deno لو ما اتبعتش، وكل الجلسات تبقى من غير جهاز معروف
 * وقسم «الأجهزة» ما يقدرش يقول مين داخل من فين. بنبعته عشان الجلسة تتسجل بالجهاز
 * الحقيقي (auth.sessions.user_agent) من غير جدول زيادة ولا تتبع إضافي.
 */
export function fetchBackend(
  supabaseUrl: string,
  serviceRoleKey: string,
  publishableKey: string,
  auditActor?: { id: string; name?: string | null },
  clientUserAgent?: string | null,
): Backend {
  // كل طلب بمفتاح الخدمة بيحمّل مين اللي طلبه، عشان السجل الأمني مايسجلش «النظام»
  // وهو مش النظام. لو الفاعل مش معروف، مش بنبعت هيدر ونبني على JWT لو موجود.
  const actorHeaders: Record<string, string> = {}
  if (auditActor?.id) {
    actorHeaders['x-manzil-actor-id'] = auditActor.id
    const actorName = (auditActor.name || '').trim().slice(0, 120)
    if (actorName) {
      // ASCII-safe: الأسماء العربية بتكسر الهيدر الخام.
      const bytes = new TextEncoder().encode(actorName)
      let binary = ''
      for (const byte of bytes) binary += String.fromCharCode(byte)
      actorHeaders['x-manzil-actor-name-b64'] = btoa(binary)
    }
  }
  const writeHeaders = { ...serviceHeaders(serviceRoleKey), ...actorHeaders }
  const rpc = async (name: string, body: Record<string, unknown>): Promise<unknown> => {
    const response = await fetch(`${supabaseUrl}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: writeHeaders, body: JSON.stringify(body),
    })
    if (!response.ok) throw new Error(`${name} failed: ${response.status}`)
    return await response.json()
  }
  const hashArgs = (userId: string, h: HashRecord) => ({
    p_user_id: userId, p_pin_hash: h.pin_hash, p_salt: h.salt, p_iterations: h.iterations,
  })
  const versionOf = (value: unknown): number | null => {
    if (value === null || value === undefined) return null
    const n = Number(value)
    if (!Number.isSafeInteger(n) || n < 1) throw new Error('invalid_version_returned')
    return n
  }
  return {
    getCredential: userId => rpc('owner_pin_credential_get', { p_user_id: userId }),
    createCredential: async (userId, h) => versionOf(await rpc('owner_pin_credential_create', hashArgs(userId, h))),
    resetCredential: async (userId, h) => {
      const v = versionOf(await rpc('owner_pin_credential_reset', hashArgs(userId, h)))
      if (v === null) throw new Error('reset_returned_no_version')
      return v
    },
    changeCredential: async (userId, expected, h) =>
      versionOf(await rpc('owner_pin_credential_change', { ...hashArgs(userId, h), p_expected_version: expected })),
    acquireRepair: async (userId, version) =>
      (await rpc('owner_pin_repair_acquire', { p_user_id: userId, p_version: version })) === true,
    releaseRepair: async (userId, version) => { await rpc('owner_pin_repair_release', { p_user_id: userId, p_version: version }) },
    signIn: async (email, password) => {
      const headers: Record<string, string> = { apikey: publishableKey, 'Content-Type': 'application/json' }
      const userAgent = String(clientUserAgent || '').trim().slice(0, 512)
      if (userAgent) headers['user-agent'] = userAgent
      const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
        method: 'POST', headers,
        body: JSON.stringify({ email, password }),
      })
      let body: Record<string, unknown> | null = null
      try { body = await response.json() } catch { body = null }
      const access = body?.access_token
      const refresh = body?.refresh_token
      const tokens = response.ok && typeof access === 'string' && typeof refresh === 'string' && access && refresh
        ? { access_token: access, refresh_token: refresh } : undefined
      const user = body?.user as Record<string, unknown> | undefined
      return { ok: response.ok && !!tokens, status: response.status, tokens, userId: typeof user?.id === 'string' ? user.id : undefined }
    },
    setAuthPassword: async (userId, password) => {
      const response = await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
        method: 'PUT', headers: serviceHeaders(serviceRoleKey), body: JSON.stringify({ password }),
      })
      return response.ok
    },
  }
}
