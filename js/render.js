// @ts-check

/* اسم المدير للورق: managerDisplayName في js/state.js (بيحمي من «مدير النظام»). الـfallback
   موجود لأن تستات التقارير بتشغّل الملف ده لوحده في vm من غير state.js. */
var resolveManagerName = typeof managerDisplayName === 'function'
    ? managerDisplayName
    : (fallback = '—') => String((typeof state !== 'undefined' && state && state.managerName) || '').trim() || fallback;

const AUDIT_LOG_PAGE_SIZE = 50;
let auditLogVisibleCount = AUDIT_LOG_PAGE_SIZE;
let auditLogLastQuery = null;

function renderPurposeLabel(purposeCode) {
    return typeof getIncomePurposeLabel === 'function' ? getIncomePurposeLabel(purposeCode) : 'اشتراك شهري';
}

function renderCashAccountLabel(code) {
    return typeof getCashAccountLabel === 'function' ? getCashAccountLabel(code || 'main') : 'الخزنة الرئيسية';
}

/** The screen's filter, in one place: the CSV exports exactly the rows the search left on screen. */
function auditLogSearchQuery() {
    return String(/** @type {HTMLInputElement} */ (document.getElementById('auditLogSearch'))?.value || '').trim().toLocaleLowerCase('ar');
}

function auditLogFilteredEntries(query) {
    // السجل بيتعرض بأرقام عربية، والبحث لازم يلاقي «12» و«١٢» بنفس النتيجة.
    const digits = value => (typeof toLatinDigits === 'function' ? toLatinDigits(value) : String(value ?? ''));
    const needle = digits(typeof query === 'string' ? query : auditLogSearchQuery());
    return (state.auditLogs || []).filter(entry =>
        !needle || [entry.action, entry.details, entry.actorName].some(value =>
            digits(String(value || '').toLocaleLowerCase('ar')).includes(needle)
        )
    );
}

/** سجل العمليات يتصدّر CSV مش طباعة: قائمة بتطول ومفيش معاينة، فالورق بيقطعها. */
function exportAuditLogCsv() {
    // كل المفلتر، مش المعروض: «عرض المزيد» حاجة عرض مش فلتر.
    const visible = auditLogFilteredEntries();
    // التاريخ بصيغة يقراها إكسل كتاريخ مش نص: التصدير العام بيحوّل أي ISO لعرض الشاشة،
    // فبنكتبه بمسافة بدل T — نفس اللحظة، و`exportCellDate` مابيمسّهاش.
    const stamp = value => String(value || '').replace('T', ' ').replace(/\.\d+Z?$/, '').replace(/Z$/, '');
    const rows = [['الوقت', 'العملية', 'التفاصيل', 'المنفذ']].concat(visible.map(entry => [
        stamp(entry.date),
        String(entry.action || ''),
        String(entry.details || ''),
        String(entry.actorName || 'المدير')
    ]));
    downloadCsv('manzil_audit_log_' + Date.now() + '.csv', rows);
    toast('تم تصدير سجل العمليات', 'success');
}

/* صفوف التصدير: نفس اللي على الشاشة بالظبط (نفس الفلتر ونفس الترتيب)، مش الصفحة المعروضة.
   «عرض المزيد» حالة عرض مش فلتر، فالتصدير بياخد كل المفلتر زي الـCSV. */
function auditLogExportRows() {
    return auditLogFilteredEntries().map(entry => ({
        date: String(entry.date || ''),
        actor: String(entry.actorName || 'المدير'),
        action: String(entry.action || ''),
        details: String(entry.details || '')
    }));
}

function auditLogExportMetaLine(query) {
    const rows = auditLogExportRows();
    return 'عدد العمليات: ' + fmtNum(rows.length) + (query ? ' • البحث: ' + query : ' • بدون بحث');
}

function renderAuditLogPdfHtml(rows, query) {
    return withRawDigits(() => {
        const body = rows.map(row => '<tr>'
            + statementPdfCell(esc(String(row.date || '').replace('T', ' ')))
            + statementPdfCell(esc(row.actor))
            + statementPdfCell(esc(row.action))
            + statementPdfCell(esc(row.details || '—'))
            + '</tr>').join('');
        return reportPdfDocumentOpen()
            + reportPdfHeader([esc('سجل العمليات والتدقيق')], [
                esc(typeof reportBasisLine === 'function' ? reportBasisLine('audit') : ''),
                esc(auditLogExportMetaLine(query)),
                esc('تم الإنشاء ' + reportPrintedAtLabel())
            ])
            + '<table><thead><tr>'
            + statementPdfHeadCell('التاريخ') + statementPdfHeadCell('المنفذ')
            + statementPdfHeadCell('العملية') + statementPdfHeadCell('التفاصيل')
            + '</tr></thead><tbody>' + body + '</tbody></table>'
            + reportPdfFooter('سجل العمليات والتدقيق');
    });
}

async function exportAuditLogPdf() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const rows = auditLogExportRows();
    if (!rows.length) { toast('مفيش عمليات في السجل علشان تتصدّر.', 'error'); return; }
    await downloadStatementPdf(
        renderAuditLogPdfHtml(rows, auditLogSearchQuery()),
        'manzil_audit_log_' + Date.now() + '.pdf',
        'auditLogPdfBtn',
        'تم إنشاء سجل العمليات PDF.',
        'audit-log'
    );
}

function exportAuditLogExcel() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const rows = auditLogExportRows();
    if (!rows.length) { toast('مفيش عمليات في السجل علشان تتصدّر.', 'error'); return; }
    if (typeof exportReportWithDetailExcel !== 'function') return;
    const query = auditLogSearchQuery();
    exportReportWithDetailExcel(
        'manzil_audit_log_' + Date.now(),
        'سجل العمليات والتدقيق - ' + (state.buildingName || 'Manzil'),
        [
            [typeof reportBasisLine === 'function' ? reportBasisLine('audit') : ''],
            [auditLogExportMetaLine(query)]
        ],
        [
            ['التاريخ', 'المنفذ', 'العملية', 'التفاصيل'],
            ...rows.map(row => [String(row.date || '').replace('T', ' '), row.actor, row.action, row.details])
        ],
        {
            'الأساس': 'سجل غير مالي',
            'تاريخ الإنشاء': new Date()
        }
    );
}

/* السجلات القديمة كانت بتحفظ كود الدفعة الداخلي (مثال C9D417AC1AD1) في آخر التفاصيل،
   وتحويل الأرقام لعربي كان بيخلط الأرقام جوه الكود. المدير بيقرأ كلام، فبنشيل الكود. */
/** أسماء الأفراد في الجداول: «أ / محمود» تتعرض «أ/محمود». الاسم المخزّن ما بيتغيّرش،
    والـfallback موجود لأن تستات التقارير بتشغّل الملف ده لوحده في vm من غير state.js. */
function displayPersonName(name) {
    return typeof formatPersonName === 'function' ? formatPersonName(name) : String(name ?? '');
}

function auditDetailsForDisplay(details) {
    const text = String(details || '').replace(/\s*-\s*(?=[A-F0-9]*[A-F])[A-F0-9]{6,}\s*$/, '').trim();
    return toArabicDigits(text || '—');
}

function renderAuditLog(options) {
    const container = document.getElementById('auditLogContainer');
    if (!container) return;
    // الأساس على وش التقرير: سطر واحد من الوثيقة، نفس اللي بيطلع في الـPDF.
    const basisLine = document.getElementById('auditLogBasisLine');
    if (basisLine) basisLine.textContent = typeof reportBasisNote === 'function' ? reportBasisNote('audit') : '';
    const query = auditLogSearchQuery();
    if (query !== auditLogLastQuery) {
        auditLogLastQuery = query;
        auditLogVisibleCount = AUDIT_LOG_PAGE_SIZE;
    } else if (options && options.more) {
        auditLogVisibleCount += AUDIT_LOG_PAGE_SIZE;
    }
    const filtered = auditLogFilteredEntries(query);
    const headers = ['التاريخ والوقت', 'المستخدم', 'الإجراء', 'التفاصيل'];
    if (!filtered.length) {
        container.innerHTML = renderSheetTable(headers, [], {
            empty: query ? 'لا توجد نتائج مطابقة.' : 'لا يوجد سجل بعد.'
        });
        return;
    }
    const visible = filtered.slice(0, auditLogVisibleCount);
    const remaining = filtered.length - visible.length;
    const stampLabel = entry => typeof formatDateTime === 'function' ? formatDateTime(entry.date) : formatDate(entry.date);
    const rows = visible.map(entry => [
        esc(stampLabel(entry)), esc(entry.actorName || 'المدير'),
        '<strong class="sheet-label">' + esc(toArabicDigits(entry.action)) + '</strong>',
        esc(auditDetailsForDisplay(entry.details))
    ]);
    container.innerHTML = renderSheetTable(headers, rows, {
        empty: 'لا يوجد سجل بعد.',
        foot: ['الإجمالي', '', fmtNum(visible.length) + ' عملية', fmtNum(filtered.length) + ' عملية متاحة']
    }) + `
        <div class="audit-log-footer">
            عرض ${fmtNum(visible.length)} من ${fmtNum(filtered.length)}
            ${remaining > 0 ? `<button type="button" data-on="click" data-action="renderAuditLog" data-args='[{"more":true}]' class="audit-log-more">عرض المزيد (${fmtNum(remaining)})</button>` : ''}
        </div>`;
}

/* حاجز الدور: جلسة المالك للقراءة فقط، فشاشات المدير مالهاش وجود في صفحته.
   مخفية بـCSS مش كفاية — البيانات بتفضل في الـDOM. بتتشال منه خالص، وبترجع
   تتحقن لو الجلسة اللي بعدها جلسة مدير (قفل أو تبديل مستخدم على نفس الصفحة). */
let detachedManagerScreens = null;
// البوابة وسطر الحقوق هما الحاجة الوحيدة اللي بتفضل في وضع المالك.
const OWNER_MODE_KEPT_SCREEN_IDS = ['ownerPortal', 'appCopyright'];

/** الدور مش معروف أو مدير؟ يبقى مدير. الحاجز بيتقفل على دور مالك مؤكد بس. */
function isManagerView() {
    return typeof currentUserRole === 'undefined' || currentUserRole !== 'owner';
}

function syncManagerScreensWithRole() {
    const area = document.getElementById('printableArea');
    if (!area) return;
    if (isManagerView()) {
        if (!detachedManagerScreens) return;
        // كل شاشة بترجع قبل نفس العنصر اللي كانت قبله، فترتيب الشاشات مايتغيّرش.
        detachedManagerScreens.forEach(entry => {
            const before = entry.before && entry.before.parentNode === area ? entry.before : null;
            area.insertBefore(entry.node, before);
        });
        detachedManagerScreens = null;
        return;
    }
    if (detachedManagerScreens) return;
    const entries = [];
    let before = null;
    Array.from(area.children).reverse().forEach(node => {
        if (OWNER_MODE_KEPT_SCREEN_IDS.includes(node.id)) { before = node; return; }
        entries.push({ node, before });
    });
    if (!entries.length) return;
    entries.forEach(entry => area.removeChild(entry.node));
    detachedManagerScreens = entries.reverse();
}

/* -------------------------------------------------------------------------
   حالات التحميل (Design System)
   -------------------------------------------------------------------------
   الشاشات كانت بتفضل تعرض «٠ ج.م» أو قوائم فاضية لحد ما أول تحميل بيانات
   يخلص، فالمستخدم يشوف أرقام غلط لحظة. هنا بنحط مكوّن الهيكل العظمي
   (ds-skeleton) في مكان الأرقام والقوائم، وبيتشال أول ما البيانات توصل.
   مفيش أي تغيير في الشكل بعد التحميل: نفس الـDOM اللي renderAll بيرسمه.
   ------------------------------------------------------------------------- */
const BOOT_SKELETON_FIELDS = [
    'netBalanceDisplay', 'totalIncomeDisplay', 'totalArrearsDisplay', 'dashPaidCount', 'dashUnpaidCount',
    'cashBalance-total', 'cashBalance-main', 'cashBalance-development', 'cashBalance-emergency'
];
const BOOT_SKELETON_LISTS = ['dashRecentList', 'residentsGrid', 'residentsSummary', 'cashboxSummaryRows', 'cashTransfersList'];
const BOOT_SKELETON_ROWS = 3;

function dsSkeletonLine() {
    const line = document.createElement('span');
    line.className = 'ds-skeleton ds-skeleton--line';
    line.setAttribute('aria-hidden', 'true');
    return line;
}

/* بيحط الهيكل العظمي في مكان الأرقام والقوايم. بيتنادى وقت الإقلاع وبعد أي رسم
   بيحصل قبل ما البيانات توصل، عشان الرسم ما يمسحهوش. */
function showBootSkeletons() {
    // بعض اختبارات الوحدة بتحاكي DOM من غير body: من غير الحماية دي بترمي.
    const body = document.body;
    if (!body || !body.classList) return;
    if (body.classList.contains('is-ds-loaded')) return;
    body.classList.add('is-ds-loading');
    BOOT_SKELETON_FIELDS.forEach(id => {
        const node = document.getElementById(id);
        if (!node) return;
        node.textContent = '';
        node.appendChild(dsSkeletonLine());
        node.setAttribute('aria-busy', 'true');
    });
    BOOT_SKELETON_LISTS.forEach(id => {
        const node = document.getElementById(id);
        if (!node) return;
        node.textContent = '';
        const stack = document.createElement('div');
        stack.className = 'ds-skeleton-stack';
        stack.setAttribute('aria-hidden', 'true');
        for (let i = 0; i < BOOT_SKELETON_ROWS; i++) stack.appendChild(dsSkeletonLine());
        node.appendChild(stack);
        node.setAttribute('aria-busy', 'true');
    });
}

function clearBootSkeletons() {
    const body = document.body;
    if (!body || !body.classList || !body.classList.contains('is-ds-loading')) return;
    body.classList.remove('is-ds-loading');
    body.classList.add('is-ds-loaded');
    // بنشيل الهيكل من خانات الإقلاع بس، عشان هيكل التقارير اللي بيتولد وقت
    // التحديث ميتشالش معاه.
    BOOT_SKELETON_FIELDS.concat(BOOT_SKELETON_LISTS).forEach(id => {
        const node = document.getElementById(id);
        if (!node) return;
        node.querySelectorAll('.ds-skeleton').forEach(line => line.remove());
        node.removeAttribute('aria-busy');
    });
}

function renderAll() {
    syncManagerScreensWithRole();
    const headerTitle = document.getElementById('headerBuildingTitle');
    if (headerTitle) headerTitle.textContent = state.buildingName || 'Manzil';
    // بوابة المالك ليها renderOwnerPortal لوحدها؛ مفيش شاشة مدير تترندر في جلسته.
    if (!isManagerView()) return;
    document.getElementById('printBuildingTitle').textContent = `كشف حساب مالي - ${state.buildingName || 'Manzil'}`;
    document.getElementById('printBuildingMeta').textContent = `${resolveManagerName()} • ${displayMonth(getCurrentMonth())}`;
    renderDashboard(); renderIncomeTable(); renderExpenseTable(); renderResidentsGrid();
    renderNotices(); populateSelects();
    // سجل النشاط وكشف المتأخرات بيتحسبوا من js/reports.js اللي بقى بيتحمّل عند الطلب:
    // بنرسمهم بعد التحميل (manzilFinishReportsLoad) بدل ما نستناهم على مسار الإقلاع.
    if (typeof manzilReportsReady === 'function' && manzilReportsReady()) {
        renderAuditLog(); renderArrearsReport();
    }
    invalidateLandlordReportIfStale();
    invalidateResidentStatementIfStale();
    invalidatePeriodReportIfStale();
    if (typeof invalidateExpensesReportIfStale === 'function') invalidateExpensesReportIfStale();
    if (typeof invalidateCollectionsReportIfStale === 'function') invalidateCollectionsReportIfStale();
    if (typeof invalidateAdjustmentsReportIfStale === 'function') invalidateAdjustmentsReportIfStale();
    if (typeof invalidateExtendedReportsIfStale === 'function') invalidateExtendedReportsIfStale();
    if (typeof invalidateInsightsReportsIfStale === 'function') invalidateInsightsReportsIfStale();
    if (typeof invalidateCollectionCurveIfStale === 'function') invalidateCollectionCurveIfStale();
    if (typeof invalidateAnnualSummaryIfStale === 'function') invalidateAnnualSummaryIfStale();
    if (typeof invalidateOwnerStatementsIfStale === 'function') invalidateOwnerStatementsIfStale();
    if (typeof invalidateCashForecastIfStale === 'function') invalidateCashForecastIfStale();
    syncReportNavStatus();
    // The accuracy check reads state, so it re-runs whenever data loads or changes (not only at startup).
    if (typeof runReportQualityCheck === 'function') runReportQualityCheck();
    renderCashbox();
    if (typeof renderManagerNotifications === 'function') renderManagerNotifications();
    // النافذة المفتوحة قبل وصول البيانات بتفضل على القيم الافتراضية، فبنعيد رسمها بعد التحميل.
    if (typeof refreshOpenSettingsSurfaces === 'function') refreshOpenSettingsSurfaces();
    // أول تحميل بيانات ناجح معناه إن الأرقام الحقيقية بقت على الشاشة: الهيكل العظمي يتشال.
    // وأي رسم قبل كده بيعيد تركيب الهيكل عشان ما يمسحهوش.
    // البيانات بقت على الشاشة: يا إما مبنى نشط من التحميل، يا إما الحالة نفسها فيها بيانات
    // (زي مسارات الاختبار والبيانات المحفوظة). غير كده الهيكل بيفضل مكانه.
    const hasData = (typeof activeBuildingId !== 'undefined' && activeBuildingId)
        || (state && (state.buildingName || (Array.isArray(state.residents) && state.residents.length)));
    if (hasData) clearBootSkeletons();
    else if (document.body && document.body.classList && document.body.classList.contains('is-ds-loading')) showBootSkeletons();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', showBootSkeletons);
else showBootSkeletons();

function getArrearsReportFilters() {
    return {
        residentId: /** @type {HTMLSelectElement} */ (document.getElementById('arrearsApartmentFilter'))?.value || '',
        fromMonth: /** @type {HTMLInputElement} */ (document.getElementById('arrearsFromMonth'))?.value || '',
        toMonth: /** @type {HTMLInputElement} */ (document.getElementById('arrearsToMonth'))?.value || '',
        status: /** @type {HTMLSelectElement} */ (document.getElementById('arrearsStatusFilter'))?.value || 'all'
    };
}

function getArrearsMonthOptionKeys(extra = []) {
    const currentKey = (monthLabelToKey(getCurrentMonth()) || '').slice(0, 7);
    if (!currentKey) return [];
    const seen = [];
    const add = key => { if (/^\d{4}-\d{2}$/.test(key || '')) seen.push(key); };
    (state.income || []).forEach(item => add((monthLabelToKey(item.month) || '').slice(0, 7)));
    (state.expenses || []).forEach(item => add((monthLabelToKey(item.month) || '').slice(0, 7)));
    (state.residents || []).forEach(item => add(String(item.createdAt || '').slice(0, 7)));
    extra.forEach(add);
    const earliest = seen.length ? seen.reduce((a, b) => (a < b ? a : b)) : currentKey;
    const keys = [];
    let key = earliest < currentKey ? earliest : currentKey;
    for (let guard = 0; key <= currentKey && guard < 240; guard += 1) {
        keys.push(key);
        const [year, month] = key.split('-').map(Number);
        key = month === 12 ? `${year + 1}-01` : `${year}-${String(month + 1).padStart(2, '0')}`;
    }
    return keys.reverse();
}

function populateArrearsMonthSelects() {
    ['arrearsFromMonth', 'arrearsToMonth'].forEach(id => {
        const el = /** @type {HTMLSelectElement} */ (document.getElementById(id));
        if (!el || el.tagName !== 'SELECT') return;
        const previous = el.value;
        const keys = getArrearsMonthOptionKeys(previous ? [previous] : []);
        el.innerHTML = '<option value="">كل الفترات</option>' + keys
            .map(key => `<option value="${esc(key)}">${esc(displayMonth(getStatementMonthLabel(key + "-01") || key))}</option>`).join('');
        el.value = keys.includes(previous) ? previous : '';
    });
}

function populateArrearsApartmentFilter() {
    const select = /** @type {HTMLSelectElement} */ (document.getElementById('arrearsApartmentFilter'));
    if (!select) return;
    const selected = select.value;
    const options = state.residents
        .slice()
        .sort((a, b) => String(a.apartmentNumber || '').localeCompare(String(b.apartmentNumber || ''), 'ar', { numeric: true }))
        .map(resident => `<option value="${esc(resident.id)}">شقة ${esc(toArabicDigits(resident.apartmentNumber))} · ${esc(resident.name)}</option>`)
        .join('');
    select.innerHTML = '<option value="">كل الشقق</option>' + options;
    if (selected && state.residents.some(resident => resident.id === selected)) select.value = selected;
}

function resetArrearsFilters() {
    ['arrearsApartmentFilter','arrearsFromMonth','arrearsToMonth'].forEach(id => {
        const element = /** @type {HTMLInputElement | HTMLSelectElement} */ (document.getElementById(id));
        if (element) element.value = '';
    });
    const status = /** @type {HTMLSelectElement} */ (document.getElementById('arrearsStatusFilter'));
    if (status) status.value = 'all';
    renderArrearsReport();
}

function arrearsChartColor(name) {
    return typeof REPORT_CHART_COLORS !== 'undefined' && REPORT_CHART_COLORS
        ? REPORT_CHART_COLORS[name]
        : 'currentColor';
}

function destroyArrearsChart() {
    if (typeof destroyChartsInContainer === 'function') destroyChartsInContainer('arrearsChartContainer');
}

function getArrearsChart(report) {
    const rows = report.residents.slice()
        .sort((a, b) => b.totalDebt - a.totalDebt)
        .slice(0, 10);
    const hasData = typeof hasReportChartData === 'function'
        ? hasReportChartData(rows.map(row => row.totalDebt))
        : rows.some(row => row.totalDebt > 0);
    const top = rows[0] || null;
    return {
        rows,
        hasData,
        summary: hasData ? [
            { label: 'إجمالي المديونية', text: fmtMoney(report.totalDebt), tone: 'rose' },
            { label: 'الشقق المتأخرة', text: fmtNum(report.overdueResidents) },
            {
                label: 'أعلى شقة مديونية',
                text: top ? 'شقة ' + toArabicDigits(String(top.resident.apartmentNumber || '—')) : '—',
                note: top ? fmtMoney(top.totalDebt) : ''
            },
            { label: '٤+ أشهر', text: fmtNum(report.buckets['4 أشهر فأكثر']), tone: 'amber' }
        ] : []
    };
}

async function drawArrearsChart(report) {
    if (!document.getElementById('arrearsChartContainer')) return;
    const chart = getArrearsChart(report);
    if (!chart.hasData) return;
    if (typeof createChartContainer !== 'function' || typeof renderBarValues !== 'function') return;
    const canvas = createChartContainer('arrearsChartContainer', 'arrearsChart', 220);
    if (canvas && typeof canvas.setAttribute === 'function') {
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', 'مخطط أعلى الشقق مديونية؛ البيانات نفسها متاحة في الجدول.');
    }
    await renderBarValues('arrearsChart', chart.rows.map(row => 'شقة ' + toArabicDigits(String(row.resident.apartmentNumber || '—'))),
        chart.rows.map(row => row.totalDebt), arrearsChartColor('rose'), 'المديونية',
        { horizontal: true, maintainAspectRatio: false });
}

const ARREARS_MONTH_FORMS = { zero: 'لا أشهر', one: 'شهر واحد', two: 'شهران', few: 'أشهر', many: 'شهرًا' };

/** The print button follows the monthly-close pattern: disabled with a clear line beats printing an empty sheet. */
function setArrearsPrintEnabled(enabled) {
    const button = /** @type {HTMLButtonElement} */ (document.getElementById('arrearsPrintBtn'));
    if (button) button.disabled = !enabled;
    // زرار الـPDF بيقفل مع الطباعة: مفيش ورقة من غير متأخرات.
    const pdfButton = /** @type {HTMLButtonElement | null} */ (document.getElementById('arrearsPdfBtn'));
    if (pdfButton) pdfButton.disabled = !enabled;
    // «مراسلة المتأخرين» بيقفل معاهم: مفيش حد يتبعتله رسالة وهو مش متأخر.
    const remindersButton = /** @type {HTMLButtonElement | null} */ (document.getElementById('arrearsRemindersBtn'));
    if (remindersButton) remindersButton.disabled = !enabled;
    const hint = document.getElementById('arrearsPrintHint');
    if (hint) hint.hidden = Boolean(enabled);
}

function renderArrearsReport() {
    const c = document.getElementById('arrearsReportContainer');
    if (!c) return;
    destroyArrearsChart();
    populateArrearsApartmentFilter();
    populateArrearsMonthSelects();
    const filters = getArrearsReportFilters();
    const report = buildArrearsReport(filters);
    // زر الطباعة يتبع نفس نمط «مراجعة الإقفال»: معطّل برسالة واضحة بدل زر حي بيطبع ورقة فاضية.
    setArrearsPrintEnabled(report.residents.length > 0);
    if (!report.residents.length) {
        const message = report.invalidRange
            ? 'الفترة المحددة غير صحيحة: شهر البداية بعد شهر النهاية.'
            : (filters.residentId || filters.fromMonth || filters.toMonth || filters.status !== 'all')
                ? 'لا توجد متأخرات تطابق الفلاتر المحددة.'
                : 'لا توجد متأخرات مستحقة حالياً.';
        // الشهر اللي لسه في مهلة السماح مش متأخرات، لكنه بيظهر «غير محصّل» في تقرير الفترة؛
        // السطر ده بيقول السبب من إعدادات المبنى بدل ما يبان تناقض بين شاشتين.
        const graceNotice = !report.invalidRange && typeof graceWindowUnpaidNotice === 'function'
            ? graceWindowUnpaidNotice()
            : '';
        c.innerHTML = `<p class="report-preview-empty">${message}</p>${graceNotice
            ? `<p class="report-preview-empty" data-grace-notice="1">${graceNotice}</p>`
            : ''}`;
        return;
    }
    c.innerHTML = renderArrearsReportHtml(report, filters);
    drawArrearsChart(report).catch(() => {});
}

/**
 * اسم شهر فلتر المتأخرات بالعربي: الفلتر شايل مفتاح شهر («2026-09»)، وكان بيتطبع خام
 * على شاشة التقرير («الفترة: ٢٠٢٦-٠٩ – ٢٠٢٦-١٢») بدل اسم الشهر زي باقي التقارير.
 */
function arrearsMonthFilterLabel(monthKey, fallback) {
    const key = String(monthKey || '').trim();
    if (!key) return fallback;
    const label = typeof getStatementMonthLabel === 'function' ? getStatementMonthLabel(key) : '';
    return esc(displayMonth(label || key));
}

/** نفس معاينة الشاشة كنص HTML، عشان تصدير الـPDF والصورة يبني منها ورقة مطابقة. */
function renderArrearsReportHtml(report, filters) {
    const money = value => '<span class="sheet-negative">' + fmtNum(value) + ' ج.م</span>';
    const arrearsChart = getArrearsChart(report);
    const duration = days => days ? esc(formatOverdueDuration(days)) : '—';
    const summaryRows = report.residents.map(item => [
        '<span class="cell-main">' + 'شقة ' + esc(toArabicDigits(item.resident.apartmentNumber || '—')) + '</span><small class="cell-sub">' + esc(displayPersonName(item.resident.name)) + '</small>',
        esc(typeof arrearsBucketLabelDisplay === 'function' ? arrearsBucketLabelDisplay(item.bucket) : toArabicDigits(item.bucket)),
        '<span class="cell-main">' + arabicCount(item.count, ARREARS_MONTH_FORMS) + '</span>' +
            '<small class="cell-sub">' + (item.daysOverdue ? 'من ' + esc(formatOverdueDuration(item.daysOverdue)) : '') + '</small>',
        money(item.totalDebt)
    ]);
    const detailRows = report.residents.flatMap(item => item.unpaidMonths.map(month => [
        'شقة ' + esc(toArabicDigits(item.resident.apartmentNumber || '—')) + ' · ' + esc(displayPersonName(item.resident.name)),
        esc(displayMonth(month.month)) + (month.priorBalance > 0 ? ' · منها تسوية رصيد سابق ' + fmtMoney(month.priorBalance) : ''), duration(month.daysOverdue), money(month.amount)
    ]));
    return [
        '<div class="report-preview-flow report-flow-clear" dir="rtl">',
        renderReportHeader('تقرير المتأخرات · ' + (state.buildingName || 'العمارة'), [
            (filters.fromMonth || filters.toMonth)
                ? 'الفترة: ' + arrearsMonthFilterLabel(filters.fromMonth, 'البداية') + ' – ' + arrearsMonthFilterLabel(filters.toMonth, 'النهاية')
                : 'كل الأشهر غير المسددة',
            filters.status !== 'all' ? 'التصنيف: ' + esc(filters.status) : ''
        ], { question: 'بيقيس المتأخرات على كل شقة وشهورها.', basisId: 'arrears' }),
        renderReportAnswer([
            { label: 'إجمالي المتأخرات', text: fmtMoney(report.totalDebt), tone: 'rose' },
            { label: 'شقق متأخرة', text: fmtNum(report.overdueResidents) }
        ], [
            { label: 'أشهر غير مسددة', text: fmtNum(report.overdueMonths) },
            { label: 'شقق متأخرة ٤ أشهر أو أكتر', text: fmtNum(report.buckets['4 أشهر فأكثر']) }
        ]),
        renderSheetBlock('الشقق المتأخرة', ['الشقة', 'التصنيف', 'متأخرة من', 'عليها'], summaryRows, {
            empty: 'لا توجد متأخرات مطابقة للفلاتر.', numeric: [2, 3],
            foot: [arabicCount(report.overdueResidents, APARTMENT_FORMS), '', fmtNum(report.overdueMonths) + ' شهر', money(report.totalDebt)]
        }),
        renderSheetBlock('تفاصيل الأشهر غير المسددة', ['الشقة والمالك', 'الشهر', 'مدة التأخير', 'المبلغ'], detailRows, {
            empty: 'لا توجد أشهر غير مسددة.', numeric: [3],
            // القائمة الطويلة تبدأ مطوية على الشاشة (الملخص أعلاها يكفي)؛ الطباعة تعرضها كاملة.
            collapsed: detailRows.length > 12,
            foot: ['الإجمالي', fmtNum(report.overdueMonths) + ' شهر', '—', money(report.totalDebt)]
        }),
        renderChartFoldContainer('arrearsChartContainer', 'التصور البياني - أعلى الشقق مديونية', {
            hasData: arrearsChart.hasData,
            empty: 'لا توجد مديونيات كافية لعرض الرسم.',
            summary: arrearsChart.summary
        }),
        '</div>'
    ].join('');
}

function populateSelects() {
    const months = typeof getBuildingMonthOptions === 'function' ? getBuildingMonthOptions(12) : getActiveBuildingMonths();
    const current = getCurrentMonth();
    const expenseMonths = typeof getExpenseMonthOptions === 'function' ? getExpenseMonthOptions(12) : months;
    ['incomeMonth','expenseMonth','cashboxSummaryMonth','reportMonthSelect','monthlyCloseMonthSelect'].forEach(id => {
        const el = /** @type {HTMLSelectElement} */ (document.getElementById(id)); if (!el) return;
        const options = id === 'expenseMonth' ? expenseMonths : months;
        const v = el.value || current;
        el.innerHTML = options.map(m => `<option value="${esc(m)}">${esc(displayMonth(m))}</option>`).join('');
        el.value = options.includes(v) ? v : current;
    });
    const rs = /** @type {HTMLSelectElement} */ (document.getElementById('incomeResident'));
    if (rs) {
        const v = rs.value;
        const options = state.residents
            .slice()
            .sort((a, b) => String(a.apartmentNumber || '').localeCompare(String(b.apartmentNumber || ''), 'ar', { numeric: true }))
            .map(r => `<option value="${esc(r.id)}">${esc(formatApartmentLabelArabic(r.apartmentNumber))} · ${esc(displayPersonName(r.name))}</option>`)
            .join('');
        rs.innerHTML = '<option value="">اختر الشقة</option>' + options;
        rs.value = state.residents.some(r => r.id === v) ? v : '';
    }
    if (typeof renderIncomeResidentSummary === 'function') renderIncomeResidentSummary();
    const paymentMethodSelect = /** @type {HTMLSelectElement} */ (document.getElementById('incomePaymentMethod'));
    populatePaymentMethodOptions(paymentMethodSelect, paymentMethodSelect?.value || '');
    const purposeSelect = /** @type {HTMLSelectElement} */ (document.getElementById('incomePurpose'));
    if (typeof populateIncomePurposeOptions === 'function') populateIncomePurposeOptions(purposeSelect, purposeSelect?.value || 'subscription');
    populateStatementResidentSelect();
    populatePeriodReportSelects(months, current);
    if (typeof populateOperatingProfitSelects === 'function') populateOperatingProfitSelects();
    if (typeof populateExpensesReportFilters === 'function') populateExpensesReportFilters(months, current);
    if (typeof populateCollectionsReportFilters === 'function') populateCollectionsReportFilters(months, current);
    if (typeof populateAdjustmentsReportFilters === 'function') populateAdjustmentsReportFilters(months, current);
    if (typeof populateExtendedReportFilters === 'function') populateExtendedReportFilters(months, current);
    if (typeof populateInsightsReportFilters === 'function') populateInsightsReportFilters(months, current);
    if (typeof populateCollectionCurveFilters === 'function') populateCollectionCurveFilters(months, current);
    if (typeof populateAnnualSummaryFilters === 'function') populateAnnualSummaryFilters();
    if (typeof populateOwnerStatementsFilters === 'function') populateOwnerStatementsFilters();
    if (typeof populateCashForecastFilters === 'function') populateCashForecastFilters();
    if (typeof populateReportPurposeFilters === 'function') populateReportPurposeFilters();
    if (typeof populateReportCashAccountFilters === 'function') populateReportCashAccountFilters();
    if (typeof populateReportPaymentMethodFilters === 'function') populateReportPaymentMethodFilters();
    if (typeof populateReportResidentFilters === 'function') populateReportResidentFilters();
}

function populatePeriodReportSelects(months, current = getCurrentMonth()) {
    const currentKey = monthLabelToKey(current) || '';
    const defaultFrom = currentKey ? (getStatementMonthLabel(shiftStatementMonthKey(currentKey, -5)) || current) : current;
    const defaults = { periodReportFrom: defaultFrom, periodReportTo: current };
    ['periodReportFrom', 'periodReportTo'].forEach(id => {
        const el = /** @type {HTMLSelectElement} */ (document.getElementById(id));
        if (!el) return;
        // Read the previous choice BEFORE the options are rebuilt: a rebuilt select reports its first option, which made both ends default to the oldest month.
        const previous = el.value;
        el.innerHTML = months.map(m => `<option value="${esc(m)}">${esc(displayMonth(m))}</option>`).join('');
        const v = previous || defaults[id];
        el.value = months.includes(v) ? v : defaults[id];
    });
}

function populateStatementResidentSelect() {
    const select = /** @type {HTMLSelectElement} */ (document.getElementById('statementResidentSelect'));
    if (!select) return;
    const selected = select.value;
    const options = state.residents
        .slice()
        .sort((a, b) => String(a.apartmentNumber || '').localeCompare(String(b.apartmentNumber || ''), 'ar', { numeric: true }))
        .map(resident => `<option value="${esc(resident.id)}">شقة ${esc(toArabicDigits(resident.apartmentNumber))} · ${esc(resident.name)}</option>`)
        .join('');
    select.innerHTML = '<option value="">اختر المالك</option>' + options;
    if (selected && state.residents.some(resident => resident.id === selected)) select.value = selected;
}

function getDashboardPeriod() {
    const value = /** @type {HTMLSelectElement} */ (document.getElementById('dashboardPeriodFilter'))?.value || 'all';
    return ['current', 'last6'].includes(value) ? value : 'all';
}
function getDashboardPeriodMonths(period = getDashboardPeriod()) {
    const cursor = appNow();
    cursor.setDate(1);
    const count = period === 'current' ? 1 : 6;
    const months = [];
    for (let offset = 0; offset < count; offset += 1) {
        months.push(`${monthsNames[cursor.getMonth()]} ${cursor.getFullYear()}`);
        cursor.setMonth(cursor.getMonth() - 1);
    }
    return months.reverse();
}
function getDashboardPeriodLabel(period = getDashboardPeriod()) {
    if (period === 'all') return 'كل السجل';
    if (period === 'current') return getCurrentMonth();
    const months = getDashboardPeriodMonths(period);
    return `${months[0]} – ${months[months.length - 1]}`;
}
function matchesDashboardPeriod(record, period = getDashboardPeriod(), periodMonths = null) {
    if (period === 'all') return true;
    const monthSet = periodMonths || new Set(getDashboardPeriodMonths(period));
    return monthSet.has(record.month);
}

/* ===== الرئيسية: لوحة أسئلة المدير =====
   كل رقم في اللوحة بيجاوب سؤال المدير وبيتفتح على تفاصيله المفلترة على نفس الرقم. */

/** حركات/مصروفات في العدّاد العربي. */
const DASH_MOVE_FORMS = { zero: 'لا حركات', one: 'حركة واحدة', two: 'حركتين', few: 'حركات', many: 'حركة' };
const DASH_EXPENSE_FORMS = { zero: 'لا مصروفات', one: 'مصروف واحد', two: 'مصروفين', few: 'مصروفات', many: 'مصروف' };

/** حالة سداد شقة واحدة للشهر الحالي: نفس القاعدة في خريطة الشقق وفي لوحة الرئيسية. */
function getResidentBillingStatus(resident) {
    if (typeof getResidentCurrentBillingState === 'function' && getResidentCurrentBillingState(resident) === 'suspended') {
        return { key: 'suspended', label: 'معلّقة', badge: '' };
    }
    const month = getCurrentMonth();
    const outstanding = getMonthOutstanding(resident, month);
    const paid = getMonthlyDuePaidAmount(resident.id, month);
    const previousArrears = calculateCumulativeDebt(resident.id);
    if (previousArrears.totalDebt > 0) {
        return { key: 'overdue', label: 'متأخر', badge: 'ds-badge--danger' };
    }
    if (isResidentNoDueThisMonth(resident, paid)) return { key: 'nodue', label: 'لا مستحق', badge: '' };
    if (outstanding <= 0) return { key: 'paid', label: 'مسدد', badge: 'ds-badge--success' };
    if (paid > 0) return { key: 'partial', label: 'جزئي', badge: 'ds-badge--primary-solid' };
    if (!isSubscriptionMonthOverdue(month)) return { key: 'due', label: 'مستحق', badge: 'ds-badge--info' };
    return { key: 'overdue', label: 'متأخر', badge: 'ds-badge--danger' };
}

/** الشهر النقدي للحركة: يوم القبض لو مسجّل، وإلا شهر الاستحقاق — نفس أساس تقرير الخزنة. */
function dashboardCashMonthOf(item) {
    const label = typeof cashMonthLabelFromIso === 'function' ? cashMonthLabelFromIso(item?.date) : '';
    return label || String(item?.month || '');
}
function dashboardCashMonthRows(kind, month) {
    const rows = Array.isArray(kind === 'income' ? state.income : state.expenses) ? (kind === 'income' ? state.income : state.expenses) : [];
    return rows.filter(item => dashboardCashMonthOf(item) === month && (Number(item.amount) || 0) > 0);
}
function dashboardCashMonthTotal(kind, month) {
    return dashboardCashMonthRows(kind, month).reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
}
function dashboardSortByDateDesc(rows) {
    return rows.slice().sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
}

/** إجمالي المتأخرات: المبلغ وعدد الشقق وأقدم شهر. */
function dashboardArrearsSummary() {
    const residents = Array.isArray(state.residents) ? state.residents : [];
    let total = 0, count = 0, oldest = '', oldestKey = '';
    residents.forEach(resident => {
        const debt = typeof calculateCumulativeDebt === 'function' ? calculateCumulativeDebt(resident.id) : { totalDebt: 0, oldestMonth: null };
        const amount = Number(debt.totalDebt) || 0;
        if (amount <= 0) return;
        total += amount;
        count += 1;
        const key = typeof monthLabelToKey === 'function' ? String(monthLabelToKey(debt.oldestMonth) || '') : '';
        if (key && (!oldestKey || key < oldestKey)) { oldestKey = key; oldest = debt.oldestMonth || ''; }
    });
    return { total: Math.round(total * 100) / 100, count, oldestMonth: oldest };
}

function renderDashboard() {
    const starterCard = document.getElementById('dashboardStarterCard');
    if (starterCard && starterCard.classList) starterCard.classList[state.residents.length > 0 ? 'add' : 'remove']('hidden');
    if (typeof renderDashboardRemindersCard === 'function') renderDashboardRemindersCard();
    const month = getCurrentMonth();
    const monthLabel = displayMonth(month);
    const balances = /** @type {Record<string, number>} */ (state.cashAccountBalances || {});
    const lifetimeIncome = (state.income || []).reduce((s, i) => s + (parseFloat(i.amount) || 0), 0);
    const lifetimeExpense = (state.expenses || []).reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);
    const net = (state.startingBalance || 0) + lifetimeIncome - lifetimeExpense;
    // الصفر العربي «٠» بيطلع نقطة صغيرة في مقاس الأرقام الكبيرة؛ بنلفّه في span أوضح.
    const setFigure = (el, value, suffix = ' ج.م') => {
        if (!el) return;
        const text = fmtNum(value);
        el.innerHTML = `<span class="fig-num">${text === '٠' ? '<span class="fig-zero">٠</span>' : text}</span><span class="fig-unit">${suffix}</span>`;
    };
    const fundLabel = code => typeof getCashAccountLabel === 'function' ? String(getCashAccountLabel(code)).replace('صندوق ', '') : code;
    // في سطر الشرح الرقم ما يتفصلش عن الوحدة اللي بعده: مسافة عادية بتسمح للسطر يتقسم
    // ويسيب «ج.م» لوحدها على سطر جديد. المسافة غير الفاصلة بتخليهم كلمة واحدة.
    const labelMoney = value => fmtMoney(value).replace(/ /g, '\u00A0');
    const labelCount = (count, noun) => `${fmtNum(count)}\u00A0${noun}`;
    // عبارة جاهزة («٣ شقق»): أول مسافة فيها بتتشال، فالرقم يفضل ملزوق بالمعدود.
    const labelPhrase = text => String(text).replace(' ', '\u00A0');
    // الفاصل «·» بيلزق في الكلمتين اللي حواليه (مسافتين غير فاصلتين)، فما بيقفش لا آخر سطر ولا أوله
    // في RTL. المسافة العادية اللي قبله كانت بتسمح للمتصفح يقسم قبل الفاصل، فيبدأ سطر بـ«·» على ٣٢٠px.
    const joinParts = parts => parts.reduce((line, part, index) => (index ? `${line}\u00A0·\u00A0${part}` : part), '');

    // ١) الرصيد النقدي: الخزنة الرئيسية رقم كبير، والصناديق في سطر تحته.
    const mainBalance = Number.isFinite(Number(balances.main)) ? Number(balances.main) : net;
    const netEl = document.getElementById('netBalanceDisplay');
    setFigure(netEl, mainBalance);
    if (netEl) netEl.className = `dash-hero-figure dashboard-fig ${mainBalance >= 0 ? 'dashboard-balance-figure' : 'dash-figure-danger'}`;
    const fundsEl = document.getElementById('otherFundsLabel');
    if (fundsEl) {
        const funds = ['development', 'emergency']
            .map(code => ({ code, value: Number(balances[code]) || 0 }))
            .filter(fund => fund.value !== 0);
        const totalFunds = ['main', 'development', 'emergency'].reduce((sum, code) => sum + (Number.isFinite(Number(balances[code])) ? Number(balances[code]) : 0), 0);
        fundsEl.textContent = funds.length
            ? joinParts([...funds.map(fund => `${fundLabel(fund.code)} ${labelMoney(fund.value)}`), `الإجمالي ${labelMoney(totalFunds)}`])
            : 'كل الفلوس في الخزنة الرئيسية';
    }

    // ١ب) الفلوس الفعلية: كل صندوق لوحده والمجمع (دخل/مصروف/باقي) بتاريخ الحركة.
    if (typeof renderRealCashCard === 'function') renderRealCashCard();

    // ٢) تحصيلات الشهر: النقد اللي دخل الخزنة في الشهر (نفس أساس تقرير الخزنة).
    setFigure(document.getElementById('totalIncomeDisplay'), dashboardCashMonthTotal('income', month));
    const incomeLabel = document.getElementById('incomePeriodLabel');
    if (incomeLabel) incomeLabel.textContent = `${monthLabel} · إجمالي كل التحصيلات ${labelMoney(lifetimeIncome)}`;

    // ٣) المتأخرات: إجمالي المتبقي على الشقق من كل الشهور.
    const arrears = dashboardArrearsSummary();
    setFigure(document.getElementById('totalArrearsDisplay'), arrears.total);
    const arrearsLabel = document.getElementById('arrearsSummaryLabel');
    if (arrearsLabel) {
        arrearsLabel.textContent = arrears.count
            ? joinParts(arrears.oldestMonth
                ? [labelPhrase(arabicCount(arrears.count, APARTMENT_FORMS)), `أقدمها ${displayMonth(arrears.oldestMonth)}`]
                : [labelPhrase(arabicCount(arrears.count, APARTMENT_FORMS))])
            : 'مفيش متأخرات';
    }

    // ٤) الاشتراكات المستحقة: المستحق والمسدد والمتبقي ونسبة التحصيل للشهر الحالي.
    const stats = typeof getMonthCollectionStats === 'function'
        ? getMonthCollectionStats(month)
        : { dueCents: 0, paidCents: 0, outstandingCents: 0, priorBalanceCents: 0, rate: null };
    const dueAmount = (Number(stats.dueCents) || 0) / 100;
    const paidAmount = (Number(stats.paidCents) || 0) / 100;
    const outstanding = (Number(stats.outstandingCents) || 0) / 100;
    const collectionRate = Number.isFinite(Number(stats.rate)) ? Number(stats.rate) : 0;
    setFigure(document.getElementById('duesOutstandingDisplay'), outstanding);
    const duesPaidEl = document.getElementById('duesPaidDisplay');
    const duesDueEl = document.getElementById('duesDueDisplay');
    if (duesPaidEl) duesPaidEl.textContent = fmtNum(paidAmount);
    if (duesDueEl) duesDueEl.textContent = fmtNum(dueAmount);
    const rateEl = document.getElementById('collectionRateDisplay');
    if (rateEl) setFigure(rateEl, collectionRate, '٪');
    // «المسدد» = نقدي + رصيد سابق، والجزء اللي مش نقدي بيتكتب صريح تحته.
    const priorAmount = (Number(stats.priorBalanceCents) || 0) / 100;
    const priorNote = document.getElementById('duesPriorNote');
    const priorEl = document.getElementById('duesPriorDisplay');
    if (priorEl) priorEl.textContent = fmtNum(priorAmount);
    if (priorNote) priorNote.classList[priorAmount > 0 ? 'remove' : 'add']('hidden');
    const rateBar = document.getElementById('collectionRateBar');
    if (rateBar) {
        rateBar.style.width = `${collectionRate}%`;
        rateBar.setAttribute('data-tone', collectionRate >= 80 ? 'success' : collectionRate >= 50 ? 'warning' : 'danger');
        const track = rateBar.parentElement;
        if (track && track.classList) {
            track.classList[collectionRate > 0 ? 'remove' : 'add']('hidden');
            track.setAttribute('aria-valuenow', String(collectionRate));
            track.setAttribute('aria-valuetext', `${fmtNum(collectionRate)}%`);
        }
    }

    // ٥) المصروفات: مصروفات الشهر النقدية + الإجمالي الكلي.
    setFigure(document.getElementById('totalExpenseDisplay'), dashboardCashMonthTotal('expenses', month));
    const expenseLabel = document.getElementById('expensePeriodLabel');
    if (expenseLabel) expenseLabel.textContent = `${monthLabel} · إجمالي كل المصروفات ${labelMoney(lifetimeExpense)}`;

    // ٦) الشقق: مسددة وغير مسددة للشهر الحالي.
    const statuses = (Array.isArray(state.residents) ? state.residents : []).map(resident => getResidentBillingStatus(resident));
    const paidFlats = statuses.filter(status => status.key === 'paid').length;
    const unpaidFlats = statuses.filter(status => ['due', 'partial', 'overdue'].includes(status.key)).length;
    const paidCountEl = document.getElementById('dashPaidCount');
    const unpaidCountEl = document.getElementById('dashUnpaidCount');
    if (paidCountEl) paidCountEl.textContent = fmtNum(paidFlats);
    if (unpaidCountEl) unpaidCountEl.textContent = fmtNum(unpaidFlats);
    const flatsSub = document.getElementById('dashApartmentsSub');
    if (flatsSub) {
        if (!statuses.length) {
            flatsSub.textContent = 'مفيش شقق مسجلة لسه';
        } else {
            // كل حالة سداد واحدة من ستة مفاتيح (paid/due/partial/overdue/nodue/suspended)،
            // فمجموع الأجزاء اللي بتتعرض = عدد الشقق دايمًا، ومفيش رقم بيتشال.
            const countKey = keys => statuses.filter(status => keys.includes(status.key)).length;
            const parts = [labelCount(statuses.length, 'شقة'), labelCount(paidFlats, 'مسددة')];
            if (unpaidFlats) parts.push(labelCount(unpaidFlats, 'مستحقة'));
            const noDueFlats = countKey(['nodue']);
            const suspendedFlats = countKey(['suspended']);
            if (noDueFlats) parts.push(labelCount(noDueFlats, 'لا مستحق'));
            if (suspendedFlats) parts.push(labelCount(suspendedFlats, 'معلّقة'));
            flatsSub.textContent = joinParts(parts);
        }
    }

    renderDashboardRecent();
    renderDashboardAlerts();

    // التحليلات التفصيلية تحت «التحليلات والتفاصيل المالية» زي ما هي.
    const period = getDashboardPeriod();
    const breakdownPeriodLabel = document.getElementById('expenseBreakdownPeriodLabel');
    if (breakdownPeriodLabel) breakdownPeriodLabel.textContent = getDashboardPeriodLabel(period);
    renderCashFlowChart(period);
    renderExpenseBreakdown(period, new Set(getDashboardPeriodMonths(period)));
    renderRecent();
}

/** آخر العمليات: آخر ٤ حركات (تحصيل أو مصروف) بالأحدث. */
function renderDashboardRecent() {
    const host = document.getElementById('dashRecentList');
    if (!host) return;
    const rows = [
        ...(state.income || []).map(item => ({ kind: 'income', item })),
        ...(state.expenses || []).map(item => ({ kind: 'expense', item }))
    ].filter(row => Number.isFinite(new Date(row.item.date || 0).getTime()))
        .sort((a, b) => new Date(b.item.date || 0).getTime() - new Date(a.item.date || 0).getTime())
        .slice(0, 4);
    if (!rows.length) {
        host.innerHTML = '<p class="dash-empty">مفيش عمليات مسجلة لسه.</p>';
        return;
    }
    host.innerHTML = rows.map(row => {
        const isIncome = row.kind === 'income';
        const resident = isIncome ? (state.residents || []).find(item => item.id === row.item.residentId) : null;
        const title = isIncome ? (resident?.name || 'شقة محذوفة') : (row.item.title || 'مصروف');
        const meta = isIncome
            ? `${resident ? `شقة ${toArabicDigits(String(resident.apartmentNumber || '—'))} · ` : ''}${formatDate(row.item.date)}`
            : `${row.item.category || 'مصروف'} · ${formatDate(row.item.date)}`;
        return `<button type="button" class="dash-op" data-on="click" data-action="openTransactionDetail" data-args='${esc(JSON.stringify([row.kind, String(row.item.id)]))}' aria-label="${esc(title)} — تفاصيل الحركة">
            <span class="dash-op-icon ${isIncome ? 'is-income' : 'is-expense'}" aria-hidden="true"><i class="fa-solid ${isIncome ? 'fa-arrow-trend-up' : 'fa-arrow-trend-down'}"></i></span>
            <span class="dash-op-main"><span class="dash-op-title">${esc(title)}</span><span class="dash-op-meta">${esc(meta)}</span></span>
            <span class="dash-op-value ${isIncome ? 'is-income' : 'is-expense'}">${fmtMoney(row.item.amount)}</span>
        </button>`;
    }).join('');
}

/** التنبيهات: تذكيرات المتأخرات + بلاغات الملاك + إشعارات الإدارة. */
function renderDashboardAlerts() {
    const card = document.getElementById('dashboardAlertsCard');
    if (!card) return;
    if (typeof renderDashboardRemindersCard === 'function') renderDashboardRemindersCard();
    const remindersRow = document.getElementById('dashboardRemindersCard');
    // نفس ترتيب الجرس (فلوس ← اشتراكات ← بلاغات ← مراجعة) من نفس الهيلبر، عشان التنبيه يقول أول حاجة مستنية المدير.
    const unreadAll = (Array.isArray(state.managerNotifications) ? state.managerNotifications : []).filter(notification => !notification.readAt);
    const unreadNotifications = typeof sortManagerNotifications === 'function' ? sortManagerNotifications(unreadAll) : unreadAll;
    const unread = unreadNotifications.length;
    // البلاغات المعلّقة مالهاش عدّاد خاص بيها: مصدرها الوحيد إشعار review_needed نفسه،
    // فأي قرار بيقفل الإشعار (أو يحدّث عدده) بيوصل للرئيسية في نفس اللحظة.
    const reportsRow = document.getElementById('dashboardOwnerReportsAlert');
    const reportsText = document.getElementById('dashboardOwnerReportsText');
    const pendingReportsNotification = unreadNotifications.find(notification => notification.kind === 'review_needed') || null;
    const hasPending = Boolean(pendingReportsNotification);
    if (reportsRow) reportsRow.classList.toggle('hidden', !hasPending);
    if (reportsText && hasPending) {
        reportsText.textContent = pendingReportsNotification.title || 'فيه بلاغ دفع مستني قرارك';
    }
    const notifRow = document.getElementById('dashboardNotificationsAlert');
    const notifText = document.getElementById('dashboardNotificationsText');
    const topBucketLabel = unread && typeof groupManagerNotifications === 'function'
        ? (groupManagerNotifications(unreadNotifications)[0]?.label || '')
        : '';
    if (notifRow) notifRow.classList.toggle('hidden', unread === 0);
    if (notifText && unread) {
        notifText.textContent = `${arabicCount(unread, { zero: '', one: 'إشعار واحد جديد', two: 'إشعارين جداد', few: 'إشعارات جداد', many: 'إشعارًا جديد' })} من إدارة العمارة${topBucketLabel ? `، أولها ${topBucketLabel}` : ''}`;
    }
    const remindersShown = Boolean(remindersRow && !remindersRow.classList.contains('hidden'));
    const empty = document.getElementById('dashboardAlertsEmpty');
    if (empty) empty.classList.toggle('hidden', remindersShown || hasPending || unread > 0);
    // الشارة = عدد الإشعارات غير المقروءة وبس. مفيش تجميع: رقم مجمّع جنب أيقونة الإشعارات
    // بيخلي الواحد يسأل «الرقم ده معناه إيه»، والتذكيرات والبلاغات ليها صفوفها بنصها.
    const badge = document.getElementById('dashboardAlertsCount');
    if (badge) {
        // شارة صغيرة برقم لوحده: لاتيني عشان «٥» عربي-هندي في حجم صغير بتتقري صفر.
        badge.textContent = unread ? String(unread) : '';
        badge.classList.toggle('hidden', unread === 0);
    }
}

const DASH_DETAIL_KINDS = ['balance', 'income', 'expenses', 'dues', 'arrears', 'paid', 'unpaid', 'recent'];

function openDashboardDetail(kind) {
    if (typeof requireManager === 'function' && !requireManager()) return;
    renderDashboardDetail(kind);
    if (typeof openModal === 'function') openModal('dashboardDetailModal');
}

function dashDetailMoney(value) {
    return `<b>${fmtMoney(value)}</b>`;
}

function renderDashboardDetail(kind) {
    const key = DASH_DETAIL_KINDS.includes(kind) ? kind : 'balance';
    const month = getCurrentMonth();
    const monthLabel = displayMonth(month);
    const title = document.getElementById('dashDetailTitle');
    const sub = document.getElementById('dashDetailSub');
    const summary = document.getElementById('dashDetailSummary');
    const body = document.getElementById('dashDetailBody');
    const foot = document.getElementById('dashDetailAction');
    const arrearsHost = document.getElementById('unpaidResidentsContainer');
    if (arrearsHost) arrearsHost.replaceChildren();
    if (body) body.innerHTML = '';
    if (summary) summary.innerHTML = '';
    const residents = Array.isArray(state.residents) ? state.residents : [];
    const rowHtml = (titleText, meta, value, tone = '') => `<div class="dash-detail-row"><span class="dash-detail-main"><span class="dash-detail-title">${esc(titleText)}</span><span class="dash-detail-meta">${esc(meta)}</span></span><span class="dash-detail-value ${tone}">${value}</span></div>`;
    const setFoot = (label, action) => {
        if (!foot) return;
        foot.textContent = label;
        foot.setAttribute('data-args', JSON.stringify([action]));
        foot.classList.remove('hidden');
    };

    if (key === 'balance') {
        if (title) title.textContent = 'الرصيد النقدي';
        if (sub) sub.textContent = 'الخزنة الرئيسية والصناديق — الأرصدة دلوقتي';
        const balances = /** @type {Record<string, number>} */ (state.cashAccountBalances || {});
        const lifetimeIncome = (state.income || []).reduce((s, i) => s + (parseFloat(i.amount) || 0), 0);
        const lifetimeExpense = (state.expenses || []).reduce((s, e) => s + (parseFloat(e.amount) || 0), 0);
        const net = (state.startingBalance || 0) + lifetimeIncome - lifetimeExpense;
        const codes = typeof CASH_ACCOUNTS === 'object' && CASH_ACCOUNTS ? Object.keys(CASH_ACCOUNTS) : ['main'];
        let total = 0;
        const rows = codes.map(code => {
            const value = Number.isFinite(Number(balances[code])) ? Number(balances[code]) : (code === 'main' ? net : 0);
            total += value;
            const label = typeof getCashAccountLabel === 'function' ? getCashAccountLabel(code) : code;
            return rowHtml(label, code === 'main' ? 'الرصيد المتاح للصرف' : 'فلوس مخصصة', dashDetailMoney(value), value < 0 ? 'is-danger' : '');
        });
        if (summary) summary.innerHTML = `<div class="dash-detail-total"><span>إجمالي الخزنة والصناديق</span>${dashDetailMoney(total)}</div>`;
        if (body) body.innerHTML = rows.join('');
        setFoot('افتح الخزنة', 'balance');
        return;
    }

    if (key === 'income' || key === 'expenses') {
        const isIncome = key === 'income';
        if (title) title.textContent = isIncome ? 'تحصيلات الشهر' : 'مصروفات الشهر';
        if (sub) sub.textContent = `${monthLabel} · ${isIncome ? 'النقد اللي دخل الخزنة' : 'النقد اللي خرج من الخزنة'} في الشهر`;
        const rows = dashboardSortByDateDesc(dashboardCashMonthRows(key, month));
        const total = rows.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
        if (summary) {
            summary.innerHTML = `<div class="dash-detail-total"><span>${isIncome ? 'إجمالي التحصيلات' : 'إجمالي المصروفات'} · ${arabicCount(rows.length, isIncome ? DASH_MOVE_FORMS : DASH_EXPENSE_FORMS)}</span>${dashDetailMoney(total)}</div>`;
        }
        if (body) {
            body.innerHTML = rows.length ? rows.map(item => {
                if (isIncome) {
                    const resident = residents.find(candidate => candidate.id === item.residentId);
                    const apartment = resident ? `شقة ${toArabicDigits(String(resident.apartmentNumber || '—'))} · ` : '';
                    const fund = typeof getCashAccountLabel === 'function' ? ` · ${getCashAccountLabel(item.cashAccountCode || 'main')}` : '';
                    return rowHtml(resident?.name || 'شقة محذوفة', `${apartment}${formatDate(item.date)}${fund}`, dashDetailMoney(item.amount), 'is-income');
                }
                return rowHtml(item.title || 'مصروف', `${item.category || 'مصروف'} · ${formatDate(item.date)}`, dashDetailMoney(item.amount), 'is-expense');
            }).join('') : '<p class="dash-empty">مفيش حركات مسجلة في الشهر ده.</p>';
        }
        setFoot(isIncome ? 'افتح التحصيلات' : 'افتح المصروفات', key);
        return;
    }

    if (key === 'dues') {
        if (title) title.textContent = 'الاشتراكات المستحقة';
        if (sub) sub.textContent = `${monthLabel} · المستحق والمسدد والمتبقي لكل شقة`;
        const stats = typeof getMonthCollectionStats === 'function' ? getMonthCollectionStats(month) : { dueCents: 0, paidCents: 0, outstandingCents: 0, rate: null };
        const due = (Number(stats.dueCents) || 0) / 100;
        const paid = (Number(stats.paidCents) || 0) / 100;
        const remaining = (Number(stats.outstandingCents) || 0) / 100;
        const rate = Number.isFinite(Number(stats.rate)) ? Number(stats.rate) : 0;
        if (summary) {
            summary.innerHTML = `<div class="dash-detail-cells">
                <div><span>المستحق</span>${dashDetailMoney(due)}</div>
                <div><span>المسدد</span>${dashDetailMoney(paid)}</div>
                <div><span>المتبقي</span>${dashDetailMoney(remaining)}</div>
                <div><span>نسبة التحصيل</span><b>${fmtNum(rate)}٪</b></div>
            </div>`;
        }
        const rows = residents.map(resident => ({
            resident,
            due: typeof getMonthlyDueAmountForMonth === 'function' ? getMonthlyDueAmountForMonth(resident, month) : 0,
            paid: getMonthlyDuePaidAmount(resident.id, month)
        })).filter(row => row.due > 0 || row.paid > 0)
            .sort((a, b) => (b.due - b.paid) - (a.due - a.paid));
        if (body) {
            body.innerHTML = rows.length ? rows.map(row => {
                const left = Math.max(0, Math.round((row.due - row.paid) * 100) / 100);
                return rowHtml(displayPersonName(row.resident.name), `شقة ${toArabicDigits(String(row.resident.apartmentNumber || '—'))} · مستحق ${fmtNum(row.due)} · مسدد ${fmtNum(row.paid)}`, dashDetailMoney(left), left > 0 ? 'is-danger' : 'is-income');
            }).join('') : '<p class="dash-empty">مفيش اشتراكات مستحقة الشهر ده.</p>';
        }
        setFoot('افتح الشقق', 'dues');
        return;
    }

    if (key === 'arrears') {
        if (title) title.textContent = 'المتأخرات';
        if (sub) sub.textContent = 'الشقق اللي عليها فلوس من شهور سابقة — والتذكير من هنا';
        const arrears = dashboardArrearsSummary();
        if (summary) {
            summary.innerHTML = `<div class="dash-detail-total"><span>${arrears.count ? arabicCount(arrears.count, APARTMENT_FORMS) : 'مفيش متأخرات'}</span>${dashDetailMoney(arrears.total)}</div>`;
        }
        if (typeof renderUnpaidResidents === 'function') renderUnpaidResidents();
        setFoot('تذكيرات المتأخرات', 'arrears');
        return;
    }

    if (key === 'paid' || key === 'unpaid') {
        const isPaid = key === 'paid';
        if (title) title.textContent = isPaid ? 'الشقق المسددة' : 'الشقق غير المسددة';
        if (sub) sub.textContent = `${monthLabel} · ${isPaid ? 'دفعت اشتراك الشهر بالكامل' : 'لسه عليها باقي في الشهر'}`;
        const wanted = isPaid ? ['paid'] : ['due', 'partial', 'overdue'];
        const rows = residents.map(resident => {
            const status = getResidentBillingStatus(resident);
            return { resident, status, paid: getMonthlyDuePaidAmount(resident.id, month), due: typeof getMonthlyDueAmountForMonth === 'function' ? getMonthlyDueAmountForMonth(resident, month) : 0 };
        }).filter(row => wanted.includes(row.status.key));
        const total = rows.reduce((sum, row) => sum + (isPaid ? row.paid : Math.max(0, row.due - row.paid)), 0);
        if (summary) summary.innerHTML = `<div class="dash-detail-total"><span>${arabicCount(rows.length, APARTMENT_FORMS)}</span>${dashDetailMoney(Math.round(total * 100) / 100)}</div>`;
        if (body) {
            body.innerHTML = rows.length ? rows.map(row => {
                const left = Math.max(0, Math.round((row.due - row.paid) * 100) / 100);
                const meta = isPaid ? `دفعت ${fmtMoney(row.paid)}` : `مستحق ${fmtNum(row.due)} · دفع ${fmtNum(row.paid)}`;
                return rowHtml(displayPersonName(row.resident.name), `شقة ${toArabicDigits(String(row.resident.apartmentNumber || '—'))} · ${meta}`, dashDetailMoney(isPaid ? row.paid : left), isPaid ? 'is-income' : 'is-danger');
            }).join('') : `<p class="dash-empty">${isPaid ? 'مفيش شقق سددت الشهر ده لسه.' : 'كل الشقق مسددة الشهر ده.'}</p>`;
        }
        setFoot('افتح الشقق', key);
        return;
    }

    // recent
    if (title) title.textContent = 'آخر العمليات المالية';
    if (sub) sub.textContent = 'آخر ١٢ حركة على الخزنة — تحصيل ومصروف';
    const rows = [
        ...(state.income || []).map(item => ({ kind: 'income', item })),
        ...(state.expenses || []).map(item => ({ kind: 'expense', item }))
    ].filter(row => Number.isFinite(new Date(row.item.date || 0).getTime()))
        .sort((a, b) => new Date(b.item.date || 0).getTime() - new Date(a.item.date || 0).getTime())
        .slice(0, 12);
    if (body) {
        body.innerHTML = rows.length ? rows.map(row => {
            const isIncome = row.kind === 'income';
            const resident = isIncome ? residents.find(item => item.id === row.item.residentId) : null;
            const titleText = isIncome ? (resident?.name || 'شقة محذوفة') : (row.item.title || 'مصروف');
            const meta = `${isIncome ? 'تحصيل' : 'مصروف'} · ${formatDate(row.item.date)}`;
            return rowHtml(titleText, meta, dashDetailMoney(row.item.amount), isIncome ? 'is-income' : 'is-expense');
        }).join('') : '<p class="dash-empty">مفيش عمليات مسجلة لسه.</p>';
    }
    setFoot('افتح التحصيلات', 'recent');
}

/** لوحة تفاصيل حركة واحدة: التاريخ والنوع والمبلغ والشقة والمستأجر وطريقة الدفع ورقم الإيصال ومين سجّلها. */
function openTransactionDetail(kind, id) {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const isIncome = String(kind) === 'income';
    const rows = isIncome ? (state.income || []) : (state.expenses || []);
    const item = rows.find(row => String(row.id) === String(id));
    if (!item) {
        if (typeof toast === 'function') toast('الحركة مش موجودة — حدّث الصفحة وحاول تاني.', 'error');
        return false;
    }
    renderTransactionDetail(isIncome, item);
    if (typeof openModal === 'function') openModal('dashboardDetailModal');
    return true;
}

function renderTransactionDetail(isIncome, item) {
    const title = document.getElementById('dashDetailTitle');
    const sub = document.getElementById('dashDetailSub');
    const summary = document.getElementById('dashDetailSummary');
    const body = document.getElementById('dashDetailBody');
    const foot = document.getElementById('dashDetailAction');
    const arrearsHost = document.getElementById('unpaidResidentsContainer');
    if (arrearsHost) arrearsHost.replaceChildren();
    const residents = Array.isArray(state.residents) ? state.residents : [];
    const resident = isIncome ? residents.find(row => row.id === item.residentId) : null;
    const field = (label, value) => `<div class="dash-detail-row"><span class="dash-detail-main"><span class="dash-detail-title">${esc(label)}</span></span><span class="dash-detail-value">${value}</span></div>`;
    const longField = (label, value) => `<div class="dash-detail-row"><span class="dash-detail-main"><span class="dash-detail-title">${esc(label)}</span><span class="dash-detail-meta">${esc(value)}</span></span></div>`;
    // مين سجّل الحركة: اسم مدير العمارة الحالي، وده مش تتبّع أوديت حقيقي — التطبيق مش بيقرأ
    // income.created_by من السيرفر، فالسطر ده معناه «المدير اللي بيسجّل التحصيلات»، مش «مين عمل العملية دي بالذات».
    // لو احتجنا أوديت حقيقي، محتاج عمود يتقرأ مع الحركة نفسها.
    const recorder = String(state.managerName || '').trim() || 'مدير العمارة';
    const monthLabel = item.month ? displayMonth(item.month) : '';
    if (title) title.textContent = 'تفاصيل الحركة';
    if (sub) sub.textContent = `${isIncome ? 'تحصيل' : 'مصروف'} · ${formatDate(item.date)}`;
    if (summary) {
        summary.innerHTML = `<div class="dash-detail-total"><span>${isIncome ? 'المبلغ المحصّل' : 'المبلغ المصروف'}</span>${dashDetailMoney(item.amount)}</div>`;
    }
    const parts = [field('التاريخ', esc(formatDate(item.date)))];
    if (isIncome) {
        const purpose = typeof getIncomePurposeLabel === 'function' ? getIncomePurposeLabel(item.purposeCode) : 'اشتراك شهري';
        parts.push(field('النوع', esc(`تحصيل · ${purpose}`)));
        if (monthLabel) parts.push(field('الشهر', esc(monthLabel)));
        parts.push(field('الشقة', esc(resident ? `شقة ${toArabicDigits(String(resident.apartmentNumber || '—'))}` : 'شقة محذوفة')));
        if (resident?.name) parts.push(field('المستأجر', esc(String(resident.name || '').replace(/\s*\/\s*/g, '/'))));
        if (item.paymentMethod) parts.push(field('طريقة الدفع', esc(typeof getIncomePaymentMethodLabel === 'function' ? getIncomePaymentMethodLabel(item.paymentMethod) : item.paymentMethod)));
        if (item.cashAccountCode) parts.push(field('الصندوق', esc(typeof getCashAccountLabel === 'function' ? getCashAccountLabel(item.cashAccountCode) : item.cashAccountCode)));
        parts.push(field('رقم الإيصال', esc(incomeReceiptReference(item))));
    } else {
        parts.push(field('النوع', esc(`مصروف · ${item.category || 'مصروف'}`)));
        if (monthLabel) parts.push(field('الشهر', esc(monthLabel)));
        if (item.title) parts.push(longField('البيان', item.title));
    }
    parts.push(field('سجّلها', esc(recorder)));
    const note = isIncome && typeof stripIncomeBatchNote === 'function' ? stripIncomeBatchNote(item.notes) : String(item.notes || '').trim();
    if (note) parts.push(longField('ملاحظات', note));
    if (body) body.innerHTML = parts.join('');
    if (foot) {
        foot.textContent = isIncome ? 'افتح التحصيلات' : 'افتح المصروفات';
        foot.setAttribute('data-args', JSON.stringify([isIncome ? 'income' : 'expenses']));
        foot.classList.remove('hidden');
    }
}

/** زر «افتح الشاشة الكاملة» جوه لوحة التفاصيل. */
function dashboardDetailGo(kind) {
    if (typeof closeModal === 'function') closeModal('dashboardDetailModal');
    const key = String(kind || '');
    if (key === 'arrears') {
        if (typeof openArrearsRemindersList === 'function') openArrearsRemindersList('');
        return;
    }
    if (key === 'balance') { switchTab('cashbox'); return; }
    if (key === 'expenses') { switchTab('expenses'); return; }
    if (key === 'paid' || key === 'unpaid') {
        const select = /** @type {HTMLSelectElement} */ (document.getElementById('residentStatusFilter'));
        if (select) select.value = key;
        switchTab('residents');
        if (typeof renderResidentsGrid === 'function') renderResidentsGrid();
        return;
    }
    if (key === 'dues') { switchTab('residents'); return; }
    switchTab('income');
}

/** بلاغات الملاك: نفس المسار اللي إشعارات الإدارة بتفتحه (تقرير المتأخرات ← طابور البلاغات). */
function openOwnerReportsQueue() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    switchTab('reports');
    if (typeof switchReportTab === 'function') switchReportTab('arrears');
    requestAnimationFrame(() => requestAnimationFrame(() => {
        if (typeof focusOwnerReportsQueue === 'function') focusOwnerReportsQueue();
    }));
}

/** اسم الشهر الكامل من غير السنة: «أغسطس» مش «أغسط». القطع بالـCSS ممنوع. */
function shortMonthLabel(month) {
    return String(month || '').trim().split(/\s+/)[0] || '';
}

function renderCashFlowChart(period = getDashboardPeriod()) {
    const c = document.getElementById('cashFlowChartContainer');
    const months = period === 'all'
        ? (typeof getRecentMonthLabels === 'function' ? getRecentMonthLabels(6) : getActiveBuildingMonths().slice(-6))
        : getDashboardPeriodMonths(period);
    const periodLabel = document.getElementById('cashFlowPeriodLabel');
    if (periodLabel) periodLabel.textContent = displayMonth(period === 'all' ? 'عرض آخر ٦ أشهر' : getDashboardPeriodLabel(period));
    c.setAttribute('role', 'img');
    c.setAttribute('aria-label', `مخطط مقارنة التحصيلات والمصروفات — ${periodLabel?.textContent || 'آخر ستة أشهر'}`);
    if (!months.length) { c.innerHTML = '<p class="text-slate-500 text-xs text-center w-full py-6">لا توجد بيانات</p>'; return; }
    const inc = {}, exp = {};
    months.forEach(m => { inc[m]=0; exp[m]=0; });
    state.income.forEach(i => { if (inc[i.month]!==undefined) inc[i.month]+=parseFloat(i.amount)||0; });
    state.expenses.forEach(e => { if (exp[e.month]!==undefined) exp[e.month]+=parseFloat(e.amount)||0; });
    const max = Math.max(1, ...Object.values(inc), ...Object.values(exp));
    c.innerHTML = months.map(m => {
        const ih = (inc[m]/max)*100, eh = (exp[m]/max)*100;
        return `<div class="flex flex-col items-center flex-1 gap-1 cash-flow-col">
            <div class="flex items-end gap-0.5 w-full justify-center" style="height:100px;">
                <div class="bg-emerald-500 rounded-t w-2 sm:w-3" style="height:${Math.max(2,ih)}%;" title="تحصيل ${fmtNum(inc[m])}"></div>
                <div class="bg-rose-500 rounded-t w-2 sm:w-3" style="height:${Math.max(2,eh)}%;" title="مصروف ${fmtNum(exp[m])}"></div>
            </div>
            <span class="text-xs text-slate-500 w-full text-center whitespace-nowrap cash-flow-label">${esc(shortMonthLabel(m))}</span>
        </div>`;
    }).join('');
}

function renderUnpaidResidents() {
    const c = document.getElementById('unpaidResidentsContainer');
    if (!c) return;
    if (!state.residents.length) { c.innerHTML = '<p class="text-slate-500 text-xs text-center py-2">أضف شقق أولاً</p>'; return; }
    const list = state.residents.map(r => ({ r, d: calculateCumulativeDebt(r.id) })).filter(x => x.d.count > 0);
    if (!list.length) { c.innerHTML = '<p class="text-emerald-400 text-xs text-center py-2">✅ لا توجد متأخرات</p>'; return; }
    c.innerHTML = list.map(x => `
        <div class="flex items-center justify-between app-input rounded-2xl p-2.5 border">
            <div class="flex items-center gap-2 min-w-0">
                <div class="w-8 h-8 rounded-xl bg-amber-500/10 text-amber-400 border border-amber-500/20 flex items-center justify-center text-xs font-bold shrink-0">${esc(toArabicDigits(x.r.apartmentNumber||'?'))}</div>
                <div class="min-w-0"><p class="text-xs font-bold truncate">${esc(displayPersonName(x.r.name))}</p><p class="text-xs text-slate-500">${toArabicDigits(x.d.count)} شهر عليه رصيد</p></div>
            </div>
            <div class="text-right shrink-0">
                <p class="text-xs font-black text-rose-400">${fmtMoney(x.d.totalDebt)}</p>
                    <button data-on="click" data-action="sendWhatsAppReminder" data-args='${esc(JSON.stringify([String(x.r.id)]))}' aria-label="إرسال تذكير واتساب إلى ${esc(displayPersonName(x.r.name))}" class="text-xs text-emerald-400 hover:underline"><i class="fa-brands fa-whatsapp"></i> تذكير</button>
            </div>
        </div>`).join('');
}

function renderExpenseBreakdown(period = getDashboardPeriod(), periodMonths = null) {
    const c = document.getElementById('expenseCategoriesBreakdown');
    const by = {};
    state.expenses.filter(expense => matchesDashboardPeriod(expense, period, periodMonths))
        .forEach(e => { const k = e.category||'أخرى'; by[k] = (by[k]||0) + (parseFloat(e.amount)||0); });
    const entries = Object.entries(by).sort((a,b) => b[1]-a[1]);
    if (!entries.length) { c.innerHTML = '<p class="text-slate-500 text-xs text-center py-2">لا توجد مصروفات</p>'; return; }
    const total = entries.reduce((s,[,v]) => s+v, 0);
    c.innerHTML = entries.map(([k,v]) => {
        const pct = (v/total)*100;
        return `<div><div class="flex justify-between text-xs mb-1"><span class="font-bold">${esc(k)}</span><span class="text-slate-400">${fmtMoney(v)} (${fmtNum(pct.toFixed(0)) + '٪'})</span></div>
        <div class="h-2 bg-slate-800 rounded-full overflow-hidden"><div class="h-full bg-gradient-to-r from-rose-500 to-amber-500 rounded-full" style="width:${pct}%"></div></div></div>`;
    }).join('');
}

/**
 * An expense is counted in its due month, not on the day it was paid. When the two fall in different
 * months the row says so, so a manager does not read the month as the payment date.
 * @param {{ month?: string, date?: string }} expense
 * @returns {string} an escaped note, or '' when both fall in the same month
 */
function expenseDueMonthNote(expense) {
    const dueKey = String(monthLabelToKey(expense?.month || '') || '').slice(0, 7);
    const paidAt = expense?.date ? new Date(expense.date) : null;
    if (!dueKey || !paidAt || Number.isNaN(paidAt.getTime())) return '';
    const paidKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit' })
        .format(paidAt).slice(0, 7);
    if (paidKey === dueKey) return '';
    return `<p class="text-xs text-amber-300">شهر الاستحقاق ${esc(displayMonth(expense.month))} مختلف عن تاريخ الصرف ${esc(formatDate(expense.date))}</p>`;
}

function renderRecent() {
    const ri = [...state.income].sort((a,b) => new Date(b.date).getTime()-new Date(a.date).getTime()).slice(0,4);
    const re = [...state.expenses].sort((a,b) => new Date(b.date).getTime()-new Date(a.date).getTime()).slice(0,4);
    const ic = document.getElementById('recentIncomeList');
    ic.innerHTML = ri.length ? ri.map(i => { const r = state.residents.find(x => x.id === i.residentId); return `
        <div class="flex justify-between items-center app-input p-2 rounded-xl border text-xs">
            <div class="min-w-0"><p class="font-bold break-words">${esc(r?.name||'محذوف')}</p><p class="text-xs text-slate-500">${esc(displayMonth(i.month||''))} • ${esc(renderPurposeLabel(i.purposeCode))}</p></div>
            <span class="text-emerald-400 font-black shrink-0">${fmtNum(i.amount)}</span>
        </div>`; }).join('') : '<p class="text-slate-500 text-xs text-center py-2">لا توجد تحصيلات</p>';
    const ec = document.getElementById('recentExpenseList');
    ec.innerHTML = re.length ? re.map(e => `
        <div class="flex justify-between items-center app-input p-2 rounded-xl border text-xs">
            <div class="min-w-0"><p class="font-bold break-words">${esc(e.title)}</p><p class="text-xs text-slate-500">${esc(e.category||'')}</p></div>
            <span class="text-rose-400 font-black shrink-0">${fmtNum(e.amount)}</span>
        </div>`).join('') : '<p class="text-slate-500 text-xs text-center py-2">لا توجد مصروفات</p>';
}

function renderNotices() {
    const c = document.getElementById('noticeBoardContent');
    // قسم «إعلانات العمارة» بيختفي وهو فاضي. النشر بقى له زر دايم في الإجراءات السريعة،
    // فأزرار «نشر» و«نسخ» بتختفي معاه لأنها مش ليها معنى من غير إعلانات.
    const section = c ? c.closest('details') : null;
    if (section) section.classList.toggle('hidden', !state.notices.length);
    if (!state.notices.length) { c.innerHTML = ''; return; }
    c.innerHTML = state.notices.slice().reverse().map(n => `
        <div class="app-input p-3 rounded-2xl border">
            <p class="text-xs leading-relaxed whitespace-pre-line">${esc(toArabicDigits(n.text))}</p>
            <div class="flex justify-between items-center mt-2 pt-2 border-t border-slate-700/50">
                <span class="text-xs text-slate-500">${formatDate(n.date)}</span>
                <button data-on="click" data-action="deleteNotice" data-args='${esc(JSON.stringify([String(n.id)]))}' aria-label="حذف الإعلان" class="text-xs text-rose-400 hover:underline"><i class="fa-solid fa-trash"></i> حذف</button>
            </div>
        </div>`).join('');
}

function populateIncomeListFilters() {
    const definitions = [
        { id: 'filterIncomeMonth', label: 'كل الشهور', values: sortMonthLabelsDesc([...new Set((state.income || []).map(item => item.month).filter(Boolean))]), format: displayMonth, sorted: true },
        { id: 'filterIncomePurpose', label: 'كل الأغراض', values: [...new Set((state.income || []).map(item => item.purposeCode || 'subscription'))], format: renderPurposeLabel },
        { id: 'filterIncomeCashbox', label: 'كل الصناديق', values: [...new Set((state.income || []).map(item => item.cashAccountCode || 'main'))], format: renderCashAccountLabel },
        { id: 'filterIncomePaymentMethod', label: 'كل طرق الدفع', values: [...new Set((state.income || []).map(item => item.paymentMethod || '__unspecified__'))], format: value => value === '__unspecified__' ? 'غير محدد' : getIncomePaymentMethodLabel(value) }
    ];
    definitions.forEach(definition => {
        const select = /** @type {HTMLSelectElement} */ (document.getElementById(definition.id));
        if (!select) return;
        const selected = select.value;
        const options = (definition.sorted ? definition.values : definition.values
            .sort((a, b) => String(definition.format(a)).localeCompare(String(definition.format(b)), 'ar-EG')))
            .map(value => `<option value="${esc(value)}">${esc(definition.format(value))}</option>`)
            .join('');
        select.innerHTML = `<option value="">${definition.label}</option>` + options;
        select.value = definition.values.includes(selected) ? selected : '';
    });
}

function getIncomeListBatchKey(item) {
    const reference = typeof getIncomeBatchReference === 'function'
        ? getIncomeBatchReference(item)
        : '';
    return reference ? `${item.residentId}:${item.date}:${reference}` : `income:${item.id}`;
}

/* «٠» جوه رقم كبير بيطلع نقطة صغيرة مش صفر مقروء؛ بنلفّه في span أوضح (نفس .fig-zero).
   الرقم نفسه ما بيتغيّرش، والورق والتصدير بيفضلوا زي ما هما. */
function figureZero(text) {
    return text === '٠' ? '<span class="fig-zero">٠</span>' : text;
}

/* One «⋯» row menu for every collection row: the same trigger, the same item layout and the same
   closing rules. It is a native <details> that opens inside its row, so it pushes the rows below
   down instead of floating over a card or behind the bottom nav. */
function renderRowMenu(label, items) {
    const buttons = items.map(item => `
                        <button type="button"${item.danger ? ' class="is-danger"' : ''} data-on="click" data-action="${esc(item.action)}" data-args='${esc(JSON.stringify(item.args))}' aria-label="${esc(item.ariaLabel)}"><i class="fa-solid ${esc(item.icon)}" aria-hidden="true"></i><span>${esc(item.text)}</span></button>`).join('');
    return `<details class="row-menu">
                    <summary class="row-menu-toggle" aria-label="${esc(label)}"><i class="fa-solid fa-ellipsis" aria-hidden="true"></i></summary>
                    <div class="row-menu-list">${buttons}
                    </div>
                </details>`;
}

function renderIncomeListRow(i, resident, rowIndexLabel = '') {
    const displayNotes = stripIncomeBatchNote(i.notes);
    // A batch position ("٢/٣") is information; a plain row number is not, and it used to sit next
    // to the apartment number as if it were one.
    const indexBadge = String(rowIndexLabel || '').includes('/')
        ? `<span class="income-entry-index text-xs font-bold text-slate-500 min-w-[1.75rem] text-center shrink-0" aria-hidden="true">${esc(displayMonth(rowIndexLabel))}</span>`
        : '';
    return `
        <div class="income-row ds-card-row flex justify-between items-center gap-2 py-2 border-t border-slate-500/10 first:border-t-0">
            <div class="flex items-start gap-2 min-w-0">
                ${indexBadge}
                <div class="income-entry-apt w-9 h-9 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 flex items-center justify-center text-xs font-bold shrink-0" title="شقة ${esc(toArabicDigits(resident?.apartmentNumber || '?'))}" aria-label="شقة ${esc(toArabicDigits(resident?.apartmentNumber || '?'))}">${esc(toArabicDigits(resident?.apartmentNumber || '?'))}</div>
                <div class="min-w-0">
                    <p class="text-xs font-bold truncate">${esc(resident?.name || 'محذوف')}</p>
                    <p class="text-xs text-slate-500 income-entry-meta">${esc(formatApartmentLabelArabic(resident?.apartmentNumber))} • ${esc(displayMonth(i.month || ''))} • ${formatDate(i.date)} • ${esc(getIncomePaymentMethodLabel(i.paymentMethod))}</p>
                    <span class="cash-account-tag mt-1">${esc(renderPurposeLabel(i.purposeCode))}</span>
                    <span class="cash-account-tag mt-1"><i class="fa-solid fa-vault" aria-hidden="true"></i>${esc(renderCashAccountLabel(i.cashAccountCode))}</span>
                    ${displayNotes ? `<p class="mt-1 text-xs text-slate-400 income-note"><i class="fa-solid fa-note-sticky ml-1" aria-hidden="true"></i>${esc(displayNotes)}</p>` : ''}
                </div>
            </div>
            <div class="income-row-actions ds-card-actions flex items-center gap-2 shrink-0">
                <span class="ds-amount ds-amount--income ds-amount--sm whitespace-nowrap">${fmtMoneyExact(i.amount)} <span class="ds-amount__currency">ج.م</span></span>
                ${renderRowMenu('إجراءات التحصيل', [
                    { action: 'openIncomeReceiptModal', args: [String(i.id)], icon: 'fa-print', text: 'عرض الإيصال', ariaLabel: `عرض إيصال ${resident?.name || 'محذوف'}` },
                    { action: 'sendIncomeReceiptOnWhatsApp', args: [String(i.id)], icon: 'fa-whatsapp', text: 'إرسال إيصال واتساب', ariaLabel: `إرسال إيصال واتساب ${resident?.name || 'محذوف'}` },
                    { action: 'openIncomeEditModal', args: [String(i.id)], icon: 'fa-pen', text: 'تعديل', ariaLabel: `تعديل تحصيل ${resident?.name || 'محذوف'}` },
                    { action: 'deleteIncome', args: [String(i.id)], icon: 'fa-trash', text: 'حذف', ariaLabel: `حذف التحصيل ${resident?.name || 'محذوف'}`, danger: true },
                ])}
            </div>
        </div>`;
}

function toggleIncomeFilters() {
    const panel = document.getElementById('incomeFiltersMore');
    const toggle = document.getElementById('incomeFiltersToggle');
    if (!panel || !toggle) return;
    const open = panel.classList.toggle('hidden') === false;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.classList.toggle('is-open', open);
}

function updateIncomeFiltersToggleBadge() {
    const badge = document.getElementById('incomeFiltersActiveCount');
    if (!badge) return;
    const active = ['filterIncomeMonth', 'filterIncomePurpose', 'filterIncomeCashbox', 'filterIncomePaymentMethod']
        .filter(id => { const el = /** @type {HTMLSelectElement|null} */ (document.getElementById(id)); return el && el.value; }).length;
    badge.textContent = active ? `(${fmtNum(active)})` : '';
    badge.classList.toggle('hidden', !active);
}

// ── Row menu (⋯) on a collection row ────────────────────────────────────────
/*
 * The menu is a native <details> that renders inside its row: opening it grows the row and pushes
 * the rows below down, so no action is ever covered and «حذف» never lands behind the bottom nav.
 * It opened before but nothing ever closed it — it stayed on screen after a choice ran, after a
 * tap elsewhere, after the list scrolled and after the tab changed. Those closing rules have one
 * owner here.
 */
const ROW_MENU_SELECTOR = '.row-menu';
const ROW_MENU_LIST_SELECTOR = '.row-menu-list';
const ROW_MENU_SCROLL_KEYS = new Set(['PageDown', 'PageUp', 'ArrowDown', 'ArrowUp', 'Home', 'End', ' ']);

/** Close every open row menu, optionally keeping one. */
function closeRowMenus(keepOpen) {
    document.querySelectorAll(ROW_MENU_SELECTOR + '[open]').forEach(node => {
        const menu = /** @type {HTMLDetailsElement} */ (node);
        if (menu === keepOpen) return;
        menu.open = false;
    });
}

let rowMenuWired = false;
function initRowMenuBehaviour() {
    if (rowMenuWired || typeof document === 'undefined' || typeof document.addEventListener !== 'function') return;
    rowMenuWired = true;
    // one menu at a time
    document.addEventListener('toggle', event => {
        const menu = event.target;
        if (!(menu instanceof Element) || !menu.matches(ROW_MENU_SELECTOR)) return;
        if (/** @type {HTMLDetailsElement} */ (menu).open) closeRowMenus(menu);
    }, true);
    // A card menu floats over its card, so it must never drop behind the bottom bar: when the
    // panel would leave the screen it opens upward instead. The card keeps its height either way.
    document.addEventListener('toggle', event => {
        const menu = event.target;
        if (!(menu instanceof Element) || !menu.matches(ROW_MENU_SELECTOR)) return;
        menu.classList.remove('is-up');
        if (!(/** @type {HTMLDetailsElement} */ (menu)).open) return;
        if (!menu.closest('.ds-card-actions')) return;
        const list = menu.querySelector(ROW_MENU_LIST_SELECTOR);
        if (!list) return;
        // الشريط السفلي جزء من الأرض، فالمدى المتاح هو أعلاه مش آخر الشاشة
        const bar = document.querySelector('nav.fixed.bottom-0');
        const floor = bar ? bar.getBoundingClientRect().top : window.innerHeight;
        if (list.getBoundingClientRect().bottom <= floor - 8) return;
        menu.classList.add('is-up');
        // ولو مفيش مكان فوق كمان، تفضل نازلة وتتسكرول جوه الكارت
        if (list.getBoundingClientRect().top < 8) menu.classList.remove('is-up');
    }, true);
    // a chosen item closes the menu before its action runs
    document.addEventListener('click', event => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.closest(ROW_MENU_LIST_SELECTOR + ' button')) closeRowMenus();
    }, true);
    // a tap anywhere else closes it
    document.addEventListener('pointerdown', event => {
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.closest(ROW_MENU_SELECTOR)) return;
        closeRowMenus();
    }, true);
    // Scrolling closes it. These listen for the gesture, not the scroll event: the page scrolls
    // smoothly, so opening a row near an edge emits scroll events of its own that would close the
    // menu the moment it appeared. A gesture is always the user's.
    const closeOnScrollGesture = event => {
        const target = event.target;
        if (target instanceof Element && target.closest(ROW_MENU_SELECTOR)) return;
        closeRowMenus();
    };
    document.addEventListener('wheel', closeOnScrollGesture, { capture: true, passive: true });
    document.addEventListener('touchmove', closeOnScrollGesture, { capture: true, passive: true });
    document.addEventListener('keydown', event => {
        if (!ROW_MENU_SCROLL_KEYS.has(event.key)) return;
        closeOnScrollGesture(event);
    }, true);
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('resize', () => closeRowMenus());
}

if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initRowMenuBehaviour);
    else initRowMenuBehaviour();
}

const INCOME_APARTMENT_COLLATOR = new Intl.Collator('ar', { numeric: true });

function normalizeApartmentSortKey(value) {
    return String(value ?? '').trim()
        .replace(/[\u0660-\u0669]/g, ch => String(ch.charCodeAt(0) - 0x0660))
        .replace(/[\u06F0-\u06F9]/g, ch => String(ch.charCodeAt(0) - 0x06F0));
}

// ترتيب عرض فقط: رقم الشقة (طبيعي: 2 قبل 10)، ثم الأحدث تاريخًا لنفس الشقة.
// لا يغيّر البيانات المخزنة ولا الإجماليات.
function sortIncomeListByApartment(income, residents) {
    const apartmentById = new Map((residents || []).map(r => [r.id, normalizeApartmentSortKey(r.apartmentNumber)]));
    const time = item => { const t = new Date(item.date).getTime(); return Number.isFinite(t) ? t : 0; };
    return [...income].sort((a, b) => {
        const ka = apartmentById.get(a.residentId) || '';
        const kb = apartmentById.get(b.residentId) || '';
        if (ka !== kb) {
            if (!ka) return 1;
            if (!kb) return -1;
            const c = INCOME_APARTMENT_COLLATOR.compare(ka, kb);
            if (c) return c;
        }
        return time(b) - time(a);
    });
}

const INCOME_LIST_PAGE_SIZE = 6;
const INCOME_VIEW_PREF = 'incomeView';
const INCOME_TABLE_PAGE_SIZE = 100;
let incomeTableVisibleRows = INCOME_TABLE_PAGE_SIZE;

/** طريقة العرض المختارة لسجل التحصيلات: الكروت هي الافتراضي، والجدول اختيار المستخدم. */
function normalizeIncomeView(value) {
    return value === 'table' ? 'table' : 'cards';
}

/** واجهة تفضيلات الجهاز (js/ui-prefs.js) — بتتحمّل قبلنا ومابتظهرش في أنواع النافذة. */
function uiPrefsApi() {
    const api = typeof window !== 'undefined' ? (/** @type {any} */ (window)).ManzilUiPrefs : null;
    return api && typeof api.read === 'function' ? api : null;
}

function getIncomeView() {
    const api = uiPrefsApi();
    const prefs = api ? api.read() : null;
    return normalizeIncomeView(prefs ? prefs[INCOME_VIEW_PREF] : '');
}

/** بيطبّق العرض على الشاشة: كونتينر واحد ظاهر، والزر المختار عليه aria-pressed. */
function applyIncomeView(view) {
    const isTable = normalizeIncomeView(view) === 'table';
    const cards = document.getElementById('incomeCardsList');
    const table = document.getElementById('incomeTableWrap');
    if (cards) cards.classList.toggle('hidden', isTable);
    if (table) table.classList.toggle('hidden', !isTable);
    const cardsBtn = document.getElementById('incomeViewCardsBtn');
    const tableBtn = document.getElementById('incomeViewTableBtn');
    if (cardsBtn) cardsBtn.setAttribute('aria-pressed', String(!isTable));
    if (tableBtn) tableBtn.setAttribute('aria-pressed', String(isTable));
}

/** اختيار المستخدم: بيتحفظ على جهازه وبيرسم الشاشة على طول. */
function setIncomeView(view) {
    const next = normalizeIncomeView(view);
    const api = uiPrefsApi();
    if (api) api.write({ incomeView: next });
    applyIncomeView(next);
    renderIncomeTable();
}
let incomeListVisibleGroups = INCOME_LIST_PAGE_SIZE;

function renderIncomeTable(options) {
    const c = document.getElementById('incomeCardsList');
    if (!c) return;
    const view = getIncomeView();
    applyIncomeView(view);
    const more = Boolean(options && options.more === true);
    incomeListVisibleGroups = more
        ? incomeListVisibleGroups + INCOME_LIST_PAGE_SIZE
        : INCOME_LIST_PAGE_SIZE;
    incomeTableVisibleRows = more
        ? incomeTableVisibleRows + INCOME_TABLE_PAGE_SIZE
        : INCOME_TABLE_PAGE_SIZE;
    populateIncomeListFilters();
    updateIncomeFiltersToggleBadge();
    const search = (/** @type {HTMLInputElement} */ (document.getElementById('searchIncomeInput'))?.value || '').toLocaleLowerCase('ar-EG');
    const month = /** @type {HTMLSelectElement} */ (document.getElementById('filterIncomeMonth'))?.value || '';
    const purpose = /** @type {HTMLSelectElement} */ (document.getElementById('filterIncomePurpose'))?.value || '';
    const cashbox = /** @type {HTMLSelectElement} */ (document.getElementById('filterIncomeCashbox'))?.value || '';
    const paymentMethod = /** @type {HTMLSelectElement} */ (document.getElementById('filterIncomePaymentMethod'))?.value || '';
    const sortMode = /** @type {HTMLSelectElement | null} */ (document.getElementById('sortIncomeList'))?.value || 'apartment';
    // «الأحدث أولًا» is opt-in: the apartment order stays the default the manager is used to.
    let items = sortMode === 'recent'
        ? [...(state.income || [])].sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())
        : sortIncomeListByApartment(state.income || [], state.residents || []);
    if (month) items = items.filter(item => item.month === month);
    if (purpose) items = items.filter(item => (item.purposeCode || 'subscription') === purpose);
    if (cashbox) items = items.filter(item => (item.cashAccountCode || 'main') === cashbox);
    if (paymentMethod) items = items.filter(item => paymentMethod === '__unspecified__'
        ? !item.paymentMethod
        : item.paymentMethod === paymentMethod);
    if (search) items = items.filter(item => {
        const resident = state.residents.find(person => person.id === item.residentId);
        return [resident?.name, resident?.apartmentNumber, item.month, item.notes, item.amount,
            getIncomePaymentMethodLabel(item.paymentMethod), renderPurposeLabel(item.purposeCode),
            renderCashAccountLabel(item.cashAccountCode)]
            .some(value => String(value ?? '').toLocaleLowerCase('ar-EG').includes(search));
    });
    if (search) {
        // An exact apartment number answers the search first ("4" is apartment 4 before the rows that
        // only carry a 4 in an amount, a month or a longer number). Everything else keeps its order.
        const normalize = value => typeof toLatinDigits === 'function' ? toLatinDigits(String(value ?? '')) : String(value ?? '');
        const query = normalize(search).trim();
        const apartmentOf = item => normalize(state.residents.find(person => person.id === item.residentId)?.apartmentNumber).trim();
        items = items.slice().sort((a, b) => Number(apartmentOf(b) === query) - Number(apartmentOf(a) === query));
    }

    const summary = document.getElementById('incomeResultsSummary');
    if (summary) {
        const total = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
        summary.classList.toggle('hidden', false);
        summary.innerHTML = `
            <div class="income-stat"><p class="income-stat-label">عدد الحركات</p><p class="income-stat-value">${figureZero(fmtNum(items.length))}</p></div>
            <div class="income-stat income-stat-total"><p class="income-stat-label">إجمالي النتائج</p><p class="income-stat-value"><span class="ds-amount ds-amount--inherit">${figureZero(fmtMoneyExact(total))} <span class="ds-amount__currency">ج.م</span></span></p></div>`;
    }
    if (!items.length) {
        const emptyState = '<div class="ds-state"><span class="ds-state__icon"><i class="fa-solid fa-hand-holding-dollar" aria-hidden="true"></i></span><p class="ds-state__title">لا توجد تحصيلات مطابقة</p><p class="ds-state__text">سجّل أول تحصيل أو غيّر الفلاتر الحالية.</p><button data-on="click" data-action="openNewIncomeModal" class="ds-btn ds-btn--primary ds-btn--sm"><i class="fa-solid fa-plus" aria-hidden="true"></i> تسجيل تحصيل</button></div>';
        const tableWrap = document.getElementById('incomeTableWrap');
        if (view === 'table') {
            if (tableWrap) tableWrap.innerHTML = emptyState;
            c.innerHTML = '';
        } else {
            c.innerHTML = emptyState;
            if (tableWrap) tableWrap.innerHTML = '';
        }
        return;
    }

    if (view === 'table') {
        const tableWrap = document.getElementById('incomeTableWrap');
        if (tableWrap) tableWrap.innerHTML = renderIncomeTableView(items);
        c.innerHTML = '';
        return;
    }

    const groups = new Map();
    items.forEach(item => {
        const key = getIncomeListBatchKey(item);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(item);
    });
    const allGroups = [...groups.values()];
    const visibleGroups = allGroups.slice(0, incomeListVisibleGroups);
    const remainingGroups = allGroups.length - visibleGroups.length;
    const staleTable = document.getElementById('incomeTableWrap');
    if (staleTable) staleTable.innerHTML = '';
    const moreButton = remainingGroups > 0
        ? `<button type="button" data-on="click" data-action="renderIncomeTable" data-args='[{"more":true}]' class="income-more-btn no-print">عرض المزيد (${fmtNum(remainingGroups)})</button>`
        : '';
    c.innerHTML = visibleGroups.map((group, groupIndex) => {
        const first = group[0];
        const resident = state.residents.find(person => person.id === first.residentId);
        const entryNumber = groupIndex + 1;
        if (group.length === 1) return `<div class="app-card p-3 rounded-2xl border">${renderIncomeListRow(first, resident, String(entryNumber))}</div>`;
        const batchTotal = group.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
        const batchReference = typeof getIncomeBatchReference === 'function' ? getIncomeBatchReference(first) : '';
        const batchMeta = [`${typeof toArabicDigits === 'function' ? toArabicDigits(entryNumber) : String(entryNumber).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)])}. دفعة مجمعة`];
        if (batchReference) batchMeta.push(batchReference);
        batchMeta.push(formatDate(first.date));
        batchMeta.push(`${fmtNum(group.length)} بنود`);
        return `
            <section class="app-card p-3 rounded-2xl border">
                <div class="flex justify-between items-center gap-2 pb-2">
                    <div class="min-w-0"><p class="text-xs font-bold">${esc(resident?.name || 'محذوف')} · شقة ${esc(toArabicDigits(resident?.apartmentNumber || '?'))}</p><p class="text-xs text-slate-500">${esc(batchMeta.join(' · '))}</p></div>
                    <div class="flex items-center gap-2 shrink-0">
                        <p class="ds-amount ds-amount--income ds-amount--sm">${fmtMoneyExact(batchTotal)} <span class="ds-amount__currency">ج.م</span></p>
                        <button data-on="click" data-action="openIncomeReceiptModal" data-args='${esc(JSON.stringify([String(first.id)]))}' aria-label="عرض إيصال الدفعة كاملًا" title="عرض إيصال الدفعة وطباعته" class="text-indigo-400 hover:text-indigo-300 p-1"><i class="fa-solid fa-receipt text-sm"></i></button>
                        <button data-on="click" data-action="sendIncomeReceiptOnWhatsApp" data-args='${esc(JSON.stringify([String(first.id)]))}' aria-label="إرسال إيصال الدفعة واتساب" title="إرسال إيصال الدفعة واتساب" class="text-emerald-400 hover:text-emerald-300 p-1"><i class="fa-brands fa-whatsapp text-sm"></i></button>
                    </div>
                </div>
                ${group.map(item => {
                    const position = typeof getIncomeBatchPosition === 'function' ? getIncomeBatchPosition(item) : null;
                    return renderIncomeListRow(item, resident, position ? `${position.index}/${position.total}` : '');
                }).join('')}
            </section>`;
    }).join('') + moreButton;
}

/** جدول التحصيلات: نفس الحركات ونفس المبالغ اللي في الكروت، سطر لكل تحصيل، والإجمالي في القدم. */
function renderIncomeTableView(items) {
    const visible = items.slice(0, incomeTableVisibleRows);
    const remaining = items.length - visible.length;
    const total = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
    const rows = visible.map(item => {
        const resident = state.residents.find(person => person.id === item.residentId);
        const notes = stripIncomeBatchNote(item.notes);
        const position = typeof getIncomeBatchPosition === 'function' ? getIncomeBatchPosition(item) : null;
        const positionLabel = position ? ` <span class="ds-cell-muted">(${esc(toArabicDigits(`${position.index}/${position.total}`))})</span>` : '';
        return `
            <tr>
                <th scope="row">${esc(toArabicDigits(resident?.apartmentNumber || '?'))}</th>
                <td data-label="المالك">${esc(resident?.name || 'محذوف')}${positionLabel}</td>
                <td data-label="الشهر">${esc(displayMonth(item.month || ''))}</td>
                <td data-label="الغرض">${esc(renderPurposeLabel(item.purposeCode))}</td>
                <td class="ds-num" data-label="المبلغ"><span class="ds-amount ds-amount--income ds-amount--sm">${fmtMoneyExact(item.amount)} <span class="ds-amount__currency">ج.م</span></span></td>
                <td data-label="طريقة الدفع">${esc(getIncomePaymentMethodLabel(item.paymentMethod))}</td>
                <td class="ds-cell-muted" data-label="الصندوق">${esc(renderCashAccountLabel(item.cashAccountCode))}</td>
                <td class="ds-cell-muted" data-label="التاريخ">${esc(formatDate(item.date))}</td>
                <td class="ds-cell-muted" data-label="ملاحظات"${notes ? '' : ' data-empty="true"'}>${notes ? esc(notes) : '—'}</td>
                <td class="no-print" data-label="إجراءات">${renderRowMenu('إجراءات التحصيل', [
                    { action: 'openIncomeReceiptModal', args: [String(item.id)], icon: 'fa-print', text: 'عرض الإيصال', ariaLabel: `عرض إيصال ${resident?.name || 'محذوف'}` },
                    { action: 'sendIncomeReceiptOnWhatsApp', args: [String(item.id)], icon: 'fa-whatsapp', text: 'إرسال إيصال واتساب', ariaLabel: `إرسال إيصال واتساب ${resident?.name || 'محذوف'}` },
                    { action: 'openIncomeEditModal', args: [String(item.id)], icon: 'fa-pen', text: 'تعديل', ariaLabel: `تعديل تحصيل ${resident?.name || 'محذوف'}` },
                    { action: 'deleteIncome', args: [String(item.id)], icon: 'fa-trash', text: 'حذف', ariaLabel: `حذف التحصيل ${resident?.name || 'محذوف'}`, danger: true },
                ])}</td>
            </tr>`;
    }).join('');
    const moreButton = remaining > 0
        ? `<button type="button" data-on="click" data-action="renderIncomeTable" data-args='[{"more":true}]' class="income-more-btn no-print">عرض المزيد (${fmtNum(remaining)})</button>`
        : '';
    return `
        <div class="ds-table-wrap ds-table-wrap--cards" role="region" aria-label="جدول التحصيلات" tabindex="0">
            <table class="ds-table ds-table--wrap ds-table--cards">
                <caption>سجل التحصيلات</caption>
                <thead>
                    <tr>
                        <th scope="col">شقة</th>
                        <th scope="col">المالك</th>
                        <th scope="col">الشهر</th>
                        <th scope="col">الغرض</th>
                        <th scope="col" class="ds-num">المبلغ</th>
                        <th scope="col">طريقة الدفع</th>
                        <th scope="col">الصندوق</th>
                        <th scope="col">التاريخ</th>
                        <th scope="col">ملاحظات</th>
                        <th scope="col" class="no-print" aria-label="إجراءات"></th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
                <tfoot>
                    <tr>
                        <th scope="row" colspan="4">الإجمالي (${arabicCount(items.length, DASH_MOVE_FORMS)})</th>
                        <td class="ds-num" data-label="الإجمالي"><span class="ds-amount ds-amount--income">${figureZero(fmtMoneyExact(total))} <span class="ds-amount__currency">ج.م</span></span></td>
                        <td colspan="5"></td>
                    </tr>
                </tfoot>
            </table>
        </div>
        <p class="mt-2 text-xs text-slate-500 md:hidden no-print income-table-scroll-hint">اسحب الجدول أفقيًا لبقية الأعمدة</p>
        ${remaining > 0 ? `<p class="mt-2 text-xs text-slate-500">المعروض ${arabicCount(visible.length, DASH_MOVE_FORMS)} من ${arabicCount(items.length, DASH_MOVE_FORMS)}</p>` : ''}
        ${moreButton}`;
}

function toggleExpenseFilters() {
    const panel = document.getElementById('expenseFiltersMore');
    const toggle = document.getElementById('expenseFiltersToggle');
    if (!panel || !toggle) return;
    const open = panel.classList.toggle('hidden') === false;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.classList.toggle('is-open', open);
}

const EXPENSE_LIST_PAGE_SIZE = 8;
let expenseListVisibleItems = EXPENSE_LIST_PAGE_SIZE;

function renderExpenseTable(options) {
    const c = document.getElementById('expenseCardsList');
    if (!c) return;
    expenseListVisibleItems = options && options.more === true
        ? expenseListVisibleItems + EXPENSE_LIST_PAGE_SIZE
        : EXPENSE_LIST_PAGE_SIZE;
    const s = (/** @type {HTMLInputElement} */ (document.getElementById('searchExpenseInput'))?.value||'').toLowerCase();
    const fc = /** @type {HTMLSelectElement} */ (document.getElementById('filterExpenseCategory'))?.value||'';
    const fm = /** @type {HTMLSelectElement} */ (document.getElementById('filterExpenseMonth'))?.value||'';
    const filterSel = /** @type {HTMLSelectElement} */ (document.getElementById('filterExpenseMonth'));
    if (filterSel) { const v = filterSel.value; filterSel.innerHTML = '<option value="">كل الشهور</option>' + sortMonthLabelsDesc(getActiveBuildingMonths()).map(m => `<option value="${esc(m)}">${esc(displayMonth(m))}</option>`).join(''); filterSel.value = v; }
    let items = [...state.expenses].sort((a,b) => new Date(b.date).getTime()-new Date(a.date).getTime());
    if (fc) items = items.filter(e => e.category === fc);
    if (fm) items = items.filter(e => e.month === fm);
    if (s) items = items.filter(e => [e.title, e.category, e.month, e.notes, e.amount, renderCashAccountLabel(e.cashAccountCode)].some(value => String(value ?? '').toLocaleLowerCase('ar-EG').includes(s)));
    const badge = document.getElementById('expenseFiltersActiveCount');
    if (badge) {
        const active = [fc, fm].filter(Boolean).length;
        badge.textContent = active ? `(${fmtNum(active)})` : '';
        badge.classList.toggle('hidden', !active);
    }
    const summary = document.getElementById('expenseResultsSummary');
    if (summary) {
        const total = items.reduce((sum, item) => sum + (Number(item.amount) || 0), 0);
        summary.classList.toggle('hidden', !state.expenses.length);
        summary.innerHTML = `
            <div class="income-stat"><p class="income-stat-label">عدد المصروفات</p><p class="income-stat-value">${figureZero(fmtNum(items.length))}</p></div>
            <div class="income-stat income-stat-total expense-stat-total"><p class="income-stat-label">إجمالي النتائج</p><p class="income-stat-value"><span class="ds-amount ds-amount--inherit">${figureZero(fmtMoneyExact(total))} <span class="ds-amount__currency">ج.م</span></span></p></div>`;
    }
    if (!items.length) {
        c.innerHTML = '<div class="ds-state"><span class="ds-state__icon"><i class="fa-solid fa-receipt" aria-hidden="true"></i></span><p class="ds-state__title">لا توجد مصروفات مطابقة</p><p class="ds-state__text">سجّل أول مصروف أو غيّر الفلاتر الحالية.</p><button data-on="click" data-action="openModal" data-args=\'["expenseModal"]\' class="ds-btn ds-btn--primary ds-btn--sm"><i class="fa-solid fa-plus" aria-hidden="true"></i> تسجيل مصروف</button></div>';
        return;
    }
    const visibleItems = items.slice(0, expenseListVisibleItems);
    const remainingItems = items.length - visibleItems.length;
    const moreButton = remainingItems > 0
        ? `<button type="button" data-on="click" data-action="renderExpenseTable" data-args='[{"more":true}]' class="income-more-btn no-print">عرض المزيد (${fmtNum(remainingItems)})</button>`
        : '';
    c.innerHTML = visibleItems.map(e => `
        <div class="expense-row ds-card-row app-card p-3 rounded-2xl border flex justify-between items-center gap-2">
            <div class="min-w-0"><p class="text-xs font-bold break-words">${esc(e.title)}</p><p class="text-xs text-slate-500">${esc(e.category||'')} • ${esc(displayMonth(e.month||''))}</p><span class="cash-account-tag mt-1"><i class="fa-solid fa-vault" aria-hidden="true"></i>${esc(renderCashAccountLabel(e.cashAccountCode))}</span>${expenseDueMonthNote(e)}</div>
            <div class="expense-row-actions ds-card-actions flex items-center gap-2 shrink-0">
                <span class="ds-amount ds-amount--expense ds-amount--sm">${fmtMoneyExact(e.amount)} <span class="ds-amount__currency">ج.م</span></span>
                ${renderRowMenu('إجراءات المصروف', [
                    { action: 'openExpenseEditModal', args: [String(e.id)], icon: 'fa-pen', text: 'تعديل', ariaLabel: `تعديل المصروف ${e.title}` },
                    { action: 'deleteExpense', args: [String(e.id)], icon: 'fa-trash', text: 'حذف', ariaLabel: `حذف المصروف ${e.title}`, danger: true },
                ])}
            </div>
        </div>`).join('') + moreButton;
}

function toggleResidentFilters() {
    const panel = document.getElementById('residentFiltersMore');
    const toggle = document.getElementById('residentFiltersToggle');
    if (!panel || !toggle) return;
    const open = panel.classList.toggle('hidden') === false;
    toggle.setAttribute('aria-expanded', String(open));
    toggle.classList.toggle('is-open', open);
}

const RESIDENT_LIST_PAGE_SIZE = 8;
let residentListVisibleItems = RESIDENT_LIST_PAGE_SIZE;
/** Which floors the manager opened or closed by hand; unset floors follow the default. */
const residentFloorOverrides = new Map();

/** Keeps the page's sticky search bar right under the app header. */
function syncResidentsStickyTop() {
    if (typeof document === 'undefined' || typeof document.querySelector !== 'function') return;
    const header = document.querySelector('header.app-card.sticky');
    if (!header) return;
    const height = Math.round(header.getBoundingClientRect().height);
    if (height > 0) document.documentElement.style.setProperty('--residents-sticky-top', `${height}px`);
}

/**
 * The apartments page is a building map: one band per floor, one tile per
 * apartment, so the whole building is on screen with little scrolling. A tile
 * carries the number, the owner and what is owed, coloured by status; tapping it
 * opens the apartment sheet with the figures and every action.
 */
function renderResidentsGrid(options) {
    const grid = document.getElementById('residentsGrid');
    if (!grid) return;
    // A wide screen shows the whole building at once; only phones page the map.
    const viewportWidth = typeof window !== 'undefined' ? (window.innerWidth || document.documentElement.clientWidth || 0) : 0;
    const pageSize = viewportWidth >= 1024 ? 500 : RESIDENT_LIST_PAGE_SIZE;
    residentListVisibleItems = options && options.more === true
        ? residentListVisibleItems + RESIDENT_LIST_PAGE_SIZE
        : pageSize;
    const searchInput = /** @type {HTMLInputElement} */ (document.getElementById('searchResidentsInput'));
    const s = String(searchInput && searchInput.value || '').toLowerCase();
    const statusFilter = /** @type {HTMLSelectElement} */ (document.getElementById('residentStatusFilter'))?.value || 'all';
    const sortBy = /** @type {HTMLSelectElement} */ (document.getElementById('residentSort'))?.value || 'apartment';
    const cur = getCurrentMonth();

    const totalLabel = document.getElementById('residentsMonthlyTotal');
    if (totalLabel && typeof getCurrentSubscriptionAmount === 'function') {
        const residents = Array.isArray(state.residents) ? state.residents : [];
        const monthlyTotal = residents.reduce((sum, resident) => sum + (typeof isResidentBillingSuspendedNow === 'function' && isResidentBillingSuspendedNow(resident) ? 0 : (Number(getCurrentSubscriptionAmount(resident)) || 0)), 0);
        totalLabel.textContent = residents.length
            ? `${arabicCount(residents.length, APARTMENT_FORMS)} · الاشتراك الشهري ${fmtNum(monthlyTotal)}\u00a0ج.م`
            : 'الاشتراكات الشهرية';
    }

    const getStatus = resident => getResidentBillingStatus(resident);

    const all = state.residents.map(r => ({ r, status: getStatus(r), debt: calculateCumulativeDebt(r.id) }));
    let list = all;
    if (s) list = list.filter(item => String(item.r.name || '').toLocaleLowerCase('ar-EG').includes(s) || String(item.r.apartmentNumber || '').toLocaleLowerCase('ar-EG').includes(s) || String(item.r.floor || '').toLocaleLowerCase('ar-EG').includes(s));
    if (statusFilter === 'arrears') list = list.filter(item => item.status.key === 'overdue' || item.status.key === 'partial');
    else if (statusFilter === 'unpaid') list = list.filter(item => ['due', 'partial', 'overdue'].includes(item.status.key));
    else if (statusFilter !== 'all') list = list.filter(item => item.status.key === statusFilter);

    const byApartment = (a, b) => String(a.r.apartmentNumber || '').localeCompare(String(b.r.apartmentNumber || ''), 'ar', { numeric: true });
    if (sortBy === 'name') list.sort((a, b) => String(a.r.name || '').localeCompare(String(b.r.name || ''), 'ar') || byApartment(a, b));
    else if (sortBy === 'debt') list.sort((a, b) => b.debt.totalDebt - a.debt.totalDebt || byApartment(a, b));
    else list.sort(byApartment);

    const filterBadge = document.getElementById('residentFiltersActiveCount');
    if (filterBadge && filterBadge.classList) {
        const activeFilters = (statusFilter !== 'all' ? 1 : 0) + (sortBy !== 'apartment' ? 1 : 0);
        filterBadge.textContent = activeFilters ? `(${fmtNum(activeFilters)})` : '';
        filterBadge.classList.toggle('hidden', !activeFilters);
    }

    // The chips are the page's only filter control: the statuses a manager acts on.
    const chipsBox = document.getElementById('residentStatusChips');
    if (chipsBox) {
        const countOf = keys => all.filter(item => keys.includes(item.status.key)).length;
        const chips = [
            { key: 'all', label: 'الكل', count: all.length },
            { key: 'arrears', label: 'متأخر', count: countOf(['overdue', 'partial']) },
            { key: 'due', label: 'مستحق', count: countOf(['due']) },
            { key: 'paid', label: 'مسدد', count: countOf(['paid']) },
            ...(countOf(['nodue']) ? [{ key: 'nodue', label: 'لا مستحق', count: countOf(['nodue']) }] : []),
            { key: 'suspended', label: 'معلّقة', count: countOf(['suspended']) }
        ];
        chipsBox.innerHTML = chips.map(chip => `<button type="button" class="residents-chip${chip.key === 'due' ? ' is-due' : ''}${statusFilter === chip.key ? ' is-active' : ''}" data-on="click" data-action="setResidentStatusFilter" data-args='${esc(JSON.stringify([chip.key]))}' aria-pressed="${statusFilter === chip.key ? 'true' : 'false'}"><span>${esc(chip.label)}</span><b>${fmtNum(chip.count)}</b></button>`).join('');
    }

    // قايمة «الشقق المعلّقة»: لما المدير يفلتر على «معلّقة» يشوف السبب وتاريخ التعليق وميعاد الرجوع
    // في مكان واحد، بدل ما يفتح كل شقة لوحدها.
    const suspendedPanel = document.getElementById('suspendedListPanel');
    if (suspendedPanel) {
        const suspendedItems = all.filter(item => item.status.key === 'suspended');
        const showPanel = statusFilter === 'suspended' && suspendedItems.length > 0;
        suspendedPanel.classList.toggle('hidden', !showPanel);
        suspendedPanel.innerHTML = showPanel ? `
            <div class="suspended-list-head">
                <h3>الشقق المعلّقة</h3>
                <span>${fmtNum(suspendedItems.length)}</span>
            </div>
            <div class="suspended-list-scroll">
                <table class="suspended-list-table">
                    <thead><tr><th>الشقة</th><th>السبب</th><th>معلّقة من</th><th>الرجوع</th></tr></thead>
                    <tbody>
                        ${suspendedItems.map(({ r }) => {
                            const period = typeof getResidentBillingPeriod === 'function' ? getResidentBillingPeriod(r) : null;
                            if (!period) return '';
                            return `<tr>
                                <td><button type="button" class="suspended-list-link" data-on="click" data-action="openApartmentSheet" data-args='${esc(JSON.stringify([String(r.id)]))}'>شقة ${esc(toArabicDigits(r.apartmentNumber || '?'))}</button><small>${esc(r.name || '')}</small></td>
                                <td>${esc(RESIDENT_SUSPEND_REASONS[period.reason] || '')}</td>
                                <td>${esc(displayMonth(monthKeyToLabel(period.sinceMonth)))}</td>
                                <td>${period.reviewMonth ? esc(displayMonth(monthKeyToLabel(period.reviewMonth))) : '<span class="suspended-list-open">مفتوح</span>'}</td>
                            </tr>`;
                        }).join('')}
                    </tbody>
                </table>
            </div>` : '';
    }

    const summaryBox = document.getElementById('residentsSummary');
    if (summaryBox && summaryBox.classList) {
        const arrearsTotal = all.reduce((sum, item) => sum + (Number(item.debt.totalDebt) || 0), 0);
        const overdueCount = all.filter(item => item.status.key === 'overdue' || item.status.key === 'partial').length;
        const expected = all.reduce((sum, item) => sum + (item.status.key === 'suspended' ? 0 : (Number(getMonthOutstanding(item.r, cur)) + Number(getMonthlyDuePaidAmount(item.r.id, cur))) || 0), 0);
        const collected = all.reduce((sum, item) => sum + (Number(getMonthlyDuePaidAmount(item.r.id, cur)) || 0), 0);
        // سطر يفكّ الفرق بين «الاشتراك الشهري» في الترويسة و«المستحق» هنا: إعفاء/تخفيض/تسوية، أو رصيد سابق.
        const relief = all.reduce((sum, item) => {
            if (item.status.key === 'suspended') return sum;
            const gross = typeof getCurrentSubscriptionAmount === 'function' ? Number(getCurrentSubscriptionAmount(item.r)) || 0 : 0;
            const net = Number(getMonthlyDueAmountForMonth(item.r, cur)) || 0;
            return sum + Math.max(0, gross - net);
        }, 0);
        const priorPaid = all.reduce((sum, item) => sum + (typeof getPriorBalanceAmountForMonth === 'function'
            ? Number(getPriorBalanceAmountForMonth(item.r.id, cur)) || 0 : 0), 0);
        const summaryNote = document.getElementById('residentsSummaryNote');
        if (summaryNote) {
            const parts = [];
            if (relief > 0) parts.push(`المستحق بعد إعفاء/تخفيض/تسوية ${fmtMoney(relief)}`);
            if (priorPaid > 0) parts.push(`المسدد شامل رصيد سابق ${fmtMoney(priorPaid)}`);
            summaryNote.textContent = parts.join(' · ');
            if (summaryNote.classList) summaryNote.classList[parts.length ? 'remove' : 'add']('hidden');
        }
        // The shared rule (each apartment capped at its own due), so this card agrees with the dashboard and the reports.
        const ratio = typeof getMonthCollectionStats === 'function'
            ? (getMonthCollectionStats(cur).rate ?? 0)
            : (expected > 0 ? Math.min(100, Math.round((collected / expected) * 100)) : 0);
        summaryBox.classList.toggle('hidden', false);
        summaryBox.innerHTML = `
            <div class="map-figure"><span>متأخرات اليوم</span><strong class="${arrearsTotal > 0 ? 'is-danger' : ''}">${fmtNum(arrearsTotal) === '٠' ? '<span class="fig-zero">٠</span>' : fmtNum(arrearsTotal)}</strong><em>ج.م</em></div>
            <div class="map-figure"><span>محصّل الشهر</span><strong class="is-ok">${figureZero(fmtMoneyExact(collected))}</strong><em>من ${fmtMoneyExact(expected)}</em></div>
            <div class="map-figure"><span>شقق متأخرة</span><strong class="${overdueCount > 0 ? 'is-danger' : ''}">${figureZero(fmtNum(overdueCount))}</strong><em>من ${fmtNum(all.length)}</em></div>
            <div class="map-progress-wrap">
                <div class="map-progress" role="img" aria-label="نسبة التحصيل ${fmtNum(ratio)} بالمئة"><i style="width:${ratio}%"></i></div>
                <span class="map-progress-rate">${fmtNum(ratio) + '٪'} محصّل</span>
            </div>`;
    }

    if (!list.length) {
        const hasFilters = Boolean(s || statusFilter !== 'all');
        const emptyAttrs = hasFilters ? 'data-on="click" data-action="clearResidentFilters"' : 'data-on="click" data-action="openResidentModal" data-args=\'["add"]\'';
        const emptyActionLabel = hasFilters ? '<i class="fa-solid fa-rotate-left"></i> مسح الفلاتر' : '<i class="fa-solid fa-user-plus"></i> إضافة شقة';
        grid.innerHTML = `<div class="ds-state">
            <span class="ds-state__icon"><i class="fa-solid ${hasFilters ? 'fa-filter-circle-xmark' : 'fa-building'}" aria-hidden="true"></i></span>
            <p class="ds-state__title">${hasFilters ? 'لا توجد نتائج مطابقة' : 'لا توجد شقق بعد'}</p>
            <p class="ds-state__text">${hasFilters ? 'جرّب تغيير البحث أو الفلاتر الحالية.' : 'ابدأ بإضافة أول شقة لإدارة الاشتراكات والتحصيلات.'}</p>
            <button ${emptyAttrs} class="ds-btn ds-btn--${hasFilters ? 'secondary' : 'primary'} ds-btn--sm">${emptyActionLabel}</button>
        </div>`;
        return;
    }

    const visibleList = list.slice(0, residentListVisibleItems);
    const remainingList = list.length - visibleList.length;

    // Group the visible tiles by floor, floor 1 first and then upwards, the way the
    // building is listed in the lift panel. Apartments with no floor sit at the end.
    const floors = new Map();
    visibleList.forEach(item => {
        const floor = item.r.floor === 0 || item.r.floor ? String(item.r.floor) : '';
        if (!floors.has(floor)) floors.set(floor, []);
        floors.get(floor).push(item);
    });
    const floorKeys = [...floors.keys()].sort((a, b) => {
        if (!a) return 1;
        if (!b) return -1;
        const floorA = Number(a);
        const floorB = Number(b);
        if (Number.isFinite(floorA) && Number.isFinite(floorB)) return floorA - floorB;
        if (Number.isFinite(floorA)) return -1;
        if (Number.isFinite(floorB)) return 1;
        return String(a).localeCompare(String(b), 'ar-EG');
    });

    grid.innerHTML = floorKeys.map(floor => {
        const items = floors.get(floor);
        const floorArrears = items.reduce((sum, item) => sum + (Number(item.debt.totalDebt) || 0), 0);
        const needsAction = items.some(item => item.status.key === 'overdue' || item.status.key === 'partial');
        // الدور الأول مفتوح افتراضيًا، والباقي بيفتح لو فيه متأخرات — أو حسب آخر فتح/غلق من المستخدم.
        const isOpen = residentFloorOverrides.has(floor) ? residentFloorOverrides.get(floor) : (needsAction || floor === floorKeys[0]);
        // A floor is free text on an old record: the id and aria-controls stay ASCII-safe
        // so no stored value can break out of the attribute it is written into.
        const bandId = `floor-tiles-${String(floor || 'none').replace(/[^0-9A-Za-z_-]/g, '_') || 'none'}`;
        const floorLabel = esc(floorBandLabel(floor));
        return `<section class="floor-band${needsAction ? ' needs-action' : ''}" data-floor="${esc(floor)}" aria-label="${floorLabel}">
            <button type="button" class="floor-band-head" data-on="click" data-action="toggleResidentFloor" data-args='${esc(JSON.stringify([floor]))}' aria-expanded="${isOpen ? 'true' : 'false'}" aria-controls="${esc(bandId)}">
                <span class="floor-band-side">
                    <span class="floor-band-count">${fmtNum(items.length)}</span>
                    ${floorArrears > 0 ? `<span class="floor-band-flag">متأخر<span class="floor-flag-ta">ات</span> ${fmtMoney(floorArrears)}</span>` : ''}
                </span>
                <span class="floor-band-label">${floorLabel}</span>
                <i class="fa-solid fa-chevron-down floor-band-chevron" aria-hidden="true"></i>
            </button>
            <div class="floor-band-tiles" id="${esc(bandId)}"${isOpen ? '' : ' data-collapsed="true"'}>${items.map(item => {
                const r = item.r;
                const outstanding = getMonthOutstanding(r, cur);
                const amount = item.debt.totalDebt > 0 ? item.debt.totalDebt : Math.max(0, outstanding);
                const paidNow = Number(getMonthlyDuePaidAmount(r.id, cur)) || 0;
                const shownAmount = amount > 0 ? amount : paidNow;
                const amountLabel = shownAmount > 0 ? `${fmtMoney(shownAmount)}` : '';
                return `<button type="button" class="apt-tile apt-tile--${esc(item.status.key)}" data-on="click" data-action="openApartmentSheet" data-args='${esc(JSON.stringify([String(r.id)]))}' aria-haspopup="dialog" aria-label="${esc([`شقة ${toArabicDigits(r.apartmentNumber || '?')}`, r.name, item.status.label, amountLabel].filter(Boolean).join('، '))}">
                    <span class="apt-tile-top"><span class="apt-tile-num">${esc(r.apartmentNumber ? toArabicDigits(r.apartmentNumber) : '?')}</span><span class="apt-tile-badge ds-badge ${esc(item.status.badge || '')}">${esc(item.status.label)}</span></span>
                    <span class="apt-tile-name">${esc(displayPersonName(r.name))}</span>
                    <span class="apt-tile-amount ds-amount ds-amount--sm${amount > 0 ? '' : ' is-paid'}">${shownAmount > 0
                        ? `${fmtMoneyExact(shownAmount)} <span class="ds-amount__currency">ج.م</span>${amount > 0 ? '' : '<i class="fa-solid fa-check" aria-hidden="true"></i>'}`
                        : '<i class="fa-solid fa-check" aria-hidden="true"></i>'}</span>
                </button>`;
            }).join('')}</div>
        </section>`;
    }).join('') + (remainingList > 0
        ? `<button type="button" data-on="click" data-action="renderResidentsGrid" data-args='[{"more":true}]' class="income-more-btn no-print map-more">عرض باقي الشقق (${fmtNum(remainingList)})</button>`
        : '');
    syncFloorToggleLabel();
    syncResidentsStickyTop();
}

/** Opens or closes one floor band on phones; desktop always shows every floor. */
function toggleResidentFloor(floor) {
    const key = String(floor == null ? '' : floor);
    const band = Array.from(document.querySelectorAll('.floor-band'))
        .find(node => node instanceof HTMLElement && node.dataset.floor === key);
    const openNow = band ? band.querySelector('.floor-band-head')?.getAttribute('aria-expanded') === 'true' : false;
    residentFloorOverrides.set(key, !openNow);
    renderResidentsGrid();
}

/** Opens or closes every floor band at once. */
function toggleAllResidentFloors() {
    const bands = Array.from(document.querySelectorAll('.floor-band')).filter(band => band instanceof HTMLElement);
    const allOpen = bands.length > 0 && bands.every(band => band.querySelector('.floor-band-head')?.getAttribute('aria-expanded') === 'true');
    bands.forEach(band => residentFloorOverrides.set(String(band.dataset.floor ?? ''), !allOpen));
    renderResidentsGrid();
}

/** Keeps «فتح الكل / غلق الكل» telling the truth about the next tap. */
function syncFloorToggleLabel() {
    const button = document.getElementById('residentFloorsToggle');
    if (!button) return;
    const bands = Array.from(document.querySelectorAll('.floor-band'));
    const allOpen = bands.length > 0 && bands.every(band => band.querySelector('.floor-band-head')?.getAttribute('aria-expanded') === 'true');
    const label = button.querySelector('.residents-filter-btn__label');
    const text = allOpen ? 'غلق كل الأدوار' : 'فتح كل الأدوار';
    if (label) label.textContent = allOpen ? 'غلق الكل' : 'فتح الكل';
    // الأيقونة ثابتة (طبقات = أدوار) والحالة بتظهر من الخلفية الملاية والإطار الأساسي.
    button.classList.toggle('is-open', allOpen);
    button.setAttribute('aria-label', text);
    button.setAttribute('title', text);
}

/** Sets the apartment status filter from a chip and redraws the map. */
function setResidentStatusFilter(key) {
    const select = /** @type {HTMLSelectElement} */ (document.getElementById('residentStatusFilter'));
    if (select) select.value = String(key || 'all');
    renderResidentsGrid();
}

/** The apartment's most recent payment, for the sheet's «آخر دفعة» figure. */
function residentLastPayment(residentId) {
    return (Array.isArray(state.income) ? state.income : [])
        .filter(payment => payment.residentId === residentId)
        .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime())[0] || null;
}

/**
 * A flat whose own subscription for the month is 0 and that paid, was forgiven and was settled
 * nothing for it is «لا مستحق». A month that was covered or forgiven in full stays «مسدد»
 * (isMonthNoDue in state.js holds the rule).
 * @param {any} resident
 * @param {number} _paid
 * @returns {boolean}
 */
function isResidentNoDueThisMonth(resident, _paid) {
    if (typeof getCurrentMonth !== 'function' || typeof isMonthNoDue !== 'function') return false;
    return isMonthNoDue(resident, getCurrentMonth());
}

/**
 * Opens the apartment sheet for one tile: its figures and the actions the
 * apartment has. Payments are recorded from the collections screen, and delete
 * stays in the apartment's own ملف الشقة, where it is harder to reach by mistake.
 * @param {string} residentId
 */
function openApartmentSheet(residentId) {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const resident = state.residents.find(item => item.id === String(residentId));
    if (!resident) {
        toast('تعذر العثور على الشقة. حدّث البيانات ثم حاول مرة أخرى.', 'error');
        return;
    }
    const body = document.getElementById('apartmentSheetBody');
    const title = document.getElementById('apartmentSheetTitle');
    const meta = document.getElementById('apartmentSheetMeta');
    if (!body) return;
    const cur = getCurrentMonth();
    const outstanding = getMonthOutstanding(resident, cur);
    const debt = calculateCumulativeDebt(resident.id);
    const paidNow = getMonthlyDuePaidAmount(resident.id, cur);
    const suspended = typeof getResidentCurrentBillingState === 'function' && getResidentCurrentBillingState(resident) === 'suspended';
    // نفس ألوان شريحة البلاطة (getResidentBillingStatus) عشان شريحتين لنفس الحالة ما يطلعوش بلونين.
    const statusBadge = { suspended: '', overdue: 'ds-badge--danger', nodue: '', paid: 'ds-badge--success', partial: 'ds-badge--primary-solid', due: 'ds-badge--info' };
    const statusKey = suspended
        ? 'suspended'
        : debt.totalDebt > 0 ? 'overdue'
            : isResidentNoDueThisMonth(resident, paidNow) ? 'nodue'
                : outstanding <= 0 ? 'paid'
                    : paidNow > 0 ? 'partial'
                        : 'due';
    const status = { key: statusKey, label: { suspended: 'معلّقة', overdue: 'متأخر', nodue: 'لا مستحق', paid: 'مسدد', partial: 'جزئي', due: 'مستحق' }[statusKey], badge: statusBadge[statusKey] || '' };
    // نفس سعر الاشتراك اللي بتحسبه الترويسة: الساري في الشهر الحالي، مش monthlyAmount الخام.
    const sheetSubscription = typeof getCurrentSubscriptionAmount === 'function'
        ? getCurrentSubscriptionAmount(resident)
        : (resident.monthlyAmount ?? state.defaultSubscription);
    const last = residentLastPayment(resident.id);
    const lastMonthWord = last ? String(displayMonth(last.month || '')).split(' ')[0] : '';
    const lastLabel = last ? `${fmtMoney(last.amount)}` : 'مفيش دفعة';
    const args = esc(JSON.stringify([String(resident.id)]));

    if (title) title.textContent = `شقة ${resident.apartmentNumber ? toArabicDigits(resident.apartmentNumber) : '?'}`;
    if (meta) meta.textContent = [resident.name, resident.floor ? floorBandLabel(resident.floor) : '', resident.phone || ''].filter(Boolean).join(' · ');

    body.innerHTML = `
        <div class="sheet-status sheet-status--${esc(status.key)}"><span class="ds-badge ${esc(status.badge || '')}">${esc(status.label)}</span></div>
        ${suspended && typeof residentBillingStatusNote === 'function' && residentBillingStatusNote(resident) ? `<p class="sheet-note-line">${esc(residentBillingStatusNote(resident))}</p>` : ''}
        ${suspended && typeof normalizeBillingStatus === 'function' && normalizeBillingStatus(resident.billingStatus)?.note ? `<p class="sheet-note-line sheet-note-line--quiet">${esc(normalizeBillingStatus(resident.billingStatus).note)}</p>` : ''}
        <div class="sheet-figures">
            <div class="sheet-figure"><span>الاشتراك</span><strong class="ds-amount ds-amount--sm">${fmtNum(sheetSubscription)}\u00a0ج.م</strong></div>
            <div class="sheet-figure"><span>المتأخرات</span><strong class="ds-amount ds-amount--sm ${debt.totalDebt > 0 ? 'is-danger' : ''}">${fmtNum(debt.totalDebt) === '٠' ? '<span class="fig-zero">٠</span>' : fmtNum(debt.totalDebt)}\u00a0ج.م</strong></div>
            <div class="sheet-figure"><span>آخر دفعة${lastMonthWord ? ` · ${esc(lastMonthWord)}` : ''}</span><strong class="ds-amount ds-amount--sm">${esc(lastLabel)}</strong></div>
        </div>
        ${suspended ? `<p class="sheet-note-line">الشقة معلّقة: مش محسوب عليها اشتراك هذا الشهر.</p>` : ''}
        ${debt.count > 0 ? `<p class="sheet-note-line">متأخر ${esc(arabicCount(debt.count, ARREARS_MONTH_FORMS))} · المستحق هذا الشهر ${fmtMoney(outstanding)}</p>` : ''}
        <div class="sheet-actions">
            ${resident.phone && debt.count > 0 ? `<button type="button" class="sheet-action" data-on="click" data-action="sendWhatsAppReminder" data-args='${args}' aria-label="إرسال تذكير واتساب إلى ${esc(resident.name)}"><i class="fa-brands fa-whatsapp" aria-hidden="true"></i><span>تذكير</span></button>` : ''}
            <button type="button" class="sheet-action" data-on="click" data-action="editResident" data-args='${args}' aria-label="تعديل بيانات ${esc(resident.name)}"><i class="fa-solid fa-pen" aria-hidden="true"></i><span>تعديل</span></button>
            <button type="button" class="sheet-action" data-on="click" data-action="openResidentSuspendModal" data-args='${args}' aria-label="تعليق الشقة ${esc(typeof toArabicDigits === 'function' ? toArabicDigits(resident.apartmentNumber) : resident.apartmentNumber)}"><i class="fa-solid fa-pause" aria-hidden="true"></i><span>تعليق</span></button>
            <button type="button" class="sheet-action sheet-action--wide" data-on="click" data-action="openResidentProfile" data-args='${args}' aria-label="عرض ملف ${esc(resident.name)}" title="ملف الشقة"><i class="fa-solid fa-folder-open" aria-hidden="true"></i><span>ملف الشقة</span></button>
        </div>
        <p class="sheet-footnote">الحذف متاح من داخل ملف الشقة.</p>`;
    if (typeof openModal === 'function') openModal('apartmentSheet');
}

function clearResidentFilters() {
    const search = /** @type {HTMLInputElement} */ (document.getElementById('searchResidentsInput'));
    const status = /** @type {HTMLSelectElement} */ (document.getElementById('residentStatusFilter'));
    if (search) search.value = '';
    if (status) status.value = 'all';
    renderResidentsGrid();
}
