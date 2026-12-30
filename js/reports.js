// @ts-check

/* اسم المدير للورق: managerDisplayName في js/state.js (بيحمي من «مدير النظام»). الـfallback
   موجود لأن تستات التقارير بتشغّل الملف ده لوحده في vm من غير state.js. */
function reportIsSubscriptionPayment(payment) {
    const purpose = String(payment?.purposeCode || '').trim();
    if (purpose === 'settlement') return true;
    if (typeof isSubscriptionIncome === 'function') return isSubscriptionIncome(payment);
    return !purpose || purpose === 'subscription';
}

function getReportCashAccountFilter(id) {
    if (typeof document === 'undefined') return '';
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
    return normalizeReportCashAccountFilter(select?.value || '');
}

function getReportPaymentMethodFilter(id) {
    if (typeof document === 'undefined') return '';
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
    return normalizeReportPaymentMethodFilter(select?.value || '');
}

function getReportResidentFilter(id) {
    if (typeof document === 'undefined') return '';
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
    return normalizeReportResidentFilter(select?.value || '');
}

/** The same label for text read on screen. PDF, CSV and the owners' reports keep reportResidentFilterLabel (Latin). */
function reportResidentFilterLabelDisplay(residentFilter) {
    const resident = getReportResident(residentFilter);
    return resident ? `شقة ${toArabicDigits(resident.apartmentNumber)} · ${resident.name}` : 'كل الشقق';
}

function reportResidentFileSlug(residentFilter) {
    const resident = getReportResident(residentFilter);
    return resident ? String(resident.apartmentNumber || resident.id).trim() : '';
}

function getReportClearRange() {
    const current = getCurrentMonth();
    const currentKey = monthLabelToKey(current);
    const from = currentKey ? (getStatementMonthLabel(shiftStatementMonthKey(currentKey, -5)) || current) : current;
    return { from, to: current };
}

function setReportFilterControlValue(id, value) {
    const control = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (document.getElementById(id));
    if (control) control.value = value;
}

/** إعادة الفلاتر إلى حالتها الافتراضية دون حذف أي سجل مالي. */
function clearReportFilters(tab) {
    if (!REPORT_FILTER_DESCRIPTORS[tab]) return false;
    const range = getReportClearRange();
    switch (tab) {
        case 'landlord':
            setReportFilterControlValue('reportMonthSelect', getCurrentMonth());
            ['landlordReportResident', 'landlordReportPurpose', 'landlordReportCashAccount', 'landlordReportPaymentMethod']
                .forEach(id => setReportFilterControlValue(id, ''));
            invalidateLandlordReportPreview();
            break;
        case 'period':
            ['periodReportPurpose', 'periodReportCashAccount', 'periodReportResident']
                .forEach(id => setReportFilterControlValue(id, ''));
            setReportFilterControlValue('periodReportComparison', 'none');
            setReportFilterControlValue('periodReportPreset', '6');
            applyPeriodReportPreset();
            break;
        case 'cashflow':
            setReportFilterControlValue('cashFlowCashAccount', '');
            setReportFilterControlValue('cashFlowComparison', 'none');
            setReportFilterControlValue('cashFlowPreset', '6');
            applyCashFlowPreset();
            break;
        case 'collections':
            setReportFilterControlValue('collectionsPreset', '6');
            setReportFilterControlValue('collectionsResident', '');
            setReportFilterControlValue('collectionsPurpose', '');
            setReportFilterControlValue('collectionsCashAccount', '');
            setReportFilterControlValue('collectionsPaymentMethod', '');
            setReportFilterControlValue('collectionsBasis', 'due-month');
            setReportFilterControlValue('collectionsSearch', '');
            applyCollectionsPreset();
            break;
        case 'expenses':
            setReportFilterControlValue('expensesReportFrom', range.from);
            setReportFilterControlValue('expensesReportTo', range.to);
            setReportFilterControlValue('expensesReportCashAccount', '');
            setReportFilterControlValue('expensesReportCategory', '');
            setReportFilterControlValue('expensesReportComparison', 'none');
            setReportFilterControlValue('expensesReportSearch', '');
            setReportFilterControlValue('expensesReportMin', '');
            setReportFilterControlValue('expensesReportMax', '');
            invalidateExpensesReportPreview();
            break;
        case 'adjustments':
            setReportFilterControlValue('adjustmentsReportFrom', range.from);
            setReportFilterControlValue('adjustmentsReportTo', range.to);
            setReportFilterControlValue('adjustmentsReportResident', '');
            setReportFilterControlValue('adjustmentsReportKind', '');
            invalidateAdjustmentsReportPreview();
            break;
        case 'statement':
            // المالك مطلوب لبناء الكشف، لذلك يبقى كما هو ويُمسح غرض التحصيل فقط.
            setReportFilterControlValue('statementPurpose', '');
            invalidateResidentStatementPreview();
            break;
        case 'apartments':
            setReportFilterControlValue('apartmentsReportResident', '');
            setReportFilterControlValue('apartmentsReportComparison', 'none');
            setReportFilterControlValue('apartmentsReportPreset', '6');
            applyApartmentsPreset();
            break;
        case 'monthlyClose':
            setReportFilterControlValue('monthlyCloseMonthSelect', getCurrentMonth());
            invalidateMonthlyClosePreview();
            break;
        case 'arrears':
            resetArrearsFilters();
            break;
        case 'audit':
            setReportFilterControlValue('auditLogSearch', '');
            renderAuditLog();
            break;
        default:
            return false;
    }
    renderReportFilterSummaries();
    return true;
}

function normalizeReportIndexSearch(value) {
    return String(value || '')
        .toLowerCase()
        .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
        .replace(/[أإآ]/g, 'ا')
        .replace(/ة/g, 'ه')
        .replace(/ى/g, 'ي')
        .replace(/\s+/g, ' ')
        .trim();
}

function filterReportIndex() {
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById('reportIndexSearch'));
    const term = normalizeReportIndexSearch(input?.value || '');
    const clear = document.getElementById('reportIndexClear');
    if (clear) clear.hidden = !term;

    let visible = 0;
    document.querySelectorAll('.report-index-item[data-report-nav]').forEach(item => {
        const card = /** @type {HTMLElement} */ (item);
        const searchable = [
            card.closest('.report-index-group')?.querySelector('.report-index-group-head h3')?.textContent,
            card.querySelector('.report-index-copy b')?.textContent,
            card.querySelector('.report-index-copy small')?.textContent,
            card.querySelector('.report-index-badge')?.textContent
        ].join(' ');
        const matches = !term || normalizeReportIndexSearch(searchable).includes(term);
        card.hidden = !matches;
        card.classList.toggle('hidden', !matches);
        if (matches) visible += 1;
    });

    document.querySelectorAll('.report-index-group').forEach(group => {
        const section = /** @type {HTMLElement} */ (group);
        section.hidden = !section.querySelector('.report-index-item:not([hidden])');
    });
    const empty = document.getElementById('reportIndexEmpty');
    if (empty) empty.hidden = visible > 0;
    syncReportNavTabIndex();
    return visible;
}

function clearReportIndexSearch() {
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById('reportIndexSearch'));
    if (input) input.value = '';
    filterReportIndex();
    input?.focus();
}

function handleReportTabKeydown(event) {
    if (!['ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
    const items = [...document.querySelectorAll('[data-report-nav]')].filter(item => !item.classList.contains('hidden'));
    const current = document.activeElement?.closest?.('[data-report-nav]');
    const currentIndex = items.indexOf(current);
    if (currentIndex < 0) return;
    event.preventDefault();
    const nextIndex = event.key === 'Home'
        ? 0
        : event.key === 'End'
            ? items.length - 1
            : (currentIndex + (event.key === 'ArrowLeft' ? 1 : -1) + items.length) % items.length;
    const next = /** @type {HTMLElement} */ (items[nextIndex]);
    next.focus();
    syncReportNavTabIndex();
}

/** التنقل السريع بين أقسام التقرير المفتوح دون تغيير بيانات المعاينة. */
function focusReportStep(step) {
    const allowed = ['filters', 'preview', 'export'];
    const target = allowed.includes(step) ? step : 'preview';
    document.querySelectorAll('[data-report-step]').forEach(button => {
        const active = button.getAttribute('data-report-step') === target;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    const active = /** @type {HTMLElement | null} */ (document.querySelector('[data-report-nav].is-active'));
    const tab = active?.dataset?.reportNav || '';
    const panelId = REPORT_PANEL_IDS[tab];
    const panel = panelId ? document.getElementById(panelId) : null;
    if (!panel) return false;
    let section = null;
    if (target === 'filters') section = panel.querySelector('.report-toolbar');
    else if (target === 'export') {
        section = panel.querySelector('.report-actions');
    } else section = panel.querySelector('[id$="Preview"]') || panel.querySelector('.report-preview');
    if (!section) return true;
    const targetSection = /** @type {HTMLElement} */ (section);
    targetSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
    targetSection.classList.remove('report-focus-flash');
    // Reflow once so the highlight animation restarts on repeated clicks.
    void targetSection.offsetWidth;
    targetSection.classList.add('report-focus-flash');
    return true;
}

/** On a phone the print controls fold behind one «طباعة» button; on a wide screen they stay open. */
function toggleReportPrintTools() {
    const box = document.getElementById('reportPrintTools');
    if (!box) return;
    const open = !box.classList.contains('is-open');
    box.classList.toggle('is-open', open);
    document.querySelectorAll('.report-print-toggle').forEach(button => {
        button.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
}

/**
 * نافذة الحساب الموحدة لتقارير المتوسطات (توقعات الخزنة وانحراف المصروفات).
 * تبدأ من أول شهر فيه أي حركة على المبنى (تحصيل أو مصروف أو تسوية)، وتنتهي
 * قبل الشهر المرجعي مباشرة، ولا تزيد على maxMonths. الشهر الفارغ داخل النافذة
 * يُحسب صفرًا فعلًا، وما قبلها لا يُحسب أبدًا.
 * @param {string} endKey مفتاح الشهر المرجعي YYYY-MM-01 (غير داخل في النافذة)
 * @param {number} [maxMonths]
 * @returns {{keys: string[], months: number, startKey: string|null, endKey: string|null, firstActivityKey: string|null}}
 */
function getReportActivityWindow(endKey, maxMonths = 6) {
    const shift = (key, offset) => {
        const match = /^(\d{4})-(\d{2})/.exec(String(key || ''));
        if (!match) return null;
        const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1 + offset, 1));
        return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`;
    };
    const empty = { keys: [], months: 0, startKey: null, endKey: null, firstActivityKey: null };
    if (!/^\d{4}-\d{2}/.test(String(endKey || ''))) return empty;
    const normalizedEnd = String(endKey).slice(0, 7) + '-01';
    /** @type {string | null} */
    let first = null;
    const note = key => { if (key && key < normalizedEnd && (first === null || key < first)) first = key; };
    (state.income || []).forEach(item => note(monthLabelToKey(item.month)));
    (state.expenses || []).forEach(item => note(monthLabelToKey(item.month)));
    (state.adjustments || []).forEach(item => note(/^\d{4}-\d{2}/.test(String(item.effectiveMonth || '')) ? String(item.effectiveMonth).slice(0, 7) + '-01' : null));
    if (first === null) return empty;
    const earliestAllowed = shift(normalizedEnd, -Math.max(1, maxMonths));
    const startKey = first > earliestAllowed ? first : earliestAllowed;
    const keys = [];
    for (let key = startKey; key < normalizedEnd && keys.length < 240; key = shift(key, 1)) keys.push(key);
    return { keys, months: keys.length, startKey: keys[0] || null, endKey: keys[keys.length - 1] || null, firstActivityKey: first };
}

function reportWindowLabel(window) {
    if (!window || !window.months) return 'لا توجد حركات سابقة';
    const label = key => displayMonth(typeof getStatementMonthLabel === 'function' ? (getStatementMonthLabel(key) || key) : key);
    return window.months === 1 ? label(window.startKey) : 'من ' + label(window.startKey) + ' إلى ' + label(window.endKey);
}

/**
 * The month's billing row, read through the same definition as every other screen:
 * «المستحق» = getMonthlyDueAmountForMonth (the subscription after a waiver or a discount, or the
 * settlement amount when one exists) and «المتبقي» = that due minus what was paid.
 *
 * A suspended month is skipped, exactly like the other reports — unless a payment is already recorded
 * on it. Then the month keeps its due (the rule in getMonthlyDueAmountForMonth) and it must appear here
 * too, otherwise the statement and the period report show two different numbers for the same month.
 *
 * The adjustments stay visible line by line instead of one folded figure: waiver/discount, settlement,
 * and money paid above the due (unallocated).
 */
function getMonthlyBillingTotals(month, residentFilter = '') {
    const monthKey = monthLabelToKey(month);
    const totals = {
        grossExpectedCents: 0,
        adjustmentCents: 0,
        waiverDiscountCents: 0,
        settlementCents: 0,
        unallocatedCents: 0,
        expectedCents: 0,
        outstandingCents: 0,
        priorBalanceCents: 0
    };
    (state.residents || []).forEach(resident => {
        if (residentFilter && resident.id !== residentFilter) return;
        const active = isResidentActiveInMonth(resident, monthKey);
        const subscriptionPaidCents = typeof getMonthlyDuePaidAmount === 'function'
            ? toCents(getMonthlyDuePaidAmount(resident.id, month)) : 0;
        const suspendedWithPayment = !active
            && monthKey
            && typeof isResidentSuspendedInMonth === 'function'
            && isResidentSuspendedInMonth(resident, monthKey)
            && subscriptionPaidCents > 0;
        if (!active && !suspendedWithPayment) return;
        const grossCents = toCents(getSubscriptionAmountForMonth(resident, month));
        const settlement = typeof getSettlementAdjustmentForMonth === 'function'
            ? getSettlementAdjustmentForMonth(resident.id, month) : null;
        const waiverDiscountCents = settlement || typeof getAdjustmentAmountForMonth !== 'function'
            ? 0
            : toCents(getAdjustmentAmountForMonth(resident.id, month));
        const settlementCents = settlement ? Math.max(0, grossCents - toCents(settlement.amount)) : 0;
        // The one definition of the month's due, when the state layer is present; otherwise the same
        // figure built here from the subscription and the adjustments.
        const dueCents = typeof getMonthlyDueAmountForMonth === 'function'
            ? toCents(getMonthlyDueAmountForMonth(resident, month))
            : Math.max(0, grossCents - waiverDiscountCents - settlementCents);
        // getMonthlyDuePaidAmount already counts a prior balance settled in the month; adding it again
        // here would double the month's payment. Without the state layer the split stays at zero.
        const paidCents = typeof getMonthlyDuePaidAmount === 'function' ? subscriptionPaidCents : 0;
        totals.grossExpectedCents += grossCents;
        totals.waiverDiscountCents += waiverDiscountCents;
        totals.settlementCents += settlementCents;
        totals.adjustmentCents += waiverDiscountCents + settlementCents;
        totals.unallocatedCents += Math.max(0, paidCents - dueCents);
        totals.expectedCents += dueCents;
        totals.outstandingCents += typeof getMonthOutstanding === 'function'
            ? toCents(getMonthOutstanding(resident, month))
            : Math.max(0, dueCents - paidCents);
        // Prior balance settled in this month: it closes the month's row, it is not cash collected for the month.
        if (typeof getPriorBalanceAmountForMonth === 'function') totals.priorBalanceCents += toCents(getPriorBalanceAmountForMonth(resident.id, month));
    });
    return totals;
}

function getExpenseCategoryTotals(expenses) {
    const totals = new Map();
    expenses.forEach(expense => {
        const label = String(expense.category || '').trim() || 'غير مصنف';
        const current = totals.get(label) || { count: 0, cents: 0 };
        current.count += 1;
        current.cents += toCents(expense.amount);
        totals.set(label, current);
    });
    return Array.from(totals.entries()).sort((a, b) => b[1].cents - a[1].cents);
}

function buildLandlordReportModel(month, purposeFilter = '', cashAccountFilter = '', paymentMethodFilter = '', residentFilter = '') {
    const cacheKey = `landlord:${month}:${purposeFilter}:${cashAccountFilter}:${paymentMethodFilter}:${residentFilter}`;
    return getCachedReportModel(cacheKey, () => _buildLandlordReportModel(month, purposeFilter, cashAccountFilter, paymentMethodFilter, residentFilter), () => {
        // التحقق من صحة التخزين المؤقت: إذا تغيّرت البيانات، يتم إعادة الحساب
        return true;
    });
}

function _buildLandlordReportModel(month, purposeFilter = '', cashAccountFilter = '', paymentMethodFilter = '', residentFilter = '') {
    const showDues = reportShowsSubscriptionDues(purposeFilter) && !cashAccountFilter && !paymentMethodFilter;
    const filterLabel = reportPurposeFilterLabel(purposeFilter);
    const cashAccountLabel = reportCashAccountFilterLabel(cashAccountFilter);
    const paymentMethodLabel = reportPaymentMethodFilterLabel(paymentMethodFilter);
    const residentLabel = reportResidentFilterLabel(residentFilter);
    const { income: inc, expenses: exp } = getLandlordReportData(month, purposeFilter, cashAccountFilter, paymentMethodFilter, residentFilter);
    const totalIncCents = inc.reduce((sum, i) => sum + toCents(i.amount), 0);
    // المحصّل من الاشتراكات والتسويات يحتسب الحركات الموجبة فقط، مثل تقرير الفترة.
    const subscriptionIncCents = inc
        .filter(item => reportIsSubscriptionPayment(item) && toCents(item.amount) > 0)
        .reduce((sum, item) => sum + toCents(item.amount), 0);
    const negativePaymentCount = inc.filter(item => toCents(item.amount) < 0).length;
    const totalExpCents = exp.reduce((sum, e) => sum + toCents(e.amount), 0);
    const netCents = totalIncCents - totalExpCents;
    const { expectedCents, outstandingCents, adjustmentCents, priorBalanceCents = 0 } = showDues
        ? getMonthlyBillingTotals(month, residentFilter)
        : { expectedCents: 0, outstandingCents: 0, adjustmentCents: 0, priorBalanceCents: 0 };
    const collectionRate = showDues ? reportMonthCollection(month, residentFilter, expectedCents, subscriptionIncCents).rate : null;
    const advanceCents = showDues && expectedCents > 0 ? Math.max(0, subscriptionIncCents - expectedCents) : 0;
    const paymentMethodTotals = new Map();
    inc.forEach(payment => {
        const label = getIncomePaymentMethodLabel(payment.paymentMethod);
        const totals = paymentMethodTotals.get(label) || { count: 0, cents: 0 };
        totals.count += 1;
        totals.cents += toCents(payment.amount);
        paymentMethodTotals.set(label, totals);
    });
    const purposeTotals = new Map();
    inc.forEach(payment => {
        const label = reportPurposeLabel(payment.purposeCode);
        const totals = purposeTotals.get(label) || { count: 0, cents: 0 };
        totals.count += 1;
        totals.cents += toCents(payment.amount);
        purposeTotals.set(label, totals);
    });
    return {
        month,
        purposeFilter,
        cashAccountFilter,
        cashAccountLabel,
        paymentMethodFilter,
        paymentMethodLabel,
        residentFilter,
        residentLabel,
        showDues,
        filterLabel,
        inc,
        exp,
        residentsById: buildResidentIndex(),
        totalIncCents,
        subscriptionIncCents,
        negativePaymentCount,
        totalExpCents,
        netCents,
        expectedCents,
        outstandingCents,
        adjustmentCents,
        priorBalanceCents,
        collectionRate,
        advanceCents,
        expenseCategories: getExpenseCategoryTotals(exp),
        paymentMethodTotals,
        purposeTotals
    };
}

function getLandlordSummaryItems(model) {
    if (model.showDues) {
        return [
            { label: 'تحصيل', cents: model.totalIncCents, tone: 'emerald', details: [
                { label: 'منه نقدي للاشتراكات', cents: model.subscriptionIncCents },
                ...(model.priorBalanceCents > 0 ? [{ label: 'منه رصيد سابق مسدد', cents: model.priorBalanceCents }] : [])
            ] },
            { label: 'مصروف', cents: model.totalExpCents, tone: 'rose' },
            { label: 'صافي', cents: model.netCents, tone: model.netCents >= 0 ? 'emerald' : 'rose' },
            { label: model.adjustmentCents > 0 ? 'صافي المستحق' : 'المستحق', cents: model.expectedCents },
            ...(model.adjustmentCents > 0
                ? [{ label: 'إعفاء/تخفيض/تسوية', cents: model.adjustmentCents, tone: 'amber' }]
                : []),
            { label: 'غير المحصّل', cents: model.outstandingCents, tone: model.outstandingCents > 0 ? 'amber' : 'emerald' },
            { label: 'نسبة التحصيل', text: formatPeriodRate(model.collectionRate) },
            ...(model.advanceCents > 0 ? [{ label: 'مدفوع مقدمًا', cents: model.advanceCents, tone: 'sky' }] : [])
        ];
    }
    return [
        { label: model.paymentMethodFilter ? 'تحصيل الطريقة' : model.residentFilter ? 'تحصيل الشقة' : 'تحصيل الغرض', cents: model.totalIncCents, tone: 'emerald' },
        { label: 'عدد الحركات', text: fmtNum(model.inc.length) },
        { label: 'مصروف الشهر', cents: model.totalExpCents, tone: 'rose' },
        { label: 'صافي الحركة', cents: model.netCents, tone: model.netCents >= 0 ? 'emerald' : 'rose' }
    ];
}

// الجواب في الملخص الشهري: المحصّل والمصروف والصافي فقط؛ باقي الأرقام (المستحق وغير المحصّل والنسبة...) سطر صغير.
// نفس الأرقام بالضبط من getLandlordSummaryItems، تغيير في العرض فقط.
function getLandlordAnswerItems(model) {
    const items = getLandlordSummaryItems(model);
    const primaryLabels = new Set(['تحصيل', 'مصروف', 'صافي', 'تحصيل الغرض', 'تحصيل الطريقة', 'تحصيل الشقة', 'مصروف الشهر', 'صافي الحركة']);
    const rename = { 'تحصيل': 'المحصّل', 'مصروف': 'المصروف', 'صافي': 'الصافي', 'غير المحصّل': 'لسه ما اتحصّلش', 'إعفاء/تخفيض/تسوية': 'إعفاء أو تخفيض' };
    const named = item => Object.assign({}, item, { label: rename[item.label] || item.label });
    return {
        answer: items.filter(item => primaryLabels.has(item.label)).map(named),
        more: items.filter(item => !primaryLabels.has(item.label)).map(named)
    };
}

function reportPreviewChartPalette(count) {
    if (typeof reportChartPalette === 'function') return reportChartPalette(count);
    const tokens = typeof REPORT_PDF_PALETTE !== 'undefined' && REPORT_PDF_PALETTE ? REPORT_PDF_PALETTE : {};
    const fallback = [tokens.rule, tokens.muted, tokens.faint, tokens.line, tokens.hairline, tokens.ink]
        .filter(Boolean);
    const size = Math.max(0, Math.min(60, Number(count) || 0));
    return Array.from({ length: size }, (_, index) => fallback[index % fallback.length] || 'currentColor');
}

// داخل المعاينة نفسها: فهرس سريع يقفز إلى كل جدول، وزر طيّ لكل قسم حتى يبقى
// التقرير الطويل قابلًا للمسح دون فقدان الترويسة أو أزرار الإخراج. الطيّ عرضي
// فقط؛ قواعد الطباعة تُظهر كل الأقسام مهما كانت حالة الزر على الشاشة.
/** @param {HTMLElement} block @param {boolean} collapsed */
function setReportBlockCollapsed(block, collapsed) {
    block.classList.toggle('is-collapsed', collapsed);
    const toggle = block.querySelector('[data-report-block-toggle]');
    if (!toggle) return;
    const title = (block.querySelector('.report-block-title')?.textContent || '').replace(/\s+/g, ' ').trim() || 'القسم';
    toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
    toggle.setAttribute('aria-label', (collapsed ? 'إظهار' : 'طي') + ' قسم ' + title);
    toggle.setAttribute('title', collapsed ? 'إظهار القسم' : 'طي القسم');
}

function isReportPhoneView() {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 639.98px)').matches;
}

function enhanceReportPreviews(root = document) {
    if (!root || typeof root.querySelectorAll !== 'function') return;
    const flows = /** @type {HTMLElement[]} */ ([...root.querySelectorAll('.report-preview-flow')]);
    flows.forEach(flow => {
        if (flow.querySelector(':scope > .report-section-rail')) return;
        if (flow.classList.contains('report-flow-clear')) {
            // الجواب فوق، والتفاصيل تفتح بلمسة: على الموبايل كل الأقسام مطوية فيقل التمرير.
            const clearBlocks = /** @type {HTMLElement[]} */ ([...flow.querySelectorAll(':scope > .report-block')]);
            if (isReportPhoneView()) clearBlocks.forEach(block => setReportBlockCollapsed(block, true));
            return;
        }
        const blocks = /** @type {HTMLElement[]} */ ([...flow.querySelectorAll(':scope > .report-block')]);
        if (!blocks.length) return;
        const rail = document.createElement('div');
        rail.className = 'report-section-rail no-print';
        rail.setAttribute('role', 'group');
        rail.setAttribute('aria-label', 'الانتقال بين أقسام المعاينة');
        rail.innerHTML = '<span class="report-section-rail-label">أقسام المعاينة</span>' + blocks.map((block, index) => {
            const title = (block.querySelector('.report-block-title')?.textContent || '').replace(/\s+/g, ' ').trim() || 'قسم';
            return '<button type="button" class="report-section-jump" data-report-section-jump="' + index + '" ' +
                'aria-label="الانتقال إلى ' + esc(title) + '">' + esc(title) + '</button>';
        }).join('');
        const kpi = flow.querySelector(':scope > .report-stats');
        if (kpi) kpi.after(rail);
        else flow.prepend(rail);
        if (isReportPhoneView()) blocks.slice(1).forEach(block => setReportBlockCollapsed(block, true));

        rail.querySelectorAll('[data-report-section-jump]').forEach(button => {
            button.addEventListener('click', () => {
                const index = Number(/** @type {HTMLElement} */ (button).dataset.reportSectionJump);
                const targetBlocks = /** @type {HTMLElement[]} */ ([...flow.querySelectorAll(':scope > .report-block')]);
                const target = targetBlocks[index];
                rail.querySelectorAll('[data-report-section-jump]').forEach(item =>
                    item.classList.toggle('is-active', item === button));
                if (!target) return;
                setReportBlockCollapsed(target, false);
                target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                target.classList.remove('report-focus-flash');
                void target.offsetWidth;
                target.classList.add('report-focus-flash');
            });
        });
    });
}

function initReportPreviewInteractions() {
    if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    runReportQualityCheck();
    enhanceReportPreviews(document);

    renderReportFilterSummaries();
    const reportFilterIds = new Set(Object.values(REPORT_FILTER_DESCRIPTORS).flatMap(descriptors => descriptors.map(descriptor => descriptor.id)));
    document.addEventListener('change', event => {
        const target = /** @type {Element | null} */ (event && event.target);
        if (!target?.id || !reportFilterIds.has(target.id)) return;
        renderReportFilterSummaries();
    });
    document.addEventListener('input', event => {
        const target = /** @type {Element | null} */ (event && event.target);
        if (target?.id !== 'auditLogSearch') return;
        renderReportFilterSummaries();
    });
    if (typeof document.addEventListener === 'function') {
        document.addEventListener('click', event => {
            const filtersToggle = /** @type {HTMLElement | null} */ (/** @type {Element | null} */ (event && event.target)?.closest?.('[data-report-filters-toggle]'));
            if (filtersToggle) {
                const open = filtersToggle.closest('.report-toolbar')?.classList.toggle('is-open') === true;
                filtersToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
                return;
            }
            const target = /** @type {Element | null} */ (event && event.target);
            const toggle = /** @type {HTMLElement | null} */ (target?.closest?.('[data-report-block-toggle]'));
            if (!toggle) return;
            const block = /** @type {HTMLElement | null} */ (toggle.closest('.report-block'));
            if (!block) return;
            const collapsed = block.classList.toggle('is-collapsed');
            const title = (block.querySelector('.report-block-title')?.textContent || '').replace(/\s+/g, ' ').trim() || 'القسم';
            toggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
            toggle.setAttribute('aria-label', (collapsed ? 'إظهار' : 'طي') + ' قسم ' + title);
            toggle.title = collapsed ? 'إظهار القسم' : 'طي القسم';
        });
    }
    if (typeof MutationObserver !== 'undefined' && typeof document.body !== 'undefined') {
        const observer = new MutationObserver(() => enhanceReportPreviews(document));
        observer.observe(document.getElementById('tab-reports') || document.body, { childList: true, subtree: true });
    }
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initReportPreviewInteractions);
    else initReportPreviewInteractions();
}

const PDF_SUMMARY_TONE_STYLES = {
    emerald: 'color:#047857;font-weight:700',
    rose: 'color:#be123c;font-weight:700',
    amber: 'color:#b45309;font-weight:700',
    sky: ''
};

function renderPdfSummaryRows(items) {
    return items.map(item => {
        const value = item.text !== undefined ? esc(item.text) : fmtMoney(item.cents / 100);
        let row = '<tr>' + statementPdfHeadCell(esc(item.label)) +
            statementPdfCell(value, PDF_SUMMARY_TONE_STYLES[item.tone] || '') + '</tr>';
        const details = Array.isArray(item.details) ? item.details : (item.detail ? [item.detail] : []);
        details.filter(Boolean).forEach(detail => {
            row += '<tr>' + statementPdfHeadCell(esc(detail.label)) +
                statementPdfCell(detail.text !== undefined ? esc(detail.text) : fmtMoney(detail.cents / 100)) + '</tr>';
        });
        return row;
    }).join('');
}

function getSelectedReportMonth() {
    return String(/** @type {HTMLSelectElement} */ (document.getElementById('reportMonthSelect'))?.value || '');
}

async function generateLandlordReport() {
    if (!requireManager()) return;
    const m = /** @type {HTMLSelectElement} */ (document.getElementById('reportMonthSelect')).value;
    if (!m) { toast('اختر شهر','error'); return; }
    const purposeFilter = getReportPurposeFilter('landlordReportPurpose');
    const cashAccountFilter = getReportCashAccountFilter('landlordReportCashAccount');
    const paymentMethodFilter = getReportPaymentMethodFilter('landlordReportPaymentMethod');
    const residentFilter = getReportResidentFilter('landlordReportResident');
    const model = buildLandlordReportModel(m, purposeFilter, cashAccountFilter, paymentMethodFilter, residentFilter);
    const { showDues, filterLabel, cashAccountLabel, paymentMethodLabel, residentLabel, inc, exp, residentsById, purposeTotals, paymentMethodTotals, expenseCategories } = model;
    const money = cents => fmtMoney(cents / 100);
    const expenseCategoryRows = expenseCategories.map(([label, totals]) => [
        esc(label), fmtNum(totals.count), '<span class="sheet-negative">' + money(totals.cents) + '</span>'
    ]);
    const paymentMethodRows = Array.from(paymentMethodTotals.entries()).map(([label, totals]) => [
        esc(label), fmtNum(totals.count), '<span class="sheet-positive">' + money(totals.cents) + '</span>'
    ]);
    const purposeRows = Array.from(purposeTotals.entries()).map(([label, totals]) => [
        esc(label), fmtNum(totals.count), '<span class="sheet-positive">' + money(totals.cents) + '</span>'
    ]);
    const incomeRows = inc.map(i => {
        const r = residentsById.get(i.residentId);
        return [
            '<span class="cell-main">' + esc(r?.name || '—') + '</span><small class="cell-sub">' +
                esc(reportPurposeLabel(i.purposeCode)) + ' · ' + esc(getIncomePaymentMethodLabel(i.paymentMethod)) + '</small>',
            '<span class="sheet-positive">' + money(toCents(i.amount)) + '</span>'
        ];
    });
    const expenseRows = exp.map(e => [esc(e.title), '<span class="sheet-negative">' + money(toCents(e.amount)) + '</span>']);
    const paymentMethodChartRows = Array.from(paymentMethodTotals.entries())
        .map(([label, totals]) => ({ label, cents: totals.cents }))
        .filter(item => item.cents > 0)
        .sort((a, b) => b.cents - a.cents);
    const paymentMethodChartHasData = reportPreviewChartHasData(paymentMethodChartRows.map(item => item.cents));
    const topPaymentMethod = paymentMethodChartRows[0] || null;
    const answerParts = getLandlordAnswerItems(model);
    const statsHtml = renderReportAnswer(answerParts.answer, answerParts.more);
    const negativeNote = (model.negativePaymentCount > 0
        ? `<p>تنبيه: ${fmtNum(model.negativePaymentCount)} حركة تحصيل بقيمة سالبة، لم تُحسب ضمن المحصّل من الاشتراكات والتسويات.</p>` : '');
    const note = residentFilter
        ? 'التحصيلات معروضة لشقة «' + esc(residentLabel) + '» فقط' +
            (cashAccountFilter ? ' ضمن صندوق «' + esc(cashAccountLabel) + '»' : '') +
            (paymentMethodFilter ? ' وطريقة «' + esc(paymentMethodLabel) + '»' : '') + '. ' +
            (showDues
                ? 'المستحق ونسبة التحصيل يخصان هذه الشقة.'
                : 'المستحق ونسبة التحصيل يُخفيان عند تصفية الصندوق أو طريقة الدفع.') +
            ' المصروفات معروضة كاملة لأنها غير مرتبطة بشقة محددة.'
        : cashAccountFilter
        ? 'الحركات معروضة لصندوق «' + esc(cashAccountLabel) + '» فقط، والمستحق ونسبة التحصيل يخصان العمارة كلها لذلك يُخفيان عند تصفية الصندوق.'
        : paymentMethodFilter
            ? 'التحصيلات معروضة لطريقة «' + esc(paymentMethodLabel) + '» فقط. المستحق ونسبة التحصيل مرتبطان بكل اشتراكات الشهر لذلك يُخفيان عند تصفية طريقة الدفع، والمصروفات معروضة كاملة لأنها غير مرتبطة بطريقة التحصيل.'
            : purposeFilter
                ? (showDues
                    ? 'المستحق ونسبة التحصيل يعتمدان على اشتراكات الشهر، والحركات معروضة للاشتراكات فقط.'
                    : 'المعروض يشمل تحصيلات غرض «' + esc(filterLabel) + '» فقط. المستحق ونسبة التحصيل مرتبطان باشتراكات الشهر لذلك يُخفيان عند تصفية غرض آخر، والمصروفات معروضة كاملة لأنها غير مرتبطة بأغراض التحصيل.')
                : 'المستحق محسوب بقيمة الاشتراك السارية في شهر التقرير، ونسبة التحصيل تعتمد على تحصيلات الاشتراك فقط.';
    document.getElementById('landlordReportPreview').innerHTML = `
        <div class="report-preview-flow report-flow-clear">
            ${renderReportHeader('الملخص المالي الشهري · ' + (state.buildingName || 'العمارة'), [
                'تقرير ' + esc(displayMonth(m)) +
                    (purposeFilter ? ' • الغرض: ' + esc(filterLabel) : '') +
                    (cashAccountFilter ? ' • الصندوق: ' + esc(cashAccountLabel) : '') +
                    (paymentMethodFilter ? ' • طريقة الدفع: ' + esc(paymentMethodLabel) : '') +
                    (residentFilter ? ' • الشقة: ' + esc(residentLabel) : ''),
                'تم الإنشاء ' + esc(formatDate(new Date().toISOString()))
            ], { question: 'بيقيس تحصيل الشهر ومصروفه والمتبقي منه.', basisId: 'landlord' })}
            ${statsHtml}
            ${negativeNote}
            ${renderSheetBlock('التحصيل حسب المالك', ['المالك', 'المبلغ'], incomeRows, {
                empty: 'لا يوجد تحصيل في هذا التقرير.', numeric: [1],
                foot: ['الإجمالي · ' + fmtNum(inc.length) + ' حركة', '<span class="sheet-positive">' + money(model.totalIncCents) + '</span>']
            })}
            ${renderSheetBlock('المصروف حسب البند', ['المصروف', 'المبلغ'], expenseRows, {
                empty: 'لا توجد مصروفات في هذا التقرير.', numeric: [1],
                foot: ['الإجمالي', '<span class="sheet-negative">' + money(model.totalExpCents) + '</span>']
            })}
            ${renderSheetBlock('التحصيل حسب الغرض', ['الغرض', 'الحركات', 'التحصيل'], purposeRows, {
                empty: 'لا يوجد تحصيل في هذا التقرير.', collapsed: true, numeric: [1, 2],
                foot: ['الإجمالي', fmtNum(inc.length), '<span class="sheet-positive">' + money(model.totalIncCents) + '</span>']
            })}
            ${renderSheetBlock('توزيع طرق الدفع', ['طريقة الدفع', 'الحركات', 'التحصيل'], paymentMethodRows, {
                empty: 'لا يوجد تحصيل في هذا التقرير.', collapsed: true, numeric: [1, 2],
                foot: ['الإجمالي', fmtNum(inc.length), '<span class="sheet-positive">' + money(model.totalIncCents) + '</span>']
            })}
            ${renderSheetBlock('تصنيفات المصروفات', ['التصنيف', 'الحركات', 'المصروف'], expenseCategoryRows, {
                empty: 'لا توجد مصروفات في هذا التقرير.', collapsed: true, numeric: [1, 2],
                foot: ['الإجمالي', fmtNum(exp.length), '<span class="sheet-negative">' + money(model.totalExpCents) + '</span>']
            })}
            ${renderChartFold('landlordReportChart', 'التصور البياني - توزيع التحصيل حسب طريقة الدفع', {
                hasData: paymentMethodChartHasData,
                empty: 'لا يوجد تحصيل لعرض توزيع طرق الدفع.',
                ariaLabel: 'مخطط دائري لتوزيع التحصيل حسب طريقة الدفع؛ البيانات نفسها متاحة في الجدول.',
                summary: paymentMethodChartHasData ? [
                    { label: 'إجمالي التحصيل', cents: model.totalIncCents, tone: 'emerald' },
                    { label: 'عدد الطرق', text: fmtNum(paymentMethodChartRows.length) },
                    { label: 'أعلى طريقة', text: topPaymentMethod.label, note: fmtMoney(topPaymentMethod.cents / 100) },
                    {
                        label: 'حصة الأعلى',
                        text: model.totalIncCents > 0
                            ? fmtNum(Math.round((topPaymentMethod.cents / model.totalIncCents) * 100)) + '٪'
                            : '—'
                    }
                ] : []
            })}
            ${renderReportNotes(['<p>' + note + '</p>', '<p>المحصّل هو ما دفعه الملاك فعلًا، والمتبقي ما لم يُدفع بعد، والصافي هو المحصّل بعد طرح المصروفات.</p>'])}
        </div>`;
    landlordReportMonth = m;
    landlordReportPurposeFilter = purposeFilter;
    landlordReportCashAccountFilter = cashAccountFilter;
    landlordReportPaymentMethodFilter = paymentMethodFilter;
    landlordReportResidentFilter = residentFilter;
    landlordReportSignature = getLandlordReportSignature(m, purposeFilter, cashAccountFilter, paymentMethodFilter, residentFilter);
    setLandlordReportActionsEnabled(true);

    // Render chart for landlord report (lazy-loaded Chart.js, fire-and-forget)
    if (typeof renderDoughnutValues === 'function' && paymentMethodChartHasData) {
        renderDoughnutValues(
            'landlordReportChart',
            paymentMethodChartRows.map(item => item.label),
            paymentMethodChartRows.map(item => item.cents / 100),
            reportPreviewChartPalette(paymentMethodChartRows.length),
            { cutout: '55%' }
        ).catch(() => {});
    }
}

const PRINT_PAPER_MARGINS = { A4: '14mm', A5: '10mm' };

function applyPrintPaper(size) {
    const paper = PRINT_PAPER_SIZES[size] ? size : 'A4';
    let style = document.getElementById('printPaperStyle');
    if (!style) {
        style = document.createElement('style');
        style.id = 'printPaperStyle';
        document.head.appendChild(style);
    }
    style.textContent = `@page { size: ${PRINT_PAPER_SIZES[paper]}; margin: ${PRINT_PAPER_MARGINS[paper]}; }`;
    document.documentElement.setAttribute('data-print-paper', paper);
    const select = document.getElementById('printPaperSelect');
    if (select instanceof HTMLSelectElement) select.value = paper;
    return paper;
}

/** The extended and insights reports print through a body class instead of a block id, so each body
 *  class names the block it puts on paper. */
const PRINT_BODY_TARGETS = {
    'print-collections': 'collectionsPanel',
    'print-cashflow': 'cashFlowPanel',
    'print-apartments': 'apartmentsPanel',
    'print-arrears': 'arrearsPanel',
    'print-payment-behavior': 'paymentBehaviorPanel',
    'print-expense-variance': 'expenseVariancePanel',
    'print-payment-methods': 'paymentMethodsPanel',
    'print-monthly-close': 'monthlyClosePanel',
    'print-annual-summary': 'annualSummaryPanel',
    'print-collection-curve': 'collectionCurvePanel',
    'print-cash-forecast': 'cashForecastPanel',
    // كشوف الملاك كانت بتطبع صفحة الـplaceholder («مفيش تقرير متولّد») لأن الـbody class بتاعها
    // مكانش في الخريطة، فمفيش بلوك اتعلّم للطباعة.
    'print-owner-statements': 'ownerStatementsPanel'
};

function printTargetForBodyClass(bodyClass) {
    return PRINT_BODY_TARGETS[bodyClass] || '';
}

/** Each generator owns the block it fills: the marker is set when that report is generated, so an
 *  untouched preview on the screen never becomes the printed report. */
const PRINTABLE_REPORT_TARGETS = {
    generateLandlordReport: 'landlordReportPrint',
    generatePeriodReport: 'periodReportCard',
    generateExpensesReport: 'expensesReportCard',
    generateCollectionsReport: 'collectionsPanel',
    generateAdjustmentsReport: 'adjustmentsReportCard',
    generateResidentStatement: 'residentStatementCard',
    printResidentStatement: 'residentStatementCard',
    generateOwnerStatementsReport: 'ownerStatementsPanel',
    generateCashFlowReport: 'cashFlowPanel',
    generateApartmentsReport: 'apartmentsPanel',
    generatePayerBehaviorReport: 'paymentBehaviorPanel',
    generateExpenseVarianceReport: 'expenseVariancePanel',
    generatePaymentMethodsReport: 'paymentMethodsPanel'
};

/** Wrap each generator so the printed report follows whatever was generated last. */
function installPrintableReportHooks() {
    Object.keys(PRINTABLE_REPORT_TARGETS).forEach(name => {
        const original = window[name];
        if (typeof original !== 'function' || original.__printHooked) return;
        const target = PRINTABLE_REPORT_TARGETS[name];
        const wrapped = function (...args) {
            const result = original.apply(this, args);
            if (result && typeof result.then === 'function') return result.then(value => { markPrintableReport(target); return value; });
            markPrintableReport(target);
            return result;
        };
        wrapped.__printHooked = true;
        window[name] = wrapped;
    });
}

/**
 * صفحة الطباعة (Ctrl+P) بتطبع الـDOM الحي، ففواصلها لازم تتحوّل زي ورقة التصدير بالحرف،
 * وبعد الطباعة ترجع زي ما كانت عشان الشاشة تفضل على «٬».
 */
let paperPrintRestore = null;
function normalizePaperSeparatorsForPrint() {
    if (paperPrintRestore) restorePaperSeparatorsAfterPrint();
    paperPrintRestore = normalizeReportPaperSeparators(document.body);
}
function restorePaperSeparatorsAfterPrint() {
    const changed = paperPrintRestore;
    paperPrintRestore = null;
    if (!changed) return;
    changed.forEach(entry => { entry.node.nodeValue = entry.value; });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
    const install = () => installPrintableReportHooks();
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
    else install();
    if (typeof window.addEventListener === 'function') window.addEventListener('beforeprint', tidyPrintDocument);
    if (typeof window.addEventListener === 'function') {
        window.addEventListener('beforeprint', normalizePaperSeparatorsForPrint);
        window.addEventListener('afterprint', restorePaperSeparatorsAfterPrint);
    }
    window.tidyPrintDocument = tidyPrintDocument;
    window.markPrintableReport = markPrintableReport;
    window.clearPrintableReport = clearPrintableReport;
    window.installPrintableReportHooks = installPrintableReportHooks;
}

function setPrintPaper(size) {
    const paper = applyPrintPaper(size);
    try { localStorage.setItem(PRINT_PAPER_KEY, paper); } catch (_) { /* storage may be unavailable */ }
    if (typeof refreshReportPaperLabel === 'function') refreshReportPaperLabel();
}

function initPrintPaper() {
    applyPrintPaper(getPrintPaper());
    // أي معاينة جديدة في تبويب التقارير بتغيّر عدد الأعمدة، فالتسمية بتتحدّث معاها.
    if (typeof MutationObserver !== 'undefined' && typeof document !== 'undefined') {
        const tab = document.getElementById('tab-reports');
        if (tab && !tab.dataset.paperLabelWatched) {
            tab.dataset.paperLabelWatched = '1';
            let queued = false;
            const schedule = () => {
                if (queued) return;
                queued = true;
                const run = () => { queued = false; if (typeof refreshReportPaperLabel === 'function') refreshReportPaperLabel(); };
                if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
                else setTimeout(run, 0);
            };
            new MutationObserver(schedule).observe(tab, { childList: true, subtree: true });
        }
    }
    if (typeof refreshReportPaperLabel === 'function') refreshReportPaperLabel();
}
if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initPrintPaper);
    else initPrintPaper();
    window.setPrintPaper = setPrintPaper;
    window.getPrintPaper = getPrintPaper;
}

function printLandlordReport() {
    if (!requireManager()) return;
    const selected = getSelectedReportMonth();
    if (!landlordReportMonth || (selected && selected !== landlordReportMonth)) {
        toast('اعرض معاينة الشهر المحدد أولًا','error');
        return;
    }
    const title = document.getElementById('printBuildingTitle');
    const meta = document.getElementById('printBuildingMeta');
    const previousTitle = title ? title.textContent : '';
    const previousMeta = meta ? meta.textContent : '';
    if (title) title.textContent = `تقرير الملاك - ${state.buildingName || 'Manzil'}`;
    if (meta) meta.textContent = `تقرير ${displayMonth(landlordReportMonth)}${landlordReportPaymentMethodFilter ? ' • طريقة الدفع: ' + reportPaymentMethodLabel(landlordReportPaymentMethodFilter) : ''}${landlordReportResidentFilter ? ' • الشقة: ' + reportResidentFilterLabelDisplay(landlordReportResidentFilter) : ''} • ${resolveManagerName()} • تم الإنشاء ${reportPrintedAtLabel()}`;
    document.body.classList.add('print-landlord');
    const restore = () => {
        document.body.classList.remove('print-landlord');
        if (title) title.textContent = previousTitle;
        if (meta) meta.textContent = previousMeta;
    };
    window.addEventListener('afterprint', restore, { once: true });
    window.print();
}

/**
 * Rows on their way into a file: every text cell drops to Latin digits, so a CSV or a sheet stays
 * data whatever the screen shows. Idempotent, so it can run at the row builder and again on write.
 */
function exportRows(rows) {
    if (typeof toLatinDigits !== 'function') return rows;
    const cell = value => (typeof value === 'string' ? toLatinDigits(value) : value);
    const row = item => (Array.isArray(item) ? item.map(cell) : item);
    if (Array.isArray(rows)) return rows.map(row);
    if (rows && typeof rows === 'object' && Array.isArray(rows.rows)) return Object.assign({}, rows, { rows: rows.rows.map(row) });
    return rows;
}

/** A document that leaves the app prints Latin digits whatever the screen shows. */
function pdfExportText(value) {
    const text = String(value ?? '');
    return typeof toLatinDigits === 'function' ? toLatinDigits(text) : text;
}

function exportToCSV(month = landlordReportMonth, purposeFilter = landlordReportPurposeFilter, cashAccountFilter = landlordReportCashAccountFilter, paymentMethodFilter = landlordReportPaymentMethodFilter, residentFilter = landlordReportResidentFilter) {
    if (!requireManager()) return;
    const reportMonth = String(month || '');
    if (!reportMonth) { toast('اعرض معاينة التقرير أولًا','error'); return; }
    const selected = getSelectedReportMonth();
    if (selected && selected !== reportMonth) { toast('اعرض معاينة الشهر المحدد أولًا','error'); return; }
    const purposeSelect = typeof document !== 'undefined'
        ? /** @type {HTMLSelectElement | null} */ (document.getElementById('landlordReportPurpose'))
        : null;
    if (purposeSelect && normalizeReportPurposeFilter(purposeSelect.value) !== purposeFilter) {
        toast('اعرض معاينة الغرض المحدد أولًا','error');
        return;
    }
    const cashSelect = typeof document !== 'undefined'
        ? /** @type {HTMLSelectElement | null} */ (document.getElementById('landlordReportCashAccount'))
        : null;
    if (cashSelect && normalizeReportCashAccountFilter(cashSelect.value) !== cashAccountFilter) {
        toast('اعرض معاينة الصندوق المحدد أولًا','error');
        return;
    }
    const methodSelect = typeof document !== 'undefined'
        ? /** @type {HTMLSelectElement | null} */ (document.getElementById('landlordReportPaymentMethod'))
        : null;
    if (methodSelect && normalizeReportPaymentMethodFilter(methodSelect.value) !== paymentMethodFilter) {
        toast('اعرض معاينة طريقة الدفع المحددة أولًا','error');
        return;
    }
    const residentSelect = typeof document !== 'undefined'
        ? /** @type {HTMLSelectElement | null} */ (document.getElementById('landlordReportResident'))
        : null;
    if (residentSelect && normalizeReportResidentFilter(residentSelect.value) !== residentFilter) {
        toast('اعرض معاينة الشقة المحددة أولًا','error');
        return;
    }
    if (landlordReportSignature && getLandlordReportSignature(reportMonth, purposeFilter, cashAccountFilter, paymentMethodFilter, residentFilter) !== landlordReportSignature) {
        toast('تغيّرت البيانات — جارٍ تحديث التقرير.','error');
        return;
    }
    const { income: inc, expenses: exp } = getLandlordReportData(reportMonth, purposeFilter, cashAccountFilter, paymentMethodFilter, residentFilter);
    const residentsById = buildResidentIndex();
    const rows = [['النوع','الوصف','الشقة','الشهر','المبلغ','الغرض','الصندوق','طريقة الدفع','ملاحظات']];
    inc.forEach(i => {
        const r = residentsById.get(i.residentId);
        rows.push(['تحصيل', r?.name||'', r?.apartmentNumber||'', i.month, toCents(i.amount) / 100,
            reportPurposeLabel(i.purposeCode), reportCashAccountLabel(i.cashAccountCode),
            getIncomePaymentMethodLabel(i.paymentMethod), paymentNoteLabel(i.notes)]);
    });
    exp.forEach(e => rows.push(['مصروف', e.title, '', e.month, toCents(e.amount) / 100, '', reportCashAccountLabel(e.cashAccountCode), '', [e.category, e.notes].filter(Boolean).join(' ')]));
    const monthKey = monthLabelToKey(reportMonth);
    const purposeSuffix = purposeFilter ? `_${purposeFilter}` : '';
    const cashSuffix = cashAccountFilter ? `_${cashAccountFilter}` : '';
    const paymentSuffix = paymentMethodFilter ? `_pay_${paymentMethodFilter}` : '';
    const residentSlug = reportResidentFileSlug(residentFilter);
    const residentSuffix = residentSlug ? `_apt_${residentSlug}` : '';
    downloadCsv(`manzil_report_${monthKey ? monthKey.slice(0, 7) : Date.now()}${purposeSuffix}${cashSuffix}${paymentSuffix}${residentSuffix}.csv`, exportRows(rows));
    toast(`تم تصدير تقرير ${reportMonth}`,'success');
}

/**
 * تصدير تقرير المالك الشهري إلى Excel: ورقة ملخص بنفس أرقام الشاشة وورقة تفاصيل بحركات الشهر.
 * بياخد نفس موديل الشاشة والـPDF، فالأرقام ما بتختلفش بين التصديرات.
 */
function exportLandlordReportExcel() {
    if (!requireManager()) return;
    const month = getSelectedReportMonth() || landlordReportMonth;
    if (!month) { toast('اعرض معاينة التقرير أولًا','error'); return; }
    if (typeof exportReportWithDetailExcel !== 'function') return;
    const model = buildLandlordReportModel(month, landlordReportPurposeFilter, landlordReportCashAccountFilter, landlordReportPaymentMethodFilter, landlordReportResidentFilter);
    /** @type {any[][]} */
    const summary = [['البند', 'القيمة']];
    /** @type {Array<{ label: string, cents?: number, text?: string }>} */
    const summaryItems = getLandlordSummaryItems(model);
    summaryItems.forEach(item => {
        summary.push([item.label, typeof item.text === 'string' ? item.text : toCents(item.cents) / 100]);
    });
    const residentsById = model.residentsById;
    const details = [['النوع','الوصف','الشقة','الشهر','المبلغ','الغرض','الصندوق','طريقة الدفع','ملاحظات']];
    model.inc.forEach(i => {
        const r = residentsById.get(i.residentId);
        details.push(['تحصيل', r?.name || '', r?.apartmentNumber || '', i.month, toCents(i.amount) / 100,
            reportPurposeLabel(i.purposeCode), reportCashAccountLabel(i.cashAccountCode),
            getIncomePaymentMethodLabel(i.paymentMethod), paymentNoteLabel(i.notes)]);
    });
    model.exp.forEach(e => details.push(['مصروف', e.title, '', e.month, toCents(e.amount) / 100, '', reportCashAccountLabel(e.cashAccountCode), '', [e.category, e.notes].filter(Boolean).join(' ')]));
    const monthKey = monthLabelToKey(month) || '';
    const purposeSuffix = landlordReportPurposeFilter ? `_${landlordReportPurposeFilter}` : '';
    const cashSuffix = landlordReportCashAccountFilter ? `_${landlordReportCashAccountFilter}` : '';
    const methodSuffix = landlordReportPaymentMethodFilter ? `_pay_${landlordReportPaymentMethodFilter}` : '';
    const residentSlug = reportResidentFileSlug(landlordReportResidentFilter);
    const residentSuffix = residentSlug ? `_apt_${residentSlug}` : '';
    const filename = `manzil_report_${monthKey ? monthKey.slice(0, 7) : Date.now()}${purposeSuffix}${cashSuffix}${methodSuffix}${residentSuffix}`;
    exportReportWithDetailExcel(filename, `تقرير المالك الشهري - ${state.buildingName || 'Manzil'}`, summary, details, {
        'الشهر': month,
        'الشقة': model.residentLabel,
        'الغرض': reportPurposeLabel(landlordReportPurposeFilter),
        'الصندوق': model.cashAccountLabel,
        'طريقة الدفع': model.paymentMethodLabel,
        'تاريخ الإنشاء': new Date()
    });
    toast(`تم تصدير تقرير ${month} إلى Excel`, 'success');
}

function renderLandlordReportPdfHtml(month, purposeFilter = '', cashAccountFilter = '', paymentMethodFilter = '', residentFilter = '') { return withRawDigits(() => renderLandlordReportPdfHtmlBody(month, purposeFilter, cashAccountFilter, paymentMethodFilter, residentFilter)); }
function renderLandlordReportPdfHtmlBody(month, purposeFilter = '', cashAccountFilter = '', paymentMethodFilter = '', residentFilter = '') {
    const model = buildLandlordReportModel(month, purposeFilter, cashAccountFilter, paymentMethodFilter, residentFilter);
    const { showDues, filterLabel, cashAccountLabel, paymentMethodLabel, residentLabel, inc, exp, residentsById, purposeTotals, paymentMethodTotals, expenseCategories } = model;
    const summaryRows = renderPdfSummaryRows(getLandlordSummaryItems(model));

    const paymentMethodRows = Array.from(paymentMethodTotals.entries()).map(([label, totals]) =>
        '<tr>' + statementPdfCell(esc(label) + ' (' + totals.count + ')') +
        statementPdfCell(fmtMoney(totals.cents / 100), 'color:#047857;font-weight:700') + '</tr>'
    ).join('') || '<tr><td colspan="2" style="' + REPORT_PDF_EMPTY_CELL_STYLE + '">لا يوجد</td></tr>';

    const expenseCategoryRows = expenseCategories.map(([label, totals]) =>
        '<tr>' + statementPdfCell(esc(label) + ' (' + totals.count + ')') +
        statementPdfCell(fmtMoney(totals.cents / 100), 'color:#be123c;font-weight:700') + '</tr>'
    ).join('') || '<tr><td colspan="2" style="' + REPORT_PDF_EMPTY_CELL_STYLE + '">لا يوجد</td></tr>';

    const purposeRows = Array.from(purposeTotals.entries()).map(([label, totals]) =>
        '<tr>' + statementPdfCell(esc(label) + ' (' + totals.count + ')') +
        statementPdfCell(fmtMoney(totals.cents / 100), 'color:#047857;font-weight:700') + '</tr>'
    ).join('') || '<tr><td colspan="2" style="' + REPORT_PDF_EMPTY_CELL_STYLE + '">لا يوجد</td></tr>';

    const incomeRows = inc.length
        ? inc.map(i => {
            const resident = residentsById.get(i.residentId);
            return '<tr>' +
                statementPdfCell(esc(resident?.name || '—')) +
                statementPdfCell(esc(reportPurposeLabel(i.purposeCode))) +
                statementPdfCell(esc(getIncomePaymentMethodLabel(i.paymentMethod))) +
                statementPdfCell(fmtMoney(toCents(i.amount) / 100), 'color:#047857;font-weight:700') +
                '</tr>';
        }).join('')
        : '<tr><td colspan="4" style="' + REPORT_PDF_EMPTY_CELL_STYLE + '">لا يوجد</td></tr>';

    const expenseRows = exp.length
        ? exp.map(e =>
            '<tr>' +
            statementPdfCell(esc(e.title || '—')) +
            statementPdfCell(esc(e.category || 'غير مصنف')) +
            statementPdfCell(fmtMoney(toCents(e.amount) / 100), 'color:#be123c;font-weight:700') +
            '</tr>').join('')
        : '<tr><td colspan="3" style="' + REPORT_PDF_EMPTY_CELL_STYLE + '">لا يوجد</td></tr>';

    const generatedAtLabel = reportPdfDate(new Date().toISOString());
    return [
        reportPdfDocumentOpen(),
        reportPdfHeader([
            'تقرير الملاك — ', esc(displayMonth(month)),
            purposeFilter ? ' • الغرض: ' + esc(filterLabel) : '',
            cashAccountFilter ? ' • الصندوق: ' + esc(cashAccountLabel) : '',
            paymentMethodFilter ? ' • طريقة الدفع: ' + esc(paymentMethodLabel) : '',
            residentFilter ? ' • الشقة: ' + esc(residentLabel) : ''
        ], [
            'المدير: ', esc(resolveManagerName()),
            ' • تم الإنشاء ', esc(generatedAtLabel),
            // الأساس باسمه وشرحه في رأس المطبوع، زي الشاشة بالحرف.
            ' • ' + esc(reportBasisLine('landlord'))
        ]),
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">الملخص المالي</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:11px"><tbody>',
        summaryRows,
        '</tbody></table></section>',
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">التحصيل حسب الغرض</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:10px"><tbody>', purposeRows, '</tbody></table></section>',
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">توزيع طرق الدفع</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:10px"><tbody>', paymentMethodRows, '</tbody></table></section>',
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">تصنيفات المصروفات</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:10px"><tbody>', expenseCategoryRows, '</tbody></table></section>',
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">تفاصيل التحصيلات</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr style="' + REPORT_PDF_TABLE_HEAD_STYLE + '">',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">المالك</th><th style="' + REPORT_PDF_CELL_STYLE + '">الغرض</th><th style="' + REPORT_PDF_CELL_STYLE + '">طريقة الدفع</th>',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">المبلغ</th></tr></thead><tbody>', incomeRows, '</tbody></table></section>',
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">تفاصيل المصروفات</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr style="' + REPORT_PDF_TABLE_HEAD_STYLE + '">',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">البيان</th><th style="' + REPORT_PDF_CELL_STYLE + '">التصنيف</th>',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">المبلغ</th></tr></thead><tbody>', expenseRows, '</tbody></table></section>',
        '<p style="' + REPORT_PDF_FOOTNOTE_STYLE + '">',
        'تقرير للقراءة فقط ولا يعدل أي بيانات. ',
        residentFilter
            ? 'التحصيلات معروضة لشقة «' + esc(residentLabel) + '» فقط' +
                (cashAccountFilter ? ' ضمن صندوق «' + esc(cashAccountLabel) + '»' : '') +
                (paymentMethodFilter ? ' وطريقة «' + esc(paymentMethodLabel) + '»' : '') + '. ' +
                (showDues
                    ? 'المستحق ونسبة التحصيل يخصان هذه الشقة. '
                    : 'المستحق ونسبة التحصيل لا يظهران عند تصفية الصندوق أو طريقة الدفع. ') +
                'المصروفات كاملة لأنها غير مرتبطة بشقة محددة.'
            : cashAccountFilter
            ? 'الحركات معروضة لصندوق «' + esc(cashAccountLabel) + '» فقط. المستحق ونسبة التحصيل يخصان العمارة كلها لذلك لا يظهران عند تصفية الصندوق.'
            : paymentMethodFilter
                ? 'التحصيلات معروضة لطريقة «' + esc(paymentMethodLabel) + '» فقط، بينما المصروفات كاملة لأنها غير مرتبطة بطريقة التحصيل. المستحق ونسبة التحصيل يخصان كل اشتراكات الشهر لذلك لا يظهران في هذا العرض.'
                : showDues
                ? 'المستحق محسوب بقيمة الاشتراك السارية في شهر التقرير بعد الإعفاءات والتخفيضات، والتحصيلات والمصروفات محسوبة على شهر استحقاقها المسجل.'
                : 'التحصيلات معروضة لغرض «' + esc(filterLabel) + '» فقط، بينما المصروفات كاملة لأنها غير مرتبطة بأغراض التحصيل. المستحق ونسبة التحصيل يخصان الاشتراكات لذلك لا يظهران في هذا العرض.',
        '</p>',
        reportPdfFooter(generatedAtLabel),
        '</div>'
    ].join('');
}

async function exportLandlordReportPdf() {
    if (!requireManager()) return;
    const selected = getSelectedReportMonth();
    if (!landlordReportMonth || (selected && selected !== landlordReportMonth)) {
        toast('اعرض معاينة الشهر المحدد أولًا', 'error');
        return;
    }
    if (getLandlordReportSignature(landlordReportMonth, landlordReportPurposeFilter, landlordReportCashAccountFilter, landlordReportPaymentMethodFilter, landlordReportResidentFilter) !== landlordReportSignature) {
        toast('تغيّرت البيانات — جارٍ تحديث التقرير.', 'error');
        return;
    }

    const monthKey = monthLabelToKey(landlordReportMonth);
    const purposeSuffix = landlordReportPurposeFilter ? `_${landlordReportPurposeFilter}` : '';
    const cashSuffix = landlordReportCashAccountFilter ? `_${landlordReportCashAccountFilter}` : '';
    const paymentSuffix = landlordReportPaymentMethodFilter ? `_pay_${landlordReportPaymentMethodFilter}` : '';
    const residentSlug = reportResidentFileSlug(landlordReportResidentFilter);
    const residentSuffix = residentSlug ? `_apt_${residentSlug}` : '';
    const filename = `manzil_landlord_report_${monthKey ? monthKey.slice(0, 7) : 'report'}${purposeSuffix}${cashSuffix}${paymentSuffix}${residentSuffix}.pdf`;
    const button = /** @type {HTMLButtonElement} */ (document.getElementById('reportPdfBtn'));
    if (button) button.disabled = true;
    let root = null;

    try {
        await ensurePdfLibrary();
        await loadReportPdfFonts();

        root = document.createElement('section');
        root.dir = 'rtl';
        root.lang = 'ar';
        const landlordHtml = renderLandlordReportPdfHtml(landlordReportMonth, landlordReportPurposeFilter, landlordReportCashAccountFilter, landlordReportPaymentMethodFilter, landlordReportResidentFilter);
        const landlordPaper = applyReportExportSheet(root, landlordHtml);
        root.innerHTML = landlordHtml;
        mountReportExportRoot(root);
        flattenReportPdfColors(root);

        if (reportExportMode === 'image') {
            await saveReportRootAsImages(root, filename);
            toast('تم حفظ صورة التقرير.', 'success');
            return;
        }

        const pdfBlob = await renderReportRootToPdfBlob(root, filename, landlordPaper);

        if (!(pdfBlob instanceof Blob) || pdfBlob.type !== 'application/pdf' || pdfBlob.size < 100) {
            throw new Error('landlord_report_pdf_generation_failed');
        }

        const url = URL.createObjectURL(pdfBlob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
        toast('تم إنشاء ملف PDF لتقرير الملاك.', 'success');
    } catch (error) {
        console.error('Landlord report PDF export failed:', error);
        toast('تعذر إنشاء PDF. تحقق من الاتصال ثم أعد المحاولة.', 'error');
    } finally {
        if (root) removeReportExportRoot(root);
        if (button && landlordReportMonth) setLandlordReportActionsEnabled(true);
    }
}

function getPeriodReportSelection() {
    return {
        from: String(/** @type {HTMLSelectElement} */ (document.getElementById('periodReportFrom'))?.value || ''),
        to: String(/** @type {HTMLSelectElement} */ (document.getElementById('periodReportTo'))?.value || '')
    };
}

function formatPeriodRate(rate) {
    if (rate === null || rate === undefined || rate === '') return '—';
    // Shown rate never passes 100%; the excess is shown separately as an advance amount.
    return fmtNum(Math.min(100, Number(rate))) + '٪';
}

/**
 * The collection figures of one month from the shared rule (getMonthCollectionStats in state.js); a harness that
 * loads this file alone falls back to the cash-over-expected rate.
 * @param {string} month
 * @param {string} residentId
 * @param {number} expectedCents
 * @param {number} collectedCents
 * @returns {{ countedCents: number, rate: number | null }}
 */
/**
 * The month's collection figure plus how many flats it covers.
 * @param {string} month
 * @param {string} residentId
 * @param {number} expectedCents
 * @param {number} collectedCents
 * @returns {{ countedCents: number, rate: number | null, dueUnits: number | null, paidUnits: number | null, partialUnits: number | null, unpaidUnits: number | null }}
 */
function reportMonthCollection(month, residentId, expectedCents, collectedCents) {
    if (typeof getMonthCollectionStats === 'function') {
        const stats = getMonthCollectionStats(month, { residentId });
        return {
            countedCents: stats.countedCents,
            rate: stats.rate,
            dueUnits: stats.dueUnits ?? null,
            paidUnits: stats.paidUnits ?? null,
            partialUnits: stats.partialUnits ?? null,
            unpaidUnits: stats.unpaidUnits ?? null
        };
    }
    return { countedCents: collectedCents, rate: expectedCents > 0 ? Math.round((collectedCents / expectedCents) * 100) : null,
        dueUnits: null, paidUnits: null, partialUnits: null, unpaidUnits: null };
}

function getPeriodCollectionRate(expectedCents, collectedCents) {
    return expectedCents > 0 ? Math.round((collectedCents / expectedCents) * 100) : null;
}

/**
 * نِسَب صحيحة بتجمع ١٠٠ بالظبط (طريقة أكبر باقي)، عشان مجموع النسب المعروضة ما يطلعش ١٠١٪.
 * التقريب العادي بيخلي ٦٦+٢٣+١١+١ = ١٠١ جنب صف إجمالي مكتوب فيه ١٠٠.
 * @param {number[]} values القيم بالقرش بنفس ترتيب الصفوف
 * @param {number} total الإجمالي اللي بتتقسم عليه
 * @returns {Array<number|null>} نسبة صحيحة لكل قيمة، أو null لو مفيش إجمالي
 */
function getIntegerShares(values, total) {
    const list = (Array.isArray(values) ? values : []).map(value => (Number.isFinite(Number(value)) ? Number(value) : 0));
    if (!(total > 0) || !list.length) return list.map(() => null);
    const exact = list.map(value => (value / total) * 100);
    const shares = exact.map(value => Math.floor(value));
    let remaining = 100 - shares.reduce((sum, value) => sum + value, 0);
    const byRemainder = exact
        .map((value, index) => ({ index, remainder: value - shares[index] }))
        .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
    // الباقي الموجب بيتوزع على أكبر كسور، والسالب (لو الصفوف أكبر من الإجمالي) بيتشال من أصغرها.
    while (remaining > 0) {
        for (let i = 0; i < byRemainder.length && remaining > 0; i += 1) {
            shares[byRemainder[i].index] += 1;
            remaining -= 1;
        }
    }
    while (remaining < 0) {
        for (let i = byRemainder.length - 1; i >= 0 && remaining < 0; i -= 1) {
            if (shares[byRemainder[i].index] > 0) {
                shares[byRemainder[i].index] -= 1;
                remaining += 1;
            }
        }
        if (byRemainder.every(item => shares[item.index] === 0)) break;
    }
    // صف فيه فلوس ما ينفعش يظهر ٠٪: ناخد ١٪ من أكبر صف بدل ما نصفّر حد معاه مبلغ.
    for (let i = 0; i < list.length; i += 1) {
        if (list[i] <= 0 || shares[i] !== 0) continue;
        let donor = -1;
        for (let j = 0; j < shares.length; j += 1) {
            if (shares[j] > 1 && (donor === -1 || shares[j] > shares[donor])) donor = j;
        }
        if (donor === -1) break;
        shares[donor] -= 1;
        shares[i] += 1;
    }
    return shares;
}

/**
 * يحط `share` صحيحة على كل صف بنفس طريقة أكبر باقي، عشان الشاشة والـPDF والـCSV يقرأوا نفس الرقم.
 * @param {Array<any>} items الصفوف
 * @param {number} total الإجمالي بالقرش
 * @param {string} [centsKey] اسم حقل المبلغ في الصف (افتراضي cents)
 * @returns {Array<any>} الصفوف بنسبة محسوبة
 */
function withIntegerShares(items, total, centsKey) {
    const list = Array.isArray(items) ? items : [];
    const key = centsKey || 'cents';
    const shares = getIntegerShares(list.map(item => item[key]), total);
    return list.map((item, index) => ({ ...item, share: shares[index] }));
}


let operatingProfitModel = null;

function populateOperatingProfitSelects() {
    if (typeof document === 'undefined') return;
    const months = typeof getBuildingMonthOptions === 'function' ? getBuildingMonthOptions(12) : [];
    if (!months.length) return;
    const current = typeof getCurrentMonth === 'function' ? getCurrentMonth() : months[months.length - 1];
    const currentKey = typeof monthLabelToKey === 'function' ? monthLabelToKey(current) : '';
    const defaultFrom = currentKey && typeof shiftStatementMonthKey === 'function'
        ? (getStatementMonthLabel(shiftStatementMonthKey(currentKey, -5)) || current)
        : current;
    ['operatingProfitFrom', 'operatingProfitTo'].forEach(id => {
        const el = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
        if (!el) return;
        const previous = el.value;
        el.innerHTML = months.map(month => `<option value="${esc(month)}">${esc(displayMonth(month))}</option>`).join('');
        const fallback = id === 'operatingProfitFrom' ? defaultFrom : current;
        const value = previous || fallback;
        el.value = months.includes(value) ? value : fallback;
    });
}

function getOperatingProfitRange() {
    const from = String(/** @type {HTMLSelectElement | null} */ (document.getElementById('operatingProfitFrom'))?.value || '');
    const to = String(/** @type {HTMLSelectElement | null} */ (document.getElementById('operatingProfitTo'))?.value || '');
    return { from, to };
}

function setOperatingProfitButtonsEnabled(enabled) {
    ['operatingProfitPrintBtn', 'operatingProfitPdfBtn', 'operatingProfitCsvBtn', 'operatingProfitExcelBtn'].forEach(id => {
        const button = /** @type {HTMLButtonElement | null} */ (document.getElementById(id));
        setReportExportButtonEnabled(button, enabled);
    });
}

function renderOperatingProfitHtml(model) {
    const money = cents => fmtMoney((Math.round(Number(cents) || 0)) / 100);
    const profitTone = model.operatingProfitCents < 0 ? 'report-tone-rose' : 'report-tone-emerald';
    const header = renderReportHeader(model.title, [
        'الفترة: ' + displayMonth(model.fromMonth) + ' – ' + displayMonth(model.toMonth),
        model.expenseNote,
        model.cashWarning
    ], { basisId: 'operatingProfit' });
    const cards = renderReportStatTiles([
        { label: 'الربح أو العجز التشغيلي', cents: model.operatingProfitCents, tone: model.operatingProfitCents < 0 ? 'rose' : 'emerald' },
        { label: 'إيراد الاستحقاق', cents: model.revenueCents },
        { label: 'المصروف المسجّل على شهره', cents: model.expenseCents, tone: 'rose' },
        { label: 'الصافي النقدي للفترة', cents: model.netCashCents, tone: 'sky' }
    ]);
    const componentRows = model.components.map(item => '<tr>'
        + '<td>' + esc(item.label) + '</td>'
        + '<td>' + esc(money(item.cents)) + '</td>'
        + '<td>' + esc(item.how) + '</td>'
        + '</tr>').join('');
    const reconciliation = '<div class="report-block" data-operating-profit-reconciliation="1">'
        + '<h4 class="report-block-title">مطابقة مع الصافي النقدي</h4>'
        + '<p class="report-note">' + esc(model.reconciliationLine) + '</p>'
        + '<table class="report-table"><thead><tr><th>المكوّن</th><th>المبلغ</th><th>إزاي اتحسب</th></tr></thead><tbody>'
        + componentRows
        + '<tr><td>غير مفسّر</td><td>' + esc(money(model.unexplainedCents)) + '</td><td>الفرق − مجموع المكوّنين فوق</td></tr>'
        + '</tbody></table>'
        + (model.hasUnexplained ? '<p class="report-note report-note-warning" data-operating-profit-unexplained="1">فيه فرق غير مفسّر في الفترة: ' + esc(money(model.unexplainedCents)) + '. لازم يتراجع قبل الاعتماد على التقرير.</p>' : '')
        + '</div>';
    const monthRows = model.months.map(row => '<tr>'
        + '<td>' + esc(displayMonth(row.month)) + '</td>'
        + '<td>' + esc(money(row.revenueCents)) + '</td>'
        + '<td>' + esc(money(row.expenseCents)) + '</td>'
        + '<td>' + esc(money(row.operatingProfitCents)) + '</td>'
        + '<td>' + esc(money(row.netCashCents)) + '</td>'
        + '</tr>').join('');
    const totalsRow = '<tr><td>الإجمالي</td>'
        + '<td>' + esc(money(model.revenueCents)) + '</td>'
        + '<td>' + esc(money(model.expenseCents)) + '</td>'
        + '<td>' + esc(money(model.operatingProfitCents)) + '</td>'
        + '<td>' + esc(money(model.netCashCents)) + '</td></tr>';
    const months = '<div class="report-block" data-operating-profit-months="1">'
        + '<h4 class="report-block-title">شهرًا بشهر</h4>'
        + '<table class="report-table"><thead><tr><th>الشهر</th><th>إيراد استحقاق</th><th>مصروف على شهره</th><th>الربح أو العجز</th><th>الصافي النقدي</th></tr></thead>'
        + '<tbody>' + monthRows + '</tbody><tfoot>' + totalsRow + '</tfoot></table>'
        + '</div>';
    return header + cards + reconciliation + months;
}

/** سطر المطابقة بنظام أرقام السياق: عربي-هندي على الشاشة، لاتيني في الملفات والورق. */
function operatingProfitReconciliationText(model) {
    const cents = model && model.reconciliationCents;
    if (!cents) return model && model.reconciliationLine ? model.reconciliationLine : '';
    return 'الصافي النقدي للفترة = ' + operatingProfitMoney(cents.netCashCents)
        + '، والفرق عن الربح التشغيلي = ' + operatingProfitMoney(cents.differenceCents);
}

function renderOperatingProfitPdfHtml(model) {
    return withRawDigits(() => {
        const money = cents => fmtMoney((Math.round(Number(cents) || 0)) / 100);
        const monthRows = model.months.map(row => '<tr>'
            + statementPdfCell(esc(displayMonth(row.month)))
            + statementPdfCell(money(row.revenueCents))
            + statementPdfCell(money(row.expenseCents))
            + statementPdfCell(money(row.operatingProfitCents), row.operatingProfitCents < 0 ? 'color:#be123c;font-weight:700' : 'color:#047857;font-weight:700')
            + statementPdfCell(money(row.netCashCents))
            + '</tr>').join('');
        const componentRows = model.components.map(item => '<tr>'
            + statementPdfCell(esc(item.label))
            + statementPdfCell(money(item.cents))
            + statementPdfCell(esc(item.how))
            + '</tr>').join('');
        return reportPdfDocumentOpen()
            + reportPdfHeader([esc(model.title)], [
                esc('الفترة: ' + displayMonth(model.fromMonth) + ' – ' + displayMonth(model.toMonth)),
                esc(model.basisLine),
                esc(model.expenseNote)
            ])
            + '<table class="pdf-summary"><tbody>'
            + '<tr><th>الربح أو العجز التشغيلي</th><td>' + esc(money(model.operatingProfitCents)) + '</td></tr>'
            + '<tr><th>إيراد الاستحقاق</th><td>' + esc(money(model.revenueCents)) + '</td></tr>'
            + '<tr><th>المصروف المسجّل على شهره</th><td>' + esc(money(model.expenseCents)) + '</td></tr>'
            + '<tr><th>الصافي النقدي للفترة</th><td>' + esc(money(model.netCashCents)) + '</td></tr>'
            + '</tbody></table>'
            + '<h3>' + esc('مطابقة مع الصافي النقدي') + '</h3>'
            + '<p>' + esc(operatingProfitReconciliationText(model)) + '</p>'
            + '<table><thead><tr>' + statementPdfHeadCell('المكوّن') + statementPdfHeadCell('المبلغ') + statementPdfHeadCell('إزاي اتحسب') + '</tr></thead><tbody>'
            + componentRows
            + '<tr>' + statementPdfCell('غير مفسّر') + statementPdfCell(money(model.unexplainedCents)) + statementPdfCell('الفرق − مجموع المكوّنين فوق') + '</tr>'
            + '</tbody></table>'
            + '<h3>' + esc('شهرًا بشهر') + '</h3>'
            + '<table><thead><tr>' + statementPdfHeadCell('الشهر') + statementPdfHeadCell('إيراد استحقاق') + statementPdfHeadCell('مصروف على شهره') + statementPdfHeadCell('الربح أو العجز') + statementPdfHeadCell('الصافي النقدي') + '</tr></thead><tbody>'
            + monthRows
            + '</tbody><tfoot><tr>' + statementPdfCell('الإجمالي') + statementPdfCell(money(model.revenueCents)) + statementPdfCell(money(model.expenseCents)) + statementPdfCell(money(model.operatingProfitCents)) + statementPdfCell(money(model.netCashCents)) + '</tr></tfoot></table>'
            + reportPdfFooter('تقرير الربح التشغيلي');
    });
}

function generateOperatingProfitReport() {
    if (!requireManager()) return;
    const { from, to } = getOperatingProfitRange();
    const preview = document.getElementById('operatingProfitPreview');
    const model = buildOperatingProfitReport(from, to);
    operatingProfitModel = model;
    if (!model) {
        if (preview) preview.innerHTML = '<p class="report-preview-empty">اختار فترة صحيحة الأول.</p>';
        setOperatingProfitButtonsEnabled(false);
        return;
    }
    if (preview) preview.innerHTML = renderOperatingProfitHtml(model);
    setOperatingProfitButtonsEnabled(true);
}

function exportOperatingProfitCsv() {
    if (!requireManager()) return;
    const model = operatingProfitModel || (() => {
        const { from, to } = getOperatingProfitRange();
        return buildOperatingProfitReport(from, to);
    })();
    if (!model) { reportExportNoPreviewNotice('ربحية التشغيل'); return; }
    const money = cents => (Math.round(Number(cents) || 0)) / 100;
    const rows = [
        [model.title],
        ['الفترة', model.fromMonth, model.toMonth],
        [model.basisLine],
        [model.expenseNote],
        [],
        ['الشهر', 'إيراد استحقاق', 'مصروف على شهره', 'الربح أو العجز', 'الصافي النقدي'],
        ...model.months.map(row => [row.month, money(row.revenueCents), money(row.expenseCents), money(row.operatingProfitCents), money(row.netCashCents)]),
        ['الإجمالي', money(model.revenueCents), money(model.expenseCents), money(model.operatingProfitCents), money(model.netCashCents)],
        [],
        [operatingProfitReconciliationText(model)],
        ['المكوّن', 'المبلغ', 'إزاي اتحسب'],
        ...model.components.map(item => [item.label, money(item.cents), item.how]),
        ['غير مفسّر', money(model.unexplainedCents), 'الفرق − مجموع المكوّنين فوق'],
        [model.cashWarning]
    ];
    downloadCsv(`manzil_operating_profit_${model.fromMonth.replace(/\s+/g, '-')}_${model.toMonth.replace(/\s+/g, '-')}.csv`, rows);
}

function exportOperatingProfitExcel() {
    if (!requireManager()) return;
    const model = operatingProfitModel || (() => {
        const { from, to } = getOperatingProfitRange();
        return buildOperatingProfitReport(from, to);
    })();
    if (!model) { reportExportNoPreviewNotice('ربحية التشغيل'); return; }
    if (typeof exportReportWithDetailExcel !== 'function') return;
    const money = cents => (Math.round(Number(cents) || 0)) / 100;
    const summary = [
        [model.title],
        ['الفترة', model.fromMonth + ' – ' + model.toMonth],
        [model.basisLine],
        [model.expenseNote],
        [],
        ['الربح أو العجز التشغيلي', money(model.operatingProfitCents)],
        ['إيراد الاستحقاق', money(model.revenueCents)],
        ['المصروف المسجّل على شهره', money(model.expenseCents)],
        ['الصافي النقدي للفترة', money(model.netCashCents)],
        [operatingProfitReconciliationText(model)],
        [],
        ['المكوّن', 'المبلغ', 'إزاي اتحسب'],
        ...model.components.map(item => [item.label, money(item.cents), item.how]),
        ['غير مفسّر', money(model.unexplainedCents), 'الفرق − مجموع المكوّنين فوق'],
        [model.cashWarning]
    ];
    const details = [
        ['الشهر', 'إيراد استحقاق', 'مصروف على شهره', 'الربح أو العجز', 'الصافي النقدي'],
        ...model.months.map(row => [row.month, money(row.revenueCents), money(row.expenseCents), money(row.operatingProfitCents), money(row.netCashCents)]),
        ['الإجمالي', money(model.revenueCents), money(model.expenseCents), money(model.operatingProfitCents), money(model.netCashCents)]
    ];
    exportReportWithDetailExcel(
        `manzil_operating_profit_${model.fromMonth.replace(/\s+/g, '-')}_${model.toMonth.replace(/\s+/g, '-')}`,
        `تقرير الربح التشغيلي - ${state.buildingName || 'Manzil'}`,
        summary,
        details,
        {
            'الفترة': model.fromMonth + ' – ' + model.toMonth,
            'الأساس': 'إيراد استحقاق − مصروف مسجّل على شهره',
            'تاريخ الإنشاء': new Date()
        }
    );
}

function printOperatingProfit() {
    if (!requireManager()) return;
    if (!operatingProfitModel) return;
    const title = document.getElementById('printBuildingTitle');
    const meta = document.getElementById('printBuildingMeta');
    const previousTitle = title ? title.textContent : '';
    const previousMeta = meta ? meta.textContent : '';
    if (title) title.textContent = `الربح التشغيلي - ${state.buildingName || 'Manzil'}`;
    if (meta) meta.textContent = `الفترة ${displayMonth(operatingProfitModel.fromMonth)} – ${displayMonth(operatingProfitModel.toMonth)} • ${resolveManagerName()} • تم الإنشاء ${reportPrintedAtLabel()}`;
    document.body.classList.remove('print-landlord', 'print-statement', 'print-period');
    document.body.classList.add('print-operating-profit');
    const restore = () => {
        document.body.classList.remove('print-operating-profit');
        if (title) title.textContent = previousTitle;
        if (meta) meta.textContent = previousMeta;
    };
    window.addEventListener('afterprint', restore, { once: true });
    window.print();
}

async function exportOperatingProfitPdf() {
    if (!requireManager()) return;
    const model = operatingProfitModel;
    if (!model) { reportExportNoPreviewNotice('ربحية التشغيل'); return; }
    await downloadStatementPdf(
        renderOperatingProfitPdfHtml(model),
        `manzil_operating_profit_${model.fromMonth.replace(/\s+/g, '-')}_${model.toMonth.replace(/\s+/g, '-')}.pdf`,
        'operatingProfitPdfBtn',
        'تم إنشاء تقرير الربح التشغيلي PDF.',
        'operating-profit',
        () => !!operatingProfitModel
    );
}

// ===== البند ٨: الربح التشغيلي أو العجز =====
// اللابل بيقول السلوك حرفيًا: الإيراد استحقاق (حق الشقق)، والمصروف على شهره المسجّل مش يوم الصرف.
const OPERATING_PROFIT_TITLE = 'الربح التشغيلي (إيراد استحقاق − مصروف مسجّل على شهره)';
const OPERATING_PROFIT_EXPENSE_NOTE = 'المصروف بيتحسب على شهره المسجّل، مش يوم الصرف الفعلي؛ مصروف اتسجّل في شهر واتدفع في اللي بعده بيتحسب على شهره.';
const OPERATING_PROFIT_CASH_WARNING = 'الربح التشغيلي ≠ النقد المتاح في الخزنة.';

function operatingProfitMoney(cents) {
    const value = Math.round(Number(cents) || 0) / 100;
    return typeof fmtMoney === 'function' ? fmtMoney(value) : `${value} ج.م`;
}

/**
 * تقرير الربح التشغيلي: إيراد الاستحقاق − المصروف المسجّل على شهره، مع سطر مطابقة إجباري
 * بيطلّع الصافي النقدي باسمه، ومكوّنات مسمّاة مجموعها = الفرق بالظبط، و«غير مفسّر» بقيمته.
 * @param {string} fromMonth أول شهر
 * @param {string} toMonth آخر شهر
 * @param {string} [cashAccountFilter] فلتر الصندوق
 * @param {string} [residentFilter] فلتر الشقة
 * @returns {any} موديل التقرير أو null
 */
function buildOperatingProfitReport(fromMonth, toMonth, cashAccountFilter = '', residentFilter = '') {
    const period = buildPeriodReport(fromMonth, toMonth, '', cashAccountFilter, residentFilter);
    if (!period) return null;
    const revenueCents = period.totals.expectedCents;
    const expenseCents = period.totals.expenseCents;
    const operatingProfitCents = revenueCents - expenseCents;
    const netCashCents = period.totals.totalIncomeCents - expenseCents;
    const differenceCents = netCashCents - operatingProfitCents;
    const otherIncomeCents = period.totals.otherIncomeCents;
    const uncollectedCents = period.totals.outstandingCents;
    const components = [
        {
            key: 'otherIncome',
            label: 'إيرادات أخرى (نقدية)',
            cents: otherIncomeCents,
            how: 'مجموع حركات الدخل في الفترة اللي مش اشتراك شهري'
        },
        {
            key: 'uncollected',
            label: 'غير محصّل من استحقاق الفترة',
            cents: -uncollectedCents,
            how: 'مستحق الفترة − المسدد، محسوب لكل شقة على حدة'
        }
    ];
    const explainedCents = components.reduce((sum, item) => sum + item.cents, 0);
    const unexplainedCents = differenceCents - explainedCents;
    const months = period.months.map(row => ({
        key: row.key,
        month: row.month,
        revenueCents: row.expectedCents,
        expenseCents: row.expenseCents,
        operatingProfitCents: row.expectedCents - row.expenseCents,
        netCashCents: row.totalIncomeCents - row.expenseCents,
        differenceCents: (row.totalIncomeCents - row.expenseCents) - (row.expectedCents - row.expenseCents)
    }));
    return {
        fromMonth,
        toMonth,
        months,
        revenueCents,
        expenseCents,
        operatingProfitCents,
        netCashCents,
        differenceCents,
        otherIncomeCents,
        uncollectedCents,
        components,
        explainedCents,
        unexplainedCents,
        // «غير مفسّر» مش رقم يتطبع ونسيبه: علامة للإنذار اللي بيتبلّغ لصاحب العمل.
        hasUnexplained: unexplainedCents !== 0,
        basisKey: 'operatingProfit',
        title: OPERATING_PROFIT_TITLE,
        expenseNote: OPERATING_PROFIT_EXPENSE_NOTE,
        cashWarning: OPERATING_PROFIT_CASH_WARNING,
        basisLine: reportBasisLine('operatingProfit'),
        // السطر بيتكوّن وقت العرض مش وقت بناء الموديل، عشان الورق (withRawDigits) يطلع لاتيني
        // والشاشة تفضل عربي-هندي.
        reconciliationCents: { netCashCents, differenceCents },
        reconciliationLine: 'الصافي النقدي للفترة = ' + operatingProfitMoney(netCashCents)
            + '، والفرق عن الربح التشغيلي = ' + operatingProfitMoney(differenceCents),
        totals: period.totals
    };
}

function buildPeriodReport(fromMonth, toMonth, purposeFilter = '', cashAccountFilter = '', residentFilter = '') {
    const cacheKey = `period:${fromMonth}:${toMonth}:${purposeFilter}:${cashAccountFilter}:${residentFilter}`;
    return getCachedReportModel(cacheKey, () => _buildPeriodReport(fromMonth, toMonth, purposeFilter, cashAccountFilter, residentFilter), () => true);
}

/**
 * إجمالي تقرير الفترة من صفوف الشهور.
 *
 * المسار المحلي (_buildPeriodReport) والمسار السيرفري (normalizeServerPeriodReport) بيجمعوا
 * نفس الأرقام. الجمع هنا مرة واحدة، عشان أي تعديل في حقل أو في قاعدة المعدل يوصل للاتنين،
 * وما يبقاش ممكن المسارين يطلعوا رقمين مختلفين لنفس الفترة.
 *
 * @param {Array<any>} months صفوف الشهور (محلية أو جاية من الـRPC).
 * @param {{ showDues?: boolean }} [options] المستحقات معروضة ولا لأ.
 * @returns {any} كائن الإجماليات اللي بيتقرأ منه العرض والتصدير.
 */
function sumPeriodReportTotals(months, options) {
    const showDues = Boolean(options && options.showDues);
    const totals = (Array.isArray(months) ? months : []).reduce((acc, row) => {
        acc.expectedCents += row.expectedCents;
        acc.adjustmentCents += row.adjustmentCents;
        acc.priorBalanceCents += row.priorBalanceCents || 0;
        acc.countedCents += row.countedCents || 0;
        acc.totalIncomeCents += row.totalIncomeCents;
        acc.movementCount += row.movementCount;
        acc.collectedCents += row.collectedCents;
        acc.otherIncomeCents += row.otherIncomeCents;
        acc.advanceCents += row.advanceCents || 0;
        acc.negativePaymentCount += row.negativePaymentCount || 0;
        acc.emptyExpenseCount += row.emptyExpenseCount || 0;
        acc.outstandingCents += row.outstandingCents;
        acc.expenseCents += row.expenseCents;
        if (row.outstandingCents > 0) acc.unpaidMonths += 1;
        acc.dueUnits += row.dueUnits || 0;
        acc.paidUnits += row.paidUnits || 0;
        acc.partialUnits += row.partialUnits || 0;
        acc.unpaidUnits += row.unpaidUnits || 0;
        Object.keys(row.purposeCents || {}).forEach(label => {
            acc.purposeCents[label] = (acc.purposeCents[label] || 0) + row.purposeCents[label];
        });
        return acc;
    }, { expectedCents: 0, adjustmentCents: 0, priorBalanceCents: 0, countedCents: 0, totalIncomeCents: 0, movementCount: 0, collectedCents: 0, otherIncomeCents: 0, negativePaymentCount: 0, emptyExpenseCount: 0, advanceCents: 0, outstandingCents: 0, expenseCents: 0, unpaidMonths: 0, netCents: 0, rate: null, dueUnits: 0, paidUnits: 0, partialUnits: 0, unpaidUnits: 0, purposeCents: {} });
    totals.netCents = totals.totalIncomeCents - totals.expenseCents;
    // معدل التحصيل ليه تعريف واحد (getPeriodCollectionRate)، وبيظهر بس لما المستحقات معروضة.
    totals.rate = showDues ? getPeriodCollectionRate(totals.expectedCents, totals.countedCents) : null;
    return totals;
}


function _buildPeriodReport(fromMonth, toMonth, purposeFilter = '', cashAccountFilter = '', residentFilter = '') {
    const keys = buildPeriodMonthKeys(fromMonth, toMonth);
    if (!keys) return null;
    const normalizedPurpose = normalizeReportPurposeFilter(purposeFilter);
    const normalizedCashAccount = normalizeReportCashAccountFilter(cashAccountFilter);
    const normalizedResident = normalizeReportResidentFilter(residentFilter);
    const showDues = reportShowsSubscriptionDues(normalizedPurpose) && !normalizedCashAccount;
    const months = keys.map(key => {
        const month = getStatementMonthLabel(key);
        const monthIncome = filterReportIncome((state.income || []).filter(item => item.month === month), normalizedPurpose, normalizedCashAccount, '', normalizedResident);
        const totalIncomeCents = monthIncome.reduce((sum, item) => sum + toCents(item.amount), 0);
        const collectedCents = monthIncome
            .filter(item => reportIsSubscriptionPayment(item) && toCents(item.amount) > 0)
            .reduce((sum, item) => sum + toCents(item.amount), 0);
        const otherIncomeCents = totalIncomeCents - collectedCents;
        const negativePaymentCount = monthIncome.filter(item => toCents(item.amount) < 0).length;
        const monthExpenses = filterReportExpenses(
            (state.expenses || []).filter(item => item.month === month),
            normalizedCashAccount
        );
        const emptyExpenseCount = monthExpenses.filter(item => item.amount === null || item.amount === undefined || String(item.amount).trim() === '').length;
        const expenseCents = monthExpenses.reduce((sum, item) => sum + toCents(item.amount), 0);
        const { expectedCents, outstandingCents, adjustmentCents, priorBalanceCents = 0 } = showDues
            ? getMonthlyBillingTotals(month, normalizedResident)
            : { expectedCents: 0, outstandingCents: 0, adjustmentCents: 0, priorBalanceCents: 0 };
        const collection = showDues
            ? reportMonthCollection(month, normalizedResident, expectedCents, collectedCents)
            : { countedCents: 0, rate: null, dueUnits: null, paidUnits: null, partialUnits: null, unpaidUnits: null };
        // تفصيل الغرض شهرًا بشهر: نفس صف الشهر، مقسوم على الغرض بدل ما يكون إجمالي واحد للفترة.
        const purposeCents = {};
        monthIncome.forEach(item => {
            const label = reportPurposeLabel(item.purposeCode);
            purposeCents[label] = (purposeCents[label] || 0) + toCents(item.amount);
        });
        return {
            key,
            month,
            priorBalanceCents,
            expectedCents,
            adjustmentCents,
            totalIncomeCents,
            movementCount: monthIncome.length,
            collectedCents,
            otherIncomeCents,
            outstandingCents,
            expenseCents,
            negativePaymentCount,
            emptyExpenseCount,
            advanceCents: showDues && expectedCents > 0 ? Math.max(0, collectedCents - expectedCents) : 0,
            netCents: totalIncomeCents - expenseCents,
            countedCents: collection.countedCents,
            rate: collection.rate,
            dueUnits: collection.dueUnits,
            paidUnits: collection.paidUnits,
            partialUnits: collection.partialUnits,
            unpaidUnits: collection.unpaidUnits,
            purposeCents
        };
    });
    const totals = sumPeriodReportTotals(months, { showDues });
    const rangeLabels = new Set(months.map(row => row.month));
    const rangeIncome = filterReportIncome(
        (state.income || []).filter(item => rangeLabels.has(item.month)),
        normalizedPurpose,
        normalizedCashAccount,
        '',
        normalizedResident
    );
    const methodTotals = new Map();
    rangeIncome.forEach(payment => {
        const label = getIncomePaymentMethodLabel(payment.paymentMethod);
        const bucket = methodTotals.get(label) || { label, count: 0, cents: 0 };
        bucket.count += 1;
        bucket.cents += toCents(payment.amount);
        methodTotals.set(label, bucket);
    });
    const methods = withIntegerShares(
        Array.from(methodTotals.values()).sort((a, b) => b.cents - a.cents),
        totals.totalIncomeCents
    );
    const purposeTotals = new Map();
    rangeIncome.forEach(payment => {
        const label = reportPurposeLabel(payment.purposeCode);
        const bucket = purposeTotals.get(label) || { label, count: 0, cents: 0 };
        bucket.count += 1;
        bucket.cents += toCents(payment.amount);
        purposeTotals.set(label, bucket);
    });
    const purposes = Array.from(purposeTotals.values()).sort((a, b) => b.cents - a.cents);
    return {
        fromMonth,
        toMonth,
        months,
        totals,
        methods,
        purposes,
        showDues,
        purposeFilter: normalizedPurpose,
        purposeLabel: reportPurposeFilterLabel(normalizedPurpose),
        cashAccountFilter: normalizedCashAccount,
        cashAccountLabel: reportCashAccountFilterLabel(normalizedCashAccount),
        residentFilter: normalizedResident,
        residentLabel: reportResidentFilterLabel(normalizedResident),
        rangeLabel: `${fromMonth} – ${toMonth}`,
        // عدّاد الشقق بيظهر بس لو كل صفوف الشهور عندها الأرقام فعلًا — صفر حقيقي يظهر، وحقل غايب يخفي العمود.
        hasUnitCounts: showDues && months.length > 0
            && months.every(row => Number.isFinite(row.paidUnits) && Number.isFinite(row.partialUnits) && Number.isFinite(row.unpaidUnits)),
        generatedAt: new Date().toISOString()
    };
}

function canUsePeriodReportRpc() {
    return typeof supabaseClient !== 'undefined'
        && typeof supabaseClient?.rpc === 'function'
        && typeof activeBuildingId !== 'undefined'
        && Boolean(activeBuildingId)
        && typeof currentUserRole !== 'undefined'
        && currentUserRole === 'manager';
}

/**
 * عدّادات الشقق لصف شهر واحد. المصدر الرسمي هو العميل (getCollectionStatsForMonths) — نفس المرور
 * اللي بيحسب المستحق والمتبقي، وdue = paid + partial + unpaid بالبناء. عدّادات الـRPC بتتحسب من
 * جدول dues فبتختلف عن العميل في الشهور اللي ملهاش صفوف استحقاق، وعشان كده مش بتتعرض.
 * undefined means "the source has no such field" and hides the column; 0 is a real zero and shows.
 * @param {any} row
 * @returns {{ dueUnits?: number, paidUnits?: number, partialUnits?: number, unpaidUnits?: number }}
 */
function unitCountsFromRow(row) {
    const read = value => (value === null || value === undefined || !Number.isFinite(Number(value)))
        ? null : Math.max(0, Math.round(Number(value)));
    const dueUnits = read(row?.dueUnits);
    const paidUnits = read(row?.paidUnits);
    const partialUnits = read(row?.partialUnits);
    const unpaidUnits = read(row?.unpaidUnits);
    if (paidUnits === null || unpaidUnits === null) return {};
    return {
        ...(dueUnits === null ? {} : { dueUnits }),
        paidUnits,
        ...(partialUnits === null ? {} : { partialUnits }),
        unpaidUnits
    };
}

/**
 * The server groups each month's income by purpose code; the report groups by the Arabic label.
 * An absent or empty object returns {} so the month-by-month purpose block stays hidden.
 * @param {any} row
 * @returns {{ purposeCents?: Record<string, number> }}
 */
function purposeCentsFromServerRow(row) {
    const source = row && row.purposeCents;
    if (!source || typeof source !== 'object' || Array.isArray(source)) return {};
    /** @type {Record<string, number>} */
    const cents = {};
    Object.keys(source).forEach(code => {
        const amount = Number(source[code]);
        if (!Number.isFinite(amount) || amount === 0) return;
        const label = reportPurposeLabel(code);
        cents[label] = (cents[label] || 0) + Math.round(amount);
    });
    return Object.keys(cents).length ? { purposeCents: cents } : {};
}

function normalizeServerPeriodReport(serverReport, localReport) {
    if (!serverReport || !Array.isArray(serverReport.months) || !localReport) return null;
    // المستحقات تُخفى عند تصفية الصندوق أو الغرض غير الاشتراك؛ لا نعتمد أرقام
    // مستحقات من الخادم لا يراعي هذا الشرط، فنصفّرها ليتطابق مع التقرير المحلي.
    const showDues = Boolean(localReport.showDues);
    const months = serverReport.months.map(row => {
        const key = String(row?.key || '').slice(0, 10);
        const month = getStatementMonthLabel(key);
        if (!/^\d{4}-\d{2}-01$/.test(key) || !month) return null;
        const cents = value => Number.isFinite(Number(value)) ? Math.round(Number(value)) : 0;
        return {
            key,
            month,
            expectedCents: showDues ? cents(row.expectedCents) : 0,
            adjustmentCents: showDues ? cents(row.adjustmentCents) : 0,
            // The server report has no prior balance figure; the local model owns it.
            priorBalanceCents: showDues ? ((localReport.months.find(item => item.key === key) || {}).priorBalanceCents || 0) : 0,
            totalIncomeCents: cents(row.totalIncomeCents),
            movementCount: Math.max(0, Math.round(Number(row.movementCount) || 0)),
            collectedCents: cents(row.collectedCents),
            otherIncomeCents: cents(row.otherIncomeCents),
            outstandingCents: showDues ? cents(row.outstandingCents) : 0,
            expenseCents: cents(row.expenseCents),
            netCents: cents(row.netCents),
            // The collection rate has one definition (getMonthCollectionStats); the local model owns it.
            countedCents: showDues ? ((localReport.months.find(item => item.key === key) || {}).countedCents || 0) : 0,
            rate: showDues ? ((localReport.months.find(item => item.key === key) || {}).rate ?? null) : null,
            // الحقل الغايب ≠ صفر: العدّادات بتتاخد من السيرفر بس لو موجودة، وإلا تفضل undefined فيختفي العمود.
            ...(showDues ? unitCountsFromRow(localReport.months.find(item => item.key === key)) : {}),
            // بلوك الغرض شهرًا بشهر بيظهر حتى مع تصفية الصندوق، فبياناته مش مربوطة بـshowDues.
            ...purposeCentsFromServerRow(row)
        };
    });
    const expectedKeys = localReport.months.map(row => row.key).join('|');
    if (months.some(row => !row) || months.map(row => row.key).join('|') !== expectedKeys) return null;
    // Same rule as the local builder: the two columns exist only when every month carries the counters.
    const hasUnitCounts = showDues && months.length > 0
        && months.every(row => Number.isFinite(row.paidUnits) && Number.isFinite(row.partialUnits) && Number.isFinite(row.unpaidUnits));
    const totals = sumPeriodReportTotals(months, { showDues });
    const methods = withIntegerShares((Array.isArray(serverReport.methods) ? serverReport.methods : []).map(item => ({
        label: item.code === 'unknown' ? 'غير محدد' : getIncomePaymentMethodLabel(item.code),
        count: Math.max(0, Math.round(Number(item.count) || 0)),
        cents: Number.isFinite(Number(item.cents)) ? Math.round(Number(item.cents)) : 0
    })), totals.totalIncomeCents);
    const purposes = (Array.isArray(serverReport.purposes) ? serverReport.purposes : []).map(item => ({
        label: reportPurposeLabel(item.code),
        count: Math.max(0, Math.round(Number(item.count) || 0)),
        cents: Number.isFinite(Number(item.cents)) ? Math.round(Number(item.cents)) : 0
    }));
    return {
        ...localReport,
        months,
        totals,
        methods,
        purposes,
        hasUnitCounts,
        generatedAt: serverReport.generatedAt || new Date().toISOString(),
        dataSource: 'database'
    };
}

async function fetchPeriodReportFromDatabase(fromMonth, toMonth, purposeFilter, cashAccountFilter, residentFilter) {
    if (!canUsePeriodReportRpc()) return null;
    const fromKey = monthLabelToKey(fromMonth);
    const toKey = monthLabelToKey(toMonth);
    if (!fromKey || !toKey) return null;
    const { data, error } = await supabaseClient.rpc('get_period_report', {
        p_building_id: activeBuildingId,
        p_from_month: fromKey,
        p_to_month: toKey,
        p_purpose_code: purposeFilter || null,
        p_cash_account_code: cashAccountFilter || null,
        p_resident_id: residentFilter || null
    });
    if (error) throw error;
    return data;
}

function getSelectedPeriodReportSnapshot() {
    if (!periodReportSnapshot) {
        toast('اعرض معاينة الفترة أولًا','error');
        return null;
    }
    const selected = getPeriodReportSelection();
    if ((selected.from && selected.from !== periodReportSnapshot.fromMonth) ||
        (selected.to && selected.to !== periodReportSnapshot.toMonth)) {
        toast('اعرض معاينة الفترة المحددة أولًا','error');
        return null;
    }
    if (getReportPurposeFilter('periodReportPurpose') !== (periodReportSnapshot.purposeFilter || '')) {
        toast('اعرض معاينة الغرض المحدد أولًا','error');
        return null;
    }
    if (getReportCashAccountFilter('periodReportCashAccount') !== (periodReportSnapshot.cashAccountFilter || '')) {
        toast('اعرض معاينة الصندوق المحدد أولًا','error');
        return null;
    }
    if (getReportResidentFilter('periodReportResident') !== (periodReportSnapshot.residentFilter || '')) {
        toast('اعرض معاينة الشقة المحددة أولًا','error');
        return null;
    }
    return periodReportSnapshot;
}

function renderPeriodReportHtml(report) {
    const showDues = report.showDues !== false;
    const money = cents => fmtMoney(cents / 100);
    const tone = (amount, positive) => '<span class="' + (positive ? 'sheet-positive' : 'sheet-negative') + '">' + money(amount) + '</span>';
    // الحقل الغايب ≠ صفر: العمودين يظهروا بس لو التقرير نفسه عنده العدّادات.
    const unitCols = report.hasUnitCounts === true;
    const monthRows = showDues
        ? report.months.map(row => [
            esc(displayMonth(row.month)), money(row.expectedCents), tone(row.collectedCents, true),
            ...(report.totals.priorBalanceCents > 0 && report.showDues !== false ? [money(row.priorBalanceCents || 0)] : []),
            row.outstandingCents ? tone(row.outstandingCents, false) : money(0),
            ...(unitCols ? [fmtNum(row.paidUnits), fmtNum(row.partialUnits), fmtNum(row.unpaidUnits)] : []),
            formatPeriodRate(row.rate),
            row.otherIncomeCents ? tone(row.otherIncomeCents, true) : money(0),
            row.expenseCents ? tone(row.expenseCents, false) : money(0),
            tone(row.netCents, row.netCents >= 0)
        ])
        : report.months.map(row => [
            esc(displayMonth(row.month)), tone(row.totalIncomeCents, true), fmtNum(row.movementCount),
            row.expenseCents ? tone(row.expenseCents, false) : money(0),
            tone(row.netCents, row.netCents >= 0)
        ]);
    const totals = report.totals;
    const hasPrior = showDues && totals.priorBalanceCents > 0;
    const periodMonthHeaders = ['الشهر', 'المستحق', 'المحصّل نقدًا', ...(hasPrior ? ['رصيد سابق مسدد'] : []), 'غير المحصّل',
        ...(unitCols ? ['شقق دفعت', 'شقق جزئي', 'شقق ما دفعتش'] : []), 'نسبة التحصيل', 'إيرادات أخرى', 'المصروف', 'الصافي'];
    const periodMonthNumeric = periodMonthHeaders.map((label, index) => index).filter(index => index > 0);
    const periodPrimaryValue = row => showDues ? row.collectedCents : row.totalIncomeCents;
    const periodSecondaryValue = row => showDues ? row.expectedCents : row.expenseCents;
    const periodChartHasData = reportPreviewChartHasData(report.months.flatMap(row => [
        periodPrimaryValue(row), periodSecondaryValue(row)
    ]));
    const periodPeakMonth = report.months.reduce((best, row) => {
        const value = periodPrimaryValue(row);
        return !best || value > best.value ? { month: row.month, value } : best;
    }, null);
    const methodRows = report.methods.map(item => [
        esc(item.label), fmtNum(item.count),
        item.share === null ? '—' : fmtNum(item.share) + '٪', tone(item.cents, true)
    ]);
    const purposeRows = (report.purposes || []).map(item => [
        esc(item.label), fmtNum(item.count), tone(item.cents, true)
    ]);
    // تفصيل الغرض شهرًا بشهر: نفس أرقام صف الشهر بس مقسومة على الغرض بدل رقم واحد للفترة.
    const purposeMonthLabels = Object.keys(totals.purposeCents || {})
        .sort((a, b) => (totals.purposeCents[b] || 0) - (totals.purposeCents[a] || 0));
    const purposeMonthHtml = purposeMonthLabels.length
        ? renderSheetBlock('التحصيل حسب الغرض شهرًا بشهر', ['الشهر', ...purposeMonthLabels.map(label => esc(label)), 'إجمالي الشهر'],
            report.months.map(row => [
                esc(displayMonth(row.month)),
                ...purposeMonthLabels.map(label => {
                    const value = (row.purposeCents || {})[label] || 0;
                    return value ? tone(value, true) : money(0);
                }),
                tone(row.totalIncomeCents, true)
            ]), {
                empty: 'لا تحصيلات في هذه الفترة.',
                numeric: purposeMonthLabels.map((label, index) => index + 1).concat([purposeMonthLabels.length + 1]),
                tableClass: 'statement-table',
                foot: ['الإجمالي', ...purposeMonthLabels.map(label => tone(totals.purposeCents[label] || 0, true)), tone(totals.totalIncomeCents, true)]
            })
        : '';
    const unpaidNote = showDues && totals.unpaidMonths > 0
        ? `<p>${fmtNum(totals.unpaidMonths)} شهر من الفترة فيه متبقٍّ غير محصّل.</p>`
        : '';
    const flagNote = (totals.negativePaymentCount > 0
        ? `<p>تنبيه: ${fmtNum(totals.negativePaymentCount)} حركة تحصيل بقيمة سالبة، لم تُحسب ضمن المحصّل.</p>` : '')
        + (totals.emptyExpenseCount > 0
            ? `<p>تنبيه: ${fmtNum(totals.emptyExpenseCount)} مصروف بلا مبلغ، راجعه.</p>` : '');
    const rateNote = showDues && totals.rate !== null
        ? '<p>نسبة التحصيل = المسدد (نقدي + رصيد سابق) ÷ صافي المستحق، وكل شقة بحد أقصى مستحقها: دفعة زائدة من شقة لا تغطي نقص شقة أخرى.</p>'
        : '';
    const adjustmentNote = showDues && totals.adjustmentCents > 0
        ? `<p>المستحق بعد إعفاءات وتخفيضات بقيمة ${fmtMoney(totals.adjustmentCents / 100)}.</p>`
        : '';
    const filterNote = report.purposeFilter
        ? `<p>التحصيلات معروضة لغرض «${esc(report.purposeLabel)}» فقط.</p>`
        : '';
    const cashFilterNote = report.cashAccountFilter
        ? `<p>الحركات معروضة لصندوق «${esc(report.cashAccountLabel)}» فقط.</p>`
        : '';
    const residentFilterNote = report.residentFilter
        ? `<p>التحصيلات معروضة لشقة «${esc(report.residentLabel)}» فقط، والمصروفات كاملة لأنها غير مرتبطة بشقة محددة.</p>`
        : '';
    const incomeStatLabel = report.cashAccountFilter ? 'تحصيل الصندوق' : report.residentFilter ? 'تحصيل الشقة' : 'تحصيل الغرض';
    const statsHtml = showDues
        ? renderReportStatTiles([
            { label: totals.adjustmentCents > 0 ? 'صافي المستحق' : 'المستحق', cents: totals.expectedCents },
            ...(totals.adjustmentCents > 0 ? [{ label: 'إعفاء/تخفيض', cents: totals.adjustmentCents, tone: 'amber' }] : []),
            { label: 'المسدد', cents: totals.collectedCents + (totals.priorBalanceCents || 0), tone: 'emerald', details: [
                { label: 'منه نقدي', cents: totals.collectedCents },
                ...(totals.priorBalanceCents > 0 ? [{ label: 'منه رصيد سابق', cents: totals.priorBalanceCents }] : [])
            ] },
            { label: 'غير المحصّل', cents: totals.outstandingCents, tone: totals.outstandingCents > 0 ? 'amber' : 'emerald' },
            { label: 'نسبة التحصيل', text: formatPeriodRate(totals.rate) },
            ...(totals.advanceCents > 0 ? [{ label: 'مدفوع مقدمًا', cents: totals.advanceCents, tone: 'sky' }] : []),
            { label: 'إيرادات أخرى', cents: totals.otherIncomeCents, tone: 'sky' },
            { label: 'المصروف', cents: totals.expenseCents, tone: 'rose' },
            { label: 'الصافي', cents: totals.netCents, tone: totals.netCents >= 0 ? 'emerald' : 'rose' }
        ])
        : renderReportStatTiles([
            { label: incomeStatLabel, cents: totals.totalIncomeCents, tone: 'emerald' },
            { label: 'عدد الحركات', text: fmtNum(totals.movementCount) },
            { label: 'المصروف', cents: totals.expenseCents, tone: 'rose' },
            { label: 'الصافي', cents: totals.netCents, tone: totals.netCents >= 0 ? 'emerald' : 'rose' }
        ], true);
    const tableHtml = showDues
        ? renderSheetBlock('الحركة شهرًا بشهر', periodMonthHeaders, monthRows, {
            empty: 'لا توجد حركات في الفترة المحددة.', numeric: periodMonthNumeric, tableClass: 'statement-table',
            foot: ['الإجمالي', money(totals.expectedCents), tone(totals.collectedCents, true),
                ...(hasPrior ? [money(totals.priorBalanceCents)] : []),
                tone(totals.outstandingCents, false), ...(unitCols ? [fmtNum(totals.paidUnits), fmtNum(totals.partialUnits), fmtNum(totals.unpaidUnits)] : []), formatPeriodRate(totals.rate),
                totals.otherIncomeCents ? tone(totals.otherIncomeCents, true) : money(0),
                tone(totals.expenseCents, false), tone(totals.netCents, totals.netCents >= 0)]
        })
        : renderSheetBlock('الحركة شهرًا بشهر', ['الشهر', incomeStatLabel, 'عدد الحركات', 'المصروف', 'الصافي'], monthRows, {
            empty: 'لا توجد حركات في الفترة المحددة.', numeric: [1, 2, 3, 4], tableClass: 'statement-table',
            foot: ['الإجمالي', tone(totals.totalIncomeCents, true), fmtNum(totals.movementCount),
                tone(totals.expenseCents, false), tone(totals.netCents, totals.netCents >= 0)]
        });
    return `
        <div class="report-preview-flow">
            ${renderReportHeader('تقرير الفترة · ' + (state.buildingName || 'العمارة'), [
                'تقرير الفترة ' + esc(displayMonth(report.rangeLabel)) +
                    (report.purposeFilter ? ' • الغرض: ' + esc(report.purposeLabel) : '') +
                    (report.cashAccountFilter ? ' • الصندوق: ' + esc(report.cashAccountLabel) : '') +
                    (report.residentFilter ? ' • الشقة: ' + esc(report.residentLabel) : ''),
                'تم الإنشاء ' + esc(reportPrintedAtLabel()),
                report.dataSource === 'database' ? 'مصدر الحساب: قاعدة البيانات بعد التحقق من صلاحية مدير المبنى' : ''
            ], { basisId: 'period' })}
            ${statsHtml}
            ${tableHtml}
            ${purposeMonthHtml}
            ${renderSheetBlock('التحصيل حسب الغرض', ['الغرض', 'الحركات', 'المبلغ'], purposeRows, {
                empty: 'لا تحصيلات في هذه الفترة.', numeric: [1, 2],
                foot: ['الإجمالي', fmtNum(totals.movementCount), tone(totals.totalIncomeCents, true)]
            })}
            ${renderSheetBlock('التحصيل حسب الطريقة', ['الطريقة', 'الحركات', 'النسبة', 'المبلغ'], methodRows, {
                empty: 'لا تحصيلات في هذه الفترة.', numeric: [1, 2, 3],
                foot: ['الإجمالي', fmtNum(totals.movementCount), totals.totalIncomeCents > 0 ? fmtNum(100) + '٪' : '—', tone(totals.totalIncomeCents, true)]
            })}
            ${renderChartFold('periodReportChart', 'التصور البياني - الحركة عبر الأشهر', {
                hasData: periodChartHasData,
                empty: 'لا توجد حركات أو مستحقات كافية لعرض الرسم.',
                ariaLabel: 'مخطط خطي للحركة شهرًا بشهر؛ البيانات نفسها متاحة في الجدول.',
                summary: periodChartHasData ? [
                    {
                        label: showDues ? 'إجمالي المحصّل نقدًا' : 'إجمالي التحصيل',
                        cents: showDues ? totals.collectedCents : totals.totalIncomeCents,
                        tone: 'emerald'
                    },
                    {
                        label: showDues ? 'إجمالي المستحق' : 'إجمالي المصروف',
                        cents: showDues ? totals.expectedCents : totals.expenseCents,
                        tone: showDues ? 'sky' : 'rose'
                    },
                    {
                        label: 'أعلى شهر تحصيلًا',
                        text: periodPeakMonth ? periodPeakMonth.month : '—',
                        note: periodPeakMonth ? fmtMoney(periodPeakMonth.value / 100) : ''
                    },
                    { label: 'عدد الأشهر', text: fmtNum(report.months.length) }
                ] : []
            })}
            ${renderReportNotes([
                report.residentFilter
                    ? `<p>${showDues ? 'المستحق ونسبة التحصيل يخصان الشقة المحددة.' : 'المستحق ونسبة التحصيل لا يظهران عند تصفية الصندوق مع الشقة.'} المصروفات معروضة كاملة لأنها غير مرتبطة بشقة محددة.</p>`
                    : report.cashAccountFilter
                    ? '<p>المستحق ونسبة التحصيل يخصان العمارة كلها لذلك لا يظهران عند تصفية الصندوق، والمصروفات معروضة لهذا الصندوق فقط.</p>'
                    : showDues
                        ? '<p>عمود «المحصّل نقدًا» يحتسب الاشتراكات والتسويات المدفوعة نقدًا فقط؛ رصيد الشقة السابق له عموده، والإيرادات الأخرى في بند مستقل تُضاف إلى الصافي.</p>'
                        : '<p>المستحق ونسبة التحصيل يخصان الاشتراكات الشهرية لذلك لا يظهران عند تصفية غرض آخر. المصروفات معروضة كاملة لأنها غير مرتبطة بأغراض التحصيل.</p>',
                '<p>كل شهر محسوب بسعر الاشتراك السارية فيه وحصيلته من حركات الشهر نفسه، مثل تقرير الملاك الشهري.</p>',
                '<p>نسبة تزيد على 100% تعني تحصيلًا أعلى من مستحق الشهر (مقدمة أو متأخرات مسددة).</p>',
                '<p>توزيع الطرق يغطي كل تحصيلات أشهر الفترة، ومجموعه يساوي إجمالي التحصيل.</p>',
                filterNote, cashFilterNote, residentFilterNote, unpaidNote, flagNote, adjustmentNote, rateNote
            ])}
         </div>`;
}

function getPeriodRangeError(fromMonth, toMonth) {
    const fromKey = monthLabelToKey(fromMonth);
    const toKey = monthLabelToKey(toMonth);
    if (!fromKey || !toKey) return 'الفترة غير صحيحة: اختر شهر البداية والنهاية.';
    if (fromKey > toKey) return 'الفترة غير صحيحة: شهر البداية بعد شهر النهاية.';
    if (getPeriodMonthSpan(fromKey, toKey) > PERIOD_REPORT_MAX_MONTHS) {
        return `أقصى مدة لتقرير الفترة ${PERIOD_REPORT_MAX_MONTHS} شهرًا. اختر فترة أقصر.`;
    }
    return '';
}

/**
 * الحصول على وضع مقارنة الفترة
 * @returns {string}
 */
function getPeriodComparisonMode() {
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('periodReportComparison'));
    return String(select?.value || 'none');
}

/**
 * معالجة تغيير وضع المقارنة
 */
function onPeriodComparisonChange() {
    invalidatePeriodReportPreview();
}

function periodComparisonNoticeHtml(reason) {
    return '<div class="report-note report-note-warning" role="note" data-period-comparison-empty="1">مفيش بيانات للفترة السابقة للمقارنة: ' + esc(reason) + '</div>';
}

/**
 * سطر واحد بيحل محل المقارنة كلها لما الفترة المقارنة مفيش فيها بيانات خالص:
 * البلوكين (الإجماليات والتفصيل) بيقولوا نفس الكلام، ومفيش أصفار مكان بيانات غايبة.
 * @param {string} rangeLabel
 * @returns {string}
 */
function comparisonEmptyNoticeHtml(rangeLabel) {
    return '<div class="report-note report-note-warning" role="note" data-period-comparison-empty="1">'
        + 'مفيش بيانات لـ' + esc(rangeLabel || 'الفترة المقارنة') + ' — مفيش مقارنة.</div>';
}

/**
 * تفصيل المقارنة لتقرير الفترة: صف لكل غرض، والإجمالي بيطابق «إجمالي التحصيل» في بلوك المقارنة.
 * @param {Object} currentReport
 * @param {Object} previousReport
 * @param {Object|null} comparison
 * @returns {Object|null}
 */
function buildPeriodComparisonBreakdown(currentReport, previousReport, comparison) {
    if (typeof buildComparisonBreakdownModel !== 'function') return null;
    const purposeRows = report => (Array.isArray(report.purposes) ? report.purposes : [])
        .map(item => ({ label: item.label, cents: item.cents }));
    return buildComparisonBreakdownModel(
        { rows: purposeRows(currentReport), totalCents: Number(currentReport.totals && currentReport.totals.totalIncomeCents) || 0 },
        { rows: purposeRows(previousReport), totalCents: Number(previousReport.totals && previousReport.totals.totalIncomeCents) || 0 },
        {
            rowLabel: 'الغرض',
            previousRange: comparison ? comparison.previousRange : (previousReport.rangeLabel || ''),
            currentRange: comparison ? comparison.currentRange : (currentReport.rangeLabel || ''),
            lowerIsBetter: false
        }
    );
}

/**
 * بناء مقارنة الفترة مع تفصيلها.
 * @param {Object} currentReport - التقرير الحالي
 * @param {string} purposeFilter
 * @param {string} cashAccountFilter
 * @param {string} residentFilter
 * @returns {{html: string, breakdown: Object|null}}
 */
function buildPeriodComparison(currentReport, purposeFilter, cashAccountFilter, residentFilter) {
    const mode = getPeriodComparisonMode();
    if (!mode || mode === 'none' || typeof getComparisonRange !== 'function') return { html: '', breakdown: null };

    const range = getComparisonRange(currentReport.fromMonth, currentReport.toMonth, mode);
    if (!range || !range.fromMonth || !range.toMonth) return { html: periodComparisonNoticeHtml('تعذر تحديد فترة المقارنة.'), breakdown: null };

    const previousReport = buildPeriodReport(range.fromMonth, range.toMonth, purposeFilter, cashAccountFilter, residentFilter);
    if (!previousReport) return { html: periodComparisonNoticeHtml('الفترة المقابلة (' + displayMonth(range.fromMonth) + ' إلى ' + displayMonth(range.toMonth) + ') غير صالحة.'), breakdown: null };
    const prevTotals = previousReport.totals || {};
    const hasData = ['expectedCents', 'collectedCents', 'expenseCents', 'totalIncomeCents', 'movementCount']
        .some(key => Number(prevTotals[key] || 0) !== 0);
    if (!hasData) return { html: comparisonEmptyNoticeHtml(previousReport.rangeLabel || (displayMonth(range.fromMonth) + ' – ' + displayMonth(range.toMonth))), breakdown: null };

    const comparison = buildComparisonModel(currentReport, previousReport);
    if (!comparison) return { html: periodComparisonNoticeHtml('تعذر بناء المقارنة.'), breakdown: null };
    const breakdown = buildPeriodComparisonBreakdown(currentReport, previousReport, comparison);
    const breakdownHtml = typeof renderComparisonBreakdownHtml === 'function' ? renderComparisonBreakdownHtml(breakdown) : '';
    return { html: renderComparisonHtml(comparison) + breakdownHtml, breakdown };
}

/**
 * بناء وعرض مقارنة الفترة
 * @param {Object} currentReport - التقرير الحالي
 * @param {string} purposeFilter
 * @param {string} cashAccountFilter
 * @param {string} residentFilter
 * @returns {string} - HTML المقارنة
 */
function buildPeriodComparisonHtml(currentReport, purposeFilter, cashAccountFilter, residentFilter) {
    return buildPeriodComparison(currentReport, purposeFilter, cashAccountFilter, residentFilter).html;
}

async function generatePeriodReport() {
    if (!requireManager()) return;
    const { from, to } = getPeriodReportSelection();
    if (!from || !to) {
        // الرسالة لازم تحل مكان التقرير، مش توست بس: ترك التقرير زي ما هو بيسيب
        // ماركر «جارٍ تحديث التقرير…» أو رسالة قديمة مكتوبة على شاشة مافيهاش تقرير.
        clearPeriodReportPreview('اختر شهر البداية والنهاية');
        toast('اختر شهر البداية والنهاية','error');
        return;
    }
    const purposeFilter = getReportPurposeFilter('periodReportPurpose');
    const cashAccountFilter = getReportCashAccountFilter('periodReportCashAccount');
    const residentFilter = getReportResidentFilter('periodReportResident');
    const report = buildPeriodReport(from, to, purposeFilter, cashAccountFilter, residentFilter);
    if (!report) {
        const message = getPeriodRangeError(from, to) || 'الفترة غير صحيحة.';
        clearPeriodReportPreview(message);
        toast(message, 'error');
        return;
    }
    const preview = document.getElementById('periodReportPreview');
    if (!preview) return;
    const comparison = buildPeriodComparison(report, purposeFilter, cashAccountFilter, residentFilter);
    preview.innerHTML = renderPeriodReportHtml(report) + comparison.html;
    periodReportSnapshot = report;
    periodReportSignature = getPeriodReportSignature(from, to, purposeFilter, cashAccountFilter, residentFilter);
    periodReportComparisonBreakdown = comparison.breakdown;
    setPeriodReportActionsEnabled(true);

    // Render chart for period report
    const periodShowDues = report.showDues !== false;
    const periodPrimaryValues = report.months.map(m => periodShowDues ? m.collectedCents : m.totalIncomeCents);
    const periodSecondaryValues = report.months.map(m => periodShowDues ? m.expectedCents : m.expenseCents);
    if (typeof renderLineSeries === 'function' &&
        reportPreviewChartHasData([...periodPrimaryValues, ...periodSecondaryValues])) {
        await renderLineSeries('periodReportChart', report.months.map(m => m.month), [
            {
                label: periodShowDues ? 'المحصّل' : 'التحصيل',
                values: periodPrimaryValues.map(cents => cents / 100),
                color: periodShowDues ? reportPreviewChartColor('emerald') : reportPreviewChartColor('indigo'),
                fill: periodShowDues ? 'rgba(16, 185, 129, 0.1)' : 'rgba(99, 102, 241, 0.1)'
            },
            {
                label: periodShowDues ? 'المستحق' : 'المصروف',
                values: periodSecondaryValues.map(cents => cents / 100),
                color: periodShowDues ? reportPreviewChartColor('indigo') : reportPreviewChartColor('rose'),
                fill: periodShowDues ? 'rgba(99, 102, 241, 0.1)' : 'rgba(244, 63, 94, 0.1)'
            }
        ], { tension: 0.3 });
    }

    if (!canUsePeriodReportRpc()) return;
    const requestToken = (window.__manzilPeriodReportRequestToken = (window.__manzilPeriodReportRequestToken || 0) + 1);
    setPeriodReportActionsEnabled(false);
    fetchPeriodReportFromDatabase(from, to, purposeFilter, cashAccountFilter, residentFilter)
        .then(serverReport => {
            if (window.__manzilPeriodReportRequestToken !== requestToken) return;
            const selected = getPeriodReportSelection();
            if (selected.from !== from || selected.to !== to
                || getReportPurposeFilter('periodReportPurpose') !== purposeFilter
                || getReportCashAccountFilter('periodReportCashAccount') !== cashAccountFilter
                || getReportResidentFilter('periodReportResident') !== residentFilter) return;
            const normalized = normalizeServerPeriodReport(serverReport, report);
            if (!normalized) {
                // Keep the already-rendered local report usable when the RPC payload is incomplete or mismatched.
                setPeriodReportActionsEnabled(true);
                return;
            }
            const serverComparison = buildPeriodComparison(normalized, purposeFilter, cashAccountFilter, residentFilter);
            preview.innerHTML = renderPeriodReportHtml(normalized) + serverComparison.html;
            periodReportSnapshot = normalized;
            periodReportSignature = getPeriodReportSignature(from, to, purposeFilter, cashAccountFilter, residentFilter);
            periodReportComparisonBreakdown = serverComparison.breakdown;
            setPeriodReportActionsEnabled(true);
        })
        .catch(error => {
            if (window.__manzilPeriodReportRequestToken !== requestToken) return;
            console.warn('Period report RPC unavailable; local report retained.', error);
            setPeriodReportActionsEnabled(true);
        });
}

function printPeriodReport() {
    if (!requireManager()) return;
    const report = getSelectedPeriodReportSnapshot();
    if (!report) return;
    const title = document.getElementById('printBuildingTitle');
    const meta = document.getElementById('printBuildingMeta');
    const previousTitle = title ? title.textContent : '';
    const previousMeta = meta ? meta.textContent : '';
    if (title) title.textContent = `تقرير الفترة - ${state.buildingName || 'Manzil'}`;
    if (meta) meta.textContent = `الفترة ${displayMonth(report.rangeLabel)}${report.cashAccountFilter ? ' • الصندوق: ' + report.cashAccountLabel : ''}${report.residentFilter ? ' • الشقة: ' + report.residentLabel : ''} • ${resolveManagerName()} • تم الإنشاء ${reportPrintedAtLabel()}`;
    document.body.classList.remove('print-landlord', 'print-statement');
    document.body.classList.add('print-period');
    const restore = () => {
        document.body.classList.remove('print-period');
        if (title) title.textContent = previousTitle;
        if (meta) meta.textContent = previousMeta;
    };
    window.addEventListener('afterprint', restore, { once: true });
    window.print();
}

function getPeriodReportFileSlug(report) {
    const fromKey = monthLabelToKey(report.fromMonth) || String(Date.now());
    const toKey = monthLabelToKey(report.toMonth) || String(Date.now());
    return `${fromKey.slice(0, 7)}_${toKey.slice(0, 7)}`;
}

function exportPeriodReportCsv() {
    if (!requireManager()) return;
    const report = getSelectedPeriodReportSnapshot();
    if (!report) { reportExportNoPreviewNotice('تقرير الفترة'); return; }
    const totals = report.totals;
    const showDues = report.showDues !== false;
    // نفس القاعدة: العمودين في الـCSV بس لو التقرير عنده العدّادات، وإلا يختفوا بدل ما يطلعوا أصفار.
    const unitCols = report.hasUnitCounts === true;
    const rows = showDues
        ? [['الشهر','المستحق','المحصّل',...(totals.priorBalanceCents > 0 ? ['رصيد سابق مسدد'] : []),'غير المحصّل',...(unitCols ? ['شقق دفعت','شقق جزئي','شقق ما دفعتش'] : []),'نسبة التحصيل %','إيرادات أخرى','المصروف','الصافي']]
        : [['الشهر', report.cashAccountFilter ? 'تحصيل الصندوق' : report.residentFilter ? 'تحصيل الشقة' : 'تحصيل الغرض','عدد الحركات','المصروف','الصافي']];
    report.months.forEach(row => {
        if (showDues) {
            rows.push([row.month, row.expectedCents / 100, row.collectedCents / 100, ...(totals.priorBalanceCents > 0 ? [(row.priorBalanceCents || 0) / 100] : []), row.outstandingCents / 100,
                ...(unitCols ? [row.paidUnits, row.partialUnits, row.unpaidUnits] : []), row.rate ?? '', row.otherIncomeCents / 100, row.expenseCents / 100, row.netCents / 100]);
        } else {
            rows.push([row.month, row.totalIncomeCents / 100, row.movementCount, row.expenseCents / 100, row.netCents / 100]);
        }
    });
    if (showDues) {
        rows.push(['الإجمالي', totals.expectedCents / 100, totals.collectedCents / 100, ...(totals.priorBalanceCents > 0 ? [totals.priorBalanceCents / 100] : []), totals.outstandingCents / 100,
            ...(unitCols ? [totals.paidUnits, totals.partialUnits, totals.unpaidUnits] : []), totals.rate ?? '', totals.otherIncomeCents / 100, totals.expenseCents / 100, totals.netCents / 100]);
    } else {
        rows.push(['الإجمالي', totals.totalIncomeCents / 100, totals.movementCount, totals.expenseCents / 100, totals.netCents / 100]);
        rows.push([]);
        rows.push(['الغرض', report.purposeLabel]);
        if (report.cashAccountFilter) rows.push(['الصندوق', report.cashAccountLabel]);
    }
    if (report.residentFilter) {
        if (showDues) rows.push([]);
        rows.push(['الشقة', report.residentLabel]);
    }
    rows.push([]);
    rows.push(['طريقة التحصيل', 'عدد الحركات', 'المبلغ', 'نسبته من المحصّل %']);
    report.methods.forEach(item => {
        rows.push([item.label, item.count, item.cents / 100, item.share ?? '']);
    });
    const comparisonRows = typeof comparisonBreakdownExportRows === 'function'
        ? comparisonBreakdownExportRows(periodReportComparisonBreakdown)
        : [];
    if (comparisonRows.length) {
        rows.push([]);
        rows.push(['المقارنة بالتفصيل']);
        comparisonRows.forEach(row => rows.push(row));
    }
    const purposeSuffix = report.purposeFilter ? `_${report.purposeFilter}` : '';
    const cashSuffix = report.cashAccountFilter ? `_${report.cashAccountFilter}` : '';
    const residentSlug = reportResidentFileSlug(report.residentFilter);
    const residentSuffix = residentSlug ? `_apt_${residentSlug}` : '';
    downloadCsv(`manzil_period_${getPeriodReportFileSlug(report)}${purposeSuffix}${cashSuffix}${residentSuffix}.csv`, exportRows(rows));
    toast('تم تصدير تقرير الفترة','success');
}

/**
 * تصدير تقرير الفترة إلى Excel مع أوراق متعددة
 */
function exportPeriodReportExcel() {
    if (!requireManager()) return;
    const report = getSelectedPeriodReportSnapshot();
    if (!report) { reportExportNoPreviewNotice('تقرير الفترة'); return; }
    if (typeof exportReportWithDetailExcel !== 'function') return;

    const purposeSuffix = report.purposeFilter ? `_${report.purposeFilter}` : '';
    const cashSuffix = report.cashAccountFilter ? `_${report.cashAccountFilter}` : '';
    const residentSlug = reportResidentFileSlug(report.residentFilter);
    const residentSuffix = residentSlug ? `_apt_${residentSlug}` : '';
    const filename = `manzil_period_${getPeriodReportFileSlug(report)}${purposeSuffix}${cashSuffix}${residentSuffix}`;

    const { summary, details } = periodReportToExcelRows(report);
    appendComparisonBreakdownRows(details, periodReportComparisonBreakdown);
    exportReportWithDetailExcel(filename, `تقرير الفترة - ${state.buildingName || 'Manzil'}`, summary, details, {
        'الفترة': report.rangeLabel,
        'الغرض': report.purposeLabel,
        'الصندوق': report.cashAccountLabel,
        'الشقة': report.residentLabel,
        'تاريخ الإنشاء': new Date(report.generatedAt || Date.now())
    });
}

async function exportPeriodReportPdf() {
    if (!requireManager()) return;
    const report = getSelectedPeriodReportSnapshot();
    if (!report) { reportExportNoPreviewNotice('تقرير الفترة'); return; }
    const purposeSuffix = report.purposeFilter ? `_${report.purposeFilter}` : '';
    const cashSuffix = report.cashAccountFilter ? `_${report.cashAccountFilter}` : '';
    const residentSlug = reportResidentFileSlug(report.residentFilter);
    const residentSuffix = residentSlug ? `_apt_${residentSlug}` : '';
    await downloadStatementPdf(
        renderPeriodReportPdfHtml(report),
        `manzil_period_${getPeriodReportFileSlug(report)}${purposeSuffix}${cashSuffix}${residentSuffix}.pdf`,
        'periodReportPdfBtn',
        'تم إنشاء تقرير الفترة PDF.',
        'Period report PDF export failed:',
        () => !!periodReportSnapshot
    );
}

function getExpensesReportSelection() {
    const fromSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('expensesReportFrom'));
    const toSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('expensesReportTo'));
    return {
        from: String(fromSelect?.value || ''),
        to: String(toSelect?.value || '')
    };
}

function getExpensesReportFilters() {
    const read = id => String(/** @type {HTMLInputElement | null} */ (document.getElementById(id))?.value || '').trim();
    const number = value => {
        const parsed = Number(String(value || '').replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit))).replace(/,/g, ''));
        return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
    };
    return {
        search: read('expensesReportSearch'),
        min: number(read('expensesReportMin')),
        max: number(read('expensesReportMax'))
    };
}

function getExpensesReportCategoryFilter() {
    const select = typeof document !== 'undefined'
        ? /** @type {HTMLSelectElement | null} */ (document.getElementById('expensesReportCategory'))
        : null;
    return String(select?.value || '').trim();
}

function buildExpensesReport(fromMonth, toMonth, cashAccountFilter = '', categoryFilter = '', extra = {}) {
    const cacheKey = `expenses:${fromMonth}:${toMonth}:${cashAccountFilter}:${categoryFilter}:${extra.search || ''}:${extra.min || ''}:${extra.max || ''}`;
    return getCachedReportModel(cacheKey, () => _buildExpensesReport(fromMonth, toMonth, cashAccountFilter, categoryFilter, extra), () => true);
}

function _buildExpensesReport(fromMonth, toMonth, cashAccountFilter = '', categoryFilter = '', extra = {}) {
    const keys = buildPeriodMonthKeys(fromMonth, toMonth);
    if (!keys) return null;
    const normalizedCashAccount = normalizeReportCashAccountFilter(cashAccountFilter);
    const normalizedCategory = String(categoryFilter || '').trim();
    const rangeLabels = new Set(keys.map(key => getStatementMonthLabel(key)));
    const search = String(extra.search || '').trim().toLowerCase();
    const minCents = Number(extra.min) > 0 ? Math.round(Number(extra.min) * 100) : 0;
    const maxCents = Number(extra.max) > 0 ? Math.round(Number(extra.max) * 100) : 0;
    const expenses = (state.expenses || []).filter(expense =>
        rangeLabels.has(expense.month) &&
        reportCashAccountMatches(expense, normalizedCashAccount) &&
        (!normalizedCategory || getExpenseCategoryValue(expense) === normalizedCategory) &&
        (!search || `${expense.title || ''} ${expense.notes || ''} ${getExpenseCategoryValue(expense)}`.toLowerCase().includes(search)) &&
        (!minCents || toCents(expense.amount) >= minCents) &&
        (!maxCents || toCents(expense.amount) <= maxCents));
    const categoryTotals = new Map();
    const fundTotals = new Map();
    expenses.forEach(expense => {
        const category = getExpenseCategoryValue(expense);
        const categoryBucket = categoryTotals.get(category) || { label: category, count: 0, cents: 0 };
        categoryBucket.count += 1;
        categoryBucket.cents += toCents(expense.amount);
        categoryTotals.set(category, categoryBucket);
        const fundCode = String(expense.cashAccountCode || '').trim() || 'main';
        const fundBucket = fundTotals.get(fundCode) || { code: fundCode, label: reportCashAccountLabel(fundCode), count: 0, cents: 0 };
        fundBucket.count += 1;
        fundBucket.cents += toCents(expense.amount);
        fundTotals.set(fundCode, fundBucket);
    });
    const months = keys.map(key => {
        const month = getStatementMonthLabel(key);
        const monthExpenses = expenses.filter(expense => expense.month === month);
        return {
            key,
            month,
            count: monthExpenses.length,
            expenseCents: monthExpenses.reduce((sum, expense) => sum + toCents(expense.amount), 0),
            share: /** @type {number|null} */ (null)
        };
    });
    const expenseCents = expenses.reduce((sum, expense) => sum + toCents(expense.amount), 0);
    // نِسَب الشهور بتتحسب مرة واحدة هنا عشان الشاشة والـPDF يقرأوا نفس الرقم ويجمعوا ١٠٠.
    const monthShares = getIntegerShares(months.map(row => row.expenseCents), expenseCents);
    months.forEach((row, index) => { row.share = monthShares[index]; });
    const totals = {
        expenseCents,
        count: expenses.length,
        monthCount: months.filter(row => row.count > 0).length,
        averageCents: months.length ? Math.round(expenseCents / months.length) : 0
    };
    const categories = withIntegerShares(Array.from(categoryTotals.values()).sort((a, b) => b.cents - a.cents), expenseCents);
    // مصفوفة التصنيف × الشهر: نفس حركات التقرير (نفس صندوق الفلتر) بس مقسومة على الشهر والتصنيف مع بعض.
    const categoryMonthLabels = categories.map(item => item.label);
    const categoryMonthRows = months.map(row => {
        const monthExpenses = expenses.filter(expense => expense.month === row.month);
        const byCategory = {};
        categoryMonthLabels.forEach(label => { byCategory[label] = 0; });
        monthExpenses.forEach(expense => {
            const label = getExpenseCategoryValue(expense);
            byCategory[label] = (byCategory[label] || 0) + toCents(expense.amount);
        });
        return { month: row.month, byCategory, totalCents: row.expenseCents };
    });
    const funds = withIntegerShares(Array.from(fundTotals.values()).sort((a, b) => b.cents - a.cents), expenseCents);
    const list = expenses.slice().sort((a, b) =>
        String(monthLabelToKey(b.month) || '').localeCompare(String(monthLabelToKey(a.month) || '')) ||
        toCents(b.amount) - toCents(a.amount));
    return {
        fromMonth,
        toMonth,
        months,
        totals,
        categories,
        categoryMonth: { labels: categoryMonthLabels, rows: categoryMonthRows },
        funds,
        list,
        cashAccountFilter: normalizedCashAccount,
        cashAccountLabel: reportCashAccountFilterLabel(normalizedCashAccount),
        categoryFilter: normalizedCategory,
        categoryLabel: normalizedCategory || 'كل التصنيفات',
        search,
        minCents,
        maxCents,
        rangeLabel: `${fromMonth} – ${toMonth}`,
        generatedAt: new Date().toISOString()
    };
}

function onExpensesReportRangeChange() {
    invalidateExpensesReportPreview();
}

function getSelectedExpensesReportSnapshot() {
    if (!expensesReportSnapshot) {
        toast('اعرض معاينة تقرير المصروفات أولًا','error');
        return null;
    }
    const selected = getExpensesReportSelection();
    if ((selected.from && selected.from !== expensesReportSnapshot.fromMonth) ||
        (selected.to && selected.to !== expensesReportSnapshot.toMonth)) {
        toast('اعرض معاينة الفترة المحددة أولًا','error');
        return null;
    }
    if (getReportCashAccountFilter('expensesReportCashAccount') !== (expensesReportSnapshot.cashAccountFilter || '')) {
        toast('اعرض معاينة الصندوق المحدد أولًا','error');
        return null;
    }
    if (getExpensesReportCategoryFilter() !== (expensesReportSnapshot.categoryFilter || '')) {
        toast('اعرض معاينة التصنيف المحدد أولًا','error');
        return null;
    }
    const extraFilters = getExpensesReportFilters();
    if (getExpensesReportSignature(selected.from, selected.to, expensesReportSnapshot.cashAccountFilter, expensesReportSnapshot.categoryFilter, extraFilters) !== expensesReportSignature) {
        toast('اعرض معاينة نفس الفلاتر أولًا','error');
        return null;
    }
    return expensesReportSnapshot;
}

function renderExpensesReportHtml(report) {
    const totals = report.totals;
    // التقرير كله مصروفات، فلو كل خانة حمرا اللون بيفقد معناه: الأحمر لسطر الإجمالي بس،
    // والتفاصيل بلون النص العادي.
    const money = cents => fmtMoney(cents / 100);
    const total = cents => '<span class="sheet-negative">' + fmtMoney(cents / 100) + '</span>';
    const shareRows = items => items.map(item => [
        esc(item.label), fmtNum(item.count),
        item.share === null ? '—' : fmtNum(item.share) + '٪', money(item.cents)
    ]);
    const detailRows = report.list.map(expense => [
        esc(expense.date ? formatDate(expense.date) : '—'), esc(expense.title), esc(displayMonth(expense.month)),
        esc(getExpenseCategoryValue(expense)), esc(reportCashAccountLabel(expense.cashAccountCode)),
        money(toCents(expense.amount)), esc(expense.notes || '—')
    ]);
    const monthRows = report.months.map(row => [
        esc(displayMonth(row.month)), fmtNum(row.count), money(row.expenseCents),
        row.share === null || row.share === undefined ? '—' : fmtNum(row.share) + '٪'
    ]);
    const expensesChartHasData = reportPreviewChartHasData(report.categories.map(item => item.cents));
    const topExpenseCategory = report.categories[0] || null;
    const fundNote = report.cashAccountFilter
        ? `<p>المصروفات معروضة لصندوق «${esc(report.cashAccountLabel)}» فقط.</p>`
        : '';
    const categoryNote = report.categoryFilter
        ? `<p>المصروفات معروضة لتصنيف «${esc(report.categoryLabel)}» فقط.</p>`
        : '';
    return `
        <div class="report-preview-flow">
            ${renderReportHeader('تقرير المصروفات · ' + (state.buildingName || 'العمارة'), [
                'تقرير المصروفات ' + esc(displayMonth(report.rangeLabel)) +
                    (report.cashAccountFilter ? ' • الصندوق: ' + esc(report.cashAccountLabel) : '') +
                    (report.categoryFilter ? ' • التصنيف: ' + esc(report.categoryLabel) : ''),
                'تم الإنشاء ' + esc(reportPrintedAtLabel())
            ], { basisId: 'expenses' })}
            ${renderReportStatTiles([
                { label: 'إجمالي المصروف', cents: totals.expenseCents, tone: 'rose' },
                { label: 'عدد الحركات', text: fmtNum(totals.count) },
                { label: 'متوسط الشهر', cents: totals.averageCents },
                { label: 'أشهر فيها مصروف', text: fmtNum(totals.monthCount) }
            ], true)}
            ${renderSheetBlock('المصروف حسب التصنيف', ['التصنيف', 'الحركات', 'النسبة', 'المبلغ'], shareRows(report.categories), {
                empty: 'لا توجد مصروفات مطابقة.', numeric: [1, 2, 3],
                foot: ['الإجمالي', fmtNum(totals.count), totals.expenseCents > 0 ? fmtNum(100) + '٪' : '—', total(totals.expenseCents)]
            })}
            ${renderSheetBlock('المصروف حسب الصندوق', ['الصندوق', 'الحركات', 'النسبة', 'المبلغ'], shareRows(report.funds), {
                empty: 'لا توجد مصروفات مطابقة.', numeric: [1, 2, 3],
                foot: ['الإجمالي', fmtNum(totals.count), totals.expenseCents > 0 ? fmtNum(100) + '٪' : '—', total(totals.expenseCents)]
            })}
            ${renderSheetBlock('المصروف حسب التصنيف شهرًا بشهر',
                ['الشهر', ...report.categoryMonth.labels.map(label => esc(label)), 'إجمالي الشهر'],
                report.categoryMonth.rows.map(row => [
                    esc(displayMonth(row.month)),
                    ...report.categoryMonth.labels.map(label => money(row.byCategory[label] || 0)),
                    total(row.totalCents)
                ]), {
                    empty: 'لا توجد مصروفات مطابقة.',
                    numeric: report.categoryMonth.labels.map((label, index) => index + 1).concat([report.categoryMonth.labels.length + 1]),
                    tableClass: 'statement-table',
                    foot: ['الإجمالي', ...report.categoryMonth.labels.map(label => {
                        const item = report.categories.find(category => category.label === label);
                        return total(item ? item.cents : 0);
                    }), total(totals.expenseCents)]
                })}
            ${renderSheetBlock('المصروف شهرًا بشهر', ['الشهر', 'الحركات', 'المصروف', 'نسبته من الفترة'], monthRows, {
                empty: 'لا توجد مصروفات مطابقة.', numeric: [1, 2, 3], tableClass: 'statement-table',
                foot: ['الإجمالي', fmtNum(totals.count), total(totals.expenseCents), totals.expenseCents > 0 ? fmtNum(100) + '٪' : '—']
            })}
            ${renderSheetBlock('تفاصيل المصروفات', ['التاريخ', 'المصروف', 'الشهر', 'التصنيف', 'الصندوق', 'المبلغ', 'ملاحظات'], detailRows, {
                empty: 'لا توجد مصروفات مطابقة.', numeric: [5],
                foot: ['الإجمالي', '', '', '', fmtNum(totals.count) + ' حركة', total(totals.expenseCents), '']
            })}
            ${renderChartFold('expensesReportChart', 'التصور البياني - المصروف حسب التصنيف', {
                hasData: expensesChartHasData,
                empty: 'لا توجد مصروفات مطابقة لعرض التوزيع.',
                ariaLabel: 'مخطط دائري لتوزيع المصروفات حسب التصنيف؛ البيانات نفسها متاحة في الجدول.',
                summary: expensesChartHasData ? [
                    { label: 'إجمالي المصروف', cents: totals.expenseCents, tone: 'rose' },
                    { label: 'عدد التصنيفات', text: fmtNum(report.categories.length) },
                    {
                        label: 'أعلى تصنيف',
                        text: topExpenseCategory.label,
                        note: fmtMoney(topExpenseCategory.cents / 100)
                    },
                    { label: 'أشهر فيها مصروف', text: fmtNum(totals.monthCount) }
                ] : []
            })}
            ${renderReportNotes([
                '<p>تقرير للقراءة فقط ولا يعدل أي بيانات. المصروفات محسوبة على شهر استحقاقها المسجل.</p>',
                fundNote,
                categoryNote
            ])}
        </div>`;
}

const EXPENSES_COMPARISON_METRICS = [
    { key: 'expenseCents', label: 'إجمالي المصروفات', lowerIsBetter: true },
    { key: 'averageCents', label: 'متوسط المصروف الشهري', lowerIsBetter: true },
    { key: 'count', label: 'عدد الحركات', lowerIsBetter: false },
    { key: 'monthCount', label: 'شهور بها مصروفات', lowerIsBetter: false }
];

function getExpensesComparisonMode() {
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('expensesReportComparison'));
    return String(select?.value || 'none');
}

function onExpensesComparisonChange() {
    invalidateExpensesReportPreview();
}

/**
 * مقارنة تقرير المصروفات بفترة سابقة مع تفصيلها، على نفس منطق مقارنة تقرير الفترة.
 * @param {Object} currentReport
 * @param {string} cashAccountFilter
 * @param {string} categoryFilter
 * @returns {{html: string, breakdown: Object|null}}
 */
function buildExpensesComparison(currentReport, cashAccountFilter, categoryFilter, extraFilters = {}) {
    const mode = getExpensesComparisonMode();
    if (!mode || mode === 'none' || typeof getComparisonRange !== 'function' || typeof buildReportComparisonHtml !== 'function') {
        return { html: '', breakdown: null };
    }
    const range = getComparisonRange(currentReport.fromMonth, currentReport.toMonth, mode);
    if (!range || !range.fromMonth || !range.toMonth) return { html: '', breakdown: null };
    const previousReport = buildExpensesReport(range.fromMonth, range.toMonth, cashAccountFilter, categoryFilter, extraFilters);
    if (!previousReport) return { html: '', breakdown: null };
    // الفترة المقارنة لو مفيش فيها مصروفات خالص: المقارنة كلها (الإجماليات والتفصيل) تتحول لسطر واحد بدل أصفار.
    const previousTotals = previousReport.totals || {};
    const hasPreviousData = (Number(previousTotals.expenseCents) || 0) !== 0
        || (Array.isArray(previousReport.categories) && previousReport.categories.length > 0);
    if (!hasPreviousData) {
        return { html: comparisonEmptyNoticeHtml(previousReport.rangeLabel), breakdown: null };
    }
    const html = buildReportComparisonHtml(currentReport, previousReport, EXPENSES_COMPARISON_METRICS);
    const breakdown = typeof buildComparisonBreakdownModel === 'function'
        ? buildComparisonBreakdownModel(
            { rows: currentReport.categories, totalCents: Number(currentReport.totals && currentReport.totals.expenseCents) || 0 },
            { rows: previousReport.categories, totalCents: Number(previousTotals.expenseCents) || 0 },
            {
                rowLabel: 'التصنيف',
                previousRange: previousReport.rangeLabel || '',
                currentRange: currentReport.rangeLabel || '',
                lowerIsBetter: true
            }
        )
        : null;
    const breakdownHtml = breakdown && typeof renderComparisonBreakdownHtml === 'function'
        ? renderComparisonBreakdownHtml(breakdown)
        : '';
    return { html: html + breakdownHtml, breakdown };
}

function buildExpensesComparisonHtml(currentReport, cashAccountFilter, categoryFilter) {
    return buildExpensesComparison(currentReport, cashAccountFilter, categoryFilter).html;
}

async function generateExpensesReport() {
    if (!requireManager()) return;
    const { from, to } = getExpensesReportSelection();
    if (!from || !to) { toast('اختر شهر البداية والنهاية','error'); return; }
    const cashAccountFilter = getReportCashAccountFilter('expensesReportCashAccount');
    const categoryFilter = getExpensesReportCategoryFilter();
    const extraFilters = getExpensesReportFilters();
    const report = buildExpensesReport(from, to, cashAccountFilter, categoryFilter, extraFilters);
    if (!report) {
        const message = getPeriodRangeError(from, to) || 'الفترة غير صحيحة.';
        clearExpensesReportPreview(message);
        toast(message, 'error');
        return;
    }
    const preview = document.getElementById('expensesReportPreview');
    if (!preview) return;
    const expensesComparison = buildExpensesComparison(report, cashAccountFilter, categoryFilter, extraFilters);
    preview.innerHTML = renderExpensesReportHtml(report) + expensesComparison.html;
    expensesReportSnapshot = report;
    expensesReportComparisonBreakdown = expensesComparison.breakdown;
    expensesReportSignature = getExpensesReportSignature(from, to, cashAccountFilter, categoryFilter, extraFilters);
    setExpensesReportActionsEnabled(true);

    // Render chart for expenses report (lazy-loaded Chart.js)
    if (typeof renderDoughnutValues === 'function' && reportPreviewChartHasData(report.categories.map(c => c.cents))) {
        await renderDoughnutValues(
            'expensesReportChart',
            report.categories.map(c => c.label),
            report.categories.map(c => c.cents / 100),
            reportPreviewChartPalette(report.categories.length),
            { cutout: '55%' }
        );
    }
}

function printExpensesReport() {
    if (!requireManager()) return;
    const report = getSelectedExpensesReportSnapshot();
    if (!report) return;
    const title = document.getElementById('printBuildingTitle');
    const meta = document.getElementById('printBuildingMeta');
    const previousTitle = title ? title.textContent : '';
    const previousMeta = meta ? meta.textContent : '';
    if (title) title.textContent = `تقرير المصروفات - ${state.buildingName || 'Manzil'}`;
    if (meta) meta.textContent = `الفترة ${displayMonth(report.rangeLabel)}${report.cashAccountFilter ? ' • الصندوق: ' + report.cashAccountLabel : ''}${report.categoryFilter ? ' • التصنيف: ' + report.categoryLabel : ''} • ${resolveManagerName()} • تم الإنشاء ${reportPrintedAtLabel()}`;
    document.body.classList.remove('print-landlord', 'print-statement', 'print-period');
    document.body.classList.add('print-expenses');
    const restore = () => {
        document.body.classList.remove('print-expenses');
        if (title) title.textContent = previousTitle;
        if (meta) meta.textContent = previousMeta;
    };
    window.addEventListener('afterprint', restore, { once: true });
    window.print();
}

function exportExpensesReportCsv() {
    if (!requireManager()) return;
    const report = getSelectedExpensesReportSnapshot();
    if (!report) { reportExportNoPreviewNotice('تقرير المصروفات'); return; }
    const rows = [
        ['الفترة', report.rangeLabel, 'الصندوق', report.cashAccountLabel, 'التصنيف', report.categoryLabel],
        ['التاريخ', 'الشهر', 'البيان', 'التصنيف', 'الصندوق', 'المبلغ', 'ملاحظات']
    ];
    report.list.forEach(expense => rows.push([
        String(expense.date || '').slice(0, 10),
        expense.month,
        expense.title,
        getExpenseCategoryValue(expense),
        reportCashAccountLabel(expense.cashAccountCode),
        toCents(expense.amount) / 100,
        expense.notes || ''
    ]));
    rows.push(['الإجمالي', '', '', '', '', report.totals.expenseCents / 100, '']);
    const matrixLabels = (report.categoryMonth && report.categoryMonth.labels) || [];
    if (matrixLabels.length) {
        rows.push([]);
        rows.push(['المصروف حسب التصنيف شهرًا بشهر']);
        rows.push(['الشهر', ...matrixLabels, 'إجمالي الشهر']);
        report.categoryMonth.rows.forEach(row => rows.push([
            row.month,
            ...matrixLabels.map(label => (row.byCategory[label] || 0) / 100),
            row.totalCents / 100
        ]));
        rows.push(['الإجمالي', ...matrixLabels.map(label => {
            const item = report.categories.find(category => category.label === label);
            return (item ? item.cents : 0) / 100;
        }), report.totals.expenseCents / 100]);
    }
    const expensesComparisonRows = typeof comparisonBreakdownExportRows === 'function'
        ? comparisonBreakdownExportRows(expensesReportComparisonBreakdown)
        : [];
    if (expensesComparisonRows.length) {
        rows.push([]);
        rows.push(['المقارنة بالتفصيل']);
        expensesComparisonRows.forEach(row => rows.push(row));
    }
    const cashSuffix = report.cashAccountFilter ? `_${report.cashAccountFilter}` : '';
    const categorySuffix = report.categoryFilter ? `_${report.categoryFilter.replace(/\s+/g, '-')}` : '';
    downloadCsv(`manzil_expenses_${getPeriodReportFileSlug(report)}${cashSuffix}${categorySuffix}.csv`, exportRows(rows));
    toast('تم تصدير تقرير المصروفات','success');
}

/**
 * تصدير تقرير المصروفات إلى Excel مع أوراق متعددة
 */
function exportExpensesReportExcel() {
    if (!requireManager()) return;
    const report = getSelectedExpensesReportSnapshot();
    if (!report) { reportExportNoPreviewNotice('تقرير المصروفات'); return; }
    if (typeof exportReportWithDetailExcel !== 'function') return;

    const cashSuffix = report.cashAccountFilter ? `_${report.cashAccountFilter}` : '';
    const categorySuffix = report.categoryFilter ? `_${report.categoryFilter.replace(/\s+/g, '-')}` : '';
    const filename = `manzil_expenses_${getPeriodReportFileSlug(report)}${cashSuffix}${categorySuffix}`;

    const { summary, details } = expensesReportToExcelRows(report);
    appendComparisonBreakdownRows(details, expensesReportComparisonBreakdown);
    exportReportWithDetailExcel(filename, `تقرير المصروفات - ${state.buildingName || 'Manzil'}`, summary, details, {
        'الفترة': report.rangeLabel,
        'الصندوق': report.cashAccountLabel,
        'التصنيف': report.categoryLabel,
        'تاريخ الإنشاء': new Date(report.generatedAt || Date.now())
    });
}

async function exportExpensesReportPdf() {
    if (!requireManager()) return;
    const report = getSelectedExpensesReportSnapshot();
    if (!report) { reportExportNoPreviewNotice('تقرير المصروفات'); return; }
    const cashSuffix = report.cashAccountFilter ? `_${report.cashAccountFilter}` : '';
    const categorySuffix = report.categoryFilter ? `_${report.categoryFilter.replace(/\s+/g, '-')}` : '';
    await downloadStatementPdf(
        renderExpensesReportPdfHtml(report),
        `manzil_expenses_${getPeriodReportFileSlug(report)}${cashSuffix}${categorySuffix}.pdf`,
        'expensesReportPdfBtn',
        'تم إنشاء تقرير المصروفات PDF.',
        'Expenses report PDF export failed:',
        () => !!expensesReportSnapshot
    );
}

// ===== تقرير التحصيل =====
// سطر لكل حركة دخل الخزنة في الفترة، بفلاتر الشقة والغرض والصندوق وطريقة الدفع.
// الأساس الافتراضي شهر الاستحقاق (زي تقرير الخزنة الرئيسي)، ويوم الدفع الفعلي مفتاح تاني
// بيعلن نفسه على وش التقرير ومايتجمعش مع الأول.

function getCollectionsReportSelection() {
    const fromSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('collectionsFrom'));
    const toSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('collectionsTo'));
    return { from: String(fromSelect?.value || ''), to: String(toSelect?.value || '') };
}

function getCollectionsReportFilters() {
    return {
        resident: typeof normalizeReportResidentFilter === 'function'
            ? normalizeReportResidentFilter(String(/** @type {HTMLSelectElement | null} */ (document.getElementById('collectionsResident'))?.value || ''))
            : '',
        purpose: typeof getReportPurposeFilter === 'function' ? getReportPurposeFilter('collectionsPurpose') : '',
        cashAccount: getReportCashAccountFilter('collectionsCashAccount'),
        paymentMethod: typeof getReportPaymentMethodFilter === 'function' ? getReportPaymentMethodFilter('collectionsPaymentMethod') : '',
        basis: typeof normalizeCollectionsBasis === 'function'
            ? normalizeCollectionsBasis(String(/** @type {HTMLSelectElement | null} */ (document.getElementById('collectionsBasis'))?.value || ''))
            : 'due-month',
        search: typeof getCollectionsSearchValue === 'function' ? getCollectionsSearchValue() : ''
    };
}

function collectionsDateLabel(value) {
    if (!value) return '—';
    const label = typeof formatDate === 'function' ? formatDate(value) : '';
    return label || '—';
}

/** مفتاح شهر الحركة من تاريخ الدفع (ISO): أول ٧ حروف «YYYY-MM» بلا أي تحويل توقيت. */
function collectionsDateMonth(value) {
    const text = String(value || '').trim();
    return /^\d{4}-\d{2}/.test(text) ? text.slice(0, 7) : '';
}

function collectionsReceiptNo(payment) {
    if (typeof receiptNumberFor !== 'function') return null;
    try { return receiptNumberFor(payment?.id) || null; } catch (_) { return null; }
}

function collectionsSearchMatches(payment, resident, receiptNo, needle) {
    if (!needle) return true;
    const haystack = [
        payment?.notes || '',
        resident?.name || '',
        resident?.apartmentNumber || '',
        receiptNo ? String(receiptNo) : '',
        String(payment?.amount ?? ''),
        collectionsDateLabel(payment?.date)
    ].join(' ').toLowerCase();
    return haystack.includes(needle);
}

function buildCollectionsReport(fromMonth, toMonth, filters) {
    const f = filters || {};
    const cacheKey = ['collections', fromMonth, toMonth, f.resident || '', f.purpose || '', f.cashAccount || '',
        f.paymentMethod || '', typeof normalizeCollectionsBasis === 'function' ? normalizeCollectionsBasis(f.basis) : 'due-month', f.search || ''].join('|');
    return getCachedReportModel(cacheKey, () => _buildCollectionsReport(fromMonth, toMonth, f), () => true);
}

function _buildCollectionsReport(fromMonth, toMonth, filters) {
    const keys = buildPeriodMonthKeys(fromMonth, toMonth);
    if (!keys) return null;
    const basis = typeof normalizeCollectionsBasis === 'function' ? normalizeCollectionsBasis(filters.basis) : 'due-month';
    const monthLabels = new Set(keys.map(key => getStatementMonthLabel(key)));
    const monthKeyPrefixes = new Set(keys.map(key => String(key).slice(0, 7)));
    const normalizedCashAccount = normalizeReportCashAccountFilter(filters.cashAccount || '');
    const normalizedResident = filters.resident || '';
    const normalizedPurpose = filters.purpose || '';
    const normalizedMethod = filters.paymentMethod || '';
    const needle = String(filters.search || '').trim().toLowerCase();
    const residents = typeof buildResidentIndex === 'function' ? buildResidentIndex() : new Map();
    const residentOf = payment => residents.get(String(payment?.residentId || '')) || null;

    let income = (state.income || []).filter(payment => {
        if (basis === 'paid-date') {
            const monthKey = collectionsDateMonth(payment?.date);
            return monthKey ? monthKeyPrefixes.has(monthKey) : monthLabels.has(payment?.month);
        }
        return monthLabels.has(payment?.month);
    });
    income = filterReportIncome(income, normalizedPurpose, normalizedCashAccount, normalizedMethod, normalizedResident);
    if (needle) {
        income = income.filter(payment => collectionsSearchMatches(payment, residentOf(payment), collectionsReceiptNo(payment), needle));
    }

    const rows = income.map(payment => {
        const resident = residentOf(payment);
        const receiptNo = collectionsReceiptNo(payment);
        return {
            id: String(payment.id || ''),
            date: payment.date || '',
            dateLabel: collectionsDateLabel(payment.date),
            monthKey: collectionsDateMonth(payment.date),
            receiptNo,
            receiptLabel: receiptNo ? String(receiptNo) : '—',
            apartment: String(resident?.apartmentNumber || '').trim(),
            residentName: String(resident?.name || '').trim() || '—',
            residentId: String(payment.residentId || ''),
            month: String(payment.month || ''),
            purposeCode: String(payment.purposeCode || '').trim() || 'subscription',
            purposeLabel: reportPurposeLabel(payment.purposeCode),
            fundLabel: reportCashAccountLabel(payment.cashAccountCode),
            methodLabel: payment.paymentMethod ? reportPaymentMethodLabel(payment.paymentMethod) : 'غير محدد',
            amountCents: toCents(payment.amount),
            notes: String(payment.notes || '').trim()
        };
    });

    const totalCents = rows.reduce((sum, row) => sum + row.amountCents, 0);
    const residentsCount = new Set(rows.map(row => row.residentId).filter(Boolean)).size;
    const group = (list, labelOf) => {
        const buckets = new Map();
        list.forEach(row => {
            const label = labelOf(row);
            const bucket = buckets.get(label) || { label, count: 0, cents: 0 };
            bucket.count += 1;
            bucket.cents += row.amountCents;
            buckets.set(label, bucket);
        });
        return typeof withIntegerShares === 'function'
            ? withIntegerShares(Array.from(buckets.values()).sort((a, b) => b.cents - a.cents), totalCents)
            : Array.from(buckets.values());
    };

    const monthRows = keys.map(key => {
        const label = getStatementMonthLabel(key);
        const prefix = String(key).slice(0, 7);
        const monthRowsForPeriod = rows.filter(row => (basis === 'paid-date' ? row.monthKey === prefix : row.month === label));
        return {
            month: label,
            count: monthRowsForPeriod.length,
            cents: monthRowsForPeriod.reduce((sum, row) => sum + row.amountCents, 0),
            share: null
        };
    });
    if (typeof getIntegerShares === 'function') {
        const shares = getIntegerShares(monthRows.map(row => row.cents), totalCents);
        monthRows.forEach((row, index) => { row.share = shares[index]; });
    }

    const residentRows = group(rows, row => (row.apartment ? `شقة ${row.apartment} · ${row.residentName}` : row.residentName))
        .map(item => ({ ...item }));

    const sorted = rows.slice().sort((a, b) => {
        const aTime = Date.parse(a.date) || 0;
        const bTime = Date.parse(b.date) || 0;
        if (bTime !== aTime) return bTime - aTime;
        return String(a.apartment || '').localeCompare(String(b.apartment || ''), 'ar', { numeric: true });
    });

    return {
        fromMonth,
        toMonth,
        basis,
        basisLabel: typeof collectionsBasisLabel === 'function' ? collectionsBasisLabel(basis) : basis,
        filters: {
            resident: normalizedResident,
            purpose: normalizedPurpose,
            cashAccount: normalizedCashAccount,
            paymentMethod: normalizedMethod,
            basis,
            search: needle
        },
        filtersLabel: {
            resident: reportResidentFilterLabel(normalizedResident),
            purpose: reportPurposeFilterLabel(normalizedPurpose),
            cashAccount: reportCashAccountFilterLabel(normalizedCashAccount),
            paymentMethod: reportPaymentMethodFilterLabel(normalizedMethod),
            search: needle
        },
        totals: {
            totalCents,
            count: rows.length,
            averageCents: rows.length ? Math.round(totalCents / rows.length) : 0,
            residentsCount
        },
        purposes: group(rows, row => row.purposeLabel),
        methods: group(rows, row => row.methodLabel),
        funds: group(rows, row => row.fundLabel),
        months: monthRows,
        residents: residentRows,
        list: sorted,
        rangeLabel: `${fromMonth} – ${toMonth}`,
        generatedAt: new Date().toISOString()
    };
}

function collectionsFiltersLine(report) {
    const parts = [];
    if (report.filters.resident) parts.push('الشقة: ' + report.filtersLabel.resident);
    if (report.filters.purpose) parts.push('الغرض: ' + report.filtersLabel.purpose);
    if (report.filters.cashAccount) parts.push('الصندوق: ' + report.filtersLabel.cashAccount);
    if (report.filters.paymentMethod) parts.push('طريقة الدفع: ' + report.filtersLabel.paymentMethod);
    if (report.filters.search) parts.push('بحث: ' + report.filters.search);
    return parts.join(' • ');
}

/** ترتيب ورقة التحصيل المطبوعة: 'both' = التفصيل سطر لكل إيصال ثم ملخص لكل شقة (اختيار محمد، ٢٩/١٢)،
 *  و'detail' أو 'summary' بديلين جاهزين لو طلب يقلبها بعدين — التغيير من هنا من غير إعادة بناء. */
const COLLECTIONS_PRINT_LAYOUT = 'both';

function collectionsPrintLayout() {
    return ['both', 'detail', 'summary'].includes(COLLECTIONS_PRINT_LAYOUT) ? COLLECTIONS_PRINT_LAYOUT : 'both';
}

function renderCollectionsReportHtml(report) {
    const totals = report.totals;
    const money = cents => fmtMoney(cents / 100);
    const shareRows = items => items.map(item => [
        esc(item.label), fmtNum(item.count),
        item.share === null || item.share === undefined ? '—' : fmtNum(item.share) + '٪',
        money(item.cents)
    ]);
    const detailRows = report.list.map(row => [
        esc(row.dateLabel),
        esc(row.receiptLabel),
        esc(row.apartment ? 'شقة ' + toArabicDigits(row.apartment) : '—'),
        esc(row.residentName),
        esc(displayMonth(row.month)),
        esc(row.purposeLabel),
        esc(row.fundLabel),
        esc(row.methodLabel),
        money(row.amountCents),
        esc(row.notes || '—')
    ]);
    const residentRows = report.residents.map(item => [
        esc(item.label), fmtNum(item.count),
        item.share === null || item.share === undefined ? '—' : fmtNum(item.share) + '٪',
        money(item.cents)
    ]);
    const monthRows = report.months.map(row => [
        esc(displayMonth(row.month)), fmtNum(row.count), money(row.cents),
        row.share === null || row.share === undefined ? '—' : fmtNum(row.share) + '٪'
    ]);
    const filtersLine = collectionsFiltersLine(report);
    const paidDateBasis = report.basis === 'paid-date';
    const chartHasData = reportPreviewChartHasData(report.purposes.map(item => item.cents));
    const topPurpose = report.purposes[0] || null;
    return `
        <div class="report-preview-flow">
            ${renderReportHeader('تقرير التحصيل · ' + (state.buildingName || 'العمارة'), [
                'الفترة ' + esc(displayMonth(report.fromMonth)) + ' – ' + esc(displayMonth(report.toMonth)) +
                    ' • الأساس: ' + esc(report.basisLabel),
                paidDateBasis ? 'الأساس هنا يوم الدفع الفعلي، مش شهر الاستحقاق — رقم مختلف عن تقرير الخزنة الرئيسي عن قصد.' : '',
                filtersLine,
                'تم الإنشاء ' + esc(reportPrintedAtLabel())
            ], paidDateBasis
                ? { question: 'الفترة دي دخل الخزنة كام، ومنين، وبأي طريقة دفع؟' }
                : { basisId: 'collections', question: 'الفترة دي دخل الخزنة كام، ومنين، وبأي طريقة دفع؟' })}
            ${renderReportStatTiles([
                { label: 'إجمالي التحصيل', cents: totals.totalCents, tone: 'emerald' },
                { label: 'عدد الحركات', text: fmtNum(totals.count) },
                { label: 'متوسط الحركة', cents: totals.averageCents },
                // الرقم لوحده (٥) بيتقرأ صفر على الشاشة، فبنكتب الوحدة جنبه.
                { label: 'شقق دفعت', text: fmtNum(totals.residentsCount) + ' شقق' }
            ], true)}
            ${collectionsPrintLayout() !== 'summary' ? renderSheetBlock('تفاصيل التحصيلات',
                ['التاريخ', 'رقم الإيصال', 'الشقة', 'المالك', 'شهر الاستحقاق', 'الغرض', 'الصندوق', 'طريقة الدفع', 'المبلغ', 'ملاحظات'],
                detailRows, {
                    empty: 'لا توجد تحصيلات مطابقة للفلاتر.',
                    numeric: [8],
                    tableClass: 'statement-table',
                    foot: ['الإجمالي', '', '', '', '', '', '', fmtNum(totals.count) + ' حركة', money(totals.totalCents), '']
                }) : ''}
            ${collectionsPrintLayout() !== 'detail' ? renderSheetBlock('ملخص لكل شقة', ['الشقة', 'عدد الحركات', 'النسبة', 'إجمالي التحصيل'], residentRows, {
                empty: 'لا توجد تحصيلات مطابقة.', numeric: [1, 2, 3], tableClass: 'statement-table',
                foot: ['الإجمالي', fmtNum(totals.count), totals.totalCents > 0 ? fmtNum(100) + '٪' : '—', money(totals.totalCents)]
            }) : ''}
            ${renderSheetBlock('التحصيل حسب الغرض', ['الغرض', 'الحركات', 'النسبة', 'المبلغ'], shareRows(report.purposes), {
                empty: 'لا توجد تحصيلات مطابقة.', numeric: [1, 2, 3],
                foot: ['الإجمالي', fmtNum(totals.count), totals.totalCents > 0 ? fmtNum(100) + '٪' : '—', money(totals.totalCents)]
            })}
            ${renderSheetBlock('التحصيل حسب طريقة الدفع', ['طريقة الدفع', 'الحركات', 'النسبة', 'المبلغ'], shareRows(report.methods), {
                empty: 'لا توجد تحصيلات مطابقة.', numeric: [1, 2, 3],
                foot: ['الإجمالي', fmtNum(totals.count), totals.totalCents > 0 ? fmtNum(100) + '٪' : '—', money(totals.totalCents)]
            })}
            ${renderSheetBlock('التحصيل حسب الصندوق', ['الصندوق', 'الحركات', 'النسبة', 'المبلغ'], shareRows(report.funds), {
                empty: 'لا توجد تحصيلات مطابقة.', numeric: [1, 2, 3], collapsed: true,
                foot: ['الإجمالي', fmtNum(totals.count), totals.totalCents > 0 ? fmtNum(100) + '٪' : '—', money(totals.totalCents)]
            })}
            ${renderSheetBlock('التحصيل شهرًا بشهر', ['الشهر', 'الحركات', 'التحصيل', 'نسبته من الفترة'], monthRows, {
                empty: 'لا توجد تحصيلات مطابقة.', numeric: [1, 2, 3], collapsed: true, tableClass: 'statement-table',
                foot: ['الإجمالي', fmtNum(totals.count), money(totals.totalCents), totals.totalCents > 0 ? fmtNum(100) + '٪' : '—']
            })}
            ${renderChartFold('collectionsReportChart', 'التصور البياني - التحصيل حسب الغرض', {
                hasData: chartHasData,
                empty: 'لا توجد تحصيلات مطابقة لعرض التوزيع.',
                ariaLabel: 'مخطط دائري لتوزيع التحصيل حسب الغرض؛ البيانات نفسها متاحة في الجدول.',
                summary: chartHasData ? [
                    { label: 'إجمالي التحصيل', cents: totals.totalCents, tone: 'emerald' },
                    { label: 'عدد الأغراض', text: fmtNum(report.purposes.length) },
                    { label: 'أعلى غرض', text: topPurpose.label, note: fmtMoney(topPurpose.cents / 100) },
                    { label: 'شقق دفعت', text: fmtNum(totals.residentsCount) }
                ] : []
            })}
            ${renderReportNotes([
                '<p>تقرير للقراءة فقط ولا يعدل أي بيانات. كل رقم هنا حركة دخل مسجلة في الخزنة.</p>',
                paidDateBasis
                    ? '<p>الأساس هنا <b>يوم الدفع الفعلي</b>، فالأرقام مش مربوطة بشهر الاستحقاق ومش لازم تساوي تقرير الخزنة الرئيسي — الرقمين مايتجمعوش مع بعض.</p>'
                    : '<p>الأساس هنا <b>شهر الاستحقاق</b> المكتوب على الحركة، فإجمالي التحصيل يساوي دخل «تقرير الخزنة الرئيسي» لنفس الفترة ونفس الفلاتر بالقرش.</p>',
                '<p>الرصيد السابق المحتسب والإعفاءات مش تحصيل نقدي، فمش داخلين في التقرير ده.</p>',
                report.filters.search ? '<p>البحث مطبّق على الملاحظات واسم الشقة ورقم الإيصال والمبلغ والتاريخ.</p>' : ''
            ])}
        </div>`;
}

function applyCollectionsPreset() {
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('collectionsPreset'));
    const mode = String(select?.value || '');
    const months = typeof getBuildingMonthOptions === 'function' ? getBuildingMonthOptions(60) : [];
    const current = typeof getCurrentMonth === 'function' ? getCurrentMonth() : '';
    const currentKey = monthLabelToKey(current) || '';
    if (!months.length || !currentKey) return;
    let fromKey = currentKey;
    if (mode === 'ytd') fromKey = currentKey.slice(0, 4) + '-01-01';
    else if (/^\d+$/.test(mode)) fromKey = shiftStatementMonthKey(currentKey, -((Number(mode) || 1) - 1));
    if (mode === 'custom') {
        onCollectionsRangeChange();
        return;
    }
    const fromLabel = getStatementMonthLabel(fromKey) || current;
    setReportFilterControlValue('collectionsFrom', months.includes(fromLabel) ? fromLabel : months[0]);
    setReportFilterControlValue('collectionsTo', current);
    renderReportFilterSummaries();
    invalidateCollectionsReportPreview();
}

function onCollectionsRangeChange() {
    const preset = /** @type {HTMLSelectElement | null} */ (document.getElementById('collectionsPreset'));
    if (preset) preset.value = 'custom';
    invalidateCollectionsReportPreview();
}

async function generateCollectionsReport() {
    if (!requireManager()) return;
    const { from, to } = getCollectionsReportSelection();
    const filters = getCollectionsReportFilters();
    const report = buildCollectionsReport(from, to, filters);
    if (!report) {
        clearCollectionsReportPreview('اختار فترة صحيحة: «من شهر» لازم تكون قبل «إلى شهر» أو نفسها.');
        return;
    }
    const preview = document.getElementById('collectionsPreview');
    if (preview) preview.innerHTML = renderCollectionsReportHtml(report);
    collectionsReportSnapshot = report;
    collectionsReportSignature = getCollectionsReportSignature(from, to, filters);
    setCollectionsReportActionsEnabled(true);
    renderReportFilterSummaries();
    if (typeof renderDoughnutValues === 'function' && reportPreviewChartHasData(report.purposes.map(item => item.cents))) {
        await renderDoughnutValues(
            'collectionsReportChart',
            report.purposes.map(item => item.label),
            report.purposes.map(item => item.cents / 100),
            reportPreviewChartPalette(report.purposes.length),
            { cutout: '55%' }
        );
    }
}

function getSelectedCollectionsReportSnapshot() {
    if (!collectionsReportSnapshot) {
        reportExportNoPreviewNotice('تقرير التحصيل');
        return null;
    }
    const selected = getCollectionsReportSelection();
    const filters = getCollectionsReportFilters();
    if ((selected.from && selected.from !== collectionsReportSnapshot.fromMonth) ||
        (selected.to && selected.to !== collectionsReportSnapshot.toMonth) ||
        getCollectionsReportSignature(selected.from, selected.to, filters) !== collectionsReportSignature) {
        reportExportNoPreviewNotice('تقرير التحصيل');
        return null;
    }
    return collectionsReportSnapshot;
}

function renderCollectionsReportPdfHtml(report) { return withRawDigits(() => renderCollectionsReportPdfHtmlBody(report)); }

function renderCollectionsReportPdfHtmlBody(report) {
    const totals = report.totals;
    const money = cents => fmtMoney(cents / 100);
    const shareCell = row => statementPdfCell(row.share === null || row.share === undefined ? '—' : fmtNum(row.share) + '٪');
    const groupRows = items => items.length
        ? items.map(item => '<tr>' + statementPdfCell(esc(item.label)) + statementPdfCell(fmtNum(item.count)) + statementPdfCell(money(item.cents), 'color:#047857;font-weight:700') + shareCell(item) + '</tr>').join('')
        : reportPdfEmptyRow(4, 'لا يوجد');
    const detailRows = report.list.length
        ? report.list.map(row => '<tr>'
            + statementPdfCell(esc(reportPdfDate(row.date)))
            + statementPdfCell(esc(row.receiptLabel))
            + statementPdfCell(esc(row.apartment ? 'شقة ' + row.apartment : '—'))
            + statementPdfCell(esc(row.residentName))
            + statementPdfCell(esc(displayMonth(row.month)))
            + statementPdfCell(esc(row.purposeLabel))
            + statementPdfCell(esc(row.methodLabel))
            + statementPdfCell(money(row.amountCents), 'color:#047857;font-weight:700')
            + statementPdfCell(esc(row.notes || '—'))
            + '</tr>').join('')
        : reportPdfEmptyRow(9, 'لا يوجد');
    const residentRows = report.residents.length
        ? report.residents.map(item => '<tr>' + statementPdfCell(esc(item.label)) + statementPdfCell(fmtNum(item.count)) + statementPdfCell(money(item.cents), 'color:#047857;font-weight:700') + shareCell(item) + '</tr>').join('')
        : reportPdfEmptyRow(4, 'لا يوجد');
    const monthRows = report.months.map(row => '<tr>' + statementPdfCell(esc(displayMonth(row.month))) + statementPdfCell(fmtNum(row.count)) + statementPdfCell(money(row.cents), 'color:#047857;font-weight:700') + shareCell(row) + '</tr>').join('');
    const summaryItems = [
        { label: 'إجمالي التحصيل', cents: totals.totalCents, tone: 'emerald' },
        { label: 'عدد الحركات', text: fmtNum(totals.count) },
        { label: 'متوسط الحركة', cents: totals.averageCents },
        { label: 'شقق دفعت', text: fmtNum(totals.residentsCount) + ' شقق' }
    ];
    const filtersLine = collectionsFiltersLine(report);
    const generatedAtLabel = reportPdfDate(report.generatedAt);
    const paidDateBasis = report.basis === 'paid-date';
    return [
        reportPdfDocumentOpen(),
        reportPdfHeader([
            'تقرير التحصيل — ', esc(displayMonth(report.fromMonth)), ' – ', esc(displayMonth(report.toMonth)),
            ' • الأساس: ', esc(report.basisLabel)
        ], [
            'المدير: ', esc(resolveManagerName()),
            ' • تم الإنشاء ', esc(generatedAtLabel),
            filtersLine ? ' • ' + esc(filtersLine) : '',
            paidDateBasis
                ? ' • الأساس: يوم الدفع الفعلي، مش شهر الاستحقاق — رقم مختلف عن تقرير الخزنة الرئيسي عن قصد'
                : ' • ' + esc(reportBasisLine('collections'))
        ]),
        reportPdfSection('الملخص', reportPdfSummaryTable(summaryItems)),
        reportPdfSection('تفاصيل التحصيلات', reportPdfTable(
            ['التاريخ', 'رقم الإيصال', 'الشقة', 'المالك', 'شهر الاستحقاق', 'الغرض', 'طريقة الدفع', 'المبلغ', 'ملاحظات'],
            detailRows,
            ['الإجمالي', '', '', '', '', '', fmtNum(totals.count) + ' حركة', money(totals.totalCents), '']
        )),
        reportPdfSection('ملخص لكل شقة', reportPdfTable(['الشقة', 'عدد الحركات', 'المبلغ', 'النسبة'], residentRows,
            ['الإجمالي', fmtNum(totals.count), money(totals.totalCents), totals.totalCents > 0 ? '100%' : '—'])),
        reportPdfSection('التحصيل حسب الغرض', reportPdfTable(['الغرض', 'الحركات', 'المبلغ', 'النسبة'], groupRows(report.purposes),
            ['الإجمالي', fmtNum(totals.count), money(totals.totalCents), totals.totalCents > 0 ? '100%' : '—'])),
        reportPdfSection('التحصيل حسب طريقة الدفع', reportPdfTable(['طريقة الدفع', 'الحركات', 'المبلغ', 'النسبة'], groupRows(report.methods),
            ['الإجمالي', fmtNum(totals.count), money(totals.totalCents), totals.totalCents > 0 ? '100%' : '—'])),
        reportPdfSection('التحصيل حسب الصندوق', reportPdfTable(['الصندوق', 'الحركات', 'المبلغ', 'النسبة'], groupRows(report.funds),
            ['الإجمالي', fmtNum(totals.count), money(totals.totalCents), totals.totalCents > 0 ? '100%' : '—'])),
        reportPdfSection('التحصيل شهرًا بشهر', reportPdfTable(['الشهر', 'الحركات', 'التحصيل', 'النسبة'], monthRows,
            ['الإجمالي', fmtNum(totals.count), money(totals.totalCents), totals.totalCents > 0 ? '100%' : '—'])),
        '<p style="' + REPORT_PDF_FOOTNOTE_STYLE + '">',
        paidDateBasis
            ? 'الأساس هنا يوم الدفع الفعلي، فالأرقام مش مربوطة بشهر الاستحقاق ومش لازم تساوي تقرير الخزنة الرئيسي.'
            : 'الأساس هنا شهر الاستحقاق، فإجمالي التحصيل يساوي دخل تقرير الخزنة الرئيسي لنفس الفترة ونفس الفلاتر.',
        ' الرصيد السابق المحتسب والإعفاءات مش تحصيل نقدي، فمش داخلين في التقرير. تقرير للقراءة فقط.',
        '</p>',
        reportPdfFooter(generatedAtLabel),
        '</div>'
    ].join('');
}

function printCollectionsReport() {
    if (!requireManager()) return;
    const report = getSelectedCollectionsReportSnapshot();
    if (!report) return;
    const title = document.getElementById('printBuildingTitle');
    const meta = document.getElementById('printBuildingMeta');
    const previousTitle = title ? title.textContent : '';
    const previousMeta = meta ? meta.textContent : '';
    if (title) title.textContent = `تقرير التحصيل - ${state.buildingName || 'Manzil'}`;
    const filtersLine = collectionsFiltersLine(report);
    if (meta) meta.textContent = `الفترة ${displayMonth(report.fromMonth)} – ${displayMonth(report.toMonth)} • الأساس: ${report.basisLabel}${filtersLine ? ' • ' + filtersLine : ''} • ${resolveManagerName()} • تم الإنشاء ${reportPrintedAtLabel()}`;
    document.body.classList.remove('print-landlord', 'print-statement', 'print-period', 'print-expenses', 'print-operating-profit');
    document.body.classList.add('print-collections');
    const restore = () => {
        document.body.classList.remove('print-collections');
        if (title) title.textContent = previousTitle;
        if (meta) meta.textContent = previousMeta;
    };
    window.addEventListener('afterprint', restore, { once: true });
    window.print();
}

function collectionsFileSlug(report) {
    const suffix = [
        report.filters.resident ? 'apt-' + (reportResidentFileSlug(report.filters.resident) || 'x') : '',
        report.filters.purpose || '',
        report.filters.cashAccount || '',
        report.filters.paymentMethod || '',
        report.filters.basis === 'paid-date' ? 'paid-date' : ''
    ].filter(Boolean).join('_');
    return getPeriodReportFileSlug(report) + (suffix ? '_' + suffix : '');
}

function exportCollectionsCsv() {
    if (!requireManager()) return;
    const report = getSelectedCollectionsReportSnapshot();
    if (!report) return;
    const rows = [
        ['الفترة', report.rangeLabel, 'الأساس', report.basisLabel, 'الفلاتر', collectionsFiltersLine(report) || 'كل الحركات'],
        ['التاريخ', 'رقم الإيصال', 'الشقة', 'المالك', 'شهر الاستحقاق', 'الغرض', 'الصندوق', 'طريقة الدفع', 'المبلغ', 'ملاحظات']
    ];
    report.list.forEach(row => rows.push([
        String(row.date || '').slice(0, 10),
        row.receiptNo || '',
        row.apartment,
        row.residentName,
        row.month,
        row.purposeLabel,
        row.fundLabel,
        row.methodLabel,
        row.amountCents / 100,
        row.notes
    ]));
    rows.push(['الإجمالي', '', '', '', '', '', '', String(report.totals.count) + ' حركة', report.totals.totalCents / 100, '']);
    rows.push([]);
    rows.push(['التحصيل حسب الغرض']);
    rows.push(['الغرض', 'الحركات', 'المبلغ', 'النسبة']);
    report.purposes.forEach(item => rows.push([item.label, item.count, item.cents / 100, item.share === null ? '' : item.share + '٪']));
    rows.push([]);
    rows.push(['ملخص لكل شقة']);
    rows.push(['الشقة', 'الحركات', 'المبلغ', 'النسبة']);
    report.residents.forEach(item => rows.push([item.label, item.count, item.cents / 100, item.share === null ? '' : item.share + '٪']));
    downloadCsv(`manzil_collections_${collectionsFileSlug(report)}.csv`, exportRows(rows));
    toast('تم تصدير تقرير التحصيل', 'success');
}

function exportCollectionsExcel() {
    if (!requireManager()) return;
    const report = getSelectedCollectionsReportSnapshot();
    if (!report) return;
    if (typeof exportReportWithDetailExcel !== 'function') return;
    const money = cents => (Math.round(Number(cents) || 0)) / 100;
    const summary = [
        ['البند', 'القيمة'],
        ['الفترة', report.rangeLabel],
        ['الأساس', report.basisLabel],
        ['الشقة', report.filtersLabel.resident],
        ['غرض التحصيل', report.filtersLabel.purpose],
        ['الصندوق', report.filtersLabel.cashAccount],
        ['طريقة الدفع', report.filtersLabel.paymentMethod],
        ['إجمالي التحصيل', money(report.totals.totalCents)],
        ['عدد الحركات', report.totals.count],
        ['متوسط الحركة', money(report.totals.averageCents)],
        ['شقق دفعت', report.totals.residentsCount],
        [],
        ['التحصيل حسب الغرض'],
        ['الغرض', 'الحركات', 'المبلغ', 'النسبة'],
        ...report.purposes.map(item => [item.label, item.count, money(item.cents), item.share === null ? '' : item.share + '٪']),
        [],
        ['التحصيل حسب طريقة الدفع'],
        ['طريقة الدفع', 'الحركات', 'المبلغ', 'النسبة'],
        ...report.methods.map(item => [item.label, item.count, money(item.cents), item.share === null ? '' : item.share + '٪']),
        [],
        ['ملخص لكل شقة'],
        ['الشقة', 'الحركات', 'المبلغ', 'النسبة'],
        ...report.residents.map(item => [item.label, item.count, money(item.cents), item.share === null ? '' : item.share + '٪'])
    ];
    const details = [
        ['التاريخ', 'رقم الإيصال', 'الشقة', 'المالك', 'شهر الاستحقاق', 'الغرض', 'الصندوق', 'طريقة الدفع', 'المبلغ', 'ملاحظات'],
        ...report.list.map(row => [
            String(row.date || '').slice(0, 10), row.receiptNo || '', row.apartment, row.residentName, row.month,
            row.purposeLabel, row.fundLabel, row.methodLabel, money(row.amountCents), row.notes
        ]),
        ['الإجمالي', '', '', '', '', '', '', String(report.totals.count) + ' حركة', money(report.totals.totalCents), '']
    ];
    exportReportWithDetailExcel(
        `manzil_collections_${collectionsFileSlug(report)}`,
        `تقرير التحصيل - ${state.buildingName || 'Manzil'}`,
        summary,
        details,
        {
            'الفترة': report.rangeLabel,
            'الأساس': report.basisLabel,
            'الفلاتر': collectionsFiltersLine(report) || 'كل الحركات',
            'تاريخ الإنشاء': new Date(report.generatedAt || Date.now())
        }
    );
}

async function exportCollectionsPdf() {
    if (!requireManager()) return;
    const report = getSelectedCollectionsReportSnapshot();
    if (!report) return;
    await downloadStatementPdf(
        renderCollectionsReportPdfHtml(report),
        `manzil_collections_${collectionsFileSlug(report)}.pdf`,
        'collectionsPdfBtn',
        'تم إنشاء تقرير التحصيل PDF.',
        'Collections report PDF export failed:',
        () => !!collectionsReportSnapshot
    );
}

const ADJUSTMENT_REPORT_KIND_LABELS = { waiver: 'إعفاء', discount: 'تخفيض' };

function getAdjustmentReportKindLabel(kind) {
    return typeof getAdjustmentKindLabel === 'function'
        ? getAdjustmentKindLabel(kind)
        : (ADJUSTMENT_REPORT_KIND_LABELS[kind] || 'تسوية');
}

function getAdjustmentsReportSelection() {
    const fromSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('adjustmentsReportFrom'));
    const toSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('adjustmentsReportTo'));
    return {
        from: String(fromSelect?.value || ''),
        to: String(toSelect?.value || '')
    };
}

function getAdjustmentReportKindFilter() {
    if (typeof document === 'undefined') return '';
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('adjustmentsReportKind'));
    return normalizeAdjustmentReportKindFilter(select?.value || '');
}

function buildAdjustmentsReport(fromMonth, toMonth, residentFilter = '', kindFilter = '') {
    const cacheKey = `adjustments:${fromMonth}:${toMonth}:${residentFilter}:${kindFilter}`;
    return getCachedReportModel(cacheKey, () => _buildAdjustmentsReport(fromMonth, toMonth, residentFilter, kindFilter), () => true);
}

function _buildAdjustmentsReport(fromMonth, toMonth, residentFilter = '', kindFilter = '') {
    const keys = buildPeriodMonthKeys(fromMonth, toMonth);
    if (!keys) return null;
    const keySet = new Set(keys);
    const normalizedResident = normalizeReportResidentFilter(residentFilter);
    const normalizedKind = normalizeAdjustmentReportKindFilter(kindFilter);
    const residentIndex = buildResidentIndex();
    const list = (Array.isArray(state.adjustments) ? state.adjustments : [])
        .map(adjustment => {
            const monthKey = String(adjustment.effectiveMonth || '').slice(0, 7);
            if (!/^\d{4}-\d{2}$/.test(monthKey)) return null;
            const key = `${monthKey}-01`;
            if (!keySet.has(key)) return null;
            if (normalizedResident && adjustment.residentId !== normalizedResident) return null;
            // A prior balance settlement is not a waiver or a discount: it has its own line in the statements.
            if (adjustment.kind === 'prior_balance') return null;
            if (normalizedKind && adjustment.kind !== normalizedKind) return null;
            const resident = residentIndex.get(adjustment.residentId) || null;
            return {
                id: adjustment.id,
                effectiveMonth: key,
                month: getStatementMonthLabel(key),
                kind: adjustment.kind || 'settlement',
                kindLabel: getAdjustmentReportKindLabel(adjustment.kind),
                amountCents: toCents(adjustment.amount),
                reason: String(adjustment.reason || '').trim(),
                residentId: adjustment.residentId,
                residentName: resident?.name || '—',
                apartmentNumber: resident?.apartmentNumber || '—'
            };
        })
        .filter(Boolean)
        .sort((a, b) =>
            b.effectiveMonth.localeCompare(a.effectiveMonth) ||
            String(a.apartmentNumber).localeCompare(String(b.apartmentNumber), 'ar', { numeric: true }));
    const amountCents = list.reduce((sum, item) => sum + item.amountCents, 0);
    const kindTotals = new Map();
    list.forEach(item => {
        const bucket = kindTotals.get(item.kind) || { kind: item.kind, label: item.kindLabel, count: 0, cents: 0 };
        bucket.count += 1;
        bucket.cents += item.amountCents;
        kindTotals.set(item.kind, bucket);
    });
    const kinds = withIntegerShares(Array.from(kindTotals.values()).sort((a, b) => b.cents - a.cents), amountCents);
    const months = keys.map(key => {
        const monthItems = list.filter(item => item.effectiveMonth === key);
        return {
            key,
            month: getStatementMonthLabel(key),
            count: monthItems.length,
            amountCents: monthItems.reduce((sum, item) => sum + item.amountCents, 0),
            share: /** @type {number|null} */ (null)
        };
    });
    const adjustmentMonthShares = getIntegerShares(months.map(row => row.amountCents), amountCents);
    months.forEach((row, index) => { row.share = adjustmentMonthShares[index]; });
    return {
        fromMonth,
        toMonth,
        rangeLabel: `${fromMonth} – ${toMonth}`,
        residentFilter: normalizedResident,
        residentLabel: normalizedResident ? reportResidentFilterLabel(normalizedResident) : 'كل الشقق',
        kindFilter: normalizedKind,
        kindLabel: normalizedKind ? getAdjustmentReportKindLabel(normalizedKind) : 'كل الأنواع',
        totals: {
            amountCents,
            count: list.length,
            residentCount: new Set(list.map(item => item.residentId)).size,
            monthCount: months.filter(row => row.count > 0).length
        },
        kinds,
        months,
        list,
        generatedAt: new Date().toISOString()
    };
}

function renderAdjustmentsReportHtml(report) {
    const totals = report.totals;
    const money = cents => '<span class="sheet-amber">' + fmtMoney(cents / 100) + '</span>';
    const kindRows = report.kinds.map(item => [
        esc(item.label), fmtNum(item.count),
        item.share === null ? '—' : fmtNum(item.share) + '٪', money(item.cents)
    ]);
    const monthRows = report.months.map(row => [
        esc(displayMonth(row.month)), fmtNum(row.count), money(row.amountCents),
        row.share === null || row.share === undefined ? '—' : fmtNum(row.share) + '٪'
    ]);
    const adjustmentsChartHasData = reportPreviewChartHasData(report.months.map(row => row.amountCents));
    const adjustmentsPeakMonth = report.months.reduce((best, row) => {
        return !best || row.amountCents > best.amountCents ? row : best;
    }, null);
    const detailRows = report.list.map(item => [
        'شقة ' + esc(item.apartmentNumber) + ' · ' + esc(item.residentName),
        esc(item.kindLabel), esc(displayMonth(item.month)), esc(item.reason || '—'), money(item.amountCents)
    ]);
    const residentNote = report.residentFilter
        ? `<p>المعروض لشقة «${esc(report.residentLabel)}» فقط.</p>`
        : '';
    const kindNote = report.kindFilter
        ? `<p>المعروض لنوع «${esc(report.kindLabel)}» فقط.</p>`
        : '';
    return `
        <div class="report-preview-flow">
            ${renderReportHeader('تقرير الإعفاءات والتخفيضات · ' + (state.buildingName || 'العمارة'), [
                'تقرير الإعفاءات والتخفيضات ' + esc(displayMonth(report.rangeLabel)) +
                    (report.residentFilter ? ' • الشقة: ' + esc(report.residentLabel) : '') +
                    (report.kindFilter ? ' • النوع: ' + esc(report.kindLabel) : ''),
                'تم الإنشاء ' + esc(reportPrintedAtLabel())
            ], { basisId: 'adjustments' })}
            ${renderReportStatTiles([
                { label: 'إجمالي الإعفاءات والتخفيضات', cents: totals.amountCents, tone: 'amber' },
                { label: 'عدد التسجيلات', text: fmtNum(totals.count) },
                { label: 'الشقق المستفيدة', text: fmtNum(totals.residentCount) },
                { label: 'أشهر مشمولة', text: fmtNum(totals.monthCount) }
            ], true)}
            ${renderSheetBlock('التوزيع حسب النوع', ['النوع', 'التسجيلات', 'النسبة', 'المبلغ'], kindRows, {
                empty: 'لا توجد إعفاءات أو تخفيضات مطابقة.', numeric: [1, 2, 3],
                foot: ['الإجمالي', fmtNum(totals.count), totals.amountCents > 0 ? fmtNum(100) + '٪' : '—', money(totals.amountCents)]
            })}
            ${renderSheetBlock('الإعفاءات شهرًا بشهر', ['الشهر', 'التسجيلات', 'المبلغ', 'نسبته من الفترة'], monthRows, {
                empty: 'لا توجد إعفاءات أو تخفيضات مطابقة.', numeric: [1, 2, 3], tableClass: 'statement-table',
                foot: ['الإجمالي', fmtNum(totals.count), money(totals.amountCents), totals.amountCents > 0 ? fmtNum(100) + '٪' : '—']
            })}
            ${renderSheetBlock('تفاصيل الإعفاءات والتخفيضات', ['الشقة والمالك', 'النوع', 'الشهر', 'السبب', 'المبلغ'], detailRows, {
                empty: 'لا توجد إعفاءات مطابقة.', numeric: [4],
                foot: ['الإجمالي', '', '', fmtNum(totals.count) + ' تسجيل', money(totals.amountCents)]
            })}
            ${renderChartFold('adjustmentsReportChart', 'التصور البياني - الإعفاءات عبر الأشهر', {
                hasData: adjustmentsChartHasData,
                empty: 'لا توجد إعفاءات أو تخفيضات مطابقة لعرض الرسم.',
                ariaLabel: 'مخطط أعمدة للإعفاءات والتخفيضات شهرًا بشهر؛ البيانات نفسها متاحة في الجدول.',
                summary: adjustmentsChartHasData ? [
                    { label: 'إجمالي الإعفاءات', cents: totals.amountCents, tone: 'amber' },
                    { label: 'عدد التسجيلات', text: fmtNum(totals.count) },
                    {
                        label: 'أعلى شهر',
                        text: adjustmentsPeakMonth ? adjustmentsPeakMonth.month : '—',
                        note: adjustmentsPeakMonth ? fmtMoney(adjustmentsPeakMonth.amountCents / 100) : ''
                    },
                    { label: 'أشهر مشمولة', text: fmtNum(totals.monthCount) }
                ] : []
            })}
            ${renderReportNotes([
                '<p>تقرير للقراءة فقط ولا يعدل أي بيانات. تُخصم الإعفاءات والتخفيضات من مستحق الشهر المسجل فيه الاستحقاق.</p>',
                residentNote,
                kindNote
            ])}
        </div>`;
}

async function generateAdjustmentsReport() {
    if (!requireManager()) return;
    const { from, to } = getAdjustmentsReportSelection();
    if (!from || !to) { toast('اختر شهر البداية والنهاية','error'); return; }
    const residentFilter = getReportResidentFilter('adjustmentsReportResident');
    const kindFilter = getAdjustmentReportKindFilter();
    const report = buildAdjustmentsReport(from, to, residentFilter, kindFilter);
    if (!report) {
        const message = getPeriodRangeError(from, to) || 'الفترة غير صحيحة.';
        clearAdjustmentsReportPreview(message);
        toast(message, 'error');
        return;
    }
    const preview = document.getElementById('adjustmentsReportPreview');
    if (!preview) return;
    preview.innerHTML = renderAdjustmentsReportHtml(report);
    preview.dataset.stale = 'false';
    adjustmentsReportSnapshot = report;
    adjustmentsReportSignature = getAdjustmentsReportSignature(from, to, residentFilter, kindFilter);
    setAdjustmentsReportActionsEnabled(true);

    // Render chart for adjustments report (lazy-loaded Chart.js)
    if (typeof renderBarValues === 'function' && reportPreviewChartHasData(report.months.map(m => m.amountCents))) {
        await renderBarValues(
            'adjustmentsReportChart',
            report.months.map(m => m.month),
            report.months.map(m => m.amountCents / 100),
            reportPreviewChartColor('amber'),
            'الإعفاءات والتخفيضات'
        );
    }
}

function getSelectedAdjustmentsReportSnapshot() {
    if (!adjustmentsReportSnapshot) {
        toast('اعرض معاينة تقرير الإعفاءات والتخفيضات أولًا','error');
        return null;
    }
    const selected = getAdjustmentsReportSelection();
    if ((selected.from && selected.from !== adjustmentsReportSnapshot.fromMonth) ||
        (selected.to && selected.to !== adjustmentsReportSnapshot.toMonth)) {
        toast('اعرض معاينة الفترة المحددة أولًا','error');
        return null;
    }
    if (getReportResidentFilter('adjustmentsReportResident') !== (adjustmentsReportSnapshot.residentFilter || '')) {
        toast('اعرض معاينة الشقة المحددة أولًا','error');
        return null;
    }
    if (getAdjustmentReportKindFilter() !== (adjustmentsReportSnapshot.kindFilter || '')) {
        toast('اعرض معاينة النوع المحدد أولًا','error');
        return null;
    }
    if (getAdjustmentsReportSignature(
        adjustmentsReportSnapshot.fromMonth,
        adjustmentsReportSnapshot.toMonth,
        adjustmentsReportSnapshot.residentFilter,
        adjustmentsReportSnapshot.kindFilter
    ) !== adjustmentsReportSignature) {
        clearAdjustmentsReportPreview('تغيّرت البيانات — جارٍ تحديث التقرير.');
        toast('تغيّرت البيانات — جارٍ تحديث التقرير.','error');
        return null;
    }
    return adjustmentsReportSnapshot;
}

function printAdjustmentsReport() {
    if (!requireManager()) return;
    const report = getSelectedAdjustmentsReportSnapshot();
    if (!report) return;
    const title = document.getElementById('printBuildingTitle');
    const meta = document.getElementById('printBuildingMeta');
    const previousTitle = title ? title.textContent : '';
    const previousMeta = meta ? meta.textContent : '';
    if (title) title.textContent = `تقرير الإعفاءات والتخفيضات - ${state.buildingName || 'Manzil'}`;
    if (meta) meta.textContent = `الفترة ${displayMonth(report.rangeLabel)}${report.residentFilter ? ' • الشقة: ' + report.residentLabel : ''}${report.kindFilter ? ' • النوع: ' + report.kindLabel : ''} • ${resolveManagerName()} • تم الإنشاء ${reportPrintedAtLabel()}`;
    document.body.classList.remove('print-landlord', 'print-statement', 'print-period', 'print-expenses');
    document.body.classList.add('print-adjustments');
    const restore = () => {
        document.body.classList.remove('print-adjustments');
        if (title) title.textContent = previousTitle;
        if (meta) meta.textContent = previousMeta;
    };
    window.addEventListener('afterprint', restore, { once: true });
    window.print();
}

function exportAdjustmentsReportExcel() {
    if (!requireManager()) return;
    const report = getSelectedAdjustmentsReportSnapshot();
    if (!report) { reportExportNoPreviewNotice('تقرير التسويات'); return; }
    if (typeof exportReportWithDetailExcel !== 'function') return;

    const residentSlug = reportResidentFileSlug(report.residentFilter);
    const residentSuffix = residentSlug ? `_apt_${residentSlug}` : '';
    const kindSuffix = report.kindFilter ? `_${report.kindFilter}` : '';
    const filename = `manzil_adjustments_${getPeriodReportFileSlug(report)}${residentSuffix}${kindSuffix}`;

    const { summary, details } = adjustmentsReportToExcelRows(report);
    exportReportWithDetailExcel(filename, `تقرير الإعفاءات والتخفيضات - ${state.buildingName || 'Manzil'}`, summary, details, {
        'الفترة': report.rangeLabel,
        'الشقة': report.residentLabel,
        'النوع': report.kindLabel,
        'تاريخ الإنشاء': new Date(report.generatedAt || Date.now())
    });
}

function exportAdjustmentsReportCsv() {
    if (!requireManager()) return;
    const report = getSelectedAdjustmentsReportSnapshot();
    if (!report) { reportExportNoPreviewNotice('تقرير التسويات'); return; }
    const rows = [
        ['الفترة', report.rangeLabel, 'الشقة', report.residentLabel, 'النوع', report.kindLabel],
        ['الشقة', 'اسم المالك', 'الشهر', 'النوع', 'المبلغ', 'السبب']
    ];
    report.list.forEach(item => rows.push([
        item.apartmentNumber,
        item.residentName,
        item.month,
        item.kindLabel,
        item.amountCents / 100,
        item.reason
    ]));
    rows.push(['الإجمالي', '', '', '', report.totals.amountCents / 100, '']);
    const residentSlug = reportResidentFileSlug(report.residentFilter);
    const residentSuffix = residentSlug ? `_apt_${residentSlug}` : '';
    const kindSuffix = report.kindFilter ? `_${report.kindFilter}` : '';
    downloadCsv(`manzil_adjustments_${getPeriodReportFileSlug(report)}${residentSuffix}${kindSuffix}.csv`, exportRows(rows));
    toast('تم تصدير تقرير الإعفاءات والتخفيضات','success');
}

async function exportAdjustmentsReportPdf() {
    if (!requireManager()) return;
    const report = getSelectedAdjustmentsReportSnapshot();
    if (!report) { reportExportNoPreviewNotice('تقرير التسويات'); return; }
    const residentSlug = reportResidentFileSlug(report.residentFilter);
    const residentSuffix = residentSlug ? `_apt_${residentSlug}` : '';
    const kindSuffix = report.kindFilter ? `_${report.kindFilter}` : '';
    await downloadStatementPdf(
        renderAdjustmentsReportPdfHtml(report),
        `manzil_adjustments_${getPeriodReportFileSlug(report)}${residentSuffix}${kindSuffix}.pdf`,
        'adjustmentsReportPdfBtn',
        'تم إنشاء تقرير الإعفاءات والتخفيضات PDF.',
        'Adjustments report PDF export failed:',
        () => !!adjustmentsReportSnapshot
    );
}

function printArrearsReport() {
    if (!requireManager()) return;
    if (typeof printExtendedReport !== 'function') return;
    const report = buildArrearsReport(getArrearsReportFilters());
    if (!report.residents.length) {
        toast('لا توجد متأخرات للطباعة','error');
        return;
    }
    const filters = getArrearsReportFilters();
    const monthText = key => displayMonth(getStatementMonthLabel(key + '-01') || key);
    const period = filters.fromMonth && filters.toMonth ? 'من ' + monthText(filters.fromMonth) + ' إلى ' + monthText(filters.toMonth)
        : filters.fromMonth ? 'من ' + monthText(filters.fromMonth)
        : filters.toMonth ? 'حتى ' + monthText(filters.toMonth)
        : 'كل الفترات';
    printExtendedReport(report, 'print-arrears', 'تقرير المتأخرات', period);
}

/**
 * لاحقة اسم ملف المتأخرات: نفس نمط باقي التقارير (الفترة) بدل رقم وقت.
 */
function arrearsExportFileSuffix() {
    const filters = typeof getArrearsReportFilters === 'function' ? getArrearsReportFilters() : {};
    const from = String(filters.fromMonth || '').trim();
    const to = String(filters.toMonth || '').trim();
    if (from && to) return from + '_' + to;
    if (from) return 'from_' + from;
    if (to) return 'to_' + to;
    return 'all';
}

function exportArrearsExcel() {
    if (!requireManager()) return;
    if (typeof exportReportWithDetailExcel !== 'function') return;
    const report = buildArrearsReport(getArrearsReportFilters());
    if (!report.residents.length) {
        toast('لا توجد متأخرات للتصدير','error');
        return;
    }
    const { summary, details } = arrearsReportToExcelRows(report);
    exportReportWithDetailExcel(`manzil_arrears_${arrearsExportFileSuffix()}`, `تقرير المتأخرات - ${state.buildingName || 'Manzil'}`, summary, details, {
        'تاريخ الإنشاء': new Date()
    });
}

/** ورقة المتأخرات: نفس أرقام المعاينة بترويسة وجداول ورقية، بأرقام لاتينية على الورق. */
// قرار ٢٠٢٦-١٢-١٥: كل الـPDF لاتيني زي Excel، والشاشة عربي-هندي. الورقة دي كانت عربي-هندي
// بموجب عقد أقدم؛ اترجعت لـwithRawDigits عشان تطابق القاعدة الجديدة.
function renderArrearsPdfHtml(report) { return withRawDigits(() => renderArrearsPdfHtmlBody(report)); }
function renderArrearsPdfHtmlBody(report) {
    const filters = getArrearsReportFilters();
    // «ج.م» مربوطة بالرقم بـnbsp عشان ما تنزلش سطر لوحدها في خلية ضيقة على الورق.
    const money = value => fmtMoney(Number(value) || 0).replace(' ج.م', '\u00a0ج.م');
    const monthText = key => displayMonth(getStatementMonthLabel(key + '-01') || key);
    const period = filters.fromMonth && filters.toMonth
        ? 'من ' + monthText(filters.fromMonth) + ' إلى ' + monthText(filters.toMonth)
        : filters.fromMonth ? 'من ' + monthText(filters.fromMonth)
        : filters.toMonth ? 'حتى ' + monthText(filters.toMonth)
        : 'كل الأشهر غير المسددة';
    // على الورق: «70 يوم» بدل «70 يومًا» (علامة التنوين بتضيع في الخط الصغير) وعدد الأشهر بصيغته العربية.
    const duration = days => {
        const value = Math.max(0, Math.round(Number(days) || 0));
        if (!value) return '—';
        if (value === 1) return 'يوم واحد';
        if (value === 2) return 'يومان';
        // 3-10 «أيام»، و11+ «يوم» — علامة التنوين بتضيع في خط الورق الصغير.
        return value <= 10 ? value + ' أيام' : value + ' يوم';
    };
    const monthsText = count => arabicCount(count, ARREARS_MONTH_FORMS);
    const summaryRows = report.residents.map(item => [
        '<tr>',
        statementPdfCell(esc('شقة ' + toLatinDigits(String(item.resident.apartmentNumber || '—')) + ' · ' + item.resident.name)),
        statementPdfCell(esc(typeof arrearsBucketLabelDisplay === 'function' ? arrearsBucketLabelDisplay(item.bucket) : toArabicDigits(item.bucket))),
        statementPdfCell(esc(monthsText(item.count)) + (item.daysOverdue ? ' · ' + esc(duration(item.daysOverdue)) : '')),
        statementPdfCell(money(item.totalDebt), 'color:#be123c;font-weight:700'),
        '</tr>'
    ].join('')).join('');
    const detailRows = report.residents.flatMap(item => item.unpaidMonths.map(month => [
        '<tr>',
        statementPdfCell(esc('شقة ' + toLatinDigits(String(item.resident.apartmentNumber || '—')) + ' · ' + item.resident.name)),
        statementPdfCell(esc(displayMonth(month.month)) + (month.priorBalance > 0 ? ' · منها تسوية رصيد سابق ' + fmtNum(month.priorBalance) : '')),
        statementPdfCell(esc(duration(month.daysOverdue))),
        statementPdfCell(money(month.amount), 'color:#be123c;font-weight:700'),
        '</tr>'
    ].join(''))).join('');
    const summaryItems = [
        { label: 'إجمالي المتأخرات', text: money(report.totalDebt), tone: 'rose' },
        { label: 'شقق متأخرة', text: fmtNum(report.overdueResidents) },
        { label: 'أشهر غير مسددة', text: fmtNum(report.overdueMonths) },
        { label: 'شقق متأخرة ' + fmtNum(4) + ' أشهر أو أكتر', text: fmtNum(report.buckets['4 أشهر فأكثر']) }
    ];
    const generatedAtLabel = reportPdfDate(new Date().toISOString());
    return [
        reportPdfDocumentOpen(),
        reportPdfHeader(['تقرير المتأخرات'], [
            esc(period),
            filters.status !== 'all' ? ' • التصنيف: ' + esc(filters.status) : '',
            // الأساس باسمه وشرحه في رأس المطبوع، زي الشاشة بالحرف.
            ' • ' + esc(reportBasisLine('arrears'))
        ]),
        reportPdfSection('الملخص', reportPdfSummaryTable(summaryItems)),
        reportPdfSection('الشقق المتأخرة', reportPdfTable(
            ['الشقة', 'التصنيف', 'متأخرة من', 'عليها'],
            summaryRows || reportPdfEmptyRow(4, 'لا توجد متأخرات مطابقة للفلاتر.'),
            [arabicCount(report.overdueResidents, APARTMENT_FORMS), '', monthsText(report.overdueMonths), money(report.totalDebt)]
        )),
        reportPdfSection('تفاصيل الأشهر غير المسددة', reportPdfTable(
            ['الشقة والمالك', 'الشهر', 'مدة التأخير', 'المبلغ'],
            detailRows || reportPdfEmptyRow(4, 'لا توجد أشهر غير مسددة.'),
            ['الإجمالي', monthsText(report.overdueMonths), '—', money(report.totalDebt)]
        )),
        '<p style="' + REPORT_PDF_FOOTNOTE_STYLE + '">',
        'المتأخرات محسوبة شهرًا بشهر على سعر الاشتراك الساري في كل شهر، ولا تُخصم منها أي دفعة مسجلة لشهر آخر.',
        '</p>',
        reportPdfFooter(generatedAtLabel),
        '</div>'
    ].join('');
}

async function exportArrearsPdf() {
    if (!requireManager()) return;
    const report = buildArrearsReport(getArrearsReportFilters());
    if (!report.residents.length) {
        toast('لا توجد متأخرات للتصدير', 'error');
        return;
    }
    await downloadStatementPdf(
        renderArrearsPdfHtml(report),
        `manzil_arrears_${arrearsExportFileSuffix()}.pdf`,
        'arrearsPdfBtn',
        'تم إنشاء تقرير المتأخرات PDF.',
        'Arrears report PDF export failed:',
        () => buildArrearsReport(getArrearsReportFilters()).residents.length > 0
    );
}

function exportArrearsCSV() {
    if (!requireManager()) return;
    const report = buildArrearsReport(getArrearsReportFilters());
    // نفس سلوك Excel: ملف بالعناوين بس مش تقرير، فبنرفض برسالة واضحة.
    if (!report.residents.length) {
        toast('لا توجد متأخرات للتصدير', 'error');
        return;
    }
    const rows = [['الشقة','اسم المالك','التصنيف','الشهر غير المسدد','المبلغ المستحق']];
    const hasPrior = report.residents.some(item => item.unpaidMonths.some(month => month.priorBalance > 0));
    if (hasPrior) rows[0].push('منها تسوية رصيد سابق');
    report.residents.forEach(item => item.unpaidMonths.forEach(month => {
        const row = [item.resident.apartmentNumber, item.resident.name, item.bucket, month.month, month.amount];
        if (hasPrior) row.push(month.priorBalance || 0);
        rows.push(row);
    }));
    downloadCsv(`manzil_arrears_${arrearsExportFileSuffix()}.csv`, exportRows(rows));
    toast('تم تصدير تقرير المتأخرات','success');
}

function getResidentStatementSnapshot() {
    if (!residentStatementSnapshot) {
        toast('اعرض كشف الحساب أولًا','error');
        return null;
    }
    const selected = String(/** @type {HTMLSelectElement} */ (document.getElementById('statementResidentSelect'))?.value || '');
    if (selected && selected !== residentStatementSnapshot.resident.id) {
        toast('اعرض كشف المالك المحدد أولًا','error');
        return null;
    }
    if (getReportPurposeFilter('statementPurpose') !== (residentStatementSnapshot.purposeFilter || '')) {
        toast('اعرض كشف الغرض المحدد أولًا','error');
        return null;
    }
    if (getResidentStatementSignature(residentStatementSnapshot.resident.id, residentStatementSnapshot.purposeFilter) !== residentStatementSignature) {
        clearResidentStatement('تغيّرت البيانات — جارٍ تحديث الكشف…');
        return null;
    }
    return residentStatementSnapshot;
}

function getStatementFileSlug(statement, includePurpose = true) {
    const apartment = String(statement.resident.apartmentNumber || 'resident').replace(/[^\w\u0621-\u064A-]+/g, '_');
    const lastKey = statement.months[statement.months.length - 1]?.key || '';
    const purposeSuffix = includePurpose && statement.purposeFilter ? `_${statement.purposeFilter}` : '';
    return `${apartment}_${lastKey.slice(0, 7)}${purposeSuffix}`;
}

function printResidentStatement() {
    if (!requireManager()) return;
    const statement = getResidentStatementSnapshot();
    if (!statement) return;
    switchTab('reports');
    const title = document.getElementById('printBuildingTitle');
    const meta = document.getElementById('printBuildingMeta');
    const previousTitle = title ? title.textContent : '';
    const previousMeta = meta ? meta.textContent : '';
    if (title) title.textContent = `كشف حساب مالك - ${state.buildingName || 'Manzil'}`;
    // الاسم والشقة والفترة بيطبعوا مرة واحدة جوه التقرير نفسه (سطر الميتا)، فالترويسة تطبع العنوان بس.
    if (meta) meta.textContent = '';
    document.body.classList.remove('print-landlord');
    document.body.classList.add('print-statement');
    const restore = () => {
        document.body.classList.remove('print-statement');
        if (title) title.textContent = previousTitle;
        if (meta) meta.textContent = previousMeta;
    };
    window.addEventListener('afterprint', restore, { once: true });
    window.print();
}

const REPORT_PDF_HEADER_STYLE = 'text-align:center;border-bottom:2px solid ' + REPORT_PDF_PALETTE.rule + ';padding-bottom:12px;margin-bottom:18px';
const REPORT_PDF_TITLE_STYLE = 'font-size:22px;font-weight:800;margin:0';
const REPORT_PDF_SUBTITLE_STYLE = 'font-size:17px;font-weight:700;margin:4px 0';
const REPORT_PDF_META_STYLE = 'font-size:11px;color:' + REPORT_PDF_PALETTE.muted + ';margin:0';
const REPORT_PDF_FOOTER_STYLE = 'font-size:9px;color:' + REPORT_PDF_PALETTE.faint + ';margin-top:18px;text-align:center';

const REPORT_PDF_SECTION_STYLE = 'margin-bottom:10px';
const REPORT_PDF_SECTION_TITLE_STYLE = 'font-size:14px;margin:0 0 8px';
const REPORT_PDF_TABLE_STYLE = 'width:100%;border-collapse:collapse;font-size:10px';
const REPORT_PDF_TABLE_HEAD_STYLE = 'background:' + REPORT_PDF_PALETTE.hairline;

// the hand-written report tables inline their cell borders, empty rows,
// table-head fills and footnotes. These shared constants route those structural
// literals to REPORT_PDF_PALETTE so no raw structural colour survives outside the
// palette map. Content tone colours (emerald/rose/amber) stay as content and are
// intentionally left as literals. Every value matches the literal it replaced, so
// the generated PDFs are unchanged.
const REPORT_PDF_CELL_STYLE = 'padding:6px;border:1px solid ' + REPORT_PDF_PALETTE.line;
const REPORT_PDF_EMPTY_CELL_BASE = 'padding:8px;border:1px solid ' + REPORT_PDF_PALETTE.line + ';text-align:center;color:';
const REPORT_PDF_EMPTY_CELL_STYLE = REPORT_PDF_EMPTY_CELL_BASE + REPORT_PDF_PALETTE.muted;
const REPORT_PDF_FOOTNOTE_STYLE = 'font-size:10px;color:' + REPORT_PDF_PALETTE.muted + ';border-top:1px solid ' + REPORT_PDF_PALETTE.line + ';padding-top:10px';
const REPORT_PDF_SUMMARY_NOTE_STYLE = 'font-size:11px;color:' + REPORT_PDF_PALETTE.rule + ';margin:8px 0 0';
const REPORT_PDF_SECTION_BASIS_STYLE = 'font-size:10px;color:' + REPORT_PDF_PALETTE.muted + ';margin:0 0 8px';

// سطر الأساس الاختياري تحت عنوان القسم: نفس السطر اللي على الشاشة، مطبوع في الـPDF.
function reportPdfSection(title, inner, basis) {
    const heading = title ? '<h3 style="' + REPORT_PDF_SECTION_TITLE_STYLE + '">' + title + '</h3>' : '';
    const basisLine = basis ? '<p style="' + REPORT_PDF_SECTION_BASIS_STYLE + '">' + esc(basis) + '</p>' : '';
    return '<section style="' + REPORT_PDF_SECTION_STYLE + '">' + heading + basisLine + inner + '</section>';
}

function reportPdfTable(headers, bodyRows, footRow) {
    const head = '<thead><tr style="' + REPORT_PDF_TABLE_HEAD_STYLE + '">' + headers.map(header => statementPdfHeadCell(header)).join('') + '</tr></thead>';
    const foot = footRow ? '<tfoot><tr style="' + REPORT_PDF_TABLE_HEAD_STYLE + '">' + footRow.map(cell => statementPdfCell(cell)).join('') + '</tr></tfoot>' : '';
    return '<table style="' + REPORT_PDF_TABLE_STYLE + '">' + head + '<tbody>' + bodyRows + '</tbody>' + foot + '</table>';
}

/**
 * Paper version of a screen preview: same text and numbers, rebuilt with the light PDF palette.
 * Reads the preview markup (header, answer tiles, tables, chart summaries, notes) and writes plain
 * inline-styled tables that fit the page width. Charts are not drawn; their summary figures are kept.
 * @param {string} previewHtml
 * @returns {string}
 */
function reportPdfPaperFromPreview(previewHtml) {
    if (typeof document === 'undefined') return previewHtml;
    const host = document.createElement('div');
    host.innerHTML = previewHtml;
    if (typeof host.querySelector !== 'function') return previewHtml;
    const text = node => (node && node.textContent ? node.textContent.replace(/\s+/g, ' ').trim() : '');
    const cellStyle = 'padding:5px 4px;border:1px solid ' + REPORT_PDF_PALETTE.line + ';text-align:right;font-size:9.5px;line-height:1.5;color:' + REPORT_PDF_PALETTE.ink;
    const headStyle = 'padding:5px 4px;border:1px solid ' + REPORT_PDF_PALETTE.line + ';text-align:right;font-size:9.5px;font-weight:700;line-height:1.5;background:' + REPORT_PDF_PALETTE.hairline + ';color:' + REPORT_PDF_PALETTE.ink;
    const tableOf = table => {
        const heads = Array.from(table.querySelectorAll('thead th')).map(th => '<th style="' + headStyle + '">' + esc(text(th)) + '</th>').join('');
        const rowOf = (tr, extra) => '<tr>' + Array.from(tr.children).map(td => '<td' + (td.getAttribute('colspan') ? ' colspan="' + esc(td.getAttribute('colspan')) + '"' : '') + ' style="' + cellStyle + extra + '">' + esc(text(td)) + '</td>').join('') + '</tr>';
        const body = Array.from(table.querySelectorAll('tbody tr')).map(tr => rowOf(tr, '')).join('');
        const foot = Array.from(table.querySelectorAll('tfoot tr')).map(tr => rowOf(tr, ';font-weight:700;background:' + REPORT_PDF_PALETTE.hairline)).join('');
        return '<table style="width:100%;border-collapse:collapse;table-layout:auto"><thead><tr>' + heads + '</tr></thead><tbody>' + body + '</tbody>' + (foot ? '<tfoot>' + foot + '</tfoot>' : '') + '</table>';
    };
    const pairsTable = pairs => {
        if (!pairs.length) return '';
        return '<table style="width:100%;border-collapse:collapse;table-layout:fixed"><thead><tr>' +
            pairs.map(pair => '<th style="' + headStyle + ';font-weight:600">' + esc(pair[0]) + '</th>').join('') + '</tr></thead><tbody><tr>' +
            pairs.map(pair => '<td style="' + cellStyle + ';font-weight:700;font-size:11px">' + esc(pair[1]) + '</td>').join('') + '</tr></tbody></table>';
    };
    const paragraph = (value, strong) => '<p style="font-size:10px;line-height:1.7;margin:0 0 8px;color:' + (strong ? REPORT_PDF_PALETTE.ink : REPORT_PDF_PALETTE.muted) + (strong ? ';font-weight:700' : '') + '">' + esc(value) + '</p>';
    // Inside Arabic lines "80%" can draw as "%80"; an isolated left-to-right run keeps the sign after the number.
    const ltrPercent = value => String(value).replace(/(\d+(?:[.,]\d+)?%)/g, '\u2066$1\u2069');
    const out = [];
    const headerEl = host.querySelector('.report-preview-header');
    const headerTitle = text(headerEl && headerEl.querySelector('.report-preview-title'));
    const metas = headerEl ? Array.from(headerEl.querySelectorAll('.report-preview-meta')).map(text).filter(Boolean) : [];
    out.push('<header style="' + REPORT_PDF_HEADER_STYLE + '"><h1 style="' + REPORT_PDF_TITLE_STYLE + '">' + esc(state.buildingName || 'Manzil') + '</h1>' +
        '<h2 style="' + REPORT_PDF_SUBTITLE_STYLE + '">' + esc(headerTitle) + '</h2>' +
        metas.map(line => '<p style="' + REPORT_PDF_META_STYLE + ';line-height:1.7">' + esc(ltrPercent(line)) + '</p>').join('') + '</header>');
    const flow = host.querySelector('.report-preview-flow') || host;
    Array.from(flow.children).forEach(child => {
        if (child.matches('.report-preview-header')) return;
        if (child.matches('.report-stats')) {
            const kpi = child.querySelector('table');
            if (!kpi) return;
            const labels = Array.from(kpi.querySelectorAll('thead th')).map(text);
            const values = Array.from(kpi.querySelectorAll('tbody td')).map(text);
            out.push(reportPdfSection('', pairsTable(labels.map((label, index) => [label, values[index] || '']))));
        } else if (child.matches('.report-block')) {
            const titleEl = child.querySelector('.report-block-title');
            const countEl = titleEl && titleEl.querySelector('.report-block-count');
            const title = titleEl ? text(titleEl).replace(countEl ? text(countEl) : '', '').trim() : '';
            const table = child.querySelector('table');
            out.push('<section style="margin-bottom:12px;page-break-inside:auto">' + (title ? '<h3 style="' + REPORT_PDF_SECTION_TITLE_STYLE + '">' + esc(title) + '</h3>' : '') + (table ? tableOf(table) : '') + '</section>');
        } else if (child.matches('.report-chart-fold')) {
            const label = text(child.querySelector('.report-chart-summary'));
            const metrics = Array.from(child.querySelectorAll('.report-chart-metrics > *')).map(item => {
                const parts = Array.from(item.children).map(text).filter(Boolean);
                return parts.length >= 2 ? [parts[0], parts[parts.length - 1]] : [text(item), ''];
            }).filter(pair => pair[0]);
            if (metrics.length) out.push(reportPdfSection(esc(label), pairsTable(metrics)));
        } else if (child.matches('.report-note-fold')) {
            const notes = Array.from(child.querySelectorAll('.report-note p')).map(text).filter(Boolean);
            if (notes.length) out.push('<section style="margin-top:8px"><h3 style="' + REPORT_PDF_SECTION_TITLE_STYLE + '">ملاحظات الحساب</h3>' + notes.map(note => paragraph(note, false)).join('') + '</section>');
        } else if (text(child)) {
            out.push(paragraph(text(child), child.matches('.report-note-warning, [role="alert"]')));
        }
    });
    out.push(reportPdfFooter(typeof reportPdfDate === 'function' ? reportPdfDate(new Date().toISOString()) : ''));
    return '<div dir="rtl" style="color:' + REPORT_PDF_PALETTE.ink + ';background:' + REPORT_PDF_PALETTE.surface + '">' + out.join('') + '</div>';
}

function reportPdfSummaryTable(items) {
    return '<table class="pdf-summary" style="width:100%;border-collapse:collapse;font-size:11px"><tbody>' + renderPdfSummaryRows(items) + '</tbody></table>';
}

function reportPdfEmptyRow(columns, message) {
    return '<tr><td colspan="' + columns + '" style="padding:8px;border:1px solid ' + REPORT_PDF_PALETTE.line + ';text-align:center;color:' + REPORT_PDF_PALETTE.muted + '">' + message + '</td></tr>';
}

function statementPdfCell(value, styles = '') {
    return '<td style="padding:6px;border:1px solid ' + REPORT_PDF_PALETTE.line + ';text-align:right;' + styles + '">' + value + '</td>';
}

function statementPdfHeadCell(value) {
    return '<th style="padding:6px;border:1px solid ' + REPORT_PDF_PALETTE.line + ';text-align:right;font-weight:600">' + value + '</th>';
}

/** The prior balance settlements table of a resident statement PDF: its own list, never mixed into the waivers. */
function statementPriorBalancePdfSection(statement) {
    const list = statement.priorBalanceSettlements || [];
    if (!list.length) return '';
    const total = list.reduce((sum, adjustment) => sum + adjustment.amountCents, 0);
    return [
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">تسويات رصيد سابق</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr style="' + REPORT_PDF_TABLE_HEAD_STYLE + '">',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">الشهر</th><th style="' + REPORT_PDF_CELL_STYLE + '">المبلغ</th>',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">السبب</th></tr></thead><tbody>',
        list.map(adjustment => [
            '<tr>',
            statementPdfCell(esc(displayMonth(adjustment.month))),
            statementPdfCell(fmtMoney(adjustment.amountCents / 100), 'color:#b45309;font-weight:700'),
            statementPdfCell(esc(adjustment.reason || '—')),
            '</tr>'
        ].join('')).join(''),
        '<tr>', statementPdfCell('الإجمالي', 'font-weight:700'), statementPdfCell(fmtMoney(total / 100), 'color:#b45309;font-weight:700'), statementPdfCell(''), '</tr>',
        '</tbody></table></section>'
    ].join('');
}

function renderStatementMonthsPdfBody(statement) {
    const withPriorColumn = statement.months.some(row => (row.priorBalanceCents || 0) > 0);
    return statement.months.map(row => [
        '<tr>',
        statementPdfHeadCell(esc(displayMonth(row.month))),
        statementPdfCell(fmtMoney(row.dueCents / 100)),
        statementPdfCell(row.adjustmentCents ? fmtMoney(row.adjustmentCents / 100) : '—', 'color:#b45309'),
        ...(withPriorColumn ? [statementPdfCell(row.priorBalanceCents ? fmtMoney(row.priorBalanceCents / 100) : '—', 'color:#b45309')] : []),
        statementPdfCell(fmtMoney(row.netDueCents / 100)),
        statementPdfCell(fmtMoney((row.paidCents - (row.priorBalanceCents || 0)) / 100)),
        statementPdfCell(fmtMoney(row.remainingCents / 100), row.remainingCents ? 'color:#be123c;font-weight:700' : ''),
        statementPdfCell(esc(row.status.label)),
        '</tr>'
    ].join('')).join('');
}

function renderStatementPaymentsPdfBody(statement, payments = statement.payments) {
    return payments.length
        ? payments.map(payment => [
            '<tr>',
            statementPdfCell(esc(displayMonth(payment.month))),
            statementPdfCell(fmtMoney(payment.amountCents / 100), 'color:#047857;font-weight:700'),
            statementPdfCell(esc(payment.purpose)),
            statementPdfCell(esc(payment.method)),
            statementPdfCell(esc(payment.cashAccount || 'الخزنة الرئيسية')),
            statementPdfCell(esc(formatDate(payment.date) || '—')),
            statementPdfCell(esc(paymentNoteLabel(payment.notes) || '—')),
            '</tr>'
        ].join('')).join('')
        : '<tr><td colspan="7" style="' + REPORT_PDF_EMPTY_CELL_STYLE + '">لا توجد حركات مسجلة.</td></tr>';
}

function renderResidentStatementPdfHtml(statement) { return withRawDigits(() => renderResidentStatementPdfHtmlBody(statement)); }
function renderResidentStatementPdfHtmlBody(statement) {
    const resident = statement.resident;
    const showDues = statement.showDues !== false;
    const monthRows = renderStatementMonthsPdfBody(statement);
    const paymentRows = renderStatementPaymentsPdfBody(statement);
    const summaryRows = renderPdfSummaryRows(getResidentStatementSummaryItems(statement));
    const adjustmentsTitle = statement.adjustments.some(adjustment => adjustment.kind === 'settlement')
        ? 'التسويات والإعفاءات والتخفيضات'
        : 'الإعفاءات والتخفيضات';
    const monthsSection = showDues
        ? [
            '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">حساب الشهور</h3>',
            '<table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr style="' + REPORT_PDF_TABLE_HEAD_STYLE + '">',
            '<th style="' + REPORT_PDF_CELL_STYLE + '">الشهر</th><th style="' + REPORT_PDF_CELL_STYLE + '">المستحق</th>',
            '<th style="' + REPORT_PDF_CELL_STYLE + '">إعفاء/تخفيض</th>',
            (statement.months.some(row => (row.priorBalanceCents || 0) > 0) ? '<th style="' + REPORT_PDF_CELL_STYLE + '">رصيد سابق</th>' : ''),
            '<th style="' + REPORT_PDF_CELL_STYLE + '">الصافي</th>',
            '<th style="' + REPORT_PDF_CELL_STYLE + '">المدفوع</th><th style="' + REPORT_PDF_CELL_STYLE + '">المتبقي</th>',
            '<th style="' + REPORT_PDF_CELL_STYLE + '">الحالة</th></tr></thead><tbody>', monthRows, '</tbody></table></section>',
            statement.adjustments.length
                ? [
                    '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">' + adjustmentsTitle + '</h3>',
                    '<table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr style="' + REPORT_PDF_TABLE_HEAD_STYLE + '">',
                    '<th style="' + REPORT_PDF_CELL_STYLE + '">الشهر</th><th style="' + REPORT_PDF_CELL_STYLE + '">النوع</th>',
                    '<th style="' + REPORT_PDF_CELL_STYLE + '">المبلغ</th><th style="' + REPORT_PDF_CELL_STYLE + '">السبب</th>',
                    '</tr></thead><tbody>',
                    statement.adjustments.map(adjustment => [
                        '<tr>',
                        statementPdfCell(esc(displayMonth(adjustment.month))),
                        statementPdfCell(esc(adjustment.kindLabel)),
                        statementPdfCell(fmtMoney(adjustment.amountCents / 100), 'color:#b45309;font-weight:700'),
                        statementPdfCell(esc(adjustment.reason || '—')),
                        '</tr>'
                    ].join('')).join(''),
                    '</tbody></table></section>'
                ].join('')
                : '',
            statementPriorBalancePdfSection(statement)
        ]
        : [];

    const generatedAtLabel = reportPdfDate(statement.generatedAt);
    return [
        reportPdfDocumentOpen(),
        reportPdfHeader([
            'كشف حساب مالك — ', esc(resident.name)
        ], [
            'شقة ', esc(resident.apartmentNumber || '—'), resident.floor ? ' • ' + esc(floorBandLabel(resident.floor)) : '',
            ' • الفترة: ', esc(displayMonth(statement.rangeLabel)),
            statement.purposeFilter ? ' • الغرض: ' + esc(statement.purposeLabel) : '',
            // الأساس باسمه وشرحه، من نفس المصدر المشترك — الـPDF بيبني ترويسة منفصلة، فالسطر بيتكرر هنا.
            ' • ', esc(typeof reportBasisLine === 'function' ? reportBasisLine('statement') : '')
        ]),
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">الملخص</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:11px"><tbody>',
        summaryRows,
        '</tbody></table></section>',
        ...monthsSection,
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">حركات المالك</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr style="' + REPORT_PDF_TABLE_HEAD_STYLE + '">',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">الشهر</th><th style="' + REPORT_PDF_CELL_STYLE + '">المبلغ</th>',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">الغرض</th><th style="' + REPORT_PDF_CELL_STYLE + '">طريقة الدفع</th><th style="' + REPORT_PDF_CELL_STYLE + '">الصندوق</th><th style="' + REPORT_PDF_CELL_STYLE + '">التاريخ</th>',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">ملاحظات</th></tr></thead><tbody>', paymentRows, '</tbody></table></section>',
        '<p style="' + REPORT_PDF_FOOTNOTE_STYLE + '">',
        showDues
            ? 'كل شهر محسوب بقيمة الاشتراك السارية فيه. تُحتسب دفعات التسوية على اتفاق التسوية المرتبط بها، ولا تُكرر ضمن مدفوع الاشتراك. هذا الكشف للقراءة فقط ولا يعدل أي بيانات.'
            : 'المستحق الشهري يخص الاشتراكات فقط، لذلك يعرض الكشف حركات الغرض المحدد دون جدول المستحقات. هذا الكشف للقراءة فقط ولا يعدل أي بيانات.',
        '</p>',
        reportPdfFooter(generatedAtLabel),
        '</div>'
    ].join('');
}

function renderUnitReportPdfHtml(statement) { return withRawDigits(() => renderUnitReportPdfHtmlBody(statement)); }
function renderUnitReportPdfHtmlBody(statement) {
    const resident = statement.resident;
    const currentMonth = getCurrentMonth();
    const currentRate = getSubscriptionAmountForMonth(resident, currentMonth);
    const currentRow = statement.months.find(row => row.month === currentMonth);
    const unpaidRows = statement.months.filter(row => row.remainingCents > 0);
    const profileRows = [
        ['رقم الشقة', esc(resident.apartmentNumber || '—')],
        ['الدور', esc(resident.floor || '—')],
        ['المالك', esc(resident.name || '—')],
        ['الهاتف', esc(resident.phone || 'غير مسجل')],
        ['تاريخ إضافة الوحدة', esc(formatDate(resident.createdAt) || '—')],
        ['قيمة الاشتراك الحالية', fmtMoney(currentRate)]
    ].map(([label, value]) => '<tr>' + statementPdfHeadCell(label) + statementPdfCell(value) + '</tr>').join('');
    const unpaidHtml = unpaidRows.length
        ? unpaidRows.map(row => '<tr>' + statementPdfCell(esc(displayMonth(row.month))) + statementPdfCell(fmtMoney(row.remainingCents / 100), 'color:#be123c;font-weight:700') + '</tr>').join('')
        : '<tr><td colspan="2" style="' + REPORT_PDF_EMPTY_CELL_BASE + '#047857">لا توجد أشهر غير مسددة.</td></tr>';
    const currentSummary = currentRow
        ? `${currentMonth}: مستحق ${fmtMoney(currentRow.dueCents / 100)}${currentRow.adjustmentCents ? ' • إعفاء/تخفيض ' + fmtMoney(currentRow.adjustmentCents / 100) : ''} • مدفوع ${fmtMoney(currentRow.paidCents / 100)} • متبقٍ ${fmtMoney(currentRow.remainingCents / 100)}`
        : 'لا يوجد استحقاق للشهر الحالي.';

    const generatedAtLabel = reportPdfDate(statement.generatedAt);
    return [
        reportPdfDocumentOpen(),
        reportPdfHeader([
            'تقرير وحدة — شقة ', esc(resident.apartmentNumber || '—')
        ], [
            esc(resident.name || '—'), resident.floor ? ' • ' + esc(floorBandLabel(resident.floor)) : '',
            ' • الفترة: ', esc(displayMonth(statement.rangeLabel)),
            // سطر الأساس: التقرير مالهوش شاشة، فالورق هو المكان الوحيد اللي بيظهر فيه.
            ' • ' + esc(reportBasisLine('statement'))
        ]),
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">بيانات الوحدة</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:11px"><tbody>', profileRows, '</tbody></table></section>',
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">الوضع المالي</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:11px"><tbody>',
        '<tr>', statementPdfHeadCell('إجمالي المستحق'), statementPdfCell(fmtMoney(statement.totals.dueCents / 100)), '</tr>',
        '<tr>', statementPdfHeadCell('إعفاء/تخفيض'), statementPdfCell(fmtMoney((statement.totals.adjustmentCents || 0) / 100), 'color:#b45309;font-weight:700'), '</tr>',
        '<tr>', statementPdfHeadCell('مدفوع الاشتراكات'), statementPdfCell(fmtMoney(statement.totals.paidCents / 100), 'color:#047857;font-weight:700'), '</tr>',
        '<tr>', statementPdfHeadCell('إجمالي حركات التحصيل'), statementPdfCell(fmtMoney(statement.totals.filteredPaidCents / 100), 'color:#047857;font-weight:700'), '</tr>',
        '<tr>', statementPdfHeadCell('إجمالي المتبقي'), statementPdfCell(fmtMoney(statement.totals.remainingCents / 100), 'font-weight:700'), '</tr>',
        '<tr>', statementPdfHeadCell('أشهر متأخرة'), statementPdfCell(fmtNum(statement.totals.arrearsMonths)), '</tr>',
        '</tbody></table>',
        '<p style="' + REPORT_PDF_SUMMARY_NOTE_STYLE + '">', esc(currentSummary), '</p></section>',
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">المتأخرات</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr style="' + REPORT_PDF_TABLE_HEAD_STYLE + '">',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">الشهر</th><th style="' + REPORT_PDF_CELL_STYLE + '">المتبقي</th>',
        '</tr></thead><tbody>', unpaidHtml, '</tbody></table></section>',
        statement.adjustments.length
            ? [
                '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">الإعفاءات والتخفيضات</h3>',
                '<table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr style="' + REPORT_PDF_TABLE_HEAD_STYLE + '">',
                '<th style="' + REPORT_PDF_CELL_STYLE + '">الشهر</th><th style="' + REPORT_PDF_CELL_STYLE + '">النوع</th>',
                '<th style="' + REPORT_PDF_CELL_STYLE + '">المبلغ</th><th style="' + REPORT_PDF_CELL_STYLE + '">السبب</th>',
                '</tr></thead><tbody>',
                statement.adjustments.map(adjustment => [
                    '<tr>',
                    statementPdfCell(esc(displayMonth(adjustment.month))),
                    statementPdfCell(esc(adjustment.kindLabel)),
                    statementPdfCell(fmtMoney(adjustment.amountCents / 100), 'color:#b45309;font-weight:700'),
                    statementPdfCell(esc(adjustment.reason || '—')),
                    '</tr>'
                ].join('')).join(''),
                '</tbody></table></section>'
            ].join('')
            : '',
        statementPriorBalancePdfSection(statement),
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">حساب الشهور</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr style="' + REPORT_PDF_TABLE_HEAD_STYLE + '">',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">الشهر</th><th style="' + REPORT_PDF_CELL_STYLE + '">المستحق</th>',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">إعفاء/تخفيض</th>',
        (statement.months.some(row => (row.priorBalanceCents || 0) > 0) ? '<th style="' + REPORT_PDF_CELL_STYLE + '">رصيد سابق</th>' : ''),
        '<th style="' + REPORT_PDF_CELL_STYLE + '">الصافي</th>',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">المدفوع</th><th style="' + REPORT_PDF_CELL_STYLE + '">المتبقي</th>',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">الحالة</th></tr></thead><tbody>', renderStatementMonthsPdfBody(statement), '</tbody></table></section>',
        '<section style="margin-bottom:18px"><h3 style="font-size:14px;margin:0 0 8px">حركات المالك</h3>',
        '<table style="width:100%;border-collapse:collapse;font-size:10px"><thead><tr style="' + REPORT_PDF_TABLE_HEAD_STYLE + '">',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">الشهر</th><th style="' + REPORT_PDF_CELL_STYLE + '">المبلغ</th>',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">الغرض</th><th style="' + REPORT_PDF_CELL_STYLE + '">طريقة الدفع</th><th style="' + REPORT_PDF_CELL_STYLE + '">الصندوق</th><th style="' + REPORT_PDF_CELL_STYLE + '">التاريخ</th>',
        '<th style="' + REPORT_PDF_CELL_STYLE + '">ملاحظات</th></tr></thead><tbody>', renderStatementPaymentsPdfBody(statement), '</tbody></table></section>',
        '<p style="' + REPORT_PDF_FOOTNOTE_STYLE + '">',
        'تقرير وحدة للقراءة فقط ولا يعدل أي بيانات. كل شهر محسوب بقيمة الاشتراك السارية فيه، والمدفوع هو المسجل على الشهر نفسه، ويعرض كل حركات الوحدة بغض النظر عن فلتر الغرض.',
        '</p>',
        reportPdfFooter(generatedAtLabel),
        '</div>'
    ].join('');
}

/**
 * إضافة صفوف تفصيل المقارنة لورقة التفاصيل في Excel (نفس بلوك الشاشة).
 * @param {Array<Array>} details
 * @param {Object|null} breakdown
 */
function appendComparisonBreakdownRows(details, breakdown) {
    if (!Array.isArray(details) || typeof comparisonBreakdownExportRows !== 'function') return;
    const rows = comparisonBreakdownExportRows(breakdown);
    if (!rows.length) return;
    details.push([]);
    details.push(['المقارنة بالتفصيل']);
    rows.forEach(row => details.push(row));
}

/**
 * قسم «المقارنة بالتفصيل» في PDF — نفس صفوف الشاشة وأرقامها.
 * @param {Object|null} breakdown
 * @returns {string}
 */
function comparisonBreakdownPdfSection(breakdown) {
    if (!breakdown || !Array.isArray(breakdown.rows) || !breakdown.rows.length) return '';
    const money = cents => (cents === null || cents === undefined ? '—' : fmtMoney(cents / 100));
    const signedMoney = cents => {
        if (cents === null || cents === undefined) return '—';
        if (!cents) return fmtMoney(0);
        return (cents > 0 ? '+' : '−') + fmtMoney(Math.abs(cents) / 100);
    };
    const rateOf = (row) => {
        const mark = row.smallBase ? '*' : '';
        if (row.status === 'new') return 'جديد';
        if (row.status === 'removed') return 'اتشال';
        if (row.rate === null || row.rate === undefined) return '—';
        return (row.rate > 0 ? '+' : row.rate < 0 ? '−' : '') + fmtNum(Math.abs(row.rate)) + '٪' + mark;
    };
    const bodyRows = breakdown.rows.map(row => '<tr>'
        + statementPdfCell(esc(row.label))
        + statementPdfCell(money(row.previousCents))
        + statementPdfCell(money(row.currentCents))
        + statementPdfCell(signedMoney(row.deltaCents))
        + statementPdfCell(rateOf(row))
        + '</tr>').join('');
    const totals = breakdown.totals || {};
    const footRow = [
        'الإجمالي',
        money(totals.previousCents),
        money(totals.currentCents),
        signedMoney((Number(totals.currentCents) || 0) - (Number(totals.previousCents) || 0)),
        rateOf({ status: 'both', rate: totals.rate, smallBase: totals.smallBase === true })
    ];
    const note = (breakdown.rowLabel || 'البند') + ' اللي مفيش في الفترة التانية بياخد «—» مش ٠، والنسبة بتبقى «جديد» أو «اتشال».'
        + (breakdown.hasSmallBase ? ' و* معناها إن أساس النسبة أقل من ١٠٠ ج.م، فالنسبة مضخّمة.' : '');
    return reportPdfSection('المقارنة بالتفصيل', reportPdfTable(
        [esc(breakdown.rowLabel), esc(breakdown.previousRange), esc(breakdown.currentRange), 'التغير', 'النسبة'],
        bodyRows,
        footRow
    ) + '<p style="' + REPORT_PDF_FOOTNOTE_STYLE + '">' + esc(note) + '</p>');
}

function renderPeriodReportPdfHtml(report) { return withRawDigits(() => renderPeriodReportPdfHtmlBody(report)); }
function renderPeriodReportPdfHtmlBody(report) {
    const showDues = report.showDues !== false;
    const totals = report.totals;
    const incomeStatLabel = report.cashAccountFilter ? 'تحصيل الصندوق' : report.residentFilter ? 'تحصيل الشقة' : 'تحصيل الغرض';
    const money = value => fmtMoney(value / 100);
    // نفس قاعدة الشاشة: العمودين في الـPDF بس لو التقرير عنده العدّادات.
    const pdfUnitCols = report.hasUnitCounts === true;
    const monthRows = showDues
        ? report.months.map(row => [
            '<tr>',
            statementPdfCell(esc(displayMonth(row.month))),
            statementPdfCell(money(row.expectedCents)),
            statementPdfCell(money(row.collectedCents), 'color:#047857;font-weight:700'),
            statementPdfCell(money(row.outstandingCents), row.outstandingCents ? 'color:#be123c;font-weight:700' : ''),
            ...(pdfUnitCols ? [statementPdfCell(fmtNum(row.paidUnits)), statementPdfCell(fmtNum(row.partialUnits)), statementPdfCell(fmtNum(row.unpaidUnits))] : []),
            statementPdfCell(formatPeriodRate(row.rate)),
            statementPdfCell(money(row.otherIncomeCents), row.otherIncomeCents ? 'color:#047857' : ''),
            statementPdfCell(money(row.expenseCents), 'color:#be123c'),
            statementPdfCell(money(row.netCents), row.netCents >= 0 ? 'color:#047857;font-weight:700' : 'color:#be123c;font-weight:700'),
            '</tr>'
        ].join('')).join('')
        : report.months.map(row => [
            '<tr>',
            statementPdfCell(esc(displayMonth(row.month))),
            statementPdfCell(money(row.totalIncomeCents), 'color:#047857;font-weight:700'),
            statementPdfCell(fmtNum(row.movementCount)),
            statementPdfCell(money(row.expenseCents), 'color:#be123c'),
            statementPdfCell(money(row.netCents), row.netCents >= 0 ? 'color:#047857;font-weight:700' : 'color:#be123c;font-weight:700'),
            '</tr>'
        ].join('')).join('');
    const headers = showDues
        ? ['الشهر', 'المستحق', 'المحصّل', ...(totals.priorBalanceCents > 0 ? ['رصيد سابق مسدد'] : []), 'غير المحصّل', ...(pdfUnitCols ? ['شقق دفعت', 'شقق جزئي', 'شقق ما دفعتش'] : []), 'نسبة التحصيل', 'إيرادات أخرى', 'المصروف', 'الصافي']
        : ['الشهر', incomeStatLabel, 'عدد الحركات', 'المصروف', 'الصافي'];
    const footRow = showDues
        ? ['الإجمالي', money(totals.expectedCents), money(totals.collectedCents), ...(totals.priorBalanceCents > 0 ? [money(totals.priorBalanceCents)] : []), money(totals.outstandingCents), ...(pdfUnitCols ? [fmtNum(totals.paidUnits), fmtNum(totals.partialUnits), fmtNum(totals.unpaidUnits)] : []), formatPeriodRate(totals.rate), money(totals.otherIncomeCents), money(totals.expenseCents), money(totals.netCents)]
        : ['الإجمالي', money(totals.totalIncomeCents), fmtNum(totals.movementCount), money(totals.expenseCents), money(totals.netCents)];
    const summaryItems = showDues
        ? [
            { label: totals.adjustmentCents > 0 ? 'صافي المستحق' : 'إجمالي المستحق', cents: totals.expectedCents },
            ...(totals.adjustmentCents > 0 ? [{ label: 'إعفاء/تخفيض', cents: totals.adjustmentCents, tone: 'amber' }] : []),
            { label: 'المسدد', cents: totals.collectedCents + (totals.priorBalanceCents || 0), tone: 'emerald', details: [
                { label: 'منه نقدي', cents: totals.collectedCents },
                ...(totals.priorBalanceCents > 0 ? [{ label: 'منه رصيد سابق', cents: totals.priorBalanceCents }] : [])
            ] },
            { label: 'غير المحصّل', cents: totals.outstandingCents, tone: totals.outstandingCents ? 'rose' : 'emerald' },
            { label: 'نسبة التحصيل', text: formatPeriodRate(totals.rate) },
            ...(totals.advanceCents > 0 ? [{ label: 'مدفوع مقدمًا', cents: totals.advanceCents, tone: 'sky' }] : []),
            { label: 'إيرادات أخرى', cents: totals.otherIncomeCents },
            { label: 'المصروف', cents: totals.expenseCents, tone: 'rose' },
            { label: 'الصافي', cents: totals.netCents, tone: totals.netCents >= 0 ? 'emerald' : 'rose' }
        ]
        : [
            { label: incomeStatLabel, cents: totals.totalIncomeCents, tone: 'emerald' },
            { label: 'عدد الحركات', text: fmtNum(totals.movementCount) },
            { label: 'المصروف', cents: totals.expenseCents, tone: 'rose' },
            { label: 'الصافي', cents: totals.netCents, tone: totals.netCents >= 0 ? 'emerald' : 'rose' }
        ];
    const methodRows = report.methods.length
        ? report.methods.map(item => '<tr>' + statementPdfCell(esc(item.label)) + statementPdfCell(fmtNum(item.count)) + statementPdfCell(fmtMoney(item.cents / 100), 'color:#047857;font-weight:700') + statementPdfCell(item.share === null ? '—' : fmtNum(item.share) + '٪') + '</tr>').join('')
        : reportPdfEmptyRow(4, 'لا تحصيلات في هذه الفترة.');
    const purposeRows = (report.purposes || []).length
        ? report.purposes.map(item => '<tr>' + statementPdfCell(esc(item.label)) + statementPdfCell(fmtNum(item.count)) + statementPdfCell(fmtMoney(item.cents / 100), 'color:#047857;font-weight:700') + '</tr>').join('')
        : reportPdfEmptyRow(3, 'لا تحصيلات في هذه الفترة.');
    const purposeMonthLabels = Object.keys(totals.purposeCents || {})
        .sort((a, b) => (totals.purposeCents[b] || 0) - (totals.purposeCents[a] || 0));
    const purposeMonthRows = purposeMonthLabels.length
        ? report.months.map(row => '<tr>' + statementPdfCell(esc(displayMonth(row.month)))
            + purposeMonthLabels.map(label => statementPdfCell(fmtMoney(((row.purposeCents || {})[label] || 0) / 100))).join('')
            + statementPdfCell(fmtMoney(row.totalIncomeCents / 100), 'color:#047857;font-weight:700') + '</tr>').join('')
        : reportPdfEmptyRow(purposeMonthLabels.length + 2, 'لا تحصيلات في هذه الفترة.');
    const generatedAtLabel = reportPdfDate(report.generatedAt);
    return [
        reportPdfDocumentOpen(),
        reportPdfHeader([
            'تقرير الفترة — ', esc(displayMonth(report.rangeLabel)),
            report.purposeFilter ? ' • الغرض: ' + esc(report.purposeLabel) : '',
            report.cashAccountFilter ? ' • الصندوق: ' + esc(report.cashAccountLabel) : '',
            report.residentFilter ? ' • الشقة: ' + esc(report.residentLabel) : ''
        ], [
            'المدير: ', esc(resolveManagerName()),
            ' • تم الإنشاء ', esc(generatedAtLabel),
            // الأساس باسمه وشرحه في رأس المطبوع، زي الشاشة بالحرف.
            ' • ' + esc(reportBasisLine('period'))
        ]),
        reportPdfSection('الملخص', reportPdfSummaryTable(summaryItems)),
        reportPdfSection('الأرقام الشهرية', reportPdfTable(headers, monthRows, footRow)),
        purposeMonthLabels.length
            ? reportPdfSection('التحصيل حسب الغرض شهرًا بشهر', reportPdfTable(['الشهر', ...purposeMonthLabels.map(label => esc(label)), 'إجمالي الشهر'], purposeMonthRows,
                ['الإجمالي', ...purposeMonthLabels.map(label => fmtMoney((totals.purposeCents[label] || 0) / 100)), fmtMoney(totals.totalIncomeCents / 100)]))
            : '',
        reportPdfSection('التحصيل حسب الغرض', reportPdfTable(['الغرض', 'عدد الحركات', 'المبلغ'], purposeRows)),
        comparisonBreakdownPdfSection(periodReportComparisonBreakdown),
        reportPdfSection('التحصيل حسب الطريقة', reportPdfTable(['الطريقة', 'عدد الحركات', 'المبلغ', 'النسبة'], methodRows)),
        '<p style="' + REPORT_PDF_FOOTNOTE_STYLE + '">',
        'كل شهر محسوب بسعر الاشتراك السارية فيه وحصيلته من حركات الشهر نفسه. نسبة تزيد على 100% تعني تحصيلًا أعلى من مستحق الشهر. نسبة التحصيل = المسدد على المستحق ÷ صافي المستحق. هذا التقرير للقراءة فقط ولا يعدل أي بيانات.',
        '</p>',
        reportPdfFooter(generatedAtLabel),
        '</div>'
    ].join('');
}

function renderExpensesReportPdfHtml(report) { return withRawDigits(() => renderExpensesReportPdfHtmlBody(report)); }
function renderExpensesReportPdfHtmlBody(report) {
    const totals = report.totals;
    const money = value => fmtMoney(value / 100);
    const shareCell = row => statementPdfCell(row.share === null || row.share === undefined ? '—' : fmtNum(row.share) + '٪');
    const monthRows = report.months.map(row => [
        '<tr>',
        statementPdfCell(esc(displayMonth(row.month))),
        statementPdfCell(fmtNum(row.count)),
        statementPdfCell(money(row.expenseCents), 'color:#be123c;font-weight:700'),
        shareCell(row),
        '</tr>'
    ].join('')).join('');
    const categoryRows = report.categories.length
        ? report.categories.map(item => '<tr>' + statementPdfCell(esc(item.label)) + statementPdfCell(fmtNum(item.count)) + statementPdfCell(money(item.cents), 'color:#be123c;font-weight:700') + statementPdfCell(item.share === null ? '—' : fmtNum(item.share) + '٪') + '</tr>').join('')
        : reportPdfEmptyRow(4, 'لا يوجد');
    const fundRows = report.funds.length
        ? report.funds.map(item => '<tr>' + statementPdfCell(esc(item.label)) + statementPdfCell(fmtNum(item.count)) + statementPdfCell(money(item.cents), 'color:#be123c;font-weight:700') + statementPdfCell(item.share === null ? '—' : fmtNum(item.share) + '٪') + '</tr>').join('')
        : reportPdfEmptyRow(4, 'لا يوجد');
    const detailRows = report.list.length
        ? report.list.map(expense => '<tr>' + statementPdfCell(esc(reportPdfDate(expense.date) || '—')) + statementPdfCell(esc(displayMonth(expense.month))) + statementPdfCell(esc(expense.title)) + statementPdfCell(esc(getExpenseCategoryValue(expense))) + statementPdfCell(esc(reportCashAccountLabel(expense.cashAccountCode))) + statementPdfCell(money(toCents(expense.amount)), 'color:#be123c;font-weight:700') + statementPdfCell(esc(expense.notes || '—')) + '</tr>').join('')
        : reportPdfEmptyRow(7, 'لا يوجد');
    const matrixLabels = (report.categoryMonth && report.categoryMonth.labels) || [];
    const categoryMonthRows = matrixLabels.length
        ? report.categoryMonth.rows.map(row => '<tr>' + statementPdfCell(esc(displayMonth(row.month)))
            + matrixLabels.map(label => statementPdfCell(money(row.byCategory[label] || 0))).join('')
            + statementPdfCell(money(row.totalCents), 'color:#be123c;font-weight:700') + '</tr>').join('')
        : reportPdfEmptyRow(matrixLabels.length + 2, 'لا يوجد');
    const summaryItems = [
        { label: 'إجمالي المصروف', cents: totals.expenseCents, tone: 'rose' },
        { label: 'عدد الحركات', text: fmtNum(totals.count) },
        { label: 'متوسط الشهر', cents: totals.averageCents },
        { label: 'أشهر فيها مصروف', text: fmtNum(totals.monthCount) }
    ];
    const generatedAtLabel = reportPdfDate(report.generatedAt);
    return [
        reportPdfDocumentOpen(),
        reportPdfHeader([
            'تقرير المصروفات — ', esc(displayMonth(report.rangeLabel)),
            report.cashAccountFilter ? ' • الصندوق: ' + esc(report.cashAccountLabel) : '',
            report.categoryFilter ? ' • التصنيف: ' + esc(report.categoryLabel) : ''
        ], [
            'المدير: ', esc(resolveManagerName()),
            ' • تم الإنشاء ', esc(generatedAtLabel),
            // الأساس باسمه وشرحه في رأس المطبوع، زي الشاشة بالحرف.
            ' • ' + esc(reportBasisLine('expenses'))
        ]),
        reportPdfSection('الملخص', reportPdfSummaryTable(summaryItems)),
        reportPdfSection('المصروف حسب التصنيف', reportPdfTable(['التصنيف', 'عدد الحركات', 'المبلغ', 'النسبة'], categoryRows)),
        comparisonBreakdownPdfSection(expensesReportComparisonBreakdown),
        reportPdfSection('المصروف حسب الصندوق', reportPdfTable(['الصندوق', 'عدد الحركات', 'المبلغ', 'النسبة'], fundRows)),
        matrixLabels.length
            ? reportPdfSection('المصروف حسب التصنيف شهرًا بشهر', reportPdfTable(['الشهر', ...matrixLabels.map(label => esc(label)), 'إجمالي الشهر'], categoryMonthRows,
                ['الإجمالي', ...matrixLabels.map(label => {
                    const item = report.categories.find(category => category.label === label);
                    return money(item ? item.cents : 0);
                }), money(totals.expenseCents)]))
            : '',
        reportPdfSection('الأرقام الشهرية', reportPdfTable(['الشهر', 'عدد الحركات', 'المصروف', 'نسبته من الفترة'], monthRows, ['الإجمالي', fmtNum(totals.count), money(totals.expenseCents), totals.expenseCents > 0 ? '100%' : '—'])),
        reportPdfSection('تفاصيل المصروفات', reportPdfTable(['التاريخ', 'الشهر', 'البيان', 'التصنيف', 'الصندوق', 'المبلغ', 'ملاحظات'], detailRows)),
        '<p style="' + REPORT_PDF_FOOTNOTE_STYLE + '">',
        'تقرير للقراءة فقط ولا يعدل أي بيانات. المصروفات محسوبة على شهر استحقاقها المسجل.',
        '</p>',
        reportPdfFooter(generatedAtLabel),
        '</div>'
    ].join('');
}

function renderAdjustmentsReportPdfHtml(report) { return withRawDigits(() => renderAdjustmentsReportPdfHtmlBody(report)); }
function renderAdjustmentsReportPdfHtmlBody(report) {
    const totals = report.totals;
    const money = value => fmtMoney(value / 100);
    const shareCell = row => statementPdfCell(row.share === null || row.share === undefined ? '—' : fmtNum(row.share) + '٪');
    const monthRows = report.months.map(row => [
        '<tr>',
        statementPdfCell(esc(displayMonth(row.month))),
        statementPdfCell(fmtNum(row.count)),
        statementPdfCell(money(row.amountCents), 'color:#b45309;font-weight:700'),
        shareCell(row),
        '</tr>'
    ].join('')).join('');
    const kindRows = report.kinds.length
        ? report.kinds.map(item => '<tr>' + statementPdfCell(esc(item.label)) + statementPdfCell(fmtNum(item.count)) + statementPdfCell(money(item.cents), 'color:#b45309;font-weight:700') + statementPdfCell(item.share === null ? '—' : fmtNum(item.share) + '٪') + '</tr>').join('')
        : reportPdfEmptyRow(4, 'لا يوجد');
    const detailRows = report.list.length
        ? report.list.map(item => '<tr>' + statementPdfCell(esc(item.apartmentNumber)) + statementPdfCell(esc(item.residentName)) + statementPdfCell(esc(item.kindLabel)) + statementPdfCell(esc(displayMonth(item.month))) + statementPdfCell(money(item.amountCents), 'color:#b45309;font-weight:700') + statementPdfCell(esc(item.reason || '—')) + '</tr>').join('')
        : reportPdfEmptyRow(6, 'لا يوجد');
    const summaryItems = [
        { label: 'إجمالي الإعفاءات والتخفيضات', cents: totals.amountCents, tone: 'amber' },
        { label: 'عدد التسجيلات', text: fmtNum(totals.count) },
        { label: 'الشقق المستفيدة', text: fmtNum(totals.residentCount) },
        { label: 'أشهر مشمولة', text: fmtNum(totals.monthCount) }
    ];
    const generatedAtLabel = reportPdfDate(report.generatedAt);
    return [
        reportPdfDocumentOpen(),
        reportPdfHeader([
            'تقرير الإعفاءات والتخفيضات — ', esc(displayMonth(report.rangeLabel)),
            report.residentFilter ? ' • الشقة: ' + esc(report.residentLabel) : '',
            report.kindFilter ? ' • النوع: ' + esc(report.kindLabel) : ''
        ], [
            'المدير: ', esc(resolveManagerName()),
            ' • تم الإنشاء ', esc(generatedAtLabel),
            // الأساس باسمه وشرحه في رأس المطبوع، زي الشاشة بالحرف.
            ' • ' + esc(reportBasisLine('adjustments'))
        ]),
        reportPdfSection('الملخص', reportPdfSummaryTable(summaryItems)),
        reportPdfSection('التوزيع حسب النوع', reportPdfTable(['النوع', 'عدد التسجيلات', 'المبلغ', 'النسبة'], kindRows)),
        reportPdfSection('الأرقام الشهرية', reportPdfTable(['الشهر', 'عدد التسجيلات', 'المبلغ', 'نسبته من الفترة'], monthRows, ['الإجمالي', fmtNum(totals.count), money(totals.amountCents), totals.amountCents > 0 ? '100%' : '—'])),
        reportPdfSection('تفاصيل الإعفاءات والتخفيضات', reportPdfTable(['الشقة', 'المالك', 'النوع', 'الشهر', 'المبلغ', 'السبب'], detailRows)),
        '<p style="' + REPORT_PDF_FOOTNOTE_STYLE + '">',
        'تقرير للقراءة فقط ولا يعدل أي بيانات. تُخصم الإعفاءات والتخفيضات من مستحق الشهر المسجل فيه الاستحقاق.',
        '</p>',
        reportPdfFooter(generatedAtLabel),
        '</div>'
    ].join('');
}

/** Image export: content up to this many pages tall is scaled onto one page. */
const REPORT_IMAGE_FIT_MAX_PAGES = 1.7;
/** @type {'pdf' | 'image'} */
let reportExportMode = 'pdf';

/** A5 reports with this many columns or more print on a landscape sheet; the font is never shrunk. */
const REPORT_LANDSCAPE_MIN_COLUMNS = 7;

/** Widest header row among the tables of a report (markup string or detached sheet). */
function reportMaxTableColumns(source) {
    let host = source;
    if (typeof source === 'string') {
        if (typeof document === 'undefined') return 0;
        host = document.createElement('div');
        host.innerHTML = source;
    }
    if (!host || typeof host.querySelectorAll !== 'function') return 0;
    let max = 0;
    Array.from(host.querySelectorAll('thead tr')).forEach(row => {
        const count = Array.from(row.children).reduce((sum, cell) => sum + (Number(cell.getAttribute && cell.getAttribute('colspan')) || 1), 0);
        if (count > max) max = count;
    });
    return max;
}

/**
 * Paper for one report: the chosen size, turned landscape on A5 when the report has
 * REPORT_LANDSCAPE_MIN_COLUMNS or more columns so no column is clipped. A4 stays portrait.
 */
function reportExportPaperFor(source) {
    const paper = reportExportPaper();
    if (paper.key === 'A5' && reportMaxTableColumns(source) >= REPORT_LANDSCAPE_MIN_COLUMNS) {
        return { key: paper.key, w: paper.h, h: paper.w, landscape: true };
    }
    return paper;
}

/**
 * التسمية اللي المستخدم بيشوفها جنب اختيار الورق: نفس قرار المولّد بالحرف (reportExportPaperFor)،
 * فمفيش تسمية مكتوبة بالإيد تقدر تكدب على اتجاه الـPDF الفعلي.
 */
function reportExportPaperLabel(source) {
    const paper = reportExportPaperFor(source);
    const size = typeof toArabicDigits === 'function' ? toArabicDigits(paper.key) : paper.key;
    return `${size} ${paper.landscape ? 'عرضي' : 'طولي'}`;
}

/** الشيت الظاهر دلوقتي في تبويب التقارير، لو فيه جدول؛ مصدر حساب التسمية. */
function currentReportPaperSource() {
    if (typeof document === 'undefined') return null;
    const tab = document.getElementById('tab-reports');
    if (!tab) return null;
    const candidates = tab.querySelectorAll('.report-preview, [id$="Preview"], [id$="ReportContainer"]');
    for (const el of Array.from(candidates)) {
        if (!el || !(el instanceof HTMLElement) || el.offsetParent === null) continue;
        if (reportMaxTableColumns(el) > 0) return el;
    }
    return null;
}

/** يحدّث التسمية المعروضة؛ بيتنادى بعد أي معاينة تغيّر التقرير أو تغيير حجم الورق. */
function refreshReportPaperLabel() {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('printPaperActual');
    if (!el) return;
    const source = currentReportPaperSource();
    const label = source ? reportExportPaperLabel(source) : '';
    if (el.textContent !== label) el.textContent = label;
}

/** Style the detached sheet for its report and remember the orientation for the render step. */
function applyReportExportSheet(root, markup, paperOverride) {
    // الورقة بتتقرر من نفس الشيت اللي المستخدم شايفه (المعاينة) لو موجود، فاللي مكتوب جنب
    // «حجم الورق» والورق المطبوع والملف اللي بينزل كلهم قرار واحد. لو مفيش معاينة (تصدير من
    // غير شاشة) بنقرر من الـmarkup نفسه.
    const probe = paperOverride || (typeof currentReportPaperSource === 'function' ? currentReportPaperSource() : null) || markup;
    const paper = reportExportPaperFor(probe);
    root.style.cssText = reportExportRootCss(paper);
    if (paper.landscape) root.dataset.reportLandscape = '1';
    else delete root.dataset.reportLandscape;
    return paper;
}

/** Inline style for the detached export sheet: content width = paper width minus margins. */
function reportExportRootCss(paperArg) {
    const paper = paperArg || reportExportPaper();
    const width = paper.w - 2 * REPORT_EXPORT_MARGIN_MM + (paper.key === 'A4' ? 2 : 0);
    return 'width:' + width + 'mm;padding:' + REPORT_EXPORT_MARGIN_MM + 'mm;box-sizing:border-box;background:' + REPORT_PDF_PALETTE.surface + ';z-index:-1';
}

/**
 * The sheet sits in normal flow inside an off-screen stage: html2pdf measures a copy of it,
 * and a position:fixed sheet measures as zero height (blank output).
 * @param {HTMLElement} root
 */
function mountReportExportRoot(root) {
    const stage = document.createElement('div');
    stage.dataset.reportExportStage = 'true';
    stage.setAttribute('aria-hidden', 'true');
    stage.style.cssText = 'position:fixed;top:0;left:-10000px;pointer-events:none';
    stage.appendChild(root);
    document.body.appendChild(stage);
    // html2canvas drops plain spaces between Arabic words in table cells; a no-break space survives. Long text keeps normal spaces so it can wrap.
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if ((node.nodeValue || '').length <= 28 && /[\u0600-\u06FF]/.test(node.nodeValue || '')) node.nodeValue = (node.nodeValue || '').replace(/ /g, '\u00a0');
    }
    wrapClippedReportHeadCells(root);
}

/**
 * A header cell of a fixed-layout table (the answer tiles) whose label no longer fits on one line
 * is split in two lines at the space nearest its middle. Labels that fit are left untouched and
 * the font size never changes.
 * @param {HTMLElement} root
 */
function wrapClippedReportHeadCells(root) {
    root.querySelectorAll('table').forEach(table => {
        if (!table.style || table.style.tableLayout !== 'fixed') return;
        table.querySelectorAll('th').forEach(cell => {
            if (cell.scrollWidth <= cell.clientWidth + 1) return;
            const node = Array.from(cell.childNodes).find(child => child.nodeType === 3 && /[\s\u00a0]/.test(child.nodeValue || ''));
            if (!node) return;
            const text = node.nodeValue || '';
            const middle = text.length / 2;
            let cut = -1;
            for (let index = 0; index < text.length; index += 1) {
                if (/[\s\u00a0]/.test(text[index]) && (cut < 0 || Math.abs(index - middle) < Math.abs(cut - middle))) cut = index;
            }
            if (cut < 0) return;
            const holder = document.createDocumentFragment();
            holder.appendChild(document.createTextNode(text.slice(0, cut)));
            holder.appendChild(document.createElement('br'));
            holder.appendChild(document.createTextNode(text.slice(cut + 1)));
            node.replaceWith(holder);
        });
    });
}

/** @param {HTMLElement} root */
function removeReportExportRoot(root) {
    const stage = root.parentElement;
    root.remove();
    if (stage && stage.dataset && stage.dataset.reportExportStage) stage.remove();
}


/** Run an existing "export PDF" action but save page images (PNG) instead of a PDF. */
async function exportReportAsImage(pdfExportAction) {
    if (typeof pdfExportAction !== 'function') return;
    reportExportMode = 'image';
    try { await pdfExportAction(); } finally { reportExportMode = 'pdf'; }
}

/**
 * Pick row-safe page cuts so a table row is never sliced in half.
 * @param {HTMLElement} root
 * @param {number} pageHeightPx page height in the root's CSS pixels
 * @returns {number[]} cut positions (CSS px from the top of root), ending with the total height
 */
function planReportImageCuts(root, pageHeightPx) {
    const top = root.getBoundingClientRect().top;
    const total = root.scrollHeight;
    const bottoms = Array.from(root.querySelectorAll('tr, h1, h2, h3, section, table'))
        .map(el => el.getBoundingClientRect().bottom - top)
        .filter(value => value > 0 && value < total)
        .sort((a, b) => a - b);
    // Sections marked data-pdf-page-start always begin a new page.
    const forced = Array.from(root.querySelectorAll('[data-pdf-page-start]'))
        .map(el => el.getBoundingClientRect().top - top)
        .filter(value => value > 1 && value < total - 1)
        .sort((a, b) => a - b);
    const cuts = [];
    let start = 0;
    while (total - start > pageHeightPx + 1 || forced.some(value => value > start + 1)) {
        const limit = start + pageHeightPx;
        const forcedCut = forced.find(value => value > start + 1 && value <= limit + 1);
        const safe = bottoms.filter(value => value <= limit && value > start + pageHeightPx * 0.4).pop();
        const cut = forcedCut || safe || limit;
        cuts.push(cut);
        start = cut;
    }
    cuts.push(total);
    return cuts;
}

function downloadReportImageBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
}

/**
 * Render the detached export sheet to high-resolution PNG files, one per page.
 * The scale is capped so old phones do not run out of memory.
 * @param {HTMLElement} root
 * @param {string} pdfFilename
 * @returns {Promise<number>} number of images saved
 */
async function saveReportRootAsImages(root, pdfFilename) {
    normalizeReportPaperSeparators(root);
    flattenReportPdfColors(root);
    const paper = reportPaperForRoot(root);
    const widthPx = root.getBoundingClientRect().width;
    const pageHeightPx = widthPx * paper.h / paper.w;
    const cuts = planReportImageCuts(root, pageHeightPx);
    const totalPx = widthPx * root.scrollHeight;
    const scale = Math.max(1.5, Math.min(3, Math.sqrt(16000000 / totalPx)));
    /** @type {HTMLCanvasElement | null} */
    let canvas = null;
    await /** @type {any} */ (window).html2pdf().set({
        margin: REPORT_EXPORT_MARGIN_MM,
        jsPDF: reportExportJsPdfOptions(paper),
        html2canvas: { scale, useCORS: true, backgroundColor: REPORT_PDF_PALETTE.surface, logging: false, scrollX: 0, scrollY: 0, onclone: flattenReportCloneColors }
    }).from(root).toCanvas().then(function () { canvas = this.prop.canvas; });
    if (!canvas || !canvas.width || !canvas.height) throw new Error('report_image_generation_failed');
    const base = pdfFilename.replace(/\.pdf$/i, '');
    // A report that spills only a little onto a second page is shrunk onto one page, so the image stays a single sheet.
    const pageCanvasHeight = Math.round((canvas.width * paper.h) / paper.w);
    if (cuts.length > 1 && canvas.height <= pageCanvasHeight * REPORT_IMAGE_FIT_MAX_PAGES && !root.querySelector('[data-pdf-page-start]')) {
        const fit = pageCanvasHeight / canvas.height;
        const single = document.createElement('canvas');
        single.width = canvas.width;
        single.height = pageCanvasHeight;
        const singleContext = single.getContext('2d');
        singleContext.fillStyle = REPORT_PDF_PALETTE.surface;
        singleContext.fillRect(0, 0, single.width, single.height);
        const drawWidth = Math.round(canvas.width * fit);
        singleContext.drawImage(canvas, 0, 0, canvas.width, canvas.height, canvas.width - drawWidth, 0, drawWidth, pageCanvasHeight);
        const singleBlob = await new Promise(resolve => single.toBlob(resolve, 'image/png'));
        if (!singleBlob) throw new Error('report_image_generation_failed');
        downloadReportImageBlob(singleBlob, `${base}_${paper.key}.png`);
        return 1;
    }
    let start = 0;
    for (let index = 0; index < cuts.length; index += 1) {
        const y0 = Math.round(start * scale);
        const y1 = Math.min(canvas.height, Math.round(cuts[index] * scale));
        const height = Math.max(1, y1 - y0);
        const page = document.createElement('canvas');
        page.width = canvas.width;
        page.height = Math.round(Math.max(height, (canvas.width * paper.h) / paper.w));
        const context = page.getContext('2d');
        context.fillStyle = REPORT_PDF_PALETTE.surface;
        context.fillRect(0, 0, page.width, page.height);
        context.drawImage(canvas, 0, y0, canvas.width, height, 0, 0, canvas.width, height);
        const blob = await new Promise(resolve => page.toBlob(resolve, 'image/png'));
        if (!blob) throw new Error('report_image_generation_failed');
        downloadReportImageBlob(blob, cuts.length > 1 ? `${base}_${paper.key}_p${index + 1}.png` : `${base}_${paper.key}.png`);
        if (index < cuts.length - 1) await new Promise(resolve => window.setTimeout(resolve, 250));
        start = cuts[index];
    }
    return cuts.length;
}

/** Add an image button beside every PDF button and keep its enabled state in sync. */
/** Phone card view of wide tables: copy each column title onto its cells so CSS can show it above the value. */
function labelSheetCards(scope) {
    scope.querySelectorAll('.sheet-cards:not([data-labelled]), .owner-summary-cards:not([data-labelled])').forEach(function (wrap) {
        const titles = Array.from(wrap.querySelectorAll('thead th')).map(function (th) { return (th.textContent || '').trim(); });
        if (!titles.length) return;
        wrap.querySelectorAll('tr').forEach(function (row) {
            Array.from(row.children).forEach(function (cell, index) { if (titles[index]) cell.setAttribute('data-label', titles[index]); });
        });
        wrap.setAttribute('data-labelled', '1');
    });
}
(function watchSheetCards() {
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    let queued = false;
    const start = function () {
        new MutationObserver(function () {
            if (queued) return;
            queued = true;
            window.requestAnimationFrame(function () { queued = false; labelSheetCards(document.body); });
        }).observe(document.body, { childList: true, subtree: true });
    };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();


function reportPdfButtonAction(pdfButton) {
    return (pdfButton.getAttribute('data-action') || '').trim();
}

const REPORT_IMAGE_LABEL_VERBS = /^(تنزيل|طباعة|تصدير|حفظ|معاينة|فتح)/;

function reportImageButtonLabel(pdfButton) {
    const text = pdfButton.textContent.replace(/\s+/g, ' ').trim();
    const subject = text.replace(/PDF/gi, ' ').replace(/\(?\s*صورة\s*\)?/g, ' ').replace(/\s+/g, ' ').trim();
    // الاسم لازم يبقى مفهوم لوحده، وده اللي قايمة «تصدير» بتقراه.
    if (!subject || REPORT_IMAGE_LABEL_VERBS.test(subject)) return 'تنزيل صورة';
    return `تنزيل صورة · ${subject}`;
}

function initReportImageButtons() {
    // زر الصورة بيتولد جنب زر الـPDF. مراجعة الإقفال الشهري زرها اسمه monthlyClosePdfButton
    // (بينتهي بـPdfButton مش PdfBtn)، فكان التقرير الوحيد اللي من غير «تنزيل صورة».
    document.querySelectorAll('button[id$="PdfBtn"], button[id$="PdfButton"]').forEach(pdfButton => {
        if (!(pdfButton instanceof HTMLButtonElement) || document.getElementById(pdfButton.id + 'Image')) return;
        const action = reportPdfButtonAction(pdfButton);
        if (!action) return;
        const button = document.createElement('button');
        button.type = 'button';
        button.id = pdfButton.id + 'Image';
        button.className = pdfButton.className;
        // زر أساسي واحد بس في التقرير (تنزيل PDF): نسخة «صورة» بتاخد شكل المكوّن من غير الأساسي.
        if (button.classList.contains('ds-btn')) {
            button.classList.remove('ds-btn--primary');
            button.classList.add('ds-btn--secondary');
        }
        button.disabled = pdfButton.disabled;
        button.addEventListener('click', () => { exportReportAsImage(/** @type {any} */ (window)[action]); });
        button.innerHTML = '<i class="fa-solid fa-image" aria-hidden="true"></i> تنزيل صورة';
        // كل زر PDF بياخد زر صورة جنبه؛ لازم اسم مميّز عشان قائمة التصدير
        // ما تعرضش اختيارين مكتوب عليهم «صورة» مرة واحدة.
        button.setAttribute('aria-label', reportImageButtonLabel(pdfButton));
        button.title = reportImageButtonLabel(pdfButton);
        pdfButton.insertAdjacentElement('afterend', button);
        new MutationObserver(() => { button.disabled = pdfButton.disabled; })
            .observe(pdfButton, { attributes: true, attributeFilter: ['disabled'] });
    });
}
if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
    window.exportReportAsImage = exportReportAsImage;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initReportImageButtons);
    else initReportImageButtons();
}

/** توست ثابت لحد ما تصدير الملف يخلص (toast العادي بيختفي بعد ٢٫٥ ثانية). */
function showReportExportPending(message) {
    removeReportExportPending();
    const host = document.getElementById('toastContainer');
    if (!host) return;
    const el = document.createElement('div');
    el.id = 'reportExportPendingToast';
    el.className = 'toast ds-toast ds-toast--info pointer-events-none';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.textContent = message;
    if (typeof placeToastBelowHeader === 'function') placeToastBelowHeader(host);
    host.appendChild(el);
}

function removeReportExportPending() {
    const el = document.getElementById('reportExportPendingToast');
    if (el) el.remove();
}

/**
 * حالة «جاري التحضير» للتصدير: تعطيل الخيار الظاهر في قائمة «تصدير» (المستخدم بيشوفه هو،
 * مش الزرار الأصلي المخفي) + الزرار الأصلي + مؤشر aria-busy على لوحة التقرير.
 * تصدير PDF بياخد ٥ ثواني على الكمبيوتر و٢٠ على موبايل بطيء؛ من غير مؤشر المستخدم
 * بيفتكر الضغطة ما اشتغلتش فيدوس تاني وتلات مرات.
 */
function setReportExportBusy(buttonId, busy) {
    const button = document.getElementById(buttonId);
    const panel = button && button.closest ? button.closest('.report-panel') : null;
    if (panel) {
        if (busy) panel.setAttribute('aria-busy', 'true');
        else panel.removeAttribute('aria-busy');
        // ممكن يكون فيه أكتر من زرار «تصدير» في اللوحة (نسخة البطاقة الحية + نسخة اللوحة)؛ نقفل الظاهر منهم كلهم.
        panel.querySelectorAll('[data-report-export-trigger]').forEach(trigger => {
            /** @type {HTMLButtonElement} */ (trigger).disabled = busy;
        });
    }
    document.querySelectorAll('.report-export-option[data-export-source-id="' + buttonId + '"]').forEach(option => {
        /** @type {HTMLButtonElement} */ (option).disabled = busy;
    });
}

/**
 * تصدير من غير معاينة مايسكتش: الزرار كان بيبان ميت (لا ملف ولا رسالة). رسالة واحدة
 * بتقول للمستخدم إن مفيش معاينة جاهزة وإيه اللي يعمله. مؤشر «جارٍ تحضير الملف…»
 * مالوش علاقة: ده بيظهر بعد ما التصدير يبدأ فعلاً، وإحنا هنا بنقف قبله.
 * @param {string} label
 */
/** سطر واحد جنب أزرار التصدير لما مالها بيانات: بدل ما الزرار يبقى ميت من غير تفسير. */
const REPORT_EXPORT_EMPTY_NOTE = 'مفيش بيانات في الشهر ده علشان يتصدّر.';

/**
 * الزرار بيفضل disabled زي ما هو (العقد القديم)، والفرق إن جنبه سطر بيقول السبب.
 * @param {HTMLButtonElement|null} button
 * @param {boolean} enabled
 */
function setReportExportButtonEnabled(button, enabled) {
    if (!button) return;
    button.disabled = !enabled;
    const row = button.parentElement;
    if (!row || typeof row.querySelector !== 'function' || typeof row.appendChild !== 'function') return;
    const existing = row.querySelector('.report-export-empty-note');
    if (enabled) { if (existing) existing.remove(); return; }
    if (existing) return;
    const note = document.createElement('p');
    note.className = 'report-export-empty-note';
    note.setAttribute('role', 'note');
    note.textContent = REPORT_EXPORT_EMPTY_NOTE;
    row.appendChild(note);
}

/** الأزرار اللي بتفتح disabled في الـHTML (مفيش معاينة لسه) بتاخد السطر أول ما البانل يتفتح. */
function reportExportEmptyNoteWire() {
    document.querySelectorAll('button[id$="PdfBtn"], button[id$="CsvBtn"], button[id$="ExcelBtn"], button[id$="PdfButton"], button[data-action^="export"]')
        .forEach(node => {
            const button = /** @type {HTMLButtonElement} */ (node);
            if (button.disabled) setReportExportButtonEnabled(button, false);
        });
}

function reportExportNoPreviewNotice(label) {
    toast('مفيش معاينة جاهزة لتصدير ' + label + '. اعمل معاينة لفترة فيها بيانات، وبعدين جرّب التصدير تاني.', 'error');
}

async function downloadStatementPdf(html, filename, buttonId, successMessage, logLabel, isPreviewValid) {
    let root = null;
    const button = /** @type {HTMLButtonElement} */ (document.getElementById(buttonId));
    if (button) button.disabled = true;
    setReportExportBusy(buttonId, true);
    showReportExportPending('جارٍ تحضير الملف…');
    try {
        await ensurePdfLibrary();
        await loadReportPdfFonts();

        root = document.createElement('section');
        root.dir = 'rtl';
        root.lang = 'ar';
        // الورقة اللي اتقررت للشيت هي نفسها اللي المولّد بيستخدمها، فالاتجاه اللي المستخدم شايفه
        // في التسمية هو اتجاه الـPDF الفعلي (قبل كده كان المولّد بيستنتج الاتجاه من أبعاد العنصر).
        const paper = applyReportExportSheet(root, html);
        root.innerHTML = html;
        mountReportExportRoot(root);

        if (reportExportMode === 'image') {
            await saveReportRootAsImages(root, filename);
            toast('تم حفظ صورة التقرير.', 'success');
            return;
        }

        const pdfBlob = await renderReportRootToPdfBlob(root, filename, paper);

        if (!(pdfBlob instanceof Blob) || pdfBlob.type !== 'application/pdf' || pdfBlob.size < 100) {
            throw new Error('statement_pdf_generation_failed');
        }

        const url = URL.createObjectURL(pdfBlob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = filename;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
        removeReportExportPending();
        toast(successMessage, 'success');
    } catch (error) {
        console.error(logLabel, error);
        removeReportExportPending();
        toast('تعذر إنشاء الملف. حاول مرة أخرى، ولو استمرت المشكلة ابلّغ الدعم.', 'error');
    } finally {
        if (root) removeReportExportRoot(root);
        if (button && isPreviewValid()) /** @type {HTMLButtonElement} */ (button).disabled = false;
        setReportExportBusy(buttonId, false);
        removeReportExportPending();
    }
}

async function exportResidentStatementPdf() {
    if (!requireManager()) return;
    const statement = getResidentStatementSnapshot();
    if (!statement) { reportExportNoPreviewNotice('كشف حساب المالك'); return; }
    await downloadStatementPdf(
        renderResidentStatementPdfHtml(statement),
        `manzil_statement_${getStatementFileSlug(statement)}.pdf`,
        'statementPdfBtn',
        'تم إنشاء كشف الحساب PDF.',
        'Resident statement PDF export failed:',
        () => !!residentStatementSnapshot
    );
}

function buildUnitReportStatement(statement) {
    return buildResidentStatement(statement.resident.id) || statement;
}

async function exportUnitReportPdf() {
    if (!requireManager()) return;
    const statement = getResidentStatementSnapshot();
    if (!statement) { reportExportNoPreviewNotice('تقرير الوحدة'); return; }
    const unitStatement = buildUnitReportStatement(statement);
    await downloadStatementPdf(
        renderUnitReportPdfHtml(unitStatement),
        `manzil_unit_${getStatementFileSlug(unitStatement, false)}.pdf`,
        'unitReportPdfBtn',
        'تم إنشاء تقرير الوحدة PDF.',
        'Unit report PDF export failed:',
        () => !!residentStatementSnapshot
    );
}

function exportResidentStatementCsv() {
    if (!requireManager()) return;
    const statement = getResidentStatementSnapshot();
    if (!statement) { reportExportNoPreviewNotice('كشف حساب المالك'); return; }
    const showDues = statement.showDues !== false;
    const withPriorColumn = (statement.months || []).some(row => (row.priorBalanceCents || 0) > 0);
    const rows = showDues ? [['الشهر','المستحق','إعفاء/تخفيض',...(withPriorColumn ? ['رصيد سابق'] : []),'الصافي','المدفوع','المتبقي','الحالة']] : [];
    if (showDues) {
        statement.months.forEach(row => {
            rows.push([row.month, row.dueCents / 100, row.adjustmentCents / 100,
                ...(withPriorColumn ? [(row.priorBalanceCents || 0) / 100] : []),
                row.netDueCents / 100, (row.paidCents - (row.priorBalanceCents || 0)) / 100, row.remainingCents / 100, row.status.label]);
        });
        rows.push([]);
        if (statement.adjustments.length) {
            const adjustmentsTitle = statement.adjustments.some(adjustment => adjustment.kind === 'settlement')
                ? 'التسويات والإعفاءات والتخفيضات'
                : 'الإعفاءات والتخفيضات';
            rows.push([adjustmentsTitle,'الشهر','النوع','المبلغ','السبب']);
            statement.adjustments.forEach(adjustment => {
                rows.push(['تسوية', adjustment.month, adjustment.kindLabel, adjustment.amountCents / 100, adjustment.reason]);
            });
            rows.push([]);
        }
        if ((statement.priorBalanceSettlements || []).length) {
            rows.push(['تسويات رصيد سابق','الشهر','السبب','المبلغ']);
            statement.priorBalanceSettlements.forEach(adjustment => {
                rows.push(['تسوية رصيد سابق', adjustment.month, adjustment.reason, adjustment.amountCents / 100]);
            });
            /** @type {number} */
            let priorBalanceTotalCents = 0;
            statement.priorBalanceSettlements.forEach(adjustment => { priorBalanceTotalCents += adjustment.amountCents; });
            rows.push(['الإجمالي', '', '', /** @type {any} */ (priorBalanceTotalCents / 100)]);
            rows.push([]);
        }
    } else {
        rows.push(['الغرض', statement.purposeLabel]);
        rows.push([]);
    }
    rows.push(['الحركات','الشهر','المبلغ','الغرض','طريقة الدفع','الصندوق','التاريخ','ملاحظات']);
    statement.payments.forEach(payment => {
        rows.push(['تحصيل', payment.month, payment.amountCents / 100, payment.purpose, payment.method, payment.cashAccount, formatDate(payment.date) || '', paymentNoteLabel(payment.notes)]);
    });
    downloadCsv(`manzil_statement_${getStatementFileSlug(statement)}.csv`, exportRows(rows));
    toast('تم تصدير كشف الحساب','success');
}

/** Excel لكشف حساب المالك: نفس الموديل اللي الشاشة والـPDF والـCSV بياخدوا منه، مش إعادة حساب. */
function exportResidentStatementExcel() {
    if (!requireManager()) return;
    const statement = getResidentStatementSnapshot();
    if (!statement) { reportExportNoPreviewNotice('كشف حساب المالك'); return; }
    if (typeof exportReportWithDetailExcel !== 'function') return;
    const showDues = statement.showDues !== false;
    const withPriorColumn = (statement.months || []).some(row => (row.priorBalanceCents || 0) > 0);
    /** @type {any[][]} */
    const summary = [['البند', 'القيمة']];
    getResidentStatementSummaryItems(statement).forEach(item => {
        // item.cents هنا بالقروش فعلًا (زي ما الشاشة بتقسّم على ١٠٠)، فمفيش toCents تاني.
        summary.push([item.label, typeof item.text === 'string' ? item.text : item.cents / 100]);
    });
    /** @type {any[][]} */
    const details = [];
    if (showDues) {
        details.push(['الشهر', 'المستحق', 'إعفاء/تخفيض', ...(withPriorColumn ? ['رصيد سابق'] : []), 'الصافي', 'المدفوع', 'المتبقي', 'الحالة']);
        statement.months.forEach(row => {
            details.push([row.month, row.dueCents / 100, row.adjustmentCents / 100,
                ...(withPriorColumn ? [(row.priorBalanceCents || 0) / 100] : []),
                row.netDueCents / 100, (row.paidCents - (row.priorBalanceCents || 0)) / 100, row.remainingCents / 100, row.status.label]);
        });
        details.push([]);
        if (statement.adjustments.length) {
            const adjustmentsTitle = statement.adjustments.some(adjustment => adjustment.kind === 'settlement')
                ? 'التسويات والإعفاءات والتخفيضات'
                : 'الإعفاءات والتخفيضات';
            details.push([adjustmentsTitle, 'الشهر', 'النوع', 'المبلغ', 'السبب']);
            statement.adjustments.forEach(adjustment => {
                details.push(['تسوية', adjustment.month, adjustment.kindLabel, adjustment.amountCents / 100, adjustment.reason]);
            });
            details.push([]);
        }
        if ((statement.priorBalanceSettlements || []).length) {
            details.push(['تسويات رصيد سابق', 'الشهر', 'السبب', 'المبلغ']);
            /** @type {number} */
            let priorBalanceTotalCents = 0;
            statement.priorBalanceSettlements.forEach(adjustment => {
                priorBalanceTotalCents += adjustment.amountCents;
                details.push(['تسوية رصيد سابق', adjustment.month, adjustment.reason, adjustment.amountCents / 100]);
            });
            details.push(['الإجمالي', '', '', priorBalanceTotalCents / 100]);
            details.push([]);
        }
    } else {
        details.push(['الغرض', statement.purposeLabel]);
        details.push([]);
    }
    details.push(['الحركات', 'الشهر', 'المبلغ', 'الغرض', 'طريقة الدفع', 'الصندوق', 'التاريخ', 'ملاحظات']);
    statement.payments.forEach(payment => {
        details.push(['تحصيل', payment.month, payment.amountCents / 100, payment.purpose, payment.method, payment.cashAccount, formatDate(payment.date) || '', paymentNoteLabel(payment.notes)]);
    });
    exportReportWithDetailExcel(`manzil_statement_${getStatementFileSlug(statement)}`, `كشف حساب المالك - ${statement.resident.name} - ${state.buildingName || 'Manzil'}`, summary, details, {
        'الشقة': `${statement.resident.apartmentNumber || ''} — ${statement.resident.name}`,
        'الغرض': statement.purposeLabel,
        'أول شهر': statement.months[0]?.month || '',
        'آخر شهر': statement.months[statement.months.length - 1]?.month || '',
        'تاريخ الإنشاء': new Date()
    });
    toast('تم تصدير كشف الحساب إلى Excel', 'success');
}

/** القوالب الجاهزة: تحفظ فلاتر أي تقرير وتعيد تطبيقها بضغطة، وتبقى بعد إعادة تحميل الصفحة. */
const REPORT_TEMPLATE_LIMIT = 8;
function getReportTemplateControlIds(tab) {
    const config = REPORT_TEMPLATE_TABS[tab];
    if (!config) return [];
    const ids = (REPORT_FILTER_DESCRIPTORS[tab] || []).map(descriptor => descriptor.id);
    return config.preset ? [config.preset, ...ids] : ids;
}

/** يقرأ قيم فلاتر التقرير الحالية كما هي في الشاشة. */
function captureReportTemplateControls(tab) {
    /** @type {Record<string, string>} */
    const controls = {};
    getReportTemplateControlIds(tab).forEach(id => {
        const control = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (document.getElementById(id));
        if (control) controls[id] = String(control.value || '');
    });
    return controls;
}

/** يطبق قيم قالب على الفلاتر؛ الفترات السريعة تُحسب من الشهر الحالي لتبقى القوالب صالحة. */
function applyReportTemplateControls(tab, controls) {
    const config = REPORT_TEMPLATE_TABS[tab];
    if (!config || !controls || typeof controls !== 'object') return false;
    const presetValue = config.preset ? String(controls[config.preset] || '') : '';
    const usePreset = !!presetValue && presetValue !== 'custom';
    getReportTemplateControlIds(tab).forEach(id => {
        if (!(id in controls)) return;
        if (usePreset && /(From|To)$/.test(id)) return;
        const control = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (document.getElementById(id));
        if (!control) return;
        control.value = String(controls[id] || '');
    });
    if (usePreset || !config.range) config.apply();
    else config.range();
    renderReportFilterSummaries();
    return true;
}

function saveReportTemplateFromPanel(tab) {
    const panel = document.getElementById(getReportTemplatePanelId(tab));
    const input = /** @type {HTMLInputElement | null} */ (panel?.querySelector('[data-report-template-name]'));
    const name = String(input?.value || '').replace(/\s+/g, ' ').trim().slice(0, typeof REPORT_TEMPLATE_NAME_MAX === 'number' ? REPORT_TEMPLATE_NAME_MAX : 40);
    if (!name) { toast('أدخل اسم القالب', 'error'); return null; }
    const existing = getTemplatesForReport(tab);
    if (existing.some(tpl => tpl.name === name)) { toast('اسم القالب مستخدم، اختر اسمًا آخر', 'error'); return null; }
    if (existing.length >= REPORT_TEMPLATE_LIMIT) { toast('وصلت للحد الأقصى ' + REPORT_TEMPLATE_LIMIT + ' قوالب، احذف قالبًا أولًا', 'error'); return null; }
    const template = addReportTemplate(name, tab, { controls: captureReportTemplateControls(tab) });
    if (!template) return null;
    if (input) input.value = '';
    renderReportTemplateList(tab);
    toast('تم حفظ القالب', 'success');
    return template;
}

/** تطبيق قالب محفوظ على فلاتر التقرير. */
function applyTemplate(templateId) {
    const template = loadReportTemplates().find(tpl => tpl.id === templateId);
    if (!template || !REPORT_TEMPLATE_TABS[template.reportType]) { toast('تعذر العثور على القالب', 'error'); return false; }
    const tab = template.reportType;
    let controls = template.filters && template.filters.controls;
    if (!controls && tab === 'period') {
        // قوالب قديمة حُفظت قبل تعميم القوالب على كل التقارير.
        const legacy = template.filters || {};
        controls = {
            periodReportPreset: 'custom',
            periodReportFrom: legacy.fromMonth,
            periodReportTo: legacy.toMonth,
            periodReportPurpose: legacy.purposeFilter,
            periodReportCashAccount: legacy.cashAccountFilter,
            periodReportResident: legacy.residentFilter
        };
    }
    if (!applyReportTemplateControls(tab, controls)) { toast('تعذر تطبيق القالب', 'error'); return false; }
    toast('تم تطبيق القالب، اضغط معاينة', 'success');
    return true;
}

/** حذف قالب محفوظ */
function deleteTemplate(templateId) {
    const template = loadReportTemplates().find(tpl => tpl.id === templateId);
    if (!template || !deleteReportTemplate(templateId)) return false;
    toast('تم حذف القالب', 'success');
    renderReportTemplateList(template.reportType);
    return true;
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('click', event => {
        const target = /** @type {Element | null} */ (event && event.target);
        const button = /** @type {HTMLElement | null} */ (target?.closest?.('[data-report-template-save],[data-report-template-apply],[data-report-template-delete]'));
        if (!button) return;
        const panel = button.closest('[data-report-templates]');
        if (button.hasAttribute('data-report-template-save')) {
            if (panel) saveReportTemplateFromPanel(String(panel.getAttribute('data-report-templates')));
        } else if (button.hasAttribute('data-report-template-apply')) {
            applyTemplate(String(button.getAttribute('data-report-template-apply')));
        } else {
            deleteTemplate(String(button.getAttribute('data-report-template-delete')));
        }
    });
}

// Export report functions to window for inline event handlers
if (typeof window !== 'undefined') {
    window.setReportExportButtonEnabled = setReportExportButtonEnabled;
    window.reportExportEmptyNoteWire = reportExportEmptyNoteWire;
    window.REPORT_EXPORT_EMPTY_NOTE = REPORT_EXPORT_EMPTY_NOTE;
    window.generateLandlordReport = generateLandlordReport;
    window.printLandlordReport = printLandlordReport;
    window.exportLandlordReportPdf = exportLandlordReportPdf;
    window.exportToCSV = exportToCSV;
    window.exportLandlordReportExcel = exportLandlordReportExcel;
    window.generatePeriodReport = generatePeriodReport;
    window.printPeriodReport = printPeriodReport;
    window.exportPeriodReportCsv = exportPeriodReportCsv;
    window.exportPeriodReportExcel = exportPeriodReportExcel;
    window.exportPeriodReportPdf = exportPeriodReportPdf;
    window.generateExpensesReport = generateExpensesReport;
    window.generateCollectionsReport = generateCollectionsReport;
    window.applyCollectionsPreset = applyCollectionsPreset;
    window.onCollectionsRangeChange = onCollectionsRangeChange;
    window.printCollectionsReport = printCollectionsReport;
    window.exportCollectionsCsv = exportCollectionsCsv;
    window.exportCollectionsExcel = exportCollectionsExcel;
    window.exportCollectionsPdf = exportCollectionsPdf;
    window.onExpensesComparisonChange = onExpensesComparisonChange;
    window.printExpensesReport = printExpensesReport;
    window.exportExpensesReportCsv = exportExpensesReportCsv;
    window.exportExpensesReportExcel = exportExpensesReportExcel;
    window.exportExpensesReportPdf = exportExpensesReportPdf;
    window.generateAdjustmentsReport = generateAdjustmentsReport;
    window.printAdjustmentsReport = printAdjustmentsReport;
    window.exportAdjustmentsReportCsv = exportAdjustmentsReportCsv;
    window.exportAdjustmentsReportExcel = exportAdjustmentsReportExcel;
    window.exportArrearsExcel = exportArrearsExcel;
    window.exportArrearsPdf = exportArrearsPdf;
    window.printArrearsReport = printArrearsReport;
    window.exportAdjustmentsReportPdf = exportAdjustmentsReportPdf;
    window.generateResidentStatement = generateResidentStatement;
    window.printResidentStatement = printResidentStatement;
    window.exportResidentStatementCsv = exportResidentStatementCsv;
    window.exportResidentStatementExcel = exportResidentStatementExcel;
    window.exportResidentStatementPdf = exportResidentStatementPdf;
    window.generateOperatingProfitReport = generateOperatingProfitReport;
    window.exportOperatingProfitCsv = exportOperatingProfitCsv;
    window.exportOperatingProfitExcel = exportOperatingProfitExcel;
    window.exportOperatingProfitPdf = exportOperatingProfitPdf;
    window.printOperatingProfit = printOperatingProfit;
    window.switchReportTab = switchReportTab;
    window.showReportIndex = showReportIndex;
    window.filterReportIndex = filterReportIndex;
    window.clearReportIndexSearch = clearReportIndexSearch;
    window.closeReportPanel = closeReportPanel;
    window.focusReportStep = focusReportStep;
    window.renderReportFilterSummaries = renderReportFilterSummaries;
    window.clearReportFilters = clearReportFilters;
    window.runReportQualityCheck = runReportQualityCheck;
    window.invalidateLandlordReportPreview = invalidateLandlordReportPreview;
    window.invalidatePeriodReportPreview = invalidatePeriodReportPreview;
    window.invalidateExpensesReportPreview = invalidateExpensesReportPreview;
    window.invalidateCollectionsReportPreview = invalidateCollectionsReportPreview;
    window.invalidateAdjustmentsReportPreview = invalidateAdjustmentsReportPreview;
    window.initReportTemplatesUI = initReportTemplatesUI;
    window.saveReportTemplateFromPanel = saveReportTemplateFromPanel;
    window.applyTemplate = applyTemplate;
    window.deleteTemplate = deleteTemplate;
}

/**
 * Screen display only: every number a person reads in the reports area (titles, period line, hints, notes)
 * shows Arabic-Indic digits. New and changed text nodes under #tab-reports are converted as they appear.
 * Exports never read these nodes: CSV, Excel and the PDF builders work from report data or their own HTML.
 */
const REPORT_DIGIT_SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'CANVAS', 'CODE']);
function localizeReportTextNode(node) {
    const value = node.nodeValue;
    if (!value || !/[0-9٠-٩]/.test(value)) return;
    const parent = node.parentElement;
    if (!parent || REPORT_DIGIT_SKIP_TAGS.has(parent.tagName) || parent.closest('[data-raw-digits], [contenteditable="true"], select, .report-export-root')) return;
    if (typeof rawDigitsDepth !== 'undefined' && rawDigitsDepth > 0) return;
    const next = toArabicDigits(value).replace(/([٠-٩])%/g, '$1٪').replace(/%([٠-٩])/g, '٪$1');
    if (next !== value) node.nodeValue = next;
}
function localizeReportDigits(root) {
    if (!root || typeof document === 'undefined' || typeof document.createTreeWalker !== 'function') return;
    if (root.nodeType === 3) { localizeReportTextNode(/** @type {Text} */ (root)); return; }
    const walker = document.createTreeWalker(root, 4);
    /** @type {Text[]} */
    const nodes = [];
    while (walker.nextNode()) nodes.push(/** @type {Text} */ (walker.currentNode));
    nodes.forEach(localizeReportTextNode);
}
function initReportDigitLocalizer() {
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    const host = document.getElementById('tab-reports');
    if (!host || host.dataset.digitsLocalized === '1') return;
    host.dataset.digitsLocalized = '1';
    const observer = new MutationObserver(records => {
        records.forEach(record => {
            if (record.type === 'characterData') localizeReportDigits(record.target);
            record.addedNodes.forEach(node => localizeReportDigits(node));
        });
    });
    observer.observe(host, { childList: true, subtree: true, characterData: true });
    localizeReportDigits(host);
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initReportDigitLocalizer);
    else initReportDigitLocalizer();
}

/* Live report cards — the report is always the current one.
   The old «معاينة» step is gone: opening a card fills it, changing a filter
   regenerates it in place after a short debounce, a skeleton covers the wait,
   and an invalid filter blocks the update with the error on the chip while the
   last good report stays on screen. */
const REPORT_LIVE_DEBOUNCE_MS = 300;
/* The live (no-preview) behaviour ships for the core report cards only; the
   extended cards keep their «معاينة» step until they are migrated too. */
const reportLiveTimers = new Map();
const reportLiveRunning = new Set();

function reportLiveDataSignature() {
    const list = (value) => (Array.isArray(value) ? value : []);
    const total = (items, field) => items.reduce((sum, item) => sum + (Number(item[field]) || 0), 0);
    const income = list(state.income);
    const expenses = list(state.expenses);
    const adjustments = list(state.adjustments);
    const residents = list(state.residents);
    return [
        income.length, total(income, 'amount'),
        expenses.length, total(expenses, 'amount'),
        adjustments.length, total(adjustments, 'amount'),
        residents.length, total(residents, 'monthlyAmount')
    ].join('|');
}

function reportLiveCards() {
    return REPORT_TABS.filter((tab) => REPORT_LIVE_TABS.includes(tab)).map((tab) => {
        const panel = document.getElementById(REPORT_PANEL_IDS[tab]);
        if (!panel) return null;
        const generate = panel.querySelector('button[data-action^="generate"]');
        const preview = panel.querySelector('.report-preview');
        if (!generate || !preview) return null;
        return { tab, panel, generate, preview, action: generate.getAttribute('data-action') || '', dataSignature: '' };
    }).filter(Boolean);
}

function reportLiveErrorHost(card) {
    let host = card.panel.querySelector('[data-report-live-error]');
    if (!host) {
        host = document.createElement('p');
        host.className = 'report-live-error';
        host.setAttribute('data-report-live-error', '');
        host.setAttribute('role', 'alert');
        const toolbar = card.panel.querySelector('.report-toolbar');
        if (toolbar && toolbar.parentNode) toolbar.parentNode.insertBefore(host, toolbar.nextSibling);
        else card.preview.parentNode.insertBefore(host, card.preview);
    }
    return host;
}

function clearReportLiveInvalid(card) {
    card.panel.querySelectorAll('.report-field.is-invalid').forEach((field) => {
        field.classList.remove('is-invalid');
        field.removeAttribute('data-invalid');
        const control = field.querySelector('select, input');
        if (control) control.removeAttribute('aria-invalid');
    });
    const host = card.panel.querySelector('[data-report-live-error]');
    if (host) { host.textContent = ''; host.hidden = true; }
}

function markReportLiveInvalid(card, field, message) {
    clearReportLiveInvalid(card);
    if (field) {
        field.classList.add('is-invalid');
        field.setAttribute('data-invalid', '');
        const control = field.querySelector('select, input');
        if (control) control.setAttribute('aria-invalid', 'true');
    }
    const host = reportLiveErrorHost(card);
    host.textContent = message;
    host.hidden = false;
}

function reportLiveFilterProblem(card) {
    const controls = [...card.panel.querySelectorAll('.report-toolbar select, .report-toolbar input')];
    for (const control of controls) {
        const id = control.id || '';
        if (!/From$/.test(id)) continue;
        const to = card.panel.querySelector(`#${id.replace(/From$/, 'To')}`);
        if (!to || !control.value || !to.value) continue;
        const message = typeof getPeriodRangeError === 'function' ? getPeriodRangeError(control.value, to.value) : '';
        if (message) return { field: control.closest('.report-field'), message };
    }
    return null;
}

function reportLiveSkeletonHtml(rows) {
    // الهيكل من مكوّن الديزاين سيستم (ds-skeleton): نفس اللمعة والحركة المستخدمة
    // في باقي الشاشات، بدل جريدنت خاص بالتقارير.
    return `<div class="report-live-skeleton" aria-hidden="true">${Array.from({ length: rows }, () => '<span class="ds-skeleton"></span>').join('')}</div>`;
}

function showReportLiveSkeleton(card) {
    const empty = card.preview.querySelector('.report-preview-empty');
    if (empty) empty.innerHTML = '<span class="ds-spinner" aria-hidden="true"></span> جارٍ تحديث التقرير…';
    let host = card.preview.querySelector('.report-live-skeleton');
    if (!host) {
        card.preview.insertAdjacentHTML('afterbegin', reportLiveSkeletonHtml(4));
        host = card.preview.querySelector('.report-live-skeleton');
    }
    card.preview.classList.add('is-live-loading');
    card.preview.setAttribute('aria-busy', 'true');
}

function hideReportLiveSkeleton(card) {
    card.preview.classList.remove('is-live-loading');
    card.preview.removeAttribute('aria-busy');
    const host = card.preview.querySelector('.report-live-skeleton');
    if (host) host.remove();
}

function runReportLiveUpdate(card, options) {
    if (!card || !card.action) return Promise.resolve();
    const problem = reportLiveFilterProblem(card);
    if (problem) {
        // Invalid filters never touch the report: the error lands on the chip and
        // the last good report (and its export buttons) stay exactly as they were.
        markReportLiveInvalid(card, problem.field, problem.message);
        return Promise.resolve();
    }
    clearReportLiveInvalid(card);
    showReportLiveSkeleton(card);
    const run = /** @type {(() => unknown) | null} */ (/** @type {unknown} */ (typeof window[card.action] === 'function' ? window[card.action] : null));
    if (!run) { hideReportLiveSkeleton(card); return Promise.resolve(); }
    reportLiveRunning.add(card.panel);
    let result;
    try {
        result = run();
    } catch (error) {
        reportLiveRunning.delete(card.panel);
        hideReportLiveSkeleton(card);
        return Promise.reject(error);
    }
    return Promise.resolve(result).catch(() => {}).then(() => {
        reportLiveRunning.delete(card.panel);
        card.dataSignature = reportLiveDataSignature();
        hideReportLiveSkeleton(card);
    });
}

function scheduleReportLiveUpdate(card, options) {
    if (!card) return;
    const settings = options || {};
    const previous = reportLiveTimers.get(card.panel);
    if (previous) clearTimeout(previous);
    if (settings.immediate) { runReportLiveUpdate(card); return; }
    reportLiveTimers.set(card.panel, setTimeout(() => {
        reportLiveTimers.delete(card.panel);
        runReportLiveUpdate(card);
    }, REPORT_LIVE_DEBOUNCE_MS));
}

function reportLiveChipValue(control) {
    const option = control.options ? control.options[control.selectedIndex] : null;
    return option ? String(option.textContent || '').trim() : '';
}

function initReportLiveChips(card) {
    card.panel.querySelectorAll('.report-toolbar .report-field').forEach((field) => {
        const control = field.querySelector('select');
        if (!control || field.dataset.reportChip === 'ready') return;
        field.dataset.reportChip = 'ready';
        field.classList.add('report-chip');
        let value = field.querySelector('.report-chip-value');
        if (!value) {
            value = document.createElement('span');
            value.className = 'report-chip-value';
            field.appendChild(value);
        }
        const sync = () => { value.textContent = reportLiveChipValue(control); };
        sync();
        control.addEventListener('change', sync);
        if (typeof MutationObserver === 'function') {
            new MutationObserver(sync).observe(control, { childList: true, subtree: true, attributes: true });
        }
    });
}

function activateReportLiveCard(tab) {
    const card = reportLiveCards().find((entry) => entry.tab === tab);
    if (!card || card.panel.classList.contains('hidden')) return;
    // Fill the card on open only when it has nothing current to show; a filter
    // change or a data change is handled by the debounced update below.
    if (!card.preview.querySelector('.report-preview-empty')) return;
    runReportLiveUpdate(card);
}

const REPORT_SCROLL_HINT_TEXT = 'اسحب الجدول أفقيًا لبقية الأعمدة';

/** جداول التقارير اللي عرضها أكبر من الكارت لازم يبان إن فيه سكرول. */
function syncReportScrollHints(root) {
    const scope = root || document;
    scope.querySelectorAll('.report-panel .sheet-wrap').forEach((wrap) => {
        const next = wrap.nextElementSibling;
        let hint = next && next.classList && next.classList.contains('report-scroll-hint') ? next : null;
        const overflowing = wrap.scrollWidth > wrap.clientWidth + 2;
        if (overflowing && !hint) {
            hint = document.createElement('p');
            hint.className = 'report-scroll-hint no-print';
            hint.textContent = REPORT_SCROLL_HINT_TEXT;
            wrap.insertAdjacentElement('afterend', hint);
        } else if (!overflowing && hint) {
            hint.remove();
        }
    });
}

/* شريط المؤشرات على الموبايل والتابلت شبكة، وعدد الأعمدة بيتغيّر مع عرض الشاشة.
   لو آخر صف ناقص، آخر خانة بتاخد العرض الباقي كله (span) فالجدول يقفل من غير فجوة،
   وباقي الخانات بتفضل بنفس مقاسها. على الديسكتوب الجدول عادي فمفيش حاجة تتعمل. */
function syncKpiLastRow() {
    document.querySelectorAll('.sheet-kpi tbody').forEach(tbody => {
        const cells = /** @type {HTMLElement[]} */ (Array.from(tbody.querySelectorAll('td.report-stat')));
        if (!cells.length) return;
        cells.forEach(cell => { cell.style.gridColumn = ''; cell.classList.remove('is-kpi-center'); });
        const last = cells[cells.length - 1];
        let grid = last.parentElement;
        let columns = 0;
        while (grid && grid !== document.body) {
            const style = getComputedStyle(grid);
            if (style.display === 'grid') {
                columns = style.gridTemplateColumns.split(' ').filter(Boolean).length;
                break;
            }
            grid = grid.parentElement;
        }
        // القيمة بتتوسّط في الخانة زي الديسكتوب، بشرط إنها تدخل في سطر واحد؛
        // القيمة الطويلة اللي مش بتدخل بتفضل على الطرف بدل ما تتقص.
        cells.forEach(cell => {
            const value = cell.querySelector('.report-stat-value');
            const style = getComputedStyle(cell);
            const inner = cell.clientWidth - parseFloat(style.paddingInlineStart || '0') - parseFloat(style.paddingInlineEnd || '0');
            const fits = !!value && inner > 0 && value.scrollWidth <= inner + 1;
            cell.classList.toggle('is-kpi-center', fits);
        });
        if (!columns) return;
        const remainder = cells.length % columns;
        if (!remainder) return;
        last.style.gridColumn = 'span ' + (columns - remainder + 1);
    });
}

function initReportScrollHints() {
    if (typeof MutationObserver !== 'function') return;
    let timer = null;
    const schedule = () => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => { timer = null; syncReportScrollHints(); syncKpiLastRow(); }, 200);
    };
    const area = document.getElementById('printableArea') || document.body;
    new MutationObserver(schedule).observe(area, { childList: true, subtree: true });
    window.addEventListener('resize', schedule);
    schedule();
}

function initReportLiveReports() {
    const cards = reportLiveCards();
    cards.forEach((card) => {
        card.panel.classList.add('report-live');
        // The preview step is gone from the real path: the report renders itself.
        card.generate.classList.add('report-live-hidden');
        card.generate.setAttribute('aria-hidden', 'true');
        /** @type {HTMLElement} */ (card.generate).tabIndex = -1;
        initReportLiveChips(card);
        // إعادة توليد يدوية تلغي أي تحديث حي كان في الطابور، فمفيش مؤقّت قديم
        // يقدر يمسح تقريرًا اتعمل لتوّه.
        card.generate.addEventListener('click', () => {
            const queued = reportLiveTimers.get(card.panel);
            if (queued) { clearTimeout(queued); reportLiveTimers.delete(card.panel); }
        });
        card.panel.querySelectorAll('.report-toolbar select, .report-toolbar input').forEach((control) => {
            control.addEventListener('change', () => scheduleReportLiveUpdate(card));
        });
        // Invalid filters must not touch the report: intercept before the card's own
        // invalidate* handler (document-level) can clear it, keep the last good
        // report and its export buttons, and put the error on the chip itself.
        const toolbar = card.panel.querySelector('.report-toolbar');
        if (toolbar) {
            toolbar.addEventListener('change', (event) => {
                const control = /** @type {Element | null} */ (event.target);
                if (!control || typeof control.matches !== 'function' || !control.matches('select, input')) return;
                const problem = reportLiveFilterProblem(card);
                if (!problem) return;
                event.stopPropagation();
                const pending = reportLiveTimers.get(card.panel);
                if (pending) { clearTimeout(pending); reportLiveTimers.delete(card.panel); }
                const chipValue = problem.field ? problem.field.querySelector('.report-chip-value') : null;
                if (chipValue) chipValue.textContent = reportLiveChipValue(control);
                markReportLiveInvalid(card, problem.field, problem.message);
            }, true);
        }
    });

    const baseSwitchReportTab = /** @type {any} */ (window.switchReportTab || switchReportTab);
    /** @type {any} */ (window).switchReportTab = function (tab) {
        const switched = baseSwitchReportTab.apply(this, arguments);
        if (switched) activateReportLiveCard(tab);
        return switched;
    };

    // A data change clears the report through the existing invalidate* helpers;
    // after the app re-renders, refill the card the user is looking at.
    if (typeof window.renderAll === 'function') {
        const baseRenderAll = /** @type {any} */ (window.renderAll);
        /** @type {any} */ (window).renderAll = function () {
            const rendered = baseRenderAll.apply(this, arguments);
            const visible = [...document.querySelectorAll('[data-report-nav].is-active')][0];
            const tab = visible ? visible.getAttribute('data-report-nav') : '';
            const card = tab ? reportLiveCards().find((entry) => entry.tab === tab) : null;
            const reportsOpen = !document.getElementById('tab-reports')?.classList.contains('hidden');
            // إعادة رسم عادية (تبديل تاب، تحديث غير متعلق) ما تلمسش التقرير؛
            // لكن لو البيانات نفسها اتغيّرت، التقرير المعروض بقى قديم: نمسح كاش
            // الموديل ونجدّده بعد نفس الـdebounce. الحارس بيمنع لفّة لا نهائية.
            if (card && reportsOpen && !reportLiveRunning.has(card.panel)
                && card.dataSignature !== reportLiveDataSignature()) {
                if (typeof clearReportModelCache === 'function') clearReportModelCache();
                scheduleReportLiveUpdate(card);
            }
            return rendered;
        };
    }

    const active = [...document.querySelectorAll('[data-report-nav].is-active')][0];
    if (active) activateReportLiveCard(active.getAttribute('data-report-nav'));
    initReportScrollHints();
    const step = document.querySelector('[data-report-step="preview"]');
    if (step) step.textContent = 'التقرير';
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
    window.initReportLiveReports = initReportLiveReports;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initReportLiveReports);
    else initReportLiveReports();
}


/* Report export menu — one shared implementation for every report card.
   Each card keeps a single primary print action and gains one «تصدير»
   trigger that opens a sheet listing that card's export options. The original
   export buttons stay in the DOM (hidden via .report-action-original) and are
   still what runs the export: the sheet clicks them, so behaviour, handlers,
   disabled state and labels are exactly the ones the cards already had. */
const REPORT_EXPORT_BUTTON_PATTERN = /(?:PdfBtn|PdfBtnImage|PdfButton|ExportBtn|ExcelBtn|CsvBtn)$/;
let closeActiveReportExportSheet = null;

function closeReportExportSheet() {
    if (typeof closeActiveReportExportSheet === 'function') closeActiveReportExportSheet();
}

function buildReportExportSheet(trigger, sources) {
    const sheet = document.createElement('div');
    sheet.className = 'report-export-sheet hidden';
    sheet.dataset.reportExportSheet = '';
    // الدور على الغلاف نفسه: الغلاف هو اللي بياخد hidden، فلما يكون مقفول
    // ما يتعاملش كـmodal مفتوح ويبلع زر Escape بتاع الرجوع للفهرس.
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-modal', 'true');
    sheet.setAttribute('aria-label', 'تصدير التقرير');
    sheet.innerHTML = '<div class="report-export-backdrop" data-report-export-close></div>'
        + '<div class="report-export-panel">'
        + '<p class="report-export-title">تصدير التقرير</p>'
        + '<div class="report-export-options"></div>'
        + '<button type="button" class="report-export-cancel" data-report-export-close>إلغاء</button>'
        + '</div>';

    const list = sheet.querySelector('.report-export-options');
    const syncTrigger = () => { trigger.disabled = sources.every((source) => source.disabled); };

    sources.forEach((source) => {
        const option = document.createElement('button');
        option.type = 'button';
        option.className = 'report-export-option';
        const icon = source.querySelector('i');
        option.innerHTML = (icon ? icon.outerHTML : '') + '<span></span>';
        option.dataset.exportSourceId = source.id;
        option.querySelector('span').textContent = source.getAttribute('aria-label') || source.textContent.trim();
        option.disabled = source.disabled;
        option.addEventListener('click', () => { closeReportExportSheet(); source.click(); });
        const syncOption = () => { option.disabled = source.disabled; syncTrigger(); };
        new MutationObserver(syncOption).observe(source, { attributes: true, attributeFilter: ['disabled'] });
        list.appendChild(option);
    });

    const close = () => {
        if (sheet.classList.contains('hidden')) return;
        sheet.classList.add('hidden');
        trigger.setAttribute('aria-expanded', 'false');
        if (closeActiveReportExportSheet === close) closeActiveReportExportSheet = null;
    };
    const open = () => {
        closeReportExportSheet();
        sheet.classList.remove('hidden');
        trigger.setAttribute('aria-expanded', 'true');
        closeActiveReportExportSheet = close;
        const first = sheet.querySelector('.report-export-option:not(:disabled)') || sheet.querySelector('.report-export-cancel');
        if (first) /** @type {HTMLElement} */ (first).focus();
    };

    trigger.addEventListener('click', () => {
        if (sheet.classList.contains('hidden')) open(); else close();
    });
    sheet.addEventListener('click', (event) => {
        const target = /** @type {Element | null} */ (event.target);
        if (target && target.closest('[data-report-export-close]')) close();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && !sheet.classList.contains('hidden')) close();
    });

    syncTrigger();
    document.body.appendChild(sheet);
    return sheet;
}

function initReportExportMenus() {
    document.querySelectorAll('.report-actions').forEach((row) => {
        const rowElement = /** @type {HTMLElement} */ (row);
        if (rowElement.dataset.reportExportMenu === 'ready') return;
        // أزرار التقارير بقت على مكوّنات الديزاين سيستم (ds-btn)، فالقائمة لازم
        // تتعرف على الشكلين: القديم (.report-action) والجديد (.ds-btn).
        const buttons = Array.from(row.querySelectorAll('button.report-action, button.ds-btn'));
        if (buttons.length < 3) return;
        const primary = row.querySelector('button.report-action-primary, button.ds-btn--primary')
            || buttons.find((button) => /(?:PrintBtn|PrintButton)$/.test(button.id));
        if (!primary) return;
        const sources = buttons.filter((button) => button !== primary && REPORT_EXPORT_BUTTON_PATTERN.test(button.id));
        if (sources.length < 2) return;

        rowElement.dataset.reportExportMenu = 'ready';
        row.classList.add('report-actions-menu');
        sources.forEach((button) => button.classList.add('report-action-original'));

        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'report-action report-action-export';
        trigger.dataset.reportExportTrigger = '';
        trigger.setAttribute('aria-haspopup', 'dialog');
        trigger.setAttribute('aria-expanded', 'false');
        trigger.innerHTML = '<i class="fa-solid fa-download" aria-hidden="true"></i> تصدير';
        primary.insertAdjacentElement('afterend', trigger);

        buildReportExportSheet(trigger, sources);
    });
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && document.documentElement) {
    window.initReportExportMenus = initReportExportMenus;
    const startReportExportMenus = () => {
        if (typeof initReportImageButtons === 'function') initReportImageButtons();
        initReportExportMenus();
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', startReportExportMenus);
    else startReportExportMenus();
}
