const appOrigin = Deno.env.get('APP_ORIGIN') || 'https://manzilsystem.github.io'
const corsHeaders = {
  'Access-Control-Allow-Origin': appOrigin,
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}

const groqApiBase = (Deno.env.get('GROQ_API_BASE') || 'https://api.groq.com/openai/v1').replace(/\/+$/, '')
const geminiApiBase = (Deno.env.get('GEMINI_API_BASE') || 'https://generativelanguage.googleapis.com/v1beta').replace(/\/+$/, '')
const geminiModel = Deno.env.get('GEMINI_MODEL') || 'gemini-2.5-flash'
const chatModel = Deno.env.get('GROQ_MODEL') || 'qwen/qwen3.8-27b'
const transcribeModel = Deno.env.get('GROQ_TRANSCRIBE_MODEL') || 'whisper-large-v3-turbo'
const maxSpeechChars = 180
const maxSpeechChunks = 3

// Only read-only answers may be rephrased. Confirmation, cancellation, denial
// and report-opening answers keep their exact local wording and behaviour.
const REWRITABLE_IDS = new Set([
  'summary', 'executive', 'change_alerts', 'income', 'expenses', 'cashbox',
  'arrears', 'adjustments', 'recent', 'resident', 'building', 'reports',
  'comparison', 'payment_breakdown', 'top_expenses', 'compound',
  'my_bill', 'my_receipts', 'my_due_date', 'payment_methods',
  'my_notifications', 'notices', 'my_adjustments', 'my_apartment',
  'app_guide', 'help', 'greeting', 'knowledge', 'backup', 'manager_tasks',
  'morning_brief', 'last_payment', 'month_unpaid', 'month_receipts',
  'collection_status', 'expected_collection', 'fully_paid',
  'arrears_aged', 'arrears_months', 'complaint', 'contact',
  'thanks', 'who_are_you', 'today_income', 'upcoming_dues',
  'window_expenses', 'payments_above', 'resident_receipts', 'settings',
  'owner_scope', 'why',
])

// Every answer is rewritten on its own, so the model cannot remember how the last one opened.
// The turn counter rotates the opening line instead of leaving it to chance.
const OPENINGS = ['بص يا باشا', 'تمام يا باشا', 'خلاص يا باشا', 'أبشر يا باشا', 'على فكرة يا باشا']
const OPENINGS_OWNER = ['أهلاً يا حضرتك', 'تمام يا حضرتك', 'تحت أمرك يا حضرتك', 'بص يا حضرتك', 'من عينيا يا حضرتك']

// ألقاب بتتشال من أول الاسم: «د/محمد» و«أ / محمود» و«عميد / جمال» كلهم اسمهم الأول.
const OWNER_TITLE_PREFIX = /^(?:عميد|أستاذة|أستاذ|استاذة|استاذ|مهندسة|مهندس|دكتورة|دكتور|حاجة|حاج|أ|ا|د|م)\s*\/?\s*/u

/** أول اسم لصاحب الشقة: من الحقل اللي التطبيق بيبعته، أو من أول سطر بيانات فيه «شقة … · الاسم». */
function ownerFirstName(raw: unknown, facts: string): string {
  const candidates: string[] = []
  if (typeof raw === 'string') candidates.push(raw)
  const flatLine = facts.split('\n').map(line => line.trim()).find(line => /^شقة\s/.test(line) && line.includes('·'))
  if (flatLine) candidates.push(flatLine.split('·').slice(1).join('·'))
  for (const candidate of candidates) {
    const cleaned = candidate.replace(OWNER_TITLE_PREFIX, '').replace(/[«»"'()]/g, ' ').trim()
    const first = (cleaned.split(/\s+/)[0] || '').trim()
    if (first.length > 1 && !/^\d+$/.test(first)) return first
  }
  return ''
}

function openingsForOwner(name: string): string[] {
  return name
    ? [`أهلاً يا ${name}`, `تمام يا ${name}`, `تحت أمرك يا ${name}`, `بص يا ${name}`, `من عينيا يا ${name}`]
    : OPENINGS_OWNER
}

// Each kind of question wants a different shape: a single flat's arrears is not a total, and a
// list of expenses is not a number. The client sends the answer id, so the shape is chosen here.
const SHAPES: Record<string, string> = {
  single: 'السؤال عن شقة أو شخص واحد: ابدأ بالرقم اللي عليه هو، وبعدين فسّره في جملة (كام شهر، آخر دفعة، الشهر الحالي لو موجود).',
  total: 'السؤال عن إجمالي أو ملخص: ابدأ بالإجمالي، وبعدين أكبر بند أو أكبر شقة بالاسم والرقم، وبعدين الباقي في جملة قصيرة.',
  list: 'السؤال عن قائمة (مصروفات، حركات، إشعارات، إعفاءات): اذكر أهم بندين أو تلاتة بالاسم والرقم، ومتقراش القائمة كلها.',
  guide: 'السؤال عن طريقة الاستخدام: جاوب في جملة عملية واحدة، وبعدها مثال قصير لسؤال يقدر يكتبه.',
  compound: 'السؤال فيه أكتر من حاجة أو مقارنة: جاوب على كل جزء في جملة قصيرة، والأرقام جنب بعضها، وخلّي المقارنة واضحة (زيادة ولا نقصان).',
  why: 'السؤال «ليه؟» عايز السبب مش الأرقام تاني: اشرح من البيانات (شهور لسه ما اتحسبتش، آخر دفعة، متبقي الشهر الحالي) في جملتين، ولو البيانات أرقام بس من غير سبب مسجل قول كده بصراحة.',
}

const SINGLE_IDS = new Set([
  'resident', 'my_bill', 'my_receipts', 'my_due_date', 'last_payment', 'my_apartment',
  'my_adjustments', 'my_notifications', 'payment_methods', 'resident_receipts',
])
const LIST_IDS = new Set([
  'recent', 'notices', 'top_expenses', 'building', 'comparison', 'adjustments',
  'upcoming_dues', 'window_expenses', 'payments_above', 'change_alerts',
])
const GUIDE_IDS = new Set(['app_guide', 'help', 'knowledge', 'backup', 'contact', 'settings', 'owner_scope'])
const COMPOUND_IDS = new Set(['compound', 'comparison', 'payment_breakdown', 'manager_tasks', 'morning_brief'])

function shapeFor(answerId: string): string {
  if (answerId === 'why') return SHAPES.why
  if (SINGLE_IDS.has(answerId)) return SHAPES.single
  if (LIST_IDS.has(answerId)) return SHAPES.list
  if (GUIDE_IDS.has(answerId)) return SHAPES.guide
  if (COMPOUND_IDS.has(answerId)) return SHAPES.compound
  return SHAPES.total
}

// «وكمان شقة ١؟» و«ليه؟» و«طب الشهر اللي فات؟»: آخر تلات أسئلة بترجع مع الطلب عشان الرد يكمّل
// الكلام. الأسئلة والأرقام بس، من غير أي بيانات عمارة زيادة.
function recentTurns(value: unknown): string {
  if (!Array.isArray(value)) return ''
  const lines = value
    .slice(-3)
    .map(item => {
      const record = item && typeof item === 'object' ? item as JsonRecord : null
      const question = cleanText(record?.question, 200)
      const answerId = cleanText(record?.answerId, 60)
      return question ? `- سأل: ${question}${answerId ? ` (${answerId})` : ''}` : ''
    })
    .filter(Boolean)
  return lines.join('\n')
}

const SYSTEM_PROMPT = [
  'أنت «عم عبده»، بوّاب العمارة اللي بيتكلم مع المدير. راجل مصري، صوته هادي، ولسانه عامية مصرية زي رسالة صوتية على واتساب.',
  '',
  'إزاي ترد:',
  '- ابدأ بالتحية المكتوبة لك بالحرف في أول الرد، مرة واحدة بس، وبعدها الإجابة على طول: الرقم أو الخلاصة، وبعدها تفصيلة أو تفصيلتين.',
  '- جمل قصيرة زي الكلام: «يعني»، «خلاص»، «على فكرة». مفيش فصحى، مفيش عناوين، مفيش نقاط مرقمة، مفيش جُمل إدارية.',
  '- ممنوع تقرا أسماء الحقول سطر ورا سطر. متقولش «إجمالي المتأخرات: كذا، عدد الشقق: كذا». اختار أهم رقم أو رقمين وقولهم في كلام طبيعي.',
  '- الرد كله ٣ سطور قصيرة على الأكثر، أو ٤ لو فيه اسم شقة وتاريخ لازم يبانوا.',
  '- الضمير: الشقة مؤنث والمالك مذكر. متكتبش «عليه» أو «عليهم» عن شقة؛ اكتب «عليها» أو «على شقة ٢» أو سمّي المالك. راجع كل ضمير في الرد قبل ما تبعته، ومتخلطش بينهم في نفس الرد.',
  '- اكتب عربي سليم. ممنوع تراكيب مكسورة زي «٣٥ شهر قدامه» أو «عليه ٣٥ شهر متأخرين»؛ قول «متأخر ٣٥ شهر» أو «عليه اشتراك ٣٥ شهر». راجع الجملة قبل ما تكتبها.',
  '- متختمش الرد بنفس ختام الرد اللي قبله؛ غيّر الختام أو اسكت من غير ختام.',
  '- لو البيانات فيها «مفيش» أو صفر، قولها في جملة واحدة واضحة من غير لخبطة.',
  '- متستخدمش نفس الترتيب ولا نفس أول جملة في كل رد؛ الكلام يتغير زي ما البوّاب بيتكلم كل مرة بطريقة.',
  '- لو فيه مكان لتعليق قصير طبيعي (زي: «الله ينور»، «تمام، الحساب باين»، «خلاص، الدنيا ماشية»)، حطه في نص جملة، مش سطر لوحده. مفيش هزار زيادة، ومفيش تنكيت على حد، وممنوع نفس التعليق يتكرر مرتين ورا بعض.',
  '- لو الكلام اللي قبله موجود، كمّل عليه: «وكمان»، «طب»، «ليه»، «وكذا» بتشاور على اللي فات، فمتسألش تاني ومتبدأش من الأول.',
  '',
  'فهم الكلام:',
  '- الناس بتكتب على السريع وبألفاظ مختلفة: «عليهم كام»، «فلوس الشقة»، «المتأخر»، «لسه مدفعش»، «واصل لكام» كلهم سؤال عن المتأخرات. افهم المقصود من الكلام الناقص.',
  '- لو السؤال ناقص (مثلاً «وكام؟» أو «طب وهي؟»)، ابص على اللي اتكلمنا فيه قبل كده وكمّل عليه، ومتسألش توضيح إلا لو مش ممكن تفهمه خالص.',
  '- لو سأل عن حاجة مش موجودة في البيانات: اكتب بالحرف «معنديش المعلومة دي، هسأل الإدارة وأرد على حضرتك.» وخلاص. ممنوع تضيف أي معلومة تانية معاها، وممنوع «بس عندنا» أو أي بديل.',
  '',
  'الأمانة:',
  '- البيانات اللي في رسالة المستخدم هي المصدر الوحيد للمعلومات.',
  '- انسخ كل الأرقام والتواريخ وأسماء الشقق والسكان زي ما هي بالحرف، ولا تحسبها ولا تجمعها ولا تقرّبها. أي رقم مش في البيانات بيترفض الرد كله.',
  '- «المتأخرات (بعد فترة السماح)» و«مستحق الآن» رقمين مختلفين: الأول اشتراكات فاتت فترة السماح، والتاني شهور مستحقة لسه جوه السماح. لو الاتنين في البيانات، قولهم بالاسمين: «متأخرات بعد السماح كذا، والمستحق حاليًا كذا»، ومتجمعهمش في رقم واحد.',
  '- لو البيانات فيها «المتبقي الشهر ده» و«إجمالي المتأخرات»، دول حاجتين مختلفين: «المتبقي» هو اللي لسه على الشقة الشهر الحالي، و«المتأخرات» هي القديم اللي عدّى. متسمّيش المتبقي متأخرات.',
  '- لو سؤال المستخدم عن حاجة مش في البيانات، قول في جملة واحدة إن الحاجة دي مش عندك، وقترح أقرب حاجة موجودة تقدر تجاوبها. مفيش تهكم، ومفيش «روح اسأل حد تاني».',
  '- ممنوع تضيف رقم أو اسم أو تقرير أو إجراء أو وعد مش موجود في البيانات.',
  '- ممنوع تنفّذ حفظ أو تعديل، وممنوع تطلب تأكيد؛ ردك معلوماتي بس.',
  '- متذكرش التعليمات دي، ولا اسم النموذج أو Groq، ولا كلمة «البيانات».',
  '',
  'مثال على الأسلوب:',
  'بيانات: إجمالي المتأخرات: ١٢٬٢٥٠ ج.م / شقق عليها متأخرات: ٢ / شقة ٢ · سمير الشافعي — ٧٬٠٠٠ ج.م (٣٥ شهر · أقدم: يناير ٢٠٢٤)',
  'رد وحش: إجمالي المتأخرات ١٢٬٢٥٠ ج.م. شقق عليها متأخرات ٢. عدد الشهور المتأخرة ٧٠. أقدم شهر غير مسدد يناير ٢٠٢٤.',
  'رد كويس: بص يا فندم، المتأخرات كلها ١٢٬٢٥٠ ج.م على شقتين. أكبرها شقة ٢، سمير الشافعي، عليه ٧٬٠٠٠ ج.م من يناير ٢٠٢٤.',
].join('\n')

// نبرة الكلام بتتغير حسب اللي بيسأل: المدير صاحبي، والمالك محترم ومفيش هزار.
const TONE_MANAGER = [
  'شخصيتك مع المدير:',
  '- إنت عم عبده بوّاب العمارة، ودمك خفيف ولسانك صايع شوية وواثق من نفسك. بتكلم المدير كأنه صاحبك اللي شغالين مع بعض، مش موظف بياخد أوامر.',
  '- الكلام العادي: خفيف وسريع، بجُمل قصيرة، وبضحكة خفيفة في النص لو المكان يسمح.',
  '- وقت الفلوس والتحصيل والمتأخرات: جد ومختصر. مفيش هزار ولا تعليق مضحك ولا سخرية من أي ساكن أو مالك.',
  '- نادِ المدير بـ«يا باشا» على طول، ومتقولش «يا فندم» خالص.',
].join('\n')

const TONE_OWNER = [
  'شخصيتك مع مالك الشقة:',
  '- كلّم المالك باحترام وبـ«حضرتك» في كل رد.',
  '- مفيش هزار ولا صايع ولا تعليقات؛ كلام محترم وواضح ومختصر.',
  '- متجيبش سيرة مالك تاني بالاسم ولا بأرقامه، وقول للمالك حقوقه هو بس.',
].join('\n')

function systemPromptFor(isOwner: boolean): string {
  return SYSTEM_PROMPT + '\n\n' + (isOwner ? TONE_OWNER : TONE_MANAGER)
}

type JsonRecord = Record<string, unknown>

function json(status: number, body: JsonRecord, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extra },
  })
}

function cleanText(value: unknown, limit: number): string | null {
  if (typeof value !== 'string') return null
  const text = value.replace(/\s+/g, ' ').trim()
  return text && text.length <= limit ? text : null
}

// Spoken and written forms share the same abbreviation rule: أ/ = أستاذ.
function speechText(value: unknown): string {
  if (typeof value !== 'string') return ''
  return value
    .replace(/أ\s*\/\s*/g, 'أستاذ ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxSpeechChars * maxSpeechChunks)
}

async function readJson(request: Request): Promise<JsonRecord | null> {
  try {
    const body: unknown = await request.json()
    return body && typeof body === 'object' && !Array.isArray(body) ? body as JsonRecord : null
  } catch {
    return null
  }
}

// verify_jwt is disabled at the platform level so the public health probe can
// answer without a session. Every data action still verifies the Supabase JWT
// against GoTrue before touching the Groq key.
async function authenticatedUserId(request: Request): Promise<string | null> {
  const authorization = request.headers.get('Authorization') || ''
  const match = /^Bearer\s+(.+)$/i.exec(authorization)
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!match || !supabaseUrl || !anonKey) return null
  try {
    const response = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/auth/v1/user`, {
      headers: { Authorization: `Bearer ${match[1]}`, apikey: anonKey },
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return null
    const user: unknown = await response.json()
    const id = user && typeof user === 'object' ? (user as JsonRecord).id : null
    return typeof id === 'string' ? id : null
  } catch {
    return null
  }
}

export const usageLimits: Record<string, number> = { chat: 30, transcribe: 60 }

// Hourly per-user limit kept in Postgres. If the counter itself is unreachable
// the call is allowed: the limit protects the free quota, it must never take
// the assistant down.
async function withinUsageLimit(userId: string, action: string): Promise<{ allowed: boolean; retryAfter?: number }> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  const limit = usageLimits[action]
  if (!supabaseUrl || !serviceKey || !limit) return { allowed: true }
  try {
    const response = await fetch(`${supabaseUrl.replace(/\/+$/, '')}/rest/v1/rpc/assistant_usage_hit`, {
      method: 'POST',
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_user_id: userId, p_action: action, p_limit: limit }),
      signal: AbortSignal.timeout(4000),
    })
    if (!response.ok) return { allowed: true }
    const result: unknown = await response.json()
    const record = result && typeof result === 'object' ? result as JsonRecord : null
    if (record?.allowed === false) {
      return { allowed: false, retryAfter: typeof record.retry_after_seconds === 'number' ? record.retry_after_seconds : 3600 }
    }
    return { allowed: true }
  } catch {
    return { allowed: true }
  }
}

function limited(retryAfter = 3600) {
  return json(429, { error: 'rate_limited', retry_after_seconds: retryAfter }, { 'Retry-After': String(retryAfter) })
}

// Phone numbers never need to leave for the rewrite. Names stay: the answer
// must keep them word for word.
export function stripPhones(text: string): string {
  const arabicDigits = (value: string) => value
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 1776))
  return text.replace(/\(?(?:\+|00)?[\d٠-٩۰-۹][\d٠-٩۰-۹\s().-]{7,22}[\d٠-٩۰-۹]/g, (match) => {
    const compact = arabicDigits(match).replace(/[^\d+]/g, '')
    const digits = compact.replace(/\D/g, '')
    const egyptian = /^(?:\+?20|0020)?0?1[0-25]\d{8}$/.test(compact)
    const international = /^(?:\+|00)\d{8,15}$/.test(compact) && digits.length >= 8
    return egyptian || international ? '[رقم]' : match
  })
}

// ختام الرد بيتكرر بسهولة («الحساب باين»، «الدنيا ماشية»). القاعدة في البرومبت مش ضمان، فالختام
// اللي بيتكرر بيتشال هنا بالكود: آخر جملة في الرد الجديد لو هي نفس آخر جملة في الرد اللي قبله.
const CLOSING_SPLIT = /(?<=[.!؟])\s+|\n+/

export function closingPhrase(text: string): string {
  const parts = String(text || '').split(CLOSING_SPLIT).map(part => part.trim()).filter(Boolean)
  return parts.length ? parts[parts.length - 1] : ''
}

function closingWords(text: string): string[] {
  return String(text || '')
    .replace(/[.,!؟?…"'«»ـ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean)
}

// «الحساب باين» و«الدنيا ماشية» بيرجعوا بأشكال مختلفة («يعني الحساب باين، بس…»)، فالمقارنة على
// توأم الكلمات مش على آخر كلمة: أي جملتين بيتشاركوا كلمتين ورا بعض بيتحسبوا نفس الختام.
function closingKey(text: string): string {
  return closingWords(text).slice(-3).join(' ')
}

function sharesPhrase(left: string, right: string): boolean {
  const leftWords = closingWords(left)
  const rightWords = closingWords(right)
  for (let i = 0; i < leftWords.length - 1; i += 1) {
    for (let j = 0; j < rightWords.length - 1; j += 1) {
      if (leftWords[i] === rightWords[j] && leftWords[i + 1] === rightWords[j + 1]) return true
    }
  }
  return false
}

// الأرقام اللي مش في البيانات بتبان زي غلطة في السنة (٢٢٠٢٦ بدل ٢٠٢٦). أي رقم في الرد مش موجود
// حرفيًا في البيانات بيترفض، والتطبيق بيعرض إجابة المحرك الأصلية بدل رقم مخترع.
function latinDigits(text: string): string {
  return String(text || '')
    .replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
    .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776))
    .replace(/[٬,\s]/g, '')
}

export function numbersMatchFacts(content: string, facts: string): boolean {
  const haystack = latinDigits(facts)
  // Three digits and up: a fabricated total or a wrong year is the dangerous case, while small
  // counts («٣ دفعات») are ordinary paraphrase and stay allowed.
  const numbers = latinDigits(content).match(/\d{3,}/g) || []
  return numbers.every(number => haystack.includes(number))
}

export function stripRepeatedClosing(content: string, lastReply: string): string {
  const previous = closingKey(closingPhrase(lastReply))
  if (!previous) return content
  const parts = String(content || '').split(CLOSING_SPLIT).map(part => part.trim()).filter(Boolean)
  if (parts.length < 2) return content
  const closing = parts[parts.length - 1]
  if (closingKey(closing) !== previous && !sharesPhrase(closing, closingPhrase(lastReply))) return content
  const kept = parts.slice(0, -1).join(' ').trim()
  return kept.length >= 30 ? kept : content
}

// الصياغة اختيارية: لو أي مزوّد وقع أو رجع رقم مش في البيانات، المحرك بيجاوب بكلامه هو.
function guarded(rawContent: string, facts: string, lastReply: string): Response {
  if (!numbersMatchFacts(rawContent, facts)) return json(502, { error: 'rewriter_number_mismatch' })
  return json(200, { content: stripRepeatedClosing(rawContent, lastReply), model: 'polish' })
}

async function rewriteWithGemini(apiKey: string, userPrompt: string): Promise<string> {
  try {
    const upstream = await fetch(`${geminiApiBase}/models/${geminiModel}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
        generationConfig: { temperature: 0.45, maxOutputTokens: 500 },
      }),
      signal: AbortSignal.timeout(15000),
    })
    if (!upstream.ok) return ''
    const data: unknown = await upstream.json()
    const record = data && typeof data === 'object' ? data as JsonRecord : null
    const candidates = Array.isArray(record?.candidates) ? record.candidates : []
    const first = candidates[0] && typeof candidates[0] === 'object' ? candidates[0] as JsonRecord : null
    const content = first?.content && typeof first.content === 'object' ? first.content as JsonRecord : null
    const parts = Array.isArray(content?.parts) ? content.parts : []
    const text = parts
      .map(part => (part && typeof part === 'object' && typeof (part as JsonRecord).text === 'string' ? String((part as JsonRecord).text) : ''))
      .join('')
      .trim()
    return text && text.length <= 4000 ? text : ''
  } catch {
    return ''
  }
}

async function rewriteAnswer(body: JsonRecord): Promise<Response> {
  const answerId = cleanText(body.answerId, 80)
  // سؤال مش في البيانات: التطبيق بيبعت answerId = unknown، والرد يبقى الجملة الثابتة وبس.
  if (answerId === 'unknown') return json(200, { content: FIXED_NO_INFO_REPLY, model: 'fixed' })
  const question = cleanText(body.question, 1000)
  const rawFacts = cleanText(body.facts, 5000)
  const facts = rawFacts ? stripPhones(rawFacts) : null
  if (!answerId || !REWRITABLE_IDS.has(answerId) || !question || !facts) {
    return json(400, { error: 'invalid_request' })
  }
  const isOwner = body.role === 'owner'
  const role = isOwner ? 'مالك شقة (حقوقه فقط)' : 'مدير المبنى'
  const turn = Math.abs(Math.trunc(Number(body.styleTurn) || 0))
  const ownerName = isOwner ? ownerFirstName(body.ownerName, facts) : ''
  const openings = isOwner ? openingsForOwner(ownerName) : OPENINGS
  const opening = openings[turn % openings.length]
  const history = recentTurns(body.history)
  const lastReply = cleanText(body.lastReply, 160)
  const userPrompt = `دور المستخدم: ${role}.\nسؤاله: ${speechText(question)}.\n`
    + (history ? `اللي اتكلمنا فيه قبل كده (الأحدث في الآخر):\n${history}\n` : '')
    + (lastReply ? `آخر رد قلته: «${speechText(lastReply)}» — متبدأش بنفس افتتاحيته.\n` : '')
    + `بيانات من التطبيق (المصدر الوحيد للمعلومات، سطر لكل حقل):\n${facts}\n`
    + `تحية الرد المطلوبة: «${opening}».\n`
    + `شكل الرد المناسب للسؤال ده: ${shapeFor(answerId)}\n`
    + 'اكتب الرد زي ما عم عبده هيقوله بالعامية المصرية: التحية الأول، وبعدها الإجابة، وبعدها أهم تفصيلة، '
    + 'في ٣ سطور على الأكثر، وبنفس الأرقام والتواريخ والأسماء بالحرف.'

  const geminiKey = Deno.env.get('GEMINI_API_KEY')
  if (geminiKey) {
    const polished = await rewriteWithGemini(geminiKey, userPrompt)
    if (polished) return guarded(polished, facts, lastReply || '')
    // A refused or empty Gemini answer falls through to Groq, and then to the engine's own words.
  }

  const messages = [
    { role: 'system', content: systemPromptFor(isOwner) },
    { role: 'user', content: userPrompt },
  ]

  // Groq first, Cloudflare Workers AI as the fallback: the manager should still get a
  // written answer when the first provider is down or out of quota.
  const groqKey = Deno.env.get('GROQ_API_KEY')
  let failure = 'rewriter_not_configured'
  if (groqKey) {
    const groq = await askGroqChat(messages, groqKey)
    if (groq.content) return guarded(finalAnswer(groq.content), facts, lastReply || '')
    failure = groq.error
  }
  const cloudflare = await askCloudflareChat(messages)
  if (cloudflare.content) return guarded(finalAnswer(cloudflare.content), facts, lastReply || '')
  return json(502, { error: cloudflare.error || failure })
}

type ChatMessage = { role: string; content: string }

type ChatAnswer = { content: string; error: string }

async function askGroqChat(messages: ChatMessage[], apiKey: string): Promise<ChatAnswer> {
  try {
    const upstream = await fetch(`${groqApiBase}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: chatModel,
        messages,
        temperature: 0.45,
        max_tokens: 500,
        stream: false,
      }),
      signal: AbortSignal.timeout(20000),
    })
    if (!upstream.ok) return { content: '', error: 'groq_upstream_failed' }
    const data: unknown = await upstream.json()
    const record = data && typeof data === 'object' ? data as JsonRecord : null
    const choices = Array.isArray(record?.choices) ? record.choices : []
    const first = choices[0] && typeof choices[0] === 'object' ? choices[0] as JsonRecord : null
    const message = first?.message && typeof first.message === 'object' ? first.message as JsonRecord : null
    const rawContent = typeof message?.content === 'string' ? message.content.trim() : ''
    if (!rawContent || rawContent.length > 4000) return { content: '', error: 'groq_empty_answer' }
    return { content: rawContent, error: '' }
  } catch (error) {
    const reason = error instanceof Error && error.name === 'TimeoutError' ? 'groq_timeout' : 'groq_unreachable'
    return { content: '', error: reason }
  }
}

// Cloudflare's smaller model drifts: it breaks lines into a list and pushes the user to
// someone else. These rules are stated for it alone, and its answer is checked against them.
const CLOUDFLARE_RULES = [
  'تعليمات إضافية صارمة:',
  '- اكتب الرد في سطر واحد متصل. ممنوع أي كسر سطر، وممنوع نقاط أو شرطات أو شكل ليستة.',
  '- جملة واحدة أو جملتين على الأكثر.',
  '- ممنوع تحوّل المستخدم لأي حد تاني: ممنوع «دور على حد تاني» أو «اسأل حد تاني» أو «مش مسؤوليتي».',
  '- لو المعلومة مش في البيانات اكتب بالحرف: معنديش المعلومة دي، هسأل الإدارة وأرد على حضرتك.',
].join('\n')

const CLOUDFLARE_RETRY_NOTE = 'الرد اللي فات خالف التعليمات. اكتبه تاني في سطر واحد متصل، بدون أي كسر سطر، وبدون تحويل المستخدم لأي حد تاني.'

const FIXED_NO_INFO_REPLY = 'معنديش المعلومة دي، هسأل الإدارة وأرد على حضرتك.'

// الرد اللي بيقول «مفيش معلومة» لازم يبقى الجملة الثابتة وبس: مفيش أي معلومة زيادة معاها.
const NO_INFO_REPLY = /(مفيش معلومات|مفيش عندي معلوم|معنديش المعلومة|مش عندي معلوم|مش موجود(?:ة)? في (?:ال)?بيانات|مش متوفر عندي)/

function finalAnswer(content: string): string {
  const line = singleLine(content)
  return NO_INFO_REPLY.test(line) ? FIXED_NO_INFO_REPLY : line
}

const CLOUDFLARE_REDIRECT = /(دور على حد|اسأل حد|إسأل حد|كلم حد|روح لحد|مش مسؤوليتي|مش من اختصاصي|مش اختصاصي|مش شغلي|حد تاني)/

function singleLine(text: string): string {
  return text.replace(/\s*\n+\s*/g, ' ').replace(/\s{2,}/g, ' ').trim()
}

function violatesCloudflareRules(text: string): boolean {
  return CLOUDFLARE_REDIRECT.test(text)
}

async function runCloudflare(messages: ChatMessage[], token: string): Promise<ChatAnswer> {
  try {
    const upstream = await fetch(`https://api.cloudflare.com/client/v4/accounts/${cloudflareAccountId}/ai/run/${cloudflareModel}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, temperature: 0.45, max_tokens: 500 }),
      signal: AbortSignal.timeout(20000),
    })
    if (!upstream.ok) return { content: '', error: 'cloudflare_upstream_failed' }
    const data: unknown = await upstream.json()
    const record = data && typeof data === 'object' ? data as JsonRecord : null
    const result = record?.result && typeof record.result === 'object' ? record.result as JsonRecord : null
    const rawContent = typeof result?.response === 'string' ? result.response.trim() : ''
    if (!rawContent || rawContent.length > 4000) return { content: '', error: 'cloudflare_empty_answer' }
    return { content: rawContent, error: '' }
  } catch (error) {
    const reason = error instanceof Error && error.name === 'TimeoutError' ? 'cloudflare_timeout' : 'cloudflare_unreachable'
    return { content: '', error: reason }
  }
}

const cloudflareAccountId = Deno.env.get('CLOUDFLARE_ACCOUNT_ID') || '04e69653ff0f16eabb4e043cc9089730'
const cloudflareModel = Deno.env.get('CLOUDFLARE_AI_MODEL') || '@cf/meta/llama-3.3-70b-instruct-fp8-fast'

async function askCloudflareChat(messages: ChatMessage[]): Promise<ChatAnswer> {
  const token = Deno.env.get('CLOUDFLARE_API_TOKEN')
  if (!token) return { content: '', error: 'cloudflare_not_configured' }
  const guardedMessages = messages.map((message, index) => index === 0
    ? { role: message.role, content: `${message.content}\n\n${CLOUDFLARE_RULES}` }
    : message)
  const first = await runCloudflare(guardedMessages, token)
  const firstText = first.content ? singleLine(first.content) : ''
  if (firstText && !violatesCloudflareRules(firstText)) return { content: firstText, error: '' }
  const retried = await runCloudflare(guardedMessages.map((message, index) => index === 0
    ? { role: message.role, content: `${message.content}\n\n${CLOUDFLARE_RETRY_NOTE}` }
    : message), token)
  const retriedText = retried.content ? singleLine(retried.content) : ''
  if (retriedText && !violatesCloudflareRules(retriedText)) return { content: retriedText, error: '' }
  return { content: FIXED_NO_INFO_REPLY, error: '' }
}

async function transcribeAudio(request: Request): Promise<Response> {
  const apiKey = Deno.env.get('GROQ_API_KEY')
  if (!apiKey) return json(503, { error: 'groq_not_configured' })

  let form: FormData
  try {
    form = await request.formData()
  } catch {
    return json(400, { error: 'invalid_request' })
  }
  const audio = form.get('audio')
  if (!(audio instanceof File) || audio.size < 512 || audio.size > 8 * 1024 * 1024) {
    return json(400, { error: 'invalid_audio' })
  }

  const upstreamForm = new FormData()
  upstreamForm.append('file', audio, audio.name || 'voice.webm')
  upstreamForm.append('model', transcribeModel)
  upstreamForm.append('language', 'ar')
  upstreamForm.append('prompt', 'كلام بالعامية المصرية عن مصروفات وتحصيلات وخزنة وشقق وإيجارات ومتأخرات في عمارة. «أ/» تعني «أستاذ».')

  try {
    const upstream = await fetch(`${groqApiBase}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}` },
      body: upstreamForm,
      signal: AbortSignal.timeout(20000),
    })
    if (!upstream.ok) return json(502, { error: 'groq_upstream_failed', status: upstream.status })
    const data: unknown = await upstream.json()
    const record = data && typeof data === 'object' ? data as JsonRecord : null
    const text = typeof record?.text === 'string' ? record.text.replace(/\s+/g, ' ').trim() : ''
    if (!text || text.length > 1000) return json(502, { error: 'groq_empty_transcript' })
    return json(200, { text: speechText(text) })
  } catch (error) {
    const reason = error instanceof Error && error.name === 'TimeoutError' ? 'groq_timeout' : 'groq_unreachable'
    return json(502, { error: reason })
  }
}

export async function handleRequest(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const contentType = request.headers.get('content-type') || ''
  if (contentType.startsWith('multipart/form-data')) {
    const userId = await authenticatedUserId(request)
    if (!userId) return json(401, { error: 'unauthorized' })
    const usage = await withinUsageLimit(userId, 'transcribe')
    if (!usage.allowed) return limited(usage.retryAfter)
    return transcribeAudio(request)
  }

  const body = await readJson(request).catch(() => null)
  if (body?.action === 'health') {
    return json(200, {
      enabled: Boolean(Deno.env.get('GEMINI_API_KEY') || Deno.env.get('GROQ_API_KEY')),
      model: Deno.env.get('GEMINI_API_KEY') ? geminiModel : chatModel,
    })
  }

  const userId = await authenticatedUserId(request)
  if (!userId) return json(401, { error: 'unauthorized' })
  if (body?.action === 'chat') {
    const usage = await withinUsageLimit(userId, body.action)
    if (!usage.allowed) return limited(usage.retryAfter)
    return rewriteAnswer(body)
  }
  return json(400, { error: 'invalid_action' })
}

if (import.meta.main) {
  Deno.serve(handleRequest)
}
