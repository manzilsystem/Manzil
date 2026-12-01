import { assert, assertEquals, assertRejects } from 'jsr:@std/assert@1'
import { fetchBackend } from './owner-credentials.ts'

type Call = { url: string; method: string; headers: Record<string, string>; body: unknown }
function stub(handler: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = []
  const original = globalThis.fetch
  globalThis.fetch = (async (input: Request | URL | string, init?: RequestInit) => {
    const headers: Record<string, string> = {}
    new Headers(init?.headers).forEach((v, k) => { headers[k] = v })
    const call: Call = {
      url: String(input), method: init?.method ?? 'GET', headers,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
    }
    calls.push(call)
    return await handler(call)
  }) as typeof fetch
  return { calls, restore: () => { globalThis.fetch = original } }
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const backend = () => fetchBackend('https://x.supabase.co', 'SERVICE', 'PUBLISHABLE')
const hash = { pin_hash: 'a'.repeat(64), salt: 'b'.repeat(32), iterations: 150000 }
const UID = '00000000-0000-0000-0000-000000000001'

Deno.test('RPC calls hit /rest/v1/rpc/<name> with service-role headers and the right argument names', async () => {
  const s = stub(() => json(1))
  try {
    const b = backend()
    await b.createCredential(UID, hash)
    await b.resetCredential(UID, hash)
    await b.changeCredential(UID, 4, hash)
    await b.changeCredential(UID, null, hash)
    await b.getCredential(UID)
    await b.acquireRepair(UID, 7)
    await b.releaseRepair(UID, 7)
    assertEquals(s.calls.map(c => c.url.replace('https://x.supabase.co/rest/v1/rpc/', '')), [
      'owner_pin_credential_create', 'owner_pin_credential_reset', 'owner_pin_credential_change',
      'owner_pin_credential_change', 'owner_pin_credential_get', 'owner_pin_repair_acquire', 'owner_pin_repair_release',
    ])
    for (const c of s.calls) {
      assertEquals(c.method, 'POST')
      assertEquals(c.headers.apikey, 'SERVICE')
      assertEquals(c.headers.authorization, 'Bearer SERVICE')
    }
    assertEquals(s.calls[0].body, { p_user_id: UID, p_pin_hash: hash.pin_hash, p_salt: hash.salt, p_iterations: 150000 })
    assertEquals(s.calls[2].body, { p_user_id: UID, p_pin_hash: hash.pin_hash, p_salt: hash.salt, p_iterations: 150000, p_expected_version: 4 })
    assertEquals((s.calls[3].body as Record<string, unknown>).p_expected_version, null)
    assertEquals(s.calls[4].body, { p_user_id: UID })
    assertEquals(s.calls[5].body, { p_user_id: UID, p_version: 7 })
  } finally { s.restore() }
})

Deno.test('version mapping: numbers and numeric strings map, null means lost, garbage throws', async () => {
  let reply: unknown = 3
  const s = stub(() => json(reply))
  try {
    const b = backend()
    assertEquals(await b.createCredential(UID, hash), 3)
    reply = '5'; assertEquals(await b.changeCredential(UID, 4, hash), 5)
    reply = null; assertEquals(await b.createCredential(UID, hash), null)
    assertEquals(await b.changeCredential(UID, 4, hash), null)
    for (const bad of [0, -1, 'x', 1.5, {}]) {
      reply = bad
      await assertRejects(() => b.createCredential(UID, hash))
    }
    reply = null
    await assertRejects(() => b.resetCredential(UID, hash), Error, 'reset_returned_no_version')
  } finally { s.restore() }
})

Deno.test('non-2xx RPC responses throw (never read as "no row" or "lost")', async () => {
  const s = stub(() => json({ message: 'boom' }, 500))
  try {
    const b = backend()
    await assertRejects(() => b.getCredential(UID))
    await assertRejects(() => b.createCredential(UID, hash))
    await assertRejects(() => b.resetCredential(UID, hash))
    await assertRejects(() => b.changeCredential(UID, 1, hash))
    await assertRejects(() => b.acquireRepair(UID, 1))
    await assertRejects(() => b.releaseRepair(UID, 1))
  } finally { s.restore() }
})

Deno.test('getCredential passes the raw jsonb through (validation happens in the core)', async () => {
  const row = { pin_hash: 'zz', salt: 's', iterations: 1, version: 0 }
  const s = stub(() => json(row))
  try { assertEquals(await backend().getCredential(UID), row) } finally { s.restore() }
  const n = stub(() => json(null))
  try { assertEquals(await backend().getCredential(UID), null) } finally { n.restore() }
})

Deno.test('acquireRepair is true only for a literal true', async () => {
  for (const [reply, want] of [[true, true], [false, false], [null, false], ['true', false], [1, false]] as const) {
    const s = stub(() => json(reply))
    try { assertEquals(await backend().acquireRepair(UID, 1), want) } finally { s.restore() }
  }
})

Deno.test('signIn posts the password grant with the publishable key and parses tokens and user id', async () => {
  const s = stub(() => json({ access_token: 'a', refresh_token: 'r', user: { id: UID } }))
  try {
    const r = await backend().signIn('e@x', 'pw')
    assertEquals(r, { ok: true, status: 200, tokens: { access_token: 'a', refresh_token: 'r' }, userId: UID })
    assertEquals(s.calls[0].url, 'https://x.supabase.co/auth/v1/token?grant_type=password')
    assertEquals(s.calls[0].headers.apikey, 'PUBLISHABLE')
    assert(!('authorization' in s.calls[0].headers), 'the service key must never be sent to the token endpoint')
    assertEquals(s.calls[0].body, { email: 'e@x', password: 'pw' })
  } finally { s.restore() }
})

Deno.test('signIn: rejections keep their status, a 200 without tokens is not ok, bad JSON does not throw', async () => {
  let res = json({ error: 'invalid_grant' }, 400)
  const s = stub(() => res.clone())
  try {
    assertEquals((await backend().signIn('e', 'p')).ok, false)
    assertEquals((await backend().signIn('e', 'p')).status, 400)
    res = json({ access_token: 'a' }, 200)
    const partial = await backend().signIn('e', 'p')
    assertEquals(partial.ok, false); assertEquals(partial.tokens, undefined)
    res = new Response('<html>', { status: 502 })
    const html = await backend().signIn('e', 'p')
    assertEquals(html.ok, false); assertEquals(html.status, 502)
  } finally { s.restore() }
})

Deno.test('setAuthPassword PUTs to the admin user endpoint and reports success by status', async () => {
  let status = 200
  const s = stub(() => json({}, status))
  try {
    assertEquals(await backend().setAuthPassword(UID, 'derived'), true)
    assertEquals(s.calls[0].method, 'PUT')
    assertEquals(s.calls[0].url, `https://x.supabase.co/auth/v1/admin/users/${UID}`)
    assertEquals(s.calls[0].headers.authorization, 'Bearer SERVICE')
    assertEquals(s.calls[0].body, { password: 'derived' })
    status = 422; assertEquals(await backend().setAuthPassword(UID, 'derived'), false)
  } finally { s.restore() }
})
