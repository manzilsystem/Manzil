// @ts-check
/**
 * بلاغات دفعات المالك — طابور قرار المدير داخل تقرير المتأخرات.
 *
 * البلاغ نفسه مايسجلش دفعة: القبول بيسجّل الدفعة بنفس نواة التحصيل
 * (`submitIncomePayment`) فبتمر بنفس الفحوصات والتوزيع والخزنة، وبعدها بيربط
 * البلاغ بصفوف الدفعة اللي اتسجلت فعلاً عبر `accept_owner_payment_report`.
 * الرفض قرار بس، صفر أثر مالي.
 *
 * لو الدفعة اتسجلت والربط فشل (شبكة/سباق مع مدير تاني)، بنسيب معرّفات الصفوف
 * في الذاكرة وبنعرض «إعادة الربط» — من غير ما نسجل دفعة تانية بالغلط.
 */

const OWNER_REPORT_COLUMNS = 'id,building_id,resident_id,month,amount,method,note,photo_path,status,reported_by,decided_by,decided_at,decision_reason,created_at';
const OWNER_REPORTS_LIMIT = 40;
const OWNER_REPORT_PENDING_LOG_LIMIT = 20;
/** معرّف صف في سجل واتساب أو بلاغ — بنفس شكل uuid. */
const OWNER_REPORT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OWNER_REPORT_STATUS_LABELS = Object.freeze({ pending: 'معلّق', accepted: 'مقبول', rejected: 'مرفوض' });
const OWNER_REPORT_STATUS_TONES = Object.freeze({ pending: 'amber', accepted: 'emerald', rejected: 'rose' });
const OWNER_REPORT_ERROR_MESSAGES = Object.freeze({
    not_found: 'البلاغ مش موجود.',
    not_manager: 'حسم البلاغ متاح لمدير العمارة بس.',
    self_decision: 'مينفعش تحسم بلاغ أنت اللي أبلغت عنه.',
    not_pending: 'البلاغ اتحسم قبل كده.',
    income_required: 'القبول محتاج دفعة مسجلة.',
    income_mismatch: 'الدفعة المسجلة مش على نفس الشقة.',
    amount_mismatch: 'مبلغ الدفعة المسجلة مش مطابق لمبلغ البلاغ.',
    income_already_linked: 'الدفعة دي مربوطة ببلاغ تاني.',
    income_duplicate: 'نفس الدفعة مكررة في الطلب.',
    income_null: 'فيه معرّف دفعة غير صالح.',
    too_many_incomes: 'عدد الدفعات أكبر من المسموح.'
});

/** @type {any[]} */
let ownerReportsCache = [];
/**
 * قرارات اتسجّلت في سجل واتساب ومستنية رقم الساكن (kind = report_decision، result = pending).
 * التريجر بيكتبها لما المالك يبقى بلا حساب بوابة وبلا رقم، عشان القرار مايضيعش.
 * @type {{log: any, report: any|null}[]}
 */
let ownerPendingDecisionsCache = [];
/**
 * عدّاد تاب التقارير: عدد صفوف القرارات المستنية في السجل (report_decision + pending).
 * مصدره نفس صفوف الطابور، لكن بيتملى بقراءة عدد بس عشان الرقم يفضل صح بعد حد ٢٠ صف.
 * @type {number}
 */
let ownerPendingDecisionCount = 0;
/** @type {Map<string, string[]>} reportId → income ids المقروءة من السيرفر */
let ownerReportsLinks = new Map();
/** @type {Map<string, string[]>} reportId → income ids اتسجلت والربط لسه ما تمّش */
const ownerReportsRecorded = new Map();
/** البلاغ اللي فاتح عليه خانة سبب الرفض. */
let ownerReportsRejecting = '';
let ownerReportsBusy = false;
/** @type {Promise<void> | null} */
let ownerReportsLoading = null;

function ownerReportStatusLabel(status) {
    return OWNER_REPORT_STATUS_LABELS[String(status || '')] || 'غير معروف';
}

/** رسالة عربية من كود الخطأ اللي RPC بيرفعه، بدل نص إنجليزي خام في وش المدير. */
function ownerReportErrorMessage(error) {
    const raw = String(error?.message || error?.details || '').trim();
    const code = raw.split(/[\s:]+/).find(part => Object.prototype.hasOwnProperty.call(OWNER_REPORT_ERROR_MESSAGES, part));
    return code ? OWNER_REPORT_ERROR_MESSAGES[code] : 'تعذر تنفيذ القرار؛ جرّب تاني.';
}

function ownerReportsCurrentUserId() {
    return typeof activeSession !== 'undefined' && typeof activeSession?.user?.id === 'string'
        ? activeSession.user.id
        : '';
}

function ownerReportResident(report) {
    return state.residents.find(item => item.id === report?.resident_id) || null;
}

function ownerReportApartmentLabel(report) {
    const resident = ownerReportResident(report);
    if (!resident) return 'شقة —';
    const apartment = String(resident.apartmentNumber || '—');
    const label = typeof formatApartmentLabelArabic === 'function' ? formatApartmentLabelArabic(apartment) : 'شقة ' + apartment;
    return label + (resident.name ? ' · ' + String(resident.name) : '');
}

/** البلاغ بيخزّن الشهر كـYYYY-MM؛ الشاشة بتتعامل بلافتة الشهر. */
function ownerReportMonthLabel(report) {
    const key = String(report?.month || '').trim();
    return key ? (monthKeyToLabel(key) || key) : '';
}

/** لافتة الشهر للعرض بس. `ownerReportMonthLabel` يفضل لاتيني لأنه مفتاح للدفعة والشهر. */
function ownerReportMonthDisplay(month) {
    const label = String(month || '');
    if (!label) return '';
    return typeof displayMonth === 'function' ? displayMonth(label) : label;
}

function ownerReportMethodLabel(report) {
    const method = String(report?.method || '');
    return Object.prototype.hasOwnProperty.call(INCOME_PAYMENT_METHOD_LABELS, method)
        ? INCOME_PAYMENT_METHOD_LABELS[method]
        : '';
}

/** بصمة البلاغ في ملاحظة الدفعة: أول ٨ حروف من المعرّف. */
function ownerReportIncomeMarker(report) {
    return 'بلاغ ' + String(report?.id || '').slice(0, 8);
}

/**
 * الدفعة اللي اتسجلت قبل كده لنفس البلاغ. المصدر الحقيقي `state.income`
 * (ملاحظة الدفعة فيها «بلاغ <id8>»)، مش الذاكرة: اللي في الذاكرة بيضيع مع أي
 * reload، والاعتماد عليه لوحده كان بيسمح بتسجيل دفعة تانية لنفس البلاغ.
 */
function ownerReportRecordedIds(report) {
    const key = String(report?.id || '');
    const known = ownerReportsRecorded.get(key) || [];
    if (known.length) return known;
    const marker = ownerReportIncomeMarker(report);
    const ids = (Array.isArray(state.income) ? state.income : [])
        .filter(row => String(row?.notes || '').includes(marker))
        .map(row => String(row.id));
    if (ids.length) ownerReportsRecorded.set(key, ids);
    return ids;
}

/** ملاحظة الدفعة اللي بتتحفظ مع صف التحصيل: بتقول منين جاءت ومن إيه. */
/**
 * ملاحظة الدفعة اللي بتتحفظ مع صف التحصيل. **بتبدأ ببصمة البلاغ «بلاغ <id8>»**
 * عشان فحص الدفعة المكررة يلاقيها مهما كان طول ملاحظة المالك: القص بياخد من
 * آخر النص، فلو البصمة في الآخر كانت بتضيع مع ملاحظة طويلة.
 * تنبيه: لو حد عدّل ملاحظة الدفعة يدويًا وشال البصمة، الحماية دي بتسقط.
 */
function ownerReportIncomeNote(report) {
    const marker = ownerReportIncomeMarker(report);
    const head = [marker, 'قبول بلاغ دفعة المالك'];
    const month = ownerReportMonthLabel(report);
    if (month) head.push('شهر ' + month);
    if (report?.photo_path) head.push('مع البلاغ صورة');
    const prefix = head.join(' — ');
    const ownerNote = String(report?.note || '').trim();
    const label = ' — ملاحظة المالك: ';
    const room = 500 - prefix.length - label.length;
    if (!ownerNote || room <= 0) return prefix.slice(0, 500);
    return prefix + label + ownerNote.slice(0, room);
}

/**
 * القيم اللي بتدخل نواة التحصيل لما المدير يقبل البلاغ.
 * purpose = 'subscription' لما الشهر معروف والمبلغ مطابق، وإلا 'other' (دفعة بنفس المبلغ).
 */
function ownerReportIncomeInput(report, purpose) {
    const month = ownerReportMonthLabel(report);
    const method = String(report?.method || '');
    const subscription = purpose === 'subscription' && Boolean(month);
    return {
        residentId: String(report?.resident_id || ''),
        amount: Number(report?.amount),
        notes: ownerReportIncomeNote(report),
        paymentMethod: Object.prototype.hasOwnProperty.call(INCOME_PAYMENT_METHOD_LABELS, method) ? method : 'cash',
        purpose: subscription ? 'subscription' : 'other',
        settlementAdjustment: null,
        selectedMonths: subscription ? [month] : [],
        month: month || getCurrentMonth(),
        cashAccountCode: 'main',
        extraLines: []
    };
}

/** بطاقة بلاغ واحدة. بلاغ مقبول من غير روابط بيتعرض عادي — الحالة مش شرط للربط. */
function ownerReportCardHtml(report) {
    const status = String(report?.status || 'pending');
    const tone = OWNER_REPORT_STATUS_TONES[status] || 'amber';
    const links = ownerReportsLinks.get(report.id) || [];
    const recorded = ownerReportRecordedIds(report);
    const pending = status === 'pending';
    const args = esc(JSON.stringify([String(report.id)]));
    const month = ownerReportMonthLabel(report);
    const method = ownerReportMethodLabel(report);
    const meta = [
        'بلاغ دفعة',
        month ? 'شهر ' + ownerReportMonthDisplay(month) : 'من غير شهر محدد',
        method,
        'بلّغ ' + formatDate(report.created_at)
    ].filter(Boolean).join(' · ');
    const note = String(report?.note || '').trim();
    // صورة إثبات الدفع اللي رفعها المالك: مصغّرة في الكارت وضغطة واحدة تفتحها بالحجم الكامل.
    const photoPath = String(report?.photo_path || '').trim();
    const photoArgs = photoPath ? esc(JSON.stringify([photoPath])) : '';
    const photo = photoPath
        ? `<button type="button" class="owner-report-proof" data-on="click" data-action="openOwnerReportPhoto" data-args='${photoArgs}' aria-label="فتح صورة إثبات الدفع"><img data-owner-proof="${esc(photoPath)}" alt="إثبات الدفع" loading="lazy"><span>صورة الإثبات</span></button>`
        : '';
    const decided = String(report?.decided_at || '')
        ? 'حُسم ' + formatDate(report.decided_at) + (String(report?.decision_reason || '').trim() ? ' · ' + String(report.decision_reason).trim() : '')
        : '';
    const linkLine = status === 'accepted'
        ? (links.length
            ? 'مربوط بـ' + arabicCount(links.length, { zero: '', one: 'دفعة واحدة', two: 'دفعتين', few: 'دفعات', many: 'دفعة' })
            : 'مقبول من غير روابط دفعات')
        : '';
    const retry = pending && recorded.length
        ? `<button type="button" class="owner-report-btn owner-report-btn-retry" data-on="click" data-action="retryOwnerReportLink" data-args='${args}'>إعادة ربط الدفعة</button>`
        : '';
    const rejecting = pending && ownerReportsRejecting === String(report.id);
    // ساكن مالهوش حساب: قرار بلاغه مش بيوصله في التطبيق، فالكارت بيقول للمدير يبعتهوله.
    const accountless = !pending && Boolean(ownerReportResident(report)) && !ownerReportResident(report).userId;
    const accountlessPhone = accountless ? String(ownerReportResident(report).phone || '').trim() : '';
    const accountlessLine = accountless
        ? `<p class="owner-report-no-account">${accountlessPhone ? 'المالك مالهوش حساب — ابعتله القرار' : 'المالك مالهوش حساب — محتاج رقم موبايل'}</p>`
        : '';
    const actions = pending
        ? (rejecting
            ? ownerReportRejectFormHtml(args)
            : `<div class="owner-report-actions">
                <button type="button" class="owner-report-btn owner-report-btn-accept" data-on="click" data-action="acceptOwnerPaymentReport" data-args='${args}'>قبول وتسجيل الدفعة</button>
                <button type="button" class="owner-report-btn owner-report-btn-reject" data-on="click" data-action="rejectOwnerPaymentReport" data-args='${args}'>رفض</button>
                ${retry}
            </div>`)
        : `<div class="owner-report-actions">
                ${accountlessLine}
                ${accountless && !accountlessPhone
                    ? `<button type="button" class="owner-report-btn owner-report-btn-notify" data-on="click" data-action="addOwnerReportPhone" data-args='${esc(JSON.stringify([String(report.resident_id || '')]))}'>أضف رقم</button>`
                    : `<button type="button" class="owner-report-btn owner-report-btn-notify" data-on="click" data-action="notifyOwnerOfReportDecision" data-args='${args}'>ابعت القرار للساكن على واتساب</button>`}
            </div>`;
    return `<article class="owner-report-card" data-owner-report="${esc(String(report.id))}">
            <div class="owner-report-main">
                <div class="owner-report-head">
                    <span class="owner-report-apt">${esc(ownerReportApartmentLabel(report))}</span>
                    <span class="owner-report-amount">${fmtMoney(report.amount)}</span>
                </div>
                <p class="owner-report-meta">${esc(meta)}</p>
                ${note ? `<p class="owner-report-note">${esc(note)}</p>` : ''}
                ${photo}
                <p class="owner-report-status-line">
                    <span class="owner-report-badge owner-report-badge-${tone}">${esc(ownerReportStatusLabel(status))}</span>
                    ${decided ? `<span>${esc(decided)}</span>` : ''}
                    ${linkLine ? `<span>${esc(linkLine)}</span>` : ''}
                </p>
            </div>
            ${actions}
        </article>`;
}

/** خانة سبب الرفض: اختيارية، وجوه الكارت بدل نافذة تأكيد عشان السبب يوصل للمالك. */
function ownerReportRejectFormHtml(args) {
    return `<div class="owner-report-reject">
                <label class="owner-report-reject-field">
                    <span>سبب الرفض (اختياري)</span>
                    <input type="text" id="ownerReportReason" maxlength="200" placeholder="مثال: مفيش تحويل بالمبلغ ده" class="owner-report-reject-input" />
                </label>
                <div class="owner-report-actions">
                    <button type="button" class="owner-report-btn owner-report-btn-reject" data-on="click" data-action="confirmOwnerReportReject" data-args='${args}'>تأكيد الرفض</button>
                    <button type="button" class="owner-report-btn" data-on="click" data-action="cancelOwnerReportReject">إلغاء</button>
                </div>
            </div>`;
}

/**
 * صف «قرار مستني رقم»: القرار محسوم ومحفوظ في السجل، والساكن مالوش حساب ولا رقم.
 * بيعرض للمدير إن القرار مستني، وبيدي إضافة الرقم أو إرسال الرسالة بعد ما الرقم يتسجل.
 */
function ownerPendingDecisionHtml(entry) {
    const log = entry?.log || {};
    const resident = state.residents.find(item => item.id === log.resident_id) || null;
    const apartment = resident
        ? ownerReportApartmentLabel({ resident_id: log.resident_id })
        : (String(log.apartment || '').trim() ? 'شقة ' + String(log.apartment).trim() : 'شقة —');
    const phone = String(resident?.phone || '').trim();
    const report = entry?.report || null;
    const decided = String(report?.decided_at || log.created_at || '').trim();
    const logArgs = esc(JSON.stringify([String(log.id || '')]));
    const residentArgs = esc(JSON.stringify([String(log.resident_id || '')]));
    const meta = [
        decided ? 'اتحسم ' + formatDate(decided) : '',
        report ? (String(report.status) === 'accepted' ? 'مقبول' : 'مرفوض') : 'البلاغ مش موجود',
        phone ? 'الرقم جاهز' : 'مفيش رقم موبايل للساكن'
    ].filter(Boolean).join(' · ');
    const action = !report
        ? '<p class="owner-report-no-account">البلاغ مش موجود، فمفيش رسالة تتبعت.</p>'
        : (phone
            ? `<button type="button" class="owner-report-btn owner-report-btn-notify" data-on="click" data-action="notifyPendingReportDecision" data-args='${logArgs}'>ابعت القرار على واتساب</button>`
            : `<button type="button" class="owner-report-btn owner-report-btn-notify" data-on="click" data-action="addOwnerReportPhone" data-args='${residentArgs}'>أضف رقم</button>`);
    return `<article class="owner-report-card">
            <div class="owner-report-main">
                <div class="owner-report-head">
                    <span class="owner-report-apt">${esc(apartment)}</span>
                    <span class="owner-report-badge owner-report-badge-amber">قرار مستني رقم</span>
                </div>
                <p class="owner-report-meta">${esc(meta)}</p>
            </div>
            <div class="owner-report-actions">${action}</div>
        </article>`;
}

function renderOwnerReportsQueue() {
    const list = document.getElementById('ownerReportsList');
    if (!list) return;
    const pendingCount = ownerReportsCache.filter(report => String(report.status) === 'pending').length;
    const count = document.getElementById('ownerReportsQueueCount');
    const badge = document.getElementById('ownerReportsPendingBadge');
    if (badge) badge.hidden = pendingCount === 0;
    if (count) {
        count.hidden = pendingCount === 0;
        count.textContent = pendingCount
            ? arabicCount(pendingCount, { zero: '', one: 'بلاغ واحد معلّق', two: 'بلاغين معلّقين', few: 'بلاغات معلّقة', many: 'بلاغًا معلّقًا' })
            : '';
    }
    const pendingHtml = ownerPendingDecisionsCache.length
        ? `<p class="owner-reports-queue-title"><i class="fa-solid fa-comment-dots" aria-hidden="true"></i> قرارات مستنية رقم — ${arabicCount(ownerPendingDecisionsCache.length, { zero: '', one: 'قرار واحد', two: 'قرارين', few: 'قرارات', many: 'قرارًا' })}</p>`
            + ownerPendingDecisionsCache.map(ownerPendingDecisionHtml).join('')
        : '';
    if (!ownerReportsCache.length && !ownerPendingDecisionsCache.length) {
        list.innerHTML = '<p class="report-preview-empty">مفيش بلاغات دفعات من الملاك.</p>';
        return;
    }
    list.innerHTML = pendingHtml + (ownerReportsCache.length
        ? ownerReportsCache.map(ownerReportCardHtml).join('')
        : '<p class="report-preview-empty">مفيش بلاغات دفعات من الملاك.</p>');
    if (typeof hydrateOwnerProofImages === 'function') hydrateOwnerProofImages(list);
}

/** عرض صورة إثبات الدفع بالحجم الكامل — المدير والمالك بيستخدموا نفس النافذة. */
function openOwnerReportPhoto(path) {
    const modal = document.getElementById('ownerReportPhotoModal');
    const body = document.getElementById('ownerReportPhotoBody');
    if (!modal || !body) return;
    const target = String(path || '').trim();
    if (!target) return;
    body.innerHTML = '<p class="ow-muted">جارٍ تحميل الصورة…</p>';
    if (typeof setModalVisibility === 'function') setModalVisibility(modal, true);
    const cached = typeof ownerProofThumbUrls !== 'undefined' ? ownerProofThumbUrls.get(target) : '';
    if (cached) {
        body.innerHTML = `<img class="ow-report-photo-full" src="${cached}" alt="إثبات الدفع">`;
        return;
    }
    if (typeof downloadOwnerPaymentProof !== 'function') {
        body.innerHTML = '<p class="ow-muted">تعذر تحميل الصورة.</p>';
        return;
    }
    downloadOwnerPaymentProof(target).then(blob => {
        if (!blob) {
            body.innerHTML = '<p class="ow-muted">تعذر تحميل الصورة. جرّب تحديث الصفحة.</p>';
            return;
        }
        const url = URL.createObjectURL(blob);
        if (typeof ownerProofThumbUrls !== 'undefined') ownerProofThumbUrls.set(target, url);
        body.innerHTML = `<img class="ow-report-photo-full" src="${url}" alt="إثبات الدفع">`;
    }).catch(() => {
        body.innerHTML = '<p class="ow-muted">تعذر تحميل الصورة.</p>';
    });
}

function closeOwnerReportPhoto() {
    const modal = document.getElementById('ownerReportPhotoModal');
    const body = document.getElementById('ownerReportPhotoBody');
    if (body) body.innerHTML = '<p class="ow-muted">جارٍ تحميل الصورة…</p>';
    if (modal && typeof setModalVisibility === 'function') setModalVisibility(modal, false);
}

function ownerReportSetBusy(reportId, busy) {
    const card = document.querySelector(`[data-owner-report="${String(reportId).replace(/["\\]/g, '')}"]`);
    if (!card) return;
    card.classList.toggle('is-busy', busy);
    card.querySelectorAll('button').forEach(button => {
        /** @type {HTMLButtonElement} */ (button).disabled = busy;
    });
}

async function fetchOwnerPaymentReports() {
    if (typeof supabaseClient === 'undefined' || !supabaseClient || !activeBuildingId) return null;
    const { data, error } = await supabaseClient
        .from('owner_payment_reports')
        .select(OWNER_REPORT_COLUMNS)
        .eq('building_id', activeBuildingId)
        .order('created_at', { ascending: false })
        .limit(OWNER_REPORTS_LIMIT);
    if (error) return null;
    return Array.isArray(data) ? data : [];
}

async function fetchOwnerReportLinks(reportIds) {
    const map = new Map();
    if (!reportIds.length || typeof supabaseClient === 'undefined' || !supabaseClient) return map;
    const { data, error } = await supabaseClient
        .from('owner_payment_report_income')
        .select('report_id,income_id')
        .in('report_id', reportIds);
    if (error) return map;
    (Array.isArray(data) ? data : []).forEach(row => {
        const list = map.get(row.report_id) || [];
        list.push(row.income_id);
        map.set(row.report_id, list);
    });
    return map;
}

/** تحميل الطابور من السيرفر ورسمه. بيتنادى عند فتح تقرير المتأخرات وبعد كل قرار. */
async function refreshOwnerReportsQueue() {
    const list = document.getElementById('ownerReportsList');
    if (!list) return;
    if (ownerReportsLoading) return ownerReportsLoading;
    if (!ownerReportsCache.length) list.innerHTML = '<p class="report-preview-empty">جارٍ تحميل بلاغات الملاك…</p>';
    ownerReportsLoading = (async () => {
        try {
            const [reports, pendingLogs] = await Promise.all([
                fetchOwnerPaymentReports(),
                fetchPendingReportDecisions()
            ]);
            if (reports === null) {
                if (!ownerReportsCache.length) {
                    list.innerHTML = '<p class="report-preview-empty">تعذر تحميل بلاغات الملاك. اضغط التحديث وجرّب تاني.</p>';
                }
                return;
            }
            ownerReportsCache = reports;
            const pendingReports = await fetchReportsByIds(pendingLogs.map(row => row.receipt_ref));
            ownerPendingDecisionsCache = pendingLogs.map(log => ({
                log,
                report: pendingReports.get(String(log.receipt_ref || '')) || null
            }));
            ownerReportsLinks = await fetchOwnerReportLinks(
                reports.filter(report => String(report.status) === 'accepted').map(report => report.id)
            );
            renderOwnerReportsQueue();
            refreshReportsTabDecisionBadge();
        } finally {
            ownerReportsLoading = null;
        }
    })();
    return ownerReportsLoading;
}

async function linkOwnerReportIncome(reportId, incomeIds) {
    if (typeof supabaseClient === 'undefined' || !supabaseClient) {
        return { ok: false, message: 'مفيش اتصال بالسيرفر.' };
    }
    const { error } = await supabaseClient.rpc('accept_owner_payment_report', {
        p_report_id: reportId,
        p_income_ids: incomeIds
    });
    if (error) return { ok: false, message: ownerReportErrorMessage(error) };
    return { ok: true, message: '' };
}

/**
 * قبول البلاغ: تسجيل الدفعة بنواة التحصيل ثم ربط البلاغ بالصفوف اللي اتسجلت.
 * أي فشل قبل الحفظ مابيسيبش أثر؛ وفشل الربط بعده بيظهر زر «إعادة الربط».
 */
async function acceptOwnerPaymentReport(reportId) {
    if (!requireManager() || ownerReportsBusy) return;
    const report = ownerReportsCache.find(item => item.id === reportId);
    if (!report) { toast('البلاغ مش موجود؛ حدّث القائمة.', 'error'); return; }
    if (String(report.status) !== 'pending') { toast('البلاغ اتحسم قبل كده.', 'error'); return; }
    if (report.reported_by && report.reported_by === ownerReportsCurrentUserId()) {
        toast('مينفعش تحسم بلاغ أنت اللي أبلغت عنه.', 'error');
        return;
    }
    if (!ownerReportResident(report)) {
        toast('الشقة مش في القائمة الحالية؛ حدّث البيانات وجرّب تاني.', 'error');
        return;
    }
    // دفعة اتسجلت قبل كده لنفس البلاغ (مثلًا reload بعد الحفظ وقبل نجاح الربط):
    // ممنوع تسجيل دفعة تانية — إعادة ربط بس.
    if (ownerReportRecordedIds(report).length) {
        toast('الدفعة اتسجلت قبل كده — اضغط «إعادة الربط» بدل تسجيل دفعة تانية.', 'info');
        renderOwnerReportsQueue();
        return;
    }
    const month = ownerReportMonthLabel(report);
    let purpose = month ? 'subscription' : 'other';
    if (purpose === 'subscription') {
        const preview = calculateIncomeAllocationPreview(report.resident_id, Number(report.amount), month, 120, '', [month]);
        const fits = Boolean(preview) && !preview.invalid && !preview.invalidStart
            && Array.isArray(preview.allocations) && preview.allocations.length > 0
            && preview.remainingCents === 0;
        if (!fits) {
            // تحذير وتأكيد، مش منع: المبلغ مش مطابق لاشتراك الشهر، والقرار للمدير.
            const asOther = confirm(
                `مبلغ البلاغ ${fmtMoney(report.amount)} مش مطابق لاشتراك ${displayMonth(month)} بالظبط.\n`
                + 'أسجله كدفعة «أخرى» بنفس المبلغ وأقبل البلاغ؟'
            );
            if (!asOther) {
                toast('البلاغ لسه معلّق. سجّل الدفعة من شاشة التحصيل لو محتاجة توزيع على أكتر من شهر.', 'error');
                return;
            }
            purpose = 'other';
        }
    }
    ownerReportsBusy = true;
    ownerReportSetBusy(report.id, true);
    try {
        const rows = await submitIncomePayment(ownerReportIncomeInput(report, purpose), { openReceipt: false });
        if (!Array.isArray(rows) || !rows.length) {
            toast('البلاغ لسه معلّق — الدفعة مااتسجلتش.', 'error');
            return;
        }
        const incomeIds = rows.map(row => String(row.id));
        ownerReportsRecorded.set(report.id, incomeIds);
        const linked = await linkOwnerReportIncome(report.id, incomeIds);
        if (!linked.ok) {
            toast('الدفعة اتسجلت لكن ربط البلاغ فشل: ' + linked.message + ' اضغط «إعادة الربط».', 'error');
            renderOwnerReportsQueue();
            return;
        }
        ownerReportsRecorded.delete(report.id);
        toast('تم قبول البلاغ وتسجيل الدفعة', 'success');
        await refreshOwnerReportsQueue();
    } finally {
        ownerReportsBusy = false;
        ownerReportSetBusy(report.id, false);
    }
}

/** إعادة الربط فقط: مابتسجلش دفعة تانية، بتستخدم صفوف الدفعة اللي اتسجلت قبل كده. */
async function retryOwnerReportLink(reportId) {
    if (!requireManager() || ownerReportsBusy) return;
    const incomeIds = ownerReportRecordedIds(ownerReportsCache.find(item => item.id === reportId) || { id: reportId });
    if (!incomeIds.length) { toast('مفيش دفعة مسجلة محفوظة للربط.', 'error'); return; }
    ownerReportsBusy = true;
    ownerReportSetBusy(reportId, true);
    try {
        const linked = await linkOwnerReportIncome(reportId, incomeIds);
        if (!linked.ok) { toast('لسه فشل الربط: ' + linked.message, 'error'); return; }
        ownerReportsRecorded.delete(reportId);
        toast('تم ربط البلاغ بالدفعة المسجلة', 'success');
        await refreshOwnerReportsQueue();
    } finally {
        ownerReportsBusy = false;
        ownerReportSetBusy(reportId, false);
    }
}

/** رفض البلاغ: قرار بس، صفر أثر مالي. */
/** خطوة أولى للرفض: بتفتح خانة السبب جوه الكارت — مفيش نافذة ومفيش إرسال لسه. */
function rejectOwnerPaymentReport(reportId) {
    if (!requireManager() || ownerReportsBusy) return;
    const report = ownerReportsCache.find(item => item.id === reportId);
    if (!report) { toast('البلاغ مش موجود؛ حدّث القائمة.', 'error'); return; }
    if (String(report.status) !== 'pending') { toast('البلاغ اتحسم قبل كده.', 'error'); return; }
    if (report.reported_by && report.reported_by === ownerReportsCurrentUserId()) {
        toast('مينفعش تحسم بلاغ أنت اللي أبلغت عنه.', 'error');
        return;
    }
    ownerReportsRejecting = String(report.id);
    renderOwnerReportsQueue();
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById('ownerReportReason'));
    if (input && typeof input.focus === 'function') input.focus();
}

function cancelOwnerReportReject() {
    if (!ownerReportsRejecting) return;
    ownerReportsRejecting = '';
    renderOwnerReportsQueue();
}

/** الرفض النهائي: قرار بس، صفر أثر مالي. السبب اختياري، ولو فاضي المالك بياخد رسالة محايدة. */
async function confirmOwnerReportReject(reportId) {
    if (!requireManager() || ownerReportsBusy) return;
    const report = ownerReportsCache.find(item => item.id === reportId);
    if (!report) { toast('البلاغ مش موجود؛ حدّث القائمة.', 'error'); return; }
    if (String(report.status) !== 'pending') { toast('البلاغ اتحسم قبل كده.', 'error'); return; }
    if (report.reported_by && report.reported_by === ownerReportsCurrentUserId()) {
        toast('مينفعش تحسم بلاغ أنت اللي أبلغت عنه.', 'error');
        return;
    }
    if (typeof supabaseClient === 'undefined' || !supabaseClient) { toast('مفيش اتصال بالسيرفر.', 'error'); return; }
    const reasonInput = /** @type {HTMLInputElement | null} */ (document.getElementById('ownerReportReason'));
    const reason = String(reasonInput?.value || '').trim().slice(0, 200);
    ownerReportsBusy = true;
    ownerReportSetBusy(report.id, true);
    try {
        const { error } = await supabaseClient.rpc('reject_owner_payment_report', {
            p_report_id: report.id,
            p_reason: reason || null
        });
        if (error) { toast(ownerReportErrorMessage(error), 'error'); return; }
        ownerReportsRejecting = '';
        toast(reason ? 'تم رفض البلاغ بالسبب' : 'تم رفض البلاغ', 'success');
        await refreshOwnerReportsQueue();
    } finally {
        ownerReportsBusy = false;
        ownerReportSetBusy(report.id, false);
    }
}

/** نص رسالة واتساب للمالك: القبول أو الرفض، والسبب لو المدير كتبه. */
function ownerReportDecisionMessage(report) {
    const resident = ownerReportResident(report);
    const name = String(resident?.name || '').trim();
    const apartment = String(resident?.apartmentNumber || '').trim();
    const month = ownerReportMonthLabel(report);
    // الشهر في الرسالة بيتعرض عربي-هندي زي المبلغ والشقة؛ اللافتة المخزّنة تفضل لاتينية.
    const monthText = toArabicDigitsMessage(month);
    const amount = fmtNumMessage(report?.amount) + ' ج.م';
    const building = String(state.buildingName || '').trim();
    const accepted = String(report?.status) === 'accepted';
    const reason = String(report?.decision_reason || '').trim();
    return [
        'مرحبًا' + (name ? ' ' + name : '') + '،',
        accepted
            ? 'تم قبول بلاغ الدفعة' + (month ? ' عن ' + monthText : '') + ' بمبلغ ' + amount + '، واتسجلت في تحصيلات العمارة. شكرًا لالتزامكم.'
            : 'بلاغ الدفعة' + (month ? ' عن ' + monthText : '') + ' بمبلغ ' + amount + ' مااتقبلش'
                + (reason ? ': ' + reason : '') + '. برجاء التواصل مع إدارة العمارة.',
        apartment ? 'شقة ' + toArabicDigitsMessage(apartment) : '',
        building
    ].filter(Boolean).join('\n');
}

/**
 * إبلاغ المالك بالنتيجة: نفس مسار واتساب المستخدم في الإيصالات والتذكيرات
 * (`wa.me` + سجل whatsapp_message_log بند report_decision). مفيش إرسال من السيرفر.
 */
function notifyOwnerOfReportDecision(reportId) {
    if (!requireManager()) return;
    const report = ownerReportsCache.find(item => item.id === reportId);
    if (!report) { toast('البلاغ مش موجود؛ حدّث القائمة.', 'error'); return; }
    if (String(report.status) === 'pending') { toast('البلاغ لسه معلّق — احسمه الأول.', 'error'); return; }
    const resident = ownerReportResident(report);
    const phone = typeof cleanPhone === 'function'
        ? cleanPhone(resident?.phone)
        : String(resident?.phone || '').replace(/\D/g, '');
    if (!phone || phone.length < 10) {
        toast('مفيش رقم واتساب صحيح لصاحب الشقة. أضفه من بيانات الشقة الأول.', 'error');
        return;
    }
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(ownerReportDecisionMessage(report))}`;
    const entry = {
        kind: 'report_decision',
        residentId: report.resident_id,
        receiptRef: String(report.id),
        phone,
        url,
        label: 'رسالة القرار',
        apartment: resident?.apartmentNumber ? 'شقة ' + resident.apartmentNumber : '',
        ownerName: resident?.name || ''
    };
    if (typeof openWhatsAppWithLog === 'function') openWhatsAppWithLog(entry);
    else window.open(url, '_blank', 'noopener,noreferrer');
}

/** إشعار «بلاغ دفعة من مالك» بيودّي على المتأخرات؛ الطابور بيتظلل عشان يبان. */
/**
 * صفوف القرارات اللي لسه مستنية رقم — قراءة من سجل واتساب بس، مفيش كتابة هنا.
 * التريجر بيكتبها مرة واحدة لكل بلاغ، فالسجل بيفضل فيه أثر القرار حتى لو محدش بعت.
 */
async function fetchPendingReportDecisions() {
    if (typeof supabaseClient === 'undefined' || !supabaseClient || !activeBuildingId) return [];
    const { data, error } = await supabaseClient
        .from('whatsapp_message_log')
        .select('id,resident_id,receipt_ref,apartment,owner_name,created_at')
        .eq('building_id', activeBuildingId)
        .eq('kind', 'report_decision')
        .eq('result', 'pending')
        .order('created_at', { ascending: false })
        .limit(OWNER_REPORT_PENDING_LOG_LIMIT);
    if (error) return [];
    return Array.isArray(data) ? data : [];
}

/**
 * العدّاد اللي على تاب التقارير: عدد قرارات الملاك المستنية إرسال على واتساب.
 * بيتخفي لما يبقى صفر، وبيقرا عربي-هندي زي باقي الأرقام على الشاشة.
 */
function renderReportsTabDecisionBadge() {
    const badge = document.getElementById('reportsTabBadge');
    if (!badge) return;
    const count = Number(ownerPendingDecisionCount) || 0;
    badge.textContent = count ? toArabicDigits(String(count)) : '';
    badge.hidden = count === 0;
    badge.title = count
        ? `${arabicCount(count, { zero: '', one: 'قرار واحد', two: 'قرارين', few: 'قرارات', many: 'قرارًا' })} مستنية إرسال على واتساب`
        : '';
}

/**
 * قراءة عدد القرارات المستنية من السجل ورسم العدّاد.
 * head:true يعني مفيش صفوف بتتنقل — عدد بس. أي فشل بيسيب الرقم القديم زي ما هو
 * بدل ما يمسحه، لأن العدّاد تنبيه مش بيانات.
 */
async function refreshReportsTabDecisionBadge() {
    if (typeof supabaseClient === 'undefined' || !supabaseClient) return;
    if (typeof activeBuildingId === 'undefined' || !activeBuildingId) return;
    if (typeof currentUserRole !== 'undefined' && currentUserRole !== 'manager') return;
    try {
        const { count, error } = await supabaseClient
            .from('whatsapp_message_log')
            .select('id', { count: 'exact', head: true })
            .eq('building_id', activeBuildingId)
            .eq('kind', 'report_decision')
            .eq('result', 'pending');
        if (error) return;
        ownerPendingDecisionCount = Number(count) || 0;
        renderReportsTabDecisionBadge();
    } catch {
        // العدّاد تحسين عرض: فشل القراءة مايعطّلش الشاشة.
    }
}

/** البلاغات اللي سجل القرارات بيشاور عليها: receipt_ref = معرّف البلاغ. */
async function fetchReportsByIds(ids) {
    const unique = [...new Set((ids || []).map(id => String(id || '')).filter(id => OWNER_REPORT_UUID.test(id)))];
    if (!unique.length || typeof supabaseClient === 'undefined' || !supabaseClient) return new Map();
    const { data, error } = await supabaseClient
        .from('owner_payment_reports')
        .select(OWNER_REPORT_COLUMNS)
        .in('id', unique);
    if (error) return new Map();
    return new Map((Array.isArray(data) ? data : []).map(row => [String(row.id), row]));
}

/**
 * بيعلّم صف القرار في السجل: opened وقت الإرسال، وبعدها confirmed أو failed.
 * بنحدّث result وupdated_at بس، ودي الأعمدة الوحيدة المسموح بتحديثها في الجدول.
 */
async function markPendingReportDecision(id, result) {
    const target = String(id || '');
    if (!OWNER_REPORT_UUID.test(target) || typeof supabaseClient === 'undefined' || !supabaseClient) return false;
    try {
        const { error } = await supabaseClient
            .from('whatsapp_message_log')
            .update({ result, updated_at: new Date().toISOString() })
            .eq('id', target);
        if (error) throw error;
    } catch { return false; }
    ownerPendingDecisionsCache = ownerPendingDecisionsCache.filter(item => String(item.log?.id || '') !== target);
    renderOwnerReportsQueue();
    refreshReportsTabDecisionBadge();
    return true;
}

/**
 * إرسال قرار بلاغ ساكن بلا حساب من صف السجل: نفس نص رسالة القرار وwa.me،
 * مفيش إرسال من السيرفر، ومفيش صف جديد في السجل — بنحدّث صف القرار نفسه.
 */
async function notifyPendingReportDecision(logId) {
    if (!requireManager()) return;
    const entry = ownerPendingDecisionsCache.find(item => String(item.log?.id || '') === String(logId));
    if (!entry || !entry.report) { toast('البلاغ مش موجود؛ حدّث القائمة.', 'error'); return; }
    const resident = ownerReportResident(entry.report);
    const phone = typeof cleanPhone === 'function'
        ? cleanPhone(resident?.phone)
        : String(resident?.phone || '').replace(/\D/g, '');
    if (!phone || phone.length < 10) {
        toast('مفيش رقم واتساب صحيح لصاحب الشقة. أضفه من بيانات الشقة الأول.', 'error');
        return;
    }
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(ownerReportDecisionMessage(entry.report))}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    // الرسالة بتفتح في واتساب فعلًا، واللي ممكن يفشل هو تسجيل الصف (RLS مثلًا).
    // السكوت هنا بيخلّي المدير يفتكر إن مفيش حاجة اتبعتت، فبنقولها صريح.
    const recorded = await markPendingReportDecision(entry.log.id, 'opened');
    if (!recorded) {
        toast('اتبعت على واتساب، بس السجل مااتحدثش — الصف هيفضل ظاهر.', 'error');
    }
    if (typeof askWhatsAppSent === 'function') {
        askWhatsAppSent({
            kind: 'report_decision',
            ownerName: String(resident?.name || entry.log?.owner_name || '').trim(),
            apartment: resident?.apartmentNumber ? 'شقة ' + resident.apartmentNumber : String(entry.log?.apartment || '').trim(),
            label: 'رسالة القرار'
        }, answer => {
            markPendingReportDecision(entry.log.id, answer).then(ok => {
                if (!ok) toast('اتبعت على واتساب، بس السجل مااتحدثش — الصف هيفضل ظاهر.', 'error');
            });
        });
    }
}

/** «أضف رقم»: بيفتح تعديل بيانات الشقة على نفس النافذة اللي المدير متعوّد عليها. */
function addOwnerReportPhone(residentId) {
    const target = String(residentId || '');
    if (!target) return;
    if (typeof editResident === 'function') { editResident(target); return; }
    if (typeof openResidentModal === 'function') openResidentModal('edit', target);
}

function focusOwnerReportsQueue() {
    const queue = document.getElementById('ownerReportsQueue');
    if (!queue) return;
    queue.scrollIntoView({ behavior: 'smooth', block: 'start' });
    queue.classList.add('is-highlight');
    setTimeout(() => queue.classList.remove('is-highlight'), 2400);
}
