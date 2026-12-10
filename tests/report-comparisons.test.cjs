const assert = require('node:assert/strict');
function __readReportsBundle() {
    const fsMod = require('fs');
    const pathMod = require('path');
    return ['js/reports/core/shared.js', 'js/reports.js']
        .map(file => fsMod.readFileSync(pathMod.join(__dirname, '..', file), 'utf8'))
        .join('\n');
}
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';

// بند ٢٧: توسيع مقارنة الفترات لتقارير المصروفات والتدفق النقدي وأداء الشقق.
// التحقق بحساب يدوي على بيانات بشكل حقيقي: الفترة الحالية يناير–فبراير 2024
// مقابل الفترة السابقة نوفمبر–ديسمبر 2023 ونفس الفترة من العام الماضي.
const stateSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');
const reportsSource = __readReportsBundle();
const comparisonSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'reports', 'shared', 'comparison.js'), 'utf8');
const extendedSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'reports', 'extended', 'reports-extended.js'), 'utf8');

function load(selectValues = {}) {
    const selects = {
        expensesReportComparison: { value: 'none' },
        cashFlowComparison: { value: 'none' },
        apartmentsReportComparison: { value: 'none' },
        ...selectValues
    };
    const sandbox = {
        Date,
        console,
        setTimeout: () => {},
        document: {
            getElementById: id => selects[id] || null,
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener: () => {},
            createElement: () => ({ style: {}, classList: { add: () => {} }, setAttribute: () => {}, appendChild: () => {} }),
            body: { classList: { add: () => {}, remove: () => {}, toggle: () => {} } },
            head: { appendChild: () => {} },
            documentElement: { style: { setProperty: () => {} }, setAttribute: () => {}, dir: 'rtl', lang: 'ar' }
        },
        window: {},
        localStorage: { getItem: () => null, setItem: () => {} },
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        HTMLSelectElement: class HTMLSelectElement {},
        requireManager: () => true,
        CASH_ACCOUNTS: {
            main: { label: 'الخزنة الرئيسية' },
            development: { label: 'صندوق التطوير' },
            emergency: { label: 'صندوق الطوارئ' }
        },
        getCashAccountLabel: code => ({
            main: 'الخزنة الرئيسية', development: 'صندوق التطوير', emergency: 'صندوق الطوارئ'
        }[code || 'main']),
        getIncomePurposeLabel: code => ({
            subscription: 'اشتراك شهري', development: 'تطوير', emergency: 'طوارئ', settlement: 'تسوية', other: 'أخرى'
        }[code] || 'أخرى'),
        getIncomePaymentMethodLabel: method => ({ cash: 'نقدًا' }[method] || 'غير محدد'),
        formatApartmentLabel: value => `شقة ${String(value ?? '').trim()}`
    };
    const api = vm.runInNewContext(
        `${stateSource}\n${reportsSource}\n${comparisonSource}\n${extendedSource}\n({
            state,
            getComparisonRange, buildComparisonModel, buildReportComparisonHtml,
            buildExpensesReport, buildExpensesComparisonHtml, buildExpensesComparison, EXPENSES_COMPARISON_METRICS,
            buildComparisonBreakdownModel, renderComparisonBreakdownHtml, comparisonBreakdownExportRows,
            buildPeriodComparisonBreakdown, renderExpensesReportPdfHtml,
            get expensesBreakdown() { return expensesReportComparisonBreakdown; },
            set expensesBreakdown(value) { expensesReportComparisonBreakdown = value; },
            buildCashFlowReport, buildCashFlowComparisonHtml, CASH_FLOW_COMPARISON_METRICS,
            buildApartmentPerformanceReport, buildApartmentsComparisonHtml, APARTMENTS_COMPARISON_METRICS,
            clearReportModelCache
        })`,
        sandbox,
        { filename: 'report-comparisons.js' }
    );
    return { api, selects };
}

function seedBuilding(state) {
    state.buildingName = 'عمارة النور';
    state.managerName = 'المدير';
    state.defaultSubscription = 0;
    state.residents = [
        { id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2023-11-01T00:00:00.000Z' }
    ];
    state.income = [
        { id: 'i1', residentId: 'r1', month: 'نوفمبر 2023', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', date: '2023-11-05' },
        { id: 'i2', residentId: 'r1', month: 'ديسمبر 2023', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', date: '2023-12-05' },
        { id: 'i3', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', date: '2024-01-05' },
        { id: 'i4', residentId: 'r1', month: 'فبراير 2024', amount: 50, purposeCode: 'subscription', paymentMethod: 'cash', date: '2024-02-05' }
    ];
    state.expenses = [
        { id: 'e1', month: 'نوفمبر 2023', title: 'مصعد', amount: 40, category: 'صيانة' },
        { id: 'e2', month: 'نوفمبر 2023', title: 'نظافة', amount: 60, category: 'مرافق' },
        { id: 'e3', month: 'ديسمبر 2023', title: 'كهرباء', amount: 100, category: 'مرافق' },
        { id: 'e4', month: 'يناير 2024', title: 'مياه', amount: 50, category: 'مرافق' },
        { id: 'e5', month: 'فبراير 2024', title: 'حراسة', amount: 25, category: 'تشغيل' },
        { id: 'e6', month: 'فبراير 2024', title: 'زي طليقة', amount: 25, category: 'تشغيل' }
    ];
    state.adjustments = [];
}

test('expenses comparison matches manual calculation for the previous period', () => {
    const { api } = load({ expensesReportComparison: { value: 'previous' } });
    seedBuilding(api.state);
    api.clearReportModelCache();

    const current = api.buildExpensesReport('يناير 2024', 'فبراير 2024');
    // حساب يدوي: الحالية ٥٠+٢٥+٢٥=١٠٠ (٣ حركات، شهران، متوسط ٥٠)
    assert.equal(current.totals.expenseCents, 10000);
    assert.equal(current.totals.count, 3);
    assert.equal(current.totals.monthCount, 2);
    assert.equal(current.totals.averageCents, 5000);

    const previous = api.buildExpensesReport('نوفمبر 2023', 'ديسمبر 2023');
    // السابقة ٤٠+٦٠+١٠٠=٢٠٠ (٣ حركات، شهران، متوسط ١٠٠)
    assert.equal(previous.totals.expenseCents, 20000);
    assert.equal(previous.totals.averageCents, 10000);

    const model = api.buildComparisonModel(current, previous, api.EXPENSES_COMPARISON_METRICS);
    const total = model.rows.find(row => row.key === 'expenseCents');
    // التغير: ١٠٠ - ٢٠٠ = -١٠٠ أي ‎-٥٠٪‎، والانخفاض في المصروفات تحسن (أخضر).
    assert.equal(total.delta, -10000);
    assert.equal(total.rate, -50);
    assert.equal(total.direction, 'down');
    assert.equal(total.className, 'report-change-positive');
    const count = model.rows.find(row => row.key === 'count');
    assert.equal(count.delta, 0);
    assert.equal(count.direction, 'flat');
    assert.equal(count.className, 'report-change-neutral');

    const html = api.buildExpensesComparisonHtml(current, '', '');
    assert.ok(html.includes('مقارنة الفترات'));
    assert.ok(html.includes('نوفمبر 2023 – ديسمبر 2023'));
    assert.ok(html.includes('إجمالي المصروفات'));
});

test('cashflow comparison matches manual calculation for the previous period', () => {
    const { api } = load({ cashFlowComparison: { value: 'previous' } });
    seedBuilding(api.state);
    api.clearReportModelCache();

    const current = api.buildCashFlowReport('يناير 2024', 'فبراير 2024');
    // حساب يدوي: تحصيل ١٠٠+٥٠=١٥٠، مصروفات ١٠٠، صافي ٥٠، حركات ٥
    assert.equal(current.totals.incomeCents, 15000);
    assert.equal(current.totals.expenseCents, 10000);
    assert.equal(current.totals.netCents, 5000);
    assert.equal(current.totals.count, 5);

    const previous = api.buildCashFlowReport('نوفمبر 2023', 'ديسمبر 2023');
    // السابقة: تحصيل ٢٠٠، مصروفات ٢٠٠، صافي ٠، حركات ٥
    assert.equal(previous.totals.incomeCents, 20000);
    assert.equal(previous.totals.expenseCents, 20000);
    assert.equal(previous.totals.netCents, 0);

    const model = api.buildComparisonModel(current, previous, api.CASH_FLOW_COMPARISON_METRICS);
    const income = model.rows.find(row => row.key === 'incomeCents');
    // التحصيل نزل من ٢٠٠ إلى ١٥٠: ‎-٢٥٪‎ تراجع (أحمر).
    assert.equal(income.delta, -5000);
    assert.equal(income.rate, -25);
    assert.equal(income.className, 'report-change-negative');
    const net = model.rows.find(row => row.key === 'netCents');
    // الصافي من صفر إلى ٥٠: previous=0 يعطي معدل ١٠٠٪ تحسن.
    assert.equal(net.delta, 5000);
    assert.equal(net.rate, 100);
    assert.equal(net.className, 'report-change-positive');
    const expense = model.rows.find(row => row.key === 'expenseCents');
    assert.equal(expense.delta, -10000);
    assert.equal(expense.className, 'report-change-positive');

    const html = api.buildCashFlowComparisonHtml(current);
    assert.ok(html.includes('مقارنة الفترات'));
    assert.ok(html.includes('الصافي'));
});

test('apartments comparison matches manual calculation for the previous period', () => {
    const { api } = load({ apartmentsReportComparison: { value: 'previous' } });
    seedBuilding(api.state);
    api.clearReportModelCache();

    const current = api.buildApartmentPerformanceReport('يناير 2024', 'فبراير 2024');
    // حساب يدوي: مستحق ٢٠٠، محصّل ١٥٠، متبقٍ ٥٠
    assert.equal(current.totals.dueCents, 20000);
    assert.equal(current.totals.paidCents, 15000);
    assert.equal(current.totals.remainingCents, 5000);

    const previous = api.buildApartmentPerformanceReport('نوفمبر 2023', 'ديسمبر 2023');
    // السابقة: مستحق ٢٠٠، محصّل ٢٠٠، متبقٍ صفر
    assert.equal(previous.totals.dueCents, 20000);
    assert.equal(previous.totals.paidCents, 20000);
    assert.equal(previous.totals.remainingCents, 0);

    const model = api.buildComparisonModel(current, previous, api.APARTMENTS_COMPARISON_METRICS);
    const remaining = model.rows.find(row => row.key === 'remainingCents');
    // المتبقي من صفر إلى ٥٠: سابق صفر يعطي معدل ١٠٠٪، والارتفاع في المتبقي تراجع (أحمر).
    assert.equal(remaining.delta, 5000);
    assert.equal(remaining.rate, 100);
    assert.equal(remaining.className, 'report-change-negative');

    const html = api.buildApartmentsComparisonHtml(current);
    assert.ok(html.includes('مقارنة الفترات'));
    assert.ok(html.includes('المتبقٍ'));
});

test('previous-year mode compares with the same months last year', () => {
    const { api } = load({ expensesReportComparison: { value: 'previous_year' } });
    seedBuilding(api.state);
    api.clearReportModelCache();

    const range = api.getComparisonRange('يناير 2024', 'فبراير 2024', 'previous_year');
    assert.equal(range.fromMonth, 'يناير 2023');
    assert.equal(range.toMonth, 'فبراير 2023');

    // لا بيانات في 2023: المقارنة كلها تتحول لسطر واحد بدل أصفار (بلوك الإجماليات وبلوك التفصيل مع بعض).
    const current = api.buildExpensesReport('يناير 2024', 'فبراير 2024');
    const html = api.buildExpensesComparisonHtml(current, '', '');
    assert.ok(html.includes('مفيش بيانات لـيناير 2023 – فبراير 2023 — مفيش مقارنة.'));
    assert.ok(!html.includes('مقارنة الفترات'));
    assert.ok(!html.includes('المقارنة بالتفصيل'));
    assert.ok(html.includes('data-period-comparison-empty'));
});

test('comparison stays empty when mode is none or range cannot be built', () => {
    const { api } = load();
    seedBuilding(api.state);
    api.clearReportModelCache();

    const current = api.buildExpensesReport('يناير 2024', 'فبراير 2024');
    assert.equal(api.buildExpensesComparisonHtml(current, '', ''), '');

    const cash = api.buildCashFlowReport('يناير 2024', 'فبراير 2024');
    assert.equal(api.buildCashFlowComparisonHtml(cash), '');

    const apartments = api.buildApartmentPerformanceReport('يناير 2024', 'فبراير 2024');
    assert.equal(api.buildApartmentsComparisonHtml(apartments), '');
});

test('custom metrics render counts as numbers, not money', () => {
    const { api } = load();
    seedBuilding(api.state);
    api.clearReportModelCache();

    const current = api.buildExpensesReport('يناير 2024', 'فبراير 2024');
    const previous = api.buildExpensesReport('نوفمبر 2023', 'ديسمبر 2023');
    const model = api.buildComparisonModel(current, previous, [
        { key: 'count', label: 'عدد الحركات', lowerIsBetter: false },
        { key: 'monthCount', label: 'شهور بها مصروفات', lowerIsBetter: false }
    ]);
    assert.equal(model.rows.length, 2);
    model.rows.forEach(row => {
        // أعداد بلا كسور عشرية ولا عملة
        assert.ok(!row.currentText.includes('.'));
        assert.ok(!row.previousText.includes('.'));
    });
});

// بند المقارنة بالتفصيل: صف لكل تصنيف مع الإجمالي، والحقل الغايب «—» مش صفر.
test('breakdown rows tie to the totals block and never print zero for an absent category', () => {
    const { api } = load({ expensesReportComparison: { value: 'previous' } });
    seedBuilding(api.state);
    api.clearReportModelCache();

    const current = api.buildExpensesReport('يناير 2024', 'فبراير 2024');
    const previous = api.buildExpensesReport('نوفمبر 2023', 'ديسمبر 2023');
    const comparison = api.buildExpensesComparison(current, '', '');
    const breakdown = comparison.breakdown;
    assert.ok(breakdown, 'المقارنة بالتفصيل لازم تتبني لما الفترة السابقة فيها بيانات');

    // بلوك الإجماليات فوقه: صف «المصروف».
    const totalsMetric = api.buildComparisonModel(current, previous, api.EXPENSES_COMPARISON_METRICS)
        .rows.find(row => row.key === 'expenseCents');
    assert.equal(breakdown.totals.currentCents, totalsMetric.current);
    assert.equal(breakdown.totals.previousCents, totalsMetric.previous);
    assert.equal(breakdown.totals.rate, totalsMetric.rate);

    // الإجمالي = مجموع الصفوف (الغايب في فترة بيحسب صفر في الجمع بس، مش في العرض).
    const sumCurrent = breakdown.rows.reduce((sum, row) => sum + (row.currentCents === null ? 0 : row.currentCents), 0);
    const sumPrevious = breakdown.rows.reduce((sum, row) => sum + (row.previousCents === null ? 0 : row.previousCents), 0);
    assert.equal(sumCurrent, breakdown.totals.currentCents);
    assert.equal(sumPrevious, breakdown.totals.previousCents);
    assert.equal(breakdown.totals.currentCents, 10000);
    assert.equal(breakdown.totals.previousCents, 20000);
    assert.equal(breakdown.totals.rate, -50);

    const byLabel = new Map(breakdown.rows.map(row => [row.label, row]));
    const utilities = byLabel.get('مرافق');
    assert.equal(utilities.currentCents, 5000);
    assert.equal(utilities.previousCents, 16000);
    assert.equal(utilities.deltaCents, -11000);
    assert.equal(utilities.rate, -69);
    // المصروفات: الانخفاض تحسن.
    assert.equal(utilities.className, 'report-change-positive');

    const added = byLabel.get('تشغيل');
    assert.equal(added.status, 'new');
    assert.equal(added.previousCents, null);
    assert.equal(added.previousText, '—');
    assert.equal(added.rateText, 'جديد');
    assert.ok(!added.previousText.includes('٠'));

    const removed = byLabel.get('صيانة');
    assert.equal(removed.status, 'removed');
    assert.equal(removed.currentCents, null);
    assert.equal(removed.currentText, '—');
    assert.equal(removed.rateText, 'اتشال');
    assert.ok(!removed.currentText.includes('٠'));

    assert.ok(comparison.html.includes('المقارنة بالتفصيل'));
    assert.ok(comparison.html.includes('جديد'));
    assert.ok(comparison.html.includes('اتشال'));
});

test('small base keeps the real percentage and adds the warning mark', () => {
    const { api } = load({ expensesReportComparison: { value: 'previous' } });
    seedBuilding(api.state);
    api.state.expenses = [
        { id: 'x1', month: 'نوفمبر 2023', title: 'لمبة', amount: 50, category: 'كهرباء' },
        { id: 'x2', month: 'يناير 2024', title: 'صيانة أسانسير', amount: 500, category: 'كهرباء' }
    ];
    api.clearReportModelCache();

    const current = api.buildExpensesReport('يناير 2024', 'يناير 2024');
    const previous = api.buildExpensesReport('نوفمبر 2023', 'نوفمبر 2023');
    const breakdown = api.buildComparisonBreakdownModel(
        { rows: current.categories, totalCents: current.totals.expenseCents },
        { rows: previous.categories, totalCents: previous.totals.expenseCents },
        { rowLabel: 'التصنيف', previousRange: 'نوفمبر 2023', currentRange: 'يناير 2024', lowerIsBetter: true }
    );
    const row = breakdown.rows[0];
    // ٥٠ ← ٥٠٠ = ‎+٩٠٠٪ على أساس صغير: النسبة تظهر كما هي مع علامة تحذير.
    assert.equal(row.rate, 900);
    assert.equal(row.smallBase, true);
    assert.ok(row.rateText.endsWith('%*'), 'النجمة ملتصقة بالنسبة مش سايبة مسافة');
    assert.equal(breakdown.hasSmallBase, true);
    const html = api.renderComparisonBreakdownHtml(breakdown);
    assert.ok(html.includes('أقل من ١٠٠ ج.م'));
});

test('breakdown hides when the comparison period has no expenses', () => {
    const { api } = load({ expensesReportComparison: { value: 'previous' } });
    seedBuilding(api.state);
    api.state.expenses = [
        { id: 'y1', month: 'يناير 2024', title: 'مياه', amount: 50, category: 'مرافق' }
    ];
    api.clearReportModelCache();

    const current = api.buildExpensesReport('يناير 2024', 'يناير 2024');
    const comparison = api.buildExpensesComparison(current, '', '');
    assert.equal(comparison.breakdown, null);
    assert.ok(!comparison.html.includes('المقارنة بالتفصيل'));
    assert.ok(!comparison.html.includes('مقارنة الفترات'));
    assert.ok(comparison.html.includes('مفيش بيانات لـديسمبر 2023 – ديسمبر 2023 — مفيش مقارنة.'));
});

test('export rows carry the same numbers as the screen block', () => {
    const { api } = load({ expensesReportComparison: { value: 'previous' } });
    seedBuilding(api.state);
    api.clearReportModelCache();

    const current = api.buildExpensesReport('يناير 2024', 'فبراير 2024');
    const breakdown = api.buildExpensesComparison(current, '', '').breakdown;
    const rows = api.comparisonBreakdownExportRows(breakdown);

    assert.equal(rows[0].length, 5);
    assert.equal(rows[0][0], 'التصنيف');
    assert.equal(rows[0][1], breakdown.previousRange);
    assert.equal(rows[0][2], breakdown.currentRange);
    assert.equal(rows[0][3], 'التغير');
    assert.equal(rows[0][4], 'النسبة %');
    const body = rows.slice(1, 1 + breakdown.rows.length);
    const totalRow = rows[1 + breakdown.rows.length];
    assert.equal(totalRow[0], 'الإجمالي');
    assert.equal(totalRow[1], 200);
    assert.equal(totalRow[2], 100);
    assert.equal(totalRow[3], -100);
    assert.equal(totalRow[4], -50);
    // كل صف في التصدير بيطابق صف الشاشة، والغايب «—».
    breakdown.rows.forEach((row, index) => {
        const exported = body[index];
        assert.equal(exported[0], row.label);
        assert.equal(exported[1], row.previousCents === null ? '—' : row.previousCents / 100);
        assert.equal(exported[2], row.currentCents === null ? '—' : row.currentCents / 100);
        assert.equal(exported[4], row.status === 'new' ? 'جديد' : row.status === 'removed' ? 'اتشال' : row.rate);
    });
    const sum = body.reduce((acc, row) => acc + (typeof row[2] === 'number' ? row[2] : 0), 0);
    assert.equal(sum, totalRow[2]);
});

test('the PDF carries the same breakdown block as the screen', () => {
    const { api } = load({ expensesReportComparison: { value: 'previous' } });
    seedBuilding(api.state);
    api.clearReportModelCache();

    const current = api.buildExpensesReport('يناير 2024', 'فبراير 2024');
    api.expensesBreakdown = api.buildExpensesComparison(current, '', '').breakdown;
    const pdf = api.renderExpensesReportPdfHtml(current);
    api.expensesBreakdown = null;

    assert.ok(pdf.includes('المقارنة بالتفصيل'));
    assert.ok(pdf.includes('جديد'));
    assert.ok(pdf.includes('اتشال'));
    // نفس الأرقام: ٢٠٠.٠٠ سابق و١٠٠.٠٠ حالي بصيغة الأرقام اللاتينية في PDF.
    const section = pdf.slice(pdf.indexOf('المقارنة بالتفصيل'));
    assert.ok(/(200|٢٠٠)/.test(section), 'total previous 200 must appear');
    assert.ok(/(100|١٠٠)/.test(section), 'total current 100 must appear');
});

test('period report breakdown ties its total to total income', () => {
    const { api } = load();
    const currentReport = {
        rangeLabel: 'يناير 2024 – فبراير 2024',
        purposes: [{ label: 'اشتراك شهري', count: 2, cents: 15000 }, { label: 'تطوير', count: 1, cents: 5000 }],
        totals: { totalIncomeCents: 20000 }
    };
    const previousReport = {
        rangeLabel: 'نوفمبر 2023 – ديسمبر 2023',
        purposes: [{ label: 'اشتراك شهري', count: 2, cents: 20000 }],
        totals: { totalIncomeCents: 20000 }
    };
    const breakdown = api.buildPeriodComparisonBreakdown(currentReport, previousReport, null);
    assert.equal(breakdown.totals.currentCents, currentReport.totals.totalIncomeCents);
    assert.equal(breakdown.totals.previousCents, previousReport.totals.totalIncomeCents);
    const development = breakdown.rows.find(row => row.label === 'تطوير');
    assert.equal(development.status, 'new');
    assert.equal(development.rateText, 'جديد');
    const subscription = breakdown.rows.find(row => row.label === 'اشتراك شهري');
    assert.equal(subscription.deltaCents, -5000);
    assert.equal(subscription.rate, -25);
    assert.equal(subscription.className, 'report-change-negative');
    assert.equal(development.className, 'report-change-neutral');
});

test('exports stay wired to the breakdown block', () => {
    assert.ok(reportsSource.includes('comparisonBreakdownExportRows(expensesReportComparisonBreakdown)'));
    assert.ok(reportsSource.includes('comparisonBreakdownExportRows(periodReportComparisonBreakdown)'));
    assert.ok(reportsSource.includes('appendComparisonBreakdownRows(details, expensesReportComparisonBreakdown)'));
    assert.ok(reportsSource.includes('appendComparisonBreakdownRows(details, periodReportComparisonBreakdown)'));
    assert.ok(reportsSource.includes('comparisonBreakdownPdfSection(expensesReportComparisonBreakdown)'));
    assert.ok(reportsSource.includes('comparisonBreakdownPdfSection(periodReportComparisonBreakdown)'));
});
