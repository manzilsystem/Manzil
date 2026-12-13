// @ts-check
/**
 * تقرير الملخص السنوي — Manzil
 * صورة السنة كاملة لمجلس الإدارة: مستحق كل شهر ومحصّله ونسبته ومصروفاته
 * وصافيه وما تبقى منه، مع إجماليات السنة ومتوسط الالتزام.
 * يُحمّل بعد js/reports.js وjs/reports/extended/reports-insights.js ويعتمد
 * فقط على دوالهما ودوال state.js حتى يعمل وحده في اختبارات الوحدة.
 * كل الحسابات قراءة فقط من state، بالقرش، وبنفس عقود المحاسبة المعتمدة.
 */

/* تسجيل التقرير في سجلات مركز التقارير دون تعديل js/reports.js */
if (typeof REPORT_TABS !== 'undefined' && Array.isArray(REPORT_TABS) && !REPORT_TABS.includes('annualSummary')) {
    REPORT_TABS.push('annualSummary');
    Object.assign(REPORT_PANEL_IDS, { annualSummary: 'annualSummaryPanel' });
    Object.assign(REPORT_OUTPUT_BUTTON_IDS, { annualSummary: 'annualSummaryPrintBtn' });
    Object.assign(REPORT_FILTER_DESCRIPTORS, {
        annualSummary: [
            { id: 'annualSummaryYear', label: 'السنة' }
        ]
    });
}

const ANNUAL_SUMMARY_SIGNATURE_PREFIX = 'built:';
const ANNUAL_SUMMARY_ACTION_IDS = ['annualSummaryPrintBtn', 'annualSummaryPdfBtn', 'annualSummaryCsvBtn', 'annualSummaryExcelBtn'];

let annualSummarySnapshot = null;
let annualSummarySignature = '';

function annualSummaryValue(id) {
    if (typeof document === 'undefined') return '';
    const element = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (document.getElementById(id));
    return String(element?.value || '');
}

function getAnnualSummarySelection() {
    return { year: annualSummaryValue('annualSummaryYear') };
}

function getAnnualSummarySignature() {
    const selection = getAnnualSummarySelection();
    const fingerprint = typeof insightsDataFingerprint === 'function' ? insightsDataFingerprint() : '';
    return `${selection.year}/${fingerprint}`;
}

function setAnnualSummaryActions(enabled) {
    if (typeof insightsSetActions === 'function') insightsSetActions(ANNUAL_SUMMARY_ACTION_IDS, enabled);
}

function clearAnnualSummaryPreview(message) {
    if (typeof insightsClearPreview === 'function') {
        insightsClearPreview('annualSummaryPreview', message, ANNUAL_SUMMARY_ACTION_IDS);
    }
    if (typeof destroyChartsInContainer === 'function') destroyChartsInContainer('annualSummaryChartContainer');
}

function invalidateAnnualSummaryPreview() {
    if (!annualSummarySnapshot) return;
    annualSummarySnapshot = null;
    clearAnnualSummaryPreview('غيّرت الفلاتر المعاينة. اضغط «معاينة» لتحديث التقرير.');
}

function isAnnualSummaryCurrent() {
    return Boolean(annualSummarySnapshot) && annualSummarySignature === ANNUAL_SUMMARY_SIGNATURE_PREFIX + getAnnualSummarySignature();
}

function invalidateAnnualSummaryIfStale() {
    if (!annualSummarySnapshot) return;
    if (!isAnnualSummaryCurrent()) invalidateAnnualSummaryPreview();
}

/** مسح فلاتر الملخص السنوي دون المساس بالسجلات المالية. */
function clearAnnualSummaryFilters() {
    const element = /** @type {HTMLSelectElement | null} */ (document.getElementById('annualSummaryYear'));
    if (element) element.value = '';
    populateAnnualSummaryFilters();
    invalidateAnnualSummaryPreview();
    if (typeof syncReportNavStatus === 'function') syncReportNavStatus();
}

/** سنوات لها نشاط: من أشهر العمارة وسجلات التحصيل والمصروفات. */
function annualSummaryYears() {
    const years = new Set();
    (typeof getBuildingMonthOptions === 'function' ? getBuildingMonthOptions(24) : []).forEach(month => {
        const key = monthLabelToKey(month);
        if (key) years.add(key.slice(0, 4));
    });
    [...(Array.isArray(state.income) ? state.income : []), ...(Array.isArray(state.expenses) ? state.expenses : [])].forEach(record => {
        const key = monthLabelToKey(record.month);
        if (key) years.add(key.slice(0, 4));
    });
    years.add(String(appNow().getFullYear()));
    return Array.from(years).sort();
}

function populateAnnualSummaryFilters() {
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById('annualSummaryYear'));
    if (!select) return;
    const years = annualSummaryYears();
    const selected = select.value;
    const currentYear = String(appNow().getFullYear());
    select.innerHTML = years.map(year => '<option value="' + esc(year) + '">' + esc(displayMonth(year)) + '</option>').join('');
    select.value = years.includes(selected) ? selected : (years.includes(currentYear) ? currentYear : years[years.length - 1]);
}

/**
 * مفتاح الشهر الحالي من مرجع «now» إن وُجد، وإلا من ساعة التطبيق.
 * @param {Date|null} [now]
 */
function annualSummaryCurrentKey(now) {
    if (now instanceof Date && !Number.isNaN(now.getTime())) {
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    }
    return monthLabelToKey(getCurrentMonth());
}

/**
 * يبني سنة واحدة شهرًا بشهر. الأشهر التي لم تحل بعد، والأشهر التي لم تشهد أي حركة،
 * تظهر بشرطات ولا تدخل المتوسطات ولا نسبة التحصيل ولا عدد الأشهر المحسوبة.
 * @param {string} targetYear السنة المطلوبة بأربعة أرقام
 * @param {string} currentKey مفتاح الشهر الحالي من مرجع «now»
 */
function buildAnnualSummaryYear(targetYear, currentKey) {
    const residents = Array.isArray(state.residents) ? state.residents : [];
    const income = Array.isArray(state.income) ? state.income : [];
    const expenses = Array.isArray(state.expenses) ? state.expenses : [];
    const rows = [];
    for (let monthIndex = 1; monthIndex <= 12; monthIndex += 1) {
        const key = `${targetYear}-${String(monthIndex).padStart(2, '0')}-01`;
        const future = key > currentKey;
        const monthLabel = monthKeyToLabel(key);
        if (future) {
            rows.push({ key, label: monthLabel, future: true, dueCents: 0, paidCents: 0, priorCents: 0, subscriptionCents: 0, pct: null, expenseCents: 0, netCents: 0, outstandingCents: 0 });
            continue;
        }
        // المستحق والمحصّل والمتبقي يحسبان لكل مقيم على حدة بنفس قاعدة
        // كشف الحساب وتقرير الشقق: التحصيلات الموجبة فقط، ومدفوعات التسوية
        // تُنسب لشهر تسويتها، وزيادة مقيم لا تغطي متأخرات مقيم آخر.
        let dueCents = 0;
        let paidCents = 0;
        let priorCents = 0;
        let outstandingCents = 0;
        // Same rule as every collection rate: each apartment counts at most its own due.
        let countedCents = 0;
        residents.forEach(resident => {
            if (typeof isResidentActiveInMonth === 'function' && !isResidentActiveInMonth(resident, key)) return;
            const residentDueCents = toCents(getMonthlyDueAmountForMonth(resident, monthLabel));
            const residentPaidCents = typeof getMonthlyDuePaidAmount === 'function'
                ? toCents(getMonthlyDuePaidAmount(resident.id, monthLabel))
                : income
                    .filter(payment => payment.residentId === resident.id &&
                        monthLabelToKey(payment.month) === key &&
                        (typeof getIncomePurposeFormCode === 'function' ? getIncomePurposeFormCode(payment.purposeCode) : 'subscription') === 'subscription' &&
                        toCents(payment.amount) > 0)
                    .reduce((sum, payment) => sum + toCents(payment.amount), 0);
            // Display split only: the carried prior balance is already inside residentPaidCents (it counts toward the due).
            if (typeof getMonthlyDuePaidAmount === 'function') {
                if (typeof getPriorBalanceAmountForMonth !== 'function') {
                    throw new Error('getPriorBalanceAmountForMonth is missing: the annual summary cannot split the prior balance');
                }
                priorCents += toCents(getPriorBalanceAmountForMonth(resident.id, monthLabel));
            }
            dueCents += residentDueCents;
            paidCents += residentPaidCents;
            countedCents += Math.min(residentPaidCents, residentDueCents);
            outstandingCents += Math.max(0, residentDueCents - residentPaidCents);
        });
        const expenseCents = expenses
            .filter(expense => monthLabelToKey(expense.month) === key)
            .reduce((sum, expense) => sum + toCents(expense.amount), 0);
        rows.push({
            key,
            label: monthLabel,
            future: false,
            // A past month with no dues, no payments and no expenses had no activity: shown as dashes, not counted.
            idle: dueCents === 0 && paidCents === 0 && expenseCents === 0,
            dueCents,
            paidCents,
            priorCents,
            subscriptionCents: paidCents - priorCents,
            pct: dueCents > 0 ? Math.round((countedCents / dueCents) * 100) : null,
            expenseCents,
            netCents: paidCents - expenseCents,
            outstandingCents
        });
    }
    const past = rows.filter(row => !row.future && !row.idle);
    const idleCount = rows.filter(row => !row.future && row.idle).length;
    const totals = past.reduce((acc, row) => {
        acc.dueCents += row.dueCents;
        acc.paidCents += row.paidCents;
        acc.priorCents += row.priorCents;
        acc.subscriptionCents += row.subscriptionCents;
        acc.expenseCents += row.expenseCents;
        acc.netCents += row.netCents;
        acc.outstandingCents += row.outstandingCents;
        return acc;
    }, { dueCents: 0, paidCents: 0, priorCents: 0, subscriptionCents: 0, expenseCents: 0, netCents: 0, outstandingCents: 0 });
    const judged = past.filter(row => row.dueCents > 0);
    const avgPct = judged.length
        ? Math.round(judged.reduce((sum, row) => sum + (row.pct || 0), 0) / judged.length)
        : null;
    return { year: targetYear, rows, totals, avgPct, monthCount: past.length, idleCount };
}

/**
 * المقارنة السنوية: نفس الأساس على السنة اللي قبلها. الصف اللي مالهوش رقم في السنة
 * السابقة بيظهر «—» بدل نسبة مضللة، ولو السنة السابقة كلها بلا حركة المقارنة بتختفي.
 * @param {{year:string,totals:object,avgPct:number|null,monthCount:number,previousYear?:object}} report
 */
function annualSummaryComparison(report) {
    const previous = report.previousYear;
    if (!previous || !previous.monthCount) return [];
    const pctDiff = (current, prev) => (prev ? Math.round(((current - prev) / prev) * 100) : null);
    return [
        { label: 'المستحق', current: report.totals.dueCents, previous: previous.totals.dueCents, diff: report.totals.dueCents - previous.totals.dueCents, pct: pctDiff(report.totals.dueCents, previous.totals.dueCents) },
        { label: 'الاشتراكات المسدّدة', current: report.totals.subscriptionCents, previous: previous.totals.subscriptionCents, diff: report.totals.subscriptionCents - previous.totals.subscriptionCents, pct: pctDiff(report.totals.subscriptionCents, previous.totals.subscriptionCents) },
        { label: 'المصروفات', current: report.totals.expenseCents, previous: previous.totals.expenseCents, diff: report.totals.expenseCents - previous.totals.expenseCents, pct: pctDiff(report.totals.expenseCents, previous.totals.expenseCents) },
        { label: 'فاضل من المسدد بعد المصروفات', current: report.totals.netCents, previous: previous.totals.netCents, diff: report.totals.netCents - previous.totals.netCents, pct: pctDiff(report.totals.netCents, previous.totals.netCents) },
        { label: 'المتبقي من المستحق', current: report.totals.outstandingCents, previous: previous.totals.outstandingCents, diff: report.totals.outstandingCents - previous.totals.outstandingCents, pct: pctDiff(report.totals.outstandingCents, previous.totals.outstandingCents) },
        { label: 'متوسط نسبة التحصيل', kind: 'pct', current: report.avgPct, previous: previous.avgPct, diff: report.avgPct !== null && previous.avgPct !== null ? report.avgPct - previous.avgPct : null, pct: null }
    ];
}

/**
 * يبني ملخص السنة شهرًا بشهر ومعه السنة اللي قبلها للمقارنة السنوية.
 * @param {string} [year] السنة المطلوبة أو فارغة للسنة الحالية
 * @param {Date} [now] مرجع «اليوم» لقابلية الاختبار
 */
function buildAnnualSummaryReport(year = '', now = null) {
    const currentKey = annualSummaryCurrentKey(now);
    if (!currentKey) return null;
    const targetYear = /^\d{4}$/.test(String(year).trim()) ? String(year).trim() : currentKey.slice(0, 4);
    const current = buildAnnualSummaryYear(targetYear, currentKey);
    // السنة اللي قبلها بنفس القاعدة بالحرف، عشان المقارنة تبقى على نفس الأساس.
    const previous = buildAnnualSummaryYear(String(Number(targetYear) - 1), currentKey);
    const withPrevious = { ...current, previousYear: previous };
    return { ...withPrevious, comparison: annualSummaryComparison(withPrevious) };
}

function annualSummaryStatItems(report) {
    const money = cents => fmtMoney(cents / 100);
    return [
        { label: 'اشتراكات مسدّدة في السنة', text: money(report.totals.subscriptionCents) },
        { label: 'رصيد سابق محتسب', text: money(report.totals.priorCents) },
        { label: 'مصروفات السنة', text: money(report.totals.expenseCents) },
        { label: 'فاضل من المسدد بعد المصروفات', text: money(report.totals.netCents), tone: report.totals.netCents < 0 ? 'rose' : 'emerald' },
        // الرقم متوسط بسيط لنسب الشهور (مش المسدد ÷ المستحق على إجمالي السنة)،
        // فالعنوان بيقول اللي بيتحسب فعلًا — الاتنين يختلفوا: ٩١٪ مقابل ٨٨٪ على نفس البيانات.
        { label: 'متوسط نسب الشهور (متوسط نسبة كل شهر على حدة)', text: report.avgPct === null ? '—' : fmtNum(report.avgPct) + '٪', tone: 'amber' },
        { label: 'المتبقي من المستحق', text: money(report.totals.outstandingCents) }
    ];
}

function annualSummaryComparisonRowsHtml(report) {
    const money = cents => fmtMoney(cents / 100);
    return (report.comparison || []).map(row => {
        const isPct = row.kind === 'pct';
        const show = value => (value === null || value === undefined ? '—' : (isPct ? fmtNum(value) + '٪' : money(value)));
        const diff = row.diff === null || row.diff === undefined
            ? '—'
            : (isPct
                ? (row.diff > 0 ? '+' : '') + fmtNum(row.diff) + ' نقطة'
                : (row.diff > 0 ? '+' : '') + money(row.diff));
        const diffTone = row.diff === null || row.diff === undefined || row.diff === 0
            ? ''
            : (row.diff > 0 ? 'sheet-negative' : 'sheet-positive');
        return [
            esc(row.label),
            show(row.current),
            show(row.previous),
            '<span class="' + diffTone + '">' + diff + '</span>',
            row.pct === null || row.pct === undefined ? '—' : (row.pct > 0 ? '+' : '') + fmtNum(row.pct) + '٪'
        ];
    });
}

function renderAnnualSummaryHtml(report) {
    const stats = renderReportStatTiles(annualSummaryStatItems(report), true);
    const money = cents => fmtMoney(cents / 100);
    const rows = report.rows.map(row => (row.future || row.idle)
        ? [esc(displayMonth(row.label)), '—', '—', '—', '—', '—', '—', '—', '—']
        : [
            esc(displayMonth(row.label)),
            money(row.dueCents),
            money(row.subscriptionCents),
            money(row.priorCents),
            money(row.paidCents),
            row.pct === null ? '—' : '<span class="sheet-amber">' + fmtNum(row.pct) + '٪</span>',
            money(row.expenseCents),
            '<span class="' + (row.netCents < 0 ? 'sheet-negative' : 'sheet-positive') + '">' + money(row.netCents) + '</span>',
            money(row.outstandingCents)
        ]);
    const foot = ['إجمالي ' + esc(displayMonth(report.year)), money(report.totals.dueCents),
        money(report.totals.subscriptionCents), money(report.totals.priorCents), money(report.totals.paidCents),
        report.avgPct === null ? '—' : fmtNum(report.avgPct) + '٪',
        money(report.totals.expenseCents), money(report.totals.netCents), money(report.totals.outstandingCents)];
    const hasChartData = report.rows.some(row => !row.future && row.paidCents > 0);
    return [
        '<div class="report-preview-flow" dir="rtl">',
        renderReportHeader('الملخص السنوي ' + esc(displayMonth(report.year)) + ' · ' + (state.buildingName || 'العمارة'), [
            (typeof reportBasisNote === 'function' ? reportBasisNote('annualSummary') : ''),
            fmtNum(report.monthCount) + ' شهر محسوب' + (report.idleCount ? ' • ' + fmtNum(report.idleCount) + ' شهر بلا حركة (بشرطات)' : '') + ' • متوسط نسب الشهور ' + (report.avgPct === null ? '—' : fmtNum(report.avgPct) + '٪'),
            'المقارنة: ' + (report.previousYear && report.previousYear.monthCount
                ? 'سنة ' + esc(displayMonth(report.previousYear.year)) + ' بنفس الأساس (' + fmtNum(report.previousYear.monthCount) + ' شهر محسوب)'
                : 'مفيش حركة في سنة ' + esc(displayMonth(String(Number(report.year) - 1))) + '، فمفيش مقارنة سنوية')
        ]),
        stats,
        renderSheetBlock('السنة شهرًا بشهر', ['الشهر', 'المستحق', 'الاشتراكات المسدّدة', 'رصيد سابق محتسب', 'إجمالي المسدّد', 'نسبة التحصيل', 'المصروفات', 'فاضل من المسدد بعد المصروفات', 'المتبقي'], rows, {
            // على الموبايل ١٢ شهرًا في جدول من ٩ أعمدة بيتحولوا كروت وبيبقى القسم أطول من الشاشة
            // عشر مرات. بيبدأ مطويًا زي أي أكورديون، والبيانات كلها مكانها وتُفتح بزرار واحد.
            collapsed: typeof isReportPhoneView === 'function' && isReportPhoneView(),
            empty: 'لا توجد بيانات لهذه السنة.',
            numeric: [1, 2, 3, 4, 5, 6, 7, 8], tableClass: 'statement-table',
            foot
        }),
        report.comparison && report.comparison.length
            ? renderSheetBlock('مقارنة بالسنة السابقة', ['البند', 'سنة ' + displayMonth(report.year), 'سنة ' + displayMonth(report.previousYear.year), 'الفرق', 'النسبة'], annualSummaryComparisonRowsHtml(report), {
                empty: '',
                numeric: [1, 2, 3, 4], tableClass: 'statement-table'
            })
            : '',
        renderChartFoldContainer('annualSummaryChartContainer', 'التصور البياني - التحصيل الشهري خلال السنة', {
            hasData: hasChartData,
            empty: 'لا توجد تحصيلات هذه السنة لعرض الرسم.',
            summary: hasChartData ? [
                { label: 'فاضل من المسدد بعد المصروفات', cents: report.totals.netCents, tone: report.totals.netCents < 0 ? 'rose' : 'emerald' },
                { label: 'اشتراكات مسدّدة في السنة', cents: report.totals.subscriptionCents },
                { label: 'رصيد سابق محتسب', cents: report.totals.priorCents }
            ] : []
        }),
        renderReportNotes([
            '<p>«فاضل من المسدد بعد المصروفات» مش صافي الخزنة، وصافي الخزنة في تقرير الفترة وتقرير الخزنة الرئيسي.</p>',
            '<p>المقارنة السنوية بنفس الأساس على سنة كاملة قبل السنة المختارة: المستحق والمسدّد والمصروفات والمتبقي بالجنيه، ومتوسط نسب الشهور بالنقاط. الصف اللي مالهوش رقم في السنة السابقة بيظهر «—» مش نسبة.</p>',
            '<p>المستحق من اشتراكات الشقق النشطة كل شهر، والمحصّل من التحصيلات الموجبة المسجلة على شهر الاستحقاق (اشتراكات وتسويات). المتبقي يجمع متأخرات كل شقة على حدة. «رصيد سابق محتسب» مبلغ مرحّل من قبل ويُحسب من المستحق دون أن يدخل الخزنة، و«إجمالي المسدّد» = الاشتراكات المسدّدة + الرصيد السابق. العمود الأخير = إجمالي المسدّد − المصروفات، وهو ليس صافي الخزنة (صافي الخزنة في «تقرير الخزنة الرئيسي»).</p>'
        ])
    ].join('');
}

function drawAnnualSummaryChart(report) {
    if (!document.getElementById('annualSummaryChartContainer')) return;
    if (!report.rows.some(row => !row.future && row.paidCents > 0)) return;
    if (typeof createChartContainer !== 'function' || typeof renderBarValues !== 'function') return;
    const canvas = createChartContainer('annualSummaryChartContainer', 'annualSummaryChart', 220);
    if (canvas && typeof canvas.setAttribute === 'function') {
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', 'مخطط التحصيل الشهري خلال السنة؛ البيانات نفسها متاحة في الجدول أعلاه');
    }
    const color = typeof REPORT_CHART_COLORS !== 'undefined' && REPORT_CHART_COLORS
        ? (REPORT_CHART_COLORS.amber || REPORT_CHART_COLORS.indigo || 'currentColor')
        : 'currentColor';
    const past = report.rows.filter(row => !row.future);
    renderBarValues('annualSummaryChart',
        past.map(row => row.label.split(' ')[0]),
        past.map(row => row.paidCents / 100),
        color, 'التحصيل ج.م');
}

function generateAnnualSummaryReport() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const selection = getAnnualSummarySelection();
    const report = buildAnnualSummaryReport(selection.year);
    if (!report) {
        clearAnnualSummaryPreview('تعذر بناء التقرير: اختر سنة صحيحة.');
        return;
    }
    annualSummarySnapshot = report;
    annualSummarySignature = ANNUAL_SUMMARY_SIGNATURE_PREFIX + getAnnualSummarySignature();
    const preview = document.getElementById('annualSummaryPreview');
    if (preview) preview.innerHTML = renderAnnualSummaryHtml(report);
    markReportPreviewStale('annualSummaryPreview', false);
    setAnnualSummaryActions(true);
    drawAnnualSummaryChart(report);
    if (typeof syncReportNavStatus === 'function') syncReportNavStatus();
}

function getSelectedAnnualSummarySnapshot() {
    if (!isAnnualSummaryCurrent()) {
        if (annualSummarySnapshot) invalidateAnnualSummaryPreview();
        return null;
    }
    return annualSummarySnapshot;
}

function printAnnualSummaryReport() {
    const report = getSelectedAnnualSummarySnapshot();
    if (!report) return;
    if (typeof printInsightsReport === 'function') {
        printInsightsReport('print-annual-summary', 'الملخص السنوي ' + displayMonth(report.year),
            'سنة ' + displayMonth(report.year) + ' • ' + fmtNum(report.monthCount) + ' شهر محسوب' +
            (report.comparison && report.comparison.length ? ' • مقارنة بسنة ' + displayMonth(report.previousYear.year) : ''));
    }
}

function annualSummaryCsvRows(report) {
    const rows = [['الشهر', 'المستحق', 'الاشتراكات المسدّدة', 'رصيد سابق محتسب', 'إجمالي المسدّد', 'نسبة التحصيل %', 'المصروفات', 'فاضل من المسدد بعد المصروفات', 'المتبقي']];
    const money = cents => (cents / 100).toFixed(2);
    report.rows.forEach(row => {
        if (row.future) {
            rows.push([row.label, '', '', '', '', '', '', '', '']);
            return;
        }
        rows.push([
            row.label,
            money(row.dueCents),
            money(row.subscriptionCents),
            money(row.priorCents),
            money(row.paidCents),
            row.pct === null ? '' : String(row.pct),
            money(row.expenseCents),
            money(row.netCents),
            money(row.outstandingCents)
        ]);
    });
    rows.push(['إجمالي ' + report.year, money(report.totals.dueCents),
        money(report.totals.subscriptionCents), money(report.totals.priorCents), money(report.totals.paidCents),
        report.avgPct === null ? '' : String(report.avgPct),
        money(report.totals.expenseCents), money(report.totals.netCents), money(report.totals.outstandingCents)]);
    if (report.comparison && report.comparison.length) {
        rows.push([]);
        rows.push(['مقارنة بالسنة السابقة', 'سنة ' + report.year, 'سنة ' + report.previousYear.year]);
        rows.push(...annualSummaryComparisonSheetRows(report));
    }
    return exportRows(rows);
}

function annualSummaryComparisonSheetRows(report) {
    const money = cents => (cents / 100).toFixed(2);
    const rows = [['البند', 'سنة ' + report.year, 'سنة ' + report.previousYear.year, 'الفرق', 'النسبة %']];
    (report.comparison || []).forEach(row => {
        const isPct = row.kind === 'pct';
        const show = value => (value === null || value === undefined ? '' : (isPct ? String(value) : money(value)));
        rows.push([
            row.label,
            show(row.current),
            show(row.previous),
            row.diff === null || row.diff === undefined ? '' : (isPct ? String(row.diff) : money(row.diff)),
            row.pct === null || row.pct === undefined ? '' : String(row.pct)
        ]);
    });
    return rows;
}

function exportAnnualSummaryCsv() {
    const report = getSelectedAnnualSummarySnapshot();
    if (!report) return;
    downloadCsv('manzil_annual_summary_' + report.year + '.csv', annualSummaryCsvRows(report));
}

function exportAnnualSummaryExcel() {
    const report = getSelectedAnnualSummarySnapshot();
    if (!report) return;
    const sheets = [{ name: 'الملخص السنوي ' + report.year, rows: annualSummaryCsvRows(report) }];
    if (report.comparison && report.comparison.length) {
        sheets.push({ name: 'مقارنة سنوية', rows: annualSummaryComparisonSheetRows(report) });
    }
    exportReportExcel('manzil_annual_summary_' + report.year, sheets);
}

function renderAnnualSummaryPdfHtml(report) { return withRawDigits(() => renderAnnualSummaryPdfHtmlBody(report)); }
function renderAnnualSummaryPdfHtmlBody(report) {
    return reportPdfPaperFromPreview(renderAnnualSummaryHtml(report));
}

async function exportAnnualSummaryPdf() {
    const report = getSelectedAnnualSummarySnapshot();
    if (!report) return;
    await downloadStatementPdf(renderAnnualSummaryPdfHtml(report),
        'manzil_annual_summary_' + report.year + '.pdf',
        'annualSummaryPdfBtn', 'تم تنزيل الملخص السنوي', 'annual summary pdf',
        () => Boolean(annualSummarySnapshot));
}

const ANNUAL_SUMMARY_REPORT_API = {
    buildAnnualSummaryReport,
    buildAnnualSummaryYear,
    annualSummaryComparison,
    annualSummaryComparisonSheetRows,
    renderAnnualSummaryHtml,
    renderAnnualSummaryPdfHtml,
    annualSummaryCsvRows,
    annualSummaryStatItems,
    annualSummaryYears,
    getAnnualSummarySignature,
    generateAnnualSummaryReport,
    getSelectedAnnualSummarySnapshot,
    invalidateAnnualSummaryPreview,
    invalidateAnnualSummaryIfStale,
    populateAnnualSummaryFilters,
    clearAnnualSummaryFilters,
    printAnnualSummaryReport,
    exportAnnualSummaryCsv,
    exportAnnualSummaryExcel,
    exportAnnualSummaryPdf
};

if (typeof window !== 'undefined') window.MANZIL_ANNUAL_SUMMARY_REPORT = ANNUAL_SUMMARY_REPORT_API;
