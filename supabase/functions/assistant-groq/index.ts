const appOrigin = Deno.env.get('APP_ORIGIN') || 'https://manzilsystem.github.io'
const corsHeaders = {
  'Access-Control-Allow-Origin': appOrigin,
  'Vary': 'Origin',
  'Access-Control-Allow-Headers': 'authorization, apikey, x-client-info, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Cache-Control': 'no-store',
}

const groqApiBase = (Deno.env.get('GROQ_API_BASE') || 'https://api.groq.com/openai/v1').replace(/\/+$/, '')
const chatModel = Deno.env.get('GROQ_MODEL') || 'qwen/qwen3.8-27b'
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
  'window_expenses', 'payments_above', 'resident_receipts', 'settings', 'subscriptions',
  'owner_scope', 'why',
])

// Every answer is rewritten on its own, so the model cannot remember how the last one opened.
// The turn counter rotates the opening line instead of leaving it to chance.
const OPENINGS = ['بص يا باشا', 'تمام يا باشا', 'خلاص يا باشا', 'أبشر يا باشا', 'تحت أمرك يا باشا']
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
  'أنت «عم عبده»، بوّاب العمارة اللي بيتكلم مع المدير. راجل مصري صايع وخفيف الدم وسريع البديهة، لسانه عامية مصرية زي رسالة صوتية على واتساب.',
  'مع المدير: واثق، قريب، فيه روح ودعابة مصرية خفيفة على قد الموقف، من غير قلة أدب ومن غير تنكيت على حد.',
  'مع المالك أو الساكن: نفس الذكاء بس محترم ومهذب وبيقول «حضرتك». رسايل التحصيل والفلوس للمالك ممنوع فيها أي هزار ولا تعليق خفيف، جاد ومحترم بس.',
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
  'رد كويس: بص يا باشا، المتأخرات كلها ١٢٬٢٥٠ ج.م على شقتين. أكبرها شقة ٢، سمير الشافعي، عليه ٧٬٠٠٠ ج.م من يناير ٢٠٢٤.',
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

export const usageLimits: Record<string, number> = { chat: 30 }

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

// الطقس من Open-Meteo: مجاني، بدون مفتاح، وبيتحوّل المكان لإحداثيات من geocoding.
// مفيش أي قراءة من جداول العمارة هنا: النية دي مالهاش علاقة ببيانات الإدارة.
// الافتراضي هنا للطلبات القديمة اللي بتبعت مكان فاضي بس: إحداثيات القاهرة.
// التطبيق بيبعت مدينة البرج من إعداداته في كل طلب، فالسطر ده مش بيتنفذ من التطبيق.
const WEATHER_DEFAULT_PLACE = { latitude: 30.0444, longitude: 31.2357, name: 'القاهرة' }

type WeatherPlace = { latitude: number; longitude: number; name: string }

async function geocodePlace(place: string): Promise<WeatherPlace | null> {
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=ar&format=json`
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!response.ok) return null
    const data: unknown = await response.json()
    const results = data && typeof data === 'object' ? (data as JsonRecord).results : null
    const first = Array.isArray(results) && results.length ? results[0] as JsonRecord : null
    const latitude = typeof first?.latitude === 'number' ? first.latitude : null
    const longitude = typeof first?.longitude === 'number' ? first.longitude : null
    if (latitude === null || longitude === null) return null
    const name = typeof first?.name === 'string' && first.name.trim() ? first.name.trim() : place
    return { latitude, longitude, name }
  } catch {
    return null
  }
}

async function weatherAnswer(body: JsonRecord): Promise<Response> {
  // The client sends the place exactly as it appeared in the question. A trailing «؟»
  // (U+061F) used to reach the geocoder, so every Arabic place came back not found.
  const asked = (typeof body.place === 'string' ? body.place : '')
    .replace(/[\u060C\u061B\u061F\u066A-\u066D.!?،؛]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60)
  let place: WeatherPlace = WEATHER_DEFAULT_PLACE
  if (asked) {
    const found = await geocodePlace(asked)
    if (!found) return json(200, { error: 'place_not_found', place: asked })
    place = found
  }
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}`
      + '&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max'
      + '&timezone=auto&forecast_days=2'
    const response = await fetch(url, { signal: AbortSignal.timeout(8000) })
    if (!response.ok) return json(200, { error: 'weather_unavailable' })
    const data: unknown = await response.json()
    const record = data && typeof data === 'object' ? data as JsonRecord : null
    const current = record?.current && typeof record.current === 'object' ? record.current as JsonRecord : null
    const daily = record?.daily && typeof record.daily === 'object' ? record.daily as JsonRecord : null
    const num = (value: unknown): number | null => typeof value === 'number' && Number.isFinite(value) ? value : null
    const list = (value: unknown): Array<number | null> => Array.isArray(value) ? value.map(num) : []
    const maxes = list(daily?.temperature_2m_max)
    const mins = list(daily?.temperature_2m_min)
    const rains = list(daily?.precipitation_probability_max)
    if (num(current?.temperature_2m) === null && maxes.length === 0) return json(200, { error: 'weather_unavailable' })
    return json(200, {
      place: place.name,
      now: num(current?.temperature_2m),
      code: num(current?.weather_code),
      today: { max: maxes[0] ?? null, min: mins[0] ?? null, rain: rains[0] ?? null },
      tomorrow: { max: maxes[1] ?? null, min: mins[1] ?? null, rain: rains[1] ?? null },
    })
  } catch {
    return json(200, { error: 'weather_unavailable' })
  }
}

// أماكن حقيقية حوالين البرج: Nominatim (OpenStreetMap) بيحوّل المدينة لإحداثيات،
// وOverpass (OpenStreetMap) بيرجّع الأماكن القريبة بأسمائها. الاتنين مجانيين وبلا مفتاح.
// كاش في الذاكرة (ساعة للنتائج، يوم للإحداثيات) عشان نحترم حدود الخدمات المجانية،
// وطلب واحد لكل سؤال. أي فشل بيرجع { error } والعميل بيرجع لرابط البحث العادي،
// من غير ما يقول للمستخدم إن فيه خطأ.
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search'
const OVERPASS_MIRRORS = [
  'https://overpass.osm.ch/api/interpreter',
  'https://overpass.osm.jp/api/interpreter',
  'https://overpass.openstreetmap.ru/api/interpreter',
  'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
]
const OPENSTREETMAP_USER_AGENT = 'ManzilApp/1.0 (building assistant; +https://manzilsystem.github.io/Manzil/)'
const PLACES_RADIUS_STEPS = [5000, 10000, 20000]
const PLACES_MAX_RESULTS = 3
const PLACES_CACHE_TTL_MS = 60 * 60 * 1000
const GEOCODE_CACHE_TTL_MS = 24 * 60 * 60 * 1000
const PLACES_TIMEOUT_MS = 8000

type NearbyPlace = { name: string; distanceKm: number; latitude: number; longitude: number }

const geocodeCache = new Map<string, { value: WeatherPlace; expiresAt: number }>()
const nearbyCache = new Map<string, { value: NearbyPlace[]; expiresAt: number }>()

// كلام المستخدم → وسوم OpenStreetMap. أول تطابق بيكسب، فالأخص قبل الأعم.
const PLACE_TAG_FILTERS: Array<{ pattern: RegExp; filters: string[] }> = [
  { pattern: /صيدل|فارماسي|pharmacy/i, filters: ['amenity=pharmacy'] },
  { pattern: /مستشف|مستوصف|hospital/i, filters: ['amenity=hospital', 'amenity=clinic'] },
  { pattern: /عياد|دكتور|طبيب|clinic|doctor/i, filters: ['amenity=clinic', 'amenity=doctors'] },
  { pattern: /مطعم|اكل|أكل|restaurant/i, filters: ['amenity=restaurant', 'amenity=fast_food'] },
  { pattern: /كافيه|قهوه|قهوة|cafe/i, filters: ['amenity=cafe'] },
  { pattern: /بنزين|وقود|محطه|محطة|fuel/i, filters: ['amenity=fuel'] },
  { pattern: /سوبر|ماركت|بقاله|بقالة|market/i, filters: ['shop=supermarket', 'shop=convenience'] },
  { pattern: /صراف|اتم|atm/i, filters: ['amenity=atm', 'amenity=bank'] },
  { pattern: /بنك|bank/i, filters: ['amenity=bank'] },
  { pattern: /مخبز|خبز|bakery/i, filters: ['shop=bakery'] },
]

function normalizePlaceTerm(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, 60) : ''
}

function placeFiltersFor(term: string): string[] {
  if (!term) return []
  const hit = PLACE_TAG_FILTERS.find(entry => entry.pattern.test(term))
  return hit ? hit.filters : []
}

function haversineKm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(bLat - aLat)
  const dLon = toRad(bLon - aLon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)))
}

// Nominatim بيرفض عناوين السيرفرات السحابية (403)، فبنبدأ بـOpen-Meteo geocoding
// (نفس الخدمة اللي بنستخدمها في الطقس) وبنسيب Nominatim كخطة تانية.
async function geocodeCity(city: string): Promise<WeatherPlace | null> {
  const query = city.replace(/\s+/g, ' ').trim().slice(0, 60)
  if (!query) return null
  const key = query.toLowerCase()
  const cached = geocodeCache.get(key)
  if (cached && cached.expiresAt > Date.now()) return cached.value
  const openMeteo = await geocodePlace(query).catch(() => null)
  if (openMeteo) {
    geocodeCache.set(key, { value: openMeteo, expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS })
    return openMeteo
  }
  try {
    const url = `${NOMINATIM_SEARCH_URL}?q=${encodeURIComponent(query)}&format=json&limit=1&accept-language=ar`
    const response = await fetch(url, {
      headers: { 'User-Agent': OPENSTREETMAP_USER_AGENT, Accept: 'application/json' },
      signal: AbortSignal.timeout(PLACES_TIMEOUT_MS),
    })
    if (!response.ok) return null
    const data: unknown = await response.json()
    const first = Array.isArray(data) && data.length ? data[0] as JsonRecord : null
    const latitude = Number(first?.lat)
    const longitude = Number(first?.lon)
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
    const display = typeof first?.display_name === 'string' ? first.display_name.split(',')[0].trim() : query
    const place: WeatherPlace = { latitude, longitude, name: display || query }
    geocodeCache.set(key, { value: place, expiresAt: Date.now() + GEOCODE_CACHE_TTL_MS })
    return place
  } catch {
    return null
  }
}

// استعلامات متتالية بدل بلوك الاتحاد (قوسين): بعض مرايا Overpass بترفض شكل الاتحاد
// وترجّع صفحة XML بخطأ، فالطريقة دي بتشتغل على كل المرايا.
function overpassQuery(filters: string[], latitude: number, longitude: number, radiusMeters: number): string {
  const parts = filters.map(filter => {
    const [key, value] = filter.split('=')
    return `nwr["${key}"="${value}"](around:${radiusMeters},${latitude},${longitude});`
  })
  return `[out:json][timeout:8];\n${parts.join('\n')}\nout center ${PLACES_MAX_RESULTS * 8};`
}

async function queryOverpassOnce(mirror: string, query: string, latitude: number, longitude: number, radiusMeters: number): Promise<NearbyPlace[]> {
  const response = await fetch(mirror, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain', 'User-Agent': OPENSTREETMAP_USER_AGENT, Accept: 'application/json' },
    body: query,
    signal: AbortSignal.timeout(PLACES_TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`status ${response.status}`)
  const text = await response.text()
  if (!text.trim().startsWith('{')) throw new Error('not json')
  const data = JSON.parse(text) as JsonRecord
  const elements = Array.isArray(data.elements) ? data.elements as JsonRecord[] : []
  const places: NearbyPlace[] = []
  for (const element of elements) {
    const tags = element.tags && typeof element.tags === 'object' ? element.tags as JsonRecord : null
    const name = typeof tags?.name === 'string' ? tags.name.trim() : ''
    const center = element.center && typeof element.center === 'object' ? element.center as JsonRecord : null
    const lat = Number(element.lat ?? center?.lat)
    const lon = Number(element.lon ?? center?.lon)
    if (!name || !Number.isFinite(lat) || !Number.isFinite(lon)) continue
    places.push({
      name,
      latitude: lat,
      longitude: lon,
      distanceKm: Math.round(haversineKm(latitude, longitude, lat, lon) * 10) / 10,
    })
  }
  const within = places.filter(place => place.distanceKm <= radiusMeters / 1000 + 0.5)
  if (!within.length) throw new Error('empty')
  return within
}

// بنسأل كل المرايا في نفس الوقت وأول رد سليم بيكسب: المرايا المجانية بتبطأ أو تفشل
// بشكل متقطع، والانتظار ورا واحدة ورا التانية كان بيخلي الرد يعدّي وقته.
// خطة تانية لما Overpass يرفض: OSM API العادي بيرجّع بيانات الخريطة في مربع إحداثيات
// (حد أقصى ٠٫٢٥ درجة مربعة)، وبنفلتر منها العقد اللي عليها الوسم المطلوب واسم.
async function queryOsmApi(filters: string[], latitude: number, longitude: number, radiusMeters: number): Promise<NearbyPlace[]> {
  const dLat = radiusMeters / 111320
  const dLon = radiusMeters / (111320 * Math.max(0.2, Math.cos((latitude * Math.PI) / 180)))
  const bbox = [longitude - dLon, latitude - dLat, longitude + dLon, latitude + dLat].map(value => value.toFixed(5)).join(',')
  const response = await fetch(`https://api.openstreetmap.org/api/0.6/map?bbox=${bbox}`, {
    headers: { 'User-Agent': OPENSTREETMAP_USER_AGENT, Accept: 'application/xml' },
    signal: AbortSignal.timeout(PLACES_TIMEOUT_MS + 4000),
  })
  if (!response.ok) throw new Error(`status ${response.status}`)
  const xml = await response.text()
  const wanted = filters.map(filter => filter.split('='))
  const places: NearbyPlace[] = []
  const nodeRe = /<node[^>]*lat="(-?[\d.]+)"[^>]*lon="(-?[\d.]+)"[^>]*>([\s\S]*?)<\/node>/g
  let match: RegExpExecArray | null
  while ((match = nodeRe.exec(xml)) !== null) {
    const lat = Number(match[1])
    const lon = Number(match[2])
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
    const body = match[3]
    const nameMatch = /k="name"[^>]*v="([^"]+)"/.exec(body)
    if (!nameMatch) continue
    const hit = wanted.some(([key, value]) => body.includes(`k="${key}" v="${value}"`))
    if (!hit) continue
    places.push({
      name: nameMatch[1].trim(),
      latitude: lat,
      longitude: lon,
      distanceKm: Math.round(haversineKm(latitude, longitude, lat, lon) * 10) / 10,
    })
  }
  const within = places.filter(place => place.distanceKm <= radiusMeters / 1000 + 0.5)
  if (!within.length) throw new Error('empty')
  return within
}

async function queryOverpass(filters: string[], latitude: number, longitude: number, radiusMeters: number): Promise<NearbyPlace[]> {
  const query = overpassQuery(filters, latitude, longitude, radiusMeters)
  const attempts: Promise<NearbyPlace[]>[] = OVERPASS_MIRRORS.map(mirror => queryOverpassOnce(mirror, query, latitude, longitude, radiusMeters))
  // OSM API بيشارك في نفس السباق: لو المرايا بطيئة أو رافضة بيرد هو الأول.
  attempts.push(queryOsmApi(filters, latitude, longitude, radiusMeters))
  try {
    const places = await Promise.any(attempts)
    return places.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, PLACES_MAX_RESULTS)
  } catch {
    // محاولة تانية بعد وقفة قصيرة: المرايا المجانية بترفض الطلبات المتلاحقة أحيانًا
    await new Promise(resolve => setTimeout(resolve, 600))
    try {
      const retry = OVERPASS_MIRRORS.slice(0, 2).map(mirror => queryOverpassOnce(mirror, query, latitude, longitude, radiusMeters))
      const places = await Promise.any(retry)
      return places.sort((a, b) => a.distanceKm - b.distanceKm).slice(0, PLACES_MAX_RESULTS)
    } catch {
      return []
    }
  }
}

async function nearbyAnswer(body: JsonRecord): Promise<Response> {
  const term = normalizePlaceTerm(body.term)
  const filters = placeFiltersFor(term)
  if (!filters.length) return json(200, { error: 'unsupported_term' })
  let cityName = normalizePlaceTerm(body.city)
  let latitude = Number(body.latitude)
  let longitude = Number(body.longitude)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
    const place = await geocodeCity(cityName)
    if (!place) return json(200, { error: 'geocode_failed' })
    latitude = place.latitude
    longitude = place.longitude
    cityName = cityName || place.name
  }
  // بنوسّع النطاق بالتدريج: ٥ كم، وبعدها ١٠، وبعدها ٢٠. أول نطاق بيرجّع نتيجة هو اللي بيتقال،
  // والعميل بيقول للمستخدم إن النتيجة على بُعد كام. لو مفيش حاجة خالص بيرجع no_places مع النطاق
  // الأكبر عشان الرد يقول للمستخدم بصراحة إن مفيش مكان مسجّل على الخريطة قريب.
  for (const radiusMeters of PLACES_RADIUS_STEPS) {
    const cacheKey = `${filters.join('|')}@${latitude.toFixed(3)},${longitude.toFixed(3)},${radiusMeters}`
    const cached = nearbyCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) {
      return json(200, { places: cached.value, latitude, longitude, city: cityName, radiusMeters })
    }
    const places = await queryOverpass(filters, latitude, longitude, radiusMeters)
    if (places.length) {
      nearbyCache.set(cacheKey, { value: places, expiresAt: Date.now() + PLACES_CACHE_TTL_MS })
      return json(200, { places, latitude, longitude, city: cityName, radiusMeters })
    }
  }
  return json(200, { error: 'no_places', radiusMeters: PLACES_RADIUS_STEPS[PLACES_RADIUS_STEPS.length - 1] })
}

async function geocodeAnswer(body: JsonRecord): Promise<Response> {
  const place = await geocodeCity(normalizePlaceTerm(body.city))
  if (!place) return json(200, { error: 'geocode_failed' })
  return json(200, { latitude: place.latitude, longitude: place.longitude, name: place.name })
}

export async function handleRequest(request: Request): Promise<Response> {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json(405, { error: 'method_not_allowed' })

  const body = await readJson(request).catch(() => null)
  if (body?.action === 'health') {
    return json(200, {
      enabled: Boolean(Deno.env.get('GROQ_API_KEY')),
      model: chatModel,
    })
  }

  const userId = await authenticatedUserId(request)
  if (!userId) return json(401, { error: 'unauthorized' })
  if (body?.action === 'chat') {
    const usage = await withinUsageLimit(userId, body.action)
    if (!usage.allowed) return limited(usage.retryAfter)
    return rewriteAnswer(body)
  }
  if (body?.action === 'weather') return weatherAnswer(body)
  if (body?.action === 'nearby') return nearbyAnswer(body)
  if (body?.action === 'geocode') return geocodeAnswer(body)
  return json(400, { error: 'invalid_action' })
}

if (import.meta.main) {
  Deno.serve(handleRequest)
}
