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
  const a = await deriveAuthPassword(pepper, 'user-a')
  assertEquals(a, await deriveAuthPassword(pepper, 'user-a'))
  assertNotEquals(a, await deriveAuthPassword(pepper, 'user-b'))
  assertNotEquals(a, await deriveAuthPassword('q'.repeat(40), 'user-a'))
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
