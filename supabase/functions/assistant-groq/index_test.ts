import { assertEquals } from 'jsr:@std/assert@1'
import { closingPhrase, handleRequest, numbersMatchFacts, stripRepeatedClosing } from './index.ts'

const endpoint = 'https://example.test/functions/v1/assistant-groq'
const appOrigin = Deno.env.get('APP_ORIGIN') || 'https://manzilsystem.github.io'

async function call(body: unknown, headers: Record<string, string> = {}) {
  return handleRequest(new Request(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  }))
}

Deno.test('OPTIONS answers CORS preflight without touching the key', async () => {
  const response = await handleRequest(new Request(endpoint, { method: 'OPTIONS' }))
  assertEquals(response.status, 200)
  assertEquals(response.headers.get('Access-Control-Allow-Origin'), appOrigin)
  assertEquals(response.headers.get('Access-Control-Allow-Methods'), 'POST, OPTIONS')
  assertEquals(await response.text(), 'ok')
})

Deno.test('only POST is allowed', async () => {
  const response = await handleRequest(new Request(endpoint))
  assertEquals(response.status, 405)
  assertEquals(await response.json(), { error: 'method_not_allowed' })
})

Deno.test('health is public and never reveals a key', async () => {
  const response = await call({ action: 'health' })
  assertEquals(response.status, 200)
  const text = await response.text()
  const body = JSON.parse(text)
  assertEquals(body.enabled, Boolean(Deno.env.get('GEMINI_API_KEY') || Deno.env.get('GROQ_API_KEY')))
  assertEquals(/gsk_|secret|password|token/i.test(text), false)
})

Deno.test('data actions require a Supabase JWT', async () => {
  const chat = await call({ action: 'chat', answerId: 'cashbox', question: 'رصيد الخزنة؟', facts: '100 جنيه' })
  assertEquals(chat.status, 401)
  assertEquals(await chat.json(), { error: 'unauthorized' })

  const audio = new FormData()
  audio.append('audio', new File([new Uint8Array(1024)], 'voice.webm', { type: 'audio/webm' }))
  const transcribe = await handleRequest(new Request(endpoint, { method: 'POST', body: audio }))
  assertEquals(transcribe.status, 401)

  const speak = await call({ action: 'speak', text: 'أ/سمير الشافعي' })
  assertEquals(speak.status, 401)
  assertEquals(await speak.json(), { error: 'unauthorized' })
})

Deno.test('unknown actions are rejected after authentication is checked', async () => {
  const response = await call({ action: 'unknown' }, { Authorization: 'Bearer invalid' })
  assertEquals(response.status, 401)
})

Deno.test('phone numbers are stripped from facts before they leave, names and amounts stay', async () => {
  const { stripPhones } = await import('./index.ts')
  assertEquals(stripPhones('أ/سمير 01027767039 دفع 310000 في 2026-11-30'), 'أ/سمير [رقم] دفع 310000 في 2026-11-30')
  assertEquals(stripPhones('رقمه +201027767039 ورقم +971 50 123 4567'), 'رقمه [رقم] ورقم [رقم]')
})

Deno.test('usage limits are defined for every data action', async () => {
  const { usageLimits } = await import('./index.ts')
  assertEquals(usageLimits.chat, 30)
  assertEquals(usageLimits.speak, undefined)
  assertEquals(typeof usageLimits.transcribe, 'number')
})

Deno.test('Egyptian numbers are stripped in every common written form', async () => {
  const { stripPhones } = await import('./index.ts')
  const forms = [
    '01027767039', '010 2776 7039', '010-2776-7039', '+20 10 2776 7039', '+201027767039',
    '0020 1027767039', '(+20) 102 776 7039', '201027767039', '20 102 776 7039', '٠١٠٢٧٧٦٧٠٣٩', '+20-10-2776-7039',
  ]
  for (const form of forms) {
    assertEquals(stripPhones(`اتصل بـ ${form} الآن`), 'اتصل بـ [رقم] الآن', form)
  }
  assertEquals(stripPhones('دفع 310000 و 150000 جنيه في 2026-11-30 شقة 12'), 'دفع 310000 و 150000 جنيه في 2026-11-30 شقة 12')
  assertEquals(stripPhones('المتبقي 1,250,000 و 2500'), 'المتبقي 1,250,000 و 2500')
}) 

Deno.test('a closing that repeats the previous one is removed by code, not by the prompt', () => {
  assertEquals(closingPhrase('بص يا فندم، المتأخرات ١٢٬٠٠٠. الحساب باين.'), 'الحساب باين.')
  const repeated = 'شقة ٢ عليها ٦٬٩٠٠ ج.م متأخرات. يعني ٣٥ شهر. الحساب باين.'
  const stripped = stripRepeatedClosing(repeated, 'شقة ١ عليها ٥٬١٠٠ ج.م متأخرات. الحساب باين.')
  assertEquals(stripped, 'شقة ٢ عليها ٦٬٩٠٠ ج.م متأخرات. يعني ٣٥ شهر.')
  assertEquals(stripRepeatedClosing(stripped, 'شقة ١ عليها ٥٬١٠٠ ج.م متأخرات. الحساب باين.'), stripped,
    'an answer with a different closing is left alone')
  assertEquals(stripRepeatedClosing('أيوه. الحساب باين.', 'شقة ١ عليها ٥٬١٠٠. الحساب باين.'), 'أيوه. الحساب باين.',
    'a short answer keeps its closing rather than becoming a fragment')
  const samePhrase = stripRepeatedClosing(
    'شقة ٢ عليها ٦٬٩٠٠ ج.م متأخرات، يعني ٣٥ شهر مش مسددين. يعني الحساب باين، بس مفيش ملاحظة.',
    'شقة ١ عليها ٥٬١٠٠ ج.م متأخرات، يعني ٣٤ شهر. يعني الحساب باين.')
  assertEquals(samePhrase, 'شقة ٢ عليها ٦٬٩٠٠ ج.م متأخرات، يعني ٣٥ شهر مش مسددين.',
    'the same closing phrase in another wording is still a repeat')
})

Deno.test('a number that is not in the facts is rejected, so a wrong year never reaches the manager', () => {
  const facts = 'آخر دفعة: ١٠٠ ج.م · اشتراك شهري · ٦ نوفمبر ٢٠٢٦\nإجمالي المتأخرات: ٦٬٩٠٠ ج.م'
  assertEquals(numbersMatchFacts('آخر دفعة ١٠٠ ج.م في ٦ نوفمبر ٢٠٢٦، وعليه ٦٩٠٠ ج.م.', facts), true)
  assertEquals(numbersMatchFacts('آخر دفعة ١٠٠ ج.م في ٦ نوفمبر ٢٢٠٢٦.', facts), false)
  assertEquals(numbersMatchFacts('عليه ٧٠٠٠ ج.م في ٦ نوفمبر ٢٠٢٦.', facts), false,
    'a total the facts never carried is a rejection even when it sounds plausible')
  assertEquals(numbersMatchFacts('عليه ٦٩٠٠ ج.م، يعني ٣٥ شهر.', facts), true,
    'small counts stay allowed so ordinary paraphrase is not thrown away')
})
