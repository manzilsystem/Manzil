// @ts-check
// بوّابة واحدة لشاشات المدير. الشريط السفلي (switchTab) والبحث العام بيسألوا نفس السؤال،
// عشان مايبقاش فيه قايمة صلاحيات تانية في مكان تاني تتناقض معاها بعدين.
function canUseManagerScreens() {
    return typeof currentUserRole !== 'undefined' && currentUserRole === 'manager';
}
function switchTab(tab) {
    if (!canUseManagerScreens()) { requireManager(); return; }
    const tabs = ['dashboard','income','expenses','cashbox','residents','reports'];
    if (!tabs.includes(tab)) return;
    // read before the loop unhides the tab: printResidentStatement() re-enters switchTab('reports') while its own panel is open
    const reportsOpen = !document.getElementById('tab-reports')?.classList.contains('hidden');
    if (tab !== 'reports' && typeof clearPrintableReport === 'function') clearPrintableReport();
    tabs.forEach(t => {
        document.getElementById('tab-' + t)?.classList.toggle('hidden', t !== tab);
        const button = document.getElementById('btn-' + t);
        button?.classList.toggle('active', t === tab);
        if (button) {
            if (t === tab) button.setAttribute('aria-current', 'page');
            else button.removeAttribute('aria-current');
        }
    });
    // an open row menu belongs to the tab that was showing: leaving it behind would float it over the next one
    if (typeof closeRowMenus === 'function') closeRowMenus();
    if (tab === 'reports' && !reportsOpen && typeof resetReportView === 'function') resetReportView();
    if (tab === 'reports' && typeof initReportTemplatesUI === 'function') initReportTemplatesUI();
    if (tab === 'reports' && typeof runReportQualityCheck === 'function') runReportQualityCheck();
    // أزرار التصدير اللي بتفتح disabled في الـHTML بتاخد سطر «مفيش بيانات» بدل ما تسكت.
    if (tab === 'reports' && typeof reportExportEmptyNoteWire === 'function') reportExportEmptyNoteWire();
    // التقارير بقت تتحمّل عند الطلب: أول دخول للتاب بيجيبها وبعد كده بيكمّل رسمها.
    if (tab === 'reports' && typeof manzilLoadReports === 'function') {
        manzilLoadReports().then(ok => { if (ok) manzilFinishReportsLoad(); });
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

const modalReturnFocus = new Map();
// The order the modals were actually opened in. DOM order is not stacking order: «ملف الشقة»
// sits earlier in the markup than «شيت الشقة» that opens it, so Escape and focus must follow
// what the user sees on top rather than the last dialog in the document.
const modalOpenOrder = [];

// ONE owner for page scroll locks. Nothing else may add or remove body.modal-open, or set
// overflow / position / touch-action on html or body. The state is derived from what is on the
// screen (the open dialogs), never toggled by a pair of add/remove calls that one failed path
// can leave unbalanced. It runs after every modal change, on every DOM class change that could
// matter, when the app comes back to the foreground, and after every touch, so a lock that
// somehow stays behind is released by the next touch instead of freezing the page.
const STRAY_LOCK_PROPS = ['overflow', 'overflow-x', 'overflow-y', 'position', 'touch-action', 'overscroll-behavior', 'top', 'padding-right', 'width', 'height'];
function syncScrollLocks() {
    if (typeof document === 'undefined' || !document.body) return;
    const anyOpen = getOpenModals().length > 0;
    if (document.body.classList.contains('modal-open') !== anyOpen) document.body.classList.toggle('modal-open', anyOpen);
    for (const root of [document.documentElement, document.body]) {
        if (!root.style || !root.getAttribute('style')) continue;
        for (const prop of STRAY_LOCK_PROPS) if (root.style.getPropertyValue(prop)) root.style.removeProperty(prop);
    }
}
let scrollLockSyncQueued = false;
function queueScrollLockSync() {
    if (scrollLockSyncQueued) return;
    scrollLockSyncQueued = true;
    requestAnimationFrame(() => { scrollLockSyncQueued = false; syncScrollLocks(); });
}
if (typeof document !== 'undefined' && typeof MutationObserver === 'function' && document.body) {
    // Only the lock-bearing nodes are watched: the body's own class and the dialogs. Watching the
    // whole subtree queued a frame on every class change the app makes, which slowed rendering.
    const observer = new MutationObserver(queueScrollLockSync);
    observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });
    const watchDialogs = () => document.querySelectorAll('[role="dialog"], [role="alertdialog"]').forEach(dialog => {
        if (dialog.hasAttribute('data-scroll-lock-watched')) return;
        dialog.setAttribute('data-scroll-lock-watched', '1');
        observer.observe(dialog, { attributes: true, attributeFilter: ['class', 'hidden', 'aria-hidden'] });
    });
    watchDialogs();
    document.addEventListener('DOMContentLoaded', watchDialogs);
    document.addEventListener('touchend', queueScrollLockSync, { capture: true, passive: true });
    document.addEventListener('visibilitychange', queueScrollLockSync);
    window.addEventListener('pageshow', queueScrollLockSync);
}

function getOpenModals() {
    return Array.from(document.querySelectorAll('[role="dialog"], [role="alertdialog"]'))
        // مساحة المنصة لوحة كاملة فوق التطبيق، وليها مودالاتها وقفل التمرير بتاعها
        // (#platformApp). مودالاتها بتتفتح وتتقفل بـ.ds-modal/.is-open مش بـ.hidden،
        // فلو حسبناها هنا التطبيق هيفتكرها مفتوحة على طول ويقفل تمرير الصفحة كلها.
        .filter(modal => !modal.closest('#platformApp'))
        .filter(modal => !modal.classList.contains('hidden'));
}

function getTopmostOpenModal() {
    const openModals = getOpenModals();
    // A blocking alert (e.g. the save-conflict dialog) always wins over forms,
    // whatever their DOM order is.
    const alerts = openModals.filter(modal => modal.getAttribute('role') === 'alertdialog');
    const candidates = alerts.length ? alerts : openModals;
    // Modals opened through setModalVisibility are ordered by the moment they opened; any
    // dialog shown by other means keeps its DOM position at the end of the list.
    const pool = candidates
        .filter(modal => modalOpenOrder.includes(modal.id))
        .sort((a, b) => modalOpenOrder.indexOf(a.id) - modalOpenOrder.indexOf(b.id))
        .concat(candidates.filter(modal => !modalOpenOrder.includes(modal.id)));
    return pool[pool.length - 1] || null;
}

function getModalFocusableElements(modal) {
    return Array.from(modal.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'
    )).filter(item => item.offsetParent !== null && !item.closest('[inert], [aria-hidden="true"]'));
}

function focusModal(modal) {
    if (!modal) return;
    const focusable = getModalFocusableElements(modal);
    // The first focusable element is not always the right entry point. In the sign-in modal
    // the identity panel comes before the form, so the phone link was focused first and the
    // focus ring landed on the number instead of the email field. An element marked
    // data-autofocus is the intended entry point and wins over DOM order.
    const preferred = modal.querySelector('[data-autofocus]');
    if (preferred && focusable.includes(preferred)) {
        preferred.focus({ preventScroll: true });
        // A phone-sized sign-in screen scrolls inside .auth-stage. Focusing the email
        // field used to leave the stage scrolled down, so the logo and heading opened
        // cut off. Reset both scrollers so the screen always opens at the top.
        const stage = modal.querySelector('.auth-stage');
        if (stage) stage.scrollTop = 0;
        window.scrollTo(0, 0);
        return;
    }
    if (focusable.length) {
        focusable[0].focus();
        return;
    }
    if (!modal.hasAttribute('tabindex')) modal.setAttribute('tabindex', '-1');
    modal.focus();
}

// An owner may open only the read-only assistant, which remains scoped to the linked unit.
const OWNER_ALLOWED_MODALS = new Set(['assistantModal', 'ownerSettingsModal']);

function setModalVisibility(modal, visible) {
    if (!modal) return;
    const id = modal.id;
    if (visible) {
        const wasHidden = modal.classList.contains('hidden');
        if (wasHidden) modalReturnFocus.set(id, document.activeElement);
        const openIndex = modalOpenOrder.indexOf(id);
        if (openIndex >= 0) modalOpenOrder.splice(openIndex, 1);
        modalOpenOrder.push(id);
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        modal.removeAttribute('inert');
        modal.setAttribute('aria-hidden', 'false');
        if (modal.getAttribute('role') !== 'alertdialog') modal.setAttribute('role', 'dialog');
        modal.setAttribute('aria-modal', 'true');
        syncScrollLocks();
        requestAnimationFrame(() => {
            if (!modal.classList.contains('hidden') && getTopmostOpenModal() === modal) focusModal(modal);
        });
        return;
    }
    const wasHidden = modal.classList.contains('hidden');
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    modal.setAttribute('aria-hidden', 'true');
    modal.setAttribute('inert', '');
    const closeIndex = modalOpenOrder.indexOf(id);
    if (closeIndex >= 0) modalOpenOrder.splice(closeIndex, 1);
    // مودال كان مقفول أصلاً: مفيش فوكس نرجّعه لمكانه، والقراءة اللي بتفرض layout كامل
    // (~97ms عند الإقلاع) مش لازمة. syncScrollLocks بيتنادى لوحده من الـMutationObserver.
    if (wasHidden) {
        modalReturnFocus.delete(id);
        return;
    }
    const returnFocus = modalReturnFocus.get(id);
    modalReturnFocus.delete(id);
    const topmostModal = getTopmostOpenModal();
    syncScrollLocks();
    if (!topmostModal) {
        if (returnFocus?.isConnected && typeof returnFocus.focus === 'function') returnFocus.focus();
    } else if (returnFocus?.isConnected && topmostModal.contains(returnFocus)) {
        returnFocus.focus();
    } else {
        focusModal(topmostModal);
    }
}

function openModal(id) {
    if (id !== 'pinLockModal' && !OWNER_ALLOWED_MODALS.has(id) && !requireManager()) return;
    const modal = document.getElementById(id);
    if (!modal) return;
    if (modal.classList.contains('hidden')) document.getElementById('toastContainer')?.replaceChildren();
    setModalVisibility(modal, true);
    if (id === 'backupModal') loadBackupConsole();
}

function closeModal(id) {
    if (['incomeModal', 'expenseModal', 'adjustmentModal', 'residentModal'].includes(id)
        && typeof clearAssistantOperationContext === 'function') {
        clearAssistantOperationContext();
    }
    if (id === 'appConfirmModal' && typeof appConfirmModalClosed === 'function') appConfirmModalClosed();
    setModalVisibility(document.getElementById(id), false);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => document.addEventListener('keydown', handleModalKeyboard), { once: true });
} else {
    document.addEventListener('keydown', handleModalKeyboard);
}

// الضغط على الخلفية (بره الكارت) بيقفل المودال، زي زر الإغلاق بالظبط.
// شاشة قفل الـPIN مستثناة: الخلفية فيها مش بتقفل، قفل أمان.
function handleModalBackdropClick(event) {
    const target = /** @type {HTMLElement} */ (event.target);
    if (!target || typeof target.id !== 'string' || !target.id.endsWith('Modal')) return;
    if (target.id === 'pinLockModal') return;
    // تغيير رمز المالك المؤقت خطوة إلزامية أول دخول: تحتها مفيش شاشة جاهزة، فقفلها
    // بضغطة بره المودال بيسيب صفحة فاضية. بنتجاهل الضغطة زي شاشة القفل بالظبط.
    if (target.id === 'ownerPinChangeModal') return;
    // رمز المالك المؤقت بيتعرض مرة واحدة، فضغطة بره المودال بتضيّعه. بنسأل الأول.
    if (target.id === 'ownerTempPinModal') {
        if (typeof confirmCloseOwnerTempPinModal === 'function') confirmCloseOwnerTempPinModal();
        return;
    }
    if (!target.classList.contains('fixed') || target.classList.contains('hidden')) return;
    closeModal(target.id);
}

document.addEventListener('click', handleModalBackdropClick);

function handleModalKeyboard(event) {
    const modal = getTopmostOpenModal();
    if (!modal) return;
    if (event.key === 'Escape' && modal.id !== 'pinLockModal' && modal.id !== 'ownerPinChangeModal') {
        event.preventDefault();
        if (modal.id === 'ownerTempPinModal' && typeof confirmCloseOwnerTempPinModal === 'function') {
            confirmCloseOwnerTempPinModal();
            return;
        }
        closeModal(modal.id);
        return;
    }
    if (event.key !== 'Tab') return;
    const items = getModalFocusableElements(modal);
    if (!items.length) {
        event.preventDefault();
        if (!modal.hasAttribute('tabindex')) modal.setAttribute('tabindex', '-1');
        /** @type {HTMLElement} */ (modal).focus();
        return;
    }
    const first = items[0], last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || !modal.contains(document.activeElement))) {
        event.preventDefault();
        /** @type {HTMLElement} */ (last).focus();
    } else if (!event.shiftKey && (document.activeElement === last || !modal.contains(document.activeElement))) {
        event.preventDefault();
        /** @type {HTMLElement} */ (first).focus();
    }
}

let pdfLibraryPromise = null;

/**
 * بيحمّل حزمة html2pdf أول مرة، وبعد كده بيرجّع نفس الوعد.
 * @param {'low'|'high'} [priority] أولوية تحميل السكربت؛ التسخين في وقت خامل بيطلبها low.
 */
function loadPdfLibrary(priority) {
    if (typeof window.html2pdf === 'function') return Promise.resolve();
    if (pdfLibraryPromise) return pdfLibraryPromise;

    pdfLibraryPromise = new Promise((resolve, reject) => {
        const script = document.createElement('script');
        // Self-hosted: the CSP only allows scripts from this origin, so a CDN copy never loads.
        // البصمة (?v=) بتخلّي الـservice worker يخدّم الحزمة من الكاش بدل ما يسأل الشبكة في كل
        // تصدير، وبتخلي المسار هو نفسه اللي متخزّن في OPTIONAL_SHELL (src/sw.template.js).
        const release = String(window.MANZIL_RELEASE || '').trim();
        script.src = release ? 'vendor/html2pdf.bundle.min.js?v=' + release : 'vendor/html2pdf.bundle.min.js';
        script.async = true;
        if (priority && 'fetchPriority' in script) /** @type {any} */ (script).fetchPriority = priority;
        script.onload = () => {
            if (typeof window.html2pdf === 'function') resolve();
            else reject(new Error('pdf_library_unavailable'));
        };
        script.onerror = () => reject(new Error('pdf_library_failed_to_load'));
        document.head.appendChild(script);
    }).catch(error => {
        pdfLibraryPromise = null;
        throw error;
    });
    return pdfLibraryPromise;
}

/** نقطة الدخول اللي كل مسارات التصدير بتنادي عليها؛ بتشارك نفس وعد التسخين. */
function ensurePdfLibrary() {
    return loadPdfLibrary('high');
}

async function initApp() {
    stampCurrentRelease();
    await initSupabaseApp();
    // معالج مفاتيح عرض التقارير جوه حزمة التطبيق (js/reports/core/shared.js): بنربطه بعد ما توصل.
    // قبله أي keydown على شاشة الدخول كان بيرمي ReferenceError.
    if (window.manzilShellReady) await window.manzilShellReady;
    document.addEventListener('keydown', handleReportViewKeydown);
    // التطبيق جاهز: نحضّر مكتبة التصدير وخطوطه في وقت خامل بدل ما أول تصدير يدفع تمنهم.
    prewarmPdfExport();
}

// ===== تسخين تصدير PDF في وقت خامل =====
// أول تصدير بيدفع تمن تحميل الحزمة (946KB، نحو 0.3 ث تحليل وتشغيل على جهاز مكتبي وأكتر على
// الموبايل) وتحميل أوزان خط Cairo. التسخين بينقل التمن ده لوقت مافيهوش شغل، وما بيغيّرش ناتج
// التصدير: نفس المكتبة ونفس الخطوط ونفس دالة الرسم.
const PDF_PREWARM_IDLE_TIMEOUT_MS = 4000;
const PDF_PREWARM_FALLBACK_DELAY_MS = 1500;
// نفس أوزان Cairo اللي loadReportPdfFonts (js/reports/core/shared.js) بتحمّلها قبل الرسم.
const PDF_PREWARM_FONT_WEIGHTS = ['400', '600', '700', '900'];
const PDF_PREWARM_FONT_SAMPLE = 'تقرير المالك 0123456789';
/** idle → scheduled → started → done | skipped. بيبدأ مرة واحدة بس في عمر الصفحة. */
let pdfPrewarmState = 'idle';

/** اتصال بطيء أو Save-Data: التسخين بيتخطّى، وأول تصدير بيحمّل زي الأول وقت الطلب. */
function pdfPrewarmAllowed() {
    const connection = /** @type {any} */ (navigator).connection || /** @type {any} */ (navigator).mozConnection || /** @type {any} */ (navigator).webkitConnection;
    if (!connection) return true;
    if (connection.saveData) return false;
    return !/^(slow-2g|2g|3g)$/.test(String(connection.effectiveType || ''));
}

/** يفك أوزان خط الورقة قبل الرسم، بنفس الطريقة اللي التصدير بيعملها. */
async function prewarmPdfFonts() {
    if (typeof document === 'undefined' || !document.fonts || typeof document.fonts.load !== 'function') return;
    if (typeof loadReportPdfFonts === 'function') { await loadReportPdfFonts(); return; }
    try {
        await Promise.all(PDF_PREWARM_FONT_WEIGHTS.map(weight => document.fonts.load(weight + ' 16px Cairo', PDF_PREWARM_FONT_SAMPLE)));
    } catch (error) { /* التصدير بيحمّل الخطوط تاني، فالناتج بيفضل صح */ }
}

/**
 * بيبدأ التسخين مرة واحدة بس، وبيعيد استخدام نفس وعد ensurePdfLibrary، فلو المستخدم ضغط تصدير
 * في نص التسخين مافيش تحميل تاني للحزمة.
 */
function prewarmPdfExport() {
    if (pdfPrewarmState !== 'idle') return;
    pdfPrewarmState = 'scheduled';
    const warm = () => {
        if (pdfPrewarmState !== 'scheduled') return;
        if (!pdfPrewarmAllowed()) { pdfPrewarmState = 'skipped'; return; }
        pdfPrewarmState = 'started';
        loadPdfLibrary('low')
            .then(() => prewarmPdfFonts())
            .catch(() => { /* فشل التسخين مالوش لازمة: التصدير بيحاول بنفسه */ })
            .then(() => { pdfPrewarmState = 'done'; });
    };
    // بعد ما التطبيق يبقى جاهز، وفي وقت مافيهوش رسم ولا تفاعل.
    if (typeof requestIdleCallback === 'function') requestIdleCallback(warm, { timeout: PDF_PREWARM_IDLE_TIMEOUT_MS });
    else setTimeout(warm, PDF_PREWARM_FALLBACK_DELAY_MS);
}

// The copyright year follows the clock, and the intro screen leaves the DOM once its fade ends.
function initBrandChrome() {
    const year = new Date().getFullYear();
    document.querySelectorAll('[data-copyright-year]').forEach(node => { node.textContent = (typeof displayMonth === 'function' ? displayMonth(year) : String(year)); });
    const splash = document.getElementById('appSplash');
    if (splash) {
        const remove = () => splash.remove();
        splash.addEventListener('animationend', event => { if (event.animationName === 'app-splash-out') remove(); });
        // السبلاش ما يختفيش غير لما الشاشة تحته تبقى جاهزة: قبل كده كان بيختفي بمؤقته
        // ويسيب المستخدم أمام شاشة فاضية ثانية ونص على الموبايل. الحد الأدنى يمنع الوميض.
        const startedAt = performance.now();
        let dismissed = false;
        const dismiss = () => {
            if (dismissed || !splash.isConnected) return;
            dismissed = true;
            const wait = Math.max(0, 400 - (performance.now() - startedAt));
            setTimeout(() => { splash.style.animationPlayState = 'running'; }, wait);
        };
        const shown = (selector) => {
            const node = document.querySelector(selector);
            if (!node) return false;
            const style = getComputedStyle(node);
            return style.display !== 'none' && style.visibility !== 'hidden' && node.getBoundingClientRect().height > 0;
        };
        // أي واجهة من التطبيق تعني إن السبلاش خلص شغله: شاشة الدخول أو الشاشة الرئيسية أو بوابة المالك.
        // كان مربوط بشاشة الدخول بس، فمسار المدير كان يفضل تحت السبلاش ثواني زيادة.
        const appReady = () => document.body.classList.contains('session-locked')
            || shown('.auth-shell') || shown('#tab-home') || shown('#ownerPortal');
        const poll = setInterval(() => { if (appReady()) { clearInterval(poll); dismiss(); } }, 100);
        // لو الإقلاع اتأخر أو فشل، السبلاش ما يفضلش للأبد
        setTimeout(() => { clearInterval(poll); dismiss(); }, 3000);
    }
}

document.addEventListener('DOMContentLoaded', initBrandChrome);
document.addEventListener('DOMContentLoaded', initApp);

// CSP stage 2: delegated event dispatcher. Inline on* handler attributes are
// blocked when script-src drops 'unsafe-inline', so converted elements carry
// data-on / data-action / data-args / data-pass and these listeners route the
// event to the named global. The whitelist is generated by the codemod from
// the converted call sites (batch 1: index.html): a data-action naming
// anything else is ignored, so injected markup cannot reach an arbitrary global.
const DELEGATED_ACTIONS = new Set([
    'acceptOwnerPaymentReport',
    'addIncomeLine',
    'addOwnerReportPhone',
    'addSubscriptionRateChange',
    'appConfirmAccept',
    'appConfirmReasonInput',
    'applyApartmentsPreset',
    'applyCashFlowPreset',
    'applyIncomeMonthQuickAction',
    'applyNoticeTemplate',
    'applyPeriodReportPreset',
    'applyTemplate',
    'assistantComposerEvent',
    'assistantShareArrearsWhatsApp',
    'cancelAdjustmentEdit',
    'cancelAssistantMutation',
    'cancelAssistantResidentEntry',
    'cancelDatabaseRestore',
    'cancelOwnerReportReject',
    'cancelPasswordRecovery',
    'changeIncomeWizardStep',
    'clearAnnualSummaryFilters',
    'clearCashForecastFilters',
    'clearCollectionCurveFilters',
    'clearInsightsFilters',
    'clearOwnerStatementsFilters',
    'clearReportFilters',
    'clearReportIndexSearch',
    'clearResidentFilters',
    'closeManagerSignup',
    'closeModal',
    'closeOwnerPaymentReport',
    'dismissOwnerReportCancel',
    'confirmOwnerReportCancel',
    'closeOwnerPinChange',
    'closeOwnerReportPhoto',
    'closeOwnerTempPinModal',
    'confirmAssistantMutationDelete',
    'confirmBuildingSelection',
    'confirmDatabaseRestore',
    'confirmOwnerReportReject',
    'contactOwnerManager',
    'copyNoticeToClipboard',
    'copyOwnerTempPin',
    'dashboardDetailGo',
    'decideSignupRequest',
    'deleteAdjustment',
    'deleteExpense',
    'deleteIncome',
    'deleteNotice',
    'deleteResident',
    'deleteTemplate',
    'dismissInstallCard',
    'dismissVersionConflict',
    'downloadDatabaseBackup',
    'editAdjustment',
    'editResident',
    'editResidentFromProfile',
    'exportActiveIncomeReceiptImage',
    'exportAdjustmentsReportCsv',
    'exportAdjustmentsReportExcel',
    'exportAdjustmentsReportPdf',
    'exportAnnualSummaryCsv',
    'exportAnnualSummaryExcel',
    'exportAnnualSummaryPdf',
    'exportApartmentsCsv',
    'exportApartmentsExcel',
    'exportApartmentsPdf',
    'exportArrearsCSV',
    'exportArrearsExcel',
    'exportArrearsPdf',
    'exportAuditLogCsv',
    'exportAuditLogExcel',
    'exportAuditLogPdf',
    'exportCashboxExcel',
    'exportCashFlowCsv',
    'exportCashFlowExcel',
    'exportCashFlowPdf',
    'exportCashForecastCsv',
    'exportCashForecastExcel',
    'exportCashForecastPdf',
    'exportCollectionCurveCsv',
    'exportCollectionCurveExcel',
    'exportCollectionCurvePdf',
    'exportExpensesReportCsv',
    'exportExpensesReportExcel',
    'exportExpensesReportPdf',
    'exportExpenseVarianceCsv',
    'exportExpenseVarianceExcel',
    'exportExpenseVariancePdf',
    'exportJSON',
    'exportLandlordReportPdf',
    'exportLandlordReportExcel',
    'exportMonthlyCloseCsv',
    'exportMonthlyCloseExcel',
    'exportMonthlyClosePdf',
    'exportOperatingProfitCsv',
    'exportOperatingProfitExcel',
    'exportOperatingProfitPdf',
    'exportOwnerStatementsCsv',
    'exportOwnerStatementsExcel',
    'exportOwnerStatementsPdf',
    'exportPayerBehaviorCsv',
    'exportPayerBehaviorExcel',
    'exportPayerBehaviorPdf',
    'exportPaymentMethodsCsv',
    'exportPaymentMethodsExcel',
    'exportPaymentMethodsPdf',
    'exportPeriodReportCsv',
    'exportPeriodReportExcel',
    'exportPeriodReportPdf',
    'exportResidentStatementCsv',
    'exportResidentStatementExcel',
    'exportResidentStatementPdf',
    'exportToCSV',
    'exportUnitReportPdf',
    'filterReportIndex',
    'focusReportStep',
    'generateAdjustmentsReport',
    'generateAnnualSummaryReport',
    'generateApartmentsReport',
    'generateCashFlowReport',
    'generateCashForecastReport',
    'generateCollectionCurveReport',
    'generateExpensesReport',
    'generateExpenseVarianceReport',
    'generateLandlordReport',
    'generateOperatingProfitReport',
    'generateOwnerStatementsReport',
    'generatePayerBehaviorReport',
    'generatePaymentMethodsReport',
    'generatePeriodReport',
    'generateResidentStatement',
    'handleAdjustmentSubmit',
    'handleAssistantComposerKeydown',
    'handleExpenseSubmit',
    'handleIncomeAmountInput',
    'handleIncomeEditPurposeChange',
    'handleIncomeEditSubmit',
    'handleIncomeLinePurposeChange',
    'handleIncomeMonthPickerChange',
    'handleIncomeMonthToggle',
    'handleIncomePurposeChange',
    'handleIncomeResidentChange',
    'handleIncomeSettlementChange',
    'handleIncomeSubmit',
    'handleNoticeSubmit',
    'handleReportTabKeydown',
    'handleResidentSubmit',
    'handleSettingsTabKeydown',
    'importJSON',
    'insertReminderVariable',
    'installManzilApp',
    'invalidateAdjustmentsReportPreview',
    'invalidateAnnualSummaryPreview',
    'invalidateApartmentsPreview',
    'invalidateCashFlowPreview',
    'invalidateCashForecastPreview',
    'invalidateCollectionCurvePreview',
    'invalidateExpensesReportPreview',
    'invalidateExpenseVariancePreview',
    'invalidateLandlordReportPreview',
    'invalidateMonthlyClosePreview',
    'invalidateOwnerStatementsPreview',
    'invalidatePayerBehaviorPreview',
    'invalidatePaymentMethodsPreview',
    'invalidatePeriodReportPreview',
    'invalidateResidentStatementPreview',
    'loadBackupConsole',
    'loadMonthlyCloseReport',
    'loadSecurityAudit',
    'exportSecurityAuditCsv',
    'loadSettingsBackupSummary',
    'lockCurrentSession',
    'markAllManagerNotificationsRead',
    'showMoreEarlierNotifications',
    'markAllOwnerNotificationsRead',
    'markOwnerNotificationRead',
    'notifyOwnerOfReportDecision',
    'notifyPendingReportDecision',
    'onApartmentsComparisonChange',
    'onApartmentsRangeChange',
    'onCashFlowComparisonChange',
    'onCashFlowRangeChange',
    'onExpensesComparisonChange',
    'onExpensesReportRangeChange',
    'onPeriodComparisonChange',
    'onRealCashMonthChange',
    'onPeriodReportRangeChange',
    'openAbdoSettingsFromAssistant',
    'openAdjustmentFromProfile',
    'openApartmentSheet',
    'openArrearsRemindersList',
    'openAssistantModal',
    'openAssistantMutationEdit',
    'openAssistantResidentEntry',
    'openBackupFromSettings',
    'openDashboardDetail',
    'openEditingSubscriptionRates',
    'openExpenseEditModal',
    'openExpenseModal',
    'openIncomeEditModal',
    'openIncomeReceiptModal',
    'openManagerNotification',
    'openManagerSignup',
    'openModal',
    'openNewIncomeModal',
    'openNoticeModal',
    'openOwnerNotificationTarget',
    'openOwnerPaymentReport',
    'openOwnerPinChange',
    'openOwnerReportPhoto',
    'openOwnerReportsQueue',
    'openOwnerSettings',
    'openResidentIncomeFromProfile',
    'openResidentModal',
    'openResidentProfile',
    'openResidentStatementFromProfile',
    'openResidentSuspendModal',
    'openSettingsModal',
    'openSignupRequests',
    'openSubscriptionRatesFromProfile',
    'openTransactionDetail',
    'ownerReportPhotoPicked',
    'previewCashTransfer',
    'previewExpense',
    'previewIncomeAllocation',
    'printActiveIncomeReceipt',
    'printAdjustmentsReport',
    'printAnnualSummaryReport',
    'printApartmentsReport',
    'printArrearsReport',
    'printCashFlowReport',
    'printCashForecastReport',
    'printCollectionCurveReport',
    'printExpensesReport',
    'printExpenseVarianceReport',
    'printLandlordReport',
    'printMonthlyClose',
    'printOperatingProfit',
    'printOwnerReceipt',
    'printOwnerStatementsReport',
    'printPayerBehaviorReport',
    'printPaymentMethodsReport',
    'printPeriodReport',
    'printResidentStatement',
    'provisionOwnerAccess',
    'refreshAfterVersionConflict',
    'refreshOwnerReportsQueue',
    'rejectOwnerPaymentReport',
    'removeBuildingManager',
    'removeIncomeLine',
    'renderArrearsReport',
    'renderAuditLog',
    'renderCashbox',
    'renderDashboard',
    'renderExpenseTable',
    'renderIncomeTable',
    'renderResidentsGrid',
    'renderSettingsOwnerAccess',
    'reportOwnerPaymentFromButton',
    'requestDatabaseBackup',
    'requestDatabaseRestore',
    'requestManagerPasswordReset',
    'requestOwnerPinOnWhatsApp',
    'resetAssistantChat',
    'resetAssistantChatFromSettings',
    'resetAssistantIntroFromSettings',
    'resetReceiptTemplate',
    'resetReminderTemplate',
    'resumeResidentSuspend',
    'retryOwnerReportLink',
    'runReportQualityCheck',
    'saveExpenseThreshold',
    'saveResidentAndProvisionOwner',
    'saveResidentSuspend',
    'saveSettings',
    'selectOwnerUnit',
    'sendActiveIncomeReceiptOnWhatsApp',
    'sendArrearsReminderFor',
    'sendAssistantMessage',
    'sendBulkArrearsReminders',
    'sendIncomeReceiptOnWhatsApp',
    'sendOwnerTempPinOnWhatsApp',
    'sendSettingsPasswordReset',
    'sendWhatsAppReminder',
    'sendWhatsAppReminderFromProfile',
    'setApartmentFileTab',
    'setArrearsReminderFilter',
    'setArrearsReminderTone',
    'setIncomeNoteSuggestion',
    'setIncomeView',
    'setLoginMode',
    'setPrintPaper',
    'setResidentStatusFilter',
    'setTheme',
    'shareNoticeToWhatsApp',
    'showMoreArrearsReminders',
    'showReportIndex',
    'showSettingsOverview',
    'submitCashTransfer',
    'submitFirstOwnerPinChange',
    'submitManagerSignup',
    'submitOwnerPaymentReport',
    'submitPasswordRecovery',
    'submitSupabaseLogin',
    'switchReportTab',
    'switchSettingsTab',
    'switchTab',
    'syncResidentSuspendReviewMin',
    'toggleAllResidentFloors',
    'toggleArrearsReminderPreview',
    'toggleAuthPasswordVisibility',
    'toggleCashboxMore',
    'toggleExpenseFilters',
    'toggleIncomeFilters',
    'toggleIncomeOtherMonth',
    'toggleManagerEarlierNotifications',
    'toggleManagerNotificationGroup',
    'toggleManagerNotifications',
    'toggleNotificationPreference',
    'toggleOwnerNotificationsMenu',
    'toggleOwnerSection',
    'togglePush',
    'toggleQuickTheme',
    'toggleReportPrintTools',
    'toggleResidentFilters',
    'toggleResidentFloor',
    'toggleResidentTenantFields',
    'updateAdjustmentDueHint',
    'updateAdjustmentKindChange',
    'updateAssistantComposerState',
    'updateBackupDownloadButton',
    'updateResidentApartmentOptions',
    'updateRestoreConfirmButton',
]);

// الأزرار اللي دوالها في js/assistant.js، والملف ده بيتحمّل عند الطلب مش مع فتحة التطبيق.
const ASSISTANT_OWNED_ACTIONS = new Set([
    'assistantComposerEvent',
    'assistantShareArrearsWhatsApp',
    'cancelAssistantMutation',
    'cancelAssistantResidentEntry',
    'confirmAssistantMutationDelete',
    'handleAssistantComposerKeydown',
    'openAssistantModal',
    'openAssistantMutationEdit',
    'openAssistantResidentEntry',
    'resetAssistantChat',
    'sendAssistantMessage',
    'updateAssistantComposerState',
]);
// نفس الضغطة بتتعاد مرة واحدة بس بعد ما الملف يتحمّل.
const assistantRetriedEvents = new WeakSet();
// ضغطة وصلت والحزمة (js/shell-loader.js) لسه بتحمّل: بنعيدها مرة واحدة بعد ما توصل.
const shellRetriedEvents = new WeakSet();

function delegatedActionArgs(el) {
    const raw = el.getAttribute('data-args');
    if (!raw) return [];
    try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        return [];
    }
}

function delegatedActionDispatch(event) {
    if (!event.target || typeof event.target.closest !== 'function') return;
    const el = event.target.closest('[data-on~="' + event.type + '"]');
    if (!el) return;
    const action = el.getAttribute('data-action');
    if (!DELEGATED_ACTIONS.has(action)) return;
    const fn = /** @type {(...args: any[]) => any} */ (/** @type {any} */ (window)[action]);
    if (typeof fn !== 'function') {
        // المساعد بيتحمّل عند أول ضغطة على زر تبعّه: بنستنّى الملف وبعدين بننفّذ نفس الضغطة.
        if (ASSISTANT_OWNED_ACTIONS.has(action) && typeof manzilLoadAssistant === 'function' && !assistantRetriedEvents.has(event)) {
            assistantRetriedEvents.add(event);
            manzilLoadAssistant().then(loaded => { if (loaded) delegatedActionDispatch(event); });
            return;
        }
        // الحزمة بقت تتحمّل في الخلفية بعد شاشة الدخول، فنقدر نوصّل ضغطة قبل ما موديولها يوصل.
        // الضغطة بتتأجل وتتنفذ تاني بدل ما تضيع من غير أي أثر على الشاشة.
        if (window.manzilShellReady && !shellRetriedEvents.has(event)) {
            shellRetriedEvents.add(event);
            // إرسال الفورم كان هيعمل reload قبل ما نلحق: نلغيه دلوقتي، والهاندلر بيلغيه تاني بنفسه.
            if (event.cancelable) event.preventDefault();
            window.manzilShellReady.then(() => { if (typeof /** @type {any} */ (window)[action] === 'function') delegatedActionDispatch(event); });
        }
        return;
    }
    const pass = el.getAttribute('data-pass');
    if (pass === 'event') {
        fn.call(el, event);
        return;
    }
    if (pass === 'element') {
        const args = delegatedActionArgs(el);
        fn.apply(el, args.length ? args : [el]);
        return;
    }
    if (pass === 'value') {
        fn.call(el, el.value);
        return;
    }
    fn.apply(el, delegatedActionArgs(el));
}

for (const delegatedEventType of ['click', 'change', 'input', 'submit', 'keydown']) {
    document.addEventListener(delegatedEventType, delegatedActionDispatch);
}

/**
 * Every export builds its rows from the same display helpers as the screen, so the file inherited
 * Arabic-Indic digits. A spreadsheet and a PDF keep Latin digits (the data must stay a number);
 * wrapping the export entry points in raw-digit mode does that once, for all of them.
 */
if (typeof window !== 'undefined' && typeof withRawDigits === 'function') {
    Object.keys(window).forEach(name => {
        const fn = window[name];
        if (typeof fn !== 'function' || fn.__rawDigitsWrapped) return;
        if (!/^(export|download)[A-Z]/.test(name)) return;
        const wrapped = function (...args) {
            return withRawDigits(() => fn.apply(this, args));
        };
        wrapped.__rawDigitsWrapped = true;
        window[name] = wrapped;
    });
}

/* قايمة «⋯» في الهيدر (≤430): فتح/قفل بالنقر، Esc، والضغط برّه.
   الأزرار جوه القايمة هي نفس أزرار التطبيق الأصلية بنفس الـid والـdata-action،
   فمفيش وظيفة اتكررت ولا اتلغت. */
/**
 * الورق لاتيني زي ملف الـPDF (قرار محمد): الشاشة عربي-هندي، والطباعة والتصدير لاتيني.
 * الطباعة بتطبع نفس DOM الشاشة، فبنحوّل الأرقام والفواصل لحظة الطباعة بس وبعدها
 * بنرجّع النص زي ما كان — من غير أي تغيير في الشاشة.
 */
(function setupPrintDigits() {
    const host = /** @type {any} */ (window);
    if (typeof window === 'undefined' || host.__printDigitsReady) return;
    const nativePrint = window.print.bind(window);
    const ARABIC = '٠١٢٣٤٥٦٧٨٩';
    const toLatin = text => String(text)
        .replace(/[٠-٩]/g, digit => String(ARABIC.indexOf(digit)))
        .replace(/\u066C/g, ',')
        .replace(/\u066B/g, '.');
    window.print = function printWithLatinDigits() {
        const area = document.getElementById('printableArea') || document.body;
        const walker = document.createTreeWalker(area, NodeFilter.SHOW_TEXT);
        /** @type {Array<[Node, string]>} */
        const changed = [];
        let node = walker.nextNode();
        while (node) {
            const value = node.nodeValue;
            if (value && /[٠-٩\u066C\u066B]/.test(value)) {
                changed.push([node, value]);
                node.nodeValue = toLatin(value);
            }
            node = walker.nextNode();
        }
        try {
            nativePrint();
        } finally {
            changed.forEach(pair => { /** @type {Text} */ (pair[0]).nodeValue = pair[1]; });
        }
    };
    host.__printDigitsReady = true;
})();

function bindHeaderMore() {
    const wrap = document.getElementById('headerMore');
    const button = document.getElementById('headerMoreBtn');
    const menu = document.getElementById('headerMoreMenu');
    if (!wrap || !button || !menu) return;
    if (wrap.getAttribute('data-bound') === 'true') return;
    wrap.setAttribute('data-bound', 'true');
    const isOpen = () => !menu.classList.contains('hidden');
    const setOpen = (open) => {
        menu.classList.toggle('hidden', !open);
        button.setAttribute('aria-expanded', String(open));
        wrap.classList.toggle('is-open', open);
    };
    button.addEventListener('click', (event) => {
        event.stopPropagation();
        setOpen(!isOpen());
    });
    document.addEventListener('click', (event) => {
        if (!isOpen()) return;
        if (!(event.target instanceof Node) || wrap.contains(event.target)) return;
        setOpen(false);
    });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !isOpen()) return;
        setOpen(false);
        button.focus();
    });
    menu.addEventListener('click', (event) => {
        if (event.target instanceof Element && event.target.closest('button')) setOpen(false);
    });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindHeaderMore, { once: true });
else bindHeaderMore();
