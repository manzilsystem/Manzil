// @ts-check
function openNoticeModal() { if (!requireManager()) return; /** @type {HTMLInputElement} */ (document.getElementById('noticeInput')).value = ''; openModal('noticeModal'); }

function applyNoticeTemplate(type) {
    if (!requireManager()) return;
    const t = {
        monthly_sub: `السادة ملاك العمارة،\nنذكركم بضرورة سداد اشتراك شهر ${messageMonthLabel(getCurrentMonth())} وقدره ${fmtNumMessage(state.defaultSubscription)} جنيه.\nشاكرين تعاونكم.`,
        cleaning: `إعلان هام:\nسيتم عمل حملة نظافة للعمارة يوم ____ القادم.\nنرجو التعاون وإزالة أي عوائق من أمام الأبواب.`,
        elevator: `إعلان:\nنظراً لأعمال الصيانة الدورية، سيكون الأسانسير متوقفاً يوم ____ من الساعة __ إلى __.\nنعتذر عن الإزعاج.`,
        eid: `كل عام وأنتم بخير بمناسبة ____.\nأعاده الله عليكم باليمن والبركات.\nإدارة العمارة.`
    };
    /** @type {HTMLInputElement} */ (document.getElementById('noticeInput')).value = t[type] || '';
}

async function publishNoticeWithRequestId(text, requestId = null) {
    if (!requireManager()) return;
    if (!text) { toast('اكتب نص الإعلان','error'); return; }
    const previousState = cloneStateSnapshot();
    state.notices.push({ id: generateId(), text, date: new Date().toISOString() });
    logAction('إعلان جديد', text.substring(0, 40));
    if (!await saveWithRollback(previousState, requestId)) return false;
    renderNotices();
    return true;
}

async function handleNoticeSubmit() {
    if (!requireManager()) return;
    const text = /** @type {HTMLInputElement} */ (document.getElementById('noticeInput')).value.trim();
    if (!text) { toast('اكتب نص الإعلان','error'); return; }
    if (!await publishNoticeWithRequestId(text)) return;
    closeModal('noticeModal');
    toast('تم النشر','success');
}

async function deleteNotice(id) {
    if (!requireManager()) return;
    const notice = state.notices.find(n => n.id === id); if (!notice) return;
    if ((await confirmRecordDeletion('هذا الإعلان')) !== true) return;
    const previousState = cloneStateSnapshot();
    state.notices = state.notices.filter(n => n.id !== id);
    logAction('حذف إعلان', notice?.text || id);
    if (!await saveWithRollback(previousState)) return;
    renderNotices();
    toast('تم حذف الإعلان بنجاح', 'success');
}

function shareNoticeToWhatsApp() {
    if (!requireManager()) return;
    if (!state.notices.length) { toast('لا يوجد إعلان','error'); return; }
    const n = state.notices[state.notices.length - 1];
    const text = `📢 ${state.buildingName || 'العمارة'}\n\n${n.text}`;
    shareTextToWhatsApp(text);
}

/** Opens WhatsApp with the text ready; the manager chooses the chat and presses send.
    بث من غير رقم، فالمفتاح هو النص نفسه: ضغطتين على نفس الإعلان مش بيفتحوا تابين. */
function shareTextToWhatsApp(text) {
    const url = `https://wa.me/?text=${encodeURIComponent(String(text || ''))}`;
    openWhatsAppWithLog({ kind: 'share', phone: '', url, label: 'الإعلان' });
}

function copyNoticeToClipboard() {
    if (!requireManager()) return;
    if (!state.notices.length) { toast('لا يوجد إعلان','error'); return; }
    const n = state.notices[state.notices.length - 1];
    navigator.clipboard.writeText(n.text).then(() => toast('تم النسخ','success')).catch(() => toast('فشل النسخ','error'));
}

// Returns digits-only international number for wa.me (no +), or '' when the input is clearly junk.
// Accepts Egyptian 01XXXXXXXXX and E.164-style numbers (+ or 00 prefix, 8-15 digits); spaces, dashes and dots are ignored.
function cleanPhone(p) {
    if (!p) return '';
    let v = String(p).trim()
        .replace(/[٠-٩]/g, ch => String(ch.charCodeAt(0) - 1632))
        .replace(/[۰-۹]/g, ch => String(ch.charCodeAt(0) - 1776))
        .replace(/[\s().-]/g, '');
    if (/[^\d+]/.test(v) || v.indexOf('+', 1) > 0) return '';
    if (v.startsWith('+')) v = v.slice(1);
    else if (v.startsWith('00')) v = v.slice(2);
    else if (/^01\d{9}$/.test(v)) v = '20' + v.slice(1);
    else if (/^1\d{9}$/.test(v)) v = '20' + v;
    return /^[1-9]\d{7,14}$/.test(v) ? v : '';
}

// ---- WhatsApp: record a send only after the manager confirms it, and keep a contact log ----
// wa.me only opens a chat. The app cannot see whether the manager pressed send inside WhatsApp, so it asks.
// The log is a communication log. It never holds money and no report reads it.
const WHATSAPP_LOG_LIMIT = 300;
const WHATSAPP_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** @type {Record<string, Promise<boolean>>} */
const whatsAppLogInserts = {};
let whatsAppLogWarned = false;

function getWhatsAppLogKey() {
    const buildingId = typeof activeBuildingId === 'undefined' ? 'default' : (activeBuildingId || 'default');
    return 'manzil:' + buildingId + ':whatsapp-log';
}

/** @returns {any[]} newest last */
function readWhatsAppLog() {
    try {
        const parsed = JSON.parse(localStorage.getItem(getWhatsAppLogKey()) || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
}

function writeWhatsAppLog(list) {
    try { localStorage.setItem(getWhatsAppLogKey(), JSON.stringify(list.slice(-WHATSAPP_LOG_LIMIT))); } catch { /* storage full or blocked: the database copy still covers it */ }
}

function newWhatsAppLogId() {
    try {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    } catch { /* fall through */ }
    return 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
}

async function pushWhatsAppLogRow(row, buildingId) {
    if (typeof currentUserRole === 'undefined' || currentUserRole !== 'manager' || !buildingId || typeof supabaseClient === 'undefined' || !WHATSAPP_UUID_PATTERN.test(row.id)) return false;
    try {
        const { data: sessionData } = await supabaseClient.auth.getSession();
        const userId = sessionData?.session?.user?.id;
        if (!userId) return false;
        const { error } = await supabaseClient.from('whatsapp_message_log').insert({
            id: row.id, building_id: buildingId, kind: row.kind,
            resident_id: WHATSAPP_UUID_PATTERN.test(String(row.residentId || '')) ? row.residentId : null,
            income_id: WHATSAPP_UUID_PATTERN.test(String(row.incomeId || '')) ? row.incomeId : null,
            receipt_ref: row.receiptRef ? String(row.receiptRef).slice(0, 64) : null,
            apartment: row.apartment ? String(row.apartment).slice(0, 40) : null,
            owner_name: row.ownerName ? String(row.ownerName).slice(0, 120) : null,
            phone: row.phone, result: row.result, created_by: userId
        });
        if (error) throw error;
        return true;
    } catch { return false; /* table missing or offline: the local copy keeps the record */ }
}

async function pushWhatsAppLogResult(id, result) {
    if (!WHATSAPP_UUID_PATTERN.test(String(id)) || typeof supabaseClient === 'undefined') return;
    try {
        const inserted = whatsAppLogInserts[id] ? await whatsAppLogInserts[id] : false;
        delete whatsAppLogInserts[id];
        if (!inserted) return;
        await supabaseClient.from('whatsapp_message_log').update({ result, updated_at: new Date().toISOString() }).eq('id', id);
    } catch { /* the local copy already has the answer */ }
}

/**
 * The log could not reach the server, so it lives on this device only. Inside the reminders sheet
 * the note belongs in the sheet's own flow: a bar over the sheet would sit on its title, and on a
 * phone the sheet covers the whole screen. Everywhere else it stays a toast.
 */
function showWhatsAppLogNotice() {
    const text = 'سجل الواتساب محفوظ على الجهاز ده، ومفيش واصل للسيرفر.';
    const host = typeof document !== 'undefined' && document.getElementById ? document.getElementById('arrearsReminderNotice') : null;
    const sheet = typeof document !== 'undefined' && document.getElementById ? document.getElementById('arrearsRemindersModal') : null;
    // The notice starts hidden inside the sheet, so its own visibility says nothing; the sheet does.
    const sheetOpen = !!(host && sheet && sheet.classList && !sheet.classList.contains('hidden'));
    if (!sheetOpen) {
        if (typeof toast === 'function') toast(text, 'error');
        return;
    }
    host.textContent = text;
    host.className = 'rounded-xl border border-rose-500/40 bg-rose-500/10 text-rose-200 text-xs font-bold p-3 leading-relaxed';
}

/** Writes the "opened" row. Returns its id. */
function logWhatsAppOpened(entry) {
    const buildingId = typeof activeBuildingId === 'undefined' ? null : activeBuildingId;
    const row = {
        id: newWhatsAppLogId(), kind: entry.kind, residentId: entry.residentId || '', incomeId: entry.incomeId || '',
        receiptRef: entry.receiptRef || '', apartment: entry.apartment || '', ownerName: entry.ownerName || '',
        phone: entry.phone, result: 'opened', at: new Date().toISOString()
    };
    const list = readWhatsAppLog();
    list.push(row);
    writeWhatsAppLog(list);
    whatsAppLogInserts[row.id] = pushWhatsAppLogRow(row, buildingId);
    whatsAppLogInserts[row.id].then(saved => {
        // Say so when the server copy failed: the record is then on this device only.
        if (saved || whatsAppLogWarned) return;
        whatsAppLogWarned = true;
        showWhatsAppLogNotice();
    });
    return row.id;
}

/** @param {string} id @param {'opened' | 'confirmed' | 'failed'} result */
function setWhatsAppLogResult(id, result) {
    const list = readWhatsAppLog();
    const row = list.find(item => item.id === id);
    if (row) { row.result = result; writeWhatsAppLog(list); }
    pushWhatsAppLogResult(id, result);
}

/**
 * Asks "was it really sent?" in the app once the manager is back from WhatsApp.
 * "Later" or closing the box records nothing more: the log keeps "opened" and the reminder stays "not yet".
 * @param {{kind: string, ownerName?: string, apartment?: string, label?: string}} entry
 * @param {(answer: 'confirmed' | 'failed') => void} onAnswer
 */
function askWhatsAppSent(entry, onAnswer) {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function' || !document.body) return false;
    // One bar per send: a manager who messages three owners in a row must still be able to answer
    // for the first two. Bars stack instead of the newest one wiping the earlier questions.
    // Inside the reminders sheet they belong to its flow, so they push the list down rather than
    // floating over the rows the manager still has to read.
    const stackId = 'whatsappSentStack';
    const inlineHost = document.getElementById ? document.getElementById('whatsappSentInline') : null;
    const sheet = document.getElementById ? document.getElementById('arrearsRemindersModal') : null;
    const inline = !!(inlineHost && sheet && sheet.classList && !sheet.classList.contains('hidden'));
    let stack = inline ? inlineHost : (document.getElementById ? document.getElementById(stackId) : null);
    if (!inline && (!stack || typeof stack.append !== 'function')) {
        stack = document.createElement('div');
        stack.id = stackId;
        stack.className = 'fixed inset-x-0 bottom-4 z-[90] flex flex-col items-center gap-2 px-4 pointer-events-none';
        document.body.append(stack);
    }
    const what = entry.label || (entry.kind === 'receipt' ? 'الإيصال' : entry.kind === 'report_decision' ? 'رسالة القرار' : 'التذكير');
    const who = [entry.ownerName, entry.apartment].filter(Boolean).join(' · ');
    const overlay = document.createElement('div');
    overlay.id = 'whatsappSentConfirm';
    // Not a blocking modal: a bar at the bottom. Everything behind it stays usable if the manager ignores it.
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-labelledby', 'whatsappSentConfirmTitle');
    overlay.className = inline ? 'flex justify-center w-full' : 'flex justify-center w-full pointer-events-none';
    const box = document.createElement('div');
    box.className = 'app-input border rounded-2xl p-3 w-full max-w-sm space-y-2 shadow-2xl pointer-events-auto';
    const title = document.createElement('p');
    title.id = 'whatsappSentConfirmTitle';
    title.className = 'text-xs font-bold leading-snug';
    title.textContent = (who ? who + ' — ' : '') + what + ' اتبعت في واتساب؟';
    // The explanation is worth its space once. Three of these bars on a phone would bury the screen.
    const hint = document.createElement('p');
    hint.className = 'text-xs leading-snug text-slate-400';
    hint.textContent = stack.children.length ? '' : 'التطبيق مش بيعرف لو ضغطت «إرسال» جوه واتساب، فبنسجّل على إجابتك.';
    if (!hint.textContent) hint.hidden = true;
    const row = document.createElement('div');
    row.className = 'grid grid-cols-3 gap-2';
    const onKey = event => { if (event.key === 'Escape') close(null); };
    const close = answer => {
        if (typeof document.removeEventListener === 'function') document.removeEventListener('keydown', onKey);
        overlay.remove();
        if (!inline && (!stack.children || !stack.children.length)) stack.remove();
        if (answer) onAnswer(answer);
    };
    const yes = document.createElement('button');
    yes.type = 'button';
    yes.className = 'min-h-11 rounded-xl bg-emerald-600 text-white text-xs font-bold';
    yes.textContent = 'أيوه';
    yes.setAttribute('aria-label', 'أيوه، اتبعت');
    yes.addEventListener('click', () => close('confirmed'));
    const no = document.createElement('button');
    no.type = 'button';
    no.className = 'min-h-11 rounded-xl app-input border text-xs font-bold';
    no.textContent = 'لا';
    no.setAttribute('aria-label', 'لا، ما اتبعتش');
    no.addEventListener('click', () => close('failed'));
    const later = document.createElement('button');
    later.type = 'button';
    later.className = 'min-h-11 rounded-xl text-xs text-slate-400';
    later.textContent = 'بعدين';
    later.addEventListener('click', () => close(null));
    row.append(yes, no, later);
    box.append(title, hint, row);
    overlay.append(box);
    stack.append(overlay);
    if (typeof document.addEventListener === 'function') document.addEventListener('keydown', onKey);
    return true;
}

/**
 * Opens WhatsApp, logs it as opened, and records the outcome only after the manager answers.
 * @param {{kind: 'receipt' | 'reminder' | 'report_decision', url: string, phone: string, residentId?: string, incomeId?: string, receiptRef?: string, apartment?: string, ownerName?: string, label?: string, log?: boolean, onResult?: (answer: 'confirmed' | 'failed') => void}} entry
 */
/** The same message opened twice within a moment is a double tap, not a second message. */
const WHATSAPP_REPEAT_WINDOW_MS = 2500;
let whatsAppLastOpen = { key: '', at: 0 };

/** مفتاح ثابت الحجم: نص الإعلان الطويل بيدخل الـurl، فبصمة قصيرة بدل النص كله في كل مقارنة. */
function whatsAppGuardKey(value) {
    const text = String(value || '');
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i += 1) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    return text.length + ':' + hash.toString(36);
}

function openWhatsAppWithLog(entry) {
    const key = [entry.kind, entry.residentId || '', entry.phone || '', whatsAppGuardKey(entry.url)].join('|');
    const now = Date.now();
    if (whatsAppLastOpen.key === key && now - whatsAppLastOpen.at < WHATSAPP_REPEAT_WINDOW_MS) {
        if (typeof toast === 'function') toast('الرسالة دي اتفتحت في واتساب دلوقتي — ما اتفتحتش تاني عشان ما تتبعتش مرتين.', 'info');
        return;
    }
    whatsAppLastOpen = { key, at: now };
    window.open(entry.url, '_blank', 'noopener,noreferrer');
    // مسارات المالك (تواصل/بلاغ دفعة/طلب رمز) بتحتاج الجارد بس: سجل الواتساب أداة مدير،
    // وكتابة صف منه من جلسة مالك بتفشل على RLS وتطلع تحذير ماله لازمة.
    if (entry.log === false) return;
    const id = logWhatsAppOpened(entry);
    askWhatsAppSent(entry, answer => {
        setWhatsAppLogResult(id, answer);
        if (typeof entry.onResult === 'function') entry.onResult(answer);
        if (typeof toast === 'function') {
            const label = entry.label || (entry.kind === 'receipt' ? 'الإيصال' : 'التذكير');
            if (answer === 'confirmed') toast('اتسجّل إن ' + label + ' اتبعت.', 'success');
            else toast('ما اتسجلش إن ' + label + ' اتبعت. تقدر تفتح واتساب تاني.', 'info');
        }
    });
}

function sendWhatsAppReminder(residentId) {
    if (!requireManager()) return;
    const resident = state.residents.find(item => item.id === residentId);
    if (!resident) return;
    const debt = calculateCumulativeDebt(residentId);
    if (!debt.count || !(Number(debt.totalDebt) > 0)) {
        toast('لا توجد متأخرات مستحقة لهذا المالك.', 'info');
        return;
    }
    const phone = cleanPhone(resident.phone);
    if (!phone) {
        toast('أضف رقم هاتف المالك أولاً لإرسال التذكير', 'error');
        return;
    }
    const message = renderReminderTemplate(getReminderMessageTemplate(), {
        name: resident.name || 'بكم',
        building: state.buildingName || 'العمارة',
        apartment: toArabicDigitsMessage(resident.apartmentNumber || '—'),
        month: messageMonthLabel(getCurrentMonth()),
        amount: fmtNumMessage(debt.totalDebt),
        count: fmtNumMessage(debt.count),
        count_label: arrearsMessageCountLabel(resident, debt.unpaidMonthDetails, debt.count),
        days: debt.daysOverdue ? fmtNumMessage(debt.daysOverdue) : '',
        duration: typeof formatOverdueDuration === 'function' ? formatOverdueDuration(debt.daysOverdue) : '',
        months: arrearsMonthsMessageLabel(debt.unpaidMonths)
    });
    openWhatsAppWithLog({
        kind: 'reminder', url: `https://wa.me/${phone}?text=${encodeURIComponent(message)}`, phone,
        residentId, apartment: String(resident.apartmentNumber || ''), ownerName: resident.name || '',
        onResult: answer => { if (answer === 'confirmed') markArrearsReminderSent(residentId); }
    });
}

/** How many unpaid months the message spells out before it summarizes; a long tail of months buries the amount inside WhatsApp. */
const ARREARS_MONTHS_IN_MESSAGE = 4;

/** "شهر، شهرين، 5 شهور، 12 شهر" — the spoken form used across the arrears copy. */
function arrearsMonthsCountLabel(count) {
    const n = Math.max(0, Math.round(Number(count) || 0));
    if (n === 1) return 'شهر';
    if (n === 2) return 'شهرين';
    if (n >= 3 && n <= 10) return fmtNumMessage(n) + ' شهور';
    return fmtNumMessage(n) + ' شهر';
}

/**
 * The months line of the reminder: every month when there are a few, otherwise the count and
 * the oldest one ("33 شهر، أقدمها يناير 2024"). Never claims a range, because a resident can
 * pay one month in the middle and leave older ones open.
 */
/**
 * الشهر جوه رسالة واتساب: اسم الشهر عربي والأرقام عربية-هندية، زي باقي شاشات التطبيق.
 * المخزّن YYYY-MM بيتحول لاسم شهر، وأي نص حر بيتسيب زي ما هو بأرقام عربية.
 */
function messageMonthLabel(value) {
    const raw = String(value ?? '').trim();
    if (!raw) return '';
    const label = /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(raw) && typeof monthKeyToLabel === 'function'
        ? monthKeyToLabel(raw)
        : raw;
    return typeof toArabicDigitsMessage === 'function' ? toArabicDigitsMessage(label) : label;
}

function arrearsMonthsMessageLabel(months) {
    const list = (Array.isArray(months) ? months : [])
        .map(month => String((month && typeof month === 'object' ? month.month : month) || '').trim())
        .filter(Boolean);
    const labels = list.map(month => messageMonthLabel(month));
    if (labels.length <= ARREARS_MONTHS_IN_MESSAGE) return labels.join('، ');
    // The count already sits in the amount line, so this only names the oldest month.
    return 'أقدمها ' + labels[0];
}

/** "دفعة جزئية، دفعتين جزئيتين، 3 دفعات جزئية" — months where something was paid but the month is still short. */
function arrearsPartialPaymentsLabel(count) {
    const n = Math.max(1, Math.round(Number(count) || 0));
    if (n === 1) return 'دفعة جزئية';
    if (n === 2) return 'دفعتين جزئيتين';
    if (n >= 3 && n <= 10) return fmtNumMessage(n) + ' دفعات جزئية';
    return fmtNumMessage(n) + ' دفعة جزئية';
}

/** How many of the late months already took a part payment. */
function arrearsPartialMonthsCount(resident, unpaidMonths) {
    if (!resident || typeof getMonthlyDueAmountForMonth !== 'function') return 0;
    return (Array.isArray(unpaidMonths) ? unpaidMonths : []).reduce((count, entry) => {
        const month = entry && typeof entry === 'object' ? entry.month : entry;
        const left = Number(entry && typeof entry === 'object' ? entry.amount : NaN);
        const due = Number(getMonthlyDueAmountForMonth(resident, month)) || 0;
        return count + (due > 0 && Number.isFinite(left) && left > 0 && left + 0.005 < due ? 1 : 0);
    }, 0);
}

/**
 * The count inside the message, in speech: "23 شهر", or "22 شهر ودفعة جزئية" when one of the
 * late months already took a part payment. The amount stays the exact outstanding total.
 */
function arrearsMessageCountLabel(resident, unpaidMonths, totalCount) {
    const partial = arrearsPartialMonthsCount(resident, unpaidMonths);
    const full = Math.max(0, Math.round(Number(totalCount) || 0) - partial);
    const fullLabel = full > 0 ? arrearsMonthsCountLabel(full) : '';
    if (!partial) return fullLabel;
    const partialLabel = arrearsPartialPaymentsLabel(partial);
    return fullLabel ? fullLabel + ' و' + partialLabel : partialLabel;
}

function buildArrearsReminderMessage(item) {
    const resident = item?.resident || {};
    const phone = cleanPhone(resident.phone);
    if (!phone) return null;
    const months = arrearsMonthsMessageLabel(item.unpaidMonths);
    const message = renderReminderTemplate(getReminderMessageTemplate(), {
        name: resident.name || 'بكم',
        building: state.buildingName || 'العمارة',
        apartment: toArabicDigitsMessage(resident.apartmentNumber || '—'),
        month: messageMonthLabel(getCurrentMonth()),
        amount: fmtNumMessage(item.totalDebt),
        count: fmtNumMessage(item.count),
        count_label: arrearsMessageCountLabel(resident, item.unpaidMonths, item.count),
        days: item.daysOverdue ? fmtNumMessage(item.daysOverdue) : '',
        duration: typeof formatOverdueDuration === 'function' ? formatOverdueDuration(item.daysOverdue) : '',
        months
    });
    const status = typeof getArrearsReminderStatus === 'function' ? getArrearsReminderStatus(resident.id) : { kind: 'none' };
    const finalMessage = status.kind === 'followup'
        ? 'تذكير تاني بعد رسالتنا ' + arrearsReminderDaysLabel(status.days) + '.\n' + message
        : message;
    return {
        residentId: resident.id,
        name: resident.name || '',
        apartment: resident.apartmentNumber || '',
        phone,
        amount: item.totalDebt,
        count: item.count,
        message: finalMessage,
        followUp: status.kind === 'followup',
        url: `https://wa.me/${phone}?text=${encodeURIComponent(finalMessage)}`
    };
}

const ARREARS_REMINDER_PAGE_SIZE = 8;
let arrearsReminderLimit = ARREARS_REMINDER_PAGE_SIZE;
/** @type {string} */
let arrearsReminderOnly = '';
/** @type {'all' | 'new' | 'followup'} */
let arrearsReminderFilter = 'all';

function getArrearsReminderSentKey() {
    const buildingId = typeof activeBuildingId === 'undefined' ? 'default' : (activeBuildingId || 'default');
    return 'manzil:' + buildingId + ':arrears-reminders-sent';
}

/** Marks other managers made, loaded from the database. Never trusted over a newer local mark. */
let arrearsReminderSentRemote = {};
let arrearsReminderSentRemoteBuilding = null;

/** @returns {Record<string, string>} resident id -> date (YYYY-MM-DD) the latest reminder was opened in WhatsApp, from this device or any manager */
function readArrearsReminderSent() {
    let local = {};
    try {
        const parsed = JSON.parse(localStorage.getItem(getArrearsReminderSentKey()) || '{}');
        local = parsed && typeof parsed === 'object' ? parsed : {};
    } catch { local = {}; }
    const buildingId = typeof activeBuildingId === 'undefined' ? null : activeBuildingId;
    const remote = arrearsReminderSentRemoteBuilding === buildingId ? arrearsReminderSentRemote : {};
    const merged = { ...remote };
    Object.keys(local).forEach(id => {
        if (!merged[id] || String(local[id]) > String(merged[id])) merged[id] = local[id];
    });
    return merged;
}

async function loadArrearsRemindersSent() {
    if (typeof currentUserRole === 'undefined' || currentUserRole !== 'manager' || typeof activeBuildingId === 'undefined' || !activeBuildingId || typeof supabaseClient === 'undefined') return;
    const buildingId = activeBuildingId;
    try {
        const next = {};
        // The API returns at most 1000 rows per request; read every page.
        for (let offset = 0; ; offset += 1000) {
            const { data, error } = await supabaseClient.from('arrears_reminders_sent')
                .select('resident_id,sent_on')
                .eq('building_id', buildingId)
                .order('resident_id', { ascending: true })
                .range(offset, offset + 999);
            if (error) throw error;
            const page = data || [];
            page.forEach(row => { next[row.resident_id] = String(row.sent_on).slice(0, 10); });
            if (page.length < 1000) break;
        }
        if (activeBuildingId !== buildingId) return;
        arrearsReminderSentRemote = next;
        arrearsReminderSentRemoteBuilding = buildingId;
    } catch { /* table missing or offline: local marks keep working */ }
}

async function pushArrearsReminderSent(residentId, day) {
    if (typeof currentUserRole === 'undefined' || currentUserRole !== 'manager' || typeof activeBuildingId === 'undefined' || !activeBuildingId || typeof supabaseClient === 'undefined') return;
    // Capture the building before any await: switching buildings must not redirect this write.
    const buildingId = activeBuildingId;
    try {
        const { data: sessionData } = await supabaseClient.auth.getSession();
        const userId = sessionData?.session?.user?.id;
        if (!userId) return;
        const { error } = await supabaseClient.from('arrears_reminders_sent').upsert({
            building_id: buildingId, resident_id: residentId, sent_on: day, sent_by: userId, updated_at: new Date().toISOString()
        }, { onConflict: 'building_id,resident_id' });
        if (error) throw error;
        if (arrearsReminderSentRemoteBuilding === buildingId) arrearsReminderSentRemote[residentId] = day;
    } catch { /* the local mark already covers this device */ }
}

function markArrearsReminderSent(residentId) {
    const day = appDayKey();
    let local = {};
    try {
        const parsed = JSON.parse(localStorage.getItem(getArrearsReminderSentKey()) || '{}');
        local = parsed && typeof parsed === 'object' ? parsed : {};
    } catch { local = {}; }
    local[residentId] = day;
    try { localStorage.setItem(getArrearsReminderSentKey(), JSON.stringify(local)); } catch { /* storage full or blocked: the mark is only a convenience */ }
    pushArrearsReminderSent(residentId, day);
}

const ARREARS_FOLLOWUP_DAYS = 3;

/**
 * Where one late apartment stands after the last reminder, from what the app already knows:
 * none (never reminded), waiting (reminded less than 3 days ago), followup (3+ days, nothing paid since),
 * partial (paid something since the reminder, still late). Payments dated after the reminder day count as "since".
 */
function getArrearsReminderStatus(residentId, now = appNow()) {
    const last = readArrearsReminderSent()[residentId];
    if (!last) return { kind: 'none', days: 0, last: '' };
    const todayKey = appDayKey(now);
    const days = Math.max(0, Math.round((Date.parse(todayKey) - Date.parse(last)) / 86400000));
    const paidSince = (Array.isArray(state.income) ? state.income : []).some(row =>
        row.residentId === residentId && String(row.date || '').slice(0, 10) > last);
    if (paidSince) return { kind: 'partial', days, last };
    return { kind: days >= ARREARS_FOLLOWUP_DAYS ? 'followup' : 'waiting', days, last };
}

function arrearsReminderDaysLabel(days) {
    if (days <= 0) return 'النهارده';
    if (days === 1) return 'من يوم';
    if (days === 2) return 'من يومين';
    return 'من ' + fmtNumMessage(days) + ' أيام';
}

/** Late apartments that were reminded 3+ days ago and have paid nothing since. */
function getArrearsFollowUps(report, now = appNow()) {
    return (report?.residents || [])
        .map(item => ({ item, status: getArrearsReminderStatus(item.resident?.id, now) }))
        .filter(entry => entry.status.kind === 'followup')
        .sort((a, b) => b.status.days - a.status.days);
}

function arrearsReminderTodayKey() {
    return appDayKey();
}

function hasCustomReminderTemplate() {
    if (state.reminderMessageTemplate !== null && state.reminderMessageTemplate !== undefined) return String(state.reminderMessageTemplate).trim() !== '';
    try { return String(localStorage.getItem(getReminderTemplateKey()) || '').trim() !== ''; } catch { return false; }
}

/** Tone picker above the list: three buttons, disabled while a custom message from Settings is in use. */
function renderArrearsReminderTonePicker() {
    const host = document.getElementById('arrearsReminderTone');
    if (!host) return;
    const custom = hasCustomReminderTemplate();
    const current = getReminderTone();
    const buttons = Object.keys(REMINDER_TONES).map(key => {
        const tone = REMINDER_TONES[key];
        const active = !custom && key === current;
        return '<button type="button" role="radio" aria-checked="' + (active ? 'true' : 'false') + '" data-reminder-tone="' + key + '"' + (custom ? ' disabled' : '')
            + ' data-on="click" data-action="setArrearsReminderTone" data-args=\'' + esc(JSON.stringify([String(key)])) + '\' class="min-h-11 rounded-xl border text-xs font-bold px-2 ' + (active ? 'bg-emerald-600 text-white border-emerald-500' : 'app-input') + (custom ? ' opacity-50' : '') + '">'
            + esc(tone.label) + '<span class="block text-xs font-normal opacity-90">' + esc(tone.hint) + '</span></button>';
    }).join('');
    host.innerHTML = '<p class="text-xs font-bold mb-1">نبرة الرسالة</p><div role="radiogroup" aria-label="نبرة الرسالة" class="grid grid-cols-3 gap-2">' + buttons + '</div>'
        + (custom ? '<p class="text-xs text-amber-400 mt-1">عندك رسالة مخصصة في الإعدادات، وهي اللي بتتبعت. امسحها عشان تختار نبرة.</p>' : '');
}

function setArrearsReminderTone(tone) {
    if (!requireManager()) return;
    if (hasCustomReminderTemplate()) return;
    if (!setReminderTone(tone)) {
        toast('تعذر حفظ النبرة على الجهاز.', 'error');
        return;
    }
    renderArrearsReminderRows();
}

function renderArrearsReminderFilters(counts, visible) {
    const host = document.getElementById('arrearsReminderFilters');
    if (!host) return;
    if (!visible) { host.innerHTML = ''; return; }
    const chips = [['all', 'كلهم'], ['new', 'لسه ما اتذكّروش'], ['followup', 'محتاجين متابعة']].map(([key, label]) => {
        const active = arrearsReminderFilter === key;
        return '<button type="button" role="radio" aria-checked="' + (active ? 'true' : 'false') + '" data-reminder-filter="' + key + '" data-on="click" data-action="setArrearsReminderFilter" data-args=\'' + esc(JSON.stringify([String(key)])) + '\' class="min-h-11 rounded-xl border text-xs font-bold px-1 ' + (active ? 'bg-emerald-600 text-white border-emerald-500' : 'app-input') + '">'
            + esc(label) + ' <span class="opacity-90">' + fmtNum(counts[key] || 0) + '</span></button>';
    }).join('');
    host.innerHTML = '<div role="radiogroup" aria-label="تصفية التذكيرات" class="grid grid-cols-3 gap-2">' + chips + '</div>';
}

function setArrearsReminderFilter(filter) {
    if (!['all', 'new', 'followup'].includes(filter)) return;
    arrearsReminderFilter = filter;
    arrearsReminderLimit = ARREARS_REMINDER_PAGE_SIZE;
    renderArrearsReminderRows();
}

/**
 * Apartments for the automatic reminder views (the reminders list and the dashboard card): the arrears report
 * without suspended («معلّقة») apartments, even when they still owe from before the suspension.
 * The manager can still send one by hand from the apartment card.
 */
function getAutomaticArrearsReminderReport() {
    const report = typeof buildArrearsReport === 'function' ? buildArrearsReport({}) : { residents: [] };
    const suspended = item => typeof isResidentBillingSuspendedNow === 'function' && isResidentBillingSuspendedNow(item.resident);
    return { ...report, residents: (report.residents || []).filter(item => !suspended(item)) };
}

function renderArrearsReminderRows() {
    renderArrearsReminderTonePicker();
    const host = document.getElementById('arrearsRemindersList');
    const summary = document.getElementById('arrearsRemindersSummary');
    if (!host) return;
    // One consolidated view: every late apartment, whatever the arrears report is filtered to on screen.
    const report = getAutomaticArrearsReminderReport();
    const scoped = (report.residents || []).filter(item => !arrearsReminderOnly || item.resident?.id === arrearsReminderOnly);
    const statusOf = item => getArrearsReminderStatus(item.resident?.id);
    const counts = {
        all: scoped.length,
        new: scoped.filter(item => statusOf(item).kind === 'none').length,
        followup: scoped.filter(item => statusOf(item).kind === 'followup').length
    };
    renderArrearsReminderFilters(counts, !arrearsReminderOnly);
    const items = scoped.filter(item => {
        if (arrearsReminderOnly || arrearsReminderFilter === 'all') return true;
        const kind = statusOf(item).kind;
        return arrearsReminderFilter === 'new' ? kind === 'none' : kind === 'followup';
    });
    const sent = readArrearsReminderSent();
    const today = arrearsReminderTodayKey();
    if (summary) {
        const withPhone = items.filter(item => cleanPhone(item.resident?.phone)).length;
        summary.textContent = items.length
            ? arrearsLateApartmentsLabel(items.length) + ' · ' + (withPhone === items.length ? 'كلهم برقم هاتف' : fmtNum(withPhone) + ' برقم هاتف')
            : '';
    }
    if (!items.length) {
        const emptyText = arrearsReminderFilter === 'followup' && scoped.length ? 'مفيش حد محتاج متابعة دلوقتي.'
            : arrearsReminderFilter === 'new' && scoped.length ? 'كلهم اتذكّروا.'
                : 'لا توجد متأخرات لإرسال تذكير بها.';
        host.innerHTML = '<div class="ds-state ds-state--inline"><p class="ds-state__text">' + esc(emptyText) + '</p></div>';
        return;
    }
    const shown = items.slice(0, arrearsReminderLimit);
    host.innerHTML = shown.map(item => {
        const built = buildArrearsReminderMessage(item);
        const resident = item.resident || {};
        const id = esc(String(resident.id || ''));
        const title = esc(resident.name || 'مالك') + ' · شقة ' + esc(toArabicDigits(String(resident.apartmentNumber || '—')));
        const meta = fmtNum(item.totalDebt) + ' ج.م · ' + displayMonth(arrearsMonthsCountLabel(item.count));
        const doneToday = sent[resident.id] === today;
        const reminded = statusOf(item);
        const status = doneToday ? '<span class="text-emerald-400 text-xs font-bold">أُرسل اليوم</span>'
            : reminded.kind === 'followup' ? '<span class="text-amber-400 text-xs font-bold">اتذكّر ' + esc(displayMonth(arrearsReminderDaysLabel(reminded.days))) + ' ولسه ما دفعش</span>'
                : reminded.kind === 'partial' ? '<span class="text-sky-400 text-xs font-bold">دفع جزء بعد التذكير</span>'
                    : sent[resident.id] ? '<span class="text-slate-500 text-xs">اتذكّر ' + esc(displayMonth(arrearsReminderDaysLabel(reminded.days))) + '</span>' : '';
        const action = built
            ? '<button type="button" data-reminder-send="' + id + '" data-on="click" data-action="sendArrearsReminderFor" data-args=\'' + esc(JSON.stringify([String(id)])) + '\' class="min-h-11 px-3 rounded-xl bg-emerald-600 text-white text-xs font-bold"><i class="fa-brands fa-whatsapp ml-1" aria-hidden="true"></i>' + (reminded.kind === 'followup' ? 'تذكير تاني' : doneToday ? 'إعادة' : 'إرسال') + '</button>'
            : '<span class="text-xs text-amber-400">بلا رقم هاتف</span>';
        const preview = built
            ? '<button type="button" data-on="click" data-action="toggleArrearsReminderPreview" data-pass="element" aria-expanded="false" class="min-h-11 min-w-11 rounded-xl app-input border text-xs" aria-label="عرض نص الرسالة"><i class="fa-solid fa-eye" aria-hidden="true"></i></button>'
            : '';
        return '<div class="arrears-reminder-row app-input border rounded-2xl p-3" data-reminder-row="' + id + '">'
            + '<div class="flex items-center gap-2 justify-between">'
            + '<div class="min-w-0"><p class="text-sm font-bold truncate">' + title + '</p><p class="text-xs text-slate-400">' + meta + ' ' + status + '</p></div>'
            + '<div class="flex items-center gap-2 shrink-0">' + preview + action + '</div></div>'
            + (built ? '<pre class="arrears-reminder-text hidden mt-2 text-xs whitespace-pre-wrap leading-relaxed text-slate-300 font-sans">' + esc(built.message) + '</pre>' : '')
            + '</div>';
    }).join('');
    const rest = items.length - shown.length;
    if (rest > 0) {
        host.insertAdjacentHTML('beforeend', '<button type="button" data-on="click" data-action="showMoreArrearsReminders" class="min-h-11 w-full rounded-xl app-input border text-xs font-bold">عرض ' + fmtNum(rest) + ' أخرى</button>');
    }
}

/** Dashboard card: shows from the first overdue day (due day + grace) when late apartments exist. */
/** "شقة متأخرة" in speech form: شقة، شقتين، 3 شقق (3 to 10), 11 شقة. */
const OVERDUE_APARTMENT_FORMS = { zero: 'لا شقق متأخرة', one: 'شقة متأخرة', two: 'شقتين متأخرتين', few: 'شقق متأخرة', many: 'شقة متأخرة' };
function arrearsLateApartmentsLabel(count) {
    const n = Math.max(0, Math.round(Number(count) || 0));
    return arabicCount(n, OVERDUE_APARTMENT_FORMS);
}

function renderDashboardRemindersCard() {
    const card = document.getElementById('dashboardRemindersCard');
    if (!card) return;
    const text = document.getElementById('dashboardRemindersText');
    const report = currentUserRole === 'manager' ? getAutomaticArrearsReminderReport() : { residents: [] };
    const everyone = report.residents || [];
    if (!everyone.length) { card.classList.add('hidden'); return; }
    const late = everyone.filter(item => cleanPhone(item.resident?.phone));
    const noPhone = everyone.length - late.length;
    const sent = readArrearsReminderSent();
    const today = arrearsReminderTodayKey();
    const pending = late.filter(item => sent[item.resident?.id] !== today).length;
    const followUps = late.filter(item => getArrearsReminderStatus(item.resident?.id).kind === 'followup').length;
    if (text) {
        // The count is every late apartment, the same number the reminders list shows. Apartments
        // with no phone number cannot be reminded, so they are called out instead of silently dropped.
        const parts = [arrearsLateApartmentsLabel(everyone.length)];
        parts.push(late.length
            ? (pending ? fmtNum(pending) + ' لم يُرسل لها تذكير اليوم' : 'تم إرسال تذكير للجميع اليوم')
            : 'مفيش رقم هاتف مسجل لأي منهم');
        if (followUps) parts.push(fmtNum(followUps) + ' محتاجين متابعة');
        if (noPhone && late.length) parts.push(fmtNum(noPhone) + ' بلا رقم هاتف');
        text.textContent = parts.join(' · ');
    }
    // When no late apartment has a phone number there is nothing to open: send the manager to add
    // the numbers instead of to an empty reminder list.
    const reminderAction = card.querySelector('button[data-action]');
    if (reminderAction) {
        const needsNumbers = everyone.length > 0 && late.length === 0;
        reminderAction.textContent = needsNumbers ? 'ضيف أرقام الملاك' : 'افتح القائمة';
        reminderAction.setAttribute('data-action', needsNumbers ? 'switchTab' : 'openArrearsRemindersList');
        reminderAction.setAttribute('data-args', needsNumbers ? '["residents"]' : '[""]');
    }
    card.classList.remove('hidden');
}

function toggleArrearsReminderPreview(button) {
    const row = button.closest('[data-reminder-row]');
    const text = row?.querySelector('.arrears-reminder-text');
    if (!text) return;
    const open = text.classList.toggle('hidden') === false;
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function showMoreArrearsReminders() {
    arrearsReminderLimit += ARREARS_REMINDER_PAGE_SIZE;
    renderArrearsReminderRows();
}

/** One-tap send: opens WhatsApp with the filled message for one apartment. Nothing is sent until the manager presses send inside WhatsApp; the reminder is marked only after the manager confirms it was sent. */
function sendArrearsReminderFor(residentId) {
    if (!requireManager()) return;
    const report = typeof buildArrearsReport === 'function' ? buildArrearsReport({}) : { residents: [] };
    const item = (report.residents || []).find(entry => entry.resident?.id === residentId);
    const built = item ? buildArrearsReminderMessage(item) : null;
    if (!built) {
        toast('تعذر تجهيز الرسالة: لا توجد متأخرات أو رقم هاتف لهذه الشقة.', 'error');
        return;
    }
    openWhatsAppWithLog({
        kind: 'reminder', url: built.url, phone: built.phone,
        residentId, apartment: String(built.apartment || ''), ownerName: built.name || '',
        onResult: answer => {
            if (answer === 'confirmed') markArrearsReminderSent(residentId);
            renderArrearsReminderRows();
            renderDashboardRemindersCard();
        }
    });
}

/** Opens the reminders list for every late apartment, or only for one when residentId is given. */
function openArrearsRemindersList(residentId = '') {
    if (!requireManager()) return false;
    arrearsReminderOnly = String(residentId || '');
    arrearsReminderFilter = 'all';
    arrearsReminderLimit = ARREARS_REMINDER_PAGE_SIZE;
    renderArrearsReminderRows();
    const notice = typeof document !== 'undefined' && document.getElementById ? document.getElementById('arrearsReminderNotice') : null;
    if (notice) { notice.className = 'hidden'; notice.textContent = ''; whatsAppLogWarned = false; }
    openModal('arrearsRemindersModal');
    return true;
}

function sendBulkArrearsReminders() {
    openArrearsRemindersList('');
}


/**
 * نص إيصال الاستلام: المصدر الوحيد للنص اللي بيتبعت للمالك على واتساب،
 * والمعاينة في الإعدادات بتتولّد منه هو نفسه — فمفيش نسختين يقدروا يختلفوا.
 * كل رقم بيقراه إنسان عربي-هندي؛ رقم الإيصال بس بيفضل لاتيني لأنه معرّف بيتنسخ.
 */
function composeIncomeReceiptMessage(resident, payment, relatedPayments, options) {
    const opts = options || {};
    const rows = (Array.isArray(relatedPayments) && relatedPayments.length) ? relatedPayments : [payment];
    const purposeLabelFor = item => typeof getIncomePurposeLabel === 'function'
        ? getIncomePurposeLabel(item.purposeCode)
        : 'اشتراك شهري';
    const cashAccountLabelFor = item => typeof getCashAccountLabel === 'function'
        ? getCashAccountLabel(item.cashAccountCode || 'main')
        : '';
    const purposeLabels = Array.from(new Set(rows.map(purposeLabelFor)));
    const purposeLabel = purposeLabels.length === 1 ? purposeLabels[0] : 'دفعة مختلطة';
    const cashAccountLabels = Array.from(new Set(rows.map(cashAccountLabelFor))).filter(Boolean);
    const priorRows = typeof receiptPriorBalanceRows === 'function'
        ? receiptPriorBalanceRows({ payments: rows, date: payment.date }, resident)
        : [];
    const monthText = value => typeof displayMonth === 'function' ? displayMonth(value) : String(value ?? '');
    const details = rows.map(item =>
        `• ${purposeLabelFor(item)} · ${monthText(item.month)}: ${fmtNumMessage(item.amount)} ج.م`
    ).concat(priorRows.flatMap(row => [
        `• تسوية رصيد سابق (غير نقدي) · ${monthText(row.month)}: ${fmtNumMessage(row.amount)} ج.م`,
        typeof receiptPriorBalanceMonthLine === 'function' ? receiptPriorBalanceMonthLine({ ...row, month: monthText(row.month) }) : ''
    ].filter(Boolean))).join('\n');
    // «الشقة: ١٢» مش «الشقة: شقة ١٢» — الكلمة مكتوبة في التسمية أصلاً.
    const apartmentText = String(resident.apartmentNumber ?? '').trim().replace(/^شقة\s*/, '') || '—';
    const apartmentLabel = typeof toArabicDigitsMessage === 'function'
        ? toArabicDigitsMessage(apartmentText)
        : apartmentText;
    const notes = Array.from(new Set(rows.map(item => {
        if (typeof stripIncomeBatchNote === 'function') return stripIncomeBatchNote(item.notes);
        const text = String(item.notes || '').trim();
        const match = text.match(/^دفعة موزعة\s+[A-Z0-9]+\s+\(\d+\/\d+\)(?:\s*·\s*([\s\S]*))?$/i);
        return match ? String(match[1] || '').trim() : text;
    }).filter(Boolean)));
    const total = rows.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const reference = opts.reference || (typeof incomeReceiptReference === 'function' ? incomeReceiptReference(payment) : '');
    const thankYou = opts.thankYou || (typeof getReceiptThankYouMessage === 'function' ? getReceiptThankYouMessage() : '');
    return [
        `إيصال استلام — ${state.buildingName || 'العمارة'}`,
        '',
        `مرحباً ${resident.name || 'بكم'}،`,
        `نؤكد استلام تحصيل «${purposeLabel}» بنجاح.`,
        `الشقة: ${apartmentLabel}`,
        `${priorRows.length ? 'المستلم نقداً' : 'المبلغ المستلم'}: ${fmtNumMessage(total)} ج.م`,
        `طريقة الدفع: ${getIncomePaymentMethodLabel(payment.paymentMethod)}`,
        ...(cashAccountLabels.length ? [`الصندوق: ${cashAccountLabels.join('، ')}`] : []),
        'تفاصيل التحصيل:',
        details,
        ...(notes.length ? [`ملاحظات الدفع: ${notes.join(' · ')}`] : []),
        `تاريخ الاستلام: ${formatDate(payment.date)}`,
        `رقم الإيصال: ${reference}`,
        '',
        thankYou
    ].join('\n');
}

function sendIncomeReceiptOnWhatsApp(incomeId) {
    if (!requireManager()) return;
    const payment = state.income.find(item => item.id === incomeId);
    if (!payment) {
        toast('تعذر العثور على التحصيل. حدّث السجل ثم حاول مرة أخرى.', 'error');
        return;
    }
    const resident = state.residents.find(item => item.id === payment.residentId);
    if (!resident) {
        toast('بيانات الشقة غير متاحة لهذا التحصيل.', 'error');
        return;
    }
    const phone = cleanPhone(resident.phone);
    if (!phone) {
        toast('أضف رقم هاتف المالك أولاً لإرسال الإيصال.', 'error');
        return;
    }

    const reference = incomeReceiptReference(payment);
    const isBatch = /دفعة موزعة\s+[A-Z0-9]+/i.test(String(payment.notes || ''));
    const relatedPayments = isBatch
        ? state.income.filter(item =>
            item.residentId === payment.residentId &&
            item.date === payment.date &&
            String(item.notes || '').startsWith('دفعة موزعة ' + reference + ' (')
        )
        : [payment];
    relatedPayments.sort((a, b) => {
        const order = item => {
            const match = String(item.notes || '').match(/\((\d+)\//);
            return Number(match?.[1] || 0);
        };
        return order(a) - order(b);
    });

    const apartmentLabel = typeof formatApartmentLabelMessage === 'function'
        ? formatApartmentLabelMessage(resident.apartmentNumber)
        : String(resident.apartmentNumber ?? '').trim();
    const message = composeIncomeReceiptMessage(resident, payment, relatedPayments, {
        reference, thankYou: getReceiptThankYouMessage()
    });

    openWhatsAppWithLog({
        kind: 'receipt', url: `https://wa.me/${phone}?text=${encodeURIComponent(message)}`, phone,
        residentId: resident.id, incomeId: payment.id, receiptRef: reference,
        apartment: apartmentLabel, ownerName: resident.name || ''
    });
}
