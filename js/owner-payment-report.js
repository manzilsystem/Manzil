// @ts-check
/**
 * بلاغ دفعة من المالك — الفلو كامل جوه التطبيق.
 *
 * المالك بيكتب المبلغ والشهر (وملاحظة اختيارية)، ويرفع صورة إثبات الدفع، والبلاغ
 * بيتسجل على السيرفر بحالة pending. المدير بيراجعه من بوابة الإدارة ويقبل أو يرفض،
 * والقرار بيرجع للمالك كإشعار جوه التطبيق + حالة ظاهرة في بوابة المالك.
 *
 * القواعد اللي الكود ده بيحترمها:
 * - الصورة بتترفع على Supabase Storage بتاعنا (باكيت خاص)، مش على واتساب.
 * - البلاغ مايسجلش دفعة: القبول عند المدير هو اللي بيسجل، من نفس نواة التحصيل.
 * - واتساب بقى تنبيه اختياري جنب البلاغ، مش الطريق الأساسي.
 */

const OWNER_REPORT_FORM_STATUS = Object.freeze({
    pending: { label: 'بانتظار مراجعة المدير', tone: 'pending' },
    accepted: { label: 'اتقبل', tone: 'accepted' },
    rejected: { label: 'اترفض', tone: 'rejected' }
});

const OWNER_REPORT_FORM_ERRORS = Object.freeze({
    missing: 'البيانات ناقصة. اقفل النافذة وجرّب تاني.',
    invalid_amount: 'اكتب مبلغ صحيح أكبر من صفر.',
    invalid_amount_precision: 'المبلغ بيتقبل منزلتين عشريتين بس (زي 150.50).',
    too_many_pending: 'عندك ٣ بلاغات لسه بانتظار المدير. استنى قراره قبل ما تبعت بلاغ جديد.',
    invalid_month: 'الشهر مش صحيح.',
    note_too_long: 'الملاحظة طويلة — ٥٠٠ حرف بالكتير.',
    no_manager: 'العمارة ملهمش مدير مسجّل، فمفيش حد يستقبل البلاغ دلوقتي.',
    not_owner: 'الحساب ده مش مربوط بالشقة. كلّم المدير.',
    not_authenticated: 'الجلسة انتهت. سجّل الدخول تاني.',
    too_large: 'الصورة أكبر من ٥ ميجا. صوّرها بجودة أقل أو اختار صورة تانية.',
    unsupported_type: 'الملف لازم يكون صورة (JPG أو PNG أو WebP).',
    empty_file: 'الملف فاضي. اختار صورة تانية.',
    upload_failed: 'تعذر رفع الصورة. جرّب تاني، أو ابعت البلاغ من غير صورة.'
});

/** @type {Map<string, string>} مسار الصورة → blob URL محفوظ عشان ما ننزّلش نفس الصورة كل رسم */
const ownerProofThumbUrls = new Map();

function ownerReportFormErrorText(reason) {
    const raw = String(reason || '');
    const code = raw.split(/[\s:]+/).find(part => Object.prototype.hasOwnProperty.call(OWNER_REPORT_FORM_ERRORS, part));
    return code ? OWNER_REPORT_FORM_ERRORS[code] : 'تعذر إرسال البلاغ. جرّب تاني.';
}

function ownerPaymentReportsForOwner() {
    return Array.isArray(state.ownerPaymentReports) ? state.ownerPaymentReports : [];
}

/** تحميل بلاغات المالك من السيرفر في `state` بس — الرسم مسؤولية البوابة. */
async function loadOwnerPaymentReportsForOwner() {
    if (typeof currentUserRole !== 'undefined' && currentUserRole !== 'owner') return;
    if (!activeBuildingId || !currentResidentId || typeof loadOwnerPaymentReportsForResident !== 'function') return;
    const rows = await loadOwnerPaymentReportsForResident(activeBuildingId, currentResidentId);
    if (rows === null) return;
    state.ownerPaymentReports = rows;
}

/** إعادة تحميل ورسم بوابة المالك بعد أي تغيير في البلاغات. */
async function refreshOwnerPaymentReportsForOwner() {
    await loadOwnerPaymentReportsForOwner();
    if (typeof renderOwnerPortal === 'function') renderOwnerPortal();
}

function ownerReportStatusMeta(status) {
    return OWNER_REPORT_FORM_STATUS[String(status || '')] || { label: 'غير معروف', tone: 'pending' };
}

/** لافتة الشهر للعرض: «نوفمبر ٢٠٢٦» بأرقام عربي-هندية زي باقي البطاقة. المخزّن يفضل «نوفمبر 2026». */
function ownerReportFormMonthLabel(row) {
    const key = String(row?.month || '').trim();
    if (!key) return 'من غير شهر محدد';
    const label = typeof monthKeyToLabel === 'function' ? (monthKeyToLabel(key) || key) : key;
    return typeof displayMonth === 'function' ? displayMonth(label) : label;
}

/**
 * صور الإثبات في بوابة المالك: بنحمّل البلوب مرة واحدة وبنحطه في <img>.
 * الباكيت خاص، فمفيش رابط عام — القراءة بتمر بجلسة المستخدم.
 */
function hydrateOwnerProofImages(root) {
    if (!root || typeof document === 'undefined') return;
    const images = root.querySelectorAll('img[data-owner-proof]');
    images.forEach(img => {
        const path = img.getAttribute('data-owner-proof') || '';
        if (!path || img.getAttribute('src')) return;
        const cached = ownerProofThumbUrls.get(path);
        if (cached) { img.setAttribute('src', cached); return; }
        if (typeof downloadOwnerPaymentProof !== 'function') return;
        downloadOwnerPaymentProof(path).then(blob => {
            if (!blob) return;
            const url = URL.createObjectURL(blob);
            ownerProofThumbUrls.set(path, url);
            images.forEach(other => {
                if (other.getAttribute('data-owner-proof') === path && !other.getAttribute('src')) other.setAttribute('src', url);
            });
        }).catch(() => {});
    });
}

function ownerReportCardHtmlForOwner(row) {
    const meta = ownerReportStatusMeta(row?.status);
    const month = ownerReportFormMonthLabel(row);
    const created = typeof ownerPortalDate === 'function' ? ownerPortalDate(row?.created_at) : '';
    const decidedAt = String(row?.decided_at || '') ? (typeof ownerPortalDate === 'function' ? ownerPortalDate(row.decided_at) : '') : '';
    const reason = String(row?.decision_reason || '').trim();
    const note = String(row?.note || '').trim();
    const photoPath = String(row?.photo_path || '').trim();
    const statusLine = row?.status === 'accepted'
        ? 'اتسجلت في تحصيلات العمارة' + (decidedAt ? ' · ' + decidedAt : '')
        : row?.status === 'rejected'
            ? 'المدير رفض البلاغ' + (decidedAt ? ' · ' + decidedAt : '') + (reason ? ' · السبب: ' + reason : '')
            : 'المدير هيراجعه ويأكده. البلاغ مش مسجل كدفعة لحد ما يوافق.';
    return `<article class="ow-report">
        <div class="ow-report-head">
            <strong class="ow-report-amount">${fmtMoney(row?.amount)}</strong>
            <span class="ow-report-badge ow-report-badge-${esc(meta.tone)}">${esc(meta.label)}</span>
        </div>
        <p class="ow-muted ow-report-meta">${esc(month)}${created ? ' · أُرسل ' + esc(created) : ''}</p>
        <p class="ow-report-line">${esc(statusLine)}</p>
        ${note ? `<p class="ow-muted ow-report-note">ملاحظتك: ${esc(note)}</p>` : ''}
        ${photoPath ? `<button type="button" class="ow-report-proof" data-on="click" data-action="openOwnerReportPhoto" data-args='${esc(JSON.stringify([photoPath]))}'><img data-owner-proof="${esc(photoPath)}" alt="صورة إثبات الدفع" loading="lazy"><span>صورة الإثبات</span></button>` : ''}
    </article>`;
}

/** قسم «بلاغات الدفع» في بوابة المالك. بياخد مساعدات الرسم من بوابة المالك نفسها. */
/** كلمة الحالة اللي بيلخّص بيها القسم: البلاغ المرفوض «اترفض»، والمقبول «اتقبل». */
const OWNER_REPORT_DECIDED_WORDS = Object.freeze({
    rejected: { one: 'اترفض', two: 'اترفضوا', few: 'اترفضت', many: 'اترفضت' },
    accepted: { one: 'اتقبل', two: 'اتقبلوا', few: 'اتقبلت', many: 'اتقبلت' },
    mixed: { one: 'اتحسم', two: 'اتحسموا', few: 'اتحسمت', many: 'اتحسمت' }
});

/** ملخص قسم «بلاغات الدفع» — بيتكلم بنفس لغة حالة البلاغ نفسه، مش «اتحسم» على كل حاجة. */
function ownerPaymentReportsSummary(reports) {
    const rows = Array.isArray(reports) ? reports : [];
    if (!rows.length) return 'مفيش بلاغات لسه';
    const pending = rows.filter(row => String(row.status) === 'pending').length;
    if (pending) {
        return arabicCount(pending, { zero: '', one: 'بلاغ واحد بانتظار المراجعة', two: 'بلاغين بانتظار المراجعة', few: 'بلاغات بانتظار المراجعة', many: 'بلاغًا بانتظار المراجعة' });
    }
    const decided = new Set(rows.map(row => String(row.status)));
    const key = decided.size === 1 && decided.has('rejected') ? 'rejected' : (decided.size === 1 && decided.has('accepted') ? 'accepted' : 'mixed');
    const words = OWNER_REPORT_DECIDED_WORDS[key];
    return arabicCount(rows.length, {
        zero: '',
        one: `بلاغ واحد · ${words.one}`,
        two: `بلاغين · ${words.two}`,
        few: `بلاغات · ${words.few}`,
        many: `بلاغًا · ${words.many}`
    });
}

function ownerPaymentReportsSectionHtml(helpers) {
    const reports = ownerPaymentReportsForOwner();
    const summary = ownerPaymentReportsSummary(reports);
    const open = helpers && typeof helpers.sectionOpen === 'function' ? helpers.sectionOpen('reports') : false;
    const head = helpers && typeof helpers.sectionHead === 'function'
        ? helpers.sectionHead('reports', 'ownerPaymentReportsTitle', 'بلاغات الدفع', esc(summary), 'fa-paper-plane')
        : '';
    const attrs = helpers && typeof helpers.panelAttrs === 'function' ? helpers.panelAttrs('reports') : '';
    const body = reports.length
        ? reports.map(ownerReportCardHtmlForOwner).join('')
        : '<p class="ow-muted ow-empty">لما تبلّغ المدير بدفعة، هتلاقي هنا حالتها: بانتظار المراجعة، أو اتحسمت وليه.</p>';
    return `<section class="ow-sec ow-sec-reports${open ? ' is-open' : ''}" aria-labelledby="ownerPaymentReportsTitle">
        ${head}
        <div ${attrs}>${body}</div>
    </section>`;
}

/** خيارات الشهر في النافذة: شهور عليها مستحق + خيار «من غير شهر». */
function ownerReportMonthOptions(payload) {
    const months = Array.isArray(payload?.months) ? payload.months : [];
    const selected = String(payload?.monthKey || '');
    const options = months.map(item => {
        const key = String(item?.key || '');
        const label = String(item?.label || '');
        const amount = Number(item?.amount) || 0;
        // الشهر في القايمة بيتعرض بأرقام عربي-هندية؛ الـvalue يفضل المفتاح YYYY-MM.
        const shown = typeof displayMonth === 'function' ? displayMonth(label) : label;
        return `<option value="${esc(key)}"${key === selected ? ' selected' : ''}>${esc(shown)}${amount > 0 ? ' · ' + fmtMoney(amount) : ''}</option>`;
    });
    options.push(`<option value=""${selected ? '' : ' selected'}>من غير شهر محدد</option>`);
    return options.join('');
}

function setOwnerReportFormError(message) {
    const box = document.getElementById('ownerReportFormError');
    if (!box) return;
    box.textContent = message || '';
    box.classList.toggle('hidden', !message);
}

function ownerReportFormBusy(busy) {
    const submit = /** @type {HTMLButtonElement | null} */ (document.getElementById('ownerReportSubmit'));
    if (submit) {
        submit.disabled = Boolean(busy);
        submit.textContent = busy ? 'جارٍ الإرسال…' : 'إرسال البلاغ للمدير';
    }
}

/** فتح نافذة البلاغ: المبلغ والشهور بتيجي من البطاقة اللي المستخدم ضغط عليها. */
function openOwnerPaymentReport(payload) {
    if (typeof currentUserRole !== 'undefined' && currentUserRole !== 'owner') return;
    const modal = document.getElementById('ownerPaymentReportModal');
    if (!modal) return;
    const data = payload && typeof payload === 'object' ? payload : {};
    const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('ownerReportAmount'));
    const monthSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('ownerReportMonth'));
    const noteInput = /** @type {HTMLInputElement | null} */ (document.getElementById('ownerReportNote'));
    const photoInput = /** @type {HTMLInputElement | null} */ (document.getElementById('ownerReportPhoto'));
    const photoName = document.getElementById('ownerReportPhotoName');
    if (amountInput) amountInput.value = Number(data.amount) > 0 ? String(Math.round(Number(data.amount) * 100) / 100) : '';
    if (monthSelect) monthSelect.innerHTML = ownerReportMonthOptions(data);
    if (noteInput) noteInput.value = '';
    if (photoInput) photoInput.value = '';
    if (photoName) { photoName.textContent = ''; photoName.classList.add('hidden'); }
    setOwnerReportFormError('');
    hideOwnerReportCancelConfirm();
    ownerReportFormBusy(false);
    if (typeof setModalVisibility === 'function') setModalVisibility(modal, true);
    setTimeout(() => amountInput?.focus(), 100);
}

/**
 * اللي المستخدم كتبه فعلاً في البلاغ: المبلغ، الملاحظة، والصورة.
 * الشهر مش بيتحسب — دايماً مختار، فوجوده مش دليل إن فيه حاجة هتتضيع.
 * @returns {string[]}
 */
function ownerReportDraftParts() {
    const parts = [];
    const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('ownerReportAmount'));
    const noteInput = /** @type {HTMLInputElement | null} */ (document.getElementById('ownerReportNote'));
    const photoInput = /** @type {HTMLInputElement | null} */ (document.getElementById('ownerReportPhoto'));
    const amount = String(amountInput?.value || '').trim();
    const note = String(noteInput?.value || '').trim();
    const photo = photoInput && photoInput.files && photoInput.files[0];
    if (amount) parts.push(`المبلغ ${typeof toArabicDigits === 'function' ? toArabicDigits(amount) : amount} ج.م`);
    if (note) parts.push('الملاحظة');
    if (photo) parts.push('الصورة');
    return parts;
}

/** شريط تأكيد الإلغاء جوه المودال نفسه: بيتخفي لما مفيش حاجة هتتضيع. */
function hideOwnerReportCancelConfirm() {
    const box = document.getElementById('ownerReportCancelConfirm');
    if (box) box.classList.add('hidden');
}

/** بيسأل قبل ما يقفل، ويقول اللي هيتشال — والفورم الفاضي بيقفل على طول. */
function showOwnerReportCancelConfirm(parts) {
    const box = document.getElementById('ownerReportCancelConfirm');
    const body = document.getElementById('ownerReportCancelBody');
    if (!box) return;
    if (body) body.textContent = `هيتشال اللي كتبته: ${parts.join(' · ')}.`;
    box.classList.remove('hidden');
    const keep = /** @type {HTMLElement | null} */ (document.getElementById('ownerReportCancelKeep'));
    if (keep && typeof keep.focus === 'function') keep.focus();
}

function dismissOwnerReportCancel() {
    hideOwnerReportCancelConfirm();
}

function confirmOwnerReportCancel() {
    hideOwnerReportCancelConfirm();
    closeOwnerPaymentReport({ force: true });
}

/**
 * إغلاق مودال البلاغ. بيسأل بس لما يكون فيه حاجة مكتوبة بتتضيع، ويقول هي إيه؛
 * الفورم الفاضي بيقفل على طول من غير أي سؤال.
 * @param {{ force?: boolean }} [options]
 */
function closeOwnerPaymentReport(options = {}) {
    const modal = document.getElementById('ownerPaymentReportModal');
    if (!modal) return;
    const force = options && options.force === true;
    const draft = force ? [] : ownerReportDraftParts();
    if (draft.length) { showOwnerReportCancelConfirm(draft); return; }
    hideOwnerReportCancelConfirm();
    if (typeof setModalVisibility === 'function') setModalVisibility(modal, false);
    setOwnerReportFormError('');
}

/** اسم الصورة المختارة تحت خانة الرفع — الملف نفسه مايتعرضش كصورة معاينة. */
function ownerReportPhotoPicked(input) {
    const name = document.getElementById('ownerReportPhotoName');
    const file = input?.files && input.files[0];
    if (!name) return;
    if (!file) { name.textContent = ''; name.classList.add('hidden'); return; }
    const kb = Math.round(Number(file.size) / 1024);
    const sizeText = kb > 1024 ? (Math.round(kb / 102.4) / 10) + ' ميجا' : kb + ' كيلو';
    name.textContent = file.name + ' · ' + (typeof toArabicDigits === 'function' ? toArabicDigits(sizeText) : sizeText);
    name.classList.remove('hidden');
}

/**
 * إرسال البلاغ: صورة (لو موجودة) على التخزين، وبعدها الدالة على السيرفر.
 * أي فشل بيوقف عند أول خطوة وبيقول للمالك السبب — مفيش بلاغ نص-نص.
 */
async function submitOwnerPaymentReport(event) {
    if (event && typeof event.preventDefault === 'function') event.preventDefault();
    if (typeof currentUserRole !== 'undefined' && currentUserRole !== 'owner') return;
    if (!activeBuildingId || !currentResidentId) return;
    const amountInput = /** @type {HTMLInputElement | null} */ (document.getElementById('ownerReportAmount'));
    const monthSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('ownerReportMonth'));
    const noteInput = /** @type {HTMLInputElement | null} */ (document.getElementById('ownerReportNote'));
    const photoInput = /** @type {HTMLInputElement | null} */ (document.getElementById('ownerReportPhoto'));
    const amountRaw = String(amountInput?.value || '');
    const amount = Number((typeof toLatinDigits === 'function' ? toLatinDigits(amountRaw) : amountRaw).replace(/[^0-9.]/g, ''));
    if (!Number.isFinite(amount) || amount <= 0) { setOwnerReportFormError(OWNER_REPORT_FORM_ERRORS.invalid_amount); return; }
    const rounded = Math.round(amount * 100) / 100;
    if (Math.abs(rounded - amount) > 0.000001) { setOwnerReportFormError(OWNER_REPORT_FORM_ERRORS.invalid_amount_precision); return; }
    if (rounded > 1000000) { setOwnerReportFormError(OWNER_REPORT_FORM_ERRORS.invalid_amount); return; }
    const monthKey = String(monthSelect?.value || '').trim();
    if (monthKey && !/^\d{4}-\d{2}$/.test(monthKey)) { setOwnerReportFormError(OWNER_REPORT_FORM_ERRORS.invalid_month); return; }
    const note = String(noteInput?.value || '').trim().slice(0, 500);
    const file = photoInput?.files && photoInput.files[0] ? photoInput.files[0] : null;
    ownerReportFormBusy(true);
    setOwnerReportFormError('');
    try {
        let photoPath = null;
        if (file) {
            const upload = await uploadOwnerPaymentProof({ buildingId: activeBuildingId, residentId: currentResidentId, file });
            if (!upload.ok) { setOwnerReportFormError(ownerReportFormErrorText(upload.reason)); return; }
            photoPath = upload.path;
        }
        const result = await recordOwnerPaymentReport({
            buildingId: activeBuildingId,
            residentId: currentResidentId,
            amount: rounded,
            monthKey: monthKey || null,
            // الطريقة بتتحدد وقت القبول عند المدير، مش المالك.
            method: null,
            note: note || null,
            photoPath
        });
        if (!result || !result.ok) { setOwnerReportFormError(ownerReportFormErrorText(result?.reason)); return; }
        closeOwnerPaymentReport({ force: true });
        toast(file ? 'تم إرسال البلاغ بالصورة للمدير — بانتظار مراجعته' : 'تم إرسال البلاغ للمدير — بانتظار مراجعته', 'success');
        await refreshOwnerPaymentReportsForOwner();
    } catch (error) {
        setOwnerReportFormError(OWNER_REPORT_FORM_ERRORS.upload_failed);
    } finally {
        ownerReportFormBusy(false);
    }
}

if (typeof module !== 'undefined' && module.exports) {
    module.exports = { ownerPaymentReportsSummary, OWNER_REPORT_DECIDED_WORDS };
}
