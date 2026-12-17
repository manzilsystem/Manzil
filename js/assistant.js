// @ts-check
// عم عبده البواب — a local, deterministic assistant. Answers are computed from
// `state`; authenticated sessions may optionally persist the conversation history.

const ASSISTANT_NAME = 'عم عبده البواب';
const ASSISTANT_MONTHS = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
const ASSISTANT_CASH_LABELS = Object.freeze({
    main: 'الخزنة الرئيسية',
    development: 'صندوق التطوير',
    emergency: 'صندوق الصيانة الطارئة'
});
const ASSISTANT_TYPING_DELAY_MS = 0;
const ASSISTANT_HISTORY_LIMIT = 30;
const ASSISTANT_MAX_MESSAGE_LENGTH = 1000;
const ASSISTANT_TIME_HINT = /(يناير|فبراير|مارس|ابريل|مايو|يونيو|يوليو|اغسطس|سبتمبر|اكتوبر|نوفمبر|ديسمبر|20[0-9]{2}|الشهر|شهر|(?:^|\s)(?:السنه|سنه|عام)(?:\s|$)|النهارده|دلوقتي|حاليا|كل الفتره|كل الفترات|كل الشهور|من البدايه|من البداية|من بداية السنه|من اول السنه|السنه اللي فاتت|العام اللي فات)/;
const ASSISTANT_DAY_WORD = /(?:النهارده|انهارده|اليوم|امبارح|امس|البارحه|الاسبوع (?:ده|دا|الحالي)|اخر (?:7|سبعه) ايام)/;
const ASSISTANT_RESIDENT_FOLLOWUP = /^(هو|هي|وده|دي|وكمان|ودوره|ومن زمان|ولحد دلوقتي|ولحد حاليا|وعليه)|(?:اخر دفع(?:ه|ات)|اخر ايصال|دفع(?:ت)? امتي).*(?:ليها|ليه|بتاعها|بتاعه)|^(?:طب\s+)?و?(?:دفع|دفعت) امتي(?:\s|$)|^(?:طب\s+)?(?:وايه|ايه) اخر دفع(?:ه|ات)(?:\s|$)/;
const ASSISTANT_PREVIOUS_MONTH = /(?:الشهر الماضي|الشهر اللي فات|الشهر اللى فات|الشهر الفات|الشهر السابق|شهر ماضي|الشهر اللي قبل|الشهر اللى قبل|(?:يناير|فبراير|مارس|ابريل|مايو|يونيو|يوليو|اغسطس|سبتمبر|اكتوبر|نوفمبر|ديسمبر)\s+(?:الماضي|اللي فات|اللى فات|السابق))/;
const ASSISTANT_PREVIOUS_YEAR = /(?:السنه اللي فاتت|السنه اللى فاتت|العام اللي فات|العام اللى فات|السنه سابقه|العام سابق)/;
const ASSISTANT_THOUSAND_WORD = /(?<!\p{L})(?:الاف|آلاف|الف)(?!\p{L})/u;
const ASSISTANT_MILLION_WORD = /(?<!\p{L})(?:مليون|مليونات)(?!\p{L})/u;
const ASSISTANT_CHAT_STORAGE_PREFIX = 'manzil-assistant-chat';
const ASSISTANT_CONTEXT_STORAGE_PREFIX = 'manzil-assistant-context';
const ASSISTANT_CLEARED_STORAGE_PREFIX = 'manzil-assistant-cleared';

const ASSISTANT_FOLLOWUPS = Object.freeze({
    summary: ['مصروفات الشهر', 'مين عليه متأخرات؟', 'رصيد الخزنة كام؟'],
    executive: ['مقارنة الشهر', 'أكبر المصروفات', 'مين عليه متأخرات؟'],
    change_alerts: ['ملخص الشهر', 'مقارنة الشهر', 'أكبر المصروفات'],
    income: ['مصروفات نفس الفترة', 'الإعفاءات والتخفيضات', 'مين عليه متأخرات؟'],
    expenses: ['تحصيل نفس الفترة', 'رصيد الخزنة كام؟', 'ملخص الشهر'],
    cashbox: ['آخر الحركات', 'ملخص الشهر', 'مين عليه متأخرات؟'],
    arrears: ['الإعفاءات والتخفيضات', 'تحصيل الشهر', 'رصيد الخزنة كام؟'],
    top_arrears: ['مين عليه متأخرات؟', 'تحصيل الشهر', 'رصيد الخزنة كام؟'],
    adjustments: ['ملخص الشهر', 'مين عليه متأخرات؟'],
    recent: ['رصيد الخزنة كام؟', 'تحصيل الشهر'],
    resident: ['مين عليه متأخرات؟', 'ملخص الشهر'],
    building: ['ملخص الشهر', 'مين عليه متأخرات؟'],
    reports: ['ملخص الشهر', 'تحصيل الشهر'],
    comparison: ['مصروفات الشهر', 'تحصيل الشهر'],
    notices: ['ملخص الشهر', 'آخر الحركات'],
    help: ['ملخص الشهر', 'رصيد الخزنة كام؟'],
    knowledge: ['إزاي أستخدم التقارير؟', 'مين يقدر يشوف البيانات؟'],
    app_guide: ['إزاي أغير الإعدادات؟', 'وريني التقارير'],
    settings: ['طرق الدفع المتاحة', 'إزاي أستخدم النسخ الاحتياطي؟'],
    backup: ['بيانات العمارة', 'إزاي أستخدم التقارير؟'],
    greeting: ['ملخص الشهر', 'مين عليه متأخرات؟'],
    thanks: ['ملخص الشهر', 'رصيد الخزنة كام؟'],
    unknown: ['ملخص الشهر', 'مين عليه متأخرات؟']
});

const ASSISTANT_FOLLOWUPS_OWNER = Object.freeze({
    my_bill: ['إيصالاتي', 'آخر يوم للدفع كام؟', 'عليّا متأخرات؟'],
    my_receipts: ['عليّا كام الشهر ده؟', 'إعلانات المبنى'],
    my_due_date: ['عليّا كام الشهر ده؟', 'أقدر أدفع بإيه؟'],
    payment_methods: ['آخر يوم للدفع كام؟', 'رقم المدير'],
    payment_breakdown: ['تحصيل الشهر', 'مقارنة التحصيل'],
    my_notifications: ['إعلانات المبنى', 'عليّا كام الشهر ده؟'],
    notices: ['إشعاراتي', 'رقم المدير'],
    contact: ['أقدر أدفع بإيه؟', 'عليّا كام الشهر ده؟'],
    my_adjustments: ['عليّا كام الشهر ده؟', 'إيصالاتي'],
    greeting: ['عليّا كام الشهر ده؟', 'إيصالاتي'],
    thanks: ['عليّا كام الشهر ده؟', 'إعلانات المبنى'],
    help: ['عليّا كام الشهر ده؟', 'آخر يوم للدفع كام؟'],
    knowledge: ['إيصالاتي', 'رقم المدير'],
    owner_scope: ['عليّا كام الشهر ده؟', 'إيصالاتي'],
    unknown: ['عليّا كام الشهر ده؟', 'إعلانات المبنى']
});

let assistantContext = { period: null, residentId: null };
let assistantChat = [];
let assistantNoticeDraft = null;
let assistantOperationDraft = null;
let assistantOperationContext = null;
let assistantMutationDraft = null;
let assistantResidentEntryDraft = null;
let assistantRemoteHydrated = false;
let assistantRemoteHydrating = false;
let assistantRemoteWriteQueue = Promise.resolve();
let assistantRemoteClearFailed = false;
let assistantChatRevision = 0;
let assistantRemoteHydrationId = 0;
let assistantViewportListenersBound = false;
const ASSISTANT_OPERATION_PAYMENT_METHODS = Object.freeze({
    cash: 'نقدي',
    wallet: 'محفظة إلكترونية',
    instapay: 'InstaPay',
    bank_transfer: 'تحويل بنكي'
});

const ASSISTANT_CONFIRM_WORDS = /^(?:اكد(?: التسجيل| الحفظ| العملية| التحصيل| المصروف)?|اعتمد(?: التسجيل| العملية)?|نفذ(?: التسجيل| العملية)?|سجلها|سجل التحصيل|سجل المصروف|احفظها|موافق(?: على التسجيل)?|موافقه|ايوه|ايوا|نعم|تمام)$/;
const ASSISTANT_CANCEL_WORDS = /^(?:الغاء|الغاء العملية|الغاء المسودة|الغاء الاعلان|الغ|لا خلاص|مش عايز|مش عاوز|بلاش|وقف)$/;
const ASSISTANT_RECONCILE_WORDS = /^(?:تحققت من السجل|تحققت من التدقيق|تحققت من العملية|راجعت السجل|راجعت التدقيق|راجعت العملية)$/;
const ASSISTANT_OPERATION_CATEGORIES = Object.freeze({
    electricity: 'كهرباء',
    elevator: 'صيانة أسانسير',
    cleaning: 'نظافة',
    plumbing: 'أعمال سباكة وصنايعي',
    other: 'أخرى'
});

function assistantGlobalFunction(name) {
    if (typeof window !== 'undefined' && typeof window[name] === 'function') return window[name];
    if (typeof globalThis !== 'undefined' && typeof globalThis[name] === 'function') return globalThis[name];
    return null;
}

function parseAssistantPaymentMethod(normalized) {
    if (/(?:نقد|كاش|كاشه|كاشي|يد بيد)/.test(normalized)) return 'cash';
    if (/(?:محفظه|فودافون|اورنج كاش|اتصالات كاش|الكتروني)/.test(normalized)) return 'wallet';
    if (/(?:انستا باي|انستاباي|instapay)/i.test(normalized)) return 'instapay';
    if (/(?:تحويل بنكي|تحويل للبنك|حساب بنكي|البنك)/.test(normalized)) return 'bank_transfer';
    return null;
}

function parseAssistantCashAccount(normalized) {
    if (/(?:صندوق التطوير|التطوير)/.test(normalized)) return 'development';
    if (/(?:صندوق الصيانه الطارئه|الصيانه الطارئه|الطوارئ|طوارئ)/.test(normalized)) return 'emergency';
    if (/(?:الخزنه الرئيسيه|الخزنه|الخزينة|الرئيسيه|الرئيسية)/.test(normalized)) return 'main';
    return null;
}

function parseAssistantExpenseCategory(normalized) {
    if (/(?:كهرب|عداد|نور)/.test(normalized)) return ASSISTANT_OPERATION_CATEGORIES.electricity;
    if (/(?:اسانسير|مصعد)/.test(normalized)) return ASSISTANT_OPERATION_CATEGORIES.elevator;
    if (/(?:نظاف|عامل النظافه)/.test(normalized)) return ASSISTANT_OPERATION_CATEGORIES.cleaning;
    if (/(?:سباك|سباگه|صنايعي)/.test(normalized)) return ASSISTANT_OPERATION_CATEGORIES.plumbing;
    return ASSISTANT_OPERATION_CATEGORIES.other;
}

function parseAssistantOperationReason(raw) {
    const match = String(raw || '').match(/(?:بسبب|علشان|عشان|السبب)\s*[:：-]?\s*(.+)$/i);
    if (!match) return '';
    return String(match[1] || '')
        .replace(/\s+(?:عن|فى|في|لشهر|شهر)\s+(?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر)(?:\s+20\d{2})?.*$/i, '')
        .trim();
}

function isValidAssistantIsoDate(value) {
    const date = String(value || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    const parsed = new Date(`${date}T00:00:00.000Z`);
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

function parseAssistantResidentCommand(raw, normalized, now = appNow(), targetResident = null) {
    const assistantLegacyResidentWord = '\u0633\u0627\u0643\u0646';
    const hasResidentWord = normalized.includes(assistantLegacyResidentWord) || /مالك/.test(normalized);
    const hasAddUnitCommand = /(?:اضف|ضيف|ادخل|إدخل)\s+(?:شقه|وحده)/.test(normalized);
    const hasEditUnitCommand = /(?:عدل|عدّل|غير|غيّر|حدّث|حدث|تعديل|تحديث).*(?:شقه|وحده|بيانات)/.test(normalized);
    if (!/(?:اضف|ضيف|سجل|سجّل|ادخل|إدخل|عدل|عدّل|غير|غيّر|حدّث|حدث|تعديل|تحديث)/.test(normalized) || (!hasResidentWord && !hasAddUnitCommand && !hasEditUnitCommand)) return null;
    if (/(?:تحصيل|دفعة|دفعه|استلام|قبض|مصروف|فاتوره|فاتورة|اعفاء|إعفاء|تخفيض|خصم|تسويه|تسوية)/.test(normalized)) return null;
    const apartmentMatch = normalized.match(/(?:شقه|وحده)\s*(?:رقم\s*)?(\d{1,4})/);
    const nameMatch = String(raw).match(new RegExp(`(?:${assistantLegacyResidentWord}|مالك)\\s+(.+?)(?=\\s+(?:شقه|شقة|وحده|وحدة)(?:\\s|$))`, 'i'));
    const name = nameMatch ? nameMatch[1].replace(/[،,:-]+$/, '').trim() : '';
    const tenantPhoneMatch = String(raw).match(/(?:هاتف|تليفون|موبايل)\s+(?:المستأجر|المستاجر|مستأجر|مستاجر)\s*[:：-]?\s*([+\d٠-٩۰-۹][\d٠-٩۰-۹\s-]{7,})/i);
    const tenantNameMatch = String(raw).match(/اسم\s+المستأجر\s*[:：-]?\s*([^،,\n]+?)(?=\s+(?:هاتف|تليفون|موبايل|شقة|وحدة|اشتراك|شهر|بداية\s+(?:الإيجار|الايجار)|نهاية\s+(?:الإيجار|الايجار))|[،,\n]|$)/i);
    const phoneMatch = tenantPhoneMatch ? null : String(raw).match(/(?:هاتف|تليفون|موبايل|رقم\s+الموبايل)\s*[:：-]?\s*([+\d٠-٩۰-۹][\d٠-٩۰-۹\s-]{7,})/i);
    const tenantName = tenantNameMatch ? tenantNameMatch[1].replace(/[،,:؛-]+$/, '').trim() : '';
    const normalizeDateDigits = value => String(value || '').replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776));
    const leaseStartMatch = String(raw).match(/(?:بداية\s+الإيجار|بداية\s+الايجار)\s*[:：-]?\s*([^\s،,؛]+)/i);
    const leaseEndMatch = String(raw).match(/(?:نهاية\s+الإيجار|نهاية\s+الايجار)\s*[:：-]?\s*([^\s،,؛]+)/i);
    const leaseStart = leaseStartMatch ? normalizeDateDigits(leaseStartMatch[1].replace(/[.،,؛]+$/, '')) : '';
    const leaseEnd = leaseEndMatch ? normalizeDateDigits(leaseEndMatch[1].replace(/[.،,؛]+$/, '')) : '';
    const normalizePhone = value => String(value || '').replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776));
    const amountMatch = normalized.match(/(?:اشتراك|شهري|بقيمة)\s+(.+?)(?=\s+(?:جنيه|ج\.م|جم|ج)(?:\s|$))/i);
    const amount = amountMatch ? assistantParsedAmount(amountMatch[1]) : null;
    const period = resolveAssistantPeriodWithContext(raw, now);
    const isEdit = /(?:عدل|عدّل|غير|غيّر|حدّث|حدث|تعديل|تحديث)/.test(normalized);
    if (!apartmentMatch && (hasAddUnitCommand || hasEditUnitCommand)) {
        return hasEditUnitCommand
            ? {
                type: 'resident_edit', residentId: targetResident?.id || null,
                name: targetResident?.name || '', apartmentNumber: targetResident?.apartmentNumber || '',
                phone: phoneMatch ? normalizePhone(phoneMatch[1]) : '',
                tenantName,
                tenantPhone: tenantPhoneMatch ? normalizePhone(tenantPhoneMatch[1]) : '',
                leaseStart, leaseEnd,
                residentLeaseStart: targetResident?.leaseStart || '',
                residentLeaseEnd: targetResident?.leaseEnd || '',
                residentRented: targetResident?.isRented === true, amount,
                billingStartMonth: period && period.type === 'month' && hasAssistantTimeHint(raw) ? period.label : '', raw
            }
            : { type: 'resident', name: '', apartmentNumber: '', phone: '', amount: null, billingStartMonth: '', raw };
    }
    if (!apartmentMatch) return null;
    if (isEdit) {
        return {
            type: 'resident_edit', residentId: targetResident?.id || null,
            name: targetResident?.name || name, apartmentNumber: targetResident?.apartmentNumber || apartmentMatch[1],
            phone: phoneMatch ? normalizePhone(phoneMatch[1]) : '',
            tenantName,
            tenantPhone: tenantPhoneMatch ? normalizePhone(tenantPhoneMatch[1]) : '',
            leaseStart, leaseEnd,
            residentLeaseStart: targetResident?.leaseStart || '',
            residentLeaseEnd: targetResident?.leaseEnd || '',
            residentRented: targetResident?.isRented === true,
            amount, billingStartMonth: period && period.type === 'month' && hasAssistantTimeHint(raw) ? period.label : '', raw
        };
    }
    return {
        type: 'resident', name, apartmentNumber: apartmentMatch[1],
        phone: phoneMatch ? normalizePhone(phoneMatch[1]) : '',
        amount, billingStartMonth: period && period.type === 'month' ? period.label : '', raw
    };
}

function parseAssistantOperationPurpose(normalized) {
    if (/(?:سداد تسويه|دفعة تسويه|تسويه|تسوية)/.test(normalized)) return 'settlement';
    if (/(?:تطوير|تحسين)/.test(normalized)) return 'development';
    if (/(?:صيانه طارئه|صيانة طارئة|طوارئ)/.test(normalized)) return 'emergency';
    if (/(?:غرض اخر|غرض تاني|اخرى|أخرى)/.test(normalized)) return 'other';
    return 'subscription';
}

function assistantIdentityKey() {
    if (typeof currentUserRole !== 'undefined' && currentUserRole === 'owner') {
        return `owner-${String(currentResidentId || 'none')}`;
    }
    const userId = typeof activeSession !== 'undefined' && typeof activeSession?.user?.id === 'string'
        ? activeSession.user.id
        : '';
    if (typeof currentUserRole !== 'undefined' && currentUserRole === 'manager' && userId) {
        return `manager-${encodeURIComponent(userId)}`;
    }
    return 'manager';
}

function assistantCurrentAuthIdentity() {
    const building = typeof activeBuildingId === 'string' && activeBuildingId ? activeBuildingId : 'local';
    const userId = typeof activeSession !== 'undefined' && typeof activeSession?.user?.id === 'string'
        ? activeSession.user.id
        : 'anonymous';
    return `${building}:${assistantIdentityKey()}:${userId}`;
}

function assistantStorageKeys() {
    const building = typeof activeBuildingId === 'string' && activeBuildingId ? activeBuildingId : 'local';
    const scope = `${building}:${assistantIdentityKey()}`;
    return {
        chat: `${ASSISTANT_CHAT_STORAGE_PREFIX}:${scope}`,
        context: `${ASSISTANT_CONTEXT_STORAGE_PREFIX}:${scope}`,
        cleared: `${ASSISTANT_CLEARED_STORAGE_PREFIX}:${scope}`,
        superseded: `${ASSISTANT_CHAT_STORAGE_PREFIX}-superseded:${scope}`
    };
}

function hasAssistantTimeHint(text) {
    const normalized = normalizeAssistantArabic(text)
        .replace(/(?:شقه|وحده|رقم)\s*20[0-9]{2}/g, ' ');
    return ASSISTANT_TIME_HINT.test(normalized);
}

function assistantFollowsResident(text) {
    return ASSISTANT_RESIDENT_FOLLOWUP.test(normalizeAssistantArabic(text));
}

/**
 * Sentences that open with a building-level money word («صرفنا كام…»، «إجمالي المتأخرات…»،
 * «فلوس الصيانة…») are about the building, not about a resident whose name shares a word with them.
 */
const ASSISTANT_BUILDING_MONEY_OPENER = /^(?:ال)?(?:مصروف|مصروفات|مصاريف|منصرف|اتصرف|صرفنا|صرفت|صرفوا|صرف|اجمالي|مجموع|تحصيل|تحصيلات|ايراد|دخل|وارد|خزنه|صندوق|رصيد|سيوله|فلوس|متاخرات|متاخر|مديون|نسبه|صافي|ملخص)/;

function assistantOpensAsBuildingMoneyQuestion(normalized) {
    return ASSISTANT_BUILDING_MONEY_OPENER.test(String(normalized || '').trim());
}

/** True when the sentence names a month explicitly, so «اللي فات» is not the only time reference. */
function assistantNamesExplicitMonth(normalized) {
    const spoken = String(normalized || '');
    return getAssistantMonthNames().some(name => spoken.includes(normalizeAssistantArabic(name)));
}

/** «أكتر من ١٠٠٠» على المتأخرات: رقم حد أدنى، مش مقارنة بين شهرين. */
function parseAssistantArrearsThreshold(normalized) {
    // «أكتر من ألف» بيتقال أكتر من «أكتر من ١٠٠٠»، فالكلمات بتتحسب زي الأرقام.
    const match = String(normalized || '').match(/(?:اكتر من|اكثر من|اكبر من|فوق|يزيد عن|زود عن)\s*(?:ال)?(الفين|الف|\d[\d,٬]*)/);
    if (!match) return null;
    const token = match[1];
    const value = token === 'الف' ? 1000 : token === 'الفين' ? 2000 : Number(token.replace(/[^0-9]/g, ''));
    return Number.isFinite(value) && value > 0 ? value : null;
}

/** «مين دفع أكتر من ٥٠٠؟» فلتر على الدفعات نفسها، مش على المتأخرات. */
function isAssistantPaymentThresholdQuestion(normalized) {
    const spoken = String(normalized || '');
    if (!/(?:دفع|دفعوا|سدد|سددوا|حصلنا|اتحصل|تحصيل)/.test(spoken)) return false;
    if (/(?:متاخر|متاخرات|مديون|مستحق)/.test(spoken)) return false;
    return parseAssistantArrearsThreshold(spoken) !== null;
}

function isAssistantArrearsThresholdQuestion(normalized) {
    const spoken = String(normalized || '');
    if (!/(?:متاخر|متاخرات|مديون|مستحق|عليه|عليها|عليهم|فلوس)/.test(spoken)) return false;
    return parseAssistantArrearsThreshold(spoken) !== null;
}

function resolveAssistantPeriodWithContext(text, now = appNow()) {
    if (!hasAssistantTimeHint(text) && assistantContext.period) return assistantContext.period;
    return resolveAssistantPeriod(text, now);
}

function readAssistantStorage(key) {
    try {
        const raw = sessionStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
    } catch {
        return null;
    }
}

// An empty transcript means two different things: nothing was ever saved, or the user deliberately cleared
// the chat. The second one is sticky, so it gets its own marker next to the transcript: the remote store
// keeps it as the conversation's chat epoch, and this device keeps it here in case the clear never synced.
function assistantChatClearedLocally() {
    try {
        return sessionStorage.getItem(assistantStorageKeys().cleared) === '1';
    } catch {
        return false;
    }
}

function markAssistantChatCleared() {
    try {
        sessionStorage.setItem(assistantStorageKeys().cleared, '1');
    } catch {
        /* a full quota or private mode must never break the chat */
    }
}

// A clear wipes the transcript on this device, but that transcript can hold a message the server never
// received, so the wipe keeps a copy under its own key instead of destroying it.
function archiveAssistantChatBeforeClear() {
    try {
        const keys = assistantStorageKeys();
        const current = sessionStorage.getItem(keys.chat);
        if (current && current !== '[]') sessionStorage.setItem(keys.superseded, current);
    } catch {
        /* a full quota must never block the clear */
    }
}

function forgetAssistantChatCleared() {
    try {
        sessionStorage.removeItem(assistantStorageKeys().cleared);
    } catch {
        /* nothing to forget */
    }
}

function persistAssistantContext() {
    const keys = assistantStorageKeys();
    const period = assistantContext.period;
    try {
        sessionStorage.setItem(keys.context, JSON.stringify({
            period: period ? { type: period.type, label: period.label, months: period.months } : null,
            residentId: assistantContext.residentId
        }));
    } catch {
        /* a full quota or private mode must never break the chat */
    }
}

function persistAssistantChat() {
    const keys = assistantStorageKeys();
    try {
        sessionStorage.setItem(keys.chat, JSON.stringify(assistantChat.slice(-ASSISTANT_HISTORY_LIMIT)));
    } catch {
        /* same: the assistant keeps working from memory */
    }
}

function assistantChatStore() {
    return typeof window !== 'undefined' && window.manzilAssistantChatStore
        ? window.manzilAssistantChatStore
        : null;
}

function persistAssistantRemoteMessage(role, body, metadata = {}) {
    const store = assistantChatStore();
    if (!store || typeof store.append !== 'function' || !assistantRemoteHydrated || metadata.greeting) return;
    const identity = assistantCurrentAuthIdentity();
    assistantRemoteWriteQueue = assistantRemoteWriteQueue.then(async () => {
        if (identity !== assistantCurrentAuthIdentity() || assistantRemoteClearFailed) return;
        await store.append(role === 'user' ? 'user' : 'assistant', body, metadata);
    }).catch(error => {
        if (identity === assistantCurrentAuthIdentity()) console.warn('Could not persist assistant chat message:', error);
    });
}

function clearAssistantRemoteHistory() {
    const store = assistantChatStore();
    if (!store || typeof store.clear !== 'function') return Promise.resolve(true);
    const identity = assistantCurrentAuthIdentity();
    assistantRemoteWriteQueue = assistantRemoteWriteQueue.then(async () => {
        if (identity !== assistantCurrentAuthIdentity()) return;
        const cleared = await store.clear();
        if (!cleared) throw new Error('Assistant chat clear was not acknowledged');
        if (identity === assistantCurrentAuthIdentity()) assistantRemoteClearFailed = false;
    }).catch(error => {
        if (identity === assistantCurrentAuthIdentity()) {
            assistantRemoteClearFailed = true;
            console.warn('Could not clear assistant chat history:', error);
        }
    });
    return assistantRemoteWriteQueue.then(() => identity !== assistantCurrentAuthIdentity() || !assistantRemoteClearFailed);
}

async function hydrateAssistantChatFromRemote() {
    const store = assistantChatStore();
    if (!store || typeof store.load !== 'function' || assistantRemoteHydrated || assistantRemoteHydrating) return false;
    assistantRemoteHydrating = true;
    const hydrationId = ++assistantRemoteHydrationId;
    const identity = assistantCurrentAuthIdentity();
    const revision = assistantChatRevision;
    try {
        const history = await store.load();
        if (!history) return false;
        if (hydrationId !== assistantRemoteHydrationId || identity !== assistantCurrentAuthIdentity() || revision !== assistantChatRevision) return false;
        const messages = Array.isArray(history.messages) ? history.messages : [];
        const clearedRemotely = history.cleared === true;
        const clearedLocally = assistantChatClearedLocally();
        if (!messages.length && !clearedRemotely && !clearedLocally) {
            // Nothing is stored remotely yet. That is "never saved", not "cleared": keep the transcript on
            // this device instead of replacing it with an empty one, and persist to the remote store from here.
            assistantRemoteHydrated = true;
            return false;
        }
        if (clearedLocally && messages.length) {
            // The user cleared this chat on this device and the clear never reached the server. Keep the
            // empty transcript and retry the clear: a chat the user deleted must never come back.
            assistantRemoteHydrated = true;
            assistantChat = [];
            assistantContext = { period: null, residentId: null };
            assistantChatRevision += 1;
            persistAssistantChat();
            persistAssistantContext();
            void clearAssistantRemoteHistory();
            return true;
        }
        if (clearedRemotely) archiveAssistantChatBeforeClear();
        assistantChat = messages.map(message => ({
            role: message.sender_type === 'user' ? 'user' : 'bot',
            html: message.sender_type === 'user'
                ? formatAssistantUserText(message.body)
                : assistantStorableHtml(message.body)
        })).filter(message => message.html).slice(-ASSISTANT_HISTORY_LIMIT);
        if (history.context && typeof history.context === 'object') {
            const remoteContext = /** @type {any} */ (history.context);
            assistantContext = {
                period: remoteContext.period && Array.isArray(remoteContext.period.months) ? remoteContext.period : null,
                residentId: typeof remoteContext.residentId === 'string' ? remoteContext.residentId : null
            };
        }
        assistantRemoteHydrated = true;
        if (clearedRemotely) markAssistantChatCleared();
        // Replacing the transcript invalidates any reply still queued from
        // before the load; otherwise it would be appended twice.
        assistantChatRevision += 1;
        persistAssistantChat();
        persistAssistantContext();
        return true;
    } catch (error) {
        if (identity === assistantCurrentAuthIdentity()) console.warn('Could not load assistant chat history:', error);
        return false;
    } finally {
        if (hydrationId === assistantRemoteHydrationId) assistantRemoteHydrating = false;
    }
}

const ASSISTANT_ALLOWED_HTML_TAGS = new Set([
    'p', 'div', 'span', 'strong', 'em', 'b', 'i', 'u', 'ul', 'ol', 'li', 'br',
    'a', 'h4', 'section', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img'
]);

function assistantAllowedHtmlAttribute(name, value) {
    const key = String(name || '').toLowerCase();
    const val = String(value || '');
    if (key === 'class') return /^[\w\s\-:]*$/.test(val);
    if (key === 'title' || key === 'alt' || key.startsWith('aria-')) return /^[^"<>]*$/.test(val);
    if (key === 'dir') return ['ltr', 'rtl', 'auto'].includes(val);
    if (key === 'role') return /^[a-z\- ]+$/i.test(val);
    if (key === 'width' || key === 'height') return /^\d{1,4}$/.test(val);
    if (key === 'decoding' || key === 'loading') return /^[a-z]+$/.test(val);
    if (key === 'href') return /^(?:https?:\/\/|tel:|mailto:|#)/i.test(val);
    // A maps link opens outside the app; the new tab must not get a handle on it.
    if (key === 'target') return val === '_blank';
    if (key === 'rel') return /^(?:noopener|noreferrer|noopener noreferrer)$/.test(val);
    if (key === 'src') return /^(?:\.\/)?icons\/[\w-]+\.(?:png|webp)(?:\?v=[0-9a-f]+)?$/i.test(val);
    if (key === 'style') return /^\s*height:\s*\d{1,3}px;?\s*$/.test(val);
    // Inline handlers are never allowed. The one control the assistant itself renders is reached through
    // the data-action dispatcher, and only this exact action name passes.
    if (key === 'data-on') return val === 'click';
    if (key === 'data-action') return val === 'assistantShareArrearsWhatsApp';
    if (key === 'data-args') return false;
    if (key === 'data-pass') return false;
    if (key.startsWith('data-')) return /^[\w\-]*$/.test(val);
    return false;
}

// The check parses the HTML the way the browser will (inert template), so a quoting trick cannot hide an
// attribute from it: closing the quote inside another attribute's value and then naming an onerror handler
// still parses as a separate attribute. Without a DOM (unit tests) the text scan below stays as the
// fallback, and refuses any tag whose quotes do not close before the next ">".
function isSafeAssistantHtml(html) {
    const value = String(html || '');
    if (/\bjavascript:/i.test(value)) return false;
    if (typeof document !== 'undefined' && document && typeof document.createElement === 'function') {
        const template = document.createElement('template');
        template.innerHTML = value;
        const elements = template.content.querySelectorAll('*');
        for (const element of elements) {
            if (!ASSISTANT_ALLOWED_HTML_TAGS.has(element.localName)) return false;
            for (const attribute of Array.from(element.attributes)) {
                if (!assistantAllowedHtmlAttribute(attribute.name, attribute.value)) return false;
            }
        }
        return true;
    }
    const tags = value.match(/<\s*\/?\s*[a-z][^>]*>/gi) || [];
    for (const tag of tags) {
        if (/["']/.test(tag.replace(/[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*')/g, '').replace(/[\w:-]+\s*=\s*[^\s"'>]+/g, ''))) return false;
        const name = (tag.match(/<\s*\/?\s*([a-z][\w-]*)/i) || [])[1];
        if (!name || !ASSISTANT_ALLOWED_HTML_TAGS.has(name.toLowerCase())) return false;
        const attributes = tag.match(/[\w:-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi) || [];
        for (const attribute of attributes) {
            const separator = attribute.indexOf('=');
            const key = attribute.slice(0, separator).trim();
            const rawValue = attribute.slice(separator + 1).trim();
            const val = rawValue.replace(/^["']|["']$/g, '');
            if (!assistantAllowedHtmlAttribute(key, val)) return false;
        }
    }
    return true;
}

// Chats saved while the assistant controls still used inline handlers: map exactly those three strings to the
// dispatcher form. This only ever runs on assistant-authored markup. A user's own words are never rewritten,
// even when they happen to contain one of these exact strings.
function assistantLegacyHandlerHtml(html) {
    return String(html || '')
        .replace(/\sonclick="assistantShareArrearsWhatsApp\(\)"/g, ' data-on="click" data-action="assistantShareArrearsWhatsApp"');
}

// Live bubbles may contain review/play buttons. Those handlers are bound to
// in-memory drafts or blob URLs, so they must not survive into stored history.
// Keep the readable part of the message instead of dropping it altogether.
function assistantStorableHtml(html, role = 'bot') {
    // Assistant markup saved before the avatars moved to WebP still names the old PNG files.
    const value = role === 'user'
        ? String(html || '')
        : assistantLegacyHandlerHtml(html).replace(/(icons\/assistant-abbah(?:-full)?)\.png/g, '$1.webp');
    if (isSafeAssistantHtml(value)) return value;
    const hadReviewButtons = /class=["'][^"']*assistant-action-(?:confirm|cancel)/i.test(value);
    let neutralized = value.replace(/<\s*button\b[^>]*>[\s\S]*?<\s*\/\s*button\s*>/gi, '');
    if (hadReviewButtons) {
        neutralized += '<p class="assistant-note">صلاحية أزرار المراجعة انتهت في السجل المحفوظ؛ أعد الطلب لو احتجت إتمامها.</p>';
    }
    return isSafeAssistantHtml(neutralized) ? neutralized : assistantEscape(value);
}

function restoreAssistantSession() {
    const keys = assistantStorageKeys();
    const stored = readAssistantStorage(keys.chat);
    assistantChat = Array.isArray(stored)
        ? stored.filter(item => item && (item.role === 'user' || item.role === 'bot')
            && typeof item.html === 'string')
            .map(item => ({
                role: item.role,
                html: assistantStorableHtml(item.html, item.role)
            }))
            .filter(item => item.html)
            .slice(-ASSISTANT_HISTORY_LIMIT)
        : [];
    const context = readAssistantStorage(keys.context);
    assistantContext = {
        period: context && context.period && Array.isArray(context.period.months) ? context.period : null,
        residentId: context && typeof context.residentId === 'string' ? context.residentId : null
    };
}

function resetAssistantSessionForAuthChange() {
    assistantChatRevision += 1;
    assistantRemoteHydrationId += 1;
    assistantRemoteHydrated = false;
    assistantRemoteHydrating = false;
    assistantRemoteClearFailed = false;
    assistantChat = [];
    assistantContext = { period: null, residentId: null };
    assistantNoticeDraft = null;
    assistantOperationDraft = null;
    assistantMutationDraft = null;
    assistantResidentEntryDraft = null;
    clearAssistantOperationContext();
    const modal = document.getElementById('assistantModal');
    if (modal) closeModal('assistantModal');
    const log = document.getElementById('assistantLog');
    if (log) log.innerHTML = '';
    const input = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('assistantInput'));
    if (input) input.value = '';
}

function rememberAssistantContext(text, period, resident) {
    if (hasAssistantTimeHint(text)) assistantContext.period = period;
    assistantContext.residentId = resident ? resident.id : null;
    persistAssistantContext();
}

function buildAssistantFollowUps(answerId, period, customQueries = null) {
    const map = assistantIsOwner() ? ASSISTANT_FOLLOWUPS_OWNER : ASSISTANT_FOLLOWUPS;
    const queries = Array.isArray(customQueries) && customQueries.length ? customQueries : (map[answerId] || map.unknown);
    const label = period && period.type === 'month' ? (typeof displayMonth === 'function' ? displayMonth(period.label) : period.label) : null;
    return queries.slice(0, 3).map(query => {
        const scoped = query.replace(/(نفس الفترة|الشهر)/, label || 'الشهر');
        // الاسم المعروض بأرقام عربية، والطلب نفسه بيفضل زي ما هو عشان المطابقة والبيانات.
        return { label: toArabicDigits(scoped), query: scoped };
    });
}

// سطر الاقتراحات اللي بيجي بعد كل رد: لحد ٣ اقتراحات، كلام عادي مش أزرار، ومن غير
// تكرار للي اتعرض في آخر كام رد. لو الدورة خلصت كل حاجة بتبدأ من الأول تاني بدل ما
// السطر يختفي، عشان كل رد يبقى معاه اقتراحات من غير ما نفس التلاتة تتكرر ورا بعضها.
const ASSISTANT_SUGGESTION_LIMIT = 3;
const ASSISTANT_SUGGESTION_MEMORY = 6;
const ASSISTANT_SUGGESTION_SKIP_IDS = /^(?:greeting)$/;
const ASSISTANT_SUGGESTION_SKIP_SUFFIX = /(?:request|preview)$/;
const ASSISTANT_SUGGESTION_POOL = Object.freeze([
    'ملخص الشهر', 'رصيد الخزنة كام؟', 'مين عليه متأخرات؟', 'مصروفات الشهر',
    'آخر الحركات', 'تحصيل الشهر', 'أكبر المصروفات'
]);
const ASSISTANT_SUGGESTION_POOL_OWNER = Object.freeze([
    'عليّا كام الشهر ده؟', 'إيصالاتي', 'آخر يوم للدفع كام؟', 'إعلانات المبنى', 'رقم المدير'
]);
let assistantSuggestedRecent = [];

function assistantSuggestionKey(value) {
    return normalizeAssistantArabic(value).replace(/[؟?،,.:؛;!]/g, '').trim();
}

function assistantSuggestionPool() {
    return assistantIsOwner() ? ASSISTANT_SUGGESTION_POOL_OWNER : ASSISTANT_SUGGESTION_POOL;
}

function buildAssistantSuggestionsLine(answer) {
    if (!answer || typeof answer !== 'object') return '';
    const id = String(answer.id || '');
    if (!id || ASSISTANT_SUGGESTION_SKIP_IDS.test(id) || ASSISTANT_SUGGESTION_SKIP_SUFFIX.test(id)) return '';
    const own = (Array.isArray(answer.followUps) ? answer.followUps : [])
        .map(item => (item && typeof item === 'object' ? item.label || item.query : item))
        .map(value => String(value || '').trim())
        .filter(Boolean);
    // «ملخص نوفمبر» و«ملخص الشهر» نفس الاقتراح تقريبًا، فبنقارن أول كلمة كمان مش النص بس.
    const head = value => assistantSuggestionKey(value).split(/\s+/)[0] || '';
    const pick = (candidates, recent) => {
        const picked = [];
        for (const query of candidates) {
            const key = assistantSuggestionKey(query);
            const first = head(query);
            if (!key || recent.has(key) || picked.some(item => item.key === key || (first && item.head === first))) continue;
            picked.push({ key, head: first, query });
            if (picked.length >= ASSISTANT_SUGGESTION_LIMIT) break;
        }
        return picked;
    };
    let picked = pick(own.concat(assistantSuggestionPool()), new Set(assistantSuggestedRecent));
    if (!picked.length) {
        assistantSuggestedRecent = [];
        picked = pick(own.concat(assistantSuggestionPool()), new Set());
    }
    if (!picked.length) return '';
    assistantSuggestedRecent = assistantSuggestedRecent.concat(picked.map(item => item.key)).slice(-ASSISTANT_SUGGESTION_MEMORY);
    const items = picked
        .map(item => `<span class="assistant-suggest-item">${assistantEscape(item.query)}</span>`)
        .join('<span class="assistant-suggest-sep" aria-hidden="true">·</span>');
    return `<p class="assistant-suggest"><span class="assistant-suggest-lead">تقدر تسألني كمان عن:</span> ${items}</p>`;
}

function getAssistantMonthNames() {
    return Array.isArray(monthsNames) && monthsNames.length === 12 ? monthsNames : ASSISTANT_MONTHS;
}

function normalizeAssistantArabic(value) {
    return String(value ?? '')
        .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
        .replace(/[أإآٱ]/g, 'ا')
        .replace(/ى/g, 'ي')
        .replace(/ة/g, 'ه')
        .replace(/ؤ/g, 'و')
        .replace(/ئ/g, 'ي')
        .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
        .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
        .replace(/[\u200e\u200f]/g, '')
        .replace(/دلوقتى|دلوقتي|دلوقت/g, 'حاليا')
        .replace(/الفلوس راحت فين|فلوسنا راحت فين|الفلوس اتصرفت فين|اتصرفنا في ايه/g, 'المصاريف')
        .replace(/مين (?:لسه |برضه |برضو )?(?:ما ?|م)(?:دفع|سدد|حول|جاب)(?:ش|وش)|مين مش دافع|مين لسه (?:ما )?(?:دفع|سدد)(?:ش|وش)?|مين اتاخر في (?:ال)?(?:دفع|سداد)/g, 'مين عليه متاخرات')
        .replace(/كام في الخزنه|كام في الصندوق|الخزنه فيها كام/g, 'رصيد الخزنه')
        .replace(/دفعوا ازاي|اتدفعت بايه|دفعنا ازاي|الناس دفعت ازاي/g, 'طرق التحصيل')
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();
}

function assistantEscape(value) {
    if (value === null || value === undefined) return '';
    return String(value).replace(/[&<>"']/g, character => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[character]));
}

const ASSISTANT_NUMBER_WORDS = Object.freeze({
    'واحد': '1', 'واحدة': '1', 'اول': '1', 'أول': '1',
    'اتنين': '2', 'اثنين': '2', 'تنين': '2',
    'تلاته': '3', 'ثلاثه': '3', 'ثلاثة': '3',
    'اربعه': '4', 'أربعه': '4', 'اربعة': '4',
    'خمسه': '5', 'خمسة': '5', 'سته': '6', 'ستة': '6',
    'سبعه': '7', 'سبعة': '7', 'تمانيه': '8', 'ثمانيه': '8', 'ثمانية': '8',
    'تسعه': '9', 'تسعة': '9', 'عشره': '10', 'عشرة': '10',
    'حداشر': '11', 'اتناشر': '12', 'اثناشر': '12'
});

function replaceAssistantNumberWords(value) {
    return String(value || '').replace(/\S+/g, word => ASSISTANT_NUMBER_WORDS[word] || word);
}

function assistantMoney(value) {
    const amount = Number(value);
    const safe = Number.isFinite(amount) ? Math.round(amount * 100) / 100 : 0;
    return typeof fmtMoney === 'function' ? fmtMoney(safe) : `${safe} ج.م`;
}

/** رقم الشقة في كلام عم عبده بالأرقام العربية زي باقي التطبيق، وأرقام التليفونات تفضل لاتينية. */
function assistantApartment(value) {
    const raw = value === null || value === undefined ? '' : String(value).trim();
    if (!raw) return '—';
    return typeof toArabicDigits === 'function' ? toArabicDigits(raw) : raw;
}

function assistantNumber(value) {
    const amount = Number(value);
    const safe = Number.isFinite(amount) ? amount : 0;
    return typeof fmtNum === 'function' ? fmtNum(safe) : String(safe);
}

/** Apartment counts in عم عبده's voice: شقة واحدة، شقتين، 3 شقق (حتى 10)، 11 شقة. Same grammar as arabicCount. */
const ASSISTANT_APARTMENT_FORMS = { zero: 'صفر شقق', one: 'شقة واحدة', two: 'شقتين', few: 'شقق', many: 'شقة' };
const ASSISTANT_OTHER_APARTMENT_FORMS = { zero: 'صفر شقق تانية', one: 'شقة تانية', two: 'شقتين تانيتين', few: 'شقق تانية', many: 'شقة تانية' };
const ASSISTANT_OTHER_APARTMENT_FORMS_FORMAL = { zero: 'صفر شقق أخرى', one: 'شقة أخرى', two: 'شقتين أخريين', few: 'شقق أخرى', many: 'شقة أخرى' };
function assistantApartmentCount(value, forms = ASSISTANT_APARTMENT_FORMS, raw = false) {
    const count = Math.max(0, Math.round(Number(value) || 0));
    if (typeof arabicCount === 'function') return raw ? arabicCountRaw(count, forms) : arabicCount(count, forms);
    return count + ' ' + forms.many;
}

function getAssistantNowLabel(now = appNow()) {
    const names = getAssistantMonthNames();
    return `${names[now.getMonth()]} ${now.getFullYear()}`;
}

function resolveAssistantPeriod(text, now = appNow()) {
    const names = getAssistantMonthNames();
    const normalized = replaceAssistantNumberWords(normalizeAssistantArabic(text))
        .replace(/(?:شقه|وحده|رقم)\s*20[0-9]{2}/g, ' ');
    const yearMatch = normalized.match(/(?:^|[^0-9])(20[0-9]{2})(?:[^0-9]|$)/);
    const explicitYear = yearMatch ? Number(yearMatch[1]) : null;
    const monthMatches = names.map((name, index) => ({
        index,
        position: normalized.indexOf(normalizeAssistantArabic(name))
    })).filter(item => item.position >= 0).sort((a, b) => a.position - b.position);
    let monthIndex = monthMatches.length ? monthMatches[0].index : -1;
    let year = explicitYear || now.getFullYear();

    if (monthIndex < 0) {
        const numericMonth = normalized.match(/(?:شهر|الشهر)\s*(\d{1,2})/);
        if (numericMonth) {
            const candidate = Number(numericMonth[1]);
            if (candidate >= 1 && candidate <= 12) monthIndex = candidate - 1;
        }
    }

    if (monthIndex < 0 && /(كل الفتره|كل الفترات|كل الشهور|من البدايه|من البداية|كل السنين|اجمالي عام|من اول ما بدأنا|من البداية خالص)/.test(normalized)) {
        const seen = new Set();
        (Array.isArray(state.income) ? state.income : []).forEach(row => { if (row.month) seen.add(row.month); });
        (Array.isArray(state.expenses) ? state.expenses : []).forEach(row => { if (row.month) seen.add(row.month); });
        const months = typeof sortMonthLabels === 'function' ? sortMonthLabels(Array.from(seen)) : Array.from(seen);
        return { type: 'all', label: 'كل الفترات', months, year: null, month: null };
    }

    // Relative markers apply even when the sentence also names a month. They
    // used to be skipped entirely as soon as any month name was present.
    if (ASSISTANT_PREVIOUS_MONTH.test(normalized)) {
        const currentMonthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
        if (monthIndex >= 0) {
            const candidate = new Date(year, monthIndex, 1);
            if (candidate.getTime() >= currentMonthStart) candidate.setFullYear(candidate.getFullYear() - 1);
            monthIndex = candidate.getMonth();
            year = candidate.getFullYear();
        } else {
            const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1);
            monthIndex = previous.getMonth();
            year = explicitYear || previous.getFullYear();
        }
    } else if (ASSISTANT_PREVIOUS_YEAR.test(normalized)) {
        if (monthIndex >= 0) {
            year = (explicitYear || now.getFullYear()) - 1;
        } else {
            const previousYear = (explicitYear || now.getFullYear()) - 1;
            const months = names.map(name => `${name} ${previousYear}`);
            return { type: 'year', label: `سنة ${previousYear}`, months, year: previousYear, month: null };
        }
    }

    if (monthIndex < 0) {
        const lastN = normalized.match(/(?:^|\s)اخر\s+(شهرين|\d{1,2}\s*(?:شهور|شهر|اشهر))(?:\s|$)/);
        if (lastN) {
            const count = lastN[1].startsWith('شهرين') ? 2 : Number(lastN[1].replace(/\D/g, ''));
            if (count >= 1 && count <= 24) {
                const months = [];
                for (let step = count - 1; step >= 0; step -= 1) {
                    const date = new Date(now.getFullYear(), now.getMonth() - step, 1);
                    months.push(`${names[date.getMonth()]} ${date.getFullYear()}`);
                }
                return { type: 'all', label: `آخر ${assistantMonthsCount(count)}`, months, year: null, month: null };
            }
        }
    }

    const wantsYear = monthIndex < 0 && (
        Boolean(explicitYear) ||
        /(?:^|\s)(?:السنه|سنه|عام|خلال سنه|هذه السنه|السنه دي)(?:\s|$)/.test(normalized)
    );

    if (wantsYear) {
        const months = names.map(name => `${name} ${year}`);
        return { type: 'year', label: `سنة ${year}`, months, year, month: null };
    }

    if (monthIndex < 0) monthIndex = now.getMonth();
    const month = `${names[monthIndex]} ${year}`;
    return { type: 'month', label: month, months: [month], year, month };
}

function getAssistantIncomeSnapshot(months) {
    const allowed = new Set(Array.isArray(months) ? months : []);
    const rows = (Array.isArray(state.income) ? state.income : []).filter(row => !allowed.size || allowed.has(row.month));
    let cents = 0;
    let subscriptionCents = 0;
    let settlementCents = 0;
    const purposes = new Map();
    rows.forEach(row => {
        const amountCents = typeof toCents === 'function' ? toCents(row.amount) : Math.round((Number(row.amount) || 0) * 100);
        if (amountCents <= 0) return;
        cents += amountCents;
        const code = row.purposeCode || 'subscription';
        const isSubscription = typeof isSubscriptionIncome === 'function' ? isSubscriptionIncome(row) : code === 'subscription';
        if (isSubscription) subscriptionCents += amountCents;
        if (code === 'settlement') settlementCents += amountCents;
        purposes.set(code, (purposes.get(code) || 0) + amountCents);
    });
    const purposeRows = Array.from(purposes.entries())
        .map(([code, value]) => ({
            code,
            label: typeof getIncomePurposeLabel === 'function' ? getIncomePurposeLabel(code) : code,
            cents: value
        }))
        .sort((a, b) => b.cents - a.cents);
    return {
        rows,
        // صف بمبلغ صفر مش دفعة: بيتحسب في العدد كان بيخلي «عدد الدفعات» 5 والتوزيع 4 لنفس الشهر.
        count: rows.filter(row => (Number(row.amount) || 0) > 0).length,
        cents,
        total: cents / 100,
        subscriptionCents,
        subscriptionTotal: subscriptionCents / 100,
        settlementCents,
        settlementTotal: settlementCents / 100,
        otherTotal: (cents - subscriptionCents - settlementCents) / 100,
        purposes: purposeRows
    };
}

function getAssistantPaymentMethodSnapshot(months) {
    const allowed = new Set(Array.isArray(months) ? months : []);
    const methods = new Map();
    (Array.isArray(state.income) ? state.income : [])
        .filter(row => !allowed.size || allowed.has(row.month))
        .forEach(row => {
            const amountCents = typeof toCents === 'function' ? toCents(row.amount) : Math.round((Number(row.amount) || 0) * 100);
            if (amountCents <= 0) return;
            const code = String(row.paymentMethod || 'unknown');
            methods.set(code, (methods.get(code) || 0) + amountCents);
        });
    return Array.from(methods.entries())
        .map(([code, cents]) => ({
            code,
            label: typeof getIncomePaymentMethodLabel === 'function' ? getIncomePaymentMethodLabel(code) : code,
            cents
        }))
        .sort((a, b) => b.cents - a.cents);
}

function getAssistantExpenseSnapshot(months) {
    const allowed = new Set(Array.isArray(months) ? months : []);
    const rows = (Array.isArray(state.expenses) ? state.expenses : []).filter(row => !allowed.size || allowed.has(row.month));
    let cents = 0;
    const categories = new Map();
    rows.forEach(row => {
        const amountCents = typeof toCents === 'function' ? toCents(row.amount) : Math.round((Number(row.amount) || 0) * 100);
        if (amountCents <= 0) return;
        cents += amountCents;
        const category = String(row.category || 'أخرى');
        categories.set(category, (categories.get(category) || 0) + amountCents);
    });
    const categoryRows = Array.from(categories.entries())
        .map(([label, value]) => ({ label, cents: value }))
        .sort((a, b) => b.cents - a.cents);
    return { rows, count: rows.length, cents, total: cents / 100, categories: categoryRows };
}

function getAssistantComparisonPeriods(period, now = appNow()) {
    const names = getAssistantMonthNames();
    const makeYearPeriod = value => ({
        type: 'year', label: `سنة ${value}`, months: names.map(name => `${name} ${value}`), year: value
    });
    if (period && period.type === 'year' && period.year) {
        const year = Number(period.year);
        return { current: makeYearPeriod(year), previous: makeYearPeriod(year - 1) };
    }
    let year = now.getFullYear();
    let monthIndex = now.getMonth();
    if (period && period.type === 'month' && period.label) {
        const match = String(period.label).match(/^(.*?)\s+(20\d{2})$/);
        if (match) {
            const found = names.findIndex(name => normalizeAssistantArabic(name) === normalizeAssistantArabic(match[1]));
            if (found >= 0) monthIndex = found;
            year = Number(match[2]);
        }
    }
    const current = new Date(year, monthIndex, 1);
    const previous = new Date(year, monthIndex - 1, 1);
    const makePeriod = date => {
        const label = `${names[date.getMonth()]} ${date.getFullYear()}`;
        return { type: 'month', label, months: [label], year: date.getFullYear(), month: label };
    };
    return { current: makePeriod(current), previous: makePeriod(previous) };
}

function assistantComparisonLine(label, current, previous) {
    const delta = Math.round((current - previous) * 100) / 100;
    const direction = delta > 0 ? 'زيادة' : delta < 0 ? 'انخفاض' : 'بدون تغيير';
    const value = delta === 0 ? direction : `${direction} ${assistantMoney(Math.abs(delta))}`;
    return assistantRow(label, `${assistantMoney(current)} مقابل ${assistantMoney(previous)} · ${value}`, delta > 0 ? 'warn' : delta < 0 ? 'good' : '');
}

function buildAssistantComparisonAnswer(period, now = appNow()) {
    const periods = getAssistantComparisonPeriods(period, now);
    const currentIncome = getAssistantIncomeSnapshot(periods.current.months).total;
    const previousIncome = getAssistantIncomeSnapshot(periods.previous.months).total;
    const currentExpenses = getAssistantExpenseSnapshot(periods.current.months).total;
    const previousExpenses = getAssistantExpenseSnapshot(periods.previous.months).total;
    const currentNet = currentIncome - currentExpenses;
    const previousNet = previousIncome - previousExpenses;
    let html = assistantComparisonLine('التحصيل', currentIncome, previousIncome);
    html += assistantComparisonLine('المصروفات', currentExpenses, previousExpenses);
    html += assistantComparisonLine('الصافي', currentNet, previousNet);
    html += assistantNote(`المقارنة بين ${periods.current.label} و${periods.previous.label} من السجلات المسجلة فقط.`);
    return { id: 'comparison', title: `مقارنة ${periods.current.label} و${periods.previous.label}`, html };
}

/**
 * A spending question with no period of its own must not come back as a bare zero, and a named
 * category («الصيانة»، «الكهرباء») is almost always asked about the year, not the current month.
 */
function resolveAssistantExpensePeriod(period, rawText, now = appNow(), options = {}) {
    const spoken = normalizeAssistantArabic(rawText);
    const lastNMonths = /(?:اخر|آخر)\s+(?:شهرين|\d+\s*(?:شهور|شهر|اشهر))/.test(spoken);
    if (hasAssistantTimeHint(rawText) || lastNMonths) return { period, widened: false, reason: null };
    // A follow-up («ومصروفاته؟») already carries the month from the conversation. That month is the
    // question, so a zero there is a true answer and the period must not be widened.
    const inherited = assistantContext && assistantContext.period
        && String(assistantContext.period.label || '') === String(period?.label || '');
    if (inherited) return { period, widened: false, reason: null };
    const year = Number(period?.year) || now.getFullYear();
    const yearPeriod = {
        type: 'year', label: `سنة ${year}`, month: null, year,
        months: getAssistantMonthNames().map(name => `${name} ${year}`)
    };
    if (options.alwaysYear) return { period: yearPeriod, widened: true, reason: 'ranking' };
    if (options.expenseCategory) return { period: yearPeriod, widened: true, reason: 'category' };
    const total = getAssistantExpenseSnapshot(Array.isArray(period?.months) ? period.months : []).total;
    if (total > 0) return { period, widened: false, reason: null };
    return { period: yearPeriod, widened: true, reason: 'empty' };
}

/** «علي دفع كام؟» / «حسن عليه كام؟»: الاسم لوحده كلمة عادية، فبنسأل بدل ما نرجّح بكلمة عابرة. */
function buildAssistantResidentOrMoneyAnswer(candidates) {
    const lines = candidates.slice(0, 6).map(resident => `${assistantEscape(assistantApartmentLabel(resident))} · ${assistantEscape(assistantResidentName(resident))}`);
    const title = 'تقصد مين؟';
    let html = assistantNote('الاسم ده لوحده مش كفاية عندي، ومش هخمّن وأقولك رقم غلط.');
    if (lines.length) html += assistantList(lines);
    html += assistantNote('اكتب رقم الشقة («شقة ١١ دفع كام؟») أو الاسم بالكامل، أو قول «مصروف» / «تحصيل» لو السؤال عن العمارة.');
    return { id: 'resident-or-money', title, html };
}

/** «مصروف الكهرباء زاد ليه؟» compares the named category, not the building's whole money picture. */
function buildAssistantCategoryComparisonAnswer(category, period, now = appNow(), categoryTerms = []) {
    const periods = getAssistantComparisonPeriods(period, now);
    // نفس فلتر «صرفنا كام على…»: الصفوف بتتطابق بجذور الكلمات اللي المدير قالها فعلاً
    // («موتور»، «دهان»، «لمبات»)، مش باسم التصنيف بس، عشان المقارنة ماتجمعش بنود بند تاني.
    const filterTerms = Array.isArray(categoryTerms) && categoryTerms.length ? categoryTerms : [category];
    const rowsFor = months => (Array.isArray(state.expenses) ? state.expenses : []).filter(row => {
        if (Array.isArray(months) && months.length && !months.includes(row.month)) return false;
        const text = normalizeAssistantArabic(`${row.category || ''} ${row.title || ''}`);
        return filterTerms.some(term => assistantExpenseTermMatches(text, term));
    });
    const totalOf = rows => rows.reduce((sum, row) => sum + assistantCents(row.amount), 0) / 100;
    const currentRows = rowsFor(periods.current.months);
    const previousRows = rowsFor(periods.previous.months);
    const title = `مصروف ${category} · مقارنة ${periods.current.label} و${periods.previous.label}`;
    let html = assistantComparisonLine(`مصروف ${category}`, totalOf(currentRows), totalOf(previousRows));
    html += assistantRow('عدد البنود', `${assistantNumber(currentRows.length)} مقابل ${assistantNumber(previousRows.length)}`);
    const lines = [];
    currentRows.forEach(row => lines.push(`${assistantEscape(periods.current.label)} · ${assistantEscape(row.title || row.category || 'مصروف')}${row.date ? ` · ${assistantDateLabel(row.date)}` : ''} — <strong>${assistantEscape(assistantMoney(row.amount))}</strong>`));
    previousRows.forEach(row => lines.push(`${assistantEscape(periods.previous.label)} · ${assistantEscape(row.title || row.category || 'مصروف')}${row.date ? ` · ${assistantDateLabel(row.date)}` : ''} — <strong>${assistantEscape(assistantMoney(row.amount))}</strong>`));
    if (lines.length) html += assistantList(lines.slice(0, 8));
    else html += assistantNote(`مفيش بنود ${category} مسجلة في الشهرين.`);
    html += assistantNote(`البنود اللي فوق هي اللي فرقت بين ${periods.current.label} و${periods.previous.label}. الأرقام من السجلات، وسبب التغير نفسه مش مسجل؛ لو عايزه يتسجل اكتبه في وصف المصروف.`);
    return { id: 'comparison', title, html };
}

function getAssistantMonthSummary(period, now = appNow()) {
    const monthLabels = Array.isArray(period?.months) && period.months.length
        ? period.months : [getAssistantNowLabel(now)];
    const month = monthLabels.length === 1 ? monthLabels[0] : (period?.label || getAssistantNowLabel(now));
    const income = getAssistantIncomeSnapshot(monthLabels);
    const expenses = getAssistantExpenseSnapshot(monthLabels);
    const residents = Array.isArray(state.residents) ? state.residents : [];
    let dueCents = 0;
    let paidCents = 0;
    let subscriptionPaidCents = 0;
    let settlementPaidCents = 0;
    let priorBalancePaidCents = 0;
    let adjustedCents = 0;
    let outstandingCents = 0;
    const unpaid = [];
    residents.forEach(resident => {
        let residentDue = 0;
        let residentPaid = 0;
        let residentSubscriptionPaid = 0;
        let residentSettlementPaid = 0;
        let residentPriorBalancePaid = 0;
        let residentAdjusted = 0;
        let residentOutstanding = 0;
        monthLabels.forEach(label => {
            const grossDue = typeof getSubscriptionAmountForMonth === 'function'
                ? Number(getSubscriptionAmountForMonth(resident, label)) || 0
                : Number(resident.monthlyAmount ?? state.defaultSubscription) || 0;
            const due = typeof getMonthlyDueAmountForMonth === 'function'
                ? Number(getMonthlyDueAmountForMonth(resident, label)) || 0 : grossDue;
            const paid = typeof getMonthlyDuePaidAmount === 'function'
                ? Number(getMonthlyDuePaidAmount(resident.id, label)) || 0 : 0;
            const subscriptionPaid = typeof getPaidAmountForMonth === 'function'
                ? Number(getPaidAmountForMonth(resident.id, label)) || 0 : 0;
            const settlement = typeof getSettlementAdjustmentForMonth === 'function'
                ? getSettlementAdjustmentForMonth(resident.id, label) : null;
            const settlementPaid = settlement && typeof getSettlementPaidAmount === 'function'
                ? Number(getSettlementPaidAmount(settlement.id)) || 0 : 0;
            const priorBalancePaid = typeof getPriorBalanceAmountForMonth === 'function'
                ? Number(getPriorBalanceAmountForMonth(resident.id, label)) || 0 : 0;
            const adjusted = Math.max(0, grossDue - due);
            const outstanding = typeof getMonthOutstanding === 'function'
                ? Number(getMonthOutstanding(resident, label)) || 0
                : Math.max(0, due - paid);
            residentDue += Math.round(grossDue * 100);
            residentPaid += Math.round(paid * 100);
            residentSubscriptionPaid += Math.round(subscriptionPaid * 100);
            residentSettlementPaid += Math.round(settlementPaid * 100);
            residentPriorBalancePaid += Math.round(priorBalancePaid * 100);
            residentAdjusted += Math.round(adjusted * 100);
            residentOutstanding += Math.round(outstanding * 100);
        });
        dueCents += residentDue;
        paidCents += residentPaid;
        subscriptionPaidCents += residentSubscriptionPaid;
        settlementPaidCents += residentSettlementPaid;
        priorBalancePaidCents += residentPriorBalancePaid;
        adjustedCents += residentAdjusted;
        outstandingCents += residentOutstanding;
        if (residentOutstanding > 0) unpaid.push({ resident, outstanding: residentOutstanding / 100 });
    });
    unpaid.sort((a, b) => b.outstanding - a.outstanding);
    // عدّادات الشقق من الدالة المشتركة (getCollectionStatsForMonths) — مصدر واحد لكل الشاشات.
    const collection = typeof getCollectionStatsForMonths === 'function' ? getCollectionStatsForMonths(monthLabels) : null;
    return {
        month,
        collectionRate: collection ? collection.rate : null,
        income,
        expenses,
        net: (income.cents - expenses.cents) / 100,
        dueTotal: dueCents / 100,
        paidSubscriptionTotal: subscriptionPaidCents / 100,
        paidSettlementTotal: settlementPaidCents / 100,
        paidPriorBalanceTotal: priorBalancePaidCents / 100,
        paidDueTotal: paidCents / 100,
        adjustmentsTotal: adjustedCents / 100,
        outstandingTotal: outstandingCents / 100,
        paidUnits: collection ? collection.paidUnits : null,
        partialUnits: collection ? collection.partialUnits : null,
        unpaidUnits: collection ? collection.unpaidUnits : null,
        // وحدات لسه عليها فلوس = ما دفعتش + اللي دفعت جزء (مش عمود تالت، مجموع العمودين).
        owingUnits: collection ? collection.unpaidUnits + collection.partialUnits : null,
        unpaid
    };
}

/**
 * «مين أكتر واحد متأخر؟» / «أكتر شقة مديونة»: سؤال واحد بيتجاوب كامل في رد واحد،
 * فمينفعش يتقسم لأجزاء ويتقال عليه «جاوبت على جزء واحد بس».
 */
function isAssistantTopArrearsQuestion(normalized) {
    return /(?:مين|منو|اي شقه|ايه شقه)?\s*(?:هو\s+)?(?:اكتر|اكبر|اعلي|اعلى|اسوا)\s+(?:واحد|شقه|مالك|حد)?\s*(?:متاخر|عليه متاخرات|عليها متاخرات|مديون)|(?:اكتر|اكبر)\s+(?:متاخر|مديون)/.test(String(normalized || ''));
}

function getAssistantArrearsSnapshot(now = appNow()) {
    // Month labels are Arabic words, so a plain lexicographic sort puts
    // "أكتوبر" before "يناير". Use the application's calendar ordering.
    const chronological = months => typeof sortMonthLabels === 'function'
        ? sortMonthLabels(months)
        : months.slice().sort();
    if (typeof buildArrearsReport === 'function') {
        const report = buildArrearsReport({}, now);
        const residents = report.residents || [];
        const oldestFor = item => item.oldestMonth || (Array.isArray(item.unpaidMonths) && item.unpaidMonths[0]
            ? (typeof item.unpaidMonths[0] === 'object' ? item.unpaidMonths[0].month : item.unpaidMonths[0]) : null);
        const details = residents.flatMap(item => Array.isArray(item.unpaidMonths) ? item.unpaidMonths : []);
        const oldestMonth = chronological(residents.map(oldestFor).filter(Boolean))[0] || null;
        return {
            totalDebt: Number(report.totalDebt) || 0,
            overdueResidents: Number(report.overdueResidents) || 0,
            overdueMonths: Number(report.overdueMonths) || 0,
            oldestMonth,
            maxDaysOverdue: Math.max(...residents.map(item => Number(item.daysOverdue) || 0), ...details.map(item => Number(item.daysOverdue) || 0), 0),
            residents,
            buckets: report.buckets || {}
        };
    }
    const residents = (Array.isArray(state.residents) ? state.residents : []).map(resident => {
        const debt = typeof calculateCumulativeDebt === 'function' ? calculateCumulativeDebt(resident.id, now) : { count: 0, totalDebt: 0, unpaidMonths: [] };
        return { resident, count: debt.count, totalDebt: debt.totalDebt, unpaidMonths: debt.unpaidMonths, oldestMonth: debt.oldestMonth, daysOverdue: debt.daysOverdue, bucket: 'شهر واحد' };
    }).filter(item => item.count > 0).sort((a, b) => b.totalDebt - a.totalDebt);
    return {
        totalDebt: residents.reduce((sum, item) => sum + Math.round(item.totalDebt * 100), 0) / 100,
        overdueResidents: residents.length,
        overdueMonths: residents.reduce((sum, item) => sum + item.count, 0),
        oldestMonth: chronological(residents.map(item => item.oldestMonth).filter(Boolean))[0] || null,
        maxDaysOverdue: residents.reduce((max, item) => Math.max(max, Number(item.daysOverdue) || 0), 0),
        residents,
        buckets: {}
    };
}

function getAssistantCashSnapshot() {
    const codes = ['main', 'development', 'emergency'];
    const balances = codes.map(code => {
        const raw = Number(state.cashAccountBalances?.[code]);
        const label = typeof getCashAccountLabel === 'function' ? getCashAccountLabel(code) : ASSISTANT_CASH_LABELS[code];
        return { code, label, amount: Number.isFinite(raw) ? raw : 0 };
    });
    return { balances, total: balances.reduce((sum, item) => sum + Math.round(item.amount * 100), 0) / 100 };
}

/**
 * Function words that also turn up inside resident names. «علي» is the worst of them: after
 * normalization «على» becomes «علي», so a resident named «أحمد علي» used to hijack every
 * question containing «على» — including spending questions like «صرفنا كام على الصيانة».
 */
const ASSISTANT_NAME_STOPWORDS = new Set([
    'علي', 'الي', 'عليا', 'علينا', 'عليه', 'عليها', 'عليهم', 'من', 'في', 'عن', 'عنه', 'عنها',
    'عند', 'عندي', 'عندنا', 'مع', 'بين', 'حتي', 'كل', 'بس', 'ده', 'دي', 'هو', 'هي', 'انا',
    'انت', 'احنا', 'اللي', 'الذي', 'التي', 'قبل', 'بعد', 'فوق', 'تحت', 'غير', 'زي', 'عشان',
    'علشان', 'كان', 'كانت', 'مش', 'ما', 'لا', 'لو', 'او', 'ثم', 'قد', 'لم', 'لن', 'ان',
    'حسن', 'كريم', 'سعيد', 'امين', 'جميل', 'سالم'
]);

// Words that are part of a compound Arabic name, never a name on their own:
// «عبد» in «عبد الرحمن محسن» must not answer for «حسن عبد الله».
const ASSISTANT_NAME_PARTICLES = new Set(['عبد', 'ابو', 'ام', 'ابن', 'بنت', 'بن', 'الدين', 'الله', 'الرحمن', 'الرحيم']);

/**
 * Resolves which resident a sentence talks about. `weak` marks a match that came from one name
 * word only: those words are also ordinary Arabic words, so the caller decides whether the
 * sentence is really about a resident (see assistantOpensAsBuildingMoneyQuestion).
 */
function resolveAssistantResident(text) {
    const normalized = replaceAssistantNumberWords(normalizeAssistantArabic(text));
    const residents = Array.isArray(state.residents) ? state.residents : [];
    // «شقة 5 وشقة 7» فيها شقتين: بنلم كل الأرقام اللي بعد كلمة الشقة مش أول واحد بس.
    const apartmentNumbers = Array.from(normalized.matchAll(/(?:شقه|وحده|ساكن|رقم)\s*(\d{1,4})/g), match => match[1]);
    const uniqueApartments = Array.from(new Set(apartmentNumbers));
    if (uniqueApartments.length) {
        const matches = uniqueApartments
            .map(apartment => residents.find(resident => String(resident.apartmentNumber ?? '').trim() === apartment))
            .filter(Boolean);
        return { resident: matches.length === 1 ? matches[0] : null, matches, apartments: uniqueApartments, weak: false };
    }
    // A full name is an address: «سارة حسن دفعت كام» can only be about that resident.
    // Whole words only: «محسن» is not «حسن», and «عليه» is not «علي».
    const padded = ` ${normalized.replace(/\s+/g, ' ').trim()} `;
    const nameParts = resident => normalizeAssistantArabic(resident.name || '').trim().split(/\s+/).filter(Boolean);
    const byFullName = residents.filter(resident => {
        const parts = nameParts(resident);
        const name = parts.join(' ');
        if (name.length < 3) return false;
        // One word that is also an ordinary word («علي»، «حسن»، «كريم») is not an address on its own.
        if (parts.length === 1 && ASSISTANT_NAME_STOPWORDS.has(parts[0])) return false;
        return padded.includes(` ${name} `);
    });
    if (byFullName.length) return { resident: byFullName.length === 1 ? byFullName[0] : null, matches: byFullName, weak: false, candidates: [] };
    const words = new Set(normalized.replace(/\s+/g, ' ').trim().split(' '));
    const named = residents
        .map(resident => ({ resident, parts: nameParts(resident) }))
        .filter(entry => entry.parts.length && entry.parts.join(' ').length >= 3)
        .map(entry => ({ ...entry, hits: entry.parts.filter(token => token.length >= 3 && words.has(token)) }))
        .filter(entry => entry.hits.length);
    if (!named.length) return { resident: null, matches: [], weak: true, candidates: [] };
    // Every resident-name word the manager actually said. «حسن عبد الله» says two name words
    // («حسن» and «عبد»), and one word of a longer name is not that person: half a name is a question.
    const namedWords = new Set();
    named.forEach(entry => entry.hits.forEach(token => namedWords.add(token)));
    const coversEveryWord = entry => [...namedWords].every(token => entry.parts.includes(token));
    const speaksForItself = entry => entry.hits.some(token => !ASSISTANT_NAME_STOPWORDS.has(token) && !ASSISTANT_NAME_PARTICLES.has(token));
    const resolved = named.filter(entry => coversEveryWord(entry) && speaksForItself(entry));
    if (resolved.length === 1) return { resident: resolved[0].resident, matches: [resolved[0].resident], weak: true, candidates: [] };
    if (resolved.length > 1) return { resident: null, matches: resolved.map(entry => entry.resident), weak: true, candidates: [] };
    // A hit on an ordinary word or on a name particle alone is not an answer: ask which resident.
    return { resident: null, matches: [], weak: true, candidates: named.map(entry => entry.resident) };
}

function getAssistantResidentSnapshot(resident, now = appNow(), monthLabel = '') {
    const month = monthLabel || getAssistantNowLabel(now);
    const grossSubscription = typeof getSubscriptionAmountForMonth === 'function'
        ? Number(getSubscriptionAmountForMonth(resident, month)) || 0
        : Number(resident.monthlyAmount ?? state.defaultSubscription) || 0;
    const settlement = typeof getSettlementAdjustmentForMonth === 'function'
        ? getSettlementAdjustmentForMonth(resident.id, month) : null;
    const monthlyDue = typeof getMonthlyDueAmountForMonth === 'function'
        ? Number(getMonthlyDueAmountForMonth(resident, month)) || 0 : grossSubscription;
    const subscription = settlement ? monthlyDue : grossSubscription;
    const paid = typeof getMonthlyDuePaidAmount === 'function'
        ? Number(getMonthlyDuePaidAmount(resident.id, month)) || 0 : 0;
    const adjusted = Math.max(0, Math.round((grossSubscription - monthlyDue) * 100)) / 100;
    const settlementPaid = settlement && typeof getSettlementPaidAmount === 'function'
        ? Number(getSettlementPaidAmount(settlement.id)) || 0 : 0;
    const settlementRemaining = settlement && typeof getSettlementRemainingAmount === 'function'
        ? Number(getSettlementRemainingAmount(settlement)) || 0 : 0;
    const outstanding = typeof getMonthOutstanding === 'function'
        ? Number(getMonthOutstanding(resident, month)) || 0
        : Math.max(0, subscription - paid);
    // The arrears count follows the reference date this answer was asked with, not the device
    // clock: the owner's "how many months late" line used to move on its own after midnight.
    const debt = typeof calculateCumulativeDebt === 'function'
        ? calculateCumulativeDebt(resident.id, now)
        : { count: 0, totalDebt: 0, unpaidMonths: [] };
    const payments = (Array.isArray(state.income) ? state.income : [])
        .filter(payment => payment.residentId === resident.id)
        .slice()
        .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
    const monthPayments = payments.filter(payment => payment.month === month);
    return {
        month,
        subscription,
        grossSubscription,
        paid,
        adjusted,
        settlement,
        settlementPaid,
        settlementRemaining,
        outstanding,
        debt,
        lastPayment: payments[0] || null,
        monthPayments
    };
}


const ASSISTANT_SMALLTALK_BYE = /^(?:يلا |طيب |ok )?(?:مع السلامه|في امان الله|فى امان الله|الى اللقاء|الي اللقاء|تصبح علي خير|تصبحوا علي خير|سلام عليكم ورحمه الله|باي|سلامو عليكو|اشوفك بعدين|اشوفك على خير|يلا سلام|سلام يا (?:عم عبده|باشا))(?:\s+.*)?$/;
const ASSISTANT_SMALLTALK_ACK = /^(?:طيب |ماشي |يا رب )?(?:تمام|ماشي|حاضر|اوكي|اوك|ok|okay|طيب|حلو|جميل|كويس|عظيم|برافو|ممتاز|فهمت|وصلت|مفهوم)(?:\s+(?:يا\s+\S+|كده|خالص|جدا|الحمد لله))?$/i;
const ASSISTANT_SMALLTALK_WHO = /(?:انت مين|مين انت|انتا مين|اسمك ايه|انت ايه بالظبط|بتعمل ايه هنا|انت بتشتغل ايه)/;
const ASSISTANT_SMALLTALK_THANKS = /(?:شكرا|شكرن|تسلم|مشكور|ربنا يكرمك|الله يبارك|جزاك الله|كتر خيرك|يعطيك العافيه|ميرسي|متشكر|thanks|thank you)/i;

const ASSISTANT_SMALLTALK_HOWRU = /^(?:ازيك|ازيكم|عامل ايه|عاملين ايه|اخبارك|اخبارك ايه|ايه الاخبار|ايه اخبارك|عامل اي|ايه يا عم عبده)(?:\s+(?:يا\s+\S+(?:\s+\S+)?|النهارده|دلوقتي|حاليا))*$/;
const ASSISTANT_SMALLTALK_PRAISE = /(?:برافو|شاطر|جامد|ماشاء الله|ما شاء الله|يا معلم|عاش|كفو|تحفه|كفايه عليك|احسن واحد|بطل)/;
const ASSISTANT_SMALLTALK_SORRY = /^(?:معلش|اسف|اسفين|متزعلش|سامحني|عفوا|غلطتي)(?:\s+.*)?$/;
const ASSISTANT_SMALLTALK_WAIT = /^(?:استني|استنى|ثواني|لحظه|لحظة|دقيقه|دقيقة|ثانيه|ثانية)(?:\s+.*)?$/;
const ASSISTANT_SMALLTALK_LAUGH = /^(?:ه{2,}|هه+|ha(?:ha)+|lol|😂+|🤣+)$/i;
const ASSISTANT_SMALLTALK_COMPLAINT = /(?:مش فاهم حاجه|مش بتفهم|انت غبي|بتغلط|كلامك غلط|انت وحش|مش شغال|مفيش فايده)/;

// Same intent, a few ways to say it, so the doorman does not repeat himself word for word.
let assistantSmallTalkTurn = 0;
function assistantPick(variants) {
    const index = assistantSmallTalkTurn % variants.length;
    assistantSmallTalkTurn += 1;
    return variants[index];
}

function detectAssistantSmallTalk(normalized) {
    const text = String(normalized || '').trim();
    if (!text || text.split(/\s+/).length > 7) return null;
    if (ASSISTANT_SMALLTALK_BYE.test(text)) return 'bye';
    if (ASSISTANT_SMALLTALK_THANKS.test(text)) return 'thanks';
    if (ASSISTANT_SMALLTALK_WHO.test(text)) return 'who_are_you';
    if (ASSISTANT_SMALLTALK_HOWRU.test(text)) return 'howru';
    if (ASSISTANT_SMALLTALK_COMPLAINT.test(text)) return 'complaint';
    if (ASSISTANT_SMALLTALK_PRAISE.test(text)) return 'praise';
    if (ASSISTANT_SMALLTALK_SORRY.test(text)) return 'sorry';
    if (ASSISTANT_SMALLTALK_WAIT.test(text)) return 'wait';
    if (ASSISTANT_SMALLTALK_LAUGH.test(text)) return 'laugh';
    if (ASSISTANT_SMALLTALK_ACK.test(text)) return 'ack';
    return null;
}

// "وعليكم السلام" for salaam; any other hello gets the greeting of the clock, so a
// "صباح الخير" typed at 6:50 PM is answered with "مساء الخير" instead of a morning line.
function assistantGreetingTitle(rawText, now = appNow()) {
    const text = normalizeAssistantArabic(rawText);
    if (/السلام عليكم|سلام عليكم/.test(text)) return 'وعليكم السلام ورحمة الله';
    if (/صباح|مساء|اهلا|هاي|مرحب|ازيك|عامل ايه/.test(text)) return assistantTimeGreeting(now);
    return 'وعليكم السلام';
}

function buildAssistantSmallTalkAnswer(intent) {
    const address = assistantAddress();
    const owner = assistantIsOwner();
    const say = (id, title, line) => ({ id, title, html: `<p class="assistant-hello">${line}</p>` });
    switch (intent) {
        case 'bye':
            return say('bye', 'في رعاية الله', assistantPick([
                `في رعاية الله ${address}. أنا هنا لو احتجتني.`,
                `مع السلامة ${address}، ربنا يوفقك.`,
                `تمام ${address}، أشوفك على خير.`
            ]));
        case 'ack':
            return say('ack', 'تمام', assistantPick([
                `تمام ${address}. قولي لو عايز حاجة تانية.`,
                `ماشي ${address}. أنا موجود.`,
                `حاضر ${address}، تحت أمرك.`
            ]));
        case 'howru':
            return say('howru', 'الحمد لله', assistantPick([
                `الحمد لله تمام ${address}، وإنت عامل إيه؟ تحب نبدأ بإيه؟`,
                `كله تمام الحمد لله ${address}. اسألني عن أي حاجة في ${owner ? 'حسابك' : 'العمارة'}.`,
                `تمام ${address}، ربنا يكرمك. محتاج إيه النهارده؟`
            ]));
        case 'praise':
            return say('praise', 'ربنا يخليك', assistantPick([
                `ربنا يخليك ${address}، ده واجبي.`,
                `تسلم ${address}، ده من ذوقك.`,
                `الله يكرمك ${address}. أنا بعمل اللي عليا.`
            ]));
        case 'sorry':
            return say('sorry', 'ولا يهمك', assistantPick([
                `ولا يهمك ${address}، مفيش حاجة.`,
                `ولا تزعل نفسك ${address}، كمّل.`
            ]));
        case 'wait':
            return say('wait', 'خد وقتك', assistantPick([
                `خد وقتك ${address}، أنا مستنيك.`,
                `براحتك ${address}، أنا هنا.`
            ]));
        case 'laugh':
            return say('laugh', 'ربنا يضحكك', `ربنا يضحكك دايماً ${address} 😄 لو محتاج حاجة قولي.`);
        case 'complaint':
            return {
                id: 'complaint',
                title: 'معلش',
                html: `<p class="assistant-hello">معلش ${address}، يمكن مفهمتش قصدك صح.</p>${assistantNote('قولها بجملة تانية أو اكتب الشقة أو الشهر، وأنا أحاول تاني. ومش هقولك رقم من عندي.')}`
            };
        default: {
            const scope = owner
                ? 'حسابك، إيصالاتك، ميعاد الدفع وإعلانات العمارة.'
                : 'التحصيل، المتأخرات، المصروفات، الخزنة وحساب كل شقة.';
            return {
                id: 'who_are_you',
                title: 'أنا عم عبده',
                html: `<p class="assistant-hello">أنا عم عبده البواب ${address}.</p>${assistantNote('بجاوب من الأرقام اللي في التطبيق بس، ومبخمّنش.')}${assistantList([scope])}`
            };
        }
    }
}

const ASSISTANT_CLOSEST_QUESTIONS = {
    manager: [
        'ملخص الشهر', 'مين عليه متأخرات؟', 'رصيد الخزنة كام؟', 'كام اتحصل الشهر ده؟',
        'المصروفات الشهر ده', 'أكبر مصروف', 'مين هيستحق الأسبوع ده؟', 'آخر الحركات',
        'إعلانات المبنى', 'افتح تقرير المتأخرات', 'الإعفاءات والتخفيضات', 'طرق التحصيل'
    ],
    owner: [
        'عليّا كام الشهر ده؟', 'إيصالاتي', 'آخر يوم للدفع كام؟', 'طرق الدفع',
        'إعلانات المبنى', 'إشعاراتي', 'رقم مدير العمارة', 'بيانات شقتي'
    ]
};

function assistantBigrams(value) {
    const text = String(value || '').replace(/[^\u0621-\u064Aa-z0-9 ]/gi, '').replace(/\s+/g, ' ').trim();
    const grams = new Map();
    for (let i = 0; i < text.length - 1; i += 1) {
        const gram = text.slice(i, i + 2);
        grams.set(gram, (grams.get(gram) || 0) + 1);
    }
    return grams;
}

function assistantSimilarity(a, b) {
    const left = assistantBigrams(a);
    const right = assistantBigrams(b);
    let overlap = 0;
    let total = 0;
    left.forEach(count => { total += count; });
    right.forEach((count, gram) => {
        total += count;
        overlap += Math.min(count, left.get(gram) || 0);
    });
    return total ? (2 * overlap) / total : 0;
}

// Three questions closest to what was typed, so "ماوصلتش" always offers a way forward.
function assistantClosestQuestions(rawText, role = 'manager', count = 3) {
    const catalog = ASSISTANT_CLOSEST_QUESTIONS[role] || ASSISTANT_CLOSEST_QUESTIONS.manager;
    const typed = normalizeAssistantArabic(rawText);
    const ranked = catalog
        .map((question, index) => ({ question, index, score: assistantSimilarity(typed, normalizeAssistantArabic(question)) }))
        .sort((x, y) => y.score - x.score || x.index - y.index);
    return ranked.slice(0, count).map(item => item.question);
}

const ASSISTANT_NO_INFO_LINE = 'معنديش المعلومة دي، هسأل الإدارة وأرد على حضرتك.';

/** سؤال بره البيانات: الجملة الثابتة وبس، من غير عنوان ولا أي زيادة. */
function buildAssistantNoInfoAnswer() {
    return { id: 'no_info', title: '', html: `<p class="assistant-note">${ASSISTANT_NO_INFO_LINE}</p>`, followUpQueries: [] };
}


// Places and off-topic requests are not accounting questions, and one stock sentence for all of
// them reads like a wall. Each kind gets its own useful answer, rotated so it never repeats twice.
const ASSISTANT_PLACES_WORD = /(?:اقرب|قريب مني|قريبه مني|فين (?:اقدر|الاقي|فيه)|عنوان|صيدليه|مستشفي|مستشفى|مطعم|بنزينه|بنزينة|سوبر ماركت|سوبرماركت|ماركت|بنك|صراف|اتم|atm|محطه|كافيه|مخبز|عياده|دكتور|ورشه|سباك|كهربائي|نجار)/;
/** @type {Array<[string, RegExp]>} */
const ASSISTANT_OFFTOPIC_WORDS = [
    ['code', /(?:كود|برمجه|بايثون|python|javascript|جافا|برنامج|سكريبت|اكسل معادله|معادله)/i],
    ['translate', /(?:ترجم|ترجمه|بالانجليزي|بالانجليزيه|بالفرنساوي)/],
    ['fun', /(?:نكته|نكت|قصيده|شعر|حدوته|لغز|احجيه|اغنيه)/],
    ['advice', /(?:علاج|دوا|مرض|اعراض|محامي|قانون|قضيه|ضريبه|استثمار|اسهم)/]
];
const assistantFallbackTurns = {};
function assistantFallbackPick(list, key = 'default') {
    const turn = assistantFallbackTurns[key] || 0;
    assistantFallbackTurns[key] = turn + 1;
    return list[turn % list.length];
}
function assistantPlaceSearchTerm(normalized) {
    const m = normalized.match(/(صيدليه|مستشفي|مستشفى|مطعم|بنزينه|بنزينة|سوبر ?ماركت|ماركت|بنك|صراف|اتم|محطه|كافيه|مخبز|عياده|ورشه|سباك|كهربائي|نجار)/);
    return m ? m[1] : '';
}
// منطقة البحث في اللينك: مدينة/عنوان البرج من إعدادات العمارة، ولو المدير ماكتبش حاجة
// بنرجع لافتراضي «القاهرة». اللينك مجاني بالكامل: رابط بحث خرائط جوجل مباشر، من غير مفتاح
// ولا حساب ولا أي خدمة مدفوعة.
const ASSISTANT_PLACE_AREA_FALLBACK = 'القاهرة';
const ASSISTANT_MAPS_SEARCH_URL = 'https://www.google.com/maps/search/?api=1&query=';

function assistantPlaceArea() {
    const configured = typeof state !== 'undefined' && state ? String(state.buildingCity || '').trim() : '';
    return configured || ASSISTANT_PLACE_AREA_FALLBACK;
}

function assistantMapsSearchUrl(term, area = assistantPlaceArea()) {
    const query = [String(term || '').trim(), String(area || '').trim()].filter(Boolean).join(' ');
    return ASSISTANT_MAPS_SEARCH_URL + encodeURIComponent(query || `أماكن قريبة ${area}`);
}

function buildAssistantPlacesAnswer(rawText) {
    const normalizedTerm = assistantPlaceSearchTerm(normalizeAssistantArabic(rawText));
    const typedTerm = normalizedTerm && String(rawText).split(/\s+/).map(w => w.replace(/[؟?!،.]/g, '')).find(w => normalizeAssistantArabic(w).includes(normalizedTerm.replace(/ /g, '')));
    const term = typedTerm || normalizedTerm;
    const area = assistantPlaceArea();
    const what = assistantEscape(term || 'مكان');
    const link = `<a class="assistant-link" href="${assistantEscape(assistantMapsSearchUrl(term, area))}" target="_blank" rel="noopener">افتح «${what}» على خرائط جوجل</a>`;
    const lines = [
        `أقرب ${what} حوالين ${assistantEscape(area)} على الخريطة ${assistantAddress()}: اللينك بيفتح خرائط جوجل على البحث، وبيقيس المسافة من مكانك، وبيوريك اللي فاتح دلوقتي.`,
        `أنا بوّاب العمارة مش دليل تجاري، بس اللينك ده يوصلك لأقرب ${what} حوالين ${assistantEscape(area)}: خرائط جوجل بتطلع الأقرب والمسافة وساعات العمل.`,
        `أسرع حاجة: افتح اللينك، وهتلاقي أقرب ${what} حوالين ${assistantEscape(area)} على الخريطة بمسافته، ومنه تتصل أو تمشي.`
    ];
    return {
        id: 'places',
        title: `أقرب ${term || 'مكان'} · ${area}`,
        placeTerm: term,
        placeArea: area,
        html: `<p class="assistant-note">${assistantFallbackPick(lines, 'places')}</p><p class="assistant-note">${link}</p>`,
        followUpQueries: ['ملخص الشهر', 'رصيد الخزنة كام؟']
    };
}
function buildAssistantOffTopicAnswer(kind) {
    const byKind = {
        code: [`الكود مش تخصصي ${assistantAddress()}، أنا بوّاب العمارة وبفهم في التحصيل والمصروفات. اسألني عن حساب وأنا معاك.`, `برمجة لأ ${assistantAddress()}! أنا بحسب إيجار وتحصيل مش أكواد. تحب أطلعلك ملخص الشهر؟`],
        translate: [`الترجمة مش شغلتي ${assistantAddress()}، أنا في حسابات العمارة بس.`, `ترجمة؟ دي برّه اختصاصي ${assistantAddress()}. اسألني عن المتأخرات أو الخزنة.`],
        fun: [`النكت حلوة بس شغلي الأرقام ${assistantAddress()}. ممكن أقولك مين دفع النهارده بدالها؟`, `ده مش من اختصاصي ${assistantAddress()}، أنا جيد في الحسابات بس. اسألني عن العمارة.`],
        advice: [`ده سؤال محتاج متخصص ${assistantAddress()}، ومش هجاوب فيه وأغلطك. أنا معاك في حسابات العمارة.`, `الموضوع ده محتاج أهل الاختصاص ${assistantAddress()}. لو عايز حاجة في الحسابات أنا موجود.`]
    };
    const lines = byKind[kind] || byKind.fun;
    return { id: 'off_topic', title: 'برّه النطاق', html: `<p class="assistant-note">${assistantFallbackPick(lines, kind)}</p>`, followUpQueries: ['ملخص الشهر', 'مين عليه متأخرات؟'] };
}
function detectAssistantOffTopicKind(normalized) {
    for (const [kind, pattern] of ASSISTANT_OFFTOPIC_WORDS) if (pattern.test(normalized)) return kind;
    return '';
}

// المالك بيسأل عن الأماكن برضه، بس من غير «عنوان» لوحدها: عنده أسئلة حقيقية عن عنوان البرج
// وإحنا مش عايزين نخطفها بلينك خرائط.
const ASSISTANT_PLACES_OWNER_WORD = /(?:اقرب|قريب مني|قريبه مني|فين (?:اقدر|الاقي|فيه)|صيدليه|مستشفي|مستشفى|مطعم|بنزينه|بنزينة|سوبر ?ماركت|ماركت|بنك|صراف|اتم|محطه|كافيه|مخبز|عياده|دكتور|ورشه|سباك|كهربائي|نجار)/;

function buildAssistantNotUnderstoodAnswer(rawText, role) {
    const normalizedRaw = normalizeAssistantArabic(rawText);
    if (role === 'manager') {
        const offKind = detectAssistantOffTopicKind(normalizedRaw);
        if (offKind) return buildAssistantOffTopicAnswer(offKind);
        if (ASSISTANT_PLACES_WORD.test(normalizedRaw)) return buildAssistantPlacesAnswer(rawText);
    } else if (ASSISTANT_PLACES_OWNER_WORD.test(normalizedRaw)) {
        return buildAssistantPlacesAnswer(rawText);
    }
    const questions = assistantClosestQuestions(rawText, role);
    return {
        id: 'unknown',
        title: 'ماوصلتش للمقصود',
        html: `<p class="assistant-note">ماوصلتش للمقصود ${assistantAddress()}، ومش هخمّن وأقولك رقم غلط. تقصد واحد من دول؟</p>${assistantList(questions)}`,
        followUpQueries: questions
    };
}

/** "مين لسه مدفعش" و"كام شقة مسددتش الشهر ده" بيسألوا عن شقق الشهر الحالي، مش عن المتأخرات اللي عدّت فترة السماح. */
const ASSISTANT_MONTH_UNPAID_WORD = /(?:مدفعش|مادفعش|ما دفعش|مش دافع|مش دفع|مسددش|ماسددش|ما سددش|مش سدد|غير مدفوع|لسه مادفع|لسه مدفع|لم يسدد|مدفعتش|مسددتش|دفعتش)/;
const ASSISTANT_CUMULATIVE_ARREARS_WORD = /(?:متاخر|متاخرات|مديون|متراكم|مستحق عليه)/;

// «اخبار النهارده» و«ايه الجديد» بتتكتب بأشكال كتير: اليوم/النهارده، بألف ولا بهمزة،
// ومعاها كلمة زيادة. النص هنا متطبع (الهمزة اتشالت والة بقت هـ) فالأنماط مكتوبة بالشكل ده.
const ASSISTANT_MORNING_BRIEF_WORD = /(?:ملخص اليوم|ملخص النهارده|ملخص الصباح|بريف|ابدا يومي|اخبار (?:النهارده|اليوم)|(?:ايه|اي|ايش) (?:الجديد|الاخبار)(?: (?:النهارده|اليوم))?|(?:^|\s)الجديد (?:النهارده|اليوم)|ايه الجديده)/;

function isAssistantMonthUnpaidQuestion(normalized) {
    return ASSISTANT_MONTH_UNPAID_WORD.test(normalized) && !ASSISTANT_CUMULATIVE_ARREARS_WORD.test(normalized);
}

// نص الكلام مش دايماً بالمصطلح: «عليهم كام» و«فلوس الشقة» و«المتأخر» كلهم نفس السؤال.
// بنحوّلهم للمصطلح اللي المحرك بيفهمه قبل ما نبدأ نطابق، عشان أي صياغة توصل لأقرب نية.
/** @type {Array<[RegExp, string]>} */
const ASSISTANT_PHRASING_REWRITES = [
    [/(?:فلوس|قروش|مبلغ)\s*(?:ال)?(?:شقه|شقة|شقق|عماره|عمارة)/g, 'متأخرات'],
    [/(?:عليهم|عليه|عليها|عليا|علينا)\s+كام/g, 'متأخرات كام'],
    [/(?:المتأخر|المتاخر|المتأخرين|المتاخرين)(?![\u0600-\u06FF])/g, 'متأخرات'],
    [/(?:لسه\s+)?(?:مدفعش|مدفعتش|مسددش|مسددتش)(?:\s+(?:حاجه|حاجة))?/g, 'مش دفع'],
    [/(?:واصل|وصلت|وصل)\s+(?:ل|إلى)\s+كام/g, 'اجمالي'],
];
function rewriteAssistantPhrasing(normalized) {
    let text = String(normalized || '');
    for (const [pattern, replacement] of ASSISTANT_PHRASING_REWRITES) text = text.replace(pattern, replacement);
    return text;
}

// الجو: المكان اللي في السؤال هو اللي بيتحوّل لإحداثيات. ولو السؤال مذكرش مكان،
// بنسأل عن مدينة البرج من نفس إعدادات العمارة (نفس منطقة روابط الأماكن)، عشان
// يبقى مصدر واحد للحقيقة. الأرقام جايه من مصدر الطقس نفسه.
const ASSISTANT_WEATHER_WORD = /(?:الجو|الطقس|حراره|حرارة|مطره|مطرة|مطر|رطوبه|رطوبة)/;
const ASSISTANT_WEATHER_PLACE_STOP = /^(?:النهارده|النهاردة|اليوم|بكره|بكرة|غدا|عامل|عامله|ايه|إيه|كام|درجه|درجة|دلوقتي|حاليا|حالا)$/;

function assistantWeatherPlace(normalized) {
    // حروف عربية بس: علامة الاستفهام «؟» (U+061F) جوه نطاق \u0600-\u06FF، وكانت
    // بتلزق في اسم المكان فيرفضه الـgeocoder («القاهره؟»).
    const match = normalized.match(/(?:في|ف|ب)\s+([\u0621-\u064A]{3,}(?:\s+[\u0621-\u064A]{3,})?)/);
    if (!match) return '';
    const words = match[1].split(/\s+/).filter(word => word && !ASSISTANT_WEATHER_PLACE_STOP.test(word));
    return words.slice(0, 2).join(' ');
}

function assistantWeatherPeriod(normalized) {
    return /(?:بكره|بكرة|غدا|غداً|بكره الصبح|المستقبل)/.test(normalized) ? 'tomorrow' : 'today';
}

/** كارت مؤقت: الأرقام بتيجي من مصدر الطقس بعد لحظة، ومفيش أي رقم مخترع هنا. */
function buildAssistantWeatherAnswer(rawText, normalized) {
    // مكان السؤال لو ذكره، وإلا مدينة البرج من الإعدادات (والافتراضي القاهرة).
    const asked = assistantWeatherPlace(normalized);
    const place = asked || assistantPlaceArea();
    return {
        id: 'weather',
        title: `الجو · ${place}`,
        html: '<p class="assistant-note">لحظة، بجيب الجو من مصدر الطقس…</p>',
        weatherPlace: place,
        weatherPeriod: assistantWeatherPeriod(normalized)
    };
}

function detectAssistantIntent(normalized, hasResident) {
    normalized = rewriteAssistantPhrasing(normalized);
    // سؤال بره بيانات العمارة (جو، كورة، أسعار، فن): الرد الثابت وبس، قبل أي فرع تاني،
    // لأن المحرّك المحلي مش عنده البيانات دي والموتور ممنوع يخترع.
    if (ASSISTANT_WEATHER_WORD.test(normalized)) return 'weather';
    if (/(?:مباراه|مباراة|ماتش|كوره|كورة|نتيجه|الدولار|الذهب|سعر الدولار|سعر الذهب|فيلم|اغنيه|اغنية)/.test(normalized)) return 'no_info';
    if (assistantCanWrite() && isAssistantTopArrearsQuestion(normalized)) return 'top_arrears';
    const smallTalk = detectAssistantSmallTalk(normalized);
    if (smallTalk) return smallTalk;
    const responseMode = detectAssistantResponseMode(normalized);
    if (responseMode === 'detailed' || responseMode === 'brief') {
        if (/(?:مصروف|مصاريف|صرف|منصرف|كهرب|نظافه|نظافة|صيانه|صيانة|مياه|ميه|حراسه|حراسة)/.test(normalized)) return 'expenses';
        if (/(?:تحصيل|تحصيلات|مدفوع|مدفوعات|دفع|دفعات|دخل|ايراد)/.test(normalized)) return 'income';
    }
    if (/(تقرير|تقارير|طباعه|تصدير|كشف)/.test(normalized) && /(?:مصروف|مصاريف|صرف|مالك|فتره|فترة|اعفاء|تخفيض|تسويه|كشف حساب|تحصيل|ايراد|متاخر|مديون|مستحق)/.test(normalized)) return 'reports';
    if (ASSISTANT_MORNING_BRIEF_WORD.test(normalized)) return 'morning_brief';
    if (assistantCanWrite() && /(?:الاستحقاقات القادمه|الاستحقاق القادم|اللي هيستحق|مين هيستحق|هتستحق|هيستحقوا|قرب ميعاده|قرب موعد|استحقاق الاسبوع|استحقاقات الاسبوع|استحقاقات قريبه)/.test(normalized)) return 'upcoming_dues';
    if (hasResident) {
        if (/(السلام عليكم|سلام|صباح|مساء|ازيك|عامل ايه|اهلا)/.test(normalized)) return 'greeting';
        if (/(شكرا|تسلم|مشكور|ربنا يكرمك)/.test(normalized)) return 'thanks';
        if (/(?:ايصال|ايصالات|دفعات|دفعاته|دفعاتها|سجل (?:ال)?دفع|حركات)/.test(normalized)) return 'resident_receipts';
        return 'resident';
    }
    if (/(السلام عليكم|سلام|صباح|مساء|ازيك|عامل ايه|اهلا|هاي)/.test(normalized)) return 'greeting';
    if (/(شكرا|تسلم|مشكور|ربنا يكرمك)/.test(normalized)) return 'thanks';
    if (/(خصوصيه|بياناتي|البيانات بتتخزن|بتتخزن فين|مين يقدر يشوف|امان|امن|صلاحيات|قراءة فقط|بتعمل ايه|ازاي استخدم|ازاي اسجل|ازاي اعدل|ازاي اطبع|ازاي اصدر)/.test(normalized)) return 'knowledge';
    if (/(?:ال)?نسخه (?:ال)?احتياطيه|(?:ال)?نسخه (?:ال)?احتياطية|باك اب|backup|استعاده بيانات|استرجاع البيانات|استيراد ملف|تصدير البيانات/i.test(normalized)) return 'backup';
    if (/(اعدادات|إعدادات|ضبط|تخصيص|المظهر|الثيم|ميعاد الاستحقاق|فتره السماح|فترة السماح|طرق الدفع المفعله|رساله التذكير|نموذج الايصال)/.test(normalized)) return 'settings';
    if (/(دليل الاستخدام|خريطة التطبيق|اقسام التطبيق|أقسام التطبيق|الشاشات|الاقسام كلها|كل اقسام|كل أقسام|اعمل ايه في التطبيق)/.test(normalized)) return 'app_guide';
    if (/(سجل التدقيق|سجل العمليات|مين عمل|مين عدل|التدقيق|audit)/i.test(normalized)) return 'reports';
    if (/(مستاجر|مستأجر|عقد|ايجار|إيجار|بيانات المستأجر)/.test(normalized)) return 'building';
    if (/(اشتراكات|اشتراك شهري|قيمه الاشتراك|قيمة الاشتراك|القسط|اقساط|الاقساط)/.test(normalized) && !/شقه|شقة/.test(normalized)) return 'subscriptions';
    if (/(سعر الاشتراك|اسعار الاشتراك|أسعار الاشتراك|تاريخ الاشتراك|ورقه الاسعار|ورقة الأسعار)/.test(normalized)) return 'building';
    // «الناس بتدفع ازاي؟» سؤال طرق دفع، و«ازاي» كانت بتخطفه لسطر المساعدة.
    if (isAssistantPaymentMethodQuestion(normalized)) return 'payment_breakdown';
    // «ازاي أشوف المصروفات؟» سؤال عرض: يروح لقايمة المصروفات، مش سطر المساعدة.
    if (/(?:ازاي|ازاى|كيف)\s+(?:اشوف|اعرض|اشاهد|الاقي|اوصل|افتح|اطلع على)\s+(?:ال)?(?:مصروف|مصروفات|مصاريف)/.test(normalized)) return 'expenses';
    if (/(مساعده|ساعدني|بتعرف|بتعرفه|اللي تعرفه|تعرفه|تقدر تعمل|اوامر|خيارات|ازاي|كيف|استخدمك|ممكن تساعد)/.test(normalized)) return 'help';
    if (/(تقرير|تقارير|طباعه|تصدير|كشف)/.test(normalized) && /(?:مصروف|مصاريف|صرف|مالك|فتره|فترة|اعفاء|تخفيض|تسويه|كشف حساب|تحصيل|ايراد|متاخر|مديون|مستحق)/.test(normalized)) return 'reports';
    if (parseAssistantAgedMonths(normalized)) return 'arrears_aged';
    // أسئلة الشغل اليومي: مين محتاج تذكير، المفروض نحصل كام، مين آخر واحد دفع، ومين دفع الشهر كامل.
    // كلهم كانوا بيرجعوا تحصيل الشهر أو «ماوصلتش» والرقم اللي بيتحسب موجود أصلاً.
    if (isAssistantReminderNeededQuestion(normalized)) return 'reminder_needed';
    if (isAssistantArrearsMonthsQuestion(normalized)) return 'arrears_months';
    if (isAssistantMonthReceiptsQuestion(normalized)) return 'month_receipts';
    if (isAssistantExpectedCollectionQuestion(normalized)) return 'expected_collection';
    if (isAssistantLastPaymentQuestion(normalized)) return 'last_payment';
    if (isAssistantFullyPaidQuestion(normalized)) return 'fully_paid';
    if (isAssistantPaymentMethodQuestion(normalized)) return 'payment_breakdown';
    if (/(?:نسبه التحصيل|نسبه المحصل|كام شقه دفعت|كام شقه سددت|مين (?:اللي )?(?:دفع|سدد)(?: ال)?(?:شهر|الشهر|كامل)?|موقف التحصيل|التحصيل واقف عند|دفعوا ولا لسه|سددوا ولا لسه)/.test(normalized) && !/(?:متاخر|اتذكر|النهارده|انهارده|اليوم|امبارح|امس|البارحه)/.test(normalized) && !isAssistantPaymentThresholdQuestion(normalized)) return 'collection_status';
    if (/(تغير غير طبيعي|تغيير كبير|فرق كبير|محتاج مراجعه|محتاج مراجعة|زاد قوي|زادت قوي|نزل قوي|انخفض قوي|ايه اللي اتغير|ايه اللي زاد)/.test(normalized)) return 'change_alerts';
    if (isAssistantArrearsThresholdQuestion(normalized)) return 'arrears';
    if (isAssistantPaymentThresholdQuestion(normalized)) return 'payments_above';
    if (/(مقارنه|قارن|مقابل|زاد|زادت|قل|قلت|نزل|نزلت|طاح|طاحت|هبط|هبطت|اكتر من|اقل من)/.test(normalized)) return 'comparison';
    if (/(اعفاء|تخفيض|تسويه|خصم|خصومات|سامحنا)/.test(normalized)) return 'adjustments';
    if (/(قايمه متابعه|قائمه متابعه|قائمة متابعة|مهام المدير|ابدأ بايه|ابدا بايه|مين اكلمه|مين اكلم|اولويات التحصيل|اتابع مين)/.test(normalized)) return 'manager_tasks';
    if (/(?:اتذكر|اتذكروا|ذكرناه|ذكرناهم|بعتنا (?:له|لهم) تذكير|اتبعتله|اتبعتلهم|بعد التذكير|متابعه (?:ال)?تذكير|متابعه التذكيرات)/.test(normalized)) return 'reminder_followup';
    if (isAssistantMonthUnpaidQuestion(normalized)) return 'month_unpaid';
    if (/(متاخر|متاخرات|مستحق|مديون|مش دفع|غير مدفوع|مش دافع|مش سدد|متاخرين|عليه فلوس|عليها فلوس|عليهم فلوس|عليا فلوس)/.test(normalized)) return 'arrears';
    if (/(اكبر مصروف|اعلى مصروف|اغلى مصروف|اكبر المصروفات|المصروفات الاكبر|اكبر المصاريف|اكتر (?:مصروف|بند)|(?:اكبر|اعلى|اكتر) بند|اكبر بنود|اكتر حاجه صرفنا)/.test(normalized)) return 'top_expenses';
    if (ASSISTANT_DAY_WORD.test(normalized) && /(مصروف|مصاريف|صرف|منصرف|اتصرف)/.test(normalized) && !/ملخص|متاخر/.test(normalized)) return 'window_expenses';
    if (/(مصروف|مصاريف|صرف|منصرف|اتصرف|اللي اتدفع من الخزنه)/.test(normalized)) return 'expenses';
    if (/(كهرب|نور|عداد كهرب|ميه|مياه|عداد ميه|نضافه|نظافة|نظف|صيانه|صيانة|تصليح|اسانسير|أسانسير|لفت|حراسه|حراسة|بواب|امن|أمن)/.test(normalized)) return 'expenses';
    if (ASSISTANT_DAY_WORD.test(normalized) && /(?:اتحصل|اتجمع|حصلنا|دفع|دفعوا|دخل|ايصالات|تحصيل|جبت|جاب|جبنا|كسبت)/.test(normalized) && !/ملخص|متاخر|مدفعش|مسددش/.test(normalized)) return 'today_income';
    if (/(طرق التحصيل|اتدفعت بايه|دفعوا ازاي|وسيله الدفع|وسائل التحصيل|حسب طريقه الدفع)/.test(normalized)) return 'payment_breakdown';
    if (/(تحصيل|تحصيلات|ايراد|دخل|وارد|دفع|مدفوع|متحصل|المتحصلات|اللي اتجمع|اتحصل|اتجمع|حصلنا|ايصالات)/.test(normalized)) return 'income';
    if (/(خزنه|صندوق|رصيد|كاش|فلوس|سيوله|الموجود في الخزنه)/.test(normalized)) return 'cashbox';
    if (/(اعلان|اعلانات|لوحه|اخبار العماره|فيه جديد)/.test(normalized)) return 'notices';
    if (/(ملخص تنفيذي|ملخص الاداره|ملخص العماره|الخلاصه السريعه)/.test(normalized)) return 'executive';
    if (/(ملخص|وضع|احوال|نظره|اجمالي|صافي|نتيجه|عاملين ايه)/.test(normalized)) return 'summary';
    if (/(اخر|احدث|حركات|عمليات|اللي حصل)/.test(normalized)) return 'recent';
    if (/(تقرير|تقارير|طباعه|تصدير|كشف)/.test(normalized)) return 'reports';
    if (/(عماره|مبني|مدير|شقق|سكان|وحدات|اسم|بيانات)/.test(normalized)) return 'building';
    return 'unknown';
}

/** Egyptian month count: شهر، شهرين، 3 شهور (3 to 10), 11 شهر. */
function assistantMonthsCount(count) {
    const n = Math.max(0, Math.round(Number(count) || 0));
    if (n === 1) return 'شهر';
    if (n === 2) return 'شهرين';
    if (n >= 3 && n <= 10) return `${assistantNumber(n)} شهور`;
    return `${assistantNumber(n)} شهر`;
}

function assistantRow(label, value, tone = '') {
    const className = tone ? ` is-${tone}` : '';
    return `<div class="assistant-row${className}"><span>${assistantEscape(label)}</span><strong>${assistantEscape(value)}</strong></div>`;
}

function assistantList(items) {
    if (!items.length) return '';
    return `<ul class="assistant-list">${items.map(item => `<li>${item}</li>`).join('')}</ul>`;
}

function assistantNote(text) {
    return `<p class="assistant-note">${assistantEscape(text)}</p>`;
}

function parseAssistantReminderCommand(text) {
    if (!assistantCanWrite()) return null;
    const normalized = replaceAssistantNumberWords(normalizeAssistantArabic(String(text || '')));
    if (!/^(?:(?:عايز|عاوز|محتاج|ممكن|ينفع)\s+)?(?:(?:ابعت|ابعتلي|ارسل|بعت|تبعت|تبعتي|ترسل|ترسلي|تجيب|جهز|جهزلي|جهز لي|تجهز|تجهزلي)\s+)?(?:تذكير|تذكيرات|ذكر|ذكرني|فكرني)(?:\s|$)/.test(normalized)) return null;
    // "ذكرني بكره..." is a reminder for the manager himself, not for residents. The app has no personal reminders yet.
    if (/^(?:ذكرني|فكرني)(?:\s|$)/.test(normalized)) return { personal: true };
    if (/(?:المتاخرين|المتاخرات|الكل|كل الشقق|كل المتاخر)/.test(normalized) && !/(?:شقه|وحده)\s*\d/.test(normalized)) return { residentId: '' };
    const match = resolveAssistantResident(text);
    if (match.resident) return { residentId: match.resident.id };
    if (match.matches.length > 1) return { ambiguous: true };
    const apartment = normalized.match(/(?:شقه|وحده)\s*(\d+)/);
    if (apartment) return { notFound: apartment[1] };
    return { residentId: '' };
}

function buildAssistantReminderAnswer(request) {
    if (request.personal) {
        return {
            id: 'reminder-personal-unsupported',
            title: 'تذكير شخصي',
            html: assistantNote('التذكيرات الشخصية لنفسك لسه مش موجودة في التطبيق يا باشا، ومش هوعدك بتنبيه مش هيحصل. اللي أقدر أعمله دلوقتي تذكير الملاك المتأخرين: قولي «ذكّر المتأخرين» أو «ذكّر شقة ٧».')
        };
    }
    if (request.notFound) {
        return {
            id: 'reminder-apartment-missing',
            title: 'الشقة مش موجودة',
            html: assistantNote(`مالقيتش شقة ${assistantNumber(request.notFound)} في العمارة يا باشا. اكتب رقم الشقة تاني أو قولي «ذكّر المتأخرين».`)
        };
    }
    if (request.ambiguous) {
        return {
            id: 'reminder-choice',
            title: 'أي مالك؟',
            html: assistantNote('في أكتر من مالك مطابق. حدد رقم الشقة، مثال: «ذكّر شقة ٣».')
        };
    }
    const resident = request.residentId ? (state.residents || []).find(item => item.id === request.residentId) : null;
    const target = resident ? `شقة ${assistantEscape(assistantApartment(resident.apartmentNumber))} · ${assistantEscape(resident.name || '')}` : 'كل المتأخرين';
    return {
        id: 'reminder-open-request',
        title: 'تذكير المتأخرات',
        html: assistantNote(`فتحت لك قائمة التذكيرات (${target}). اضغط «إرسال» جنب كل شقة ويفتح واتساب بالرسالة جاهزة، ولا يُرسل شيء قبل ما تضغط إرسال في واتساب.`),
        reminderRequest: request
    };
}

function parseAssistantNoticeCommand(text) {
    if (!assistantCanWrite()) return '';
    const raw = String(text || '').trim();
    const normalized = normalizeAssistantArabic(raw);
    if (!/(?:اعمل|اكتب|انشر|جهز|جهزلي|جهز لي)/.test(normalized) || !/اعلان/.test(normalized)) return '';
    return raw.replace(/^.*?إعلان\s*[:：-]?\s*/is, '').replace(/^.*?اعلان\s*[:：-]?\s*/i, '').trim();
}

function buildAssistantNoticePreview(text) {
    const noticeText = String(text || '').trim();
    if (!noticeText) return null;
    assistantNoticeDraft = { text: noticeText, requestId: generateId() };
    return {
        id: 'notice-preview',
        title: 'معاينة إعلان قبل النشر',
        html: `<div class="assistant-action-preview"><p class="assistant-notice-preview">${assistantEscape(noticeText).replace(/\n/g, '<br>')}</p>
            <p class="assistant-note">ده لسه مسودة ومتنشرش. راجع النص وبعدين اكتب «انشر الإعلان»، أو «إلغاء الإعلان» لو عدلت رأيك.</p></div>`
    };
}

async function confirmAssistantNotice() {
    if (!assistantCanWrite()) {
        if (typeof toast === 'function') toast('البوم مسموحش بنشر إعلانات من حساب المالك.', 'error');
        return false;
    }
    if (!assistantNoticeDraft) {
        if (typeof toast === 'function') toast('مفيش مسودة إعلان مستنية.', 'error');
        return false;
    }
    const draft = assistantNoticeDraft;
    if (typeof publishNoticeWithRequestId !== 'function') {
        if (typeof toast === 'function') toast('مقدرتش أنشر الإعلان دلوقتي، جرّب تاني.', 'error');
        return false;
    }
    const saved = await publishNoticeWithRequestId(draft.text, draft.requestId);
    if (!saved) return false;
    assistantNoticeDraft = null;
    if (typeof toast === 'function') toast('تمام، الإعلان اتنشر.', 'success');
    return true;
}

function cancelAssistantNotice(options = {}) {
    assistantNoticeDraft = null;
    if (!options.silent && typeof toast === 'function') toast('تمام، لغيت مسودة الإعلان.', 'info');
    return true;
}

function parseAssistantNumericToken(token) {
    const raw = String(token || '').replace(/[\s٬]/g, '');
    if (!raw) return null;
    const comma = raw.includes(',');
    const dot = raw.includes('.');
    let normalized = raw;
    if (comma && dot) {
        // The separator nearest the end is the decimal mark: both 1.000,50
        // and 1,000.50 mean one thousand and a half, never 1.0005.
        normalized = raw.lastIndexOf(',') > raw.lastIndexOf('.')
            ? raw.replace(/\./g, '').replace(',', '.')
            : raw.replace(/,/g, '');
    } else if (comma) {
        normalized = /,\d{1,2}$/.test(raw) ? raw.replace(',', '.') : raw.replace(/,/g, '');
    } else if (dot && /\.\d{3}$/.test(raw)) {
        normalized = raw.replace('.', '');
    }
    const amount = Number(normalized);
    return Number.isFinite(amount) && amount > 0 ? amount : null;
}

/** @param {string} normalized @param {number} position */
function assistantAmountScale(normalized, position) {
    const tail = normalized.slice(position, position + 40);
    if (ASSISTANT_MILLION_WORD.test(tail)) return 1000000;
    if (ASSISTANT_THOUSAND_WORD.test(tail)) return 1000;
    return 1;
}

function assistantCompositeAmount(normalized) {
    // "بمليون و٥٠٠ ألف جنيه" and "مليون و٣ جنيه" are one amount, not two.
    const match = normalized.match(/(?:(\d+(?:[,.]\\d{1,3})*)\s*)?مليون(?:ات)?(?:\s*جنيه(?:ات)?)?(?:\s*و\s*(\d+(?:[,.]\\d{1,3})*)\s*(الف|الاف)?)?/);
    if (!match) return null;
    const millions = match[1] ? parseAssistantNumericToken(match[1]) : 1;
    if (millions === null) return null;
    let total = millions * 1000000;
    if (match[2]) {
        const extra = parseAssistantNumericToken(match[2]);
        if (extra !== null) total += extra * (match[3] ? 1000 : 1);
    }
    return total;
}

function assistantParsedAmount(text) {
    const normalized = normalizeAssistantArabic(text).replace(/[،٬]/g, ',');
    const composite = assistantCompositeAmount(normalized);
    if (composite !== null) return composite;
    const numberPattern = '(\\d+(?:[,.]\\d{1,3})*)';
    const currencyMatch = normalized.match(new RegExp(`${numberPattern}\\s*(?:جنيه(?:ات)?|ج\\.?م|جم|ج)(?!\\w)`));
    if (currencyMatch) {
        const amount = parseAssistantNumericToken(currencyMatch[1]);
        if (amount !== null) return amount * assistantAmountScale(normalized, currencyMatch.index);
    }
    if (/(?:نصف|نص)\s*الف/.test(normalized)) return 500;

    const candidates = [];
    const tokenPattern = new RegExp(numberPattern, 'g');
    let match;
    while ((match = tokenPattern.exec(normalized))) {
        const token = match[1];
        const before = normalized.slice(Math.max(0, match.index - 14), match.index);
        if (/20\d{2}$/.test(token) || /(?:شقه|وحده|رقم)\s*$/.test(before)) continue;
        const amount = parseAssistantNumericToken(token);
        if (amount === null) continue;
        return amount * assistantAmountScale(normalized, match.index);
    }
    if (ASSISTANT_MILLION_WORD.test(normalized)) return 1000000;
    if (ASSISTANT_THOUSAND_WORD.test(normalized)) return 1000;
    return null;
}

function parseAssistantOperationCommand(text, now = appNow()) {
    if (assistantIsOwner()) return null;
    const raw = String(text || '').trim();
    const normalized = normalizeAssistantArabic(raw);
    // «ازاي أسجل مصروف؟» استفسار عن الطريقة، مش أمر تنفيذ: مايفتحش معاينة ناقصة.
    if (/(?:^|\s)(?:ازاي|إزاي|كيف)(?:\s|$)/.test(normalized)) return null;
    // سؤال مقارنة (مسجل مقابل مدفوع) بيتقرا كأمر تسجيل بسبب «المسجل»، فلازم يرجع لمسار الأسئلة.
    if (isAssistantRecordedVsPaidQuestion(normalized)) return null;
    const amount = assistantParsedAmount(raw);
    const period = resolveAssistantPeriodWithContext(raw, now);
    const residentMatch = resolveAssistantResident(raw);
    const resident = residentMatch.matches.length === 1 ? residentMatch.matches[0] : null;
    const residentOperation = parseAssistantResidentCommand(raw, normalized, now, resident);
    if (residentOperation) return residentOperation;
    const hasIncomeVerb = /(?:سجل|سجّل|سجللي|سجلي|قيد|قيدلي|دون|دوّن|اثبت|أثبت|اضف|أضف|ضيف|ادخل|إدخل|استلم|استلمت|استلمنا|قبضت|سدد|سداد|اخدت|أخذت)/.test(normalized)
        || /(?:^|[\s،,])(?:دفعت|حولت|حصلت?|قبض)\s+(?=\d)/.test(normalized)
        || /(?:اعمل|اعمل لي|جهز|جهزلي)\s+(?:تحصيل|دفعة|دفعه|سداد)/.test(normalized);
    const hasExpenseWord = /(?:مصروف|فاتوره|فاتورة|صرف|كهرب|عداد|اسانسير|مصعد|نظاف|سباك|سباگه)/.test(normalized);
    const hasAdjustmentWord = /(?:اعفاء|إعفاء|تخفيض|خصم|تسويه|تسوية)/.test(normalized);

    if (/(?:تقرير|تقارير|كشف حساب|اطلع تقرير)/.test(normalized)) return null;
    if (hasIncomeVerb && !hasExpenseWord && !hasAdjustmentWord && /(?:تحصيل|دفعة|دفعه|دفع|استلام|استلم|قبض|حصّل|حصل|سدد|سداد|فلوس|مبلغ)/.test(normalized)) {
        const purpose = parseAssistantOperationPurpose(normalized);
        const explicitCash = parseAssistantCashAccount(normalized);
        const cashAccountCode = explicitCash || (purpose === 'development' ? 'development' : purpose === 'emergency' ? 'emergency' : 'main');
        return {
            type: 'income', amount, resident, residentMatches: residentMatch.matches, month: period.label, raw,
            purpose, paymentMethod: parseAssistantPaymentMethod(normalized), cashAccountCode,
            cashAccountAssumed: !explicitCash,
            notes: parseAssistantOperationReason(raw)
        };
    }
    // "صرفنا كام الشهر اللي فات؟" is a question, not an expense to record.
    const writeVerb = /(?:اعمل|سجل|سجّل|قيد|دون|دوّن|اضف|أضف|ضيف|ادفع|إدفع|جهز)/.test(normalized);
    if (!amount && !writeVerb && /(?:(?:^|\s)كام(?:\s|$)|قد ايه|اد ايه|ايه هو|اكتر|اكبر|اعلى|صرفنا عليه|؟|\?)/.test(normalized)) return null;
    if ((hasIncomeVerb || /(?:اعمل|اعمل لي|سجل|سجّل|قيد|دون|دوّن|اضف|أضف|ضيف|ادفع|إدفع|صرفت|صرفنا)/.test(normalized)) && hasExpenseWord) {
        const title = raw.replace(/^.*?(?:مصروف(?:ات)?|فاتورة|فاتوره|صرفنا|صرفت|صرف|قيد|دون|دوّن)\s*[:：-]?\s*/is, '')
            .replace(/[\d٠-٩۰-۹]+(?:[.,٫٬][\d٠-٩۰-۹]{1,3})*\s*(?:ج\.?م|جم|جنيه(?:ات)?|ج)?/gi, '')
            .replace(/(?:عن|فى|في|لشهر|شهر)\s+(?:يناير|فبراير|مارس|أبريل|ابريل|مايو|يونيو|يوليو|أغسطس|اغسطس|سبتمبر|أكتوبر|اكتوبر|نوفمبر|ديسمبر)(?:\s+20\d{2})?/gi, '')
            .replace(/\s+(?:من|على)\s+(?:الخزنه|الخزينة|صندوق التطوير|صندوق الصيانه الطارئه|صندوق الصيانة الطارئة).*$/i, '')
            .replace(/^(?:ال)?(?:مصروف(?:ات)?|فاتورة|فاتوره)\s*/i, '')
            .replace(/\s+/g, ' ').replace(/^[،,:؛\s-]+|[،,:؛\s-]+$/g, '').trim();
        const explicitCash = parseAssistantCashAccount(normalized);
        return {
            type: 'expense', amount, title, month: period.label, raw,
            category: parseAssistantExpenseCategory(normalized),
            cashAccountCode: explicitCash || 'main',
            cashAccountAssumed: !explicitCash,
            notes: parseAssistantOperationReason(raw)
        };
    }
    if ((hasIncomeVerb || /(?:اعمل|اعمل لي|طبق|سجل|سجّل|اضف|أضف)/.test(normalized)) && hasAdjustmentWord) {
        const kind = /(?:تسويه|تسوية)/.test(normalized) ? 'settlement' : /(?:تخفيض|خصم)/.test(normalized) ? 'discount' : 'waiver';
        return {
            type: 'adjustment', kind, amount, resident, residentMatches: residentMatch.matches, month: period.label, raw,
            reason: parseAssistantOperationReason(raw)
        };
    }
    return null;
}

function parseAssistantMutationCommand(text, now = appNow()) {
    if (assistantIsOwner()) return null;
    const raw = String(text || '').trim();
    const normalized = normalizeAssistantArabic(raw);
    // «ازاي أعدل اشتراك شقة ٧؟» استفسار عن الطريقة، مش أمر تعديل: مايفتحش معاينة تعديل.
    if (/(?:^|\s)(?:ازاي|ازاي|إزاي|كيف)(?:\s|$)/.test(normalized)) return null;
    const action = /(?:احذف|امسح|الغ|حذف)/.test(normalized) ? 'delete'
        : /(?:عدل|تعديل|تغيير|صحح|غير\s+(?:المبلغ|البيانات|التاريخ|الشهر|الوصف))/.test(normalized) ? 'edit' : null;
    if (!action) return null;
    const period = resolveAssistantPeriodWithContext(raw, now);
    // Reuse the shared parser so edit/delete commands understand the same
    // Arabic words and separators as create commands.
    const amount = assistantParsedAmount(raw);
    const hasRequestedMarker = /(?:إلى|الى|ليصبح|خليه|خليها)/i.test(raw);
    const requestedAmount = action === 'edit' && hasRequestedMarker
        ? assistantParsedAmount(raw.replace(/^.*?(?:إلى|الى|ليصبح|خليه|خليها)\s*/i, ''))
        : null;
    const residentMatch = resolveAssistantResident(raw);
    const periodKeys = new Set((period.months || []).map(label => typeof monthLabelToKey === 'function'
        ? String(monthLabelToKey(label) || '').slice(0, 7) : String(label).slice(0, 7)));
    let type = null;
    let candidates = [];
    if (/(?:تسويه|تسوية|اعفاء|تخفيض|خصم)/.test(normalized)) {
        type = 'adjustment';
        if (residentMatch.matches.length !== 1) return { action, type, raw, error: 'حدّد المالك أو رقم الشقة بدقة قبل المتابعة.' };
        candidates = (Array.isArray(state.adjustments) ? state.adjustments : [])
            .filter(item => item.residentId === residentMatch.resident.id && periodKeys.has(String(item.effectiveMonth || '').slice(0, 7)))
            .filter(item => !/(?:تسويه|تسوية)/.test(normalized) || item.kind === 'settlement')
            .filter(item => !/(?:اعفاء)/.test(normalized) || item.kind === 'waiver')
            .filter(item => !/(?:تخفيض|خصم)/.test(normalized) || item.kind === 'discount');
    } else if (/(?:تحصيل|دفعة|استلام)/.test(normalized)) {
        type = 'income';
        if (residentMatch.matches.length !== 1) return { action, type, raw, error: 'حدّد المالك أو رقم الشقة بدقة قبل المتابعة.' };
        candidates = (Array.isArray(state.income) ? state.income : [])
            .filter(item => item.residentId === residentMatch.resident.id && period.months.includes(item.month));
        if (amount) candidates = candidates.filter(item => Math.round(Number(item.amount) * 100) === Math.round(amount * 100));
    } else if (/(?:مصروف|فاتوره|فاتورة)/.test(normalized)) {
        type = 'expense';
        candidates = (Array.isArray(state.expenses) ? state.expenses : [])
            .filter(item => period.months.includes(item.month));
        if (amount) candidates = candidates.filter(item => Math.round(Number(item.amount) * 100) === Math.round(amount * 100));
    } else if (/(?:شقه|وحده|مستاجر)/.test(normalized)) {
        type = 'resident';
        if (residentMatch.matches.length !== 1) return { action, type, raw, error: 'حدّد رقم الشقة أو اسم المالك بدقة قبل المتابعة.' };
        candidates = residentMatch.matches;
    } else {
        return null;
    }
    if (candidates.length !== 1) return {
        action, type, raw,
        error: candidates.length > 1
            ? `وجدت ${candidates.length} سجلات مطابقة. حدّد المبلغ أو بيانات أدق حتى لا أختار سجلًا بالخطأ.`
            : 'ملقتش سجل مطابق في الفترة دي. راجع الشهر والمالك والمبلغ وقولّي تاني.'
    };
    const record = candidates[0];
    if (type === 'resident' && action === 'delete'
        && ((Array.isArray(state.income) ? state.income : []).some(item => item.residentId === record.id)
            || (Array.isArray(state.adjustments) ? state.adjustments : []).some(item => item.residentId === record.id))) {
        return { action, type, raw, error: 'لا يمكن حذف شقة لها تحصيلات أو إعفاءات/تسويات مرتبطة؛ احتفظ بالسجل المالي ولا تحذف بياناتها.' };
    }
    return { action, type, id: record.id, record, resident: type === 'resident' ? record : residentMatch.resident, raw, period: period.label, requestedAmount };
}

function parseAssistantResidentEntryCommand(text) {
    if (assistantIsOwner()) return null;
    const raw = String(text || '').trim();
    const normalized = normalizeAssistantArabic(raw);
    if (!/(?:اضف|ضيف|سجل|انشئ)/.test(normalized)
        || !/(?:شقه جديده|وحده جديده|مستاجر جديد|بيانات شقه جديده)/.test(normalized)
        || /(?:تحصيل|دفعة|مصروف|فاتوره|اعفاء|تخفيض|تسويه|اعلان)/.test(normalized)) return null;
    const number = value => value ? value.replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632)).replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776)) : '';
    const apartmentNumber = number(raw.match(/(?:شقة|الوحدة)\s*(?:رقم\s*)?(\d+)/)?.[1] || '');
    const floor = number(raw.match(/(?:الدور|الطابق)\s*(\d+)/)?.[1] || '');
    const nameMatch = raw.match(/(?:باسم|اسم\s+المالك)\s*([\u0600-\u06FF\s]+?)(?=\s*(?:شقة|الوحدة|الدور|الطابق|هاتف|جوال|اشتراك|الإيجار|الايجار|مستأجر|المستأجر|\d{4}-\d{2}-\d{2}|$))/);
    const name = nameMatch ? nameMatch[1].replace(/[،,:؛\s]+$/g, '').trim() : '';
    const phone = raw.match(/(?:هاتف|جوال|موبايل)\s*[:：]?\s*([+\d٠-٩۰-۹\s-]{8,20})/)?.[1]?.trim() || '';
    const subscriptionMatch = raw.match(/(?:اشتراك(?:\s+شهري)?|قيمة\s+الاشتراك)\s*[:：]?\s*(\d+(?:[.,]\d{1,2})?)/);
    const rentMatch = raw.match(/(?:قيمة\s+)?(?:الإيجار|الايجار)\s*[:：]?\s*(\d+(?:[.,]\d{1,2})?)/);
    const depositMatch = raw.match(/(?:التأمين|تامين)\s*[:：]?\s*(\d+(?:[.,]\d{1,2})?)/);
    const tenantName = raw.match(/(?:اسم\s+)?المستأجر\s*[:：]?\s*([\u0600-\u06FF\s]+?)(?=\s*(?:هاتف|جوال|بداية|نهاية|الإيجار|الايجار|التأمين|تامين|شقة|الدور|اشتراك|\d{4}-\d{2}-\d{2}|$))/)?.[1]?.trim() || '';
    const tenantPhone = raw.match(/(?:هاتف|جوال)\s+المستأجر\s*[:：]?\s*([+\d٠-٩۰-۹\s-]{8,20})/)?.[1]?.trim() || '';
    const leaseStart = raw.match(/(?:بداية\s+الإيجار|بداية\s+الايجار)\s*[:：]?\s*(\d{4}-\d{2}-\d{2})/)?.[1] || '';
    const leaseEnd = raw.match(/(?:نهاية\s+الإيجار|نهاية\s+الايجار)\s*[:：]?\s*(\d{4}-\d{2}-\d{2})/)?.[1] || '';
    const subscriptionAmount = subscriptionMatch ? parseAssistantNumericToken(subscriptionMatch[1]) : null;
    const rentAmount = rentMatch ? parseAssistantNumericToken(rentMatch[1]) : null;
    const depositAmount = depositMatch ? parseAssistantNumericToken(depositMatch[1]) : null;
    const missing = [];
    if (!name) missing.push('اسم المالك');
    if (!apartmentNumber) missing.push('رقم الشقة');
    if (!floor) missing.push('الدور');
    if (missing.length) return { raw, error: `أحتاج ${missing.join(' و')} صراحةً. مثال: «أضف شقة جديدة باسم أحمد، شقة ٨، الدور ٢».` };
    if (!Number(state.floorCount) || !Number(state.apartmentsPerFloor)) {
        return { raw, error: 'لا أستطيع تجهيز شقة جديدة قبل ضبط عدد الأدوار والشقق لكل دور من إعدادات العقار.' };
    }
    if (!Number.isFinite(Number(apartmentNumber)) || !Number.isFinite(Number(floor))
        || (subscriptionAmount !== null && (!Number.isFinite(subscriptionAmount) || subscriptionAmount < 0))
        || (rentAmount !== null && (!Number.isFinite(rentAmount) || rentAmount < 0))
        || (depositAmount !== null && (!Number.isFinite(depositAmount) || depositAmount < 0))) {
        return { raw, error: 'راجع أرقام الشقة والدور والاشتراك والإيجار والتأمين؛ يجب أن تكون أرقامًا صحيحة وغير سالبة.' };
    }
    const floorNumber = Number(floor);
    const apartmentValue = Number(apartmentNumber);
    if (!Number.isInteger(floorNumber) || floorNumber < 1 || floorNumber > state.floorCount
        || !Number.isInteger(apartmentValue)
        || apartmentValue < (floorNumber - 1) * state.apartmentsPerFloor + 1
        || apartmentValue > floorNumber * state.apartmentsPerFloor) {
        return { raw, error: 'رقم الشقة لا يطابق الدور حسب توزيع العقار. راجع الدور ورقم الشقة قبل المتابعة.' };
    }
    const apartmentKey = value => String(value ?? '').replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, digit => String(digit.charCodeAt(0) - 1776)).replace(/^0+(?=\d)/, '');
    const existing = (Array.isArray(state.residents) ? state.residents : [])
        .find(item => apartmentKey(item.apartmentNumber) === apartmentKey(apartmentNumber));
    if (existing) return { raw, error: `الشقة ${assistantApartment(apartmentNumber)} مسجلة بالفعل باسم ${assistantResidentName(existing)}. استخدم أمر تعديل بياناتها بدل إضافة سجل مكرر.` };
    const rented = Boolean(tenantName || /(?:مؤجره|مستاجر|مستاجره)/.test(normalized));
    if (rented && !tenantName) return { raw, error: 'أضف اسم المستأجر صراحةً، أو افتح نموذج الشقة وأكمل بيانات المستأجر.' };
    return { raw, name, apartmentNumber, floor, phone, subscriptionAmount, rented, tenantName, tenantPhone, leaseStart, leaseEnd, rentAmount, depositAmount };
}

function buildAssistantResidentEntryPreview(entry) {
    if (!entry) return null;
    if (entry.error) return { id: 'resident-entry-needs-clarification', title: 'بيانات الشقة ناقصة أو مش مظبوطة', html: assistantNote(entry.error) };
    if (assistantOperationContext || assistantResidentEntryDraft || assistantMutationDraft) return {
        id: 'mutation-pending', title: 'كمّل العملية الحالية الأول', html: assistantNote('فيه عملية تانية لسه مستنية أو بتتحفظ.')
    };
    assistantResidentEntryDraft = { ...entry, requestId: generateId() };
    const lines = [
        `المالك: ${entry.name}`,
        `الشقة: ${assistantApartment(entry.apartmentNumber)} · الدور ${assistantNumber(entry.floor)}`,
        `الاشتراك: ${entry.subscriptionAmount === null ? 'القيمة الافتراضية المعتمدة' : assistantMoney(entry.subscriptionAmount)}`,
        entry.rented ? `المستأجر: ${entry.tenantName}` : 'الشقة: غير مؤجرة'
    ];
    if (entry.rentAmount !== null) lines.push(`الإيجار: ${assistantMoney(entry.rentAmount)}`);
    if (entry.depositAmount !== null) lines.push(`التأمين: ${assistantMoney(entry.depositAmount)}`);
    return {
        id: 'resident-entry-preview', title: 'معاينة بيانات الشقة والمستأجر',
        html: `<div class="assistant-action-preview"><p class="assistant-notice-preview">${lines.map(assistantEscape).join('<br>')}</p>
            <p class="assistant-note">لن تُسجل البيانات الآن. افتح نموذج الشقة الرسمي لمراجعتها وإكمال أي حقول ناقصة، ثم اضغط «تأكيد الحفظ» داخله.</p>
            <div class="assistant-action-buttons" role="group" aria-label="مراجعة بيانات الشقة">
                <button type="button" class="assistant-action-confirm" data-on="click" data-action="openAssistantResidentEntry">فتح النموذج الرسمي</button>
                <button type="button" class="assistant-action-cancel" data-on="click" data-action="cancelAssistantResidentEntry">إلغاء</button>
            </div></div>`
    };
}

function openAssistantResidentEntry() {
    const draft = assistantResidentEntryDraft;
    if (!draft || !assistantCanWrite() || assistantOperationContext) return false;
    startAssistantOperationContext({ ...draft, type: 'resident', action: 'create', mode: 'create' });
    if (typeof window.openResidentModal !== 'function') {
        clearAssistantOperationContext();
        if (typeof toast === 'function') toast('نموذج الشقة مش بيفتح دلوقتي، جرّب تاني.', 'error');
        return false;
    }
    window.openResidentModal('add');
    const setValue = (id, value) => { const input = /** @type {HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement | null} */ (document.getElementById(id)); if (input && value !== null && value !== undefined && value !== '') input.value = String(value); };
    const floor = /** @type {HTMLSelectElement | null} */ (document.getElementById('residentFloor'));
    if (floor) floor.value = draft.floor;
    if (typeof window.updateResidentApartmentOptions === 'function') window.updateResidentApartmentOptions(draft.apartmentNumber);
    setValue('residentName', draft.name);
    setValue('residentApartment', draft.apartmentNumber);
    setValue('residentPhone', draft.phone);
    setValue('residentAmount', draft.subscriptionAmount);
    const rented = /** @type {HTMLInputElement | null} */ (document.getElementById('residentIsRented'));
    if (rented) rented.checked = draft.rented;
    setValue('residentTenantName', draft.tenantName);
    setValue('residentTenantPhone', draft.tenantPhone);
    setValue('residentLeaseStart', draft.leaseStart);
    setValue('residentLeaseEnd', draft.leaseEnd);
    setValue('residentRentAmount', draft.rentAmount);
    setValue('residentDepositAmount', draft.depositAmount);
    if (typeof window.toggleResidentTenantFields === 'function') window.toggleResidentTenantFields();
    const submit = assistantOperationSubmitButton('resident', 'create');
    if (submit) submit.textContent = assistantOperationConfirmationLabel('resident');
    assistantResidentEntryDraft = null;
    if (typeof closeModal === 'function') closeModal('assistantModal');
    return true;
}

function cancelAssistantResidentEntry() {
    assistantResidentEntryDraft = null;
    if (typeof toast === 'function') toast('تمام، لغيت مسودة الشقة ومحفظتش حاجة.', 'info');
}

function assistantMutationRecordLabel(mutation) {
    const record = mutation.record;
    if (mutation.type === 'resident') return `الشقة ${assistantApartment(record.apartmentNumber)} · ${assistantResidentName(record)}`;
    if (mutation.type === 'income') return `تحصيل ${assistantMoney(record.amount)}${mutation.requestedAmount ? ` (من ${assistantMoney(record.amount)} إلى ${assistantMoney(mutation.requestedAmount)})` : ''} · ${assistantResidentName(mutation.resident)} · شقة ${assistantApartment(mutation.resident.apartmentNumber)} · ${displayMonth(record.month)}`;
    if (mutation.type === 'expense') return `مصروف ${record.title} · ${assistantMoney(record.amount)}${mutation.requestedAmount ? ` (من ${assistantMoney(record.amount)} إلى ${assistantMoney(mutation.requestedAmount)})` : ''} · ${displayMonth(record.month)}`;
    const kind = { waiver: 'إعفاء', discount: 'تخفيض', settlement: 'تسوية', prior_balance: 'تسوية رصيد سابق' }[record.kind] || 'إجراء مالي';
    return `${kind} ${assistantMoney(record.amount)}${mutation.requestedAmount ? ` (من ${assistantMoney(record.amount)} إلى ${assistantMoney(mutation.requestedAmount)})` : ''} · ${assistantResidentName(mutation.resident)} · شقة ${assistantApartment(mutation.resident.apartmentNumber)} · ${displayMonth(String(record.effectiveMonth || '').slice(0, 7))}`;
}

function buildAssistantMutationPreview(mutation) {
    if (!mutation) return null;
    if (mutation.error) return { id: 'mutation-needs-clarification', title: 'محتاج توضيح أكتر', html: assistantNote(mutation.error) };
    if (assistantOperationContext || assistantMutationDraft) return {
        id: 'mutation-pending', title: 'كمّل العملية الحالية الأول',
        html: assistantNote('فيه عملية تانية لسه مستنية أو بتتحفظ. كمّلها أو الغيها قبل ما نبدأ تعديل أو حذف جديد.')
    };
    assistantMutationDraft = { ...mutation, requestId: generateId(), expectedRecord: JSON.stringify(mutation.record) };
    const deleting = mutation.action === 'delete';
    return {
        id: deleting ? 'mutation-delete-preview' : 'mutation-edit-preview',
        title: deleting ? 'مراجعة حذف سجل' : 'مراجعة تعديل سجل',
        html: `<div class="assistant-action-preview"><p class="assistant-notice-preview">${assistantEscape(assistantMutationRecordLabel(assistantMutationDraft))}</p>
            <p class="assistant-note">${deleting ? 'لن يُحذف السجل إلا بعد ضغط «تأكيد الحذف» هنا، وسيُسجل الحذف في سجل العمليات. قد تمنع ضوابط النظام حذف السجلات المرتبطة.' : 'لم تتغير البيانات. افتح النموذج الرسمي وراجع الحقول ثم أكد الحفظ من داخله؛ سيُسجل التعديل في سجل العمليات.'}</p>
            <div class="assistant-action-buttons" role="group" aria-label="مراجعة التغيير الإداري">
                <button type="button" class="assistant-action-confirm" data-on="click" data-action="${deleting ? 'confirmAssistantMutationDelete' : 'openAssistantMutationEdit'}">${deleting ? 'تأكيد الحذف' : 'فتح نموذج التعديل'}</button>
                <button type="button" class="assistant-action-cancel" data-on="click" data-action="cancelAssistantMutation">إلغاء</button>
            </div></div>`
    };
}

function openAssistantMutationEdit() {
    const draft = assistantMutationDraft;
    if (!draft || draft.action !== 'edit' || !assistantCanWrite()) return false;
    const currentRows = draft.type === 'resident' ? state.residents
        : draft.type === 'income' ? state.income
            : draft.type === 'expense' ? state.expenses : state.adjustments;
    const currentRecord = (Array.isArray(currentRows) ? currentRows : []).find(item => item.id === draft.id);
    if (!currentRecord || JSON.stringify(currentRecord) !== draft.expectedRecord) {
        assistantMutationDraft = null;
        if (typeof toast === 'function') toast('تغير السجل منذ المعاينة. أعد تحميل البيانات ثم جهّز التعديل من جديد.', 'error');
        return false;
    }
    startAssistantOperationContext({ ...draft, mode: 'edit', action: 'edit' });
    const opener = draft.type === 'resident' ? 'editResident'
        : draft.type === 'income' ? 'openIncomeEditModal'
            : draft.type === 'expense' ? 'openExpenseEditModal' : 'openAdjustmentModal';
    if (typeof window[opener] !== 'function') {
        clearAssistantOperationContext();
        if (typeof toast === 'function') toast('نموذج التعديل مش بيفتح دلوقتي، جرّب تاني.', 'error');
        return false;
    }
    if (draft.type === 'adjustment') {
        window[opener](draft.resident.id);
        if (typeof window.editAdjustment === 'function') window.editAdjustment(draft.id);
    } else window[opener](draft.id);
    if (draft.requestedAmount && draft.type === 'income') {
        const input = /** @type {HTMLInputElement | null} */ (document.getElementById('incomeEditAmount'));
        if (input) input.value = String(draft.requestedAmount);
    } else if (draft.requestedAmount && draft.type === 'expense') {
        const input = /** @type {HTMLInputElement | null} */ (document.getElementById('expenseAmount'));
        if (input) input.value = String(draft.requestedAmount);
        if (typeof window.previewExpense === 'function') window.previewExpense();
    } else if (draft.requestedAmount && draft.type === 'adjustment') {
        const input = /** @type {HTMLInputElement | null} */ (document.getElementById('adjustmentAmount'));
        if (input) input.value = String(draft.requestedAmount);
        if (typeof window.updateAdjustmentDueHint === 'function') window.updateAdjustmentDueHint();
    }
    const submitButton = assistantOperationSubmitButton(draft.type, 'edit');
    if (submitButton) submitButton.textContent = assistantOperationConfirmationLabel(draft.type);
    assistantMutationDraft = null;
    if (typeof closeModal === 'function') closeModal('assistantModal');
    return true;
}

async function confirmAssistantMutationDelete() {
    const draft = assistantMutationDraft;
    if (!draft || draft.processing || draft.action !== 'delete' || !assistantCanWrite()) return false;
    const currentRows = draft.type === 'resident' ? state.residents
        : draft.type === 'income' ? state.income
            : draft.type === 'expense' ? state.expenses : state.adjustments;
    const currentRecord = (Array.isArray(currentRows) ? currentRows : []).find(item => item.id === draft.id);
    if (!currentRecord || JSON.stringify(currentRecord) !== draft.expectedRecord) {
        assistantMutationDraft = null;
        if (typeof toast === 'function') toast('تغير السجل منذ المعاينة. لم يُنفّذ الحذف؛ أعد المعاينة.', 'error');
        return false;
    }
    draft.processing = true;
    const type = `${draft.type}_delete`;
    startAssistantOperationContext({ ...draft, type, mode: 'delete', action: 'delete' });
    const deleter = draft.type === 'resident' ? 'deleteResident'
        : draft.type === 'income' ? 'deleteIncome'
            : draft.type === 'expense' ? 'deleteExpense' : 'deleteAdjustment';
    if (typeof window[deleter] !== 'function') {
        clearAssistantOperationContext();
        if (typeof toast === 'function') toast('مقدرتش أكمل الحذف دلوقتي، جرّب تاني.', 'error');
        return false;
    }
    let deleteError = null;
    try {
        await window[deleter](draft.id, draft.requestId);
    } catch (error) {
        deleteError = error;
    }
    const rowsAfter = draft.type === 'resident' ? state.residents
        : draft.type === 'income' ? state.income
            : draft.type === 'expense' ? state.expenses : state.adjustments;
    const stillPresent = (Array.isArray(rowsAfter) ? rowsAfter : []).some(item => item.id === draft.id);
    const context = assistantOperationContext?.requestId === draft.requestId ? assistantOperationContext : null;
    if (deleteError || stillPresent) {
        draft.processing = false;
        clearAssistantOperationContext();
        appendAssistantOperationFailure(context?.status === 'uncertain' || deleteError
            ? 'لم يتأكد حذف السجل. حدّث البيانات وراجع سجل التدقيق؛ اكتب «تحققت من السجل» لإغلاق العملية قبل أي محاولة جديدة.'
            : 'لم يُحذف السجل. راجع رسالة التحقق أو أعد المعاينة.');
        return false;
    }
    if (context) completeAssistantOperation(draft.requestId);
    assistantMutationDraft = null;
    return true;
}

function cancelAssistantMutation() {
    assistantMutationDraft = null;
    if (assistantOperationContext?.action === 'edit' && assistantOperationContext.status === 'ready') clearAssistantOperationContext();
    if (typeof toast === 'function') toast('تمام، لغيت العملية ومفيش حاجة اتغيرت.', 'info');
}

function assistantOperationMissing(operation) {
    if (!operation) return ['بيانات العملية'];
    const missing = [];
    if (operation.type === 'resident_edit') {
        if (!operation.residentId) missing.push('المالك أو رقم الشقة الصحيح');
        if (!operation.phone && !operation.tenantName && !operation.tenantPhone && !operation.leaseStart && !operation.leaseEnd && !operation.amount && !operation.billingStartMonth) missing.push('البيان المطلوب تعديله');
        if ((operation.tenantName || operation.tenantPhone || operation.leaseStart || operation.leaseEnd) && operation.residentRented !== true) missing.push('تأكيد أن الشقة مسجلة كمؤجرة');
        if (operation.leaseStart && !isValidAssistantIsoDate(operation.leaseStart)) missing.push('بداية الإيجار بصيغة YYYY-MM-DD صحيحة');
        if (operation.leaseEnd && !isValidAssistantIsoDate(operation.leaseEnd)) missing.push('نهاية الإيجار بصيغة YYYY-MM-DD صحيحة');
        const effectiveLeaseStart = operation.leaseStart || operation.residentLeaseStart;
        const effectiveLeaseEnd = operation.leaseEnd || operation.residentLeaseEnd;
        if (isValidAssistantIsoDate(effectiveLeaseStart) && isValidAssistantIsoDate(effectiveLeaseEnd)
            && effectiveLeaseEnd < effectiveLeaseStart) missing.push('نهاية الإيجار في أو بعد بدايته');
        return missing;
    }
    if (operation.type === 'resident') {
        if (!operation.name) missing.push('اسم المالك');
        if (!operation.apartmentNumber) missing.push('رقم الشقة');
        return missing;
    }
    if (!operation.amount) missing.push('المبلغ');
    if (operation.type === 'expense' && !String(operation.title || '').trim()) missing.push('وصف المصروف أو بنده');
    if (operation.type !== 'expense' && !operation.resident) {
        missing.push(operation.residentMatches?.length > 1 ? 'رقم الشقة لتحديد المالك' : 'المالك أو رقم الشقة');
    }
    if (operation.type === 'income' && !operation.paymentMethod) missing.push('طريقة الدفع');
    if (operation.type === 'income' && operation.purpose === 'other' && !operation.notes) missing.push('تفاصيل الغرض في الملاحظات');
    if (operation.type === 'income' && operation.purpose === 'settlement') missing.push('اتفاق التسوية المفتوح');
    if (operation.type === 'adjustment' && !operation.reason) missing.push('سبب الإجراء');
    return Array.from(new Set(missing));
}

function assistantOperationCanExecute(operation) {
    return Boolean(operation && assistantOperationMissing(operation).length === 0
        && (operation.type !== 'expense' || operation.title)
        && !assistantExpenseBalanceInfo(operation)?.fundInsufficient);
}

function assistantExpenseBalanceInfo(operation) {
    if (operation?.type !== 'expense' || typeof getCashAccountBalance !== 'function') return null;
    const cashAccountCode = ['main', 'development', 'emergency'].includes(operation.cashAccountCode)
        ? operation.cashAccountCode : 'main';
    const balance = Number(getCashAccountBalance(cashAccountCode)) || 0;
    const amount = Number(operation.amount) || 0;
    return {
        cashAccountCode,
        balance,
        balanceAfter: balance - amount,
        mainOverdraft: cashAccountCode === 'main' && amount > balance + 0.000001,
        fundInsufficient: cashAccountCode !== 'main' && amount > balance + 0.000001
    };
}

function assistantOperationFollowupPatch(text, operation) {
    if (!operation || assistantIsOwner()) return null;
    const raw = String(text || '').trim();
    const normalized = normalizeAssistantArabic(raw);
    if (/(?:سجل|سجّل|سجللي|سجلي|قيد|قيدلي|دون|دوّن|اثبت|اضف|أضف|ضيف|استلم|قبض|اعمل|طبق|انشر|اكتب)/.test(normalized)) return null;
    const patch = {};
    const method = parseAssistantPaymentMethod(normalized);
    const cashAccountCode = parseAssistantCashAccount(normalized);
    const amount = assistantParsedAmount(raw);
    const residentMatch = resolveAssistantResident(raw);
    const period = resolveAssistantPeriod(raw, appNow());
    const reason = parseAssistantOperationReason(raw);
    const hasReasonSignal = /(?:بسبب|علشان|عشان|السبب)/.test(normalized);
    const category = operation.type === 'expense' ? parseAssistantExpenseCategory(normalized) : ASSISTANT_OPERATION_CATEGORIES.other;
    const expenseTitleMatch = operation.type === 'expense' && raw.match(/(?:وصف|بند|اسم المصروف|المصروف هو)\s*[:：-]?\s*(.+)$/i);
    const hasOperationDetail = Boolean(method || cashAccountCode || amount || residentMatch.matches.length || hasReasonSignal
        || (operation.type === 'expense' && (category !== ASSISTANT_OPERATION_CATEGORIES.other || expenseTitleMatch)));
    if (!hasOperationDetail) return null;
    if (method) patch.paymentMethod = method;
    if (cashAccountCode) patch.cashAccountCode = cashAccountCode;
    if (amount) patch.amount = amount;
    if (residentMatch.matches.length === 1) {
        patch.resident = residentMatch.matches[0];
        patch.residentMatches = residentMatch.matches;
    }
    if (hasAssistantTimeHint(raw)) patch.month = period.label;
    if (reason) {
        if (operation.type === 'adjustment') patch.reason = reason;
        else patch.notes = reason;
    }
    if (operation.type === 'expense') {
        if (category !== ASSISTANT_OPERATION_CATEGORIES.other) {
            patch.category = category;
            if (!operation.title && !expenseTitleMatch) patch.title = category;
        }
        if (expenseTitleMatch) patch.title = expenseTitleMatch[1].trim();
    }
    if (operation.type === 'income') {
        const purpose = parseAssistantOperationPurpose(normalized);
        if (/(?:اشتراك|شهري)/.test(normalized)) patch.purpose = 'subscription';
        else if (/(?:تطوير|تحسين|صيانه طارئه|طوارئ|غرض اخر|غرض تاني|اخرى)/.test(normalized)) {
            patch.purpose = purpose;
            if (purpose === 'development') patch.cashAccountCode = 'development';
            if (purpose === 'emergency') patch.cashAccountCode = 'emergency';
        }
    }
    return Object.keys(patch).length ? patch : null;
}

function mergeAssistantOperationFollowup(text, now = appNow()) {
    const previous = assistantOperationDraft;
    const patch = assistantOperationFollowupPatch(text, previous);
    if (!patch) return null;
    const merged = {
        ...previous,
        ...patch,
        raw: `${previous.raw} · ${String(text || '').trim()}`,
        followupNote: buildAssistantOperationChangeNote(previous, patch)
    };
    return buildAssistantOperationPreview(merged, now);
}

function buildAssistantOperationChangeNote(previous, patch) {
    const changes = [];
    if (Object.prototype.hasOwnProperty.call(patch, 'amount')) changes.push(`المبلغ إلى ${assistantMoney(patch.amount)}`);
    if (Object.prototype.hasOwnProperty.call(patch, 'month')) changes.push(`الشهر إلى ${displayMonth(patch.month)}`);
    if (Object.prototype.hasOwnProperty.call(patch, 'cashAccountCode')) changes.push(`الصندوق إلى ${ASSISTANT_CASH_LABELS[patch.cashAccountCode] || patch.cashAccountCode}`);
    if (Object.prototype.hasOwnProperty.call(patch, 'paymentMethod')) changes.push(`طريقة الدفع إلى ${ASSISTANT_OPERATION_PAYMENT_METHODS[patch.paymentMethod] || patch.paymentMethod}`);
    if (Object.prototype.hasOwnProperty.call(patch, 'resident')) changes.push(`المالك إلى ${assistantResidentName(patch.resident)} · شقة ${assistantApartment(patch.resident.apartmentNumber)}`);
    if (Object.prototype.hasOwnProperty.call(patch, 'reason')) changes.push('سبب الإجراء');
    if (Object.prototype.hasOwnProperty.call(patch, 'notes')) changes.push('الملاحظات');
    return changes.length ? `اتعدلت المسودة: ${changes.join('، ')}.` : '';
}

function buildAssistantOperationPreview(operation, now = appNow()) {
    if (!operation) return null;
    if (assistantOperationContext || assistantMutationDraft || assistantResidentEntryDraft) {
        const context = assistantOperationContext;
        return {
            id: 'operation-pending',
            title: 'هناك عملية قيد المراجعة',
            html: assistantNote(context?.status === 'uncertain'
                ? 'نتيجة الحفظ السابق غير مؤكدة. حدّث البيانات وتحقق من سجل التدقيق قبل بدء عملية جديدة.'
                : 'أكمل أو ألغِ النموذج أو المعاينة المفتوحة أولًا؛ لن أستبدل بيانات العملية الحالية.')
        };
    }
    const residentEdit = operation.type === 'resident_edit'
        ? (Array.isArray(state.residents) ? state.residents : []).find(item => item.id === operation.residentId)
        : null;
    assistantOperationDraft = {
        ...operation,
        requestId: operation.requestId || (typeof generateId === 'function' ? generateId() : `assistant-${Date.now()}`),
        ...(residentEdit ? { expectedRecord: JSON.stringify(residentEdit) } : {})
    };
    operation = assistantOperationDraft;
    const labels = { income: 'تحصيل', expense: 'مصروف', adjustment: 'إعفاء أو تخفيض أو تسوية', resident: 'بيانات الشقة', resident_edit: 'تعديل بيانات الشقة' };
    const missing = assistantOperationMissing(operation);
    if (missing.length) {
        return {
            id: 'operation-missing',
            title: `بيانات ${labels[operation.type]} ناقصة`,
            html: `${assistantNote(`أقدر أجهز ${labels[operation.type]} يا باشا، بس ناقصني: ${missing.join(' و')}.`)}${assistantNote('كمّلها في رسالة تانية، مثلًا: «نقدي في الخزنة الرئيسية» أو «السبب ظرف صحي». وبعدين راجع الملخص قبل الحفظ.')}${assistantActionButtons(operation, false)}`
        };
    }
    const adjustmentKindLabels = { waiver: 'إعفاء', discount: 'تخفيض', settlement: 'تسوية', prior_balance: 'تسوية رصيد سابق' };
    const target = operation.type === 'resident_edit'
        ? `${operation.name || '—'} · شقة ${assistantApartment(operation.apartmentNumber)}${operation.phone ? ` · هاتف المالك ${operation.phone}` : ''}${operation.tenantName ? ` · اسم المستأجر ${operation.tenantName}` : ''}${operation.tenantPhone ? ` · هاتف المستأجر ${operation.tenantPhone}` : ''}${operation.leaseStart ? ` · بداية الإيجار ${operation.leaseStart}` : ''}${operation.leaseEnd ? ` · نهاية الإيجار ${operation.leaseEnd}` : ''}${operation.amount ? ` · اشتراك ${assistantMoney(operation.amount)}` : ''}${operation.billingStartMonth ? ` · بدء ${displayMonth(operation.billingStartMonth)}` : ''}`
        : operation.type === 'resident'
        ? `${operation.name || '—'} · شقة ${assistantApartment(operation.apartmentNumber)}${operation.amount ? ` · اشتراك ${assistantMoney(operation.amount)}` : ''}${operation.phone ? ` · ${operation.phone}` : ''}`
        : operation.type === 'expense'
        ? `${operation.title} · ${assistantMoney(operation.amount)} · ${displayMonth(operation.month)} · ${operation.category || 'أخرى'} · ${ASSISTANT_CASH_LABELS[operation.cashAccountCode] || ASSISTANT_CASH_LABELS.main}`
        : `${operation.type === 'adjustment' ? `${adjustmentKindLabels[operation.kind] || 'إجراء'} · ` : ''}${assistantResidentName(operation.resident)} · شقة ${assistantApartment(operation.resident.apartmentNumber)} · ${assistantMoney(operation.amount)} · ${displayMonth(operation.month)}${operation.type === 'income' ? ` · ${operation.purpose === 'subscription' ? 'اشتراك شهري' : operation.purpose} · ${ASSISTANT_OPERATION_PAYMENT_METHODS[operation.paymentMethod] || ''} · ${ASSISTANT_CASH_LABELS[operation.cashAccountCode] || ASSISTANT_CASH_LABELS.main}` : ''}`;
    const assumed = operation.cashAccountAssumed ? assistantNote('ما قلتش أنهي صندوق، فاخترت الخزنة الرئيسية. تقدر تغيّرها قبل التنفيذ.') : '';
    const balanceInfo = assistantExpenseBalanceInfo(operation);
    const balanceNotice = balanceInfo?.mainOverdraft
        ? assistantNote(`خد بالك: رصيد الخزنة الرئيسية ${assistantMoney(balanceInfo.balance)}، وهيبقى ${assistantMoney(balanceInfo.balanceAfter)} بعد المصروف. لو كتبت «أكد التسجيل» يبقى موافق على كده، وهيتسجل في سجل التدقيق.`)
        : balanceInfo?.fundInsufficient
            ? assistantNote(`رصيد ${ASSISTANT_CASH_LABELS[balanceInfo.cashAccountCode]} (${assistantMoney(balanceInfo.balance)}) مش كفاية للمصروف ده. قولّي صندوق تاني أو مبلغ أقل قبل التسجيل.`)
            : '';
    return {
        id: 'operation-preview',
        title: `معاينة ${labels[operation.type]} قبل الإدخال`,
        html: `<div class="assistant-action-preview"><p class="assistant-notice-preview">${assistantEscape(target)}</p>
            ${operation.followupNote ? `<p class="assistant-change-note" role="status">${assistantEscape(operation.followupNote)}</p>` : ''}
            ${assumed}${balanceNotice}${assistantOperationCanExecute(operation) ? '<p class="assistant-note">راجع الملخص ثم اكتب «أكد التسجيل» لإتمام الحفظ. ستبقى المحادثة مفتوحة وتُطبّق قواعد التحقق والحفظ المعتادة.</p>' : ''}
            ${assistantActionButtons(operation, assistantOperationCanExecute(operation))}</div>`
    };
}

function assistantActionButtons(operation, ready) {
    const blockedByFunds = assistantExpenseBalanceInfo(operation)?.fundInsufficient;
    const nextStep = ready
        ? 'اكتب «أكد التسجيل» بعد مراجعة البيانات لإتمام العملية.'
        : blockedByFunds
            ? 'لا يمكن تسجيل هذا المصروف من الصندوق المحدد؛ اذكر صندوقًا آخر أو مبلغًا أقل.'
            : 'أرسل البيانات الناقصة في رسالة تالية، أو اكتب «إلغاء» للتراجع.';
    const formHint = assistantOperationCanOpenForm(operation) ? ' وللمراجعة في شاشة التطبيق اكتب «افتح النموذج».' : '';
    return `<p class="assistant-note assistant-next-step" role="status">${nextStep}${formHint}</p>`;
}

function assistantOperationCanOpenForm(operation) {
    if (!operation) return false;
    if (operation.type === 'adjustment') return Boolean(operation.resident?.id);
    if (operation.type === 'resident_edit') return Boolean(operation.residentId);
    return true;
}

function assistantOperationSuccessHtml(operation) {
    const labels = { income: 'التحصيل', expense: 'المصروف', adjustment: 'الإجراء المالي', resident: 'بيانات الشقة', resident_edit: 'تعديل بيانات الشقة' };
    const kindLabels = { waiver: 'إعفاء', discount: 'تخفيض', settlement: 'تسوية', prior_balance: 'تسوية رصيد سابق' };
    const typeLabel = labels[operation?.type] || 'العملية';
    const kind = operation?.type === 'adjustment' ? ` (${kindLabels[operation.kind] || 'إجراء'})` : '';
    const target = operation?.type === 'resident_edit'
        ? `${operation.name || '—'} · شقة ${assistantApartment(operation.apartmentNumber)}${operation.phone ? ` · ${operation.phone}` : ''}${operation.tenantName ? ` · اسم المستأجر ${operation.tenantName}` : ''}${operation.tenantPhone ? ` · هاتف المستأجر ${operation.tenantPhone}` : ''}${operation.leaseStart ? ` · بداية الإيجار ${operation.leaseStart}` : ''}${operation.leaseEnd ? ` · نهاية الإيجار ${operation.leaseEnd}` : ''}${operation.amount ? ` · اشتراك ${assistantMoney(operation.amount)}` : ''}`
        : operation?.type === 'resident'
        ? `${operation.name || '—'} · شقة ${assistantApartment(operation.apartmentNumber)}${operation.phone ? ` · ${operation.phone}` : ''}${operation.amount ? ` · اشتراك ${assistantMoney(operation.amount)}` : ''}`
        : operation?.type === 'expense'
        ? `${operation.title} · ${assistantMoney(operation.amount)} · ${displayMonth(operation.month)}`
        : `${assistantResidentName(operation?.resident)} · شقة ${assistantApartment(operation?.resident?.apartmentNumber)} · ${assistantMoney(operation?.amount)} · ${displayMonth(operation?.month)}`;
    const nextQuery = operation?.type === 'expense' ? 'مصروفات الشهر' : operation?.type === 'resident' || operation?.type === 'resident_edit' ? 'بيانات العمارة' : 'ملخص الشهر';
    return `<div class="assistant-operation-success" role="status">
        <p class="assistant-success-title"><i class="fa-solid fa-circle-check" aria-hidden="true"></i> تم حفظ ${assistantEscape(typeLabel)}${assistantEscape(kind)} بنجاح</p>
        <p class="assistant-success-detail">${assistantEscape(target)}</p>
        <p class="assistant-note">تمت العملية وسجلتها في سجل التدقيق. تقدر تسألني دلوقتي: «${assistantEscape(nextQuery)}» أو «آخر الحركات».</p>
    </div>`;
}

function openAssistantOperation() {
    if (!assistantOperationDraft || assistantIsOwner() || assistantOperationContext) return false;
    const draft = assistantOperationDraft;
    const opener = draft.type === 'income' ? 'openAssistantIncomeDraft'
        : draft.type === 'expense' ? 'openAssistantExpenseDraft'
            : (draft.type === 'resident' || draft.type === 'resident_edit') ? 'openAssistantResidentDraft' : 'openAssistantAdjustmentDraft';
    const openForm = assistantGlobalFunction(opener);
    if (openForm) {
        if (!assistantOperationCanOpenForm(draft)) return false;
        if (!closeAssistantForNavigation()) return false;
        let opened = false;
        try {
            opened = openForm(draft) !== false;
        } catch (error) {
            console.error('Assistant operation form failed to open.', error);
        }
        if (!opened) {
            if (typeof toast === 'function') toast('النموذج مفتحش. كمّل البيانات الناقصة هنا في الشات وجرّب تاني.', 'error');
            openAssistantModal();
            return false;
        }
        startAssistantOperationContext(draft);
        assistantOperationDraft = null;
        return true;
    }
    if (typeof toast === 'function') toast('نموذج العملية مش بيفتح دلوقتي، جرّب تاني.', 'error');
    return false;
}

function assistantOperationSubmitButton(type, mode = 'create') {
    if (typeof document === 'undefined') return null;
    if (type === 'income') return document.getElementById(mode === 'edit' ? 'incomeEditSubmitButton' : 'incomeSubmitButton');
    if (type === 'expense') return document.getElementById('expenseSubmitButton');
    if (type === 'adjustment') return document.getElementById('adjustmentSaveButton');
    if (type === 'resident') return document.querySelector('#residentForm button[type="submit"]');
    return null;
}

function assistantOperationConfirmationLabel(type) {
    if (assistantOperationContext?.action === 'edit') return ({
        income: 'تأكيد تعديل التحصيل عبر عم عبده',
        expense: 'تأكيد تعديل المصروف عبر عم عبده',
        adjustment: 'تأكيد تعديل الإجراء عبر عم عبده',
        resident: 'تأكيد تعديل بيانات الشقة عبر عم عبده'
    })[type] || 'تأكيد التعديل عبر عم عبده';
    return ({
        income: 'تأكيد وتسجيل التحصيل عبر عم عبده',
        expense: 'تأكيد وتسجيل المصروف عبر عم عبده',
        adjustment: 'تأكيد وحفظ الإجراء عبر عم عبده',
        resident: 'تأكيد حفظ بيانات الشقة عبر عم عبده'
    })[type] || 'تأكيد العملية عبر عم عبده';
}

function getAssistantOperationSubmitLabel(type, fallbackLabel) {
    return assistantOperationContext?.type === type
        ? assistantOperationConfirmationLabel(type)
        : fallbackLabel;
}

function startAssistantOperationContext(draft) {
    const type = draft.type === 'resident_edit' ? 'resident' : draft.type;
    const mode = draft.mode || (draft.type === 'resident_edit' ? 'edit' : 'create');
    const action = draft.action || (draft.type === 'resident_edit' ? 'edit' : 'create');
    const resident = draft.type === 'resident_edit'
        ? (Array.isArray(state.residents) ? state.residents : []).find(item => item.id === draft.residentId)
        : null;
    const button = assistantOperationSubmitButton(type, mode);
    const auditHost = typeof globalThis !== 'undefined' ? globalThis : null;
    const originalLogAction = auditHost && typeof auditHost.logAction === 'function' ? auditHost.logAction : null;
    const context = {
        requestId: draft.requestId,
        type,
        action,
        mode,
        recordId: draft.id || draft.residentId || null,
        expectedRecord: draft.expectedRecord || (resident ? JSON.stringify(resident) : null),
        raw: String(draft.raw || ''),
        status: 'ready',
        submitButton: button,
        originalSubmitLabel: button ? button.textContent : null,
        auditHost,
        originalLogAction,
        wrappedLogAction: null
    };
    if (originalLogAction) {
        context.wrappedLogAction = function (actionName, details, ...args) {
            return originalLogAction.call(this, actionName, assistantAuditDetails(details), ...args);
        };
        auditHost.logAction = context.wrappedLogAction;
    }
    assistantOperationContext = context;
    if (button) button.textContent = assistantOperationConfirmationLabel(type);
}

function assistantOperationRequestId(type = null) {
    if (!assistantOperationContext || (type && assistantOperationContext.type !== type)) return null;
    return assistantOperationContext.requestId;
}

function assistantAuditDetails(details) {
    if (!assistantOperationContext) return details;
    const request = String(assistantOperationContext.raw || '')
        .replace(/[\u0000-\u001f\u007f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 240);
    const base = String(details ?? '').trim();
    if (base.includes(`مرجع الطلب: ${assistantOperationContext.requestId}`)) return base;
    return `${base}${base ? ' · ' : ''}المصدر: عم عبده · مرجع الطلب: ${assistantOperationContext.requestId}${request ? ` · طلب المدير: ${request}` : ''}`;
}

function requireAssistantOperationReadyForCommit(type) {
    if (!assistantOperationContext) return true;
    if (!assistantCanWrite() || assistantOperationContext.type !== type) {
        if (typeof toast === 'function') toast('تعذر مطابقة نموذج العملية مع طلب عم عبده. ألغِ النموذج وأعد فتح الطلب الصحيح.', 'error');
        return false;
    }
    if (assistantOperationContext.status === 'saving') {
        if (typeof toast === 'function') toast('العملية بتتحفظ دلوقتي. استنى لحظة لحد ما تخلص.', 'info');
        return false;
    }
    if (assistantOperationContext.status === 'uncertain') {
        if (typeof toast === 'function') toast('نتيجة الحفظ السابق غير مؤكدة. حدّث البيانات وتحقق من سجل التدقيق قبل إعادة المحاولة لتجنب التكرار.', 'error');
        return false;
    }
    if (assistantOperationContext.action === 'edit' && assistantOperationContext.expectedRecord) {
        const recordType = String(type).replace(/_delete$/, '');
        const rows = recordType === 'resident' ? state.residents
            : recordType === 'income' ? state.income
                : recordType === 'expense' ? state.expenses : state.adjustments;
        const current = (Array.isArray(rows) ? rows : []).find(item => item.id === assistantOperationContext.recordId);
        if (!current || JSON.stringify(current) !== assistantOperationContext.expectedRecord) {
            assistantOperationContext.status = 'uncertain';
            if (typeof toast === 'function') toast('تغير السجل منذ فتح نموذج التعديل. لن أحفظ نسخة قديمة؛ حدّث البيانات وافتح التعديل من جديد.', 'error');
            return false;
        }
    }
    return true;
}

function beginAssistantOperationCommit(type) {
    if (!requireAssistantOperationReadyForCommit(type)) return false;
    if (!assistantOperationContext) return null;
    assistantOperationContext.status = 'saving';
    return assistantOperationContext.requestId;
}

function markAssistantOperationSaveUncertain(requestId) {
    if (assistantOperationContext?.requestId === requestId) assistantOperationContext.status = 'uncertain';
}

function completeAssistantOperation(requestId = null) {
    if (!assistantOperationContext || (requestId && assistantOperationContext.requestId !== requestId)) return false;
    const context = assistantOperationContext;
    assistantOperationContext = null;
    if (context.submitButton && context.originalSubmitLabel !== null) {
        context.submitButton.textContent = context.originalSubmitLabel;
    }
    if (context.auditHost && context.wrappedLogAction && context.auditHost.logAction === context.wrappedLogAction) {
        context.auditHost.logAction = context.originalLogAction;
    }
    return true;
}

function clearAssistantOperationContext() {
    if (assistantOperationContext && assistantOperationContext.status !== 'ready') {
        const context = assistantOperationContext;
        if (context.submitButton && context.originalSubmitLabel !== null) {
            context.submitButton.textContent = context.originalSubmitLabel;
        }
        context.submitButton = null;
        context.originalSubmitLabel = null;
        return true;
    }
    return completeAssistantOperation();
}

async function confirmAssistantOperation() {
    if (!assistantOperationDraft || !assistantCanWrite()) return false;
    const draft = assistantOperationDraft;
    if (!assistantOperationCanExecute(draft)) {
        if (typeof toast === 'function') toast(`لسه ناقص: ${assistantOperationMissing(draft).join(' و')}.`, 'error');
        return false;
    }
    const openerName = draft.type === 'income' ? 'openAssistantIncomeDraft'
        : draft.type === 'expense' ? 'openAssistantExpenseDraft'
            : (draft.type === 'resident' || draft.type === 'resident_edit') ? 'openAssistantResidentDraft' : 'openAssistantAdjustmentDraft';
    const handlerName = draft.type === 'income' ? 'handleIncomeSubmit'
        : draft.type === 'expense' ? 'handleExpenseSubmit'
            : (draft.type === 'resident' || draft.type === 'resident_edit') ? 'handleResidentSubmit' : 'handleAdjustmentSubmit';
    const openForm = assistantGlobalFunction(openerName);
    const submitForm = assistantGlobalFunction(handlerName);
    if (!openForm || !submitForm) {
        if (typeof toast === 'function') toast('الحفظ مش شغال دلوقتي. افتح النموذج وجرّب تاني.', 'error');
        return false;
    }
    const collectionBefore = Array.isArray(state.income) ? state.income.length : 0;
    const expenseBefore = Array.isArray(state.expenses) ? state.expenses.length : 0;
    const adjustmentBefore = Array.isArray(state.adjustments) ? state.adjustments.length : 0;
    const residentBefore = Array.isArray(state.residents) ? state.residents.length : 0;
    const residentSnapshotBefore = JSON.stringify(state.residents || []);
    if (assistantOperationContext) {
        if (typeof toast === 'function') toast('فيه عملية تانية لسه مستنية. كمّلها أو الغيها قبل ما تأكد.', 'error');
        return false;
    }
    const contextDraft = draft.type === 'resident_edit'
        ? { ...draft, type: 'resident', id: draft.residentId, mode: 'edit', action: 'edit' }
        : draft;
    startAssistantOperationContext(contextDraft);
    assistantOperationDraft = null;
    const balanceInfo = assistantExpenseBalanceInfo(draft);
    const toastHost = typeof globalThis !== 'undefined' ? globalThis : null;
    const originalToast = toastHost && typeof toastHost.toast === 'function' ? toastHost.toast : null;
    const validationMessages = [];
    if (originalToast) {
        toastHost.toast = (message, type) => {
            if (type === 'error') validationMessages.push(String(message || ''));
            return originalToast.call(toastHost, message, type);
        };
    }
    try {
        if (openForm(draft, {
            showModal: false,
            confirmMainOverdraft: Boolean(balanceInfo?.mainOverdraft)
        }) === false) throw new Error('assistant form could not be prepared');
        await submitForm({ preventDefault() {}, assistantFromChat: true });
    } catch (error) {
        assistantOperationDraft = draft;
        if (assistantOperationContext?.requestId === draft.requestId && assistantOperationContext.status === 'ready') {
            clearAssistantOperationContext();
        }
        if (typeof toast === 'function') toast('مقدرتش أشغّل الحفظ؛ لم تُسجل العملية.', 'error');
        const detail = validationMessages[validationMessages.length - 1];
        appendAssistantOperationFailure(`مقدرتش أشغّل الحفظ${detail ? `: ${String(detail).replace(/\.+$/, '')}` : ''}. العملية متسجلتش. المسودة لسه موجودة وتقدر تجرّب تاني.`);
        return false;
    } finally {
        if (originalToast) toastHost.toast = originalToast;
    }
    const collectionAfter = Array.isArray(state.income) ? state.income.length : 0;
    const expenseAfter = Array.isArray(state.expenses) ? state.expenses.length : 0;
    const adjustmentAfter = Array.isArray(state.adjustments) ? state.adjustments.length : 0;
    const residentAfter = Array.isArray(state.residents) ? state.residents.length : 0;
    const residentChanged = JSON.stringify(state.residents || []) !== residentSnapshotBefore;
    const saved = draft.type === 'income' ? collectionAfter > collectionBefore
        : draft.type === 'expense' ? expenseAfter > expenseBefore
            : (draft.type === 'resident' || draft.type === 'resident_edit') ? (draft.type === 'resident' ? residentAfter > residentBefore : residentChanged)
                : adjustmentAfter > adjustmentBefore;
    if (!saved) {
        assistantOperationDraft = draft;
        if (assistantOperationContext?.requestId === draft.requestId && assistantOperationContext.status === 'ready') {
            clearAssistantOperationContext();
        }
    }
    if (!saved) {
        if (typeof toast === 'function') toast('العملية متسجلتش. راجع الرسالة اللي ظهرت أو عدّل التفاصيل.', 'error');
        const detail = validationMessages[validationMessages.length - 1];
        appendAssistantOperationFailure(`العملية متسجلتش${detail ? `: ${String(detail).replace(/\.+$/, '')}` : ''}. عدّل التفاصيل هنا أو افتح النموذج وراجعها.`);
    }
    if (saved) {
        assistantMarkOperationDraftCompleted();
        appendAssistantMessage('bot', assistantOperationSuccessHtml(draft));
    }
    return saved;
}
function appendAssistantOperationFailure(message) {
    appendAssistantMessage('bot', `<p class="assistant-note">${assistantEscape(message)}</p>`);
}
function assistantMarkOperationDraftCompleted() {
    const completedNote = `<p class="assistant-note assistant-next-step" role="status">تم تنفيذ العملية بعد تأكيدك.</p>`;
    const actionPattern = /<p class="assistant-note assistant-next-step" role="status">[\s\S]*?<\/p>/;
    for (let index = assistantChat.length - 1; index >= 0; index -= 1) {
        const message = assistantChat[index];
        if (message.role === 'bot' && actionPattern.test(message.html)) {
            message.html = message.html.replace(actionPattern, completedNote);
            break;
        }
    }
    persistAssistantChat();
    const log = document.getElementById('assistantLog');
    const steps = log?.querySelectorAll('.assistant-action-preview .assistant-next-step');
    const lastStep = steps && steps.length ? steps[steps.length - 1] : null;
    if (lastStep) lastStep.outerHTML = completedNote;
}

function cancelAssistantOperation(options = {}) {
    const context = assistantOperationContext;
    if (context && context.status !== 'ready') {
        if (!options.silent && typeof toast === 'function') {
            toast('لا يمكن إلغاء تأكيد جارٍ أو نتيجته غير مؤكدة. حدّث البيانات وتحقق من سجل التدقيق أولًا.', 'error');
        }
        return false;
    }
    assistantOperationDraft = null;
    if (context) {
        const modalId = ({ income: 'incomeModal', expense: 'expenseModal', adjustment: 'adjustmentModal', resident: 'residentModal' })[context.type];
        completeAssistantOperation(context.requestId);
        if (modalId && typeof closeModal === 'function') closeModal(modalId);
    }
    if (!options.silent && typeof toast === 'function') toast('تمام، لغيت المسودة.', 'info');
    return true;
}

function assistantApartmentLabel(resident) {
    const raw = String(resident?.apartmentNumber ?? '').trim();
    return raw ? `شقة ${typeof toArabicDigits === 'function' ? toArabicDigits(raw) : raw}` : 'شقة بدون رقم';
}

/** Outgoing text (WhatsApp, exports) keeps the apartment number as stored, in Latin digits. */
function assistantApartmentLabelLatin(resident) {
    const raw = String(resident?.apartmentNumber ?? '').trim();
    return raw ? `شقة ${raw}` : 'شقة بدون رقم';
}

function assistantResidentName(resident) {
    return String(resident?.name || 'مالك محذوف');
}

function detectAssistantResponseMode(normalized) {
    if (/(?:مختصر|سريع|الخلاصه|الخلاصة|باختصار)/.test(normalized)) return 'brief';
    if (/(?:مفصل|مفصلة|مفصله|مفلص|تفصيل|تفاصيل|تفصيلي|بند بند)/.test(normalized)) return 'detailed';
    return 'summary';
}

// كل كلمة المدير بيقولها في العمارة لازم تفتح بند المصروف الصح.
// `generic` كلمات البند العامة نفسها («صيانة»، «حراسة»): المدير لما يقولها يتفتح البند كله.
// `groups` مجموعات مرادفات لحاجة واحدة جوه البند («لفت» و«اسانسير» و«مصعد» حاجة واحدة):
// المدير لما يقول كلمة منها يتفلتر على مجموعتها بس، عشان «الموتور» ما يجمعش التكييف والجراج معاه،
// و«اللفت» يلاقي الصفوف المكتوبة «اسانسير». `label` هو الاسم اللي بيظهر في العنوان.
// الترتيب مهم: الكلمة المحددة قبل العامة، و«عداد» لوحدها آخر واحدة عشان «عداد الغاز» و«عداد الكهرب» يسبقوها.
const ASSISTANT_EXPENSE_CATEGORIES = [
    { label: 'غاز', generic: ['غاز', 'انبوبه', 'اسطوانه'], groups: [] },
    { label: 'جراج', generic: ['جراج'], groups: [] },
    { label: 'كاميرات', generic: ['كامير'], groups: [['انتركم', 'انترفون']] },
    { label: 'تكييف', generic: ['تكييف'], groups: [] },
    { label: 'تراخيص', generic: ['ترخيص', 'تراخيص', 'رخصه', 'رخصة', 'رخص'], groups: [] },
    { label: 'كهرباء', generic: ['كهرب', 'نور'], groups: [] },
    { label: 'مياه', generic: ['ميه', 'مياه'], groups: [] },
    { label: 'نظافة', generic: ['نضافه', 'نظافه', 'نظاف', 'نظف'], groups: [] },
    {
        label: 'صيانة',
        generic: ['صيانه', 'صيانة', 'تصليح'],
        groups: [['اسانسير', 'لفت', 'مصعد'], ['موتور', 'طلمبه', 'مضخه'], ['خزان'], ['سطح'], ['سباك'], ['نجار'], ['دهان', 'بويات']]
    },
    { label: 'حراسة', generic: ['حراسه', 'حراسة', 'امن', 'أمن'], groups: [['بواب']] },
    { label: 'لمبات ومفاتيح', generic: [], groups: [['لمبه', 'لمبات'], ['مفتاح', 'مفاتيح']] },
    { label: 'مدخل وواجهة', generic: [], groups: [['مدخل'], ['واجهه'], ['بدروم'], ['سلم']] },
    { label: 'عداد', generic: ['عداد'], groups: [] }
];

/** كل جذور البند: الكلمات العامة + كل مجموعات المرادفات. */
function assistantExpenseCategoryTerms(entry) {
    return (entry.generic || []).concat(...(entry.groups || []));
}

// جذور قصيرة بتطابق كلمات تانية غلط لو اتدورت كجزء من كلمة: «رخص» جوه «ارخص»، «سلم» جوه «مسلم»،
// و«امن» و«نور» كلمات عامة. دي بتتطابق ككلمة كاملة، ونسمح بـ«ال» التعريف («السلم» = «سلم»، «النور» = «نور»).
const ASSISTANT_EXPENSE_WORD_PATTERNS = new Map(['رخص', 'سلم', 'امن', 'نور'].map(term => {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return [term, new RegExp(`(?:^|[^\\p{L}\\p{N}])(?:و)?(?:ال)?${escaped}(?=$|[^\\p{L}\\p{N}])`, 'u')];
}));

/** هل الجذر موجود في النص المتطبّع؟ الجذور القصيرة ككلمة كاملة، والباقي كجذر عادي. */
function assistantExpenseTermMatches(normalizedText, term) {
    const normalizedTerm = normalizeAssistantArabic(term);
    const wordPattern = ASSISTANT_EXPENSE_WORD_PATTERNS.get(normalizedTerm);
    if (wordPattern) return wordPattern.test(normalizedText);
    return normalizedText.includes(normalizedTerm);
}

function detectAssistantExpenseCategory(normalized) {
    return ASSISTANT_EXPENSE_CATEGORIES.find(entry => assistantExpenseCategoryTerms(entry).some(term => assistantExpenseTermMatches(normalized, term)))?.label || null;
}

/**
 * الجذور اللي بنفلتر بيها صفوف المصروفات للبند اللي اتقال: لو المدير قال اسم البند نفسه («الصيانة»)
 * يتفتح البند كله، ولو قال كلمة محددة («الموتور»، «اللفت») يتفلتر على مجموعة مرادفاتها بس —
 * «لفت» يلاقي «اسانسير»، والموتور ما يجمعش التكييف معاه. رقم كلمة محددة غلط أسوأ من «مش فاهم».
 */
function detectAssistantExpenseCategoryTerms(normalized) {
    const entry = ASSISTANT_EXPENSE_CATEGORIES.find(item => assistantExpenseCategoryTerms(item).some(term => assistantExpenseTermMatches(normalized, term)));
    if (!entry) return [];
    if ((entry.generic || []).some(term => assistantExpenseTermMatches(normalized, term))) return assistantExpenseCategoryTerms(entry);
    const matchedGroups = (entry.groups || []).filter(group => group.some(term => assistantExpenseTermMatches(normalized, term)));
    return [...new Set(matchedGroups.flat())];
}

function buildAssistantResponseOptions(rawText, intent) {
    const normalized = normalizeAssistantArabic(rawText || '');
    const expenseCategory = intent === 'expenses' ? detectAssistantExpenseCategory(normalized) : null;
    const expenseCategoryTerms = expenseCategory ? detectAssistantExpenseCategoryTerms(normalized) : [];
    const responseMode = detectAssistantResponseMode(normalized);
    return {
        responseMode: expenseCategory && responseMode === 'summary' ? 'detailed' : responseMode,
        expenseCategory,
        expenseCategoryTerms
    };
}

/** الدفعات اللي فوق رقم معين في الفترة، بالاسم — عشان «مين دفع أكتر من ٥٠٠؟» تبقى قائمة مش مقارنة. */
function buildAssistantPaymentsAboveAnswer(period, threshold) {
    const limit = Number(threshold) > 0 ? Number(threshold) : 0;
    const rows = (Array.isArray(state.income) ? state.income : [])
        .filter(row => (!Array.isArray(period?.months) || !period.months.length || period.months.includes(row.month))
            && assistantCents(row.amount) > Math.round(limit * 100))
        .sort((left, right) => assistantCents(right.amount) - assistantCents(left.amount));
    const totalCents = rows.reduce((sum, row) => sum + assistantCents(row.amount), 0);
    const title = `دفعات أكتر من ${assistantMoney(limit)} · ${period?.label || ''}`.trim();
    let html = assistantRow('عدد الدفعات', assistantNumber(rows.length), rows.length ? 'warn' : 'good');
    html += assistantRow('إجماليها', assistantMoney(totalCents / 100), totalCents > 0 ? 'good' : '');
    if (rows.length) html += assistantList(rows.slice(0, 8).map(payment => assistantPaymentLine(payment, true)));
    else html += assistantNote(`مفيش دفعة أكتر من ${assistantMoney(limit)} في الفترة دي.`);
    if (rows.length > 8) html += assistantNote(`وفي ${assistantNumber(rows.length - 8)} دفعات تانية فوق نفس الرقم.`);
    html += assistantNote('الدفعة اللي فوق الرقم ممكن تكون شهرين مع بعض أو اشتراك + تطوير؛ التفاصيل في سجل التحصيل.');
    return { id: 'payments_above', title, html };
}

function buildAssistantIncomeAnswer(period, options = {}) {
    const snapshot = getAssistantIncomeSnapshot(period.months);
    const rows = (Array.isArray(state.income) ? state.income : [])
        .filter(row => !period.months?.length || period.months.includes(row.month))
        .slice()
        .sort((left, right) => new Date(right.date || 0).getTime() - new Date(left.date || 0).getTime());
    const title = `تحصيل ${period.label}${options.responseMode === 'detailed' ? ' · تفاصيل' : ''}`;
    let html = '';
    html += assistantRow('إجمالي التحصيل', assistantMoney(snapshot.total), snapshot.total > 0 ? 'good' : '');
    html += assistantRow('اشتراكات شهرية', assistantMoney(snapshot.subscriptionTotal));
    if (snapshot.settlementTotal > 0) html += assistantRow('دفعات تسوية', assistantMoney(snapshot.settlementTotal));
    html += assistantRow('أغراض أخرى', assistantMoney(snapshot.otherTotal));
    html += assistantRow('عدد الدفعات', assistantNumber(snapshot.count));
    if (options.responseMode === 'detailed' && rows.length) {
        html += assistantList(rows.slice(0, 8).map(row => {
            const resident = (Array.isArray(state.residents) ? state.residents : []).find(item => item.id === row.residentId);
            const date = row.date ? ` · ${assistantDateLabel(row.date)}` : '';
            const method = row.paymentMethod ? ` · ${assistantEscape(row.paymentMethod)}` : '';
            return `${assistantEscape(resident ? assistantResidentName(resident) : 'دفعة')}${date}${method} — <strong>${assistantEscape(assistantMoney(row.amount))}</strong>`;
        }));
    } else if (options.responseMode !== 'brief' && snapshot.purposes.length) {
        html += assistantList(snapshot.purposes.slice(0, 4).map(item =>
            `${assistantEscape(item.label)} — <strong>${assistantEscape(assistantMoney(item.cents / 100))}</strong>`
        ));
    } else if (!snapshot.count) {
        html += assistantNote('مفيش تحصيلات مسجلة في الفترة دي.');
    }
    html += assistantNote(options.responseMode === 'brief'
        ? 'ده ملخص سريع للتحصيل؛ اطلب «تقرير مفصل عن المدفوع» لعرض الدفعات واحدة واحدة.'
        : 'الاشتراكات منفصلة عن التحصيلات الأخرى، والملاحظات التفصيلية موجودة في سجل التحصيل.');
    return { id: 'income', title, html };
}

function buildAssistantPaymentBreakdownAnswer(period, options = {}) {
    const allowed = new Set(Array.isArray(period.months) ? period.months : []);
    const rows = (Array.isArray(state.income) ? state.income : []).filter(row => !allowed.size || allowed.has(row.month));
    const totals = new Map();
    const counts = new Map();
    let cents = 0;
    rows.forEach(row => {
        const amountCents = typeof toCents === 'function' ? toCents(row.amount) : Math.round((Number(row.amount) || 0) * 100);
        if (amountCents <= 0) return;
        const code = String(row.paymentMethod || 'unknown');
        totals.set(code, (totals.get(code) || 0) + amountCents);
        counts.set(code, (counts.get(code) || 0) + 1);
        cents += amountCents;
    });
    const methods = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
    const labelFor = code => typeof getIncomePaymentMethodLabel === 'function'
        ? getIncomePaymentMethodLabel(code)
        : ({ cash: 'نقدي', wallet: 'محفظة إلكترونية', instapay: 'إنستاباي', bank_transfer: 'تحويل بنكي' }[code] || 'غير محددة');
    const title = `طرق تحصيل ${period.label}`;
    let html = assistantRow('إجمالي التحصيل', assistantMoney(cents / 100), cents > 0 ? 'good' : '');
    // الدفعة اللي مبلغها صفر مابتتحسبش في التوزيع، فماتتحسبش في العدد كمان: رقمين في نفس الإجابة لازم يتطابقوا.
    const countedPayments = Array.from(counts.values()).reduce((sum, value) => sum + value, 0);
    html += assistantRow('عدد الدفعات', assistantNumber(countedPayments));
    if (methods.length) {
        // «كام واحد دفع نقدي وكام تحويل» بيسأل عن العدد مش المبلغ بس.
        html += assistantList(methods.map(([code, value]) =>
            `${assistantEscape(labelFor(code))} — <strong>${assistantEscape(assistantMoney(value / 100))}</strong> · ${assistantNumber(counts.get(code) || 0)} دفعة`
        ));
        const asked = options.methodCode;
        if (asked) {
            const people = rows.filter(row => String(row.paymentMethod || 'unknown') === asked && (Number(row.amount) || 0) > 0);
            const residents = Array.isArray(state.residents) ? state.residents : [];
            if (people.length) {
                html += assistantList(people.slice(0, 8).map(row => {
                    const resident = residents.find(item => item.id === row.residentId);
                    return `${assistantEscape(resident ? `${assistantApartmentLabel(resident)} · ${assistantResidentName(resident)}` : 'دفعة')} — <strong>${assistantEscape(assistantMoney(row.amount))}</strong>${row.date ? ` · ${assistantEscape(assistantDateLabel(row.date) || '')}` : ''}`;
                }));
            } else {
                html += assistantNote(`مفيش دفعات ${labelFor(asked)} مسجلة في الفترة دي.`);
            }
        }
    } else {
        html += assistantNote('مفيش تحصيلات مسجلة في الفترة دي.');
    }
    html += assistantNote('التقرير تجميعي للقراءة فقط؛ التفاصيل الكاملة موجودة في سجل التحصيل ويمكن فلترتها بطريقة الدفع.');
    return { id: 'payment_breakdown', title, html };
}
function buildAssistantTopExpensesAnswer(period) {
    const snapshot = getAssistantExpenseSnapshot(period.months);
    const rows = snapshot.rows.slice().filter(row => {
        const amount = typeof toCents === 'function' ? toCents(row.amount) : Math.round((Number(row.amount) || 0) * 100);
        return amount > 0;
    }).sort((a, b) => Number(b.amount || 0) - Number(a.amount || 0)).slice(0, 5);
    const title = `أكبر المصروفات · ${period.label}`;
    let html = assistantRow('إجمالي المصروفات', assistantMoney(snapshot.total), snapshot.total > 0 ? 'bad' : '');
    html += assistantRow('المعروض', `${assistantNumber(rows.length)} من ${assistantNumber(snapshot.count)}`);
    if (rows.length) {
        html += assistantList(rows.map(row => {
            const label = row.title || row.category || 'مصروف';
            const category = row.category ? ` · ${row.category}` : '';
            return `${assistantEscape(label)}${assistantEscape(category)} — <strong>${assistantEscape(assistantMoney(row.amount))}</strong>`;
        }));
    } else {
        html += assistantNote('مفيش مصروفات مسجلة في الفترة دي.');
    }
    html += assistantNote('الترتيب حسب قيمة المصروف، والتفاصيل الكاملة موجودة في قسم المصروفات والتقارير.');
    return { id: 'top_expenses', title, html };
}
function buildAssistantExpensesAnswer(period, options = {}) {
    const snapshot = getAssistantExpenseSnapshot(period.months);
    const category = options.expenseCategory;
    // البند بيتطابق بجذور الكلمات اللي المدير بيستخدمها فعلاً («موتور»، «لمبات»، «دهان»)،
    // مش باسم التصنيف بس، عشان «صرفنا كام على الموتور» ماترجعش صفر.
    const categoryTerms = Array.isArray(options.expenseCategoryTerms) && options.expenseCategoryTerms.length
        ? options.expenseCategoryTerms
        : (category ? [normalizeAssistantArabic(category)] : []);
    const rows = categoryTerms.length
        ? snapshot.rows.filter(row => {
            const text = normalizeAssistantArabic(`${row.category || ''} ${row.title || ''}`);
            return categoryTerms.some(term => assistantExpenseTermMatches(text, term));
        })
        : snapshot.rows;
    const totalCents = rows.reduce((sum, row) => sum + (typeof toCents === 'function' ? toCents(row.amount) : Math.round((Number(row.amount) || 0) * 100)), 0);
    const title = `${category ? `مصروف ${category}` : 'مصروفات'} ${period.label}${options.responseMode === 'detailed' ? ' · تفاصيل' : ''}`;
    let html = '';
    html += assistantRow('إجمالي المصروفات', assistantMoney(totalCents / 100), totalCents > 0 ? 'bad' : '');
    html += assistantRow('عدد المصروفات', assistantNumber(rows.length));
    if (options.responseMode === 'detailed' && rows.length) {
        html += assistantList(rows.slice().sort((left, right) => new Date(right.date || 0).getTime() - new Date(left.date || 0).getTime()).slice(0, 8).map(row => {
            const label = row.title || row.category || 'مصروف';
            const date = row.date ? ` · ${assistantDateLabel(row.date)}` : '';
            return `${assistantEscape(label)}${date} — <strong>${assistantEscape(assistantMoney(row.amount))}</strong>`;
        }));
    } else if (options.responseMode !== 'brief' && !category && snapshot.categories.length) {
        html += assistantList(snapshot.categories.slice(0, 4).map(item =>
            `${assistantEscape(item.label)} — <strong>${assistantEscape(assistantMoney(item.cents / 100))}</strong>`
        ));
    } else if (!rows.length) {
        html += assistantNote('مفيش مصروفات مسجلة في الفترة دي.');
    }
    html += assistantNote(options.responseMode === 'brief'
        ? 'ده ملخص سريع للمصروفات؛ اطلب «تقرير مفصل عن المصروفات» لعرض البنود والتواريخ.'
        : 'المصروفات تشمل كل الصناديق، والتفاصيل الكاملة في قسم المصروفات والتقارير.');
    // Say out loud when the period was widened, so the total is never read as this month's spending.
    if (options.scopeNote?.reason === 'empty') {
        html = assistantNote(`مفيش مصروفات مسجلة في ${assistantEscape(options.scopeNote.from || 'الشهر ده')}، فحسبتلك سنة ${assistantEscape(String(period.year || ''))} كلها.`) + html;
    } else if (options.scopeNote?.reason === 'category') {
        html = assistantNote(`سؤالك مش محدد بشهر، فحسبت ${assistantEscape(category || 'المصروف')} على سنة ${assistantEscape(String(period.year || ''))} كلها.`) + html;
    }
    return { id: 'expenses', title, html };
}

function buildAssistantSummaryAnswer(period) {
    const summary = getAssistantMonthSummary(period);
    const title = `ملخص ${period.label}`;
    let html = '';
    html += assistantRow('التحصيل المسجل', assistantMoney(summary.income.total), summary.income.total > 0 ? 'good' : '');
    // أساس الحساب صريح في الاسم: عم عبده بيحسب المصروفات بتاريخ الشهر المسجّل، والشاشات أساس نقدي (تاريخ الصرف).
    html += assistantRow('المصروفات المسجلة (أساس الشهر المسجّل)', assistantMoney(summary.expenses.total), summary.expenses.total > 0 ? 'bad' : '');
    html += assistantRow('الصافي', assistantMoney(summary.net), summary.net >= 0 ? 'good' : 'bad');
    // شهر مفيهوش أي مستحق (كل الشقق اشتراكها صفر) مش «مستحق ٠» — السطر ما يظهرش أصلًا.
    if (summary.dueTotal > 0) {
        html += assistantRow(`مستحق ${toArabicDigits(summary.month)}`, assistantMoney(summary.dueTotal));
        // نفس نسبة التحصيل اللي في الشاشات (paidDue / due) عشان الرقم يبقى واحد في كل مكان.
        const collectedRate = summary.dueTotal > 0 ? Math.round((summary.paidDueTotal / summary.dueTotal) * 100) : null;
        html += assistantRow('نسبة التحصيل', collectedRate === null ? '—' : `${assistantNumber(collectedRate)}٪`, collectedRate !== null && collectedRate >= 100 ? 'good' : 'warn');
        // والشهر اللي اتسدد بالكامل خبره «تم السداد» مش «غير محصل ٠ ج.م».
        html += summary.outstandingTotal > 0
            ? assistantRow(`غير محصل ${toArabicDigits(summary.month)}`, assistantMoney(summary.outstandingTotal), 'warn')
            : assistantRow(`متبقي ${toArabicDigits(summary.month)}`, 'تم السداد', 'good');
    }
    // «عليها استحقاق الشهر» مش «متأخرة»: المتأخرات (بعد فترة السماح) رقم تاني في الشاشات.
    html += assistantRow('وحدات مستحقة هذا الشهر', `${assistantNumber(summary.owingUnits)} من ${assistantNumber(Array.isArray(state.residents) ? state.residents.length : 0)}`);
    if (summary.unpaid.length) {
        html += assistantList(summary.unpaid.slice(0, 5).map(item =>
            `${assistantEscape(assistantApartmentLabel(item.resident))} · ${assistantEscape(assistantResidentName(item.resident))} — <strong>${assistantEscape(assistantMoney(item.outstanding))}</strong>`
        ));
    }
    html += assistantNote('الصافي = التحصيل ناقص المصروفات المسجلة خلال الفترة، وليس رصيد الخزائن. المتأخرات المتراكمة تظهر في سؤال «مين عليه متأخرات؟».');
    return { id: 'summary', title, html };
}

function buildAssistantChangeAlertsAnswer(period, now = appNow()) {
    const periods = getAssistantComparisonPeriods(period, now);
    const currentIncomeSnapshot = getAssistantIncomeSnapshot(periods.current.months);
    const previousIncomeSnapshot = getAssistantIncomeSnapshot(periods.previous.months);
    const currentExpenseSnapshot = getAssistantExpenseSnapshot(periods.current.months);
    const previousExpenseSnapshot = getAssistantExpenseSnapshot(periods.previous.months);
    const currentIncome = currentIncomeSnapshot.total;
    const previousIncome = previousIncomeSnapshot.total;
    const currentExpenses = currentExpenseSnapshot.total;
    const previousExpenses = previousExpenseSnapshot.total;
    const currentNet = currentIncome - currentExpenses;
    const previousNet = previousIncome - previousExpenses;
    const metrics = [
        ['التحصيل', currentIncome, previousIncome],
        ['المصروفات', currentExpenses, previousExpenses],
        ['الصافي', currentNet, previousNet]
    ];
    const notable = metrics.filter(([, current, previous]) => {
        const currentValue = Number(current);
        const previousValue = Number(previous);
        const delta = Math.abs(currentValue - previousValue);
        return delta > 0 && (previousValue === 0 || delta / Math.max(Math.abs(previousValue), 1) >= 0.25);
    });
    const followUpQueries = [];
    if (notable.some(([label]) => label === 'التحصيل')) followUpQueries.push(`تحصيل ${periods.current.label}`);
    if (notable.some(([label]) => label === 'المصروفات')) followUpQueries.push(`أكبر المصروفات ${periods.current.label}`);
    if (notable.some(([label]) => label === 'الصافي')) followUpQueries.push(`ملخص ${periods.current.label}`);
    followUpQueries.push(`مقارنة ${periods.current.label}`);
    const title = `تغيرات تستحق المراجعة · ${periods.current.label}`;
    let html = `<p class="assistant-answer-subtitle">مقارنة مع ${assistantEscape(periods.previous.label)}</p>`;
    if (notable.length) {
        html += assistantList(notable.map(([label, current, previous]) => {
            const currentValue = Number(current);
            const previousValue = Number(previous);
            const delta = currentValue - previousValue;
            const direction = delta > 0 ? 'زيادة' : 'انخفاض';
            return `${assistantEscape(label)}: ${assistantEscape(assistantMoney(currentValue))} مقابل ${assistantEscape(assistantMoney(previousValue))} · <strong>${direction} ${assistantEscape(assistantMoney(Math.abs(delta)))}</strong>`;
        }));
        if (notable.some(([label]) => label === 'التحصيل')) {
            const previousMethods = new Map(getAssistantPaymentMethodSnapshot(periods.previous.months).map(item => [item.code, item]));
            const methods = getAssistantPaymentMethodSnapshot(periods.current.months);
            if (methods.length) {
                html += assistantNote(`تفصيل التحصيل في ${periods.current.label}:`);
                html += assistantList(methods.slice(0, 3).map(item => {
                    const previous = previousMethods.get(item.code);
                    const previousValue = previous ? previous.cents / 100 : 0;
                    return `${assistantEscape(item.label)} — <strong>${assistantEscape(assistantMoney(item.cents / 100))}</strong> مقابل ${assistantEscape(assistantMoney(previousValue))} سابقًا`;
                }));
            }
        }
        if (notable.some(([label]) => label === 'المصروفات')) {
            const currentTop = currentExpenseSnapshot.categories[0];
            const previousTop = previousExpenseSnapshot.categories[0];
            if (currentTop || previousTop) {
                html += assistantNote('أكبر بند مصروف للمساعدة في فهم التغير:');
                html += assistantList([
                    `الحالي: ${assistantEscape(currentTop ? currentTop.label : 'مفيش بند مسجل')} — <strong>${assistantEscape(assistantMoney(currentTop ? currentTop.cents / 100 : 0))}</strong>`,
                    `السابق: ${assistantEscape(previousTop ? previousTop.label : 'مفيش بند مسجل')} — <strong>${assistantEscape(assistantMoney(previousTop ? previousTop.cents / 100 : 0))}</strong>`
                ]);
            }
        }
        html += assistantNote(`مصدر الأرقام: سجل التحصيلات وسجل المصروفات للفترتين. الصافي محسوب من التحصيل ناقص المصروفات المسجلة، ودي مؤشرات للمراجعة وليست حكمًا بوجود خطأ.`);
    } else {
        html += assistantNote('مفيش تغير كبير ظاهر في التحصيل أو المصروفات أو الصافي مقارنة بالشهر السابق.');
    }
    return { id: 'change_alerts', title, html, followUpQueries };
}
/** "صباح الخير" قبل الضهر، "مساء الخير" بعدها، و"سهرة سعيدة" في آخر الليل — من ساعة الجهاز. */
function assistantTimeGreeting(now = appNow()) {
    const date = now instanceof Date ? now : new Date(now);
    const hour = Number.isFinite(date.getTime()) ? date.getHours() : 12;
    if (hour >= 5 && hour < 12) return 'صباح الخير';
    if (hour >= 22 || hour < 5) return 'سهرة سعيدة';
    return 'مساء الخير';
}

/** عم عبده بيسلّم على المدير بتحية الساعة دي: "مساء الخير يا باشا". */
function assistantTimeGreetingLine(now = appNow()) {
    return assistantTimeGreeting(now) + ' ' + assistantGreetingAddressRaw();
}

/** Morning brief for the manager: this month's collection, late apartments, reminders ready and the cash total. Read-only, computed locally. */
function buildAssistantMorningBriefAnswer(now = appNow(), period = null) {
    // الشهر لازم يتثبت في الطلب: لو المدير قال شهر بالاسم في السؤال، الملخص بيتحسب عليه
    // ويتكتب في العنوان؛ ولو ماقالش، الشهر الحالي هو المقصود وبيتكتب برضه صريح.
    const askedMonth = period && period.type === 'month' && period.label ? period.label : '';
    const nowLabel = getAssistantNowLabel(now);
    const monthLabel = askedMonth || nowLabel;
    const askedOtherMonth = Boolean(askedMonth) && askedMonth !== nowLabel;
    const summary = getAssistantMonthSummary({ type: 'month', label: monthLabel, months: [monthLabel] }, now);
    const cash = getAssistantCashSnapshot();
    const arrears = getAssistantArrearsSnapshot(now);
    const lateWithPhone = arrears.residents.filter(item => String(item.resident?.phone || '').replace(/\D/g, '')).length;
    const greeting = assistantTimeGreeting(now);
    let html = `<p class="assistant-answer-subtitle"><span class="assistant-brief-greeting">${assistantEscape(greeting + ' ' + assistantGreetingAddressRaw())}</span> · ${assistantEscape(monthLabel)}</p>`;
    html += assistantRow('محصّل من المستحق هذا الشهر', `${assistantMoney(summary.paidDueTotal)} من ${assistantMoney(summary.dueTotal)}${summary.paidPriorBalanceTotal > 0 ? ` · منه ${assistantMoney(summary.paidPriorBalanceTotal)} تسوية رصيد سابق` : ''}`, summary.owingUnits > 0 ? 'warn' : 'good');
    // نسبة التحصيل بنفس تعريف الشاشات (paidDue / due)، عشان عم عبده مايقولش «مش موجودة».
    const collectedRate = summary.dueTotal > 0 ? Math.round((summary.paidDueTotal / summary.dueTotal) * 100) : null;
    html += assistantRow('نسبة التحصيل', collectedRate === null ? '—' : `${assistantNumber(collectedRate)}٪`, collectedRate !== null && collectedRate >= 100 ? 'good' : 'warn');
    html += assistantRow('شقق لم تسدد هذا الشهر', assistantNumber(summary.owingUnits), summary.owingUnits > 0 ? 'warn' : 'good');
    html += assistantRow('المتأخرات (بعد فترة السماح)', arrears.overdueResidents > 0 ? `${assistantMoney(arrears.totalDebt)} · ${assistantApartmentCount(arrears.overdueResidents)}` : 'لا يوجد', arrears.overdueResidents > 0 ? 'bad' : 'good');
    html += assistantRow('إجمالي السيولة', assistantMoney(cash.total), cash.total >= 0 ? 'good' : 'bad');
    const upcoming = getAssistantUpcomingDuesSnapshot(now);
    // "Due now" (today or already past, still inside grace) is not "coming in the next week".
    const dueNowItems = upcoming.items.filter(item => item.daysLeft <= 0);
    const soonItems = upcoming.items.filter(item => item.daysLeft > 0);
    const sumOutstanding = items => items.reduce((sum, item) => sum + Math.round(item.outstanding * 100), 0) / 100;
    const apartmentCount = items => new Set(items.map(item => item.resident?.id)).size;
    if (dueNowItems.length) html += assistantRow('مستحق الآن', `${assistantMoney(sumOutstanding(dueNowItems))} · ${assistantApartmentCount(apartmentCount(dueNowItems))}`, 'warn');
    if (soonItems.length) html += assistantRow('هتستحق خلال ٧ أيام', `${assistantMoney(sumOutstanding(soonItems))} · ${assistantApartmentCount(apartmentCount(soonItems))}`, 'warn');
    if (arrears.overdueResidents > 0) {
        html += assistantNote(lateWithPhone > 0
            ? `${assistantNumber(lateWithPhone)} من المتأخرين عندهم رقم تليفون. اكتب «ذكّر المتأخرين» وأفتحلك قائمة التذكيرات.`
            : 'المتأخرين ملهمش أرقام تليفون مسجلة. ضيف الأرقام في بيانات الشقق عشان التذكير يشتغل.');
    }
    return { id: 'morning_brief', title: askedOtherMonth ? `ملخص ${monthLabel}` : 'ملخص اليوم', html };
}

// الذاكرة الجوّا الجلسة: مفتاح الحساب/العمارة → آخر موجز اتعرض. Map مش قيمة واحدة عشان
// التنقل بين عمارتين في نفس التاب ما يمسحش سجل التانية.
const assistantMorningBriefSeen = new Map();

// أقصر مسافة بين موجزين لنفس الحساب. الحارس باليوم لوحده مكانش كفاية: كل تابات/جلسة جديدة
// كانت بتقرا مخزن فاضي وتطبع الموجز تاني (٧ موجزات في ١٢ دقيقة). فبنسجّل وقت آخر موجز
// في مخزن بيفضل على الجهاز، ومفيش موجز تاني قبل ما تعدي المدة دي.
const ASSISTANT_MORNING_BRIEF_MIN_GAP_MS = 6 * 60 * 60 * 1000;

/**
 * Once-per-day memory for the brief so reopening the chat, a new tab or a new session does not repeat it.
 * المفتاح ثابت ومفيهوش أي معرّف، والقيمة طابع زمني مجرّد (اليوم + الوقت) — مفيش أي نص من المحادثة
 * ولا اسم ولا رقم شقة. القاعدة الأصلية زي ما هي: المحادثة نفسها مش بتتحفظ في أي مخزن دايم.
 */
const ASSISTANT_MORNING_BRIEF_KEY = 'manzil:assistant-brief-at';

function assistantMorningBriefDayKey() {
    return ASSISTANT_MORNING_BRIEF_KEY;
}

/** The in-memory guard is kept per identity too, so switching building or account in one session does not silence the other's brief. */
function assistantMorningBriefMemoryKey() {
    // الذاكرة الجوّا الجلسة بتفضل لكل حساب/عمارة لوحده؛ المفتاح المحفوظ على الجهاز ثابت ومجرّد.
    return 'manzil:' + assistantCurrentAuthIdentity() + ':morning-brief-day';
}

function readAssistantMorningBriefState() {
    const memoryKey = assistantMorningBriefMemoryKey();
    const seen = assistantMorningBriefSeen.get(memoryKey);
    if (seen && seen.day) return seen;
    // localStorage بيفضل بعد قفل التاب، فجلسة جديدة مش بتكرر الموجز. لو المتصفح مانعه، الذاكرة
    // الجوّا الجلسة لسه بتمنع التكرار في نفس التاب.
    try {
        const store = typeof localStorage !== 'undefined' ? localStorage : null;
        const raw = store ? String(store.getItem(ASSISTANT_MORNING_BRIEF_KEY) || '') : '';
        if (raw) {
            if (raw.charAt(0) === '{') {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.day) return { day: String(parsed.day), at: Number(parsed.at) || 0 };
            }
            // قيمة قديمة مكتوبة كيوم لوحده: بنحترمها كيوم من غير وقت.
            return { day: raw, at: 0 };
        }
    } catch { /* storage blocked or unreadable: the in-memory guard still holds */ }
    return null;
}

function writeAssistantMorningBriefState(day, at) {
    // القيمة طابع زمني بس: اليوم ومتى اتعرض الموجز. مفيش أي محتوى محادثة ولا معرّفات.
    const payload = JSON.stringify({ day, at });
    assistantMorningBriefSeen.set(assistantMorningBriefMemoryKey(), { day, at });
    try {
        if (typeof localStorage !== 'undefined' && localStorage) localStorage.setItem(ASSISTANT_MORNING_BRIEF_KEY, payload);
    } catch { /* storage full or blocked: the in-memory guard still holds for this session */ }
}

/** هل الموجز مستحق دلوقتي؟ يوم جديد + عدّت المدة من آخر موجز على نفس الجهاز. */
function assistantMorningBriefIsDue(now = appNow()) {
    const day = appDayKey(now);
    const last = readAssistantMorningBriefState();
    if (!last) return true;
    if (last.day === day) return false;
    if (last.at > 0 && new Date(now).getTime() - last.at < ASSISTANT_MORNING_BRIEF_MIN_GAP_MS) return false;
    return true;
}

/** Shows the brief once per day the first time the manager opens the chat, and never twice within the gap. */
function maybeAppendAssistantMorningBrief(now = appNow()) {
    if (!assistantCanWrite()) return false;
    if (!assistantMorningBriefIsDue(now)) return false;
    if (!Array.isArray(state.residents) || !state.residents.length) return false;
    writeAssistantMorningBriefState(appDayKey(now), new Date(now).getTime());
    const answer = buildAssistantMorningBriefAnswer(now);
    appendAssistantMessage('bot', assistantAnswerHtml(answer), null, { answerId: answer.id, source: 'local' });
    return true;
}

/** The brief is stored once a day, so when the manager reopens it in the evening its greeting is refreshed to the clock of now. */
function refreshAssistantBriefGreeting(log, now = appNow()) {
    if (!log || typeof log.querySelectorAll !== 'function') return;
    const greetings = log.querySelectorAll('.assistant-brief-greeting');
    const greeting = greetings && greetings.length ? greetings[greetings.length - 1] : null;
    if (!greeting) return;
    // The newest brief is the last one in the log; older days keep the greeting they were written with.
    const current = assistantTimeGreeting(now);
    const text = String(greeting.textContent || '');
    // Swap only the greeting words: the name written in the brief (state.managerName) stays as it was.
    const rest = text.replace(/^(?:صباح الخير|مساء الخير|سهرة سعيدة)\s*/, '');
    const next = rest ? current + ' ' + rest : current;
    if (text !== next) greeting.textContent = next;
}

function buildAssistantExecutiveAnswer(period, now = appNow()) {
    const summary = getAssistantMonthSummary(period);
    const cash = getAssistantCashSnapshot();
    const arrears = getAssistantArrearsSnapshot(now);
    const title = `ملخص تنفيذي · ${period.label}`;
    let html = '<p class="assistant-answer-subtitle">لقطة سريعة للإدارة</p>';
    html += assistantRow('التحصيل', assistantMoney(summary.income.total), summary.income.total > 0 ? 'good' : '');
    html += assistantRow('المصروفات', assistantMoney(summary.expenses.total), summary.expenses.total > 0 ? 'bad' : '');
    html += assistantRow('الصافي', assistantMoney(summary.net), summary.net >= 0 ? 'good' : 'bad');
    html += assistantRow('إجمالي السيولة', assistantMoney(cash.total), cash.total >= 0 ? 'good' : 'bad');
    html += assistantRow('المتأخرات المتراكمة', assistantMoney(arrears.totalDebt), arrears.totalDebt > 0 ? 'warn' : 'good');
    html += assistantRow('شقق عليها متأخرات', assistantNumber(arrears.overdueResidents), arrears.overdueResidents > 0 ? 'warn' : 'good');
    html += assistantNote('التحصيل والمصروفات والصافي تخص الفترة المحددة، بينما السيولة والمتأخرات أرقام تراكمية من السجل المتاح.');
    return { id: 'executive', title, html };
}
function buildAssistantArrearsAnswer(now = appNow(), options = {}) {
    const snapshot = getAssistantArrearsSnapshot(now);
    // «الشقق اللي عليها متأخرات أكتر من ١٠٠٠» is a filter, not a comparison: keep the same answer
    // and show only the units above the number the manager said.
    const minDebt = Number(options.minDebt) > 0 ? Number(options.minDebt) : 0;
    // Snapshot items come in two shapes (with and without unpaid months); the list below reads the
    // optional oldest month from either, so keep the array untyped here.
    const units = /** @type {any[]} */ (minDebt ? snapshot.residents.filter(item => Number(item.totalDebt) > minDebt) : snapshot.residents);
    const unitsTotal = units.reduce((sum, item) => sum + assistantCents(item.totalDebt), 0) / 100;
    // الشهر الجاري قبل نهاية السماح: فلوس لسه على الشقق ومش متأخرات. لو ما اتقالتش، المدير
    // بيقرا «مفيش أي متأخرات» وهو لسه محصّلش الشهر.
    const remainder = getAssistantCurrentMonthRemainder(now);
    const remainderMonth = assistantMonthDisplay(remainder.month);
    const lastPayLabel = remainder.insideGrace ? assistantDateLabel(assistantLastPayDay(remainder.month)) : '';
    const title = minDebt ? `متأخرات أكتر من ${assistantMoney(minDebt)}` : 'المتأخرات المتراكمة';
    let html = '';
    if (minDebt) {
        html += assistantRow(`شقق عليها أكتر من ${assistantMoney(minDebt)}`, `${assistantNumber(units.length)} من ${assistantNumber(snapshot.overdueResidents)}`, units.length ? 'warn' : 'good');
        html += assistantRow('إجمالي متأخراتهم', assistantMoney(unitsTotal), unitsTotal > 0 ? 'bad' : 'good');
        html += assistantRow('إجمالي المتأخرات كلها', assistantMoney(snapshot.totalDebt));
    } else {
        html += assistantRow('إجمالي المتأخرات', assistantMoney(snapshot.totalDebt), snapshot.totalDebt > 0 ? 'bad' : 'good');
        html += assistantRow('شقق عليها متأخرات', assistantNumber(snapshot.overdueResidents));
        html += assistantRow('عدد الشهور المتأخرة', assistantNumber(snapshot.overdueMonths));
        if (snapshot.oldestMonth) html += assistantRow('أقدم شهر غير مسدد', snapshot.oldestMonth, 'warn');
        if (snapshot.maxDaysOverdue > 0) html += assistantRow('أطول مدة تأخر', `${assistantNumber(snapshot.maxDaysOverdue)} يومًا`, 'warn');
        if (remainder.total > 0) {
            html += assistantRow(
                `متبقي ${remainderMonth} (لسه في فترة السماح)`,
                `${assistantMoney(remainder.total)} على ${assistantApartmentCount(remainder.residents.length)}`,
                'warn'
            );
        }
    }
    if (units.length) {
        html += assistantList(units.slice(0, 6).map(item => {
            const rawOldest = item.oldestMonth || (Array.isArray(item.unpaidMonths) ? item.unpaidMonths[0] : '');
            const oldest = rawOldest && typeof rawOldest === 'object' ? rawOldest.month : rawOldest;
            return `${assistantEscape(assistantApartmentLabel(item.resident))} · ${assistantEscape(assistantResidentName(item.resident))} — <strong>${assistantEscape(assistantMoney(item.totalDebt))}</strong> (${assistantMonthsCount(item.count)}${oldest ? ` · أقدم: ${assistantEscape(oldest)}` : ''})`;
        }));
        if (units.length > 6) html += assistantNote(`وفي ${assistantNumber(units.length - 6)} تانيين فوق نفس الحد.`);
    } else {
        html += assistantNote(minDebt
            ? `مفيش شقة عليها أكتر من ${assistantMoney(minDebt)}.`
            : remainder.total > 0
                ? `مفيش حاجة عدّت فترة السماح${lastPayLabel ? ` (السماح لحد ${lastPayLabel})` : ''}. بس لسه فيه ${assistantMoney(remainder.total)} على ${assistantApartmentCount(remainder.residents.length)} عن ${remainderMonth}، ودي لسه في وقتها مش متأخرات.`
                : 'تمام! مفيش أي متأخرات مسجلة حاليًا.');
    }
    if (!minDebt && remainder.total > 0 && snapshot.totalDebt > 0) {
        html += assistantNote(`«إجمالي المتأخرات» هو اللي عدّى فترة السماح بس. و${assistantMoney(remainder.total)} الباقية عن ${remainderMonth} لسه في وقتها${lastPayLabel ? ` لحد ${lastPayLabel}` : ''}.`);
    }
    html += assistantNote('المتأخرات محسوبة من الاشتراكات المستحقة بعد خصم المدفوع والإعفاءات، وليس من إجمالي المصروفات.');
    if (snapshot.residents.length && assistantCanWrite()) {
        html += '<div class="assistant-action-buttons" role="group" aria-label="مشاركة ملخص المتأخرات"><button type="button" class="assistant-action-confirm" data-on="click" data-action="assistantShareArrearsWhatsApp"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i> ابعت الملخص على واتساب</button></div>';
    }
    return { id: 'arrears', title, html };
}


/** «إيه اللي محتاج قرار مني؟»: بنود من بيانات العمارة نفسها، كل بند برقمه، مش كلام عام. */
function isAssistantDecisionNeededQuestion(normalized) {
    return /(?:قرار|اقرر|أقرر)/.test(normalized)
        && /(?:محتاج|محتاجه|محتاجة|مستني|مستنيه|معلقه|معلقة|يفضل|لازم)/.test(normalized);
}

function buildAssistantDecisionNeededAnswer(now = appNow()) {
    const items = [];
    const monthLabel = getAssistantNowLabel(now);
    // ١) فلوس لسه على الشقق (متأخرات عدّت السماح، أو متبقي الشهر الحالي).
    const arrears = getAssistantArrearsSnapshot(now);
    const monthSummary = getAssistantMonthSummary({ type: 'month', label: monthLabel, months: [monthLabel] }, now);
    const owing = Array.isArray(monthSummary.unpaid) ? monthSummary.unpaid.filter(item => Number(item.outstanding) > 0) : [];
    if (arrears.totalDebt > 0) {
        items.push(`تحصيل متأخرات: ${assistantMoney(arrears.totalDebt)} على ${assistantApartmentCount(arrears.overdueResidents)} عدّت فترة السماح — تحدد مين تتابعه الأول.`);
    } else if (owing.length) {
        const topUnit = [...owing].sort((a, b) => Number(b.outstanding) - Number(a.outstanding))[0];
        items.push(`تحصيل ${monthLabel}: ${assistantMoney(monthSummary.outstandingTotal)} على ${assistantApartmentCount(owing.length)} لسه في فترة السماح — أعلى واحدة ${assistantApartmentLabel(topUnit.resident)} بـ${assistantMoney(topUnit.outstanding)}.`);
    }
    // ٢) مصروف مسجل ولسه ما خرجش من الخزنة.
    const names = getAssistantMonthNames();
    const labelForDate = value => {
        const date = value ? new Date(value) : null;
        if (!date || Number.isNaN(date.getTime())) return '';
        return `${names[date.getMonth()]} ${date.getFullYear()}`;
    };
    const expenses = Array.isArray(state.expenses) ? state.expenses : [];
    const pendingCash = expenses.filter(item => String(item.month || '') === monthLabel && labelForDate(item.date) !== monthLabel);
    const pendingTotal = Math.round(pendingCash.reduce((sum, item) => sum + (Number(item.amount) || 0), 0) * 100) / 100;
    if (pendingTotal > 0) {
        items.push(`مصروف مسجل على ${monthLabel} ولسه ما خرجش: ${assistantMoney(pendingTotal)} — تقرر تصرفه من أنهي صندوق أو تأجله.`);
    }
    // ٣) سيولة الصندوق الاحتياطي.
    const cash = getAssistantCashSnapshot();
    const emergency = cash.balances.find(item => item.code === 'emergency');
    if (emergency && Number(emergency.amount) <= 0) {
        items.push('صندوق الطوارئ صفر — تحدد تحوّل له مبلغ من الصندوق الرئيسي أو التطوير.');
    }
    // ٤) صافي الشهر بالسالب.
    if (Number(monthSummary.net) < 0) {
        items.push(`صافي ${monthLabel} سالب ${assistantMoney(Math.abs(Number(monthSummary.net)))} — تقرر تغطيته من أي صندوق.`);
    }
    // ٥) أكبر مصروف لو بياخد نص مصروفات الشهر أو أكتر.
    const monthExpenses = expenses.filter(item => String(item.month || '') === monthLabel);
    const monthTotal = Math.round(monthExpenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0) * 100) / 100;
    const biggest = monthExpenses.slice().sort((a, b) => Number(b.amount) - Number(a.amount))[0];
    if (biggest && monthTotal > 0 && Number(biggest.amount) >= monthTotal / 2) {
        items.push(`أكبر بند ${monthLabel}: ${String(biggest.title || 'مصروف')} بـ${assistantMoney(biggest.amount)} من إجمالي ${assistantMoney(monthTotal)} — يستاهل مراجعة قبل القفل.`);
    }
    if (!items.length) {
        return { id: 'decision_needed', title: 'إيه اللي محتاج قرار منك', html: assistantNote(`مفيش بند مفتوح محتاج قرار في ${monthLabel}: التحصيل ماشي، ومفيش مصروف معلق، والسيولة سليمة.`) };
    }
    const html = `${assistantList(items.map(item => assistantEscape(item)))}${assistantNote('البنود دي محسوبة من بيانات العمارة نفسها، وكل واحد فيها برقمه — تحب أفتح أي واحد بالتفصيل؟')}`;
    return { id: 'decision_needed', title: 'إيه اللي محتاج قرار منك', html };
}

/**
 * «إيه الفرق بين المصروف المسجل والمدفوع؟»
 * المصروف في التطبيق ليه شهر استحقاق (month) وتاريخ صرف (date) وممكن يختلفوا:
 * المسجل على الشهر = اللي شهره هو الشهر المطلوب، والمدفوع = اللي تاريخ صرفه جوه الشهر.
 */
function buildAssistantRecordedVsPaidAnswer(now = appNow(), period = null) {
    const label = (period && period.label) ? period.label : getAssistantNowLabel(now);
    const names = getAssistantMonthNames();
    const labelForDate = value => {
        const date = value ? new Date(value) : null;
        if (!date || Number.isNaN(date.getTime())) return '';
        return `${names[date.getMonth()]} ${date.getFullYear()}`;
    };
    const expenses = Array.isArray(state.expenses) ? state.expenses : [];
    const recorded = expenses.filter(item => String(item.month || '') === label);
    const paid = expenses.filter(item => labelForDate(item.date) === label);
    const sum = rows => Math.round(rows.reduce((total, item) => total + (Number(item.amount) || 0), 0) * 100) / 100;
    const recordedTotal = sum(recorded);
    const paidTotal = sum(paid);
    const diff = Math.round((recordedTotal - paidTotal) * 100) / 100;
    let html = assistantRow(`المسجل على ${label}`, assistantMoney(recordedTotal));
    html += assistantRow(`المدفوع فعليًا في ${label}`, assistantMoney(paidTotal), 'good');
    html += assistantRow('الفرق', assistantMoney(diff), diff > 0 ? 'warn' : 'good');
    // البنود اللي بتشرح الفرق: مسجل على الشهر ولسه ما خرجش، أو خرج في الشهر وشهره مختلف.
    const notPaidYet = recorded.filter(item => labelForDate(item.date) !== label);
    const paidElsewhere = paid.filter(item => String(item.month || '') !== label);
    if (notPaidYet.length) {
        html += assistantList(notPaidYet.slice(0, 4).map(item =>
            `مسجل على ${assistantEscape(label)} ولسه ما خرجش: ${assistantEscape(String(item.title || 'مصروف'))} — <strong>${assistantEscape(assistantMoney(item.amount))}</strong>${item.date ? ` · تاريخ الصرف ${assistantEscape(labelForDate(item.date))}` : ''}`));
    }
    if (paidElsewhere.length) {
        html += assistantList(paidElsewhere.slice(0, 3).map(item =>
            `خرج في ${assistantEscape(label)} وشهره ${assistantEscape(String(item.month || '—'))}: ${assistantEscape(String(item.title || 'مصروف'))} — <strong>${assistantEscape(assistantMoney(item.amount))}</strong>`));
    }
    if (!diff && !notPaidYet.length && !paidElsewhere.length) {
        html += assistantNote('المسجل والمدفوع متطابقين في الفترة دي: كل مصروف مسجل على الشهر خرج في نفس الشهر.');
    } else {
        html += assistantNote('الفرق مش خطأ: المصروف بيتسجل على شهر استحقاقه، والفلوس بتخرج بتاريخ الصرف. الفرق ده هو اللي لسه ما خرجش من الخزنة (أو خرج وشهره مختلف).');
    }
    return { id: 'recorded_vs_paid', title: `المسجل مقابل المدفوع · ${label}`, html };
}

/** «مين أكتر واحد متأخر؟»: الجواب الاسم والرقم، مش كارت المتأخرات كله تاني. */
function buildAssistantTopArrearsAnswer(now = appNow()) {
    const snapshot = getAssistantArrearsSnapshot(now);
    const units = /** @type {any[]} */ (snapshot.residents || []);
    if (!units.length) {
        // وقت فترة السماح مفيش «متأخرات» بالتعريف، لكن المستخدم بيسأل مين عليه أكتر فلوس.
        // فبنسمّي أعلى المتبقي في الشهر الحالي بالأسماء والأرقام بدل «مفيش حد».
        const monthLabel = getAssistantNowLabel(now);
        const monthSummary = getAssistantMonthSummary({ type: 'month', label: monthLabel, months: [monthLabel] }, now);
        const owing = (Array.isArray(monthSummary.unpaid) ? monthSummary.unpaid : [])
            .filter(item => Number(item.outstanding) > 0)
            .sort((a, b) => Number(b.outstanding) - Number(a.outstanding));
        if (!owing.length) {
            return { id: 'top_arrears', title: 'أكتر شقة متأخرة', html: assistantNote('مفيش أي شقة متأخرة حاليًا، فمفيش حد أكتر من حد.') };
        }
        const topUnit = owing[0];
        let pendingHtml = assistantRow(`${assistantApartmentLabel(topUnit.resident)} · ${assistantResidentName(topUnit.resident)}`, assistantMoney(topUnit.outstanding), 'warn');
        if (owing.length > 1) {
            pendingHtml += assistantList(owing.slice(1, 4).map(item =>
                `${assistantEscape(assistantApartmentLabel(item.resident))} · ${assistantEscape(assistantResidentName(item.resident))} — <strong>${assistantEscape(assistantMoney(item.outstanding))}</strong>`));
        }
        pendingHtml += assistantNote(`مفيش متأخرات عدّت فترة السماح لحد دلوقتي، فالأرقام دي متبقي ${monthLabel} ولسه في وقتها.`);
        return { id: 'top_arrears', title: 'أكتر شقة متأخرة', html: pendingHtml };
    }
    const sorted = [...units].sort((a, b) => Number(b.totalDebt) - Number(a.totalDebt));
    const top = sorted[0];
    const rawOldest = top.oldestMonth || (Array.isArray(top.unpaidMonths) ? top.unpaidMonths[0] : '');
    const oldest = rawOldest && typeof rawOldest === 'object' ? rawOldest.month : rawOldest;
    let html = assistantRow(`${assistantApartmentLabel(top.resident)} · ${assistantResidentName(top.resident)}`, assistantMoney(top.totalDebt), 'bad');
    html += assistantRow('عدد الشهور', assistantMonthsCount(top.count));
    if (oldest) html += assistantRow('أقدم شهر غير مسدد', oldest, 'warn');
    if (sorted.length > 1) {
        html += assistantList(sorted.slice(1, 4).map(item =>
            `${assistantEscape(assistantApartmentLabel(item.resident))} · ${assistantEscape(assistantResidentName(item.resident))} — <strong>${assistantEscape(assistantMoney(item.totalDebt))}</strong>`));
    }
    return { id: 'top_arrears', title: 'أكتر شقة متأخرة', html };
}

/** شقق الشهر الحالي اللي لسه ما دفعتش: مين، وكام، وإيه الفرق بينها وبين المتأخرات المتراكمة. */
function buildAssistantMonthUnpaidAnswer(now = appNow(), period = null) {
    // الشهر اللي السؤال بيسميه هو اللي بيتجاوب، مش الشهر الحالي: «مين مدفعش أكتوبر»
    // لازم يرد عن أكتوبر. لو السؤال ماسمّاش شهر، الفترة بتبقى الشهر الحالي أصلًا.
    const currentLabel = getAssistantNowLabel(now);
    const monthLabel = (period && period.label) ? period.label : currentLabel;
    const askedMonth = monthLabel !== currentLabel;
    const summary = getAssistantMonthSummary({ type: 'month', label: monthLabel, months: [monthLabel] }, now);
    const arrears = getAssistantArrearsSnapshot(now);
    const units = Array.isArray(state.residents) ? state.residents.length : 0;
    const title = `لسه ما دفعوش · ${monthLabel}`;
    let html = '';
    if (!summary.owingUnits) {
        html += assistantRow('شقق لم تسدد هذا الشهر', 'كل الشقق سدّدت', 'good');
    } else {
        html += assistantRow('شقق لم تسدد هذا الشهر', `${assistantNumber(summary.owingUnits)} من ${assistantNumber(units)}`, 'warn');
        html += assistantRow('المتبقي عليهم', assistantMoney(summary.outstandingTotal), 'warn');
        html += assistantRow('المحصّل من المستحق', `${assistantMoney(summary.paidDueTotal)} من ${assistantMoney(summary.dueTotal)}`);
        const shownUnpaid = summary.unpaid.slice(0, 6);
        html += assistantList(shownUnpaid.map(item => `${assistantEscape(assistantApartmentLabel(item.resident))} · ${assistantEscape(assistantResidentName(item.resident))} — <strong>${assistantEscape(assistantMoney(item.outstanding))}</strong>`));
        // القايمة بتتقص عند ٦ أسماء: من غير السطر ده المدير بيفتكرها كاملة ويقفل المتابعة.
        if (summary.unpaid.length > shownUnpaid.length) {
            html += assistantNote(`وفيه ${assistantApartmentCount(summary.unpaid.length - shownUnpaid.length)} كمان ما دفعوش.`);
        }
    }
    html += assistantRow('المتأخرات المتراكمة (بعد فترة السماح)', arrears.totalDebt > 0 ? assistantMoney(arrears.totalDebt) : 'لا يوجد', arrears.totalDebt > 0 ? 'bad' : 'good');
    html += assistantNote(askedMonth
        ? `الأرقام دي عن ${monthLabel}. المتأخرات المتراكمة بتتحسب بعد فترة السماح.`
        : 'السؤال ده عن الشهر الحالي. المتأخرات المتراكمة بتتحسب بعد فترة السماح، فممكن تكون صفر والشهر لسه فيه شقق ما دفعتش.');
    return { id: 'month_unpaid', title, html };
}

/** Plain-text arrears summary for sharing. Built from the current snapshot at click time; nothing is sent until the manager picks a chat in WhatsApp. */
function buildAssistantArrearsWhatsAppText(now = appNow()) {
    const snapshot = getAssistantArrearsSnapshot(now);
    const plain = value => String(value ?? '').replace(/<[^>]*>/g, '').trim();
    const lines = [`📋 ملخص المتأخرات${state.buildingName ? ' · ' + state.buildingName : ''}`,
        `إجمالي المتأخرات: ${plain(fmtMoneyRaw(Math.round((Number(snapshot.totalDebt) || 0) * 100) / 100))}`,
        `شقق عليها متأخرات: ${plain(fmtNumRaw(snapshot.overdueResidents))}`, ''];
    snapshot.residents.slice(0, 15).forEach(item => {
        lines.push(`• ${plain(assistantApartmentLabelLatin(item.resident))} · ${plain(assistantResidentName(item.resident))}: ${plain(fmtMoneyRaw(Math.round((Number(item.totalDebt) || 0) * 100) / 100))}`);
    });
    if (snapshot.residents.length > 15) lines.push(`… و${plain(assistantApartmentCount(snapshot.residents.length - 15, ASSISTANT_OTHER_APARTMENT_FORMS, true))}`);
    return lines.join('\n');
}

function assistantShareArrearsWhatsApp() {
    if (!assistantCanWrite()) return;
    if (typeof shareTextToWhatsApp === 'function') shareTextToWhatsApp(buildAssistantArrearsWhatsAppText());
}

const ASSISTANT_UPCOMING_WINDOW_DAYS = 7;

/** Apartments that still owe a month which is not overdue yet (due within the window, or inside the grace period). */
function getAssistantUpcomingDuesSnapshot(now = appNow(), windowDays = ASSISTANT_UPCOMING_WINDOW_DAYS) {
    const names = getAssistantMonthNames();
    const labels = [0, 1].map(offset => {
        const d = new Date(now.getFullYear(), now.getMonth() + offset, 1);
        return `${names[d.getMonth()]} ${d.getFullYear()}`;
    });
    const dayMs = 86400000;
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const limit = today.getTime() + windowDays * dayMs;
    const residents = Array.isArray(state.residents) ? state.residents : [];
    const items = [];
    labels.forEach(label => {
        const dueDate = typeof getSubscriptionDueDate === 'function' ? getSubscriptionDueDate(label) : null;
        if (!dueDate) return;
        const overdue = typeof isSubscriptionMonthOverdue === 'function' ? isSubscriptionMonthOverdue(label, now) : false;
        if (overdue || dueDate.getTime() > limit) return;
        const daysLeft = Math.round((dueDate.getTime() - today.getTime()) / dayMs);
        residents.forEach(resident => {
            const outstanding = typeof getMonthOutstanding === 'function' ? Number(getMonthOutstanding(resident, label)) || 0 : 0;
            if (outstanding > 0) items.push({ resident, month: label, outstanding, daysLeft, dueDate });
        });
    });
    items.sort((a, b) => a.daysLeft - b.daysLeft || b.outstanding - a.outstanding);
    return {
        items,
        total: items.reduce((sum, item) => sum + Math.round(item.outstanding * 100), 0) / 100,
        windowDays
    };
}

function assistantDaysLeftLabel(daysLeft) {
    if (daysLeft < 0) return 'في فترة السماح';
    if (daysLeft === 0) return 'يستحق اليوم';
    if (daysLeft === 1) return 'يستحق بكرة';
    return `يستحق بعد ${assistantNumber(daysLeft)} أيام`;
}

function buildAssistantUpcomingDuesAnswer(now = appNow()) {
    const snapshot = getAssistantUpcomingDuesSnapshot(now);
    let html = '';
    if (!snapshot.items.length) {
        html += assistantNote(`مفيش اشتراكات هتستحق خلال ${assistantNumber(snapshot.windowDays)} أيام ولسه ما اتسددتش.`);
        return { id: 'upcoming_dues', title: 'الاستحقاقات القادمة', html };
    }
    html += assistantRow('شقق هتستحق قريب', assistantNumber(snapshot.items.length), 'warn');
    html += assistantRow('إجمالي المبالغ', assistantMoney(snapshot.total));
    html += assistantList(snapshot.items.slice(0, 6).map(item =>
        `${assistantEscape(assistantApartmentLabel(item.resident))} · ${assistantEscape(assistantResidentName(item.resident))} — <strong>${assistantEscape(assistantMoney(item.outstanding))}</strong> (${assistantEscape(item.month)} · ${assistantEscape(assistantDaysLeftLabel(item.daysLeft))})`));
    if (snapshot.items.length > 6) html += assistantNote(`و${assistantApartmentCount(snapshot.items.length - 6, ASSISTANT_OTHER_APARTMENT_FORMS_FORMAL)}.`);
    html += assistantNote('دي شقق لسه ما تأخرتش بعد فترة السماح. التذكير المبكر بيقلل المتأخرات.');
    return { id: 'upcoming_dues', title: 'الاستحقاقات القادمة', html };
}

function buildAssistantManagerTasksAnswer(period, now = appNow()) {
    const summary = getAssistantMonthSummary(period);
    const arrears = getAssistantArrearsSnapshot(now);
    const title = `قائمة متابعة المدير · ${period.label}`;
    let html = '<p class="assistant-answer-subtitle">ابدأ بالأولوية الأعلى ثم راجع العملية قبل تسجيلها</p>';
    html += assistantRow('أولوية المتابعة', assistantNumber(arrears.overdueResidents), arrears.overdueResidents ? 'warn' : 'good');
    html += assistantRow(`غير محصل ${toArabicDigits(summary.month)}`, assistantMoney(summary.outstandingTotal), summary.outstandingTotal ? 'warn' : 'good');
    if (arrears.residents.length) {
        html += '<p class="assistant-answer-subtitle">اتصالات التحصيل المقترحة</p>';
        html += assistantList(arrears.residents.slice(0, 5).map((item, index) => {
            const resident = item.resident || {};
            const oldest = item.oldestMonth || (Array.isArray(item.unpaidMonths) ? item.unpaidMonths[0] : '');
            const oldestLabel = oldest && typeof oldest === 'object' ? oldest.month : oldest;
            return `${assistantEscape(`${index + 1}. اتصل بـ ${assistantResidentName(resident)} · ${assistantApartmentLabel(resident)}`)} — <strong>${assistantEscape(assistantMoney(item.totalDebt))}</strong>${oldestLabel ? ` · أقدم ${assistantEscape(oldestLabel)}` : ''}`;
        }));
    } else if (summary.unpaid.length) {
        html += '<p class="assistant-answer-subtitle">تحصيلات الشهر المقترحة</p>';
        html += assistantList(summary.unpaid.slice(0, 5).map((item, index) =>
            `${assistantEscape(`${index + 1}. راجع ${assistantResidentName(item.resident)} · ${assistantApartmentLabel(item.resident)}`)} — <strong>${assistantEscape(assistantMoney(item.outstanding))}</strong>`
        ));
    } else {
        html += assistantNote('مفيش متابعة مالية عاجلة ظاهرة من السجلات الحالية.');
    }
    html += assistantNote('الترتيب حسب أعلى مبلغ مستحق مسجل. القائمة اقتراح للمراجعة وليست إرسالًا تلقائيًا أو تسجيلًا لعملية.');
    html += assistantNote('لو عايز تفاصيل أوسع، اكتب «تقرير المتأخرات» أو «ملخص الشهر».');
    return { id: 'manager_tasks', title, html };
}

function buildAssistantCashAnswer() {
    const snapshot = getAssistantCashSnapshot();
    const title = 'أرصدة الخزائن';
    let html = snapshot.balances.map(item =>
        assistantRow(item.label, assistantMoney(item.amount), item.amount < 0 ? 'bad' : '')
    ).join('');
    html += assistantRow('إجمالي السيولة', assistantMoney(snapshot.total), snapshot.total >= 0 ? 'good' : 'bad');
    html += assistantNote('الأرصدة دي محسوبة من الخادم بعد كل عملية حفظ، وبتشمل التحصيلات والمصروفات والتحويلات بين الصناديق.');
    return { id: 'cashbox', title, html };
}

/**
 * «شقة 5 وشقة 7 كام عليهم»: الإجابة بتغطي الشقتين، كل واحدة بكارت أرقامها.
 * @param {Array<object>} residents
 * @param {Date} now
 * @param {object|null} period
 */
/** Month labels reach a card as text, so they follow the screen digit rule even though the stored month key stays Latin. */
function assistantMonthDisplay(label) {
    if (!label) return '';
    return String(label).replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]);
}

/** The month a calculation runs on must be the canonical key (Latin digits) that income.month
    stores; the Arabic-Indic form is for display only. Passing the display form to the billing
    helpers made a paid month read as zero. */
function assistantBillingMonthLabel(label) {
    const text = String(label || '').trim();
    if (!text) return '';
    return text.replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function buildAssistantMultiResidentAnswer(residents, now = appNow(), period = null) {
    const parts = residents.map(function (resident) {
        const single = buildAssistantResidentAnswer(resident, now, period);
        return `<section class="assistant-compound-section" data-assistant-intent="resident"><h4>${assistantEscape(single.title)}</h4>${single.html}</section>`;
    });
    const monthLabel = assistantMonthDisplay(period && period.type === 'month' && period.label ? period.label : '');
    const title = `${assistantApartmentCount(residents.length)}${monthLabel ? ` · ${monthLabel}` : ''}`;
    return { id: 'resident', title, html: parts.join('') };
}

// «ليه؟» بعد كارت شقة مش عايز الأرقام تاني، عايز السبب. السبب كله من السجل: شهور مش متسددة،
// آخر دفعة، والمتبقي من الشهر الحالي (وده مش متأخرات). لو مفيش سبب مسجل بنقول كده بصراحة.
const ASSISTANT_WHY_QUESTION = /^(?:و|طيب|طب|امال|أمال)?\s*(?:ليه|لماذا|ليه كده|ليه كدا|ازاي|ازاى|ليه يعنى|ليه يعني|وليه|منين جت|جايه منين)\s*[؟?!.]*$/;

function buildAssistantWhyAnswer(resident, now = appNow(), period = null) {
    const billingMonth = assistantBillingMonthLabel(period && period.type === 'month' && period.label
        ? period.label
        : (period && Array.isArray(period.months) && period.months.length === 1 ? period.months[0] : ''));
    const monthLabel = assistantMonthDisplay(billingMonth);
    const snapshot = getAssistantResidentSnapshot(resident, now, billingMonth);
    const apartment = assistantApartmentLabel(resident);
    const name = assistantResidentName(resident);
    const title = `ليه ${apartment} عليها متأخرات؟`;
    const debt = snapshot.debt || { totalDebt: 0, count: 0 };
    if (!(Number(debt.totalDebt) > 0) && !(Number(debt.count) > 0)) {
        return {
            id: 'why',
            title,
            html: assistantNote(`مفيش متأخرات على ${apartment} (${name}) في السجل، فمفيش سبب أشرحه. اللي عندي أرقام بس: مدفوع ${assistantMoney(snapshot.paid)} من اشتراك ${assistantMoney(snapshot.subscription)}.`)
        };
    }
    const reasons = [
        `فيه ${assistantNumber(debt.count)} شهر اشتراك لسه ما اتحسبوش كمسددين.`,
        `مجموعهم ${assistantMoney(debt.totalDebt)}.`
    ];
    if (snapshot.lastPayment) {
        const last = snapshot.lastPayment;
        const purpose = typeof getIncomePurposeLabel === 'function' ? getIncomePurposeLabel(last.purposeCode) : (last.purposeCode || 'تحصيل');
        const dateLabel = typeof formatDate === 'function' ? formatDate(last.date) : String(last.date || '');
        reasons.push(`آخر دفعة كانت ${assistantMoney(last.amount)} · ${purpose}${dateLabel ? ` · ${dateLabel}` : ''}.`);
    } else {
        reasons.push('مفيش أي دفعة مسجلة على الشقة من الأول.');
    }
    if (Number(snapshot.outstanding) > 0) {
        reasons.push(`وكمان متبقي ${assistantMoney(snapshot.outstanding)} من اشتراك ${monthLabel || 'الشهر الحالي'}، ودي مش متأخرات، دي الشهر اللي إحنا فيه.`);
    }
    return {
        id: 'why',
        title,
        html: assistantList(reasons) + assistantNote('دي الأسباب الموجودة في السجل. مفيش اتفاق أو إعفاء مسجل يفسّر الباقي.')
    };
}

function buildAssistantResidentAnswer(resident, now = appNow(), period = null) {
    const billingMonth = assistantBillingMonthLabel(period && period.type === 'month' && period.label
        ? period.label
        : (period && Array.isArray(period.months) && period.months.length === 1 ? period.months[0] : ''));
    const monthLabel = assistantMonthDisplay(billingMonth);
    const snapshot = getAssistantResidentSnapshot(resident, now, billingMonth);
    const title = `${assistantApartmentLabel(resident)} · ${assistantResidentName(resident)}${monthLabel ? ` · ${monthLabel}` : ''}`;
    let html = '';
    if (snapshot.settlement) {
        html += assistantRow('الاشتراك قبل التسوية', assistantMoney(snapshot.grossSubscription));
        html += assistantRow('قيمة اتفاق التسوية', assistantMoney(snapshot.subscription));
        html += assistantRow('المسدد من التسوية', assistantMoney(snapshot.settlementPaid), snapshot.settlementPaid > 0 ? 'good' : '');
        html += assistantRow('المتبقي من التسوية', assistantMoney(snapshot.settlementRemaining), snapshot.settlementRemaining > 0 ? 'warn' : 'good');
    } else {
        // «هذا الشهر» is a lie when the answer inherited another month from the conversation («شقة 9» بعد
        // «التحصيل الشهر اللي فات»), so the row itself names the month it is talking about.
        const monthWord = monthLabel ? String(monthLabel).split(' ')[0] : '';
        const currentWord = `${getAssistantMonthNames()[now.getMonth()]} ${now.getFullYear()}`;
        const otherMonth = Boolean(monthWord) && String(monthLabel) !== currentWord;
        const thisMonth = otherMonth ? ` ${monthWord}` : ' هذا الشهر';
        html += assistantRow(`اشتراك${otherMonth ? ' ' + monthWord : ' الشهر'}`, assistantMoney(snapshot.subscription));
        html += assistantRow(`مدفوع${thisMonth}`, assistantMoney(snapshot.paid), snapshot.paid > 0 ? 'good' : '');
        if (snapshot.adjusted > 0) html += assistantRow(`إعفاء / تخفيض${otherMonth ? ' ' + monthWord : ' الشهر'}`, assistantMoney(snapshot.adjusted), 'warn');
        html += assistantRow(`المتبقي${thisMonth}`, assistantMoney(snapshot.outstanding), snapshot.outstanding > 0 ? 'bad' : 'good');
    }
    html += assistantRow('إجمالي المتأخرات', assistantMoney(snapshot.debt.totalDebt), snapshot.debt.totalDebt > 0 ? 'bad' : 'good');
    html += assistantRow('شهور متأخرة', assistantNumber(snapshot.debt.count));
    if (snapshot.lastPayment) {
        const last = snapshot.lastPayment;
        const purpose = typeof getIncomePurposeLabel === 'function' ? getIncomePurposeLabel(last.purposeCode) : (last.purposeCode || 'تحصيل');
        const dateLabel = typeof formatDate === 'function' ? formatDate(last.date) : String(last.date || '');
        html += assistantRow('آخر دفعة', `${assistantMoney(last.amount)} · ${purpose}${dateLabel ? ` · ${dateLabel}` : ''}`);
    } else {
        html += assistantNote('مفيش دفعات مسجلة للمالك ده حتى الآن.');
    }
    if (snapshot.monthPayments.length > 1) {
        html += assistantNote(`في ${assistantNumber(snapshot.monthPayments.length)} دفعات مسجلة على شهر ${displayMonth(snapshot.month)}.`);
    }
    return { id: 'resident', title, html };
}


function assistantResidentById(id) {
    return (Array.isArray(state.residents) ? state.residents : []).find(item => item.id === id) || null;
}

function assistantPaymentLine(payment, withName = false) {
    const dateLabel = assistantDateLabel(payment.date);
    const method = typeof getIncomePaymentMethodLabel === 'function' ? getIncomePaymentMethodLabel(payment.paymentMethod) : 'نقدًا';
    const who = withName ? `${assistantEscape(assistantResidentName(assistantResidentById(payment.residentId) || {}) || 'مالك')} · ` : '';
    return `${who}${assistantEscape(payment.month || '')}${dateLabel ? ` · ${assistantEscape(dateLabel)}` : ''} — <strong>${assistantEscape(assistantMoney(payment.amount))}</strong> · ${assistantEscape(String(method))}`;
}

// Receipts of one resident, newest first. Every number comes from the saved payments.
function buildAssistantResidentReceiptsAnswer(resident, period) {
    const allowed = period && period.type === 'month' && Array.isArray(period.months) ? new Set(period.months) : null;
    const payments = (Array.isArray(state.income) ? state.income : [])
        .filter(payment => payment.residentId === resident.id)
        .filter(payment => !allowed || allowed.has(String(payment.month || '')))
        .slice()
        .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
    const title = `إيصالات ${assistantApartmentLabel(resident)} · ${assistantResidentName(resident)}${allowed ? ` · ${period.label}` : ''}`;
    if (!payments.length) {
        return { id: 'resident_receipts', title, html: assistantNote(`مفيش دفعات مسجلة${allowed ? ' في الشهر ده' : ''} لـ ${assistantEscape(assistantResidentName(resident))}.`) };
    }
    const totalCents = payments.reduce((sum, payment) => sum + assistantCents(payment.amount), 0);
    let html = assistantRow('عدد الإيصالات', assistantNumber(payments.length));
    html += assistantRow('إجمالي المدفوع', assistantMoney(totalCents / 100), 'good');
    html += assistantList(payments.slice(0, 6).map(payment => assistantPaymentLine(payment)));
    if (payments.length > 6) html += assistantNote(`وفي ${assistantNumber(payments.length - 6)} إيصالات أقدم في سجل المالك.`);
    return { id: 'resident_receipts', title, html };
}

// What was recorded today (device date). Never guesses: no rows means "nothing recorded yet".
/** Day window for "النهارده / امبارح / الاسبوع ده": exact dates from the saved rows, never a whole month. */
function parseAssistantDayWindow(rawText, now = appNow()) {
    const normalized = normalizeAssistantArabic(rawText || '');
    const startOfDay = (offset = 0) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset).getTime();
    if (/امبارح|امس|البارحه/.test(normalized)) return { key: 'yesterday', word: 'امبارح', start: startOfDay(-1), end: startOfDay(0) };
    if (/(?:الاسبوع (?:ده|دا|الحالي)|اخر (?:7|سبعه) ايام)/.test(normalized)) return { key: 'week', word: 'آخر ٧ أيام', start: startOfDay(-6), end: startOfDay(1) };
    return { key: 'today', word: 'النهارده', start: startOfDay(0), end: startOfDay(1) };
}

function buildAssistantTodayIncomeAnswer(now = appNow(), rawText = '') {
    const window = parseAssistantDayWindow(rawText, now);
    const inWindow = value => {
        const time = new Date(value || 0).getTime();
        return time >= window.start && time < window.end;
    };
    const rows = (Array.isArray(state.income) ? state.income : []).filter(payment => inWindow(payment.date));
    const title = `تحصيل ${window.word}`;
    if (!rows.length) return { id: 'today_income', title, html: assistantNote(window.key === 'today' ? 'لسه مفيش تحصيل متسجل النهارده.' : `مفيش تحصيل متسجل ${window.key === 'week' ? 'في آخر ٧ أيام' : window.word}.`) };
    const totalCents = rows.reduce((sum, payment) => sum + assistantCents(payment.amount), 0);
    let html = assistantRow(`إجمالي ${window.word}`, assistantMoney(totalCents / 100), 'good');
    html += assistantRow('عدد الدفعات', assistantNumber(rows.length));
    html += assistantList(rows.slice(0, 6).map(payment => assistantPaymentLine(payment, true)));
    if (rows.length > 6) html += assistantNote(`وفي ${assistantNumber(rows.length - 6)} دفعات تانية في نفس الفترة.`);
    return { id: 'today_income', title, html };
}

function buildAssistantWindowExpensesAnswer(now = appNow(), rawText = '') {
    const window = parseAssistantDayWindow(rawText, now);
    const rows = (Array.isArray(state.expenses) ? state.expenses : []).filter(row => {
        const time = new Date(row.date || 0).getTime();
        return time >= window.start && time < window.end;
    });
    const title = `مصروفات ${window.word}`;
    if (!rows.length) return { id: 'window_expenses', title, html: assistantNote(`مفيش مصروفات متسجلة ${window.key === 'week' ? 'في آخر ٧ أيام' : window.word}.`) };
    const totalCents = rows.reduce((sum, row) => sum + assistantCents(row.amount), 0);
    let html = assistantRow(`إجمالي ${window.word}`, assistantMoney(totalCents / 100), 'bad');
    html += assistantRow('عدد المصروفات', assistantNumber(rows.length));
    html += assistantList(rows.slice(0, 6).map(row => `${assistantEscape(row.title || row.category || 'مصروف')} — <strong>${assistantEscape(assistantMoney(row.amount))}</strong>`));
    return { id: 'window_expenses', title, html };
}


// Late apartments reminded 3+ days ago with nothing paid since. Numbers come from the saved reminders and payments.
function buildAssistantReminderFollowUpAnswer(now = appNow()) {
    const title = 'متابعة التذكيرات';
    if (typeof buildArrearsReport !== 'function' || typeof getArrearsFollowUps !== 'function') {
        return { id: 'reminder_followup', title, html: assistantNote('متابعة التذكيرات مش متاحة دلوقتي.') };
    }
    const report = typeof getAutomaticArrearsReminderReport === 'function' ? getAutomaticArrearsReminderReport() : buildArrearsReport({});
    const followUps = getArrearsFollowUps(report, now);
    if (!followUps.length) {
        const reminded = (report.residents || []).filter(item => getArrearsReminderStatus(item.resident?.id, now).kind !== 'none').length;
        return {
            id: 'reminder_followup',
            title,
            html: assistantNote(reminded
                ? `مفيش حد محتاج متابعة دلوقتي. اتذكّر ${assistantApartmentCount(reminded)} ولسه الفترة قصيرة أو دفعوا جزء.`
                : 'لسه ما بعتّش تذكير لحد من المتأخرين، فمفيش متابعة.')
        };
    }
    const lines = followUps.slice(0, 6).map(({ item, status }) =>
        `${assistantEscape(assistantApartmentLabel(item.resident))} · ${assistantEscape(assistantResidentName(item.resident))} — اتذكّر ${assistantEscape(displayMonth(arrearsReminderDaysLabel(status.days)))} ولسه ما دفعش، عليه <strong>${assistantEscape(assistantMoney(item.totalDebt))}</strong>`);
    let html = assistantRow('محتاجين متابعة', assistantNumber(followUps.length), 'warn');
    html += assistantList(lines);
    if (followUps.length > 6) html += assistantNote(`وفي ${assistantNumber(followUps.length - 6)} تانيين في قايمة التذكيرات.`);
    html += assistantNote('افتح قايمة التذكيرات وهتلاقي زرار «تذكير تاني» جنب كل واحد.');
    return { id: 'reminder_followup', title, html };
}

/** "متأخر أكتر من 3 شهور": the number of unpaid months, or null when the question names none. */
function parseAssistantAgedMonths(normalized) {
    const text = String(normalized || '');
    if (!/(?:متاخر|متاخرين|متاخرات|مديون|مش دافع|مدفعش|ما دفعش|مدفعوش)/.test(text)) return null;
    if (!/(?:اكتر من|اكثر من|فوق|يزيد عن|زياده عن|من)\s*(?:\d+|شهر|شهرين|تلات|ثلاث|اربع|خمس|ست)/.test(text) && !/(?:\d+|شهرين|تلات|ثلاث|اربع|خمس|ست)\s*(?:شهور|اشهر|شهر)?\s*(?:او اكتر|فاكتر|فاكثر|واكتر)/.test(text)) return null;
    const words = { شهرين: 2, تلات: 3, ثلاث: 3, اربع: 4, خمس: 5, ست: 6 };
    // «أكتر من شهر» يعني شهرين فأكتر، مش شهر فأكتر: الصيغة الحصرية بتزود واحد على
    // الرقم اللي بعدها. «٣ شهور فأكتر» صيغة شاملة فبتفضل ٣.
    const exclusive = /(?:(?:اكتر|اكثر)\s*من|فوق|يزيد عن|زياده عن)/.test(text);
    const bump = exclusive ? 1 : 0;
    // السنين (2024) أو أرقام الشقق مش عدد شهور: الرقم لازم يلاصق كلمة شهر
    // أو يكون رقم صغير مستقل مش جزء من رقم أطول.
    const digits = text.match(/(\d+)\s*(?:شهور|اشهر|شهر)/) || text.match(/(?<!\d)(\d{1,2})(?!\d)/);
    if (digits) return Math.min(Math.max(Number(digits[1]) + bump, 1), 36);
    for (const [word, value] of Object.entries(words)) if (text.includes(word)) return Math.min(value + bump, 36);
    if (/شهر/.test(text)) return 1 + bump;
    return null;
}

/** «شهر» / «شهرين» / «٣ شهور» — الصياغة الصح لعدد الشهور في العنوان والصفوف. */
function assistantAgedMonthsLabel(count) {
    const value = Math.max(1, Math.floor(Number(count) || 1));
    if (value === 1) return 'شهر';
    if (value === 2) return 'شهرين';
    return `${assistantNumber(value)} شهور`;
}

function buildAssistantAgedArrearsAnswer(minMonths, now = appNow()) {
    const snapshot = getAssistantArrearsSnapshot(now);
    const agedLabel = assistantAgedMonthsLabel(minMonths);
    const title = `متأخرين ${agedLabel} فأكتر`;
    const aged = snapshot.residents.filter(item => (Number(item.count) || 0) >= minMonths)
        .sort((a, b) => (b.count - a.count) || (b.totalDebt - a.totalDebt));
    if (!aged.length) {
        return { id: 'arrears_aged', title, html: assistantNote(snapshot.overdueResidents
            ? `مفيش حد متأخر ${agedLabel} فأكتر يا باشا. المتأخرين دلوقتي ${assistantApartmentCount(snapshot.overdueResidents)}، بس أقل من كده.`
            : 'مفيش أي متأخرات مسجلة دلوقتي يا باشا.') };
    }
    const total = aged.reduce((sum, item) => sum + Math.round((Number(item.totalDebt) || 0) * 100), 0) / 100;
    let html = assistantRow('شقق متأخرة ' + agedLabel + ' فأكتر', assistantNumber(aged.length), 'bad');
    html += assistantRow('إجمالي مديونيتهم', assistantMoney(total), 'bad');
    html += assistantList(aged.slice(0, 6).map(item =>
        `${assistantEscape(assistantApartmentLabel(item.resident))} · ${assistantEscape(assistantResidentName(item.resident))} — متأخر ${assistantMonthsCount(item.count)}، عليه <strong>${assistantEscape(assistantMoney(item.totalDebt))}</strong>`));
    if (aged.length > 6) html += assistantNote(`وفي ${assistantNumber(aged.length - 6)} تانيين في تقرير المتأخرات.`);
    html += assistantNote('الأرقام من الاشتراكات المستحقة بعد خصم المدفوع والإعفاءات.');
    return { id: 'arrears_aged', title, html };
}

/** Who paid this month and how much of the due amount is collected, from the same month engine as the summary. */
// ── أسئلة الشغل اليومي ───────────────────────────────────────────────────────
// السؤال اللي المدير بيسأله كل يوم، والرقم اللي بيرد بيه موجود في الداتا أصلاً.

function isAssistantReminderNeededQuestion(normalized) {
    return /(?:مين|مين الناس|الشقق|الوحدات|كام واحد|انهي شقق|انهي وحدات|انهي ناس)\s+(?:اللي\s+)?(?:محتاج|محتاجه|محتاجين|عايز|عايزه|عايزين|يستاهل|يستاهلوا|لازم|لازمه|لازمين)\s+(?:له\s+|لها\s+|لهم\s+|ل\s+)?(?:تذكير|يتذكر|التذكير)/.test(normalized)
        || /(?:محتاجين|محتاج|يستاهلوا)\s+تذكير/.test(normalized)
        || /مين\s+(?:ارن|أرن|اتصل|أتصل)\s+(?:عليه|بيه|بها|فيه|فيها)/.test(normalized);
}

function isAssistantExpectedCollectionQuestion(normalized) {
    return /(?:كام|قد ايه)\s+(?:المفروض|المطلوب|المستحق)\s+(?:نحصل|نجمع|ندخل|يتحصل|تحصل)/.test(normalized)
        || /(?:المفروض|المطلوب|المستحق)\s+(?:يدخل|تدخل|يدخلوا|ندخل|نجمع|نحصل|يتحصل)/.test(normalized)
        || (/(?:كام|قد ايه)\s+(?:لسه\s+)?(?:متبقي|فاضل|باقي)/.test(normalized) && /(?:الشهر ده|الشهر دا|الشهر الحالي)/.test(normalized))
        || /(?:المفروض|المطلوب|المستحق)\s+(?:نحصل|نجمع)\s+(?:كام|قد ايه)/.test(normalized)
        || /لو\s+(?:كل الناس|الكل|كل الشقق|كل الوحدات)\s+دفع(?:ت|وا|و)?/.test(normalized)
        || /(?:اجمالي|كل)\s+(?:المستحق|المطلوب)\s+(?:بتاع\s+)?(?:الشهر ده|الشهر دا|الشهر الحالي)/.test(normalized);
}

/** «إيه الفرق بين المصروف المسجل والمدفوع؟» سؤال مقارنة، مش أمر تسجيل: «المسجل» فيها «سجل» بالغلط. */
function isAssistantRecordedVsPaidQuestion(normalized) {
    return /فرق/.test(normalized)
        && /(?:مسجل|مسجله|مسجلة)/.test(normalized)
        && /(?:مدفوع|مدفوعه|مدفوعة|اتدفع|اندفع|دفع فعلا)/.test(normalized)
        && /(?:مصروف|مصاريف|فاتور)/.test(normalized);
}

/** «شقة ١٩ عليها كام؟» سؤال رصيد شقة، فمايتحولش لتكملة بيانات في مسودة مفتوحة. */
function isAssistantResidentBalanceQuestion(normalized) {
    const namesApartment = /(?:شقه|وحده)\s*(?:رقم\s*)?\d+/.test(normalized) || /\d+\s*(?:شقه|وحده)/.test(normalized);
    const asksAmount = /(?:^|\s)كام(?:\s|$)|عليها|عليه|متبقي|مدفوع|دفع|حساب/.test(normalized);
    const hasWriteVerb = /(?:^|\s)(?:سجل|قيد|دون|اضف|ضيف|ادفع|جهز|اعمل)(?:\s|$)/.test(normalized);
    return namesApartment && asksAmount && !hasWriteVerb;
}

function isAssistantLastPaymentQuestion(normalized) {
    return /(?:مين|مين كان)\s+(?:اخر|آخر)\s+(?:واحد|حد|شخص)?\s*(?:دفع|سدد)/.test(normalized)
        || /(?:اخر|آخر)\s+(?:واحد|حد|شخص)\s+(?:دفع|سدد)/.test(normalized)
        || /(?:اخر|آخر)\s+دفعه?\s+(?:كانت\s+)?(?:لمين|من مين|بتاعت مين)/.test(normalized)
        || /مين\s+(?:دفع|سدد)\s+(?:اخر|آخر)\s+(?:مره|دفعه)/.test(normalized);
}

function isAssistantFullyPaidQuestion(normalized) {
    return /(?:الشقق|الوحدات|مين|كام واحد)\s+(?:اللي\s+)?(?:دفع|دفعت|دفعوا|سدد|سددت|سددوا)\s+(?:الشهر\s+)?(?:كامل|بالكامل|كله|كل المطلوب|المطلوب كله|مفيش عليه حاجه)/.test(normalized)
        || /(?:دفعوا|سددوا|دفعو|سددو)\s+(?:الشهر\s+)?(?:كامل|بالكامل)/.test(normalized)
        || /(?:الشقق|الوحدات)\s+(?:اللي\s+)?(?:خلصت|خلصوا|سددت كامل)/.test(normalized);
}

function isAssistantArrearsMonthsQuestion(normalized) {
    if (!/(?:متاخر|متاخرات|مش دفع|مش سدد|مستحق|عليه|عليها|شقق|وحدات)/.test(normalized)) return false;
    return parseAssistantArrearsMonthCount(normalized) > 0;
}

function parseAssistantArrearsMonthCount(normalized) {
    if (!/شهر|شهور|شهرين/.test(normalized)) return 0;
    const words = replaceAssistantNumberWords(normalized);
    if (/شهرين/.test(words) && /(?:اكتر من|فوق)/.test(words)) return 2;
    const digit = words.match(/(?:اكتر من|فوق|من)?\s*(\d{1,2})\s*(?:شهر|شهور)/);
    if (digit) return Number(digit[1]) || 0;
    if (/(?:تلات|ثلاث)\s+شهور|٣ شهور/.test(words)) return 3;
    if (/شهرين/.test(words)) return 2;
    return 0;
}

function isAssistantMonthReceiptsQuestion(normalized) {
    // «ايصالات الشهر ده» إجابة تحصيل عادية (وفيها تست قائم)، فالسؤال هنا لازم يكون عن الناس.
    return /(?:مين|كام واحد|الشقق|الوحدات|مين الناس)\s+(?:عنده|عندها|معاه|معاها|استلم|خد|خدوا)\s+(?:ا?يصال|إيصال|ايصال)/.test(normalized);
}

function isAssistantPaymentMethodQuestion(normalized) {
    return /(?:بتدفع|بيدفعوا|بيدفع|دفعوا|اتدفعت|دفعنا)\s+(?:ازاي|بايه|بإيه)/.test(normalized)
        || /(?:طرق|وسايل|وسائل)\s+(?:ال)?(?:تحصيل|دفع)/.test(normalized)
        || /(?:كام واحد|كام حد|مين|الشقق|الناس)\s+(?:دفع|دفعوا|دفعت|سدد)\s+(?:ب?(?:ال)?(?:نقدي|كاش|تحويل|فيزا|فيزه|كارت|انستاباي|محفظه|فودافون))/.test(normalized)
        || /(?:نقدي|كاش)\s+وكام\s+(?:تحويل|فيزا|انستاباي|محفظه)/.test(normalized)
        || /(?:كام واحد|كام حد)\s+(?:دفع|دفعوا)\s+(?:نقدي|كاش)/.test(normalized)
        || /(?:توزيع|حسب|بحسب)\s+(?:طرق|وسايل)\s+(?:ال)?دفع/.test(normalized)
        || /توزيع\s+(?:ال)?دفع/.test(normalized);
}

function detectAssistantPaymentMethod(normalized) {
    if (/(?:نقدي|كاش)/.test(normalized)) return 'cash';
    if (/(?:انستاباي|instapay)/.test(normalized)) return 'instapay';
    if (/(?:محفظه|فودافون|اتصالات|wallet)/.test(normalized)) return 'wallet';
    if (/(?:تحويل|بنكي|بنك|فيزا|فيزه|كارت)/.test(normalized)) return 'bank_transfer';
    return null;
}

function assistantPaymentMethodLabel(code) {
    if (typeof getIncomePaymentMethodLabel === 'function') return getIncomePaymentMethodLabel(code);
    return ({ cash: 'نقدي', wallet: 'محفظة إلكترونية', instapay: 'إنستاباي', bank_transfer: 'تحويل بنكي' }[code] || 'غير محددة');
}

function buildAssistantArrearsMonthsAnswer(minMonths, now = appNow()) {
    const snapshot = getAssistantArrearsSnapshot(now);
    const months = Number(minMonths) > 0 ? Number(minMonths) : 2;
    const units = (Array.isArray(snapshot.residents) ? snapshot.residents : [])
        .filter(item => Number(item.count) >= months)
        .sort((left, right) => Number(right.count) - Number(left.count) || Number(right.totalDebt) - Number(left.totalDebt));
    const total = units.reduce((sum, item) => sum + assistantCents(item.totalDebt), 0) / 100;
    const title = `متأخرين ${assistantNumber(months)} شهور أو أكتر`;
    let html = assistantRow(`شقق متأخرة ${assistantNumber(months)} شهور أو أكتر`, `${assistantNumber(units.length)} من ${assistantNumber(snapshot.overdueResidents)}`, units.length ? 'warn' : 'good');
    html += assistantRow('إجمالي متأخراتهم', assistantMoney(total), total > 0 ? 'bad' : 'good');
    if (units.length) {
        html += assistantList(units.slice(0, 8).map(item => `${assistantEscape(assistantApartmentLabel(item.resident))} · ${assistantEscape(assistantResidentName(item.resident))} — <strong>${assistantEscape(assistantMoney(item.totalDebt))}</strong> (${assistantMonthsCount(item.count)})`));
        if (units.length > 8) html += assistantNote(`وفي ${assistantNumber(units.length - 8)} كمان فوق نفس العدد.`);
    } else {
        html += assistantNote(`مفيش شقة متأخرة ${assistantNumber(months)} شهور أو أكتر.`);
    }
    html += assistantNote('العدد ده بعدد الشهور المتأخرة لكل شقة، مش إجمالي المبلغ المتراكم.');
    return { id: 'arrears_months', title, html };
}

function buildAssistantMonthReceiptsAnswer(period, now = appNow()) {
    const allowed = new Set(Array.isArray(period?.months) ? period.months : []);
    const residents = Array.isArray(state.residents) ? state.residents : [];
    const rows = (Array.isArray(state.income) ? state.income : [])
        .filter(row => (Number(row.amount) || 0) > 0 && (!allowed.size || allowed.has(row.month)))
        .slice()
        .sort((left, right) => new Date(right.date || 0).getTime() - new Date(left.date || 0).getTime());
    const totalCents = rows.reduce((sum, row) => sum + assistantCents(row.amount), 0);
    const title = `إيصالات ${period?.label || getAssistantNowLabel(now)}`;
    let html = assistantRow('عدد الإيصالات', assistantNumber(rows.length), rows.length ? 'good' : 'warn');
    html += assistantRow('إجماليها', assistantMoney(totalCents / 100));
    if (rows.length) {
        html += assistantList(rows.slice(0, 10).map(row => {
            const resident = residents.find(item => item.id === row.residentId);
            return `${assistantEscape(resident ? `${assistantApartmentLabel(resident)} · ${assistantResidentName(resident)}` : 'دفعة')} — <strong>${assistantEscape(assistantMoney(row.amount))}</strong>${row.date ? ` · ${assistantEscape(assistantDateLabel(row.date) || '')}` : ''}`;
        }));
        if (rows.length > 10) html += assistantNote(`وفي ${assistantNumber(rows.length - 10)} إيصال كمان في نفس الشهر.`);
    } else {
        html += assistantNote('مفيش إيصالات مسجلة في الشهر ده.');
    }
    html += assistantNote('دي الدفعات المسجلة في الشهر؛ مفيش في البيانات علامة «إيصال مطبوع»، فاللي بيتعرض هو اللي اتسجل.');
    return { id: 'month_receipts', title, html };
}

function buildAssistantReminderNeededAnswer(now = appNow()) {
    const snapshot = getAssistantArrearsSnapshot(now);
    const units = Array.isArray(snapshot.residents) ? snapshot.residents : [];
    const title = 'محتاجين تذكير';
    let html = assistantRow('شقق عليها متأخرات', `${assistantNumber(units.length)} من ${assistantNumber(Array.isArray(state.residents) ? state.residents.length : 0)}`, units.length ? 'warn' : 'good');
    html += assistantRow('إجمالي المتأخرات', assistantMoney(snapshot.totalDebt), snapshot.totalDebt > 0 ? 'bad' : 'good');
    if (units.length) {
        html += assistantList(units.slice(0, 8).map(item => `${assistantEscape(assistantApartmentLabel(item.resident))} · ${assistantEscape(assistantResidentName(item.resident))} — <strong>${assistantEscape(assistantMoney(item.totalDebt))}</strong> (${assistantMonthsCount(item.count)})`));
        if (units.length > 8) html += assistantNote(`وفي ${assistantNumber(units.length - 8)} كمان فوق نفس القائمة.`);
        html += assistantNote('دي الشقق اللي محتاجة تذكير. اكتب «ابعت تذكير للمتأخرين» تفتح قائمة المراسلة وتختار.');
    } else {
        html += assistantNote('مفيش حد عليه متأخرات دلوقتي، فمفيش حد محتاج تذكير.');
    }
    return { id: 'reminder_needed', title, html };
}

function buildAssistantExpectedCollectionAnswer(period, now = appNow()) {
    const summary = getAssistantMonthSummary(period, now);
    const title = `المفروض نحصل · ${toArabicDigits(summary.month)}`;
    let html = assistantRow('المستحق الشهر ده', assistantMoney(summary.dueTotal));
    if (summary.adjustmentsTotal > 0) html += assistantRow('بعد الإعفاءات والتخفيضات', assistantMoney(Math.max(0, summary.dueTotal - summary.adjustmentsTotal)));
    html += assistantRow('اتحصل منه', assistantMoney(summary.paidDueTotal), 'good');
    html += assistantRow('الباقي لسه', assistantMoney(summary.outstandingTotal), summary.outstandingTotal > 0 ? 'warn' : 'good');
    html += assistantRow('شقق سددت كامل', assistantNumber(summary.paidUnits), 'good');
    html += assistantRow('شقق لسه عليها', assistantNumber(summary.owingUnits), summary.owingUnits > 0 ? 'warn' : 'good');
    html += assistantNote('المستحق محسوب من اشتراكات الشقق بعد الإعفاءات والتخفيضات، ولو كل الناس دفعت يبقى الرقم ده هو اللي هيتحصل.');
    return { id: 'expected_collection', title, html };
}

function buildAssistantLastPaymentAnswer(now = appNow()) {
    const residents = Array.isArray(state.residents) ? state.residents : [];
    const rows = (Array.isArray(state.income) ? state.income : [])
        .filter(row => (Number(row.amount) || 0) > 0)
        .slice()
        .sort((left, right) => new Date(right.date || 0).getTime() - new Date(left.date || 0).getTime());
    const last = rows[0] || null;
    const title = 'آخر دفعة';
    if (!last) return { id: 'last_payment', title, html: assistantNote('مفيش دفعات مسجلة لسه.') };
    const resident = residents.find(item => item.id === last.residentId) || null;
    let html = assistantRow('آخر واحد دفع', resident ? `${assistantApartmentLabel(resident)} · ${assistantResidentName(resident)}` : 'دفعة', 'good');
    html += assistantRow('المبلغ', assistantMoney(last.amount));
    if (last.date) html += assistantRow('التاريخ', assistantDateLabel(last.date) || '');
    if (last.month) html += assistantRow('عن شهر', displayMonth(last.month));
    if (last.paymentMethod) html += assistantRow('طريقة الدفع', assistantPaymentMethodLabel(last.paymentMethod));
    if (last.purposeCode && last.purposeCode !== 'subscription') html += assistantRow('نوع الدفعة', last.purposeCode === 'settlement' ? 'تسوية' : 'أخرى');
    html += assistantNote('ده آخر سطر مسجل في التحصيل. لو فيه دفعة أحدث مش متسجلة، سجّلها وانا هقراها.');
    return { id: 'last_payment', title, html };
}

function buildAssistantFullyPaidAnswer(period, now = appNow()) {
    const residents = Array.isArray(state.residents) ? state.residents : [];
    const monthLabels = Array.isArray(period?.months) && period.months.length ? period.months : [getAssistantNowLabel(now)];
    const label = monthLabels.length === 1 ? monthLabels[0] : (period?.label || getAssistantNowLabel(now));
    const paid = [];
    residents.forEach(resident => {
        let due = 0;
        let outstanding = 0;
        monthLabels.forEach(month => {
            due += Number(typeof getMonthlyDueAmountForMonth === 'function' ? getMonthlyDueAmountForMonth(resident, month) : (resident.monthlyAmount ?? state.defaultSubscription)) || 0;
            outstanding += Number(typeof getMonthOutstanding === 'function' ? getMonthOutstanding(resident, month) : 0) || 0;
        });
        if (due > 0 && outstanding <= 0) paid.push({ resident, due });
    });
    paid.sort((left, right) => right.due - left.due);
    const title = `دفعوا كامل · ${label}`;
    let html = assistantRow('شقق دفعت الشهر كامل', `${assistantNumber(paid.length)} من ${assistantNumber(residents.length)}`, paid.length ? 'good' : 'warn');
    if (paid.length) {
        html += assistantList(paid.slice(0, 10).map(item => `${assistantEscape(assistantApartmentLabel(item.resident))} · ${assistantEscape(assistantResidentName(item.resident))} — <strong>${assistantEscape(assistantMoney(item.due))}</strong>`));
        if (paid.length > 10) html += assistantNote(`وفي ${assistantNumber(paid.length - 10)} كمان سددوا كامل.`);
    } else {
        html += assistantNote('مفيش شقة سددت الشهر ده كامل لسه.');
    }
    html += assistantNote('«دفع كامل» يعني مفيش عليه أي باقي من مستحق الشهر ده، حتى لو دفع على شهر قديم.');
    return { id: 'fully_paid', title, html };
}

function buildAssistantCollectionStatusAnswer(period, now = appNow()) {
    const summary = getAssistantMonthSummary(period, now);
    const title = `موقف التحصيل · ${toArabicDigits(summary.month)}`;
    if (!(summary.dueTotal > 0)) {
        return { id: 'collection_status', title, html: assistantNote('مفيش اشتراكات مستحقة مسجلة للفترة دي يا باشا.') };
    }
    const collectable = summary.paidDueTotal + summary.outstandingTotal;
    const rate = summary.collectionRate ?? (collectable > 0 ? Math.round((summary.paidDueTotal / collectable) * 100) : 100);
    let html = assistantRow('نسبة التحصيل', `${assistantNumber(rate)}٪`, rate >= 90 ? 'good' : rate >= 60 ? 'warn' : 'bad');
    html += assistantRow('اتدفع من المستحق', assistantMoney(summary.paidDueTotal), 'good');
    if (summary.paidPriorBalanceTotal > 0) html += assistantRow('منه تسوية رصيد سابق', assistantMoney(summary.paidPriorBalanceTotal));
    html += assistantRow('لسه متبقي', assistantMoney(summary.outstandingTotal), summary.outstandingTotal > 0 ? 'warn' : 'good');
    html += assistantRow('شقق سددت كامل', assistantNumber(summary.paidUnits), 'good');
    if (summary.partialUnits) html += assistantRow('شقق دفعت جزء', assistantNumber(summary.partialUnits), 'warn');
    html += assistantRow('شقق لسه ما دفعتش', assistantNumber(summary.unpaidUnits), summary.unpaidUnits > 0 ? 'bad' : 'good');
    const pending = summary.unpaid.slice(0, 6);
    if (pending.length) {
        html += assistantList(pending.map(item =>
            `${assistantEscape(assistantApartmentLabel(item.resident))} · ${assistantEscape(assistantResidentName(item.resident))} — باقي <strong>${assistantEscape(assistantMoney(item.outstanding))}</strong>`));
        if (summary.unpaid.length > 6) html += assistantNote(`وفي ${assistantNumber(summary.unpaid.length - 6)} تانيين في تقرير المتأخرات.`);
    } else {
        html += assistantNote('تمام يا باشا، كل الشقق سددت المستحق عليها.');
    }
    html += assistantNote('النسبة = المسدد (نقدي + رصيد سابق) ÷ صافي المستحق بعد الإعفاءات، وكل شقة بحد أقصى مستحقها. مش بتحسب الأغراض التانية زي التطوير.');
    return { id: 'collection_status', title, html };
}

function buildAssistantAdjustmentsAnswer(period) {
    const allowed = new Set(period.months);
    const rows = (Array.isArray(state.adjustments) ? state.adjustments : []).filter(adjustment => {
        const key = String(adjustment.effectiveMonth || '');
        if (!/^\d{4}-\d{2}-01$/.test(key)) return false;
        const label = typeof monthKeyToLabel === 'function'
            ? monthKeyToLabel(key)
            : `${getAssistantMonthNames()[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
        return allowed.has(label);
    });
    const kindLabel = kind => typeof getAdjustmentKindLabel === 'function'
        ? getAdjustmentKindLabel(kind)
        : ({ waiver: 'إعفاء', discount: 'تخفيض', settlement: 'تسوية', prior_balance: 'تسوية رصيد سابق' }[kind] || 'تسوية');
    const totals = { waiver: 0, discount: 0, settlement: 0, prior_balance: 0 };
    let cents = 0;
    rows.forEach(adjustment => {
        const amountCents = typeof toCents === 'function' ? toCents(adjustment.amount) : Math.round((Number(adjustment.amount) || 0) * 100);
        if (amountCents <= 0) return;
        cents += amountCents;
        totals[adjustment.kind] = (totals[adjustment.kind] || 0) + amountCents;
    });
    const title = `الإعفاءات والتخفيضات · ${period.label}`;
    let html = '';
    html += assistantRow('إجمالي الإعفاءات', assistantMoney(totals.waiver / 100), totals.waiver > 0 ? 'warn' : '');
    html += assistantRow('إجمالي التخفيضات', assistantMoney(totals.discount / 100), totals.discount > 0 ? 'warn' : '');
    if (totals.settlement > 0) html += assistantRow('تسويات', assistantMoney(totals.settlement / 100));
    if (totals.prior_balance > 0) html += assistantRow('تسوية رصيد سابق', assistantMoney(totals.prior_balance / 100));
    html += assistantRow('الإجمالي', assistantMoney(cents / 100));
    html += assistantRow('عدد البنود', assistantNumber(rows.length));
    if (rows.length) {
        const residentById = new Map((Array.isArray(state.residents) ? state.residents : []).map(resident => [resident.id, resident]));
        const list = rows.slice().sort((a, b) => String(b.effectiveMonth).localeCompare(String(a.effectiveMonth))).slice(0, 6);
        html += assistantList(list.map(adjustment => {
            const resident = residentById.get(adjustment.residentId);
            const month = typeof monthKeyToLabel === 'function' ? monthKeyToLabel(adjustment.effectiveMonth) : String(adjustment.effectiveMonth).slice(0, 7);
            return `${assistantEscape(assistantApartmentLabel(resident))} · ${assistantEscape(assistantResidentName(resident))} — ${assistantEscape(kindLabel(adjustment.kind))} ${assistantEscape(assistantMoney(adjustment.amount))} · ${assistantEscape(displayMonth(month))}`;
        }));
    } else {
        html += assistantNote('مفيش إعفاءات أو تخفيضات مسجلة في الفترة دي.');
    }
    html += assistantNote('الإعفاءات والتخفيضات بتخصم من المستحق الشهري ومش بتتحسب كتحصيل نقدي. التسوية اتفاق سداد مش إعفاء؛ دفعاتها بتتسجل كتحصيل.');
    return { id: 'adjustments', title, html };
}

function buildAssistantRecentAnswer() {
    const sortByDate = (a, b) => new Date(b.date || b.createdAt || 0).getTime() - new Date(a.date || a.createdAt || 0).getTime();
    const payments = (Array.isArray(state.income) ? state.income : []).slice().sort(sortByDate).slice(0, 5);
    const expenses = (Array.isArray(state.expenses) ? state.expenses : []).slice().sort(sortByDate).slice(0, 5);
    const residentById = new Map((Array.isArray(state.residents) ? state.residents : []).map(resident => [resident.id, resident]));
    let html = '';
    html += '<p class="assistant-answer-subtitle">آخر التحصيلات</p>';
    if (payments.length) {
        html += assistantList(payments.map(payment => {
            const resident = residentById.get(payment.residentId);
            const purpose = typeof getIncomePurposeLabel === 'function' ? getIncomePurposeLabel(payment.purposeCode) : (payment.purposeCode || 'تحصيل');
            return `${assistantEscape(assistantApartmentLabel(resident))} · ${assistantEscape(assistantResidentName(resident))} — <strong>${assistantEscape(assistantMoney(payment.amount))}</strong> · ${assistantEscape(payment.month || '')} · ${assistantEscape(purpose)}`;
        }));
    } else {
        html += assistantNote('مفيش تحصيلات مسجلة.');
    }
    html += '<p class="assistant-answer-subtitle">آخر المصروفات</p>';
    if (expenses.length) {
        html += assistantList(expenses.map(expense =>
            `${assistantEscape(expense.title || 'مصروف')} — <strong>${assistantEscape(assistantMoney(expense.amount))}</strong> · ${assistantEscape(expense.month || '')}${expense.category ? ` · ${assistantEscape(expense.category)}` : ''}`
        ));
    } else {
        html += assistantNote('مفيش مصروفات مسجلة.');
    }
    return { id: 'recent', title: 'آخر الحركات', html };
}

/** إجمالي الاشتراكات الشهرية: نفس الأرقام اللي في شاشة الشقق، مش تقدير. */
function buildAssistantSubscriptionsAnswer() {
    const residents = Array.isArray(state.residents) ? state.residents : [];
    const withSub = residents.filter(r => (Number(r.monthlyAmount) || 0) > 0);
    const total = withSub.reduce((sum, r) => sum + (Number(r.monthlyAmount) || 0), 0);
    const average = withSub.length ? Math.round(total / withSub.length) : 0;
    let html = '';
    html += assistantRow('إجمالي الاشتراكات الشهرية', assistantMoney(total));
    html += assistantRow('شقق عليها اشتراك', `${assistantNumber(withSub.length)} من ${assistantNumber(residents.length)}`);
    html += assistantRow('متوسط الاشتراك', assistantMoney(average));
    html += assistantRow('الاشتراك الافتراضي', assistantMoney(state.defaultSubscription || 0));
    return { id: 'subscriptions', title: 'الاشتراكات الشهرية', html };
}

function buildAssistantBuildingAnswer() {
    const residents = Array.isArray(state.residents) ? state.residents : [];
    let html = '';
    html += assistantRow('العمارة', String(state.buildingName || 'بدون اسم'));
    html += assistantRow('مدير المبنى', assistantManagerName() || 'غير مسجل');
    // Registered apartments are not the building capacity: say which number this is.
    const capacity = (Number(state.floorCount) || 0) * (Number(state.apartmentsPerFloor) || 0);
    html += assistantRow('شقق مسجلة في التطبيق', capacity > residents.length
        ? `${assistantNumber(residents.length)} من ${assistantNumber(capacity)}`
        : assistantNumber(residents.length));
    html += assistantRow('الأدوار', assistantNumber(state.floorCount || 0));
    html += assistantRow('شقق لكل دور', assistantNumber(state.apartmentsPerFloor || 0));
    html += assistantRow('الاشتراك الافتراضي', assistantMoney(state.defaultSubscription || 0));
    html += assistantRow('رصيد البداية', assistantMoney(state.startingBalance || 0));
    if (state.lastUpdated) {
        const updated = typeof formatDate === 'function' ? formatDate(new Date(state.lastUpdated).toISOString()) : '';
        if (updated) html += assistantRow('آخر تحديث', updated);
    }
    return { id: 'building', title: 'بيانات العمارة', html };
}

function buildAssistantHelpAnswer() {
    const title = 'أنا أقدر أساعدك في إيه؟';
    const html = `${assistantList([
        'ملخص الشهر: التحصيل والمصروفات والصافي والمتبقي.',
        'المتأخرات: مين عليه كام وعدد الشهور.',
        'تحصيل أو مصروفات شهر معين، أو سنة كاملة.',
        'رصيد الخزنة الرئيسية وصندوق التطوير وصندوق الطوارئ.',
        'حساب مالك بالاسم أو برقم الشقة.',
        'الإعفاءات والتخفيضات المسجلة.',
        'إدارة الشقق والاشتراكات وسجل الأسعار وبيانات المستأجرين.',
        'إضافة شقة جديدة وبيانات المستأجر بعد ضبط رقم الشقة والدور.',
        'تعديل أو حذف سجل محدد بعد مطابقته ومعاينة بياناته.',
        'حركات الصناديق والتحويلات بين الخزائن وطرق الدفع.',
        'تجهيز تحصيل أو مصروف أو إعفاء/تسوية ثم حفظه بعد تأكيدك الصريح.',
        'نشر إعلان بعد معاينته وتأكيد النشر.',
        'آخر الحركات وبيانات العمارة والإعدادات والنسخ الاحتياطي.',
        'التقارير التفصيلية: الملاك، الفترة، المصروفات، الإعفاءات، الإقفال، المتأخرات وسجل التدقيق.',
        'أماكن التقارير وكيف تطبع أو تصدّر CSV.'
    ])}${assistantNote('اكتب سؤالك كما تتكلم: «الفلوس راحت فين؟»، «مين متأخر؟»، «عايز كشف حساب شقة ٧»، أو «أضف شقة جديدة باسم أحمد، شقة ٨، الدور ٢». سيعرض عم عبده معاينة لأي إدخال، ولن يحفظه إلا بعد مراجعتك وتأكيدك الصريح.')}`;
    return { id: 'help', title, html };
}

function buildAssistantAppGuideAnswer() {
    const sections = [
        '<strong>الرئيسية:</strong> ملخص التحصيل والمصروفات ونسبة السداد.',
        '<strong>التحصيلات:</strong> تسجيل الدفعات، الإيصالات، الغرض، طريقة الدفع والصندوق.',
        '<strong>المصروفات:</strong> تسجيل المصروف، التصنيف، الشهر والصندوق مع تنبيه الرصيد.',
        '<strong>الخزائن:</strong> أرصدة الصندوق الرئيسي والتطوير والطوارئ والتحويلات بينها.',
        '<strong>الشقق والملاك:</strong> الملف، الاشتراك، الأسعار التاريخية، المستأجر وبيانات التواصل.',
        '<strong>التقارير:</strong> المالك، الفترة، المصروفات، الإعفاءات، الإقفال، المتأخرات والتدقيق.',
        '<strong>الإعدادات:</strong> بيانات العمارة، الدفع، الاشتراك، المظهر، الإيصالات، التذكيرات والحساب.',
        '<strong>الحماية:</strong> النسخ الاحتياطي والاستعادة وسجل العمليات والصلاحيات.'
    ];
    return {
        id: 'app_guide',
        title: 'خريطة التطبيق',
        html: `${assistantList(sections)}${assistantNote('قل لي اسم القسم أو هدفك، وليس لازم تحفظ اسم الزر. مثال: «عايز أعرف مين ما دفعش»، «سجل كهرباء ٨٠٠»، «فين نسخة احتياطية؟»، أو «وريني تقرير التدقيق».')}`
    };
}

function buildAssistantSettingsAnswer() {
    const enabledMethods = typeof normalizePaymentSettings === 'function'
        ? Object.entries(normalizePaymentSettings(state.paymentSettings || {}))
            .filter(([, method]) => method?.enabled)
            .map(([code]) => typeof getIncomePaymentMethodLabel === 'function' ? getIncomePaymentMethodLabel(code) : code)
        : [];
    let html = '';
    html += assistantRow('يوم استحقاق الاشتراك', `يوم ${assistantNumber(state.subscriptionDueDay || 1)}`);
    html += assistantRow('فترة السماح', `${assistantNumber(state.subscriptionGraceDays || 0)} يوم`);
    html += assistantRow('التوزيع الافتراضي للدفعات', state.paymentAllocationPolicy === 'selected_month_first' ? 'الشهر المحدد أولًا' : 'الأقدم أولًا');
    html += assistantRow('طرق الدفع المفعّلة', enabledMethods.length ? enabledMethods.join('، ') : 'غير محددة');
    html += assistantNote('للتعديل افتح الإعدادات ثم القسم المناسب. عم عبده يشرح الإعدادات، لكنه لا يغيّر قواعد الاشتراك أو الحسابات من تلقاء نفسه.');
    return { id: 'settings', title: 'إعدادات التطبيق', html };
}

function buildAssistantBackupAnswer() {
    return {
        id: 'backup',
        title: 'النسخ الاحتياطي والاستعادة',
        html: assistantList([
            'أنشئ نسخة احتياطية قبل الاستيراد أو أي تغيير كبير.',
            'راجع وقت النسخة وحجمها وبصمتها قبل التنزيل.',
            'الاستعادة عملية حساسة؛ لا تبدأ إلا بعد اختيار النسخة وكتابة كلمة التأكيد المطلوبة.',
            'استيراد ملف JSON المحلي يمر عبر التحقق قبل استبدال البيانات.'
        ]) + assistantNote('افتح الإعدادات ← النسخ الاحتياطي. عم عبده لا ينشئ نسخة أو يستعيدها بمجرد السؤال حفاظًا على بيانات العمارة.')
    };
}

function assistantRecordingHowToKind(normalized) {
    const asksHow = /(?:^|\s)(?:ازاي|ازاى|إزاي|كيف)(?:\s|$)/.test(normalized);
    if (!asksHow) return '';
    const aboutExpense = /(?:مصروف|مصروفات|مصاريف)/.test(normalized);
    const asksEdit = /(?:اعدل|تعدل|اغير|اصحح|اصلح|امسح|احذف)/.test(normalized);
    if (asksEdit && aboutExpense) return 'expense_edit';
    const asksRecord = /(?:اسجل|اضيف|ادخل|اقيد|اكتب|احفظ|اسجلها)/.test(normalized);
    if (!asksRecord) return '';
    if (aboutExpense) return 'expense';
    if (/(?:تحصيل|تحصيلات|دفعه|دفعات|سداد|ايجار)/.test(normalized)) return 'income';
    return '';
}

function buildAssistantExpenseHowToAnswer() {
    return {
        id: 'help',
        title: 'إزاي تسجل مصروف؟',
        html: `${assistantList([
            'افتح «المصروفات» واضغط «تسجيل مصروف».',
            'اكتب وصف المصروف (مثال: صيانة أسانسير) والمبلغ بالجنيه.',
            'اختر الفئة: كهرباء، صيانة أسانسير، نظافة، أعمال سباكة وصنايعي، أو أخرى.',
            'اختر الصندوق اللي اتصرف منه: الخزنة الرئيسية أو صندوق التطوير أو صندوق الصيانة الطارئة.',
            'اختر شهر استحقاق المصروف للتقارير. الخزنة بتتأثر بتاريخ الحفظ (لحظة الصرف)، والشهر للتنظيم بس.',
            'لو المبلغ أكبر من رصيد الخزنة الرئيسية، التطبيق بيطلب تأكيد صريح ويسجل التأكيد في سجل التدقيق.',
            'راجع المعاينة واضغط حفظ، وبعدها بيظهر المصروف في سجل المصروفات والتقارير.'
        ])}${assistantNote('وتقدر تقولي مباشرة: «سجل كهرباء ٨٠٠» وأنا أجهز المعاينة، ومش بتتحفظ غير بعد تأكيدك.')}`
    };
}

function buildAssistantIncomeHowToAnswer() {
    return {
        id: 'help',
        title: 'إزاي تسجل تحصيل؟',
        html: `${assistantList([
            'افتح «التحصيلات» واضغط «تسجيل تحصيل».',
            'اختر الشقة اللي بتدفع.',
            'حدد غرض التحصيل (اشتراك، تسوية، أو بند إضافي) والشهور اللي الدفعة بتغطيها.',
            'اكتب المبلغ المدفوع الآن واختر طريقة الدفع.',
            'راجع المعاينة: هتشوف توزيع المبلغ على الشهور قبل الحفظ.',
            'اضغط حفظ، وبعدها الدفعة تظهر في سجل التحصيلات وإيصالات الشقة.'
        ])}${assistantNote('وتقدر تقولي مباشرة: «حصلت ٥٠٠ من شقة ٧» وأنا أجهز المعاينة، ومش بتتحفظ غير بعد تأكيدك.')}`
    };
}

function buildAssistantExpenseEditHowToAnswer() {
    return {
        id: 'help',
        title: 'إزاي تعدل أو تحذف مصروف؟',
        html: `${assistantList([
            'افتح «المصروفات» ودور على المصروف في السجل (تقدر تستخدم الفلاتر بالفئة أو الشهر).',
            'اضغط «تعديل» على سطر المصروف.',
            'عدّل الوصف أو المبلغ أو الفئة أو الصندوق أو شهر الاستحقاق.',
            'راجع المعاينة قبل الحفظ، وشوف أثر التعديل على رصيد الخزنة.',
            'اضغط حفظ. التعديل بيتسجل في سجل التدقيق باسم اللي عدّل والوقت.',
            'وللحذف: نفس القايمة فيها «حذف» على سطر المصروف، والحذف مش بينفذ غير بعد تأكيد صريح.'
        ])}${assistantNote('أو قولي: «عدّل مصروف الكهرباء لـ ٩٠٠» وأنا أجهز المعاينة، ومش بتتحفظ غير بعد تأكيدك.')}`
    };
}

function buildAssistantRecordingHowToAnswer(kind) {
    if (kind === 'income') return buildAssistantIncomeHowToAnswer();
    if (kind === 'expense_edit') return buildAssistantExpenseEditHowToAnswer();
    return buildAssistantExpenseHowToAnswer();
}

function buildAssistantKnowledgeAnswer() {
    const owner = assistantIsOwner();
    const title = owner ? 'إزاي تستخدم عم عبده؟' : 'مركز معرفة عم عبده';
    const items = owner ? [
        'اسألني عن حساب شقتك، إيصالاتك، المتأخرات، ميعاد الدفع وطرق الدفع المفعّلة.',
        'أقدر أعرض إعلانات المبنى وإشعاراتك ورقم المدير.',
        'بيانات الشقق الأخرى وأرصدة العمارة تخص الإدارة ومش متاحة في حساب المالك.',
        'إجاباتي قراءة فقط؛ لا أضيف ولا أعدّل ولا أحذف أي بيانات.'
    ] : [
        'اسألني بالعامية أو بالفصحى عن التحصيلات والمصروفات والمتأخرات والخزائن والتقارير.',
        'أقدر أشرح بيانات العمارة وأعرض آخر الحركات والإعفاءات والتخفيضات.',
        'الإجابات والتقارير قراءة فقط؛ لا يتغير السجل إلا من مسار تنفيذ واضح بعد تأكيد المدير.',
        'بيانات العمارة وإجراءاتها لا تظهر إلا للمستخدم ذي صلاحيات المدير.',
        'إجاباتي تُحسب محليًا من بيانات الجلسة ولا أرسل المحادثة أو بيانات العمارة لخدمة خارجية.',
        'صلاحيات المدير: الأسئلة والتقارير للقراءة فقط. أجهّز مسودة التحصيل أو المصروف أو بيانات الشقة/المستأجر والتعديل والحذف في معاينة؛ لا تُحفظ إلا بعد مراجعتك وضغط «تأكيد» داخل النموذج الرسمي أو كتابة «أكد التسجيل» في المحادثة. الحذف يتطلب تأكيدًا صريحًا ولا ينفذ إذا كانت البيانات غير محددة أو مرتبطة بسجل محمي.'
    ];
    return { id: 'knowledge', title, html: assistantList(items) + assistantNote(owner ? 'جرّب: «إيصالاتي» أو «آخر يوم للدفع كام؟».' : 'جرّب: «مين يقدر يشوف البيانات؟» أو «إزاي أستخدم التقارير؟».') };
}

function openAssistantReports(reportTab = 'landlord') {
    if (assistantIsOwner()) return false;
    if (!closeAssistantForNavigation()) return false;
    if (typeof switchTab === 'function') switchTab('reports');
    if (typeof switchReportTab === 'function') setTimeout(() => switchReportTab(reportTab), 0);
    return true;
}

function parseAssistantReportRequest(raw, now = appNow()) {
    if (assistantIsOwner()) return null;
    const normalized = normalizeAssistantArabic(raw);
    const period = resolveAssistantPeriodWithContext(raw, now);
    const residentMatch = resolveAssistantResident(raw);
    const hasExplicitPeriod = /(?:يناير|فبراير|مارس|ابريل|أبريل|مايو|يونيو|يوليو|اغسطس|أغسطس|سبتمبر|اكتوبر|أكتوبر|نوفمبر|ديسمبر|20\d{2}|الشهر الحالي|الشهر ده|الشهر الماضي|الشهر اللي فات|الشهر اللى فات|السنة اللي فاتت|الماضي)/.test(normalized);
    const requestsIncome = /(?:تحصيل|تحصيلات|ايراد|وارد)/.test(normalized);
    const requestsExpenses = /(?:مصروف|مصاريف|صرف)/.test(normalized);
    const requestsOtherReport = /(?:اعفاء|تخفيض|تسويه|خصم|متاخر|مديون|مستحق|كشف حساب|حساب مالك|كشف مالك)/.test(normalized);
    let tab = 'landlord';
    const requestsCashbox = /(?:خزنه|خزينه|صندوق)/.test(normalized);
    // The period report is the existing combined destination for collection and expenses.
    if (requestsCashbox && !requestsOtherReport) tab = 'cashflow';
    else if (requestsIncome && requestsExpenses && !requestsOtherReport) tab = 'period';
    else if (requestsExpenses) tab = 'expenses';
    else if (/(اعفاء|تخفيض|تسويه|خصم)/.test(normalized)) tab = 'adjustments';
    else if (/(متاخر|مديون|مستحق)/.test(normalized)) tab = 'arrears';
    else if (requestsIncome) tab = 'income';
    else if (/(كشف حساب|حساب مالك|كشف مالك)/.test(normalized)) tab = 'statement';
    else if (/(فتره|فترة|عدة شهور|مجموعة شهور)/.test(normalized)) tab = 'period';
    return {
        tab,
        month: hasExplicitPeriod && period?.type === 'month' ? period.label : '',
        residentId: residentMatch.matches.length === 1 ? residentMatch.matches[0].id : '',
        period,
        explicitReport: /(?:تقرير|كشف|اعمل|اطلع|طلع)/.test(normalized)
            && /(?:مالي|مالك|شهري|مصاريف|مصروف|صرف|تحصيل|ايراد|متاخر|مديون|مستحق|اعفاء|تخفيض|تسويه|فتره|فترة)/.test(normalized)
    };
}
function openAssistantReportsRequest(tab = 'landlord', month = '', residentId = '') {
    if (currentUserRole !== 'manager') return false;
    const targetTab = tab === 'income' ? 'landlord' : tab;
    const reportTabs = new Set(['landlord', 'period', 'cashflow', 'expenses', 'adjustments', 'statement', 'monthlyClose', 'arrears', 'audit']);
    if (!reportTabs.has(targetTab) || !openAssistantReports(targetTab)) return false;
    setTimeout(() => {
        const selectMonth = id => {
            const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
            if (!select || !Array.from(select.options).some(option => option.value === month)) return false;
            select.value = month;
            return true;
        };
        const selectRange = (fromId, toId) => {
            const from = /** @type {HTMLSelectElement | null} */ (document.getElementById(fromId));
            const to = /** @type {HTMLSelectElement | null} */ (document.getElementById(toId));
            if (!from || !to
                || !Array.from(from.options).some(option => option.value === month)
                || !Array.from(to.options).some(option => option.value === month)) return false;
            from.value = month;
            to.value = month;
            return true;
        };
        if (month && targetTab === 'landlord' && selectMonth('reportMonthSelect')) {
            if (typeof invalidateLandlordReportPreview === 'function') invalidateLandlordReportPreview();
        } else if (month && targetTab === 'period' && selectRange('periodReportFrom', 'periodReportTo')) {
            if (typeof onPeriodReportRangeChange === 'function') onPeriodReportRangeChange();
        } else if (month && targetTab === 'expenses' && selectRange('expensesReportFrom', 'expensesReportTo')) {
            if (typeof onExpensesReportRangeChange === 'function') onExpensesReportRangeChange();
        } else if (month && targetTab === 'adjustments' && selectRange('adjustmentsReportFrom', 'adjustmentsReportTo')) {
            if (typeof invalidateAdjustmentsReportPreview === 'function') invalidateAdjustmentsReportPreview();
        } else if (month && targetTab === 'arrears' && typeof monthLabelToKey === 'function') {
            const monthKey = monthLabelToKey(month);
            const from = /** @type {HTMLInputElement | null} */ (document.getElementById('arrearsFromMonth'));
            const to = /** @type {HTMLInputElement | null} */ (document.getElementById('arrearsToMonth'));
            if (monthKey && from && to) {
                if (typeof populateArrearsMonthSelects === 'function') populateArrearsMonthSelects();
                from.value = monthKey.slice(0, 7);
                to.value = monthKey.slice(0, 7);
                if (typeof renderArrearsReport === 'function') renderArrearsReport();
            }
        }
        if (residentId && targetTab === 'statement') {
            const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('statementResidentSelect'));
            if (select && Array.from(select.options).some(option => option.value === residentId)) {
                select.value = residentId;
                if (typeof invalidateResidentStatementPreview === 'function') invalidateResidentStatementPreview();
            }
        }
    }, 0);
    return true;
}
function assistantModalIsOpen() {
    const modal = document.getElementById('assistantModal');
    return Boolean(modal && !modal.classList.contains('hidden'));
}
function closeAssistantForNavigation() {
    if (!assistantModalIsOpen()) return true;
    if (typeof closeModal !== 'function') return false;
    closeModal('assistantModal');
    return !assistantModalIsOpen();
}
function buildAssistantReportsAnswer(request = null, now = appNow()) {
    const period = request?.period || resolveAssistantPeriod('');
    if (request && request.tab === 'expenses') {
        const answer = buildAssistantExpensesAnswer(period);
        answer.id = 'reports';
        answer.title = `تقرير المصروفات · ${period.label}`;
        answer.html += assistantNote('هذا ملخص من السجل المحلي؛ اكتب «أكبر المصروفات» لعرض البنود الأعلى قيمة.');
        return answer;
    }
    if (request && request.tab === 'adjustments') {
        const answer = buildAssistantAdjustmentsAnswer(period);
        answer.id = 'reports';
        answer.title = `تقرير الإعفاءات والتخفيضات · ${period.label}`;
        return answer;
    }
    if (request && request.tab === 'income') {
        const answer = buildAssistantIncomeAnswer(period);
        answer.id = 'reports';
        answer.title = `تقرير التحصيل · ${period.label}`;
        return answer;
    }
    if (request && request.tab === 'arrears') {
        const answer = buildAssistantArrearsAnswer(now);
        answer.id = 'reports';
        return answer;
    }
    if (request && request.tab === 'statement' && request.residentId) {
        const resident = (Array.isArray(state.residents) ? state.residents : []).find(item => item.id === request.residentId);
        if (resident) {
            const answer = buildAssistantResidentAnswer(resident, now, period);
            answer.id = 'reports';
            answer.title = `كشف حساب · ${assistantResidentName(resident)}${period?.type === 'month' ? ` · ${period.label}` : ''}`;
            return answer;
        }
    }
    if (request && request.tab === 'period') {
        const income = buildAssistantIncomeAnswer(period);
        const expenses = buildAssistantExpensesAnswer(period);
        return { id: 'reports', title: `تقرير الفترة · ${period.label}`, html: `<section>${income.html}</section><section>${expenses.html}</section><p class="assistant-note">البيانات معروضة من السجلات المحلية.</p>` };
    }
    if (request?.explicitReport) {
        const answer = buildAssistantExecutiveAnswer(period, now);
        answer.id = 'reports';
        answer.title = `تقرير مالي · ${period.label}`;
        return answer;
    }
    const title = 'التقارير المتاحة';
    const html = `${assistantList([
        'تقرير المالك الشهري والفترة: التحصيل والمصروفات مع الفلاتر.',
        'تقارير المصروفات والإعفاءات والتخفيضات.',
        'كشف حساب المالك والإقفال الشهري والمتأخرات.'
    ])}${assistantNote('اطلب التقرير بصيغة طبيعية، مثل «تقرير مصروفات نوفمبر» أو «كشف حساب سارة حسن»؛ هعرضلك النتيجة هنا من بيانات المبنى المحلية. ولو عايز تطبع أو تنزّل CSV افتح شاشة التقارير بكتابة «افتح شاشة التقارير».')}`;
    return { id: 'reports', title, html };
}

const ASSISTANT_HERO_SRC = 'icons/assistant-abbah-full.webp';

function assistantIsOwner() {
    return typeof currentUserRole !== 'undefined' && currentUserRole === 'owner';
}

/** Central write gate: only an authenticated manager may go past a preview. */
function assistantCanWrite() {
    return typeof currentUserRole !== 'undefined' && currentUserRole === 'manager' && !assistantIsOwner();
}

function assistantOwnerResident() {
    const residents = Array.isArray(state.residents) ? state.residents : [];
    if (!residents.length || !currentResidentId) return null;
    return residents.find(resident => resident.id === currentResidentId) || null;
}

// الألقاب بتتشال من الاسم قبل الكلام: «أ/ سمير محمد» و«أستاذ سمير» و«م. أحمد» يبقوا «سمير» و«أحمد».
const ASSISTANT_NAME_TITLE = /^\s*(?:أستاذة|استاذة|أستاذ|استاذ|مهندسة|مهندس|دكتورة|دكتور|حاجة|حاج|أ|ا|إ|م|د)\s*[\/\\.\-]?\s+/;

function assistantFirstName(rawName) {
    const cleaned = String(rawName || '').replace(/[«»"'()]/g, ' ').trim();
    const plain = cleaned.replace(ASSISTANT_NAME_TITLE, '').trim();
    return (plain.split(/\s+/)[0] || '').trim();
}

// How to call the user inside a sentence: the manager is «يا باشا», an owner is called by first
// name with no title, and an owner with no saved name is «يا حضرتك».
function assistantAddressRaw() {
    if (!assistantIsOwner()) return 'يا باشا';
    const first = assistantFirstName(assistantOwnerResident()?.name);
    return first ? `يا ${first}` : 'يا حضرتك';
}

function assistantGreetingAddressRaw() {
    return assistantAddressRaw();
}

function assistantAddress() {
    return assistantEscape(assistantAddressRaw());
}

function assistantCents(value) {
    return typeof toCents === 'function' ? toCents(value) : Math.round((Number(value) || 0) * 100);
}

function assistantDateLabel(value) {
    if (!value) return '';
    return typeof formatDate === 'function' ? String(formatDate(value) || '') : String(value);
}

// getSubscriptionDueDeadline() returns the first late day (due day + grace + 1), the same day
// the settings screen calls «يبدأ التأخير». The last day a resident can pay without being late
// is the day before it, and that is the day the manager and the owner must hear.
function assistantLastPayDay(monthLabel) {
    if (typeof getSubscriptionDueDeadline !== 'function') return null;
    const deadline = getSubscriptionDueDeadline(monthLabel);
    if (!deadline) return null;
    const last = new Date(deadline.getTime());
    last.setDate(last.getDate() - 1);
    return last;
}

// الشهر الجاري قبل ما تنتهي فترة السماح: الفلوس لسه على الشقق بس مش متأخرات.
// لو الشهر عدّى السماح بتبقى متأخرات وبتتحسب في مكانها، فبترجع صفر هنا.
function getAssistantCurrentMonthRemainder(now = appNow()) {
    const month = getAssistantNowLabel(now);
    const overdue = typeof isSubscriptionMonthOverdue === 'function' ? isSubscriptionMonthOverdue(month, now) : false;
    if (overdue || typeof getMonthOutstanding !== 'function') return { month, insideGrace: false, total: 0, residents: [] };
    const residents = [];
    (Array.isArray(state.residents) ? state.residents : []).forEach(resident => {
        const amount = Math.round(Number(getMonthOutstanding(resident, month) || 0) * 100) / 100;
        if (amount > 0) residents.push({ resident, amount });
    });
    return {
        month,
        insideGrace: true,
        total: residents.reduce((sum, item) => sum + Math.round(item.amount * 100), 0) / 100,
        residents
    };
}

function assistantDueRows(monthLabel, outstanding, now = appNow()) {
    if (typeof getSubscriptionDueDeadline !== 'function') return '';
    const deadline = getSubscriptionDueDeadline(monthLabel);
    if (!deadline) return '';
    const dueDay = Math.min(28, Math.max(1, Number(state.subscriptionDueDay) || 1));
    const graceDays = Math.min(31, Math.max(0, Number(state.subscriptionGraceDays) || 0));
    const late = Number(outstanding) > 0 && new Date(now || Date.now()).getTime() >= deadline.getTime();
    let html = assistantRow('ميعاد المستحق', `يوم ${assistantNumber(dueDay)} من كل شهر`);
    html += assistantRow('فترة السماح', `${assistantNumber(graceDays)} يوم`);
    const deadlineLabel = assistantDateLabel(assistantLastPayDay(monthLabel));
    if (deadlineLabel) html += assistantRow('آخر موعد للدفع', deadlineLabel, late ? 'bad' : '');
    return html;
}

function buildAssistantOwnerMissingAnswer() {
    return {
        id: 'owner_scope',
        title: 'مفيش شقة على حسابك',
        html: assistantNote('لسه مفيش شقة مرتبطة بحسابك. اطلب من مدير العمارة ربط الحساب، وبعدها أقدر أقولك حسابك وإيصالاتك وميعاد الدفع.')
    };
}

function buildAssistantOwnerBillAnswer(period, now = appNow()) {
    const resident = assistantOwnerResident();
    if (!resident) return buildAssistantOwnerMissingAnswer();
    const month = period && period.type === 'month' ? period.label : getAssistantNowLabel(now);
    const snapshot = getAssistantResidentSnapshot(resident, now, month);
    let html = '';
    html += assistantRow('شقتك', assistantApartmentLabel(resident));
    html += assistantRow('اشتراك الشهر', assistantMoney(snapshot.subscription));
    html += assistantRow('المدفوع في الشهر ده', assistantMoney(snapshot.paid), snapshot.paid > 0 ? 'good' : '');
    if (snapshot.adjusted > 0) html += assistantRow('إعفاء / تخفيض', assistantMoney(snapshot.adjusted), 'warn');
    html += assistantRow('المتبقي عليك', assistantMoney(snapshot.outstanding), snapshot.outstanding > 0 ? 'bad' : 'good');
    html += assistantRow('متأخرات على شقتك', assistantMoney(snapshot.debt.totalDebt), snapshot.debt.totalDebt > 0 ? 'bad' : 'good');
    html += assistantDueRows(month, snapshot.outstanding, now);
    if (snapshot.lastPayment) {
        const dateLabel = assistantDateLabel(snapshot.lastPayment.date);
        html += assistantRow('آخر دفعة', `${assistantMoney(snapshot.lastPayment.amount)}${dateLabel ? ` · ${dateLabel}` : ''}`);
    }
    // رقم «المتبقي» صفر مش معناه «دفعت»: شهر اشتراكه صفر أو شقة معلّقة مفيش عليهم مستحق.
    const zeroDueNote = snapshot.outstanding <= 0 && typeof getZeroDueMonthNote === 'function'
        ? getZeroDueMonthNote(resident, month) : '';
    if (zeroDueNote) html += assistantRow('حالة الشهر', zeroDueNote);
    html += snapshot.outstanding <= 0 && snapshot.debt.totalDebt <= 0
        ? assistantNote(zeroDueNote ? `${zeroDueNote} — مفيش حاجة عليك دلوقتي.` : 'حسابك تمام — مفيش حاجة عليك دلوقتي.')
        : assistantNote('الأرقام دي من سجل العمارة لشقتك أنت؛ لو دفعة مش ظاهرة كلم مدير العمارة.');
    return { id: 'my_bill', title: `حسابك · ${displayMonth(month)}`, html };
}

function buildAssistantOwnerReceiptsAnswer(period, now = appNow()) {
    const resident = assistantOwnerResident();
    if (!resident) return buildAssistantOwnerMissingAnswer();
    const allowed = period && period.type !== 'all' && Array.isArray(period.months) ? new Set(period.months) : null;
    const payments = (Array.isArray(state.income) ? state.income : [])
        .filter(payment => payment.residentId === resident.id)
        .filter(payment => !allowed || allowed.has(String(payment.month || '')))
        .slice()
        .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
    const title = `إيصالاتك · ${allowed ? period.label : 'كل الفترات'}`;
    if (!payments.length) return { id: 'my_receipts', title, html: assistantNote('مفيش دفعات مسجلة على شقتك في الفترة دي.') };
    const totalCents = payments.reduce((sum, payment) => sum + assistantCents(payment.amount), 0);
    let html = assistantRow('عدد الإيصالات', assistantNumber(payments.length));
    html += assistantRow('إجمالي اللي دفعته', assistantMoney(totalCents / 100), 'good');
    html += assistantList(payments.slice(0, 6).map(payment => {
        const dateLabel = assistantDateLabel(payment.date);
        const method = typeof getIncomePaymentMethodLabel === 'function'
            ? getIncomePaymentMethodLabel(payment.paymentMethod)
            : 'نقدًا';
        return `${assistantEscape(payment.month || '')}${dateLabel ? ` · ${assistantEscape(dateLabel)}` : ''} — <strong>${assistantEscape(assistantMoney(payment.amount))}</strong> · ${assistantEscape(method)}`;
    }));
    if (payments.length > 6) html += assistantNote(`وفي ${assistantNumber(payments.length - 6)} إيصالات أقدم؛ كاملها في بوابة المالك.`);
    html += assistantNote('كل دفعة ليها إيصال في بوابة المالك، ولو ناقصك نسخة اطلبها من المدير.');
    return { id: 'my_receipts', title, html };
}

const ASSISTANT_LAST_PAYMENT_PATTERN = /(?:^|\s)اخر (?:دفعه|ايصال)(?:\s+(?:دفعتها|دفعتو|دفعته|عملتها|ليا|لي|بتاعتي|بتاعتى|عندي|اتسجلت))?\s*[؟?!.]*\s*$/;

function buildAssistantOwnerLastPaymentAnswer() {
    const resident = assistantOwnerResident();
    if (!resident) return buildAssistantOwnerMissingAnswer();
    const last = (Array.isArray(state.income) ? state.income : [])
        .filter(payment => payment.residentId === resident.id)
        .slice()
        .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())[0];
    const title = 'آخر دفعة دفعتها';
    if (!last) return { id: 'my_receipts', title, html: assistantNote('مفيش دفعات مسجلة على شقتك لحد دلوقتي.') };
    const method = typeof getIncomePaymentMethodLabel === 'function' ? getIncomePaymentMethodLabel(last.paymentMethod) : 'نقدًا';
    const dateLabel = assistantDateLabel(last.date);
    let html = assistantRow('المبلغ', assistantMoney(last.amount), 'good');
    if (dateLabel) html += assistantRow('التاريخ', dateLabel);
    if (last.month) html += assistantRow('عن شهر', displayMonth(String(last.month)));
    html += assistantRow('طريقة الدفع', method);
    html += assistantNote('الإيصال بتاعها موجود في بوابة المالك، وكل دفعاتك تقدر تسأل عنها بـ «إيصالاتي».');
    return { id: 'my_receipts', title, html };
}

function buildAssistantOwnerDueAnswer(now = appNow()) {
    const resident = assistantOwnerResident();
    if (!resident) return buildAssistantOwnerMissingAnswer();
    const month = getAssistantNowLabel(now);
    const snapshot = getAssistantResidentSnapshot(resident, now, month);
    let html = assistantDueRows(month, snapshot.outstanding, now);
    const overdueNow = typeof isSubscriptionMonthOverdue === 'function' ? isSubscriptionMonthOverdue(month, now) : false;
    const status = snapshot.outstanding <= 0
        ? 'مفيش عليك حاجة في الشهر ده'
        : overdueNow ? 'الموعد عدّى. ادفع أو كلّم المدير' : 'لسه في وقت، المتبقي ' + assistantMoney(snapshot.outstanding);
    html += assistantRow('الحالة', status, snapshot.outstanding > 0 && overdueNow ? 'bad' : snapshot.outstanding > 0 ? 'warn' : 'good');
    if (snapshot.debt.totalDebt > 0) {
        html += assistantRow('متأخرات سابقة', assistantMoney(snapshot.debt.totalDebt), 'bad');
        html += assistantNote(`عليك ${assistantMonthsCount(snapshot.debt.count)} متأخر، والمدير يقدر يوضحلك التسويات المتاحة.`);
    }
    return { id: 'my_due_date', title: `ميعاد الدفع · ${displayMonth(month)}`, html };
}

function buildAssistantOwnerPaymentMethodsAnswer() {
    const settings = typeof normalizePaymentSettings === 'function'
        ? normalizePaymentSettings(state.paymentSettings)
        : (state.paymentSettings || {});
    const labels = typeof INCOME_PAYMENT_METHOD_LABELS !== 'undefined' ? INCOME_PAYMENT_METHOD_LABELS : {};
    const rows = Object.keys(labels)
        .filter(method => settings[method]?.enabled)
        .map(method => {
            const detail = settings[method] || {};
            const parts = [];
            if (method === 'wallet') {
                if (detail.provider) parts.push(`الشركة: ${detail.provider}`);
                if (detail.accountName) parts.push(`صاحب المحفظة: ${detail.accountName}`);
            } else if (method === 'instapay') {
                if (detail.accountName) parts.push(`صاحب الحساب: ${detail.accountName}`);
                if (detail.address) parts.push(`عنوان الدفع: ${detail.address}`);
            } else if (method === 'bank_transfer') {
                if (detail.bankName) parts.push(`البنك: ${detail.bankName}`);
                if (detail.accountName) parts.push(`صاحب الحساب: ${detail.accountName}`);
            } else {
                parts.push('تسليم نقدي لمدير العمارة.');
            }
            return `<strong>${assistantEscape(labels[method])}</strong>${parts.length ? ` — ${assistantEscape(parts.join(' · '))}` : ''}`;
        });
    const html = rows.length
        ? assistantList(rows) + assistantNote('البيانات دي زي ما المدير مسجلها في إعدادات الدفع، والدفع نفسه بيتسجل عند المدير.')
        : assistantNote('مفيش طرق دفع مفعّلة حاليًا؛ الدفع نقدًا لمدير العمارة.');
    return { id: 'payment_methods', title: 'طرق الدفع المتاحة', html };
}

function buildAssistantOwnerNotificationsAnswer() {
    const notifications = (Array.isArray(state.ownerNotifications) ? state.ownerNotifications : [])
        .slice()
        .sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    const unread = notifications.filter(notification => !notification.readAt).length;
    let html = assistantRow('إشعاراتك', assistantNumber(notifications.length));
    html += assistantRow('غير المقروء', assistantNumber(unread), unread > 0 ? 'warn' : 'good');
    html += notifications.length
        ? assistantList(notifications.slice(0, 5).map(notification => {
            const dateLabel = assistantDateLabel(notification.createdAt);
            return `${assistantEscape(notification.title || 'إشعار')}${dateLabel ? ` · ${assistantEscape(dateLabel)}` : ''}${notification.readAt ? '' : ' · <strong>جديد</strong>'}`;
        }))
        : assistantNote('مفيش إشعارات على حسابك حاليًا.');
    if (unread > 0) html += assistantNote('افتح الإشعار من بوابة المالك وحدده كمقروء.');
    return { id: 'my_notifications', title: 'إشعارات حسابك', html };
}

function buildAssistantNoticesAnswer() {
    const notices = (Array.isArray(state.notices) ? state.notices : [])
        .slice()
        .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
    let html = '';
    if (notices.length) {
        html += assistantList(notices.slice(0, 3).map(notice => {
            const dateLabel = assistantDateLabel(notice.date);
            return `${assistantEscape(String(notice.text || '').slice(0, 140))}${dateLabel ? ` — <em>${assistantEscape(dateLabel)}</em>` : ''}`;
        }));
        if (notices.length > 3) html += assistantNote(`و${assistantNumber(notices.length - 3)} إعلان أقدم موجود في بوابة المالك.`);
    } else {
        html += assistantNote('مفيش إعلانات منشورة حاليًا.');
    }
    return { id: 'notices', title: 'إعلانات المبنى', html };
}

/** اسم المدير المخزَّن بدون الاسمين الافتراضيين («مدير النظام» / «مدير العمارة»): فاضي لو ما فيش اسم حقيقي. */
function assistantManagerName() {
    const name = String(state.managerName || '').trim();
    if (typeof storableManagerName === 'function') return storableManagerName(name);
    return name === 'مدير النظام' || name === 'مدير العمارة' ? '' : name;
}

function buildAssistantManagerContactAnswer() {
    const name = assistantManagerName();
    const phone = String(state.managerPhone || '').trim();
    let html = '';
    html += assistantRow('مدير العمارة', name || 'غير مسجل');
    html += assistantRow('رقم التواصل', phone || 'غير مسجل');
    if (phone) {
        html += `<p class="assistant-note">تقدر تتصل بالمدير مباشرة: <a href="tel:${assistantEscape(phone.replace(/[^\d+]/g, ''))}" class="assistant-link">${assistantEscape(phone)}</a></p>`;
    }
    html += assistantNote('أي تعديل في الاشتراك أو تسوية أو إيصال بيتسجل عن طريق مدير العمارة.');
    return { id: 'contact', title: 'تواصل مع المدير', html };
}

function buildAssistantOwnerApartmentAnswer(now = appNow()) {
    const resident = assistantOwnerResident();
    if (!resident) return buildAssistantOwnerMissingAnswer();
    const month = getAssistantNowLabel(now);
    const snapshot = getAssistantResidentSnapshot(resident, now, month);
    let html = '';
    html += assistantRow('شقتك', assistantApartmentLabel(resident));
    if (state.buildingName) html += assistantRow('العمارة', String(state.buildingName));
    if (resident.floor) html += assistantRow('الدور', String(resident.floor));
    html += assistantRow('اشتراك الشهر الحالي', assistantMoney(snapshot.subscription));
    html += assistantRow('المتبقي ' + month, assistantMoney(snapshot.outstanding), snapshot.outstanding > 0 ? 'bad' : 'good');
    html += assistantRow('متأخرات على شقتك', assistantMoney(snapshot.debt.totalDebt), snapshot.debt.totalDebt > 0 ? 'bad' : 'good');
    html += assistantNote('بيانات الشقق التانية وسجلات العمارة مش متاحة في حسابك.');
    return { id: 'my_apartment', title: 'بيانات شقتك', html };
}

function buildAssistantOwnerAdjustmentsAnswer(period, now = appNow()) {
    const resident = assistantOwnerResident();
    if (!resident) return buildAssistantOwnerMissingAnswer();
    const allowed = new Set(period && Array.isArray(period.months) ? period.months : []);
    const rows = (Array.isArray(state.adjustments) ? state.adjustments : []).filter(adjustment => {
        if (adjustment.residentId !== resident.id) return false;
        const key = String(adjustment.effectiveMonth || '');
        if (!/^\d{4}-\d{2}-01$/.test(key)) return false;
        const label = typeof monthKeyToLabel === 'function'
            ? monthKeyToLabel(key)
            : `${getAssistantMonthNames()[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`;
        return allowed.has(label);
    });
    const kindLabel = kind => typeof getAdjustmentKindLabel === 'function'
        ? getAdjustmentKindLabel(kind)
        : ({ waiver: 'إعفاء', discount: 'تخفيض', settlement: 'تسوية', prior_balance: 'تسوية رصيد سابق' }[kind] || 'تسوية');
    let cents = 0;
    let settlementCents = 0;
    rows.forEach(adjustment => {
        const amountCents = assistantCents(adjustment.amount);
        if (amountCents <= 0) return;
        cents += amountCents;
        if (adjustment.kind === 'settlement') settlementCents += amountCents;
    });
    const waivedCents = cents - settlementCents;
    let html = '';
    html += assistantRow('إجمالي الإعفاءات والتخفيضات', assistantMoney(waivedCents / 100), waivedCents > 0 ? 'warn' : '');
    if (settlementCents > 0) html += assistantRow('اتفاقيات التسوية', assistantMoney(settlementCents / 100));
    html += assistantRow('عدد البنود', assistantNumber(rows.length));
    html += rows.length
        ? assistantList(rows.slice().sort((a, b) => String(b.effectiveMonth).localeCompare(String(a.effectiveMonth))).slice(0, 6).map(adjustment => {
            const month = typeof monthKeyToLabel === 'function' ? monthKeyToLabel(adjustment.effectiveMonth) : String(adjustment.effectiveMonth).slice(0, 7);
            return `${assistantEscape(kindLabel(adjustment.kind))} ${assistantEscape(assistantMoney(adjustment.amount))} · ${assistantEscape(displayMonth(month))}`;
        }))
        : assistantNote('مفيش إعفاءات أو تخفيضات مسجلة على شقتك في الفترة دي.');
    html += assistantNote('الإعفاء والتخفيض بيخصموا من المستحق ومش بيتحسبوا دفعات نقدية. التسوية اتفاق سداد مش إعفاء.');
    return { id: 'my_adjustments', title: `إعفاءات شقتك · ${period ? period.label : ''}`.trim(), html };
}

function buildAssistantOwnerHelpAnswer() {
    const html = `${assistantList([
        'حسابك في أي شهر: الاشتراك، المدفوع، المتبقي والمتأخرات.',
        'إيصالاتك: كل دفعة بتاريخها وطريقة الدفع.',
        'ميعاد الدفع: يوم الاستحقاق، فترة السماح وآخر موعد.',
        'طرق الدفع المفعّلة في العمارة.',
        'إشعاراتك وإعلانات المبنى.',
        'إعفاءات وتخفيضات شقتك، ورقم مدير العمارة.'
    ])}${assistantNote('اكتب بالعامية أو بالفصحى. مثال: «عليّا كام في نوفمبر؟»، «إيصالاتي»، «آخر يوم للدفع كام؟».')}`;
    return { id: 'help', title: 'أنا أقدر أساعدك في إيه؟', html };
}

function buildAssistantOwnerScopeAnswer() {
    const html = `${assistantNote('الحسابات دي تخص إدارة العمارة ومش بتظهر في حسابك. اللي أقدر أقوله لك:')}${assistantList([
        'حسابك في أي شهر والمتأخرات على شقتك.',
        'إيصالاتك، إعفاءات شقتك وطرق الدفع المفعّلة.',
        'ميعاد الدفع وآخر موعد.',
        'إعلانات المبنى، إشعاراتك ورقم المدير.'
    ])}`;
    return { id: 'owner_scope', title: 'ده يخص الإدارة', html };
}

function detectOwnerAssistantIntent(normalized) {
    const smallTalk = detectAssistantSmallTalk(normalized);
    if (smallTalk) return smallTalk;
    if (/(السلام عليكم|سلام|صباح|مساء|ازيك|عامل ايه|اهلا|هاي)/.test(normalized)) return 'greeting';
    if (/(شكرا|تسلم|مشكور|ربنا يكرمك)/.test(normalized)) return 'thanks';
    if (/(خصوصيه|بياناتي|البيانات بتتخزن|بتتخزن فين|مين يقدر يشوف|امان|امن|صلاحيات|قراءة فقط|ازاي استخدم|ازاي اسجل|ازاي اطبع|ازاي اصدر)/.test(normalized)) return 'knowledge';
    if (/(مساعده|ساعدني|بتعرف تعمل|تقدر تعمل|اوامر|خيارات|استخدمك|بتعرف ايه)/.test(normalized)) return 'help';
    // First-person questions about the owner's own account are never about someone else.
    if (/(?:^|\s)(?:هل )?انا (?:متاخر|مديون)|(?:^|\s)(?:عليا|علياء) متاخرات|(?:الشهر ده|الشهر دا|الشهر الحالي).*دفعت|دفعت.*(?:الشهر ده|الشهر دا|الشهر الحالي)/.test(normalized)) return 'my_bill';
    // "آخر دفعة دفعتها" is the owner's own last receipt, not a third-person question.
    if (ASSISTANT_LAST_PAYMENT_PATTERN.test(normalized)) return 'my_receipts';
    if (/(مين عليه|مين عليها|مين عليهم|على مين|علي مين)/.test(normalized)) return 'owner_scope';
    if (/(?:حساب|ايصالات|ايصال|دفعات|مدفوعات|متاخرات)\s+[ء-ي]{2,}(?:\s+[ء-ي]{2,})?(?:\s+(?:كام|عليه|عليها|دفع|دفعت|متاخر|مديون))?/.test(normalized)) return 'owner_scope';
    if (/^(?:[ء-ي]{2,}\s+){1,2}(?:عليه|عليها|دفع|دفعت|متاخر|مديون)/.test(normalized)) return 'owner_scope';
    if (/(ملخص تنفيذي|ملخص الاداره|ملخص العماره|(?:تغير|اتغير)(?: بشكل)? غير طبيعي|تغيير كبير|فرق كبير|تحصيل|مصروف|مصاريف|صرف|خزنه|صندوق|سيوله|صافي|اجمالي|كل الشقق|السكان|سكان العماره|الشقق التاني|تقرير|تقارير|طابق العماره|طوابق العماره|ادوار العماره|احصائيات|لوحة تحكم|اعدادات|إعدادات|(?:ال)?نسخه (?:ال)?احتياطيه|(?:ال)?نسخه (?:ال)?احتياطية|باك اب|سجل التدقيق|سجل العمليات|المستاجرين|المستأجرين|سعر الاشتراك|ورقة الاسعار)/.test(normalized)) return 'owner_scope';
    if (/(استحقاق|اخر يوم|مهله|موعد الدفع|ميعاد الدفع|ميعاد السداد|ميعاد الاستحقاق|اخر ميعاد|اخر موعد|امتى اخر|امتى ادفع|يوم كام ادفع|قبل ما اتاخر|متاخر عن ميعاد)/.test(normalized)) return 'my_due_date';
    if (/(طرق الدفع|وسائل الدفع|ادفع باي|ادفع ازاي|ازاي ادفع|تحويل بنكي|انستاباي|انستا باي|محفزه|فيزا|بطاقه)/.test(normalized)) return 'payment_methods';
    if (/(ايصال|دفعاتي|مدفوعات|حركاتي|دفعت|استلمت)/.test(normalized)) return 'my_receipts';
    if (/(اشعار|تنبيه|الرسائل اللي وصلت)/.test(normalized)) return 'my_notifications';
    if (/(اعلان|اعلانات|لوحة|اخبار العماره|فيه جديد)/.test(normalized)) return 'notices';
    if (/(اعفاء|تخفيض|تسويه|خصم)/.test(normalized)) return 'my_adjustments';
    if (/(مدير|رقم|تليفون|موبايل|اكلم|اتصل|شكوى|شكاوي)/.test(normalized)) return 'contact';
    if (/(شقتي|وحدتي|بيانات حسابي|عمارتنا|مبنيانا)/.test(normalized)) return 'my_apartment';
    if (/(حسابي|عليا|علياء|مستحق|متبقي|كام الشهر|ادفع كام|ادفع قد ايه|الفاتوره|فاتوره|فاتورتي|فواتير|فواتيري|اشتراك|متاخر|مديون|مش دفع|غير مدفوع|ملخص|وضع|احوال|نظره)/.test(normalized)) return 'my_bill';
    return 'unknown';
}

function selectOwnerAssistantAnswer(intent, period, now, rawText = '') {
    switch (intent) {
        case 'greeting':
            return { id: 'greeting', title: assistantGreetingTitle(rawText, now), html: buildAssistantOwnerGreetingHtml(now) };
        case 'thanks':
            return { id: 'thanks', title: 'العفو', html: `<p class="assistant-hello">تحت أمرك ${assistantAddress()}. لو محتاج رقم من حسابك أو ميعاد الدفع، اسألني.</p>` };
        case 'bye':
        case 'ack':
        case 'who_are_you':
        case 'howru':
        case 'praise':
        case 'sorry':
        case 'wait':
        case 'laugh':
        case 'complaint':
            return buildAssistantSmallTalkAnswer(intent);
        case 'help':
            return buildAssistantOwnerHelpAnswer();
        case 'knowledge':
            return buildAssistantKnowledgeAnswer();
        case 'my_bill':
            return buildAssistantOwnerBillAnswer(period, now);
        case 'my_receipts':
            if (ASSISTANT_LAST_PAYMENT_PATTERN.test(normalizeAssistantArabic(rawText))) return buildAssistantOwnerLastPaymentAnswer();
            return buildAssistantOwnerReceiptsAnswer(period, now);
        case 'my_due_date':
            return buildAssistantOwnerDueAnswer(now);
        case 'payment_methods':
            return buildAssistantOwnerPaymentMethodsAnswer();
        case 'my_notifications':
            return buildAssistantOwnerNotificationsAnswer();
        case 'notices':
            return buildAssistantNoticesAnswer();
        case 'my_adjustments':
            return buildAssistantOwnerAdjustmentsAnswer(period, now);
        case 'contact':
            return buildAssistantManagerContactAnswer();
        case 'my_apartment':
            return buildAssistantOwnerApartmentAnswer(now);
        case 'owner_scope':
            return buildAssistantOwnerScopeAnswer();
        default:
            return buildAssistantNotUnderstoodAnswer(rawText, 'owner');
    }
}

function assistantOwnerRequestsForeignUnit(normalized) {
    const owner = assistantOwnerResident();
    const ownerApartment = normalizeAssistantArabic(owner?.apartmentNumber || '').match(/[0-9]+/)?.[0] || null;
    const requestedApartments = Array.from(normalized.matchAll(/(?:شقه|وحده)\s*(?:رقم\s*)?([0-9]{1,4})/g), match => match[1]);
    if (requestedApartments.some(apartment => !ownerApartment || apartment !== ownerApartment)) return true;

    const ownerId = owner?.id || null;
    const residents = Array.isArray(state.residents) ? state.residents : [];
    return residents.some(resident => {
        if (!resident || resident.id === ownerId) return false;
        const name = normalizeAssistantArabic(resident.name || '').trim();
        return name.length >= 4 && normalized.includes(name);
    });
}

function buildAssistantForeignUnitAnswer() {
    return {
        id: 'owner_scope',
        title: 'بيانات شقتك فقط',
        html: assistantNote('ما أقدرش أراجع بيانات شقة غير المرتبطة بحسابك. اسألني عن شقتك المسجلة أو تواصل مع مدير العمارة.')
    };
}

function buildAssistantPendingSaveAnswer() {
    return {
        id: 'pending-save',
        title: 'الحفظ لم يكتمل بعد',
        html: assistantNote('في عملية حفظ جارية؛ مش هعرض أرقامًا قبل تأكيد حفظها. جرّب سؤالك مرة تانية بعد ما العملية تخلص.')
    };
}

function assistantDataSavePending() {
    return typeof hasPendingStateSave === 'function' && hasPendingStateSave();
}

function assistantIsConfirmation(text) {
    return ASSISTANT_CONFIRM_WORDS.test(normalizeAssistantArabic(text));
}

function assistantIsCancellation(text) {
    return ASSISTANT_CANCEL_WORDS.test(normalizeAssistantArabic(text));
}

function assistantIsNoticePublishRequest(text) {
    return /^(?:انشر|نشر|اكد نشر|اكد الاعلان|اعتمد الاعلان)(?: الاعلان)?$/.test(normalizeAssistantArabic(text));
}

function answerOwnerAssistantQuery(text, now = appNow()) {
    const plan = buildAssistantQueryPlan(text, now);
    // الرفض مش إجابة: سؤال عن شقة تانية، أو طلب خارج صلاحية المالك، أو سؤال مش مفهوم —
    // كل دول مايحركوش الشهر المتذكّر. قبل كده كانوا بيثبتوا الشهر، فالسؤال اللي بعدهم
    // كان بيترد على شهر غلط من غير ما حد يطلب.
    if (plan.scopeReason === 'foreign-unit') {
        return withAssistantAnswerMeta(buildAssistantForeignUnitAnswer(), plan.period, null, '');
    }
    const answer = selectOwnerAssistantAnswer(plan.intentIds[0], plan.period, now, text);
    const remember = !plan.scopeViolation && answer.id !== 'unknown' && answer.id !== 'owner_scope';
    return withAssistantAnswerMeta(answer, plan.period, null, remember ? text : '');
}

function assistantHeroHtml() {
    return `<img class="assistant-hero" src="${ASSISTANT_HERO_SRC}" alt="" width="74" height="74" decoding="async">`;
}

function buildAssistantFullGreetingHtml(now = appNow()) {
    if (assistantDataSavePending()) return buildAssistantPendingSaveAnswer().html;
    if (assistantIsOwner()) return buildAssistantOwnerGreetingHtml(now);
    const month = getAssistantNowLabel(now);
    const residents = Array.isArray(state.residents) ? state.residents : [];
    const hello = `${assistantEscape(assistantTimeGreetingLine(now))}، أنا <strong>${assistantEscape(ASSISTANT_NAME)}</strong> بواب العمارة ومساعدك المحلي، تحت أمرك.`;
    if (!residents.length) {
        return `${assistantHeroHtml()}<p class="assistant-hello">${hello}</p>
            <p class="assistant-note">لسه مفيش شقق مسجلة. أضف الشقق والاشتراكات، وبعدها أقدر أقولك تحصيل الشهر والمتأخرات وأرصدة الخزائن.</p>`;
    }
    const summary = getAssistantMonthSummary({ type: 'month', label: month, months: [month] }, now);
    const arrears = getAssistantArrearsSnapshot(now);
    let html = `${assistantHeroHtml()}<p class="assistant-hello">${hello}</p>`;
    html += assistantRow('احنا في شهر', month);
    html += assistantRow('تحصيل الشهر', assistantMoney(summary.income.total));
    html += assistantRow('غير محصل الشهر', assistantMoney(summary.outstandingTotal), summary.outstandingTotal > 0 ? 'warn' : 'good');
    html += assistantRow('إجمالي المتأخرات', assistantMoney(arrears.totalDebt), arrears.totalDebt > 0 ? 'bad' : 'good');
    html += assistantNote('اكتب اللي عايزه زي ما بتتكلم، مثلًا «قيد مصروف كهرباء ٣٠٠ جنيه» أو «تقرير التحصيل لشهر نوفمبر».');
    return html;
}


// The self-introduction (portrait, «أنا عم عبده البواب…», how to talk to him) is shown once per device and
// person. Later empty chats open with a short greeting and the month's numbers, without repeating it.
const ASSISTANT_INTRO_STORAGE_PREFIX = 'manzil-assistant-intro-seen';
function assistantIntroKey() {
    const building = typeof activeBuildingId === 'string' && activeBuildingId ? activeBuildingId : 'local';
    return `${ASSISTANT_INTRO_STORAGE_PREFIX}:${building}:${assistantIdentityKey()}`;
}
// The flag is a device preference (ui-prefs.js), not chat content: the assistant itself only ever uses sessionStorage.
function assistantIntroSeen() {
    if (typeof readUiPrefs !== 'function') return false;
    const seen = readUiPrefs().assistantIntroSeen;
    return Boolean(seen && typeof seen === 'object' && seen[assistantIntroKey()] === true);
}
function assistantIntroPatch(value) {
    const current = typeof readUiPrefs === 'function' ? readUiPrefs().assistantIntroSeen : null;
    const seen = current && typeof current === 'object' ? { ...current } : {};
    if (value) seen[assistantIntroKey()] = true;
    else delete seen[assistantIntroKey()];
    return { assistantIntroSeen: seen };
}
function assistantMarkIntroSeen() {
    if (typeof writeUiPrefs === 'function') writeUiPrefs(assistantIntroPatch(true));
}
function resetAssistantIntro() {
    if (typeof writeUiPrefs === 'function') writeUiPrefs(assistantIntroPatch(false));
}

// مقدمة عم عبده: بتظهر أول مرة بس لكل شخص على الجهاز، ومكتوب فيها إنها مش هتتكرر.
// المحتوى هنا هو نفسه اللي في صفحة «عم عبده» جوه الإعدادات (وفي تست بيتأكد إن الاتنين متطابقين).
const ASSISTANT_INTRO_CAPABILITIES_MANAGER = [
    { icon: 'fa-hand-holding-dollar', title: 'التحصيلات', example: '«مين دفع النهاردة؟» أو «تحصيل الشهر كام؟»' },
    { icon: 'fa-hourglass-half', title: 'المتأخرات', example: '«مين متأخر وكام عليه؟»' },
    { icon: 'fa-money-bill-wave', title: 'المصروفات والخزنة', example: '«قيد مصروف كهرباء ٣٠٠ جنيه» أو «رصيد الخزنة كام؟»' },
    { icon: 'fa-location-dot', title: 'الأماكن والجو', example: '«فين أقرب صيدلية؟» أو «الجو بكره؟»' }
];
const ASSISTANT_INTRO_CAPABILITIES_OWNER = [
    { icon: 'fa-file-invoice-dollar', title: 'فاتورتك', example: '«عليّا كام الشهر ده؟»' },
    { icon: 'fa-receipt', title: 'إيصالاتك', example: '«وريني إيصالاتي»' },
    { icon: 'fa-calendar-check', title: 'ميعاد الدفع', example: '«امتى آخر ميعاد؟»' },
    { icon: 'fa-location-dot', title: 'الأماكن والجو', example: '«فين أقرب صيدلية؟»' }
];

function buildAssistantIntroCapabilitiesHtml(owner) {
    const items = owner ? ASSISTANT_INTRO_CAPABILITIES_OWNER : ASSISTANT_INTRO_CAPABILITIES_MANAGER;
    const rows = items.map(item => `<li><span><b>${assistantEscape(item.title)}</b> ${assistantEscape(item.example)}</span></li>`).join('');
    return `<div class="assistant-intro"><p class="assistant-intro-title">أنا أقدر أساعدك في:</p><ol class="assistant-intro-list">${rows}</ol></div>`;
}

function buildAssistantIntroNoticeHtml(owner) {
    const where = owner ? '' : ' — هتلاقيه بعد كده في الإعدادات ← عم عبده';
    const button = owner
        ? ''
        : '<button type="button" class="assistant-action-confirm assistant-intro-settings" data-on="click" data-action="openAbdoSettingsFromAssistant">افتح صفحة عم عبده في الإعدادات</button>';
    return `<p class="assistant-intro-once" role="note"><i class="fa-solid fa-circle-info" aria-hidden="true"></i><span>التعريف ده ظاهر <b>أول مرة بس</b> ومش هيتكرر${assistantEscape(where)}.</span></p>${button}`;
}

function buildAssistantGreetingHtml(now = appNow()) {
    const full = buildAssistantFullGreetingHtml(now);
    if (assistantDataSavePending()) return full;
    if (!assistantIntroSeen()) {
        assistantMarkIntroSeen();
        // أول فتحة: التعريف + اللي بيعمله بنظام مرقّم + تنبيه إنه مش هيتكرر.
        const owner = assistantIsOwner();
        return full + buildAssistantIntroCapabilitiesHtml(owner) + buildAssistantIntroNoticeHtml(owner);
    }
    return full
        .replace(/<img class="assistant-hero"[^>]*>/, '')
        .replace(/<p class="assistant-hello">[\s\S]*?<\/p>/, `<p class="assistant-hello">${assistantEscape(assistantTimeGreetingLine(now))}، تحت أمرك.</p>`)
        .replace(/<p class="assistant-note">اكتب اللي عايزه[\s\S]*?<\/p>/, '');
}

function buildAssistantOwnerGreetingHtml(now = appNow()) {
    if (assistantDataSavePending()) return buildAssistantPendingSaveAnswer().html;
    const resident = assistantOwnerResident();
    const hello = `${assistantEscape(assistantTimeGreetingLine(now))}، أنا <strong>${assistantEscape(ASSISTANT_NAME)}</strong> بواب العمارة.`;
    if (!resident) {
        return `${assistantHeroHtml()}<p class="assistant-hello">${hello}</p>${buildAssistantOwnerMissingAnswer().html}`;
    }
    const month = getAssistantNowLabel(now);
    const snapshot = getAssistantResidentSnapshot(resident, now, month);
    let html = `${assistantHeroHtml()}<p class="assistant-hello">${hello}</p>`;
    html += assistantRow('شقتك', assistantApartmentLabel(resident));
    html += assistantRow('اشتراك ' + month, assistantMoney(snapshot.subscription));
    html += assistantRow('المتبقي ' + month, assistantMoney(snapshot.outstanding), snapshot.outstanding > 0 ? 'warn' : 'good');
    html += assistantRow('متأخرات على شقتك', assistantMoney(snapshot.debt.totalDebt), snapshot.debt.totalDebt > 0 ? 'bad' : 'good');
    const unread = (Array.isArray(state.ownerNotifications) ? state.ownerNotifications : [])
        .filter(notification => !notification.readAt).length;
    if (unread) html += assistantRow('إشعارات جديدة', assistantNumber(unread), 'warn');
    html += assistantNote('اسألني عن حسابك، إيصالاتك، ميعاد الدفع، طرق الدفع أو إعلانات المبنى.');
    return html;
}

function assistantRememberedResident() {
    if (!assistantContext.residentId) return null;
    return (Array.isArray(state.residents) ? state.residents : [])
        .find(resident => resident.id === assistantContext.residentId) || null;
}

const ASSISTANT_COMPARISON_REQUEST = /(?:قارن|مقارنه|مقارنة|مقابل|الفرق بين|زاد|زادت|قل|قلت|نزل|نزلت|طاح|طاحت|هبط|هبطت|اكتر من|اقل من|أكثر من|أقل من|الشهر ده باللي قبله|الشهر الحالي بالسابق)/;
const ASSISTANT_SPECIFIC_MONEY_PHRASE = /(?:علي(?:ه|ها|هم)|عليا)\s+فلوس|الفلوس راحت فين|اتصرف في ايه|اتصرفت في ايه/g;

function assistantBlankMatches(text, pattern) {
    return String(text).replace(pattern, phrase => ' '.repeat(phrase.length));
}

function detectAssistantCompoundIntents(normalized) {
    /** @type {Array<[string, RegExp]>} */
    const candidates = [
        ['summary', /(?:ملخص|وضع|احوال|نظره|نتيجه|عاملين ايه|الدنيا ايه)/],
        ['income', /(?:(?<!طرق ال)تحصيل|تحصيلات|ايراد|دخل|وارد|دفع|مدفوع|مدفوعات|متحصل|المتحصلات|اللي اتجمع|اللي دخل|اتجمع كام|حصلنا|اتحصلنا|كسبنا)/],
        ['arrears', /(?:متاخر|متاخرات|مستحق|مديون|مش دفع|غير مدفوع|مش دافع|مش سدد|متاخرين|عليه فلوس|لسه مادفعش|ما دفعش)/],
        ['expenses', /(?:مصروف|مصاريف|صرف|منصرف|اتصرف|اللي اتدفع من الخزنه|الفلوس راحت فين|اتصرف في ايه)/],
        ['cashbox', /(?:خزنه|صندوق|رصيد|كاش|فلوس|سيوله|الموجود في الخزنه|كام في الخزنه|كام في الصندوق)/],
        ['payment_breakdown', /(?:طرق التحصيل|اتدفعت بايه|دفعوا ازاي|دفعنا ازاي|الناس دفعت ازاي)/],
        ['manager_tasks', /(?:قايمه متابعه|قائمه متابعه|قائمة متابعة|مهام المدير|ابدأ بايه|ابدا بايه|مين اكلمه|مين اكلم|اولويات التحصيل|اتابع مين)/]
    ];
    const paymentPhrase = /(?:التحصيلات طرق التحصيل|طرق التحصيل|التحصيلات اتدفعت بايه|اتدفعت بايه|دفعوا ازاي|دفعنا ازاي|الناس دفعت ازاي)/g;
    return candidates
        .map(([intent, pattern], order) => {
            const candidateText = intent === 'cashbox'
                ? assistantBlankMatches(normalized, ASSISTANT_SPECIFIC_MONEY_PHRASE)
                : intent === 'payment_breakdown'
                    ? normalized
                    : assistantBlankMatches(normalized, paymentPhrase);
            const match = pattern.exec(candidateText);
            return match ? { intent, position: match.index, order } : null;
        })
        .filter(Boolean)
        .sort((left, right) => left.position - right.position || left.order - right.order)
        .reduce((intents, match) => {
            if (!intents.includes(match.intent)) intents.push(match.intent);
            return intents;
        }, []);
}

const ASSISTANT_QUESTION_WORD = /(?:كام|قد ايه|قديش|ايه|مين|فين|امتى|ليه|ازاي|عايز اعرف|قولي)/;
const ASSISTANT_COMPOUND_PART_BREAK = /\s+و(?=[ء-ي])|\s+ثم\s+|\s*،\s*|\s*\+\s*|\s+وكمان\s+/g;
const ASSISTANT_SMALL_TALK_INTENTS = ['greeting', 'thanks', 'bye', 'ack', 'who_are_you', 'howru', 'praise', 'sorry', 'wait', 'laugh', 'complaint', 'help', 'knowledge', 'app_guide'];

/**
 * A question can hold more than one ask: «كام التحصيلات وكام المدفوعات؟» is two questions.
 * Splitting first keeps a part from being swallowed by a word the other part also matches.
 */
function splitAssistantQuestionParts(normalized) {
    return String(normalized || '')
        .split(ASSISTANT_COMPOUND_PART_BREAK)
        .map(part => part.replace(/[؟?].*$/, '').trim())
        .filter(Boolean);
}

/** Which building figure one part of a compound question is asking about. */
function assistantCompoundPartTopic(part) {
    const text = String(part || '');
    if (!text) return '';
    if (/(?:متاخر|متاخرات|مستحق|مديون|مش دفع|مش دافع|مش سدد|لسه مادفعش|ما دفعش)/.test(text)) return 'arrears';
    if (/(?:مصروف|مصاريف|صرف|منصرف|اتصرف)/.test(text)) return 'expenses';
    if (/(?:تحصيل|تحصيلات|ايراد|دخل|وارد|دفع|دفعات|مدفوع|محصل|متحصل|حصلنا|اتحصل)/.test(text)) return 'income';
    if (/(?:طرق التحصيل|اتدفعت بايه|دفعوا ازاي)/.test(text)) return 'payment_breakdown';
    if (/(?:خزنه|صندوق|رصيد|كاش|سيوله)/.test(text)) return 'cashbox';
    if (/(?:قايمه متابعه|مهام المدير|مين اكلم|اتابع مين)/.test(text)) return 'manager_tasks';
    if (/(?:ملخص|وضع|احوال|نظره)/.test(text)) return 'summary';
    if (/(?:شقق|وحدات|عماره|مبني|ادوار)/.test(text)) return 'building';
    return '';
}

function assistantCompoundTopicCovered(topic, intents) {
    if (!topic) return false;
    return (Array.isArray(intents) ? intents : []).some(intent => {
        if (topic === intent) return true;
        // «مين لسه مدفعش» و«المتأخرات» نفس العائلة: إجابة واحدة تغطي الجزئين.
        return topic === 'arrears' && intent === 'month_unpaid';
    });
}

/** Keep every part the plain word scan collapsed into one intent. */
function refineAssistantCompoundIntents(intents, normalized) {
    const parts = splitAssistantQuestionParts(normalized);
    if (parts.length < 2) return intents;
    const refined = [...intents];
    parts.forEach(part => {
        const topic = assistantCompoundPartTopic(part);
        if (topic && !assistantCompoundTopicCovered(topic, refined)) refined.push(topic);
    });
    return refined;
}

/** Parts of a compound question that no section of the answer covers. */
function assistantUncoveredQuestionParts(intents, normalized) {
    const parts = splitAssistantQuestionParts(normalized);
    if (parts.length < 2) return [];
    if (!parts.some(part => assistantCompoundPartTopic(part))) return [];
    return parts.filter(part => {
        const topic = assistantCompoundPartTopic(part);
        if (topic) return !assistantCompoundTopicCovered(topic, intents);
        const partIntent = detectAssistantIntent(part, false);
        if (partIntent && partIntent !== 'unknown' && assistantCompoundTopicCovered(partIntent, intents)) return false;
        return ASSISTANT_QUESTION_WORD.test(part) && /[ء-ي]{3,}/.test(part);
    });
}

/** Says plainly which part of a compound question the answer left out. */
function assistantUncoveredPartsNote(uncovered, totalParts) {
    if (!uncovered.length) return '';
    const answered = Math.max(totalParts - uncovered.length, 1);
    const lead = answered === 1
        ? 'جاوبت على جزء واحد بس من سؤالك'
        : `جاوبت على ${assistantNumber(answered)} أجزاء من سؤالك`;
    const list = uncovered.map(part => `«${part}»`).join(' و');
    return assistantNote(`${lead}. الجزء ${list} لسه من غير إجابة هنا — اسألني عنه في سؤال لوحده.`);
}

/**
 * «كام التحصيلات وكام المدفوعات؟» جزءين في السؤال، بس الاتنين بيرجعوا لنفس الرقم في التطبيق.
 * الإجابة تقول ده صريح بدل ما تسيب المستخدم فاكر إن جزء اتساب.
 */
function assistantCollapsedPartsNote(parts, intents) {
    if (parts.length < 2 || intents.length !== 1) return '';
    const topics = parts.map(assistantCompoundPartTopic);
    if (topics.some(topic => !topic)) return '';
    if (!topics.every(topic => assistantCompoundTopicCovered(topic, intents))) return '';
    const mentionsPayments = parts.some(part => /(?:^|\s)(?:ال)?مدفوع(?:ات)?(?:\s|$)/.test(part));
    const clarification = mentionsPayments
        ? ' و«المدفوعات» في التطبيق هي الدفعات المسجلة (التحصيل) نفسه؛ لو كنت قاصد اللي خرج من الخزنة، اسألني عن «المصروفات».'
        : '';
    const count = parts.length === 2 ? 'جزئين' : `${assistantNumber(parts.length)} أجزاء`;
    return assistantNote(`سؤالك فيه ${count}، والاتنين بيرجعوا لنفس الرقم اللي فوق.${clarification}`);
}

function buildAssistantQueryPlan(text, now = appNow()) {
    const normalized = normalizeAssistantArabic(text);
    const role = assistantIsOwner() ? 'owner' : 'manager';
    if (role === 'owner') {
        const foreignUnitRequest = assistantOwnerRequestsForeignUnit(normalized);
        const intent = detectOwnerAssistantIntent(normalized);
        const scopeViolation = foreignUnitRequest || intent === 'owner_scope';
        const resident = assistantOwnerResident();
        const period = foreignUnitRequest
            ? resolveAssistantPeriod(text, now)
            : resolveAssistantPeriodWithContext(text, now);
        return {
            role,
            scope: 'resident',
            scopeViolation,
            scopeReason: foreignUnitRequest ? 'foreign-unit' : scopeViolation ? 'role-boundary' : null,
            normalized,
            period,
            responseMode: detectAssistantResponseMode(normalized),
            expenseCategory: null,
            intentIds: [scopeViolation ? 'owner_scope' : intent],
            apartment: resident ? { id: resident.id, number: resident.apartmentNumber } : null,
            residentMatches: []
        };
    }

    const residentMatch = resolveAssistantResident(text);
    // A single name word is a weak signal. When the sentence opens as a building money question
    // («صرفنا كام على الصيانة») the resident card would be a wrong answer, so the money question wins.
    const weakResidentDropped = Boolean(residentMatch.resident) && residentMatch.weak === true
        && assistantOpensAsBuildingMoneyQuestion(normalized);
    const residentMatches = weakResidentDropped ? [] : residentMatch.matches;
    const residentCandidates = weakResidentDropped || assistantOpensAsBuildingMoneyQuestion(normalized)
        || isAssistantArrearsThresholdQuestion(normalized) || isAssistantPaymentThresholdQuestion(normalized)
        ? []
        : (residentMatch.candidates || []);
    const remembered = residentMatches.length === 0 && !weakResidentDropped && assistantFollowsResident(text)
        ? assistantRememberedResident()
        : null;
    const resident = weakResidentDropped ? null : (residentMatch.resident || remembered);
    const period = residentMatches.length > 1
        ? resolveAssistantPeriod(text, now)
        : resolveAssistantPeriodWithContext(text, now);
    // An explicit comparison outranks a compound list: the user wants one
    // side-by-side answer, not two unrelated sections.
    const wantsComparison = ASSISTANT_COMPARISON_REQUEST.test(normalized) && !parseAssistantAgedMonths(normalized)
        && !isAssistantArrearsThresholdQuestion(normalized) && !isAssistantPaymentThresholdQuestion(normalized)
        && !isAssistantArrearsMonthsQuestion(normalized);
    // أسئلة الشغل اليومي دي بترد بالكامل في إجابة واحدة، فتقسيمها لمجموعة أجزاء
    // بيطلّع ملاحظة «جاوبت على جزء واحد بس» وهي أصلاً مجاوبة على كل حاجة.
    const answersFully = isAssistantReminderNeededQuestion(normalized)
        || isAssistantExpectedCollectionQuestion(normalized)
        || isAssistantLastPaymentQuestion(normalized)
        || isAssistantFullyPaidQuestion(normalized)
        || isAssistantPaymentMethodQuestion(normalized)
        || isAssistantArrearsMonthsQuestion(normalized)
        || isAssistantMonthReceiptsQuestion(normalized)
        || isAssistantTopArrearsQuestion(normalized);
    const compoundIntents = wantsComparison || resident || residentMatches.length > 1 || answersFully
        ? []
        : refineAssistantCompoundIntents(detectAssistantCompoundIntents(normalized), normalized);
    // «المتأخرات وقارنه بالشهر اللي فات»: المقارنة جزء من السؤال مش كل السؤال. أي جزء
    // تاني في الجملة بيسمّي موضوع (متأخرات/مصروفات/تحصيل) بيتجاوب معاها، بدل ما يتساب.
    // المقارنة مع فترة («قارنه بالشهر اللي فات») مش مقارنة بين موضوعين: الموضوع اللي
    // اتسمى في أول السؤال بيفضل من غير إجابة لو ردينا بالمقارنة بس. إنما «قارن التحصيل
    // والمصروفات» فالاتنين هما المقارنة نفسها، ومفيش جزء تاني يتساب.
    const comparisonParts = wantsComparison ? splitAssistantQuestionParts(normalized) : [];
    const comparesToPeriod = comparisonParts.some(part => ASSISTANT_COMPARISON_REQUEST.test(part)
        && /(?:بالشهر|باللي|بالسنه|باليوم|بالاسبوع|بالفتره|مع الشهر|عن الشهر اللي فات|عن اللي فات)/.test(part));
    const comparisonSideIntents = comparesToPeriod
        ? comparisonParts
            .filter(part => !ASSISTANT_COMPARISON_REQUEST.test(part))
            .map(part => detectAssistantIntent(part, false))
            .filter(id => Boolean(id) && id !== 'unknown' && id !== 'comparison' && id !== 'morning_brief' && id !== 'greeting' && id !== 'thanks')
        : [];
    let intentIds = wantsComparison
        ? ['comparison', ...new Set(comparisonSideIntents)]
        : compoundIntents.length > 1
            ? compoundIntents
            : [detectAssistantIntent(normalized, Boolean(resident))];
    // The synonym map rewrites "مين لسه مدفعش" to "مين عليه متأخرات", which would answer
    // about arrears past grace. The raw words still say it is about this month's unpaid units.
    if (!resident && isAssistantMonthUnpaidQuestion(String(text || ''))) {
        intentIds = ['month_unpaid', ...intentIds.filter(id => id !== 'arrears' && id !== 'month_unpaid')];
    }

    return {
        role,
        scope: 'building',
        scopeViolation: false,
        normalized,
        period,
        responseMode: detectAssistantResponseMode(normalized),
        expenseCategory: detectAssistantExpenseCategory(normalized),
        intentIds,
        resident,
        residentMatches,
        explicitApartments: Array.isArray(residentMatch.apartments) ? residentMatch.apartments.length : 0,
        answersFully,
        // Asking which resident only makes sense where a person's card was the plausible answer.
        // A greeting that happens to contain «على» or an expense question is not that.
        residentCandidates: ['resident', 'arrears', 'income', 'today_income', 'collection_status', 'resident_receipts', 'building', 'unknown'].includes(intentIds[0])
            ? residentCandidates
            : [],
        apartment: resident ? { id: resident.id, number: resident.apartmentNumber } : null
    };
}

function answerAssistantQuery(text, now = appNow()) {
    if (!['manager', 'owner'].includes(currentUserRole)) {
        return { id: 'access-denied', title: 'غير مصرح', html: assistantNote('المساعد متاح للمدير والمالك فقط.') };
    }
    if (assistantDataSavePending()) return buildAssistantPendingSaveAnswer();
    const normalized = normalizeAssistantArabic(text);
    if (assistantIsOwner()) {
        if (!normalized) return withAssistantAnswerMeta(buildAssistantOwnerHelpAnswer(), resolveAssistantPeriod(text, now), null);
        return answerOwnerAssistantQuery(text, now);
    }
    if (!normalized) return withAssistantAnswerMeta(buildAssistantHelpAnswer(), resolveAssistantPeriod(text, now), null);
    text = expandAssistantPeriodFollowUp(text);
    // «ليه؟» لوحدها بتتكلم عن آخر شقة اتكلمنا عنها؛ من غير سياق مفيش حد تشرح عنه.
    if (ASSISTANT_WHY_QUESTION.test(normalized)) {
        const remembered = assistantRememberedResident();
        if (remembered) {
            return withAssistantAnswerMeta(
                buildAssistantWhyAnswer(remembered, now, resolveAssistantPeriodWithContext(text, now)),
                resolveAssistantPeriod(text, now),
                remembered,
                text
            );
        }
    }
    if (assistantOperationContext?.status === 'uncertain' && ASSISTANT_RECONCILE_WORDS.test(normalized)) {
        completeAssistantOperation(assistantOperationContext.requestId);
        assistantOperationDraft = null;
        return withAssistantAnswerMeta({
            id: 'operation-reconciled',
            title: 'تم إغلاق متابعة العملية',
            html: assistantNote('تمام يا باشا، قفلت متابعة العملية اللي مش متأكدة بعد مراجعتك. بصّ في سجل التدقيق قبل أي تعديل أو حذف جديد.')
        }, resolveAssistantPeriod(text, now), null, text);
    }
    if ((assistantOperationDraft || assistantNoticeDraft) && assistantIsCancellation(text)) {
        const noticeCancelled = assistantNoticeDraft ? cancelAssistantNotice({ silent: true }) !== false : true;
        const operationCancelled = assistantOperationDraft ? cancelAssistantOperation({ silent: true }) !== false : true;
        const cancelled = noticeCancelled && operationCancelled;
        return withAssistantAnswerMeta({
            id: cancelled ? 'operation-cancelled' : 'operation-cancel-blocked',
            title: cancelled ? 'تم إلغاء المسودة' : 'تعذّر إلغاء العملية',
            html: assistantNote(cancelled
                ? 'تمام، محفظتش أي تغيير.'
                : 'الحفظ جارٍ أو نتيجته غير مؤكدة، فما أقدرش أأكد الإلغاء. حدّث البيانات وراجع سجل التدقيق قبل المحاولة مرة أخرى.')
        }, resolveAssistantPeriod(text, now), null, text);
    }
    if (assistantNoticeDraft && assistantIsNoticePublishRequest(text)) {
        return withAssistantAnswerMeta({ id: 'notice-confirm-request', title: 'تأكيد نشر الإعلان', html: assistantNote('تمام يا باشا، هنشر نص الإعلان اللي راجعته دلوقتي.') }, resolveAssistantPeriod(text, now), null, text);
    }
    if (assistantOperationDraft && assistantIsConfirmation(text)) {
        if (!assistantOperationCanExecute(assistantOperationDraft)) {
            return withAssistantAnswerMeta(buildAssistantOperationPreview(assistantOperationDraft, now), resolveAssistantPeriod(text, now), assistantOperationDraft.resident || null, text);
        }
        return withAssistantAnswerMeta({ id: 'operation-confirm-request', title: 'جارٍ تسجيل العملية بعد تأكيدك', html: assistantNote('لحظة يا باشا، براجع وبسجّل بالطريقة الرسمية.') }, resolveAssistantPeriod(text, now), assistantOperationDraft.resident || null, text);
    }
    if (assistantOperationDraft && /^(?:افتح النموذج|افتح شاشة الادخال|كمل في النموذج)$/.test(normalized)) {
        return withAssistantAnswerMeta({ id: 'operation-open-form-request', title: 'فتح نموذج المراجعة', html: assistantNote('حاضر يا باشا، هفتحلك الشاشة تراجع البيانات وتكمّلها.') }, resolveAssistantPeriod(text, now), assistantOperationDraft.resident || null, text);
    }
    if (/^(?:افتح|روح|اذهب الى|وديني الى)\s+(?:(?:شاشه|صفحه)\s+)?(?:التقارير|تقارير|التقرير|تقرير|كشف حساب|المتاخرات)(?:\s|$)/.test(normalized)
        || /^(?:طب\s+)?(?:فين|وين|اين|ازاي (?:افتح|اوصل ل|اطلع))\s+(?:ال)?(?:التقارير|تقارير|تقرير|كشف حساب)(?:\s|$)/.test(normalized)) {
        const reportRequest = parseAssistantReportRequest(text, now);
        const reportLabel = {
            landlord: 'الملاك', income: 'التحصيل', period: 'الفترة', expenses: 'المصروفات',
            adjustments: 'الإعفاءات والتخفيضات', statement: 'كشف الحساب', arrears: 'المتأخرات', cashflow: 'الخزنة'
        }[reportRequest?.tab] || 'الملاك';
        const periodLabel = reportRequest?.month ? ` لشهر ${assistantEscape(reportRequest.month)}` : '';
        return withAssistantAnswerMeta({
            id: 'reports-open-request',
            title: 'فتح التقرير المطلوب',
            html: assistantNote(`حاضر يا باشا، هفتحلك تقرير ${reportLabel}${periodLabel} في شاشة التقارير.`),
            reportRequest: reportRequest || { tab: 'landlord', month: '', residentId: '' }
        }, resolveAssistantPeriod(text, now), null, text);
    }
    // مسودة مفتوحة ما تخطفش سؤال رصيد شقة واضح («شقة ١٩ عليها كام؟») — ده سؤال، مش تكملة بيانات.
    // «إيه اللي محتاج قرار مني؟» — بنود مفتوحة من بيانات العمارة، مش رد «ماوصلتش للمقصود».
    if (isAssistantDecisionNeededQuestion(normalized)) {
        return withAssistantAnswerMeta(buildAssistantDecisionNeededAnswer(now), resolveAssistantPeriod(text, now), null, text);
    }
    // «إيه الفرق بين المصروف المسجل والمدفوع؟» سؤال مقارنة داخل نفس الشهر، مش مقارنة شهور.
    if (isAssistantRecordedVsPaidQuestion(normalized)) {
        return withAssistantAnswerMeta(buildAssistantRecordedVsPaidAnswer(now, resolveAssistantPeriodWithContext(text, now)), resolveAssistantPeriod(text, now), null, text);
    }
    const operationFollowup = isAssistantResidentBalanceQuestion(normalized) ? null : mergeAssistantOperationFollowup(text, now);
    if (operationFollowup) return withAssistantAnswerMeta(operationFollowup, resolveAssistantPeriod(text, now), assistantOperationDraft?.resident || null, text);
    const reminderRequest = parseAssistantReminderCommand(text);
    if (reminderRequest) return withAssistantAnswerMeta(buildAssistantReminderAnswer(reminderRequest), resolveAssistantPeriod(text, now), null, text);
    const noticeText = parseAssistantNoticeCommand(text);
    if (noticeText) return withAssistantAnswerMeta(buildAssistantNoticePreview(noticeText), resolveAssistantPeriod(text, now), null, text);
    // سؤال «ازاي أعدل…؟» شرح مش أمر تعديل: يترد عليه بخطوات، وميفتحش توضيح تحويل.
    const mutationHowTo = assistantRecordingHowToKind(normalizeAssistantArabic(text));
    if (mutationHowTo === 'expense_edit') {
        return withAssistantAnswerMeta(buildAssistantRecordingHowToAnswer(mutationHowTo), resolveAssistantPeriod(text, now), null, text);
    }
    const residentEntry = parseAssistantResidentEntryCommand(text);
    if (residentEntry) return withAssistantAnswerMeta(buildAssistantResidentEntryPreview(residentEntry), resolveAssistantPeriod(text, now), null, text);
    const operation = parseAssistantOperationCommand(text, now);
    if (operation?.type === 'resident_edit') {
        return withAssistantAnswerMeta(buildAssistantOperationPreview(operation, now), resolveAssistantPeriod(text, now), null, text);
    }
    // «مين آخر واحد سدّد؟» سؤال، مش أمر تسجيل دفع: بارسر التحصيل كان بيخطفها ويقول «بيانات ناقصة».
    const asksAboutLastPayment = isAssistantLastPaymentQuestion(normalizeAssistantArabic(text));
    const mutation = asksAboutLastPayment ? null : parseAssistantMutationCommand(text, now);
    if (mutation) return withAssistantAnswerMeta(buildAssistantMutationPreview(mutation), resolveAssistantPeriod(text, now), mutation.resident || null, text);
    if (operation && !asksAboutLastPayment) return withAssistantAnswerMeta(buildAssistantOperationPreview(operation, now), resolveAssistantPeriod(text, now), operation.resident, text);
    const plan = buildAssistantQueryPlan(text, now);
    if (plan.residentMatches.length > 1) {
        // «شقة 5 وشقة 7 كام عليهم»: الشقتين اتسمّوا بالسؤال، فالإجابة بتغطيهم مش بتسأل تاني.
        if (plan.explicitApartments > 1) {
            return withAssistantAnswerMeta(buildAssistantMultiResidentAnswer(plan.residentMatches, now, plan.period), plan.period, null, text);
        }
        const answer = {
            id: 'resident-choice',
            title: 'في أكتر من مالك مطابق',
            html: `${assistantList(plan.residentMatches.map(resident =>
                `${assistantEscape(assistantApartmentLabel(resident))} · ${assistantEscape(assistantResidentName(resident))}`
            ))}${assistantNote('حدد رقم الشقة في سؤالك، مثال: «شقة ٣ دفع كام؟».')}`
        };
        return withAssistantAnswerMeta(answer, plan.period, null, text);
    }
    if (!plan.resident && Array.isArray(plan.residentCandidates) && plan.residentCandidates.length) {
        return withAssistantAnswerMeta(buildAssistantResidentOrMoneyAnswer(plan.residentCandidates), plan.period, null, text);
    }
    const compound = !plan.resident && buildAssistantCompoundAnswer(plan, now, text);
    if (compound) return withAssistantAnswerMeta(compound, plan.period, null, text);
    let answer = selectAssistantAnswer(plan.intentIds[0], plan.period, plan.resident, now, text);
    if (answer?.id === 'unknown') {
        const moneyIntent = assistantMoneyFallbackIntent(normalized);
        if (moneyIntent) answer = selectAssistantAnswer(moneyIntent, plan.period, plan.resident, now, text);
    }
    // سؤال مركب جزء منه مالوش إجابة: لازم تتقال صريح بدل ما يبان كأنه اتجاوب.
    const parts = splitAssistantQuestionParts(plan.normalized);
    const uncovered = !plan.answersFully && !ASSISTANT_SMALL_TALK_INTENTS.includes(plan.intentIds[0]) && answer && answer.id !== 'unknown'
        ? assistantUncoveredQuestionParts(plan.intentIds, plan.normalized)
        : [];
    if (answer && typeof answer.html === 'string') {
        const coverageNote = uncovered.length
            ? assistantUncoveredPartsNote(uncovered, parts.length)
            : assistantCollapsedPartsNote(parts, plan.intentIds);
        if (coverageNote) answer = { ...answer, html: answer.html + coverageNote };
    }
    // A question with no period means the current month. Saying so keeps the reader from taking it for all time.
    if (answer && typeof answer.html === 'string' && ['income', 'expenses', 'arrears', 'summary'].includes(answer.id)
        && !hasAssistantTimeHint(text) && !assistantContext.period && plan.period && plan.period.label) {
        answer = { ...answer, html: answer.html + assistantNote(`الأرقام دي حسب الشهر الحالي (${assistantEscape(typeof toArabicDigits === "function" ? toArabicDigits(plan.period.label) : plan.period.label)}). قولي «من البداية» لو عايز الإجمالي كله.`) };
    }
    return withAssistantAnswerMeta(answer, plan.period, plan.resident, text);
}
const ASSISTANT_MONEY_WORDS = /(?:تحصيل|تحصيلات|محصل|متحصل|ايراد|دخل|وارد|مدفوع|مدفوعات|دفعات|حصلنا|اتحصل|كسبنا|مصروف|مصاريف|صرف|منصرف|اتصرف|صافي|متاخر|متاخرات|مستحق|مديون|خزنه|صندوق|رصيد|كاش|سيوله|فلوس|نسبه التحصيل)/;

/**
 * A question about money is never answered with "ماوصلتش": when the wording slips past the
 * intent patterns, the words themselves say which money answer fits best.
 */
function assistantMoneyFallbackIntent(normalized) {
    if (!ASSISTANT_MONEY_WORDS.test(normalized)) return '';
    const income = /(?:تحصيل|تحصيلات|محصل|متحصل|ايراد|دخل|وارد|مدفوع|مدفوعات|دفعات|حصلنا|اتحصل)/.test(normalized);
    const expenses = /(?:مصروف|مصاريف|صرف|منصرف|اتصرف)/.test(normalized);
    const arrears = /(?:متاخر|متاخرات|مستحق|مديون)/.test(normalized);
    const cash = /(?:خزنه|صندوق|رصيد|كاش|سيوله)/.test(normalized);
    if (income && expenses) return 'summary';
    if (income) return 'income';
    if (expenses) return 'expenses';
    if (arrears) return 'arrears';
    if (cash) return 'cashbox';
    return 'summary';
}

function buildAssistantCompoundAnswer(plan, now, rawText = '') {
    const { period, intentIds } = plan;
    const intents = intentIds;
    if (intents.length < 2) return null;
    const sections = intents.map(intent => {
        const answer = selectAssistantAnswer(intent, period, null, now, rawText);
        return `<section class="assistant-compound-section" data-assistant-intent="${assistantEscape(intent)}"><h4>${assistantEscape(displayMonth(answer.title))}</h4>${answer.html}</section>`;
    }).join('');
    const parts = splitAssistantQuestionParts(plan.normalized);
    const coverage = assistantUncoveredPartsNote(assistantUncoveredQuestionParts(intents, plan.normalized), parts.length);
    return {
        id: 'compound',
        title: 'إجابة مجمعة',
        html: `<p class="assistant-answer-subtitle">فهمت إنك بتسأل عن ${assistantNumber(intents.length)} نقاط في ${assistantEscape(period.label)}:</p>${sections}${coverage}${assistantNote('تقدر تكمّل بسؤال متابعة طبيعي، مثل: «قارن الشهر ده باللي قبله» أو «افتح تقرير المتأخرات».')}`
    };
}
function selectAssistantAnswer(intent, period, resident, now, rawText = '') {
    const recordingHowTo = assistantRecordingHowToKind(normalizeAssistantArabic(rawText || ''));
    if (recordingHowTo) return buildAssistantRecordingHowToAnswer(recordingHowTo);
    switch (intent) {
        case 'greeting':
            return { id: 'greeting', title: assistantGreetingTitle(rawText, now), html: buildAssistantGreetingHtml(now) };
        case 'thanks':
            return { id: 'thanks', title: 'العفو', html: `<p class="assistant-hello">تحت أمرك ${assistantAddress()}. لو محتاج أي رقم أو ملخص، اسألني.</p>` };
        case 'bye':
        case 'ack':
        case 'who_are_you':
        case 'howru':
        case 'praise':
        case 'sorry':
        case 'wait':
        case 'laugh':
        case 'complaint':
            return buildAssistantSmallTalkAnswer(intent);
        case 'help':
            return buildAssistantHelpAnswer();
        case 'knowledge':
            return buildAssistantKnowledgeAnswer();
        case 'app_guide':
            return buildAssistantAppGuideAnswer();
        case 'settings':
            return buildAssistantSettingsAnswer();
        case 'backup':
            return buildAssistantBackupAnswer();
        case 'adjustments':
            return buildAssistantAdjustmentsAnswer(period);
        case 'month_unpaid':
            return buildAssistantMonthUnpaidAnswer(now, period);
        case 'arrears':
            return buildAssistantArrearsAnswer(now, { minDebt: parseAssistantArrearsThreshold(normalizeAssistantArabic(rawText)) });
        case 'payments_above':
            return buildAssistantPaymentsAboveAnswer(period, parseAssistantArrearsThreshold(normalizeAssistantArabic(rawText)));
        case 'manager_tasks':
            return buildAssistantManagerTasksAnswer(period, now);
        case 'expenses': {
            const options = buildAssistantResponseOptions(rawText, intent);
            const scope = resolveAssistantExpensePeriod(period, rawText, now, { expenseCategory: options.expenseCategory });
            return buildAssistantExpensesAnswer(scope.period, {
                ...options,
                scopeNote: scope.widened ? { reason: scope.reason, from: period?.label || '' } : null
            });
        }
        case 'top_arrears':
            return buildAssistantTopArrearsAnswer(now);
        case 'top_expenses': {
            const scope = resolveAssistantExpensePeriod(period, rawText, now, { alwaysYear: true });
            return buildAssistantTopExpensesAnswer(scope.period);
        }
        case 'income':
            return buildAssistantIncomeAnswer(period, buildAssistantResponseOptions(rawText, intent));
        case 'reminder_needed':
            return buildAssistantReminderNeededAnswer(now);
        case 'arrears_months':
            return buildAssistantArrearsMonthsAnswer(parseAssistantArrearsMonthCount(normalizeAssistantArabic(rawText)), now);
        case 'month_receipts':
            return buildAssistantMonthReceiptsAnswer(period, now);
        case 'expected_collection':
            return buildAssistantExpectedCollectionAnswer(period, now);
        case 'last_payment':
            return buildAssistantLastPaymentAnswer(now);
        case 'fully_paid':
            return buildAssistantFullyPaidAnswer(period, now);
        case 'payment_breakdown':
            return buildAssistantPaymentBreakdownAnswer(period, { methodCode: detectAssistantPaymentMethod(normalizeAssistantArabic(rawText)) });
        case 'cashbox':
            return buildAssistantCashAnswer();
        case 'summary':
            return buildAssistantSummaryAnswer(period);
        case 'morning_brief': {
            // «ملخص اليوم» مالوش شهر إلا لو الشهر مكتوب في السؤال نفسه. الشهر المحفوظ من سؤال
            // سابق (assistantContext.period) مينفعش يسري على ملخص اليوم — كان بيرد بشهر قديم.
            const spokenBrief = normalizeAssistantArabic(rawText);
            const namedPeriod = assistantNamesExplicitMonth(spokenBrief) ? resolveAssistantPeriod(rawText, now) : null;
            return buildAssistantMorningBriefAnswer(now, namedPeriod);
        }
        case 'upcoming_dues':
            return buildAssistantUpcomingDuesAnswer(now);
        case 'executive':
            return buildAssistantExecutiveAnswer(period, now);
        case 'change_alerts':
            return buildAssistantChangeAlertsAnswer(period, now);
        case 'comparison': {
            // "الشهر ده بالشهر اللي فات" compares this month with last month. The phrase "اللي فات" must not
            // move the base month back one more step.
            const spoken = normalizeAssistantArabic(rawText);
            const namesThisMonth = /(?:الشهر ده|الشهر دا|الشهر الحالي|الشهر ده)/.test(spoken);
            const namesLastMonth = /(?:اللي فات|الماضي|السابق|اللي قبله|اللي قبل)/.test(spoken);
            // "التحصيل أقل من الشهر اللي فات ليه؟" has one time reference: last month is the other side
            // of the comparison, so the base stays this month. An explicit month name keeps the base.
            const base = namesLastMonth && !namesThisMonth && !assistantNamesExplicitMonth(spoken) ? null : period;
            const category = detectAssistantExpenseCategory(spoken);
            if (category) return buildAssistantCategoryComparisonAnswer(category, base, now, detectAssistantExpenseCategoryTerms(spoken));
            return buildAssistantComparisonAnswer(namesThisMonth && namesLastMonth ? null : base, now);
        }
        case 'recent':
            return buildAssistantRecentAnswer();
        case 'reports':
            return buildAssistantReportsAnswer(parseAssistantReportRequest(rawText, now), now);
        case 'notices':
            return buildAssistantNoticesAnswer();
        case 'building':
            return buildAssistantBuildingAnswer();
        case 'subscriptions':
            return buildAssistantSubscriptionsAnswer();
        case 'reminder_followup':
            return buildAssistantReminderFollowUpAnswer(now);
        case 'arrears_aged':
            return buildAssistantAgedArrearsAnswer(parseAssistantAgedMonths(normalizeAssistantArabic(rawText)), now);
        case 'collection_status':
            return buildAssistantCollectionStatusAnswer(period, now);
        case 'resident_receipts':
            return resident ? buildAssistantResidentReceiptsAnswer(resident, hasAssistantTimeHint(rawText) ? period : null) : buildAssistantResidentAnswer(resident, now, period);
        case 'today_income':
            return buildAssistantTodayIncomeAnswer(now, rawText);
        case 'no_info':
            return buildAssistantNoInfoAnswer();
        case 'weather':
            return buildAssistantWeatherAnswer(rawText, normalizeAssistantArabic(rawText));
        case 'window_expenses':
            return buildAssistantWindowExpensesAnswer(now, rawText);
        case 'resident':
            return buildAssistantResidentAnswer(resident, now, period);
        default:
            return buildAssistantNotUnderstoodAnswer(rawText, 'manager');
    }
}

const ASSISTANT_TOPIC_PHRASES = {
    income: 'اتحصل كام', today_income: 'اتحصل كام', expenses: 'المصروفات كام', window_expenses: 'المصروفات كام', summary: 'ملخص'
};

/** "والشهر اللي فات" / "وسبتمبر" / "امبارح" alone repeats the last money question for the new period. */
function expandAssistantPeriodFollowUp(text) {
    const topic = assistantContext.topic;
    if (!topic || !ASSISTANT_TOPIC_PHRASES[topic]) return text;
    const spoken = normalizeAssistantArabic(text).replace(/^(?:طب\s+)?و?(?:ال)?/, '').trim();
    const monthNames = getAssistantMonthNames().map(name => normalizeAssistantArabic(name)).join('|');
    const periodOnly = new RegExp(`^(?:شهر (?:ده|دا|الحالي|اللي فات|الماضي|الفات|\\d{1,2})|(?:${monthNames})(?: 20\\d{2})?|اخر (?:شهرين|\\d{1,2} شهور)|امبارح|الاسبوع (?:ده|دا)|السنه (?:دي|اللي فاتت))$`);
    if (!periodOnly.test(spoken)) return text;
    const topicPhrase = ASSISTANT_TOPIC_PHRASES[topic];
    const period = /^شهر /.test(spoken) ? `ال${spoken}` : spoken;
    return `${topicPhrase} ${period}`;
}

function withAssistantAnswerMeta(answer, period, resident, text = '') {
    answer.followUps = buildAssistantFollowUps(answer.id, period, answer.followUpQueries);
    delete answer.followUpQueries;
    answer.suggestionsLine = buildAssistantSuggestionsLine(answer);
    if (text) {
        rememberAssistantContext(text, period, resident);
        assistantContext.topic = ASSISTANT_TOPIC_PHRASES[answer.id] ? answer.id : null;
    }
    return answer;
}

function formatAssistantUserText(text) {
    return assistantEscape(text).replace(/\n/g, '<br>');
}

function assistantMessageTime() {
    try {
        return new Intl.DateTimeFormat('ar-EG', { hour: '2-digit', minute: '2-digit' }).format(new Date());
    } catch (error) {
        return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
}

function updateAssistantComposerState() {
    const input = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('assistantInput'));
    const button = /** @type {HTMLButtonElement | null} */ (document.getElementById('assistantSendButton'));
    const counter = document.getElementById('assistantInputCounter');
    if (!input) return;
    input.style.height = 'auto';
    input.style.height = `${Math.min(input.scrollHeight, 132)}px`;
    if (counter) counter.textContent = `${input.value.length}/${ASSISTANT_MAX_MESSAGE_LENGTH}`;
    if (button) button.disabled = Boolean(input.readOnly) || !input.value.trim();
}

function setAssistantBusy(isBusy, message = 'جارٍ التحقق والحفظ…') {
    const modal = document.getElementById('assistantModal');
    const shell = modal?.querySelector('.assistant-shell');
    const input = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('assistantInput'));
    const button = /** @type {HTMLButtonElement | null} */ (document.getElementById('assistantSendButton'));
    const resetButton = /** @type {HTMLButtonElement | null} */ (modal?.querySelector('[data-action="resetAssistantChat"]') || null);
    const status = document.getElementById('assistantStatusText');
    const statusDot = document.getElementById('assistantStatusDot');
    const visibleStatus = modal?.querySelector('.assistant-head-copy > p');
    const visibleStatusText = visibleStatus
        ? [...visibleStatus.childNodes].find(node => node.nodeType === Node.TEXT_NODE)
        : null;
    const nextStatus = isBusy ? message : 'جاهز · محادثة محلية';
    if (visibleStatusText) visibleStatusText.nodeValue = ` ${isBusy ? message : 'متاح الآن'}`;
    if (modal) modal.dataset.assistantBusy = String(isBusy);
    if (shell) {
        shell.setAttribute('aria-busy', String(isBusy));
        shell.classList.toggle('is-processing', isBusy);
    }
    if (input) input.readOnly = isBusy;
    if (resetButton) resetButton.disabled = isBusy;
    if (status) status.textContent = nextStatus;
    if (statusDot) statusDot.classList.toggle('is-working', isBusy);
    if (button) button.setAttribute('aria-label', isBusy ? 'جارٍ معالجة الطلب' : 'إرسال السؤال كتابةً');
    updateAssistantComposerState();
}

function assistantDayKey(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function assistantDayLabel(ts) {
    const now = Date.now();
    const key = assistantDayKey(ts);
    if (key === assistantDayKey(now)) return 'اليوم';
    if (key === assistantDayKey(now - 86400000)) return 'أمس';
    return new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ts));
}

function renderAssistantDay(ts) {
    const log = document.getElementById('assistantLog');
    if (!log) return;
    const dayKey = assistantDayKey(ts);
    const hasMessages = log.querySelector('.assistant-msg') !== null;
    if (hasMessages && log.dataset.lastDay === dayKey) return;
    const day = document.createElement('div');
    day.className = 'assistant-day';
    day.innerHTML = `<span>${assistantDayLabel(ts)}</span>`;
    log.appendChild(day);
    log.dataset.lastDay = dayKey;
}

function renderAssistantMessage(role, html, ts = Date.now()) {
    const log = document.getElementById('assistantLog');
    if (!log) return null;
    renderAssistantDay(ts);
    const message = document.createElement('div');
    message.className = `assistant-msg is-${role}`;
    message.innerHTML = `<div class="assistant-bubble">${html}<span class="assistant-message-meta">${assistantMessageTime()} <span class="assistant-tick" aria-hidden="true">✓✓</span></span></div>`;
    log.appendChild(message);
    log.scrollTop = log.scrollHeight;
    return message;
}

function renderAssistantRecord(item) {
    return renderAssistantMessage(item.role, item.html, item.ts || Date.now());
}

function appendAssistantMessage(role, html, plainText = null, metadata = {}) {
    const storedHtml = assistantStorableHtml(html, role);
    assistantChat.push({ role, html: storedHtml, ts: Date.now() });
    if (role === 'user') forgetAssistantChatCleared();
    persistAssistantChat();
    if (plainText !== null || role === 'bot') {
        persistAssistantRemoteMessage(role, plainText === null ? storedHtml : plainText, metadata);
    }
    // Render the live bubble: its buttons still work until the chat is reloaded.
    return renderAssistantMessage(role, html);
}

// الرد من غير أي خدمة خارجية لازم يبان كلام بوّاب مش صفوف كارت. الافتتاح والختام بيتغيروا بالدور،
// ونفس الافتتاح أو الختام مايتكررش ورا بعضه، والصفوف نفسها بتفضل تحت الكلام عشان الأرقام تبان.
// الافتتاح بيتغير بالدور زي الدالة: المدير «يا باشا» دايمًا، والمالك باسمه الأول،
// و«يا حضرتك» لو الاسم مش متسجل. مفيش «يا فندم» ولا ألقاب في كلام المحرك.
const ASSISTANT_PROSE_OPENINGS_MANAGER = ['بص يا باشا', 'تمام يا باشا', 'خلاص يا باشا', 'أبشر يا باشا', 'تحت أمرك يا باشا', 'حاضر يا باشا', 'ماشي يا باشا', 'اتفضل يا باشا', 'عندك يا باشا', 'من عينيا يا باشا'];
const ASSISTANT_PROSE_OPENINGS_OWNER = ['أهلاً يا حضرتك', 'تمام يا حضرتك', 'تحت أمرك يا حضرتك', 'بص يا حضرتك', 'من عينيا يا حضرتك'];
function assistantProseOpenings() {
    if (!assistantIsOwner()) return ASSISTANT_PROSE_OPENINGS_MANAGER;
    const first = assistantFirstName(assistantOwnerResident()?.name);
    return first
        ? [`أهلاً يا ${first}`, `تمام يا ${first}`, `تحت أمرك يا ${first}`, `بص يا ${first}`, `من عينيا يا ${first}`]
        : ASSISTANT_PROSE_OPENINGS_OWNER;
}
const ASSISTANT_PROSE_CLOSINGS = ['الحساب باين.', 'كده الحساب واضح.', 'الدنيا ماشية.', 'لو عايز تفصيلة زيادة قولي.', 'ده اللي عندي لحد دلوقتي.', 'وأنا تحت أمرك في أي تفصيلة.', '', 'تحب أفصّلها؟'];
// الهيكل نفسه بيتغير مش الكلمات بس: افتتاح في الأول، أو الرقم الأول وبعده الافتتاح، أو من غير افتتاح خالص.
const ASSISTANT_PROSE_SHAPES = [
    (opening, joined, closing) => `${opening}، ${joined}. ${closing}`,
    (opening, joined, closing) => `${joined}. ${opening}. ${closing}`,
    (opening, joined, closing) => `${opening}: ${joined}. ${closing}`,
    (opening, joined, closing) => `${joined}. ${closing}`
];
/** @type {Array<[RegExp, (value: string) => string]>} */
const ASSISTANT_PROSE_LABELS = [
    [/^إجمالي المتأخرات$/, value => `المتأخرات كلها ${value}`],
    [/^إجمالي التحصيل$/, value => `التحصيل ${value}`],
    [/^إجمالي المصروفات$/, value => `المصروفات ${value}`],
    [/^إجمالي النتائج$/, value => `الإجمالي ${value}`],
    [/^صافي/, value => `الصافي ${value}`],
    [/^شقق عليها متأخرات$/, value => `وعلى ${value} شقة`],
    [/^شقق لم تسدد هذا الشهر$/, value => `ولسه ${value} شقة مدفعوش`],
    [/^المتبقي/, value => `والمتبقي ${value}`],
    [/^مدفوع/, value => `والمدفوع ${value}`],
    [/^اشتراك/, value => `والاشتراك ${value}`],
    [/^شهور متأخرة$/, value => `وشهور متأخرة ${value}`],
    [/^عدد الدفعات$/, value => `وعدد الدفعات ${value}`],
    [/^عدد الشقق$/, value => `وعدد الشقق ${value}`],
    [/^عدد المصروفات$/, value => `وعدد المصروفات ${value}`]
];
// نفس قايمة إجابات القراءة اللي بتتصاغ: أي إجابة فيها تأكيد أو تنفيذ بتفضل بكلام المحرك بالحرف.
const ASSISTANT_PROSE_IDS = new Set([
    'summary', 'executive', 'change_alerts', 'income', 'expenses', 'cashbox',
    'arrears', 'adjustments', 'recent', 'resident', 'building', 'reports',
    'comparison', 'payment_breakdown', 'top_expenses', 'top_arrears', 'compound',
    'my_bill', 'my_receipts', 'my_due_date', 'payment_methods',
    'my_notifications', 'notices', 'my_adjustments', 'my_apartment',
    'app_guide', 'help', 'greeting', 'knowledge', 'backup', 'manager_tasks',
    'morning_brief', 'last_payment', 'month_unpaid', 'month_receipts',
    'collection_status', 'expected_collection', 'fully_paid',
    'arrears_aged', 'arrears_months', 'complaint', 'contact', 'why',
    'thanks', 'who_are_you', 'today_income', 'upcoming_dues',
    'window_expenses', 'payments_above', 'resident_receipts', 'settings',
    'owner_scope'
]);
let assistantProseTurn = 0;
let assistantProseLastOpening = '';
let assistantProseLastClosing = '';

function assistantProsePick(list, last) {
    for (let index = 0; index < list.length; index += 1) {
        const candidate = list[(assistantProseTurn + index) % list.length];
        if (candidate !== last) return candidate;
    }
    return list[0];
}

function assistantProseParts(html) {
    const parts = [];
    const rowPattern = /<div class="assistant-row[^"]*"><span>([\s\S]*?)<\/span><strong>([\s\S]*?)<\/strong><\/div>/g;
    let match = rowPattern.exec(html);
    while (match && parts.length < 3) {
        const label = match[1];
        const value = match[2];
        const mapped = ASSISTANT_PROSE_LABELS.find(([pattern]) => pattern.test(label));
        parts.push(mapped ? mapped[1](value) : `${label} ${value}`);
        match = rowPattern.exec(html);
    }
    if (parts.length) return parts;
    // إجابات «ليه» و«اللي فات» بتتكتب قايمة أسباب، فالكلام بيتبني من أول سببين.
    const itemPattern = /<li>([\s\S]*?)<\/li>/g;
    let item = itemPattern.exec(html);
    while (item && parts.length < 2) {
        parts.push(item[1].replace(/\.$/, ''));
        item = itemPattern.exec(html);
    }
    return parts;
}

function assistantProseFromHtml(html) {
    const parts = assistantProseParts(html);
    if (!parts.length) return '';
    const opening = assistantProsePick(assistantProseOpenings(), assistantProseLastOpening);
    const closing = assistantProsePick(ASSISTANT_PROSE_CLOSINGS, assistantProseLastClosing);
    assistantProseTurn += 1;
    assistantProseLastOpening = opening;
    assistantProseLastClosing = closing;
    const joined = parts
        .map((part, index) => (index === 0 ? part.replace(/^و/, '') : (/^و/.test(part) ? part : `و${part}`)))
        .join('، ');
    const shape = ASSISTANT_PROSE_SHAPES[(assistantProseTurn + (assistantProseTurn >> 2)) % ASSISTANT_PROSE_SHAPES.length];
    return `<p class="assistant-prose">${shape(opening, joined, closing).replace(/\s+\./g, '.').replace(/\s{2,}/g, ' ').trim()}</p>`;
}

function assistantAnswerHtml(answer) {
    const prose = ASSISTANT_PROSE_IDS.has(answer.id) ? assistantProseFromHtml(String(answer.html || '')) : '';
    const suggestions = typeof answer.suggestionsLine === 'string' ? answer.suggestionsLine : '';
    return `<p class="assistant-answer-title">${assistantEscape(displayMonth(answer.title))}</p>${prose}${answer.html}${suggestions}`;
}

function showAssistantTyping() {
    const log = document.getElementById('assistantLog');
    if (!log) return null;
    const message = document.createElement('div');
    message.className = 'assistant-msg is-bot is-typing';
    message.setAttribute('aria-hidden', 'true');
    message.innerHTML = '<div class="assistant-bubble"><span class="assistant-typing-label">عم عبده بيكتب</span><span class="assistant-typing-dot"></span><span class="assistant-typing-dot"></span><span class="assistant-typing-dot"></span></div>';
    log.appendChild(message);
    log.scrollTop = log.scrollHeight;
    return message;
}

function restoreAssistantChat() {
    restoreAssistantSession();
    if (assistantChat.length) {
        assistantChat.forEach(item => renderAssistantRecord(item));
        return;
    }
    appendAssistantMessage('bot', buildAssistantGreetingHtml(), null, { greeting: true });
}

function syncAssistantMobileViewport() {
    const modal = document.getElementById('assistantModal');
    if (!modal || modal.classList.contains('hidden')) return;
    const mobile = typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 640px)').matches;
    const viewport = window.visualViewport;
    if (!mobile || !viewport) {
        modal.classList.remove('assistant-mobile-viewport');
        modal.style.removeProperty('--assistant-visual-top');
        modal.style.removeProperty('--assistant-visual-height');
        return;
    }
    modal.style.setProperty('--assistant-visual-top', `${Math.max(0, viewport.offsetTop)}px`);
    modal.style.setProperty('--assistant-visual-height', `${viewport.height}px`);
    modal.classList.add('assistant-mobile-viewport');
    const input = document.getElementById('assistantInput');
    if (input && document.activeElement === input) {
        requestAnimationFrame(() => {
            const log = document.getElementById('assistantLog');
            if (log) log.scrollTop = log.scrollHeight;
        });
    }
}

function bindAssistantMobileViewport() {
    if (assistantViewportListenersBound) return;
    assistantViewportListenersBound = true;
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', syncAssistantMobileViewport);
        window.visualViewport.addEventListener('scroll', syncAssistantMobileViewport);
    }
    window.addEventListener('resize', syncAssistantMobileViewport);
    window.addEventListener('orientationchange', syncAssistantMobileViewport);
}

function openAssistantModal() {
    if (typeof currentUserRole !== 'undefined' && currentUserRole !== 'manager' && currentUserRole !== 'owner') {
        if (typeof toast === 'function') toast('المساعد متاح للمدير وللمالك في حدود حسابه', 'error');
        return;
    }
    if (typeof openModal === 'function') openModal('assistantModal');
    bindAssistantMobileViewport();
    syncAssistantMobileViewport();
    const log = document.getElementById('assistantLog');
    if (log && !log.children.length) {
        const identity = assistantCurrentAuthIdentity();
        void hydrateAssistantChatFromRemote().then(loaded => {
            if (identity !== assistantCurrentAuthIdentity()) return;
            if (!loaded) {
                // A message may have been sent while the load was in flight;
                // that interaction wins and must not be rendered twice.
                if (!log.children.length) restoreAssistantChat();
                return;
            }
            log.innerHTML = '';
            if (assistantChat.length) assistantChat.forEach(item => renderAssistantRecord(item));
            else appendAssistantMessage('bot', buildAssistantGreetingHtml(), null, { greeting: true });
        }).then(() => { maybeAppendAssistantMorningBrief(); refreshAssistantBriefGreeting(log); });
    } else {
        maybeAppendAssistantMorningBrief();
        refreshAssistantBriefGreeting(log);
    }
    requestAnimationFrame(() => {
        const input = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('assistantInput'));
        if (!input) return;
        input.placeholder = assistantIsOwner()
            ? 'اسألني عن حسابك، إيصالاتك، ميعاد الدفع…'
            : 'اسألني عن التحصيل، المتأخرات، الخزنة…';
        updateAssistantComposerState();
        if (typeof input.focus === 'function') input.focus();
    });
}

/** @param {Event | null} [event] @param {{ text?: string, userHtml?: string }} [options] */
function sendAssistantMessage(event, options = {}) {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    const input = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('assistantInput'));
    if (!input) return;
    if (document.getElementById('assistantModal')?.dataset.assistantBusy === 'true') return;
    const text = typeof options.text === 'string' ? String(options.text).trim() : String(input.value || '').trim();
    if (!text) return;
    // Any in-flight history load is now stale; the live conversation wins and
    // must be allowed to persist remotely instead of waiting for that load.
    const revision = ++assistantChatRevision;
    assistantRemoteHydrated = true;
    input.value = '';
    updateAssistantComposerState();
    const userHtml = typeof options.userHtml === 'string'
        ? options.userHtml
        : formatAssistantUserText(text);
    appendAssistantMessage('user', userHtml, text, {});
    const localAnswer = answerAssistantQuery(text);
    const typing = showAssistantTyping();
    const deliver = answer => {
        if (revision !== assistantChatRevision) {
            if (typing && typing.parentNode) typing.parentNode.removeChild(typing);
            return;
        }
        if (typing && typing.parentNode) typing.parentNode.removeChild(typing);
        const botMessage = appendAssistantMessage('bot', assistantAnswerHtml(answer), null, { answerId: answer.id, source: answer.source || 'local' });
        if (answer.id === 'operation-confirm-request') {
            setAssistantBusy(true);
            void confirmAssistantOperation().finally(() => setAssistantBusy(false));
        } else if (answer.id === 'notice-confirm-request') {
            setAssistantBusy(true, 'جارٍ نشر الإعلان بعد تأكيدك…');
            void confirmAssistantNotice().then(saved => {
                appendAssistantMessage('bot', assistantNote(saved
                    ? 'تم نشر الإعلان بعد تأكيدك.'
                    : 'لم يُنشر الإعلان. راجع البيانات وحاول مرة أخرى أو اكتب «إلغاء الإعلان».'));
            }).finally(() => setAssistantBusy(false));
        } else if (answer.id === 'operation-open-form-request') {
            openAssistantOperation();
        } else if (answer.id === 'reminder-open-request') {
            if (typeof closeModal === 'function') closeModal('assistantModal');
            if (typeof openArrearsRemindersList === 'function') openArrearsRemindersList(answer.reminderRequest?.residentId || '');
        } else if (answer.id === 'reports-open-request') {
            const request = answer.reportRequest || {};
            openAssistantReportsRequest(request.tab || 'landlord', request.month || '', request.residentId || '');
        }
        return botMessage;
    };
    // The optional Groq bridge only rephrases an approved answer. It never
    // computes numbers or permissions; when absent, delivery stays synchronous.
    const placesAnswer = assistantGlobalFunction('assistantPlacesAnswer');
    if (localAnswer && localAnswer.id === 'places' && typeof placesAnswer === 'function') {
        const botMessage = deliver(localAnswer);
        void Promise.resolve()
            .then(() => placesAnswer(localAnswer))
            .then(remote => {
                if (!remote || typeof remote.html !== 'string' || revision !== assistantChatRevision) return;
                const bubble = botMessage && botMessage.querySelector('.assistant-bubble');
                if (!bubble) return;
                const keep = ['assistant-message-meta'];
                Array.from(bubble.children).forEach(child => {
                    if (!keep.some(name => child.classList.contains(name))) child.remove();
                });
                const html = assistantAnswerHtml({ ...remote, suggestionsLine: remote.suggestionsLine || localAnswer.suggestionsLine });
                bubble.insertAdjacentHTML('afterbegin', html);
                const stored = assistantChat[assistantChat.length - 1];
                if (stored && stored.role === 'bot') {
                    stored.html = assistantStorableHtml(html, 'bot');
                    persistAssistantChat();
                }
            })
            .catch(() => {});
        return;
    }
    const weatherAnswer = assistantGlobalFunction('assistantWeatherAnswer');
    if (localAnswer && localAnswer.id === 'weather' && typeof weatherAnswer === 'function') {
        const botMessage = deliver(localAnswer);
        void Promise.resolve()
            .then(() => weatherAnswer(localAnswer))
            .then(remote => {
                if (!remote || typeof remote.html !== 'string' || revision !== assistantChatRevision) return;
                const bubble = botMessage && botMessage.querySelector('.assistant-bubble');
                if (!bubble) return;
                const keep = ['assistant-message-meta'];
                Array.from(bubble.children).forEach(child => {
                    if (!keep.some(name => child.classList.contains(name))) child.remove();
                });
                const html = assistantAnswerHtml({ ...remote, suggestionsLine: remote.suggestionsLine || localAnswer.suggestionsLine });
                bubble.insertAdjacentHTML('afterbegin', html);
                const stored = assistantChat[assistantChat.length - 1];
                if (stored && stored.role === 'bot') {
                    stored.html = assistantStorableHtml(html, 'bot');
                    persistAssistantChat();
                }
            })
            .catch(() => {});
        return;
    }
    const groqAnswer = assistantGlobalFunction('assistantGroqAnswer');
    if (typeof groqAnswer === 'function') {
        // The engine's answer is already complete, so the manager reads it now instead of
        // watching a spinner. The rephrasing swaps the words in place when it lands, and its
        // stored meta stays where it is.
        const botMessage = deliver(localAnswer);
        void Promise.resolve()
            .then(() => groqAnswer(text, localAnswer))
            .then(remote => {
                if (!remote || typeof remote.html !== 'string' || revision !== assistantChatRevision) return;
                const bubble = botMessage && botMessage.querySelector('.assistant-bubble');
                if (!bubble) return;
                const keep = ['assistant-message-meta'];
                Array.from(bubble.children).forEach(child => {
                    if (!keep.some(name => child.classList.contains(name))) child.remove();
                });
                const html = assistantAnswerHtml({ ...remote, suggestionsLine: remote.suggestionsLine || localAnswer.suggestionsLine });
                bubble.insertAdjacentHTML('afterbegin', html);
                const stored = assistantChat[assistantChat.length - 1];
                if (stored && stored.role === 'bot') {
                    stored.html = assistantStorableHtml(html, 'bot');
                    persistAssistantChat();
                }
            })
            .catch(() => {});
    } else if (typeof setTimeout === 'function' && ASSISTANT_TYPING_DELAY_MS > 0) {
        setTimeout(() => deliver(localAnswer), ASSISTANT_TYPING_DELAY_MS);
    } else {
        deliver(localAnswer);
    }
    if (typeof input.focus === 'function') input.focus();
}

function assistantComposerEvent(event) {
    if (event && event.type === 'keydown') handleAssistantComposerKeydown(event);
    else updateAssistantComposerState();
}

function handleAssistantComposerKeydown(event) {
    if (!event || event.key !== 'Enter' || event.shiftKey) return;
    if (typeof event.preventDefault === 'function') event.preventDefault();
    sendAssistantMessage(event);
}

function resetAssistantChat() {
    if (document.getElementById('assistantModal')?.dataset.assistantBusy === 'true') return;
    assistantChatRevision += 1;
    assistantRemoteHydrated = true;
    const remoteClear = clearAssistantRemoteHistory();
    const log = document.getElementById('assistantLog');
    if (log) log.innerHTML = '';
    assistantChat = [];
    assistantContext = { period: null, residentId: null };
    assistantNoticeDraft = null;
    assistantOperationDraft = null;
    assistantMutationDraft = null;
    assistantResidentEntryDraft = null;
    clearAssistantOperationContext();
    const input = /** @type {HTMLTextAreaElement | null} */ (document.getElementById('assistantInput'));
    if (input) input.value = '';
    updateAssistantComposerState();
    markAssistantChatCleared();
    persistAssistantChat();
    persistAssistantContext();
    appendAssistantMessage('bot', buildAssistantGreetingHtml(), null, { greeting: true });
    void remoteClear.then(cleared => {
        if (!cleared && typeof toast === 'function') {
            toast('تم مسح المحادثة من هذه الصفحة، لكن تعذّر مزامنة المسح. تحقق من الاتصال ثم أعد المحاولة.', 'error');
        }
    });
}

