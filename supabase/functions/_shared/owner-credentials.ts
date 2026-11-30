// Server-side owner PIN credentials (audit M5). See the migration
// 20261201040000_owner_pin_credentials.sql for the state model:
// a stored hash row means the PIN is verified here, and the owner's Auth
// password is a server-derived secret nobody types. Owners without a row still
// use the legacy behavior (Auth password = PIN).

export const PBKDF2_ITERATIONS = 150000
const encoder = new TextEncoder()

export type StoredPin = { pin_hash: string; salt: string; iterations: number; version: number }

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
export async function deriveAuthPassword(pepper: string, userId: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw', encoder.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  )
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(`owner-auth:v1:${userId}`)))
}

async function pbkdf2(pin: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', encoder.encode(pin), 'PBKDF2', false, ['deriveBits'])
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256,
  )
  return toHex(bits)
}

export async function hashPin(pin: string): Promise<{ pin_hash: string; salt: string; iterations: number }> {
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)))
  return { pin_hash: await pbkdf2(pin, salt, PBKDF2_ITERATIONS), salt: toHex(salt), iterations: PBKDF2_ITERATIONS }
}

export async function verifyPin(pin: string, stored: StoredPin): Promise<boolean> {
  const actual = await pbkdf2(pin, fromHex(stored.salt), stored.iterations)
  if (actual.length !== stored.pin_hash.length) return false
  let diff = 0
  for (let i = 0; i < actual.length; i++) diff |= actual.charCodeAt(i) ^ stored.pin_hash.charCodeAt(i)
  return diff === 0
}

function serviceHeaders(serviceRoleKey: string): Record<string, string> {
  return { apikey: serviceRoleKey, Authorization: `Bearer ${serviceRoleKey}`, 'Content-Type': 'application/json' }
}

export async function getStoredPin(
  supabaseUrl: string, serviceRoleKey: string, userId: string,
): Promise<StoredPin | null> {
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/owner_pin_credential_get`, {
    method: 'POST', headers: serviceHeaders(serviceRoleKey), body: JSON.stringify({ p_user_id: userId }),
  })
  if (!response.ok) throw new Error(`owner_pin_credential_get failed: ${response.status}`)
  const body: unknown = await response.json()
  if (!body || typeof body !== 'object') return null
  const row = body as Record<string, unknown>
  if (typeof row.pin_hash !== 'string' || typeof row.salt !== 'string') return null
  return {
    pin_hash: row.pin_hash, salt: row.salt,
    iterations: Number(row.iterations), version: Number(row.version),
  }
}

export async function putStoredPin(
  supabaseUrl: string, serviceRoleKey: string, userId: string, pin: string,
  mode: 'create' | 'cas' | 'force', expectedVersion?: number,
): Promise<boolean> {
  const hashed = await hashPin(pin)
  const response = await fetch(`${supabaseUrl}/rest/v1/rpc/owner_pin_credential_put`, {
    method: 'POST', headers: serviceHeaders(serviceRoleKey),
    body: JSON.stringify({
      p_user_id: userId, p_pin_hash: hashed.pin_hash, p_salt: hashed.salt,
      p_iterations: hashed.iterations, p_mode: mode, p_expected_version: expectedVersion ?? null,
    }),
  })
  if (!response.ok) throw new Error(`owner_pin_credential_put failed: ${response.status}`)
  return (await response.json()) === true
}

// Sets the Auth password through the Auth admin API. Idempotent for the derived
// password, so it is safe to repeat after any interruption.
export async function setAuthPassword(
  supabaseUrl: string, serviceRoleKey: string, userId: string, password: string,
): Promise<boolean> {
  const response = await fetch(`${supabaseUrl}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    method: 'PUT', headers: serviceHeaders(serviceRoleKey), body: JSON.stringify({ password }),
  })
  return response.ok
}
