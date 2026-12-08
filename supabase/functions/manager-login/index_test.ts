import { assertEquals, assertMatch } from 'jsr:@std/assert@1'
import { handleRequest } from './index.ts'

// Every case here stops before the function reads its environment or touches the
// network, so the module runs in CI without secrets and without a live project.

function post(body: unknown): Request {
  return new Request('https://example.test/manager-login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

Deno.test('OPTIONS returns ok with CORS headers', async () => {
  const response = await handleRequest(
    new Request('https://example.test/manager-login', { method: 'OPTIONS' }),
  )
  assertEquals(response.status, 200)
  assertMatch(response.headers.get('Access-Control-Allow-Origin') || '', /^https:\/\//)
  assertMatch(response.headers.get('Access-Control-Allow-Methods') || '', /POST/)
})

Deno.test('anything but POST is refused', async () => {
  for (const method of ['GET', 'PUT', 'DELETE']) {
    const response = await handleRequest(
      new Request('https://example.test/manager-login', { method }),
    )
    assertEquals(response.status, 405)
  }
})

Deno.test('a body that is not JSON is refused without touching Auth', async () => {
  const response = await handleRequest(
    new Request('https://example.test/manager-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not json',
    }),
  )
  assertEquals(response.status, 400)
  assertEquals((await response.json()).error, 'invalid_request')
})

Deno.test('a malformed email or an empty password never reaches Auth', async () => {
  const cases: unknown[] = [
    { email: 'not-an-email', password: 'whatever-12345' },
    { email: 'a@b.co', password: '' },
    { email: '', password: 'whatever-12345' },
    { password: 'whatever-12345' },
    {},
  ]
  for (const body of cases) {
    const response = await handleRequest(post(body))
    assertEquals(response.status, 400, JSON.stringify(body))
    assertEquals((await response.json()).error, 'invalid_credentials')
  }
})

Deno.test('a valid request without project configuration fails closed', async () => {
  const previous = Deno.env.get('SUPABASE_URL')
  Deno.env.delete('SUPABASE_URL')
  try {
    const response = await handleRequest(post({ email: 'manager@example.test', password: 'whatever-12345' }))
    assertEquals(response.status, 503)
    assertEquals((await response.json()).error, 'login_unavailable')
  } finally {
    if (previous !== undefined) Deno.env.set('SUPABASE_URL', previous)
  }
})
