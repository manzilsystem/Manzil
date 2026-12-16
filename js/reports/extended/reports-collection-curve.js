// @ts-check
/**
 * تقرير منحنى التحصيل — Manzil
 * يقيس سرعة تحصيل مستحقات كل شهر: النسبة التراكمية المحصّلة حتى يوم
 * الاستحقاق، نهاية السماح، منتصف الشهر، ونهايته، من تاريخ التحصيل الفعلي.
 * يُحمّل بعد js/reports.js وjs/reports/extended/reports-insights.js ويعتمد
 * فقط على دوالهما ودوال state.js حتى يعمل وحده في اختبارات الوحدة.
 * كل الحسابات قراءة فقط من state، بالقرش، وبنفس عقود المحاسبة المعتمدة.
 */

/* تسجيل التقرير في سجلات مركز التقارير دون تعديل js/reports.js */
if (typeof REPORT_TABS !== 'undefined' && Array.isArray(REPORT_TABS) && !REPORT_TABS.includes('collectionCurve')) {
    REPORT_TABS.push('collectionCurve');
    Object.assign(REPORT_PANEL_IDS, { collectionCurve: 'collectionCurvePanel' });
    Object.assign(REPORT_OUTPUT_BUTTON_IDS, { collectionCurve: 'collectionCurvePrintBtn' });
    Object.assign(REPORT_FILTER_DESCRIPTORS, {
        collectionCurve: [
            { id: 'collectionCurveFromMonth', label: 'من شهر' },
            { id: 'collectionCurveToMonth', label: 'إلى شهر' }
        ]
    });
}

const COLLECTION_CURVE_DEFAULT_MONTHS = 6;
const COLLECTION_CURVE_MAX_MONTHS = 12;
const COLLECTION_CURVE_SIGNATURE_PREFIX = 'built:';
const COLLECTION_CURVE_ACTION_IDS = ['collectionCurvePrintBtn', 'collectionCurvePdfBtn', 'collectionCurveCsvBtn', 'collectionCurveExcelBtn'];

let collectionCurveSnapshot = null;
let collectionCurveSignature = '';

function collectionCurveValue(id) {
    if (typeof document === 'undefined') return '';
    const element = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (document.getElementById(id));
    return String(element?.value || '');
}

function getCollectionCurveSelection() {
    return {
        from: collectionCurveValue('collectionCurveFromMonth'),
        to: collectionCurveValue('collectionCurveToMonth')
    };
}

function getCollectionCurveSignature() {
    const selection = getCollectionCurveSelection();
    const fingerprint = typeof insightsDataFingerprint === 'function' ? insightsDataFingerprint() : '';
    return `${selection.from}/${selection.to}/${fingerprint}`;
}

function setCollectionCurveActions(enabled) {
    if (typeof insightsSetActions === 'function') insightsSetActions(COLLECTION_CURVE_ACTION_IDS, enabled);
}

function clearCollectionCurvePreview(message) {
    if (typeof insightsClearPreview === 'function') {
        insightsClearPreview('collectionCurvePreview', message, COLLECTION_CURVE_ACTION_IDS);
    }
    if (typeof destroyChartsInContainer === 'function') destroyChartsInContainer('collectionCurveChartContainer');
}

function invalidateCollectionCurvePreview() {
    if (!collectionCurveSnapshot) return;
    collectionCurveSnapshot = null;
    clearCollectionCurvePreview('غيّرت الفلاتر المعاينة. اضغط «معاينة» لتحديث التقرير.');
}

function isCollectionCurveCurrent() {
    return Boolean(collectionCurveSnapshot) && collectionCurveSignature === COLLECTION_CURVE_SIGNATURE_PREFIX + getCollectionCurveSignature();
}

function invalidateCollectionCurveIfStale() {
    if (!collectionCurveSnapshot) return;
    if (!isCollectionCurveCurrent()) invalidateCollectionCurvePreview();
}

/** مسح فلاتر منحنى التحصيل دون المساس بالسجلات المالية. */
function clearCollectionCurveFilters() {
    ['collectionCurveFromMonth', 'collectionCurveToMonth'].forEach(id => {
        const element = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
        if (element) element.value = '';
    });
    populateCollectionCurveFilters();
    invalidateCollectionCurvePreview();
    if (typeof syncReportNavStatus === 'function') syncReportNavStatus();
}

function populateCollectionCurveFilters(months, current = getCurrentMonth()) {
    const options = Array.isArray(months) && months.length ? months
        : (typeof getBuildingMonthOptions === 'function' ? getBuildingMonthOptions(12) : [current]);
    const fromSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('collectionCurveFromMonth'));
    const toSelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('collectionCurveToMonth'));
    if (!fromSelect || !toSelect || !options.length) return;
    const selectedFrom = fromSelect.value;
    const selectedTo = toSelect.value;
    const html = options.map(month => '<option value="' + esc(month) + '">' + esc(displayMonth(month)) + '</option>').join('');
    fromSelect.innerHTML = html;
    toSelect.innerHTML = html;
    const fallbackFrom = options[Math.max(0, options.length - COLLECTION_CURVE_DEFAULT_MONTHS)];
    fromSelect.value = options.includes(selectedFrom) ? selectedFrom : fallbackFrom;
    toSelect.value = options.includes(selectedTo) ? selectedTo : (options.includes(current) ? current : options[options.length - 1]);
}

function collectionCurveShiftMonthKey(key, offset) {
    const date = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 + offset, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

function collectionCurveRule() {
    return {
        dueDay: Math.min(28, Math.max(1, Number(state.subscriptionDueDay) || 1)),
        graceDays: Math.min(31, Math.max(0, Number(state.subscriptionGraceDays) || 0))
    };
}

/**
 * مفتاح الشهر الحالي من مرجع «now» إن وُجد، وإلا من ساعة التطبيق.
 * @param {Date|null} [now]
 */
function collectionCurveCurrentKey(now) {
    if (now instanceof Date && !Number.isNaN(now.getTime())) {
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
    }
    return monthLabelToKey(getCurrentMonth());
}


/**
 * يبني منحنى التحصيل التراكمي لكل شهر في الفترة.
 * التحصيل المؤرخ داخل شهر الاستحقاق يدخل المنحنى بيومه، والمحصّل بعد
 * نهاية الشهر يظهر في «المحصّل حتى الآن» دون نقاط المنحنى، والتحصيل
 * بلا تاريخ موثق يدخل الإجمالي فقط ويُذكر في الملاحظات.
 * @param {string} fromMonth أول شهر (تسمية عربية) أو فارغ لآخر 6 أشهر
 * @param {string} toMonth آخر شهر أو فارغ للشهر الحالي
 * @param {Date} [now] مرجع «اليوم» لقابلية الاختبار
 */
function buildCollectionCurveReport(fromMonth = '', toMonth = '', now = null) {
    const currentKey = collectionCurveCurrentKey(now);
    if (!currentKey) return null;
    const toKey0 = monthLabelToKey(toMonth) || currentKey;
    const toKey = toKey0 > currentKey ? currentKey : toKey0;
    const fromKey = monthLabelToKey(fromMonth) || collectionCurveShiftMonthKey(toKey, -(COLLECTION_CURVE_DEFAULT_MONTHS - 1));
    if (!fromKey || !toKey || fromKey > toKey) return null;
    const monthKeys = [];
    for (let key = fromKey; key <= toKey && monthKeys.length < COLLECTION_CURVE_MAX_MONTHS + 24; key = collectionCurveShiftMonthKey(key, 1)) {
        monthKeys.push(key);
    }
    if (monthKeys.length > COLLECTION_CURVE_MAX_MONTHS) return null;
    const rule = collectionCurveRule();
    const milestones = [
        { id: 'due', label: 'حتى يوم الاستحقاق', day: rule.dueDay },
        { id: 'grace', label: 'حتى نهاية السماح', day: Math.min(28, rule.dueDay + rule.graceDays) },
        { id: 'mid', label: 'حتى منتصف الشهر', day: 15 },
        { id: 'end', label: 'حتى نهاية الشهر', day: 28 }
    ].sort((a, b) => a.day - b.day);
    const income = Array.isArray(state.income) ? state.income : [];
    const residents = Array.isArray(state.residents) ? state.residents : [];
    const adjustments = Array.isArray(state.adjustments) ? state.adjustments : [];
    const rows = [];
    let undatedCount = 0;
    monthKeys.forEach(key => {
        const monthLabel = monthKeyToLabel(key);
        // المستحق والمتبقي و«المسدد» بيتحسبوا لكل شقة على حدة زي كشوف الحساب وتقرير الفترة،
        // مش على إجمالي الشهر: زيادة شقة على شهر معفي ما تقاصّش نقص شقة تانية.
        const dueByResident = new Map();
        let dueCents = 0;
        let monthOutstandingCents = 0;
        let monthSettledCents = 0;
        residents.forEach(resident => {
            if (typeof isResidentActiveInMonth === 'function' && !isResidentActiveInMonth(resident, key)) return;
            const residentDueCents = toCents(getMonthlyDueAmountForMonth(resident, monthLabel));
            const residentPaidCents = toCents(getMonthlyDuePaidAmount(resident.id, monthLabel));
            dueByResident.set(String(resident.id), residentDueCents);
            dueCents += residentDueCents;
            monthOutstandingCents += Math.max(0, residentDueCents - residentPaidCents);
            monthSettledCents += Math.min(residentPaidCents, residentDueCents);
        });
        if (dueCents <= 0) return;
        // المنحنى يقيس تحصيل مستحق الشهر بنفس قاعدة كشف الحساب: موجب فقط
        // (عكس القيد لا ينقص المحصل)، ومدفوعات التسوية تُنسب لشهر تسويتها
        // مهما كان شهر تسجيلها، وتُوزع على المنحنى بتاريخها الفعلي.
        const payments = income.filter(payment => {
            if (toCents(payment.amount) <= 0) return false;
            if (String(payment.purposeCode || '').trim() === 'settlement') {
                const adjustment = adjustments.find(item => item.id === payment.settlementAdjustmentId);
                return Boolean(adjustment) && adjustment.effectiveMonth === key;
            }
            return monthLabelToKey(payment.month) === key &&
                (typeof getIncomePurposeFormCode === 'function' ? getIncomePurposeFormCode(payment.purposeCode) : 'subscription') === 'subscription';
        });
        const monthPrefix = key.slice(0, 7);
        const within = [];
        // نقاط المنحنى بتتجمع لكل شقة لوحدها وتُقصّ عند مستحقها، فالزيادة في شقة
        // ما بترفعش نسبة شقة تانية ناقصة في نفس الشهر.
        const withinByResident = new Map();
        let afterCents = 0;
        let undatedCents = 0;
        payments.forEach(payment => {
            const cents = toCents(payment.amount);
            const date = String(payment.date || '').trim();
            if (!date) {
                undatedCents += cents;
                undatedCount += 1;
                return;
            }
            let day = 0;
            if (date.slice(0, 7) < monthPrefix) {
                // سداد مبكر قبل بداية شهر الاستحقاق: محسوب من أول نقطة في المنحنى.
                day = 1;
            } else if (date.slice(0, 7) === monthPrefix) {
                day = Math.min(28, Math.max(1, Number(date.slice(8, 10)) || 1));
            } else {
                afterCents += cents;
                return;
            }
            within.push({ day, cents });
            const ownerId = String(payment.residentId || '');
            const bucket = withinByResident.get(ownerId) || [];
            bucket.push({ day, cents });
            withinByResident.set(ownerId, bucket);
        });
        const cumulative = milestones.map(milestone => {
            let cents = 0;
            withinByResident.forEach((bucket, ownerId) => {
                const collected = bucket
                    .filter(payment => payment.day <= milestone.day)
                    .reduce((sum, payment) => sum + payment.cents, 0);
                const cap = dueByResident.get(ownerId);
                cents += typeof cap === 'number' ? Math.min(collected, cap) : collected;
            });
            return { id: milestone.id, label: milestone.label, day: milestone.day, cents, pct: Math.min(100, Math.round((cents / dueCents) * 100)) };
        });
        const withinCents = within.reduce((sum, payment) => sum + payment.cents, 0);
        const paidCents = withinCents + afterCents + undatedCents;
        rows.push({
            key,
            label: typeof getStatementMonthLabel === 'function' ? getStatementMonthLabel(key) : monthLabel,
            dueCents,
            milestones: cumulative,
            withinCents,
            afterCents,
            undatedCents,
            paidCents,
            paidPct: Math.min(100, Math.round((paidCents / dueCents) * 100)),
            settledCents: monthSettledCents,
            settledPct: Math.min(100, Math.round((monthSettledCents / dueCents) * 100)),
            outstandingCents: monthOutstandingCents
        });
    });
    const totals = rows.reduce((acc, row) => {
        acc.dueCents += row.dueCents;
        acc.paidCents += row.paidCents;
        acc.settledCents += row.settledCents;
        acc.outstandingCents += row.outstandingCents;
        return acc;
    }, { dueCents: 0, paidCents: 0, settledCents: 0, outstandingCents: 0 });
    const averageCurve = milestones.map((milestone, index) => ({
        label: milestone.label,
        pct: rows.length ? Math.round(rows.reduce((sum, row) => sum + row.milestones[index].pct, 0) / rows.length) : 0
    }));
    const avgEndPct = rows.length
        ? Math.round(rows.reduce((sum, row) => sum + row.milestones[row.milestones.length - 1].pct, 0) / rows.length)
        : 0;
    // «نسبة التحصيل» بنفس قاعدة getMonthCollectionStats في باقي التقارير:
    // مجموع min(المسدد، المستحق) ÷ مجموع المستحق، فالسداد المتأخر والرصيد السابق المسدد داخلين،
    // والزيادة في شقة ما بتغطيش نقص شقة تانية.
    const settledRate = totals.dueCents > 0 ? Math.min(100, Math.round((totals.settledCents / totals.dueCents) * 100)) : null;
    return {
        fromKey,
        toKey,
        fromLabel: typeof getStatementMonthLabel === 'function' ? getStatementMonthLabel(fromKey) : fromKey,
        toLabel: typeof getStatementMonthLabel === 'function' ? getStatementMonthLabel(toKey) : toKey,
        rule,
        milestones,
        rows,
        periodMonths: monthKeys.length,
        averageCurve,
        avgEndPct,
        settledRate,
        undatedCount,
        // فرق بين «المتبقي» (لكل شقة) وبين (المستحق − المحصّل) الشهري: بيحصل لما شقة تدفع زيادة
        // أو لما رصيد سابق مسدد يتحسب سدادًا لشهره. بنشرحه بس لما يظهر فعلاً.
        outstandingDiffersFromNet: rows.some(row => row.outstandingCents !== Math.max(0, row.dueCents - row.paidCents)),
        totals
    };
}

function collectionCurveStatItems(report) {
    const money = cents => fmtMoney(cents / 100);
    const pctText = value => (value === null || value === undefined ? '—' : fmtNum(value) + '٪');
    return [
        { label: 'إجمالي المستحق', text: money(report.totals.dueCents) },
        { label: 'نسبة التحصيل', text: pctText(report.settledRate), tone: 'sky' },
        { label: 'متوسط المحصّل بنهاية شهر الاستحقاق', text: pctText(report.avgEndPct), tone: 'sky' },
        { label: 'المتبقي', text: money(report.totals.outstandingCents) }
    ];
}

function renderCollectionCurveHtml(report) {
    const stats = renderReportStatTiles(collectionCurveStatItems(report), true);
    const money = cents => fmtMoney(cents / 100);
    const pct = value => '<span class="sheet-sky">' + fmtNum(value) + '٪</span>';
    const rows = report.rows.map(row => [
        // الشهر على الشاشة عربي-هندي؛ `row.label` نفسه بيفضل لاتيني لأنه بيروح لملف CSV.
        esc(displayMonth(row.label)),
        money(row.dueCents),
        pct(row.milestones[0].pct),
        pct(row.milestones[1].pct),
        pct(row.milestones[2].pct),
        pct(row.milestones[3].pct),
        pct(row.settledPct),
        money(row.outstandingCents)
    ]);
    const totalsRow = ['الإجمالي', money(report.totals.dueCents), '—', '—', '—', '—',
        report.settledRate === null ? '—' : fmtNum(report.settledRate) + '٪',
        money(report.totals.outstandingCents)];
    const hasChartData = report.rows.length > 0;
    const notes = [
        '<p>النقاط تقيس النسبة التراكمية من مستحق الشهر المحصّلة حتى كل موعد، من تاريخ التحصيل الفعلي، وبحد أقصى مستحق كل شقة. يوم الاستحقاق ' +
            fmtNum(report.rule.dueDay) + ' وفترة السماح ' + fmtNum(report.rule.graceDays) + ' يوم من إعدادات الاشتراك.</p>',
        '<p>«نسبة التحصيل» = المسدد على مستحق الفترة ÷ المستحق، بنفس قاعدة باقي التقارير. «متوسط المحصّل بنهاية شهر الاستحقاق» يقيس الالتزام بالسداد قبل نهاية الشهر، فأي سداد مؤرخ بعد نهاية الشهر يدخل النسبة ولا يدخل نقاط المنحنى.</p>'
    ];
    if (report.rows.length && report.settledRate !== null && report.settledRate !== report.avgEndPct) {
        notes.push('<p>الفرق بين الرقمين ' + fmtNum(Math.abs(report.settledRate - report.avgEndPct)) +
            ' نقطة، وسببه سداد مسجّل على مستحق الفترة خارج نقاط المنحنى: مؤرخ بعد نهاية شهر الاستحقاق، أو رصيد سابق مسدد، أو بلا تاريخ موثق.</p>');
    }
    if (report.undatedCount > 0) {
        notes.push('<p>' + fmtNum(report.undatedCount) + ' تحصيل بلا تاريخ موثق دخل الإجمالي فقط ولم يدخل المنحنى.</p>');
    }
    return [
        '<div class="report-preview-flow" dir="rtl">',
        renderReportHeader('تقرير منحنى التحصيل · ' + (state.buildingName || 'العمارة'), [
            'الفترة ' + esc(displayMonth(report.fromLabel)) + ' — ' + esc(displayMonth(report.toLabel)) + ' • ' + fmtNum(report.periodMonths) + ' شهر' + (report.rows.length < report.periodMonths ? ' • ' + fmtNum(report.rows.length) + ' منها فيها مستحقات' : '')
        ], { basisId: 'collectionCurve' }),
        stats,
        renderSheetBlock('المنحنى التراكمي لكل شهر', ['الشهر', 'المستحق', 'يوم الاستحقاق', 'نهاية السماح', 'منتصف الشهر', 'نهاية الشهر', 'المسدد', 'المتبقي'], rows, {
            empty: 'لا توجد مستحقات في هذه الفترة.',
            numeric: [1, 2, 3, 4, 5, 6, 7], tableClass: 'statement-table',
            foot: totalsRow
        }),
        report.outstandingDiffersFromNet
            ? '<p class="owner-basis-line">«المتبقي» هنا بنفس قاعدة كشوف الحساب وتقرير الفترة: يُحسب لكل شقة على حدة، والرصيد السابق المسدد يُحسب سدادًا لشهره. عشان كده ممكن يزيد عن الفرق بين المستحق والمحصّل نقدًا.</p>'
            : '',
        renderChartFoldContainer('collectionCurveChartContainer', 'التصور البياني - متوسط المنحنى التراكمي عبر أشهر الفترة', {
            hasData: hasChartData,
            empty: 'لا توجد أشهر محسوبة لعرض الرسم.',
            summary: hasChartData ? [
                { label: 'متوسط المحصّل بنهاية شهر الاستحقاق', text: fmtNum(report.avgEndPct) + '٪', tone: 'sky' },
                { label: 'نسبة التحصيل', text: report.settledRate === null ? '—' : fmtNum(report.settledRate) + '٪', tone: 'sky' },
                { label: 'المحصّل نقدًا', cents: report.totals.paidCents }
            ] : []
        }),
        renderReportNotes(notes)
    ].join('');
}

function drawCollectionCurveChart(report) {
    if (!document.getElementById('collectionCurveChartContainer')) return;
    if (!report.rows.length) return;
    if (typeof createChartContainer !== 'function' || typeof renderBarValues !== 'function') return;
    const canvas = createChartContainer('collectionCurveChartContainer', 'collectionCurveChart', 220);
    if (canvas && typeof canvas.setAttribute === 'function') {
        canvas.setAttribute('role', 'img');
        canvas.setAttribute('aria-label', 'مخطط متوسط النسبة التراكمية المحصّلة عند كل موعد؛ البيانات نفسها متاحة في الجدول أعلاه');
    }
    const color = typeof REPORT_CHART_COLORS !== 'undefined' && REPORT_CHART_COLORS
        ? (REPORT_CHART_COLORS.sky || REPORT_CHART_COLORS.indigo || 'currentColor')
        : 'currentColor';
    renderBarValues('collectionCurveChart',
        report.averageCurve.map(point => point.label.replace('حتى ', '')),
        report.averageCurve.map(point => point.pct),
        color, 'متوسط المحصّل حتى الموعد %');
}

function generateCollectionCurveReport() {
    if (typeof requireManager === 'function' && !requireManager()) return;
    const selection = getCollectionCurveSelection();
    const report = buildCollectionCurveReport(selection.from, selection.to);
    if (!report) {
        clearCollectionCurvePreview('تعذر بناء التقرير: اختر فترة لا تتجاوز ' + fmtNum(COLLECTION_CURVE_MAX_MONTHS) + ' شهرًا ولا يتجاوز فيها «من شهر» «إلى شهر».');
        return;
    }
    collectionCurveSnapshot = report;
    collectionCurveSignature = COLLECTION_CURVE_SIGNATURE_PREFIX + getCollectionCurveSignature();
    const preview = document.getElementById('collectionCurvePreview');
    if (preview) preview.innerHTML = renderCollectionCurveHtml(report);
    markReportPreviewStale('collectionCurvePreview', false);
    setCollectionCurveActions(true);
    drawCollectionCurveChart(report);
    if (typeof syncReportNavStatus === 'function') syncReportNavStatus();
}

function getSelectedCollectionCurveSnapshot() {
    if (!isCollectionCurveCurrent()) {
        if (collectionCurveSnapshot) invalidateCollectionCurvePreview();
        return null;
    }
    return collectionCurveSnapshot;
}

function printCollectionCurveReport() {
    const report = getSelectedCollectionCurveSnapshot();
    if (!report) return;
    if (typeof printInsightsReport === 'function') {
        printInsightsReport('print-collection-curve', 'تقرير منحنى التحصيل',
            'الفترة ' + report.fromLabel + ' — ' + report.toLabel);
    }
}

function collectionCurveCsvRows(report) {
    const rows = [['الشهر', 'المستحق', 'حتى يوم الاستحقاق %', 'حتى نهاية السماح %', 'حتى منتصف الشهر %', 'حتى نهاية الشهر %', 'المسدد %', 'المتبقي']];
    const money = cents => (cents / 100).toFixed(2);
    report.rows.forEach(row => {
        rows.push([
            row.label,
            money(row.dueCents),
            String(row.milestones[0].pct),
            String(row.milestones[1].pct),
            String(row.milestones[2].pct),
            String(row.milestones[3].pct),
            String(row.settledPct),
            money(row.outstandingCents)
        ]);
    });
    rows.push(['الإجمالي', money(report.totals.dueCents), '', '', '', '',
        report.settledRate === null ? '' : String(report.settledRate),
        money(report.totals.outstandingCents)]);
    return exportRows(rows);
}

function exportCollectionCurveCsv() {
    const report = getSelectedCollectionCurveSnapshot();
    if (!report) return;
    downloadCsv('manzil_collection_curve_' + report.fromKey.slice(0, 7) + '_' + report.toKey.slice(0, 7) + '.csv', collectionCurveCsvRows(report));
    toast('تم تصدير تقرير منحنى التحصيل', 'success');
}

function exportCollectionCurveExcel() {
    const report = getSelectedCollectionCurveSnapshot();
    if (!report) return;
    exportReportExcel('manzil_collection_curve_' + report.fromKey.slice(0, 7) + '_' + report.toKey.slice(0, 7), [
        { name: 'منحنى التحصيل', rows: collectionCurveCsvRows(report) }
    ]);
}

function renderCollectionCurvePdfHtml(report) { return withRawDigits(() => renderCollectionCurvePdfHtmlBody(report)); }
function renderCollectionCurvePdfHtmlBody(report) {
    return reportPdfPaperFromPreview(renderCollectionCurveHtml(report));
}

async function exportCollectionCurvePdf() {
    const report = getSelectedCollectionCurveSnapshot();
    if (!report) return;
    await downloadStatementPdf(renderCollectionCurvePdfHtml(report),
        'manzil_collection_curve_' + report.fromKey.slice(0, 7) + '_' + report.toKey.slice(0, 7) + '.pdf',
        'collectionCurvePdfBtn', 'تم تنزيل تقرير منحنى التحصيل', 'collection curve pdf',
        () => Boolean(collectionCurveSnapshot));
}

const COLLECTION_CURVE_REPORT_API = {
    buildCollectionCurveReport,
    renderCollectionCurveHtml,
    renderCollectionCurvePdfHtml,
    collectionCurveCsvRows,
    collectionCurveStatItems,
    getCollectionCurveSignature,
    generateCollectionCurveReport,
    getSelectedCollectionCurveSnapshot,
    invalidateCollectionCurvePreview,
    invalidateCollectionCurveIfStale,
    populateCollectionCurveFilters,
    clearCollectionCurveFilters,
    printCollectionCurveReport,
    exportCollectionCurveCsv,
    exportCollectionCurveExcel,
    exportCollectionCurvePdf
};

if (typeof window !== 'undefined') window.MANZIL_COLLECTION_CURVE_REPORT = COLLECTION_CURVE_REPORT_API;
