// @ts-check
/**
 * مقارنة الفترات - Manzil
 * يوفر دوال لمقارنة فترة تقرير بفترة سابقة مع مؤشرات التغير
 */

// ============================================
// أنواع المقارنة
// ============================================

const REPORT_COMPARISON_MODES = Object.freeze({
  NONE: 'none',
  PREVIOUS_PERIOD: 'previous',      // الفترة السابقة مباشرة
  PREVIOUS_YEAR: 'previous_year',  // نفس الفترة من العام الماضي
  CUSTOM: 'custom'                 // فترة مخصصة للمقارنة
});

const REPORT_COMPARISON_LABELS = Object.freeze({
  none: 'بدون مقارنة',
  previous: 'الفترة السابقة',
  previous_year: 'نفس الفترة من العام الماضي',
  custom: 'فترة مخصصة'
});

// ============================================
// دوال حساب التغير
// ============================================

/**
 * حساب القيمة المطلقة للتغير
 * @param {number} current - القيمة الحالية
 * @param {number} previous - القيمة السابقة
 * @returns {number}
 */
function computeDelta(current, previous) {
  return (current || 0) - (previous || 0);
}

/**
 * حساب نسبة التغير المئوية
 * @param {number} current - القيمة الحالية
 * @param {number} previous - القيمة السابقة
 * @returns {number|null} - null إذا كان previous = 0
 */
function computeChangeRate(current, previous) {
  const prev = previous || 0;
  if (prev === 0) return current ? 100 : null;
  return Math.round(((current - prev) / Math.abs(prev)) * 100);
}

/**
 * الحصول على اتجاه التغير
 * @param {number} delta
 * @returns {'up'|'down'|'flat'}
 */
function getChangeDirection(delta) {
  if (delta > 0) return 'up';
  if (delta < 0) return 'down';
  return 'flat';
}

/**
 * تنسيق مؤشر التغير بصرياً
 * @param {number} current - القيمة الحالية
 * @param {number} previous - القيمة السابقة
 * @param {boolean} [lowerIsBetter=false] - هل الانخفاض أفضل؟ (مثل المصروفات)
 * @returns {{text: string, className: string, direction: string, rate: number|null, delta: number}}
 */
function formatChangeIndicator(current, previous, lowerIsBetter = false) {
  const delta = computeDelta(current, previous);
  const rate = computeChangeRate(current, previous);
  const direction = getChangeDirection(delta);

  // تحديد اللون: الأخضر للتحسن، الأحمر للتراجع
  let isPositive;
  if (direction === 'flat') {
    isPositive = null;
  } else if (lowerIsBetter) {
    isPositive = direction === 'down';
  } else {
    isPositive = direction === 'up';
  }

  let className = 'report-change-neutral';
  if (isPositive === true) className = 'report-change-positive';
  if (isPositive === false) className = 'report-change-negative';

  const arrow = direction === 'up' ? '▲' : direction === 'down' ? '▼' : '—';
  const rateText = rate === null ? '' : `${compareFormatNumber(rate)}%`;
  const text = `${arrow} ${rateText}`.trim();

  return { text, className, direction, rate, delta };
}

// ============================================
// حساب فترات المقارنة
// ============================================

/**
 * الحصول على مفتاح الشهر
 * @param {string} monthLabel
 * @returns {string}
 */
function monthLabelToKeySafe(monthLabel) {
  if (typeof monthLabelToKey === 'function') return monthLabelToKey(monthLabel);
  return '';
}

/**
 * الحصول على تسمية الشهر من المفتاح
 * @param {string} key
 * @returns {string}
 */
function keyToMonthLabelSafe(key) {
  if (typeof getStatementMonthLabel === 'function') return getStatementMonthLabel(key);
  return '';
}

/**
 * حساب فترة المقارنة بناءً على الوضع
 * @param {string} fromMonth - شهر البداية الحالي
 * @param {string} toMonth - شهر النهاية الحالي
 * @param {string} mode - وضع المقارنة
 * @param {string} [customFrom] - شهر بداية مخصص
 * @param {string} [customTo] - شهر نهاية مخصص
 * @returns {{fromMonth: string, toMonth: string, label: string}|null}
 */
function getComparisonRange(fromMonth, toMonth, mode, customFrom = '', customTo = '') {
  const fromKey = monthLabelToKeySafe(fromMonth);
  const toKey = monthLabelToKeySafe(toMonth);
  if (!fromKey || !toKey) return null;

  const span = typeof getPeriodMonthSpan === 'function'
    ? getPeriodMonthSpan(fromKey, toKey)
    : null;
  if (!span) return null;

  const shift = typeof shiftStatementMonthKey === 'function' ? shiftStatementMonthKey : null;
  if (!shift) return null;

  let compareFromKey = '';
  let compareToKey = '';

  switch (mode) {
    case REPORT_COMPARISON_MODES.PREVIOUS_PERIOD:
      // الفترة السابقة مباشرة: نقل الفترة كاملة للخلف بقدر طولها
      compareToKey = shift(fromKey, -1);
      compareFromKey = shift(compareToKey, -(span - 1));
      break;

    case REPORT_COMPARISON_MODES.PREVIOUS_YEAR:
      // نفس الفترة من العام الماضي
      compareFromKey = `${Number(fromKey.slice(0, 4)) - 1}-${fromKey.slice(5)}`;
      compareToKey = `${Number(toKey.slice(0, 4)) - 1}-${toKey.slice(5)}`;
      break;

    case REPORT_COMPARISON_MODES.CUSTOM:
      if (!customFrom || !customTo) return null;
      compareFromKey = monthLabelToKeySafe(customFrom);
      compareToKey = monthLabelToKeySafe(customTo);
      break;

    default:
      return null;
  }

  if (!compareFromKey || !compareToKey || compareFromKey > compareToKey) return null;

  return {
    fromMonth: keyToMonthLabelSafe(compareFromKey),
    toMonth: keyToMonthLabelSafe(compareToKey),
    label: REPORT_COMPARISON_LABELS[mode] || 'مقارنة'
  };
}

// ============================================
// بناء بيانات المقارنة
// ============================================

/**
 * بناء نموذج مقارنة بين تقريرين
 * @param {Object} currentReport - التقرير الحالي
 * @param {Object} previousReport - تقرير المقارنة
 * @param {Array} [metricsOverride] - بنود مخصصة [{key,label,lowerIsBetter}] لتقارير غير تقرير الفترة
 * @returns {Object|null}
 */
function buildComparisonModel(currentReport, previousReport, metricsOverride) {
  if (!currentReport || !previousReport) return null;

  const currentTotals = currentReport.totals || {};
  const previousTotals = previousReport.totals || {};

  const metrics = Array.isArray(metricsOverride) && metricsOverride.length ? metricsOverride : [
    { key: 'expectedCents', label: 'المستحق', lowerIsBetter: false },
    { key: 'collectedCents', label: 'المحصّل', lowerIsBetter: false },
    { key: 'outstandingCents', label: 'غير المحصّل', lowerIsBetter: true },
    { key: 'expenseCents', label: 'المصروف', lowerIsBetter: true },
    { key: 'netCents', label: 'الصافي', lowerIsBetter: false },
    { key: 'totalIncomeCents', label: 'إجمالي التحصيل', lowerIsBetter: false },
    { key: 'movementCount', label: 'عدد الحركات', lowerIsBetter: false }
  ];

  const rows = metrics
    .filter(metric => currentTotals[metric.key] !== undefined || previousTotals[metric.key] !== undefined)
    .map(metric => {
      const current = currentTotals[metric.key] || 0;
      const previous = previousTotals[metric.key] || 0;
      const isMoney = !['movementCount', 'count', 'monthCount', 'unitCount'].includes(metric.key);
      return {
        key: metric.key,
        label: metric.label,
        current,
        previous,
        currentText: isMoney ? compareFormatMoney(current / 100) : compareFormatNumber(current),
        previousText: isMoney ? compareFormatMoney(previous / 100) : compareFormatNumber(previous),
        ...formatChangeIndicator(current, previous, metric.lowerIsBetter)
      };
    });

  return {
    currentRange: currentReport.rangeLabel || '',
    previousRange: previousReport.rangeLabel || '',
    rows,
    generatedAt: new Date().toISOString()
  };
}

// ============================================
// عرض المقارنة (HTML)
// ============================================

/**
 * بناء HTML مقارنة جاهز لأي تقريرين بنفس الشكل
 * @param {Object} currentReport
 * @param {Object} previousReport
 * @param {Array} [metrics] - بنود مخصصة [{key,label,lowerIsBetter}]
 * @returns {string}
 */
function buildReportComparisonHtml(currentReport, previousReport, metrics) {
  const comparison = buildComparisonModel(currentReport, previousReport, metrics);
  return comparison ? renderComparisonHtml(comparison) : '';
}

/**
 * عرض جدول المقارنة
 * @param {Object} comparison - نموذج المقارنة
 * @returns {string}
 */
function renderComparisonHtml(comparison) {
  if (!comparison || !comparison.rows.length) return '';

  const rows = comparison.rows.map(row => `
    <tr>
      <td>${esc(row.label)}</td>
      <td class="report-compare-prev">${esc(row.previousText)}</td>
      <td class="report-compare-current">${esc(row.currentText)}</td>
      <td class="${row.className}">${esc(row.text)}</td>
    </tr>
  `).join('');

  return `
    <div class="report-block report-comparison-block">
      <p class="report-block-title">
        <span>مقارنة الفترات</span>
        <span class="report-block-count">${esc(comparison.previousRange)}</span>
      </p>
      <div class="report-table-wrap">
        <table class="statement-table report-comparison-table">
          <thead><tr><th>البند</th><th>${esc(comparison.previousRange)}</th><th>${esc(comparison.currentRange)}</th><th>التغير</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <p class="report-note">▲ تحسن · ▼ تراجع · الألوان: <span class="report-change-positive">أخضر = تحسن</span>، <span class="report-change-negative">أحمر = تراجع</span>. المصروفات والمتبقي: الانخفاض أفضل.</p>
    </div>
  `;
}

// ============================================
// دوال مساعدة
// ============================================

/**
 * تنسيق رقم للعرض داخل المقارنة
 * لا نستدعي window.fmtNum هنا لأنه قد يشير إلى هذه الدالة نفسها في سكربتات المتصفح
 * (التصريح الأعلى مستوى يصبح خاصية على window)، مما يسبب استدعاءً ذاتياً.
 * @param {number} num
 * @returns {string}
 */
function compareFormatNumber(num) {
  return Number(num || 0).toLocaleString('ar-EG');
}

/**
 * تنسيق مبلغ للعرض داخل المقارنة
 * @param {number} amount
 * @returns {string}
 */
function compareFormatMoney(amount) {
  return Number(amount || 0).toLocaleString('ar-EG', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * escape HTML
 * @param {string} value
 * @returns {string}
 */
function esc(value) {
  // لا نستدعي window.escapeHtml هنا: تلك الدالة في filters.js تستدعي esc بدورها،
  // مما يخلق حلقة استدعاء ذاتي في سكربتات المتصفح. نطبّق التهريب محلياً.
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' })[c]);
}

// ============================================
// تفصيل المقارنة (صف لكل تصنيف/غرض)
// ============================================

/** حد «الأساس الصغير» بالسنتات: أقل من ١٠٠ ج.م فالنسبة ممكن تضخّم الفرق. */
const COMPARISON_SMALL_BASE_CENTS = 10000;

/**
 * تنسيق مبلغ بالسنتات لمقارنة التفصيل.
 * @param {number|null|undefined} cents
 * @returns {string}
 */
function compareBreakdownMoney(cents) {
  if (cents === null || cents === undefined) return '—';
  return compareFormatMoney(Number(cents) / 100);
}

/**
 * إشارة التغير بالعربي مع المبلغ.
 * @param {number} deltaCents
 * @returns {string}
 */
function compareBreakdownDelta(deltaCents) {
  const value = Number(deltaCents) || 0;
  // صفر حقيقي يظهر صفر؛ «—» محجوزة للحقل الغايب بس.
  if (value === 0) return compareBreakdownMoney(0);
  const arrow = value > 0 ? '▲' : '▼';
  const sign = value > 0 ? '+' : '−';
  return `${arrow} ${sign}${compareFormatMoney(Math.abs(value) / 100)}`;
}

/**
 * بناء تفصيل المقارنة: صف لكل تصنيف أو غرض، مع صف إجمالي يطابق إجمالي التقرير.
 * الحقل الغايب ≠ صفر: التصنيف الموجود في فترة واحدة بس بياخد «—» في الفترة التانية،
 * والنسبة بتتحول لـ«جديد» أو «اتشال» بدل رقم مضلل.
 * @param {{rows: Array<{label: string, cents: number}>, totalCents: number}} current
 * @param {{rows: Array<{label: string, cents: number}>, totalCents: number}} previous
 * @param {{rowLabel?: string, currentRange?: string, previousRange?: string, lowerIsBetter?: boolean}} [options]
 * @returns {{rowLabel: string, currentRange: string, previousRange: string, rows: Array<Object>, totals: Object, hasSmallBase: boolean}|null}
 */
function buildComparisonBreakdownModel(current, previous, options = {}) {
  const rowLabel = options.rowLabel || 'البند';
  const lowerIsBetter = options.lowerIsBetter === true;
  const toMap = source => {
    const map = new Map();
    (Array.isArray(source && source.rows) ? source.rows : []).forEach(row => {
      const label = String(row && row.label || '').trim();
      if (!label) return;
      map.set(label, (map.get(label) || 0) + Math.round(Number(row.cents) || 0));
    });
    return map;
  };
  const currentMap = toMap(current);
  const previousMap = toMap(previous);
  if (!currentMap.size && !previousMap.size) return null;

  const labels = Array.from(new Set([...currentMap.keys(), ...previousMap.keys()]));
  let hasSmallBase = false;
  const rows = labels.map(label => {
    const hasCurrent = currentMap.has(label);
    const hasPrevious = previousMap.has(label);
    const currentCents = hasCurrent ? currentMap.get(label) : null;
    const previousCents = hasPrevious ? previousMap.get(label) : null;
    const status = hasCurrent && hasPrevious ? 'both' : (hasCurrent ? 'new' : 'removed');
    let deltaText = '—';
    let rateText = '—';
    let rate = null;
    let className = 'report-change-neutral';
    let smallBase = false;

    if (status === 'new') {
      rateText = 'جديد';
    } else if (status === 'removed') {
      rateText = 'اتشال';
    } else {
      const delta = currentCents - previousCents;
      deltaText = compareBreakdownDelta(delta);
      if (previousCents > 0) {
        smallBase = previousCents < COMPARISON_SMALL_BASE_CENTS;
        if (smallBase) hasSmallBase = true;
        rate = Math.round((delta / previousCents) * 100);
        rateText = `${rate > 0 ? '+' : rate < 0 ? '−' : ''}${compareFormatNumber(Math.abs(rate))}%`;
        if (delta !== 0) {
          const improved = lowerIsBetter ? delta < 0 : delta > 0;
          className = improved ? 'report-change-positive' : 'report-change-negative';
        }
      } else {
        rateText = '—';
      }
    }

    return {
      label,
      status,
      currentCents,
      previousCents,
      currentText: compareBreakdownMoney(currentCents),
      previousText: compareBreakdownMoney(previousCents),
      deltaCents: status === 'both' ? currentCents - previousCents : null,
      deltaText,
      rate,
      rateText: smallBase ? `${rateText} *` : rateText,
      smallBase,
      className
    };
  });

  const currentTotal = Number(current && current.totalCents) || 0;
  const previousTotal = Number(previous && previous.totalCents) || 0;
  const totalDelta = currentTotal - previousTotal;
  let totalRateText = '—';
  let totalRate = null;
  let totalSmallBase = false;
  let totalClassName = 'report-change-neutral';
  if (previousTotal > 0) {
    totalSmallBase = previousTotal < COMPARISON_SMALL_BASE_CENTS;
    if (totalSmallBase) hasSmallBase = true;
    totalRate = Math.round((totalDelta / previousTotal) * 100);
    const rate = totalRate;
    totalRateText = `${rate > 0 ? '+' : rate < 0 ? '−' : ''}${compareFormatNumber(Math.abs(rate))}%`;
    if (totalDelta !== 0) {
      const improved = lowerIsBetter ? totalDelta < 0 : totalDelta > 0;
      totalClassName = improved ? 'report-change-positive' : 'report-change-negative';
    }
  }
  if (totalSmallBase) totalRateText = `${totalRateText} *`;

  return {
    rowLabel,
    currentRange: options.currentRange || '',
    previousRange: options.previousRange || '',
    rows,
    hasSmallBase,
    totals: {
      currentCents: currentTotal,
      previousCents: previousTotal,
      currentText: compareBreakdownMoney(currentTotal),
      previousText: compareBreakdownMoney(previousTotal),
      deltaText: compareBreakdownDelta(totalDelta),
      rate: totalRate,
      rateText: totalRateText,
      smallBase: totalSmallBase,
      className: totalClassName
    }
  };
}

/**
 * صفوف تفصيل المقارنة للـCSV وExcel بنفس ترتيب الشاشة ونفس الأرقام.
 * الحقل الغايب «—» مش صفر، والنسبة رقم لما الأساس موجب وإلا «جديد» أو «اتشال».
 * @param {Object|null} breakdown
 * @returns {Array<Array<string|number>>}
 */
function comparisonBreakdownExportRows(breakdown) {
  if (!breakdown || !Array.isArray(breakdown.rows) || !breakdown.rows.length) return [];
  const amount = cents => (cents === null || cents === undefined ? '—' : cents / 100);
  const rateCell = row => (row.status === 'new' ? 'جديد' : row.status === 'removed' ? 'اتشال' : (row.rate === null || row.rate === undefined ? '—' : row.rate));
  const rows = [[breakdown.rowLabel, breakdown.previousRange, breakdown.currentRange, 'التغير', 'النسبة %']];
  breakdown.rows.forEach(row => {
    rows.push([row.label, amount(row.previousCents), amount(row.currentCents), amount(row.deltaCents), rateCell(row)]);
  });
  const totals = breakdown.totals || {};
  rows.push([
    'الإجمالي',
    amount(totals.previousCents),
    amount(totals.currentCents),
    amount((Number(totals.currentCents) || 0) - (Number(totals.previousCents) || 0)),
    totals.rate === null || totals.rate === undefined ? '—' : totals.rate
  ]);
  if (breakdown.hasSmallBase) rows.push(['* الأساس أقل من ١٠٠ ج.م، فالنسبة مضخّمة — بص على فرق المبلغ.']);
  return rows;
}

/**
 * عرض بلوك «المقارنة بالتفصيل»: جدول على الشاشات الكبيرة، وكارت لكل تصنيف على الموبايل.
 * الكروت من نفس النموذج، فالأرقام ما تختلفش بين الجدول والكارت.
 * @param {Object|null} breakdown
 * @returns {string}
 */
function renderComparisonBreakdownHtml(breakdown) {
  if (!breakdown || !Array.isArray(breakdown.rows) || !breakdown.rows.length) return '';
  const headers = [breakdown.rowLabel, breakdown.previousRange, breakdown.currentRange, 'التغير', 'النسبة'];
  const head = headers.map((header, index) =>
    '<th scope="col"' + (index ? ' class="sheet-num"' : '') + '>' + esc(header) + '</th>').join('');
  const cellRow = (label, previousText, currentText, deltaText, rateText, rateClass) => '<tr>'
    + '<td>' + esc(label) + '</td>'
    + '<td class="sheet-num">' + previousText + '</td>'
    + '<td class="sheet-num">' + currentText + '</td>'
    + '<td class="sheet-num">' + deltaText + '</td>'
    + '<td class="sheet-num"><span class="' + rateClass + '">' + esc(rateText) + '</span></td>'
    + '</tr>';
  const body = breakdown.rows.map(row =>
    cellRow(row.label, row.previousText, row.currentText, row.deltaText, row.rateText, row.className)).join('');
  const totals = breakdown.totals || {};
  const foot = cellRow('الإجمالي', totals.previousText, totals.currentText, totals.deltaText, totals.rateText, totals.className);

  const card = (label, previousText, currentText, deltaText, rateText, rateClass, isTotal) =>
    '<li class="comparison-detail-card' + (isTotal ? ' is-total' : '') + '">'
    + '<p class="comparison-detail-card-title">' + esc(label) + '</p>'
    + '<div class="comparison-detail-card-grid">'
    + '<div class="comparison-detail-cell"><span>سابق</span><b>' + previousText + '</b></div>'
    + '<div class="comparison-detail-cell"><span>حالي</span><b>' + currentText + '</b></div>'
    + '<div class="comparison-detail-cell"><span>تغير</span><b>' + deltaText + '</b></div>'
    + '</div>'
    + '<p class="comparison-detail-card-rate">النسبة: <b class="' + rateClass + '">' + esc(rateText) + '</b></p>'
    + '</li>';
  const cards = breakdown.rows.map(row =>
    card(row.label, row.previousText, row.currentText, row.deltaText, row.rateText, row.className, false)).join('')
    + card('الإجمالي', totals.previousText, totals.currentText, totals.deltaText, totals.rateText, totals.className, true);

  const note = (breakdown.rowLabel || 'البند') + ' اللي مفيش في الفترة التانية بياخد «—» مش ٠، والنسبة بتبقى «جديد» أو «اتشال».'
    + (breakdown.hasSmallBase ? ' و* معناها إن أساس النسبة أقل من ١٠٠ ج.م، فالنسبة مضخّمة — بص على فرق المبلغ.' : '');
  const caption = 'سابق: ' + breakdown.previousRange + ' • حالي: ' + breakdown.currentRange;
  const title = 'المقارنة بالتفصيل';

  return '<div class="report-block comparison-detail-block" data-comparison-breakdown="1">'
    + '<div class="report-block-head">'
    + '<h3 class="report-block-title">' + esc(title) + ' <span class="report-block-count">' + compareFormatNumber(breakdown.rows.length) + '</span></h3>'
    + '<button type="button" class="report-block-toggle no-print" data-report-block-toggle aria-expanded="true"'
    + ' aria-label="طي قسم ' + esc(title) + '" title="طي القسم"><i class="fa-solid fa-chevron-up" aria-hidden="true"></i></button>'
    + '</div>'
    + '<div class="report-block-body">'
    + '<div class="sheet-wrap comparison-detail-table"><table class="sheet-table statement-table">'
    + '<thead><tr>' + head + '</tr></thead><tbody>' + body + '</tbody><tfoot>' + foot + '</tfoot></table></div>'
    + '<p class="comparison-detail-caption">' + esc(caption) + '</p>'
    + '<ul class="comparison-detail-cards">' + cards + '</ul>'
    + '<div class="report-note" data-comparison-breakdown-note="1"><p>' + esc(note) + '</p></div>'
    + '</div></div>';
}

// ============================================
// تصدير عالمي (Global Export)
// ============================================
if (typeof window !== 'undefined') {
  window.REPORT_COMPARISON_MODES = REPORT_COMPARISON_MODES;
  window.REPORT_COMPARISON_LABELS = REPORT_COMPARISON_LABELS;
  window.computeDelta = computeDelta;
  window.computeChangeRate = computeChangeRate;
  window.getChangeDirection = getChangeDirection;
  window.formatChangeIndicator = formatChangeIndicator;
  window.getComparisonRange = getComparisonRange;
  window.buildComparisonModel = buildComparisonModel;
  window.buildReportComparisonHtml = buildReportComparisonHtml;
  window.renderComparisonHtml = renderComparisonHtml;
  window.buildComparisonBreakdownModel = buildComparisonBreakdownModel;
  window.renderComparisonBreakdownHtml = renderComparisonBreakdownHtml;
  window.comparisonBreakdownExportRows = comparisonBreakdownExportRows;
}
