import { assert, assertEquals, assertNotEquals } from 'jsr:@std/assert@1'
import { deriveAuthPassword, getPepper, hashPin, verifyPin } from './owner-credentials.ts'

Deno.test('PIN hash verifies the right PIN and rejects others', async () => {
  const hashed = await hashPin('123456')
  const stored = { ...hashed, version: 1 }
  assert(await verifyPin('123456', stored))
  assertEquals(await verifyPin('123457', stored), false)
  assertEquals(await verifyPin('12345678', stored), false)
})

Deno.test('the same PIN hashes differently each time (random salt)', async () => {
  const a = await hashPin('123456')
  const b = await hashPin('123456')
  assertNotEquals(a.salt, b.salt)
  assertNotEquals(a.pin_hash, b.pin_hash)
})

Deno.test('derived Auth password is stable, per user and per pepper, 64 hex', async () => {
  const pepper = 'p'.repeat(40)
  const a = await deriveAuthPassword(pepper, 'user-a', 1)
  assertEquals(a, await deriveAuthPassword(pepper, 'user-a', 1))
  assertNotEquals(a, await deriveAuthPassword(pepper, 'user-a', 2))
  assertNotEquals(a, await deriveAuthPassword(pepper, 'user-b', 1))
  assertNotEquals(a, await deriveAuthPassword('q'.repeat(40), 'user-a', 1))
  assert(/^[0-9a-f]{64}$/.test(a))
})

Deno.test('a short or missing pepper is treated as missing', () => {
  const previous = Deno.env.get('OWNER_AUTH_PEPPER')
  try {
    Deno.env.delete('OWNER_AUTH_PEPPER')
    assertEquals(getPepper(), null)
    Deno.env.set('OWNER_AUTH_PEPPER', 'short')
    assertEquals(getPepper(), null)
    Deno.env.set('OWNER_AUTH_PEPPER', 'x'.repeat(32))
    assertEquals(getPepper(), 'x'.repeat(32))
  } finally {
    if (previous === undefined) Deno.env.delete('OWNER_AUTH_PEPPER')
    else Deno.env.set('OWNER_AUTH_PEPPER', previous)
  }
})

// ---- Flow tests against an in-memory backend with injectable interleavings ----
import {
  changeOwnerPin, deriveAuthPassword as derive, hashPin as hash, loginOwner, parseStoredPin,
  resetOwnerPin, type Backend, type HashRecord,
} from './owner-credentials.ts'

const PEPPER = 'p'.repeat(40)
const UID = '00000000-0000-0000-0000-000000000001'
const EMAIL = 'x@phone-login.manzil.invalid'

type Hooks = Partial<Record<string, (n: number) => Promise<void> | void>>
function fake(init: { authPassword: string; row?: (HashRecord & { version: number }) | null; mustChange?: boolean }) {
  const st = {
    authPassword: init.authPassword,
    row: init.row ?? null as (HashRecord & { version: number }) | null,
    mustChange: init.mustChange ?? false,
    calls: {} as Record<string, number>,
    failures: new Set<string>(),
    hooks: {} as Hooks,
    sessions: 0,
    gen: 0,
    lease: null as number | null,
    puts: 0,
  }
  const enter = async (name: string) => {
    st.calls[name] = (st.calls[name] ?? 0) + 1
    await st.hooks[`before:${name}`]?.(st.calls[name])
    if (st.failures.has(name)) throw new Error(`${name}_failed`)
  }
  const leave = async (name: string) => { await st.hooks[`after:${name}`]?.(st.calls[name]) }
  const b: Backend = {
    async getCredential() { await enter('get'); const r = st.row ? { ...st.row } : null; await leave('get'); return r },
    async createCredential(_u, h) {
      await enter('create')
      if (st.row) return null
      st.row = { ...h, version: 1 }; await leave('create'); return 1
    },
    async resetCredential(_u, h) {
      await enter('reset')
      st.row = { ...h, version: (st.row?.version ?? 0) + 1 }; st.mustChange = true
      await leave('reset'); return st.row.version
    },
    async changeCredential(_u, expected, h) {
      await enter('change')
      if (expected === null ? st.row !== null : st.row?.version !== expected) return null
      st.row = { ...h, version: (st.row?.version ?? 0) + 1 }; st.mustChange = false
      await leave('change'); return st.row.version
    },
    async acquireRepair(_u, version) {
      await enter('acquire')
      const won = st.row?.version === version && st.lease === null
      if (won) st.lease = version
      await leave('acquire'); return won
    },
    async releaseRepair() { await enter('release'); st.lease = null },
    async sleep() { await Promise.resolve() },
    async signIn(_e, password) {
      await enter('signin')
      if (password === st.authPassword) {
        st.sessions++
        const out = { ok: true, status: 200, tokens: { access_token: `a${st.sessions}`, refresh_token: `g${st.gen}-r${st.sessions}` } }
        await leave('signin'); return out
      }
      return { ok: false, status: 400 }
    },
    async setAuthPassword(_u, password) {
      await enter('setpw'); st.authPassword = password; st.gen++; st.puts++; await leave('setpw'); return !st.failures.has('setpw_soft')
    },
  }
  return { st, b }
}
const login = (b: Backend, pin: string, pepper: string | null = PEPPER) => loginOwner(b, { userId: UID, email: EMAIL, pin, pepper })
async function migrated(pin: string, version = 1) {
  const h = await hash(pin)
  return fake({ authPassword: await derive(PEPPER, UID, version), row: { ...h, version } })
}

Deno.test('parseStoredPin fails closed on out-of-bounds values', async () => {
  const good = { ...(await hash('123456')), version: 1 }
  assert(parseStoredPin(good))
  for (const bad of [
    { ...good, iterations: 1 }, { ...good, iterations: 10_000_000 }, { ...good, iterations: 1.5 },
    { ...good, version: 0 }, { ...good, version: -3 }, { ...good, version: 'x' },
    { ...good, pin_hash: 'zz' }, { ...good, salt: 'abc' }, { ...good, pin_hash: good.pin_hash.toUpperCase() },
    null, 'row', {},
  ]) assertEquals(parseStoredPin(bad), null)
})

Deno.test('login: migrated owner signs in with the versioned derived password', async () => {
  const { b } = await migrated('123456')
  const r = await login(b, '123456')
  assertEquals(r.kind, 'ok')
  assertEquals((await login(b, '654321')).kind, 'invalid')
})

Deno.test('login: corrupt row or out-of-bounds iterations fail closed with no sign-in', async () => {
  for (const patch of [{ iterations: 2_000_000_000 }, { iterations: 5 }, { pin_hash: 'bad' }, { version: 0 }]) {
    const f = await migrated('123456')
    f.st.row = { ...f.st.row!, ...patch }
    const r = await login(f.b, '123456')
    assertEquals(r.kind, 'unavailable')
    assertEquals(f.st.calls.signin ?? 0, 0)
  }
})

Deno.test('login: missing pepper with a stored row fails closed', async () => {
  const { st, b } = await migrated('123456')
  assertEquals((await login(b, '123456', null)).kind, 'unavailable')
  assertEquals(st.calls.signin ?? 0, 0)
})

Deno.test('login: Auth password out of sync (interrupted reset) is repaired after the PIN matches', async () => {
  const f = await migrated('123456')
  f.st.authPassword = 'something-stale'
  assertEquals((await login(f.b, '123456')).kind, 'ok')
  assertEquals(f.st.authPassword, await derive(PEPPER, UID, 1))
})

Deno.test('stale old-PIN login racing a reset never returns a session', async () => {
  const f = await migrated('111111')
  // The reset commits between the old-PIN login minting its session and its re-read.
  f.st.hooks['after:signin'] = async n => {
    if (n === 1) { await resetOwnerPin(f.b, { userId: UID, tempPin: '99999999', pepper: PEPPER }) }
  }
  const r = await login(f.b, '111111')
  assert(r.kind !== 'ok', 'old PIN must not obtain a session after the reset')
  assertEquals(r.kind, 'invalid')
  f.st.hooks = {}
  assertEquals((await login(f.b, '99999999')).kind, 'ok')
})

Deno.test('legacy migration loser against a reset discards its session', async () => {
  const f = fake({ authPassword: '123456' })
  f.st.hooks['before:create'] = async () => { await resetOwnerPin(f.b, { userId: UID, tempPin: '99999999', pepper: PEPPER }) }
  const r = await login(f.b, '123456')
  assert(r.kind !== 'ok')
  assertEquals(f.st.row?.version, 1)
  f.st.hooks = {}
  assertEquals((await login(f.b, '99999999')).kind, 'ok')
})

Deno.test('legacy owner migrates: row created, Auth password moves to derived, fresh session returned', async () => {
  const f = fake({ authPassword: '123456' })
  const r = await login(f.b, '123456')
  assertEquals(r.kind, 'ok')
  assertEquals(f.st.row?.version, 1)
  assertEquals(f.st.authPassword, await derive(PEPPER, UID, 1))
  assertEquals((await login(f.b, '123456')).kind, 'ok')
})

Deno.test('legacy owner without a pepper keeps the old behavior', async () => {
  const f = fake({ authPassword: '123456' })
  assertEquals((await login(f.b, '123456', null)).kind, 'ok')
  assertEquals(f.st.row, null)
})

Deno.test('legacy migration: failure after the row exists returns unavailable, next login heals', async () => {
  const f = fake({ authPassword: '123456' })
  f.st.failures.add('setpw')
  assertEquals((await login(f.b, '123456')).kind, 'unavailable')
  f.st.failures.clear()
  assertEquals((await login(f.b, '123456')).kind, 'ok')
})

Deno.test('change: atomic hash + gate; a stale change loses with conflict and the gate stays closed', async () => {
  const f = await migrated('99999999')
  f.st.mustChange = true
  // A manager reset lands between the change reading the row and committing.
  f.st.hooks['before:change'] = async () => { f.st.hooks = {}; await resetOwnerPin(f.b, { userId: UID, tempPin: '88888888', pepper: PEPPER }) }
  const r = await changeOwnerPin(f.b, { userId: UID, email: EMAIL, currentPin: '99999999', newPin: '123456', pepper: PEPPER })
  assertEquals(r.kind, 'conflict')
  assertEquals(f.st.mustChange, true)
  assertEquals((await login(f.b, '88888888')).kind, 'ok')
  assertEquals((await login(f.b, '123456')).kind, 'invalid')
})

Deno.test('change: success commits hash and gate together, revokes sessions, and login works with the new PIN', async () => {
  const f = await migrated('99999999')
  f.st.mustChange = true
  const r = await changeOwnerPin(f.b, { userId: UID, email: EMAIL, currentPin: '99999999', newPin: '123456', pepper: PEPPER })
  assertEquals(r.kind, 'ok')
  assertEquals(f.st.mustChange, false)
  assertEquals(f.st.row?.version, 2)
  assertEquals(r.kind === 'ok' && r.sessionsRevoked, true)
  assertEquals(f.st.authPassword, await derive(PEPPER, UID, 2)) // Auth password moved to D_2
  assertEquals(f.st.puts, 1)
  assertEquals(f.st.gen, 1) // a PUT revokes every older session
  assertEquals((await login(f.b, '123456')).kind, 'ok') // fresh login needs no repair
  assertEquals(f.st.puts, 1)
  assertEquals((await login(f.b, '99999999')).kind, 'invalid')
})

Deno.test('change: wrong current PIN, corrupt row and missing pepper change nothing', async () => {
  const f = await migrated('99999999'); f.st.mustChange = true
  assertEquals((await changeOwnerPin(f.b, { userId: UID, email: EMAIL, currentPin: '00000000', newPin: '123456', pepper: PEPPER })).kind, 'invalid_current')
  assertEquals((await changeOwnerPin(f.b, { userId: UID, email: EMAIL, currentPin: '99999999', newPin: '123456', pepper: null })).kind, 'unavailable')
  f.st.row = { ...f.st.row!, iterations: 1 }
  assertEquals((await changeOwnerPin(f.b, { userId: UID, email: EMAIL, currentPin: '99999999', newPin: '123456', pepper: PEPPER })).kind, 'unavailable')
  assertEquals(f.st.mustChange, true)
})

Deno.test('change: a database failure leaves the gate closed and a retry works', async () => {
  const f = await migrated('99999999'); f.st.mustChange = true
  f.st.failures.add('change')
  assertEquals((await changeOwnerPin(f.b, { userId: UID, email: EMAIL, currentPin: '99999999', newPin: '123456', pepper: PEPPER })).kind, 'unavailable')
  assertEquals(f.st.mustChange, true)
  f.st.failures.clear()
  assertEquals((await changeOwnerPin(f.b, { userId: UID, email: EMAIL, currentPin: '99999999', newPin: '123456', pepper: PEPPER })).kind, 'ok')
  assertEquals(f.st.mustChange, false)
})

Deno.test('legacy owner change: verified through Auth, then a row is created atomically with the gate', async () => {
  const f = fake({ authPassword: '99999999', mustChange: true })
  assertEquals((await changeOwnerPin(f.b, { userId: UID, email: EMAIL, currentPin: '00000000', newPin: '123456', pepper: PEPPER })).kind, 'invalid_current')
  assertEquals((await changeOwnerPin(f.b, { userId: UID, email: EMAIL, currentPin: '99999999', newPin: '123456', pepper: null })).kind, 'legacy_no_pepper')
  assertEquals(f.st.row, null)
  assertEquals((await changeOwnerPin(f.b, { userId: UID, email: EMAIL, currentPin: '99999999', newPin: '123456', pepper: PEPPER })).kind, 'ok')
  assertEquals(f.st.mustChange, false)
})

Deno.test('reset: Auth password sync failure still returns ok and login heals it', async () => {
  const f = await migrated('111111')
  f.st.failures.add('setpw')
  const r = await resetOwnerPin(f.b, { userId: UID, tempPin: '99999999', pepper: PEPPER })
  assertEquals(r.kind, 'ok')
  assertEquals(r.kind === 'ok' && r.authSynced, false)
  assertEquals(f.st.mustChange, true)
  f.st.failures.clear()
  assertEquals((await login(f.b, '99999999')).kind, 'ok')
})

Deno.test('reset: database failure is unavailable and changes nothing; pepper-less reset of an owner with a row is refused', async () => {
  const f = await migrated('111111')
  f.st.failures.add('reset')
  assertEquals((await resetOwnerPin(f.b, { userId: UID, tempPin: '99999999', pepper: PEPPER })).kind, 'unavailable')
  assertEquals(f.st.row?.version, 1)
  f.st.failures.clear()
  assertEquals((await resetOwnerPin(f.b, { userId: UID, tempPin: '99999999', pepper: null })).kind, 'unavailable')
  assertEquals(f.st.row?.version, 1)
})

Deno.test('two concurrent healing logins: one repair PUT, neither session is revoked', async () => {
  const f = await migrated('123456')
  f.st.authPassword = 'stale-after-interrupted-reset'
  const gate = Promise.withResolvers<void>()
  // Hold the lease holder at its PUT until the second login has tried to acquire.
  f.st.hooks['before:setpw'] = async () => { await gate.promise }
  f.st.hooks['after:acquire'] = (n) => { if (n === 2) gate.resolve() }
  const [a, b] = await Promise.all([login(f.b, '123456'), login(f.b, '123456')])
  assertEquals(a.kind, 'ok'); assertEquals(b.kind, 'ok')
  assertEquals(f.st.puts, 1)
  for (const r of [a, b]) {
    const gen = Number((r.kind === 'ok' ? r.tokens.refresh_token : 'g-1').match(/^g(\d+)-/)![1])
    assertEquals(gen, f.st.gen, 'a later PUT must not have revoked this session')
  }
})

Deno.test('an expired or lost lease holder: a waiting login that never succeeds returns unavailable', async () => {
  const f = await migrated('123456')
  f.st.authPassword = 'stale'
  f.st.lease = 1 // another login holds the lease and never finishes
  assertEquals((await login(f.b, '123456')).kind, 'unavailable')
  assertEquals(f.st.puts, 0)
})

Deno.test('the lease is released after repair, so a later repair is not blocked', async () => {
  const f = await migrated('123456')
  f.st.authPassword = 'stale-1'
  assertEquals((await login(f.b, '123456')).kind, 'ok')
  assertEquals(f.st.lease, null)
  f.st.authPassword = 'stale-2'
  assertEquals((await login(f.b, '123456')).kind, 'ok')
  assertEquals(f.st.puts, 2)
})

Deno.test('the lease is released even when the repair PUT fails', async () => {
  const f = await migrated('123456')
  f.st.authPassword = 'stale'
  f.st.failures.add('setpw')
  assertEquals((await login(f.b, '123456')).kind, 'unavailable')
  assertEquals(f.st.lease, null)
})

Deno.test('change: Auth PUT failure keeps the PIN change; login heals and revokes then', async () => {
  const f = await migrated('99999999'); f.st.mustChange = true
  f.st.failures.add('setpw')
  const r = await changeOwnerPin(f.b, { userId: UID, email: EMAIL, currentPin: '99999999', newPin: '123456', pepper: PEPPER })
  assertEquals(r.kind, 'ok')
  assertEquals(r.kind === 'ok' && r.sessionsRevoked, false)
  assertEquals(f.st.mustChange, false)
  f.st.failures.clear()
  assertEquals((await login(f.b, '123456')).kind, 'ok')
  assertEquals(f.st.authPassword, await derive(PEPPER, UID, 2))
  assertEquals(f.st.gen, 1)
})

Deno.test('reset: a transient PUT failure is retried once and revokes sessions', async () => {
  const f = await migrated('111111')
  f.st.hooks['before:setpw'] = n => { if (n === 1) throw new Error('transient') }
  const r = await resetOwnerPin(f.b, { userId: UID, tempPin: '99999999', pepper: PEPPER })
  assertEquals(r.kind === 'ok' && r.authSynced, true)
  assertEquals(f.st.gen, 1)
  assertEquals(f.st.calls.setpw, 2)
})

Deno.test('legacy owner change also ends sessions once the row exists', async () => {
  const f = fake({ authPassword: '99999999', mustChange: true })
  const r = await changeOwnerPin(f.b, { userId: UID, email: EMAIL, currentPin: '99999999', newPin: '123456', pepper: PEPPER })
  assertEquals(r.kind === 'ok' && r.sessionsRevoked, true)
  assertEquals(f.st.authPassword, await derive(PEPPER, UID, 1))
})
