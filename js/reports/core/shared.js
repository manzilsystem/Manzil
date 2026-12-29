// الرموز المشتركة من js/reports.js اللي الكود بيحتاجها وقت الإقلاع.
// اتفصلت هنا عشان js/reports.js يتحمّل عند الطلب بدل ما يكون على مسار الإقلاع.
// حد اسم القالب، وبيستخدمه js/reports.js كمان من غير ما يعرّفه تاني.
const REPORT_TEMPLATE_NAME_MAX = 40;
var resolveManagerName = typeof managerDisplayName === 'function'
    ? managerDisplayName
    : (fallback = '—') => String((typeof state !== 'undefined' && state && state.managerName) || '').trim() || fallback;

let landlordReportMonth = '';
let landlordReportSignature = '';
let landlordReportPurposeFilter = '';
let landlordReportCashAccountFilter = '';
let landlordReportPaymentMethodFilter = '';
let landlordReportResidentFilter = '';

const REPORT_TABS = ['landlord', 'period', 'cashflow', 'collections', 'expenses', 'adjustments', 'statement', 'apartments', 'monthlyClose', 'arrears', 'audit', 'operatingProfit'];
const REPORT_PANEL_IDS = {
    landlord: 'landlordReportPrint',
    period: 'periodReportCard',
    cashflow: 'cashFlowPanel',
    collections: 'collectionsPanel',
    expenses: 'expensesReportCard',
    adjustments: 'adjustmentsReportCard',
    statement: 'residentStatementCard',
    apartments: 'apartmentsPanel',
    monthlyClose: 'monthlyClosePanel',
    arrears: 'arrearsPanel',
    audit: 'auditLogPanel',
    operatingProfit: 'operatingProfitPanel'
};
const REPORT_OUTPUT_BUTTON_IDS = {
    landlord: 'reportPrintBtn',
    period: 'periodReportPrintBtn',
    cashflow: 'cashFlowPrintBtn',
    collections: 'collectionsPrintBtn',
    expenses: 'expensesReportPrintBtn',
    adjustments: 'adjustmentsReportPrintBtn',
    statement: 'statementPrintBtn',
    apartments: 'apartmentsPrintBtn',
    monthlyClose: 'monthlyClosePdfButton',
    operatingProfit: 'operatingProfitPdfBtn'
};

const REPORT_TONE_CLASSES = ['report-tone-indigo', 'report-tone-emerald', 'report-tone-amber', 'report-tone-rose', 'report-tone-sky'];

// تخزين مؤقت لنماذج التقارير (محلي، لتجنب تكرار依赖 على performance.js الذي قد يسبب تكراراً لا نهائياً)
const REPORT_MODEL_CACHE_LOCAL = new Map();

function getReportCacheScope() {
  // نطاق التخزين المؤقت: المبنى والدور والمالك، حتى لا يظهر تقرير جلسة أخرى بنفس الفلاتر.
  const building = typeof activeBuildingId !== 'undefined' ? activeBuildingId : '';
  const role = typeof currentUserRole !== 'undefined' ? currentUserRole : '';
  const resident = typeof currentResidentId !== 'undefined' ? currentResidentId : '';
  return `${building || ''}|${role || ''}|${resident || ''}|`;
}

function getCachedReportModel(rawCacheKey, builder, invalidateChecker) {
  const cacheKey = getReportCacheScope() + rawCacheKey;
  const cached = REPORT_MODEL_CACHE_LOCAL.get(cacheKey);
  if (cached && (!invalidateChecker || invalidateChecker(cached))) {
    return cached.model;
  }
  const model = builder();
  if (model) {
    REPORT_MODEL_CACHE_LOCAL.set(cacheKey, { model, timestamp: Date.now() });
    if (REPORT_MODEL_CACHE_LOCAL.size > 100) {
      const firstKey = REPORT_MODEL_CACHE_LOCAL.keys().next().value;
      REPORT_MODEL_CACHE_LOCAL.delete(firstKey);
    }
  }
  return model;
}

function clearReportModelCache() {
  REPORT_MODEL_CACHE_LOCAL.clear();
}

const REPORT_PURPOSE_FILTER_IDS = ['landlordReportPurpose', 'periodReportPurpose', 'statementPurpose', 'collectionsPurpose'];
const REPORT_CASH_ACCOUNT_FILTER_IDS = ['landlordReportCashAccount', 'periodReportCashAccount', 'expensesReportCashAccount', 'collectionsCashAccount'];
const REPORT_RESIDENT_FILTER_IDS = ['landlordReportResident', 'periodReportResident', 'adjustmentsReportResident', 'collectionsResident'];
const REPORT_PAYMENT_METHOD_FILTER_IDS = ['landlordReportPaymentMethod', 'collectionsPaymentMethod'];

// Which side of the cash line every report is on. tests/report-basis-guard.test.cjs fails when a report tab is
// missing here, so a new report must be classified before it ships.
//   cash      : income and expense totals must equal the master cash report for the same period (no filters).
//   cash-date : cash too, but bucketed by the real paid/spent date, so it can differ from the master (basis on its face).
//   non-cash  : measures something else (dues, arrears, rates, projection); `reason` says why it is not compared.
// أساس كل تقرير من docs/report-definitions.md. الـid في `basis` لازم يكون موجود في الجدول رقم ٣ في الملف ده،
// وtests/report-definitions.test.cjs بيفشل لو تقرير مالوش أساس أو أساس مش متعرّف في الوثيقة.
const REPORT_BASIS_IDS = Object.freeze({
    CASH_DUE_MONTH: 'cash-due-month',
    CASH_PAID_DATE: 'cash-paid-date',
    ACCRUAL_DUES: 'accrual-dues',
    RATIO: 'ratio',
    PROJECTION: 'projection',
    LOG: 'log',
    ACCRUAL_CASH_MIX: 'accrual-cash-mix'
});

const REPORT_BASIS_LABELS = Object.freeze({
    'cash-due-month': 'نقدي بشهر الاستحقاق',
    'cash-paid-date': 'نقدي بتاريخ الدفع',
    'accrual-dues': 'استحقاق ومديونية',
    ratio: 'نسب وسرعة سداد',
    projection: 'توقع',
    log: 'سجل غير مالي',
    'accrual-cash-mix': 'استحقاق إيراد مقابل مصروف مسجّل'
});

const REPORT_BASIS = Object.freeze({
    landlord: { kind: 'cash', basis: 'cash-due-month', note: 'محسوب على الشهر المسجّل عليه مش تاريخ الدفع أو الصرف، زي تقرير الخزنة الرئيسي' },
    period: { kind: 'cash', basis: 'cash-due-month', note: 'محسوب على الشهر المسجّل عليه مش تاريخ الدفع أو الصرف، زي تقرير الخزنة الرئيسي' },
    cashflow: { kind: 'cash', basis: 'cash-due-month', note: 'محسوب على الشهر المسجّل عليه مش تاريخ الدفع أو الصرف، وعمود التاريخ للعرض فقط' },
    collections: { kind: 'cash', basis: 'cash-due-month', note: 'كل حركة دخل الخزنة في الفترة، محسوبة على شهر الاستحقاق المكتوب على الحركة مش يوم الدفع، زي تقرير الخزنة الرئيسي' },
    expenses: { kind: 'cash', basis: 'cash-due-month', note: 'محسوب على الشهر المسجّل عليه مش تاريخ الدفع أو الصرف، زي تقرير الخزنة الرئيسي' },
    expenseVariance: { kind: 'cash', basis: 'cash-due-month', note: 'محسوب على الشهر المسجّل عليه مش تاريخ الدفع أو الصرف، والمقارنة شهرية: متوسط الشهر في الفترة مقابل متوسط الشهر في نافذة المقارنة' },
    paymentMethods: { kind: 'cash', basis: 'cash-due-month', note: 'محسوب على الشهر المسجّل عليه مش تاريخ الدفع أو الصرف، زي تقرير الخزنة الرئيسي' },
    monthlyClose: { kind: 'cash-date', basis: 'cash-paid-date', note: 'يحسب بتاريخ الدفع والصرف الفعلي بتوقيت القاهرة، مش بشهر الاستحقاق — نفس أساس حركة الصناديق في شاشة الخزنة' },
    annualSummary: { kind: 'non-cash', basis: 'accrual-dues', reason: 'dues against subscriptions paid (includes carried prior balance), not total cash', note: 'تقرير مستحقات: يقيس المسدّد من الاشتراكات (والرصيد السابق المحتسب في سطر منفصل) مقابل المستحق، ولا يحسب باقي المدفوعات. صافي الخزنة الحقيقي في «تقرير الخزنة الرئيسي»' },
    cashForecast: { kind: 'non-cash', basis: 'projection', reason: 'projection of the main cashbox from averages, not a recorded total', note: 'توقّع للخزنة الرئيسية فقط، مبني على متوسط تحصيل الاشتراكات ومصروفات الخزنة الرئيسية، مش أرقام فعلية' },
    collectionCurve: { kind: 'non-cash', basis: 'ratio', reason: 'speed of paying subscription dues, not totals', note: 'يقيس سرعة سداد الاشتراكات المستحقة، مش إجمالي الخزنة' },
    apartments: { kind: 'non-cash', basis: 'accrual-dues', reason: 'dues and paid subscriptions per apartment', note: 'يقيس المستحق والمسدّد من الاشتراكات لكل شقة، مش إجمالي الخزنة' },
    arrears: { kind: 'non-cash', basis: 'accrual-dues', reason: 'unpaid subscription dues', note: 'يقيس المتأخرات من الاشتراكات المستحقة، مش النقدية' },
    paymentBehavior: { kind: 'non-cash', basis: 'ratio', reason: 'how on time one apartment pays', note: 'يقيس التزام الشقة بمواعيد السداد، مش إجمالي الخزنة' },
    adjustments: { kind: 'non-cash', basis: 'accrual-dues', reason: 'waivers and discounts move no cash', note: 'يقيس الإعفاءات والتخفيضات، وهي لا تحرّك نقدية ولا تدخل في الخزنة' },
    ownerStatements: { kind: 'non-cash', basis: 'accrual-dues', reason: 'every owner statement in one report: dues and owner-linked movements, expenses are not tied to an owner', note: 'كشف حساب لكل مالك: المستحق وما دفعه بأي غرض. المصروفات والتحويلات مش داخلة لأنها مش مربوطة بمالك، وصافي الخزنة في «تقرير الخزنة الرئيسي».' },
    statement: { kind: 'non-cash', basis: 'accrual-dues', reason: 'one resident dues and payments', note: 'كشف حساب واحد: مستحقاته ومدفوعاته، مش إجمالي الخزنة' },
    audit: { kind: 'non-cash', basis: 'log', reason: 'activity log, not a financial report', note: 'سجل تدقيق وحركات إدارية، مفيش فيه أي مبالغ خزنة' },
    operatingProfit: {
        kind: 'non-cash',
        basis: 'accrual-cash-mix',
        reason: 'accrual revenue against the expense recorded on its own month, not a cash total',
        note: 'إيراد الاستحقاق (حق الشقق) ناقص المصروف المسجّل على شهره، مش يوم الصرف. الصافي النقدي للفترة مكتوب في سطر مطابقة منفصل مع مكوّنات الفرق'
    }
});

function reportBasisNote(key) {
    const entry = REPORT_BASIS[key];
    return entry ? entry.note : '';
}

function reportBasisId(key) {
    const entry = REPORT_BASIS[key];
    return entry ? String(entry.basis || '') : '';
}

function reportBasisLabel(key) {
    const id = reportBasisId(key);
    return id ? (REPORT_BASIS_LABELS[id] || id) : '';
}

// سطر الأساس اللي بيتطبع على وش التقرير: الاسم من الوثيقة + نص التعريف من REPORT_BASIS.
function reportBasisLine(key) {
    const label = reportBasisLabel(key);
    const note = reportBasisNote(key);
    if (!label) return '';
    return 'الأساس: ' + label + (note ? ' — ' + note : '');
}

function reportPurposeLabel(purposeCode) {
    return typeof getIncomePurposeLabel === 'function' ? getIncomePurposeLabel(purposeCode) : 'اشتراك شهري';
}

function normalizeReportPurposeFilter(value) {
    const purpose = String(value || '').trim();
    if (!purpose || typeof INCOME_PURPOSE_FORM_CODES === 'undefined') return '';
    return INCOME_PURPOSE_FORM_CODES.includes(purpose) ? purpose : '';
}

function getReportPurposeFilter(id) {
    if (typeof document === 'undefined') return '';
    const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
    return normalizeReportPurposeFilter(select?.value || '');
}

function reportPaymentMatchesPurpose(payment, purposeFilter) {
    if (!purposeFilter) return true;
    const purpose = typeof getIncomePurposeFormCode === 'function'
        ? getIncomePurposeFormCode(payment?.purposeCode)
        : (String(payment?.purposeCode || '').trim() || 'subscription');
    return purpose === purposeFilter;
}

function filterReportIncome(income, purposeFilter, cashAccountFilter = '', paymentMethodFilter = '', residentFilter = '') {
    if (!purposeFilter && !cashAccountFilter && !paymentMethodFilter && !residentFilter) return income;
    return income.filter(payment =>
        reportPaymentMatchesPurpose(payment, purposeFilter) &&
        reportCashAccountMatches(payment, cashAccountFilter) &&
        reportPaymentMatchesMethod(payment, paymentMethodFilter) &&
        reportPaymentMatchesResident(payment, residentFilter));
}

function filterReportExpenses(expenses, cashAccountFilter = '') {
    if (!cashAccountFilter) return expenses;
    return expenses.filter(expense => reportCashAccountMatches(expense, cashAccountFilter));
}

function reportShowsSubscriptionDues(purposeFilter) {
    return !purposeFilter || purposeFilter === 'subscription';
}

function reportPurposeFilterLabel(purposeFilter) {
    return purposeFilter ? reportPurposeLabel(purposeFilter) : 'كل الأغراض';
}

function populateReportPurposeFilters() {
    if (typeof INCOME_PURPOSE_FORM_CODES === 'undefined') return;
    const options = INCOME_PURPOSE_FORM_CODES
        .map(value => `<option value="${esc(value)}">${esc(reportPurposeLabel(value))}</option>`)
        .join('');
    REPORT_PURPOSE_FILTER_IDS.forEach(id => {
        const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
        if (!select) return;
        const selected = normalizeReportPurposeFilter(select.value || '');
        select.innerHTML = '<option value="">كل الأغراض</option>' + options;
        select.value = selected;
    });
}

function reportCashAccountLabel(code) {
    return typeof getCashAccountLabel === 'function' ? getCashAccountLabel(code || 'main') : 'الخزنة الرئيسية';
}

function normalizeReportCashAccountFilter(value) {
    const code = String(value || '').trim();
    if (!code) return '';
    const accounts = typeof CASH_ACCOUNTS !== 'undefined' ? CASH_ACCOUNTS : null;
    if (accounts) return accounts[code] ? code : '';
    return ['main', 'development', 'emergency'].includes(code) ? code : '';
}

function reportCashAccountFilterLabel(cashAccountFilter) {
    return cashAccountFilter ? reportCashAccountLabel(cashAccountFilter) : 'كل الصناديق';
}

function reportCashAccountMatches(item, cashAccountFilter) {
    if (!cashAccountFilter) return true;
    return (String(item?.cashAccountCode || '').trim() || 'main') === cashAccountFilter;
}

function populateReportCashAccountFilters() {
    const accounts = typeof CASH_ACCOUNTS !== 'undefined' ? CASH_ACCOUNTS : null;
    if (!accounts) return;
    const options = Object.keys(accounts)
        .map(code => `<option value="${esc(code)}">${esc(reportCashAccountLabel(code))}</option>`)
        .join('');
    REPORT_CASH_ACCOUNT_FILTER_IDS.forEach(id => {
        const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
        if (!select) return;
        const selected = normalizeReportCashAccountFilter(select.value || '');
        select.innerHTML = '<option value="">كل الصناديق</option>' + options;
        select.value = selected;
    });
}

function reportPaymentMethodLabel(code) {
    return typeof getIncomePaymentMethodLabel === 'function' ? getIncomePaymentMethodLabel(code) : String(code || '');
}

function normalizeReportPaymentMethodFilter(value) {
    const code = String(value || '').trim();
    if (!code) return '';
    const labels = typeof INCOME_PAYMENT_METHOD_LABELS !== 'undefined' ? INCOME_PAYMENT_METHOD_LABELS : null;
    if (labels) return Object.prototype.hasOwnProperty.call(labels, code) ? code : '';
    return ['cash', 'wallet', 'instapay', 'bank_transfer'].includes(code) ? code : '';
}

function reportPaymentMethodFilterLabel(paymentMethodFilter) {
    return paymentMethodFilter ? reportPaymentMethodLabel(paymentMethodFilter) : 'كل الطرق';
}

function reportPaymentMatchesMethod(payment, paymentMethodFilter) {
    if (!paymentMethodFilter) return true;
    return String(payment?.paymentMethod || '').trim() === paymentMethodFilter;
}

function populateReportPaymentMethodFilters() {
    const labels = typeof INCOME_PAYMENT_METHOD_LABELS !== 'undefined' ? INCOME_PAYMENT_METHOD_LABELS : null;
    if (!labels) return;
    const options = Object.keys(labels)
        .map(code => `<option value="${esc(code)}">${esc(reportPaymentMethodLabel(code))}</option>`)
        .join('');
    REPORT_PAYMENT_METHOD_FILTER_IDS.forEach(id => {
        const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
        if (!select) return;
        const selected = normalizeReportPaymentMethodFilter(select.value || '');
        select.innerHTML = '<option value="">كل الطرق</option>' + options;
        select.value = selected;
    });
}

function getReportResident(residentFilter) {
    const id = String(residentFilter || '').trim();
    if (!id || typeof state === 'undefined') return null;
    return (state.residents || []).find(resident => resident.id === id) || null;
}

function normalizeReportResidentFilter(value) {
    return getReportResident(value) ? String(value).trim() : '';
}

function reportResidentFilterLabel(residentFilter) {
    const resident = getReportResident(residentFilter);
    return resident ? `شقة ${resident.apartmentNumber} · ${resident.name}` : 'كل الشقق';
}

function reportPaymentMatchesResident(payment, residentFilter) {
    if (!residentFilter) return true;
    return String(payment?.residentId || '').trim() === residentFilter;
}

function populateReportResidentFilters() {
    const residents = typeof state !== 'undefined' ? (state.residents || []) : [];
    const options = residents
        .slice()
        .sort((a, b) => String(a.apartmentNumber || '').localeCompare(String(b.apartmentNumber || ''), 'ar', { numeric: true }))
        .map(resident => `<option value="${esc(resident.id)}">شقة ${esc(toArabicDigits(resident.apartmentNumber))} · ${esc(resident.name)}</option>`)
        .join('');
    REPORT_RESIDENT_FILTER_IDS.forEach(id => {
        const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
        if (!select) return;
        const selected = normalizeReportResidentFilter(select.value || '');
        select.innerHTML = '<option value="">كل الشقق</option>' + options;
        select.value = selected;
    });
}

function reportComparisonModeLabel(value) {
    return ({ previous: 'الفترة السابقة', previous_year: 'نفس الفترة من العام الماضي' })[value] || '';
}

const REPORT_FILTER_DESCRIPTORS = {
    landlord: [
        { id: 'reportMonthSelect', label: 'الشهر' },
        { id: 'landlordReportResident', label: 'الشقة', text: reportResidentFilterLabel },
        { id: 'landlordReportPurpose', label: 'غرض التحصيل', text: reportPurposeFilterLabel },
        { id: 'landlordReportCashAccount', label: 'الصندوق', text: reportCashAccountFilterLabel },
        { id: 'landlordReportPaymentMethod', label: 'طريقة الدفع', text: reportPaymentMethodFilterLabel }
    ],
    period: [
        { id: 'periodReportFrom', label: 'من شهر' },
        { id: 'periodReportTo', label: 'إلى شهر' },
        { id: 'periodReportPurpose', label: 'غرض التحصيل', text: reportPurposeFilterLabel },
        { id: 'periodReportCashAccount', label: 'الصندوق', text: reportCashAccountFilterLabel },
        { id: 'periodReportResident', label: 'الشقة', text: reportResidentFilterLabel },
        { id: 'periodReportComparison', label: 'المقارنة', text: reportComparisonModeLabel }
    ],
    cashflow: [
        { id: 'cashFlowFrom', label: 'من شهر' },
        { id: 'cashFlowTo', label: 'إلى شهر' },
        { id: 'cashFlowCashAccount', label: 'الصندوق', text: reportCashAccountFilterLabel },
        { id: 'cashFlowComparison', label: 'المقارنة', text: reportComparisonModeLabel }
    ],
    collections: [
        { id: 'collectionsFrom', label: 'من شهر' },
        { id: 'collectionsTo', label: 'إلى شهر' },
        { id: 'collectionsResident', label: 'الشقة', text: reportResidentFilterLabel },
        { id: 'collectionsPurpose', label: 'غرض التحصيل', text: reportPurposeFilterLabel },
        { id: 'collectionsCashAccount', label: 'الصندوق', text: reportCashAccountFilterLabel },
        { id: 'collectionsPaymentMethod', label: 'طريقة الدفع', text: reportPaymentMethodFilterLabel },
        // الأساس الافتراضي (شهر الاستحقاق) مش فلتر شغال: مالوش شريحة، فشريط الفلاتر مايفتحش لوحده على الموبايل.
        { id: 'collectionsBasis', label: 'الأساس', text: value => value === 'paid-date' ? 'يوم الدفع الفعلي' : '' },
        { id: 'collectionsSearch', label: 'البحث' }
    ],
    expenses: [
        { id: 'expensesReportFrom', label: 'من شهر' },
        { id: 'expensesReportTo', label: 'إلى شهر' },
        { id: 'expensesReportCashAccount', label: 'الصندوق', text: reportCashAccountFilterLabel },
        { id: 'expensesReportCategory', label: 'التصنيف' },
        { id: 'expensesReportSearch', label: 'بحث' },
        { id: 'expensesReportMin', label: 'من مبلغ' },
        { id: 'expensesReportMax', label: 'إلى مبلغ' },
        { id: 'expensesReportComparison', label: 'المقارنة', text: reportComparisonModeLabel }
    ],
    adjustments: [
        { id: 'adjustmentsReportFrom', label: 'من شهر' },
        { id: 'adjustmentsReportTo', label: 'إلى شهر' },
        { id: 'adjustmentsReportResident', label: 'الشقة', text: reportResidentFilterLabel },
        { id: 'adjustmentsReportKind', label: 'النوع', text: value => value === 'waiver' ? 'إعفاء' : value === 'discount' ? 'تخفيض' : '' }
    ],
    statement: [
        { id: 'statementResidentSelect', label: 'المالك', text: reportResidentFilterLabel },
        { id: 'statementPurpose', label: 'غرض التحصيل', text: reportPurposeFilterLabel }
    ],
    apartments: [
        { id: 'apartmentsReportFrom', label: 'من شهر' },
        { id: 'apartmentsReportTo', label: 'إلى شهر' },
        { id: 'apartmentsReportResident', label: 'الشقة', text: reportResidentFilterLabel },
        { id: 'apartmentsReportComparison', label: 'المقارنة', text: reportComparisonModeLabel }
    ],
    monthlyClose: [
        { id: 'monthlyCloseMonthSelect', label: 'شهر الإقفال' }
    ],
    arrears: [
        { id: 'arrearsApartmentFilter', label: 'الشقة', text: reportResidentFilterLabel },
        { id: 'arrearsStatusFilter', label: 'حالة التأخير', text: value => ({ one: 'شهر واحد', two_three: '٢–٣ أشهر', four_plus: '٤ أشهر فأكثر' })[value] || '' },
        { id: 'arrearsFromMonth', label: 'من شهر', text: reportFilterMonthInputLabel },
        { id: 'arrearsToMonth', label: 'إلى شهر', text: reportFilterMonthInputLabel }
    ],
    audit: [
        { id: 'auditLogSearch', label: 'البحث' }
    ]
};

function reportFilterMonthInputLabel(value) {
    const text = String(value || '').trim();
    if (!text) return '';
    return getStatementMonthLabel(/^\d{4}-\d{2}$/.test(text) ? text + '-01' : text) || text;
}

/** تعرض الفلاتر المؤثرة بجانب أدوات التقرير، دون لمس بيانات المحاسبة أو المعاينة. */
function renderReportFilterSummaries() {
    Object.keys(REPORT_FILTER_DESCRIPTORS).forEach(tab => {
        const summary = /** @type {HTMLElement | null} */ (document.querySelector(`[data-report-filter-summary="${tab}"]`));
        if (!summary) return;
        const chips = REPORT_FILTER_DESCRIPTORS[tab].map(descriptor => {
            const control = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (document.getElementById(descriptor.id));
            const raw = String(control?.value || '').trim();
            if (!raw || raw === 'all' || raw === 'none' || raw === 'custom') return '';
            const text = descriptor.text ? String(descriptor.text(raw) || '').trim() : raw;
            if (!text) return '';
            return `<span class="report-filter-chip">${esc(descriptor.label)}: <b>${esc(toArabicDigits(text))}</b></span>`;
        }).filter(Boolean);
        const list = /** @type {HTMLElement | null} */ (summary.querySelector('[data-report-filter-list]'));
        if (list) list.innerHTML = chips.join('');
        summary.hidden = chips.length === 0;
        const toolbar = summary.closest('.report-toolbar') || summary.closest('.report-panel');
        const badge = /** @type {HTMLElement | null} */ (toolbar?.querySelector('[data-report-filters-count]'));
        const folded = REPORT_FILTER_DESCRIPTORS[tab].filter(descriptor => {
            const control = /** @type {HTMLInputElement | HTMLSelectElement | null} */ (document.getElementById(descriptor.id));
            const raw = String(control?.value || '').trim();
            return !!control?.closest('[data-report-fold]') && (descriptor.id.startsWith('arrears') || !/(From|To)$/.test(descriptor.id)) && raw && raw !== 'all' && raw !== 'none' && raw !== 'custom';
        }).length;
        if (badge) {
            badge.textContent = folded ? fmtNum(folded) : '';
            badge.hidden = !folded;
        }
        // فلتر شغال = الشريط بيفتح لوحده، عشان مفيش فلتر بيأثر على الأرقام وهو مقفول.
        if (folded && toolbar) {
            toolbar.classList.add('is-open');
            const toggle = /** @type {HTMLElement | null} */ (toolbar.querySelector('[data-report-filters-toggle]'));
            if (toggle) toggle.setAttribute('aria-expanded', 'true');
        }
    });
    renderReportToolbarCompactLines();
}

/** سطر واحد بيلخّص الفلاتر الحالية في شريط التقرير على الموبايل.
 *  الشريط المطوي بيخفي الخانات، والسطر ده بيقول للمستخدم الفلاتر الشغالة
 *  بدل ما تبقى مستخبية وهو بيقرا الأرقام. */
function renderReportToolbarCompactLines() {
    document.querySelectorAll('#tab-reports .report-toolbar').forEach(toolbar => {
        const parts = [];
        toolbar.querySelectorAll('.report-field select, .report-field input').forEach(control => {
            const field = /** @type {HTMLInputElement | HTMLSelectElement} */ (control);
            const raw = String(field.value || '').trim();
            if (!raw || raw === 'all' || raw === 'none' || raw === 'custom') return;
            const select = /** @type {HTMLSelectElement} */ (field);
            const option = select.selectedOptions && select.selectedOptions[0];
            const text = option ? String(option.textContent || '').trim() : raw;
            if (text) parts.push(toArabicDigits(text));
        });
        let line = /** @type {HTMLElement | null} */ (toolbar.querySelector('[data-report-filter-line]'));
        if (!parts.length) { if (line) line.remove(); return; }
        if (!line) {
            line = document.createElement('span');
            line.setAttribute('data-report-filter-line', '');
            line.className = 'report-filter-line';
            toolbar.appendChild(line);
        }
        line.textContent = parts.join(' · ');
    });
}

function getReportView() {
    return document.getElementById('tab-reports')?.dataset.reportView === 'panel' ? 'panel' : 'index';
}

/** ينسخ هوية التقرير من صفّ الفهرس إلى المساحة التي تعرض تفاصيله. */
function copyReportTone(target, item) {
    if (!target || !item) return;
    const computed = typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
        ? window.getComputedStyle(item)
        : null;
    ['--report-tone', '--report-tone-soft', '--report-tone-line'].forEach(name => {
        const value = computed?.getPropertyValue?.(name)?.trim();
        if (value) target.style.setProperty(name, value);
        else target.style.removeProperty(name);
    });
}

function renderReportViewBar(tab) {
    const bar = document.getElementById('reportViewBar');
    const item = /** @type {HTMLElement | null} */ (document.querySelector(`[data-report-nav="${tab}"]`));
    if (!bar || !item) return;
    REPORT_TONE_CLASSES.forEach(tone => bar.classList.remove(tone));
    const tone = REPORT_TONE_CLASSES.find(name => item.classList.contains(name));
    if (tone) bar.classList.add(tone);
    // The per-report identity lives on the index row as custom properties, so the
    // full-page bar and the open panel copy that palette instead of drifting to a shared tone.
    copyReportTone(bar, item);
    const panel = document.getElementById(REPORT_PANEL_IDS[tab]);
    if (panel) copyReportTone(panel, item);
    document.getElementById('reportViewTitle').textContent = item.querySelector('.report-index-copy b')?.textContent || '';
    document.getElementById('reportViewMeta').textContent = item.querySelector('.report-index-copy small')?.textContent || '';
    renderReportViewStatus();
}

function closeReportPanel({ focusCard = true } = {}) {
    REPORT_TABS.forEach(name => {
        const panel = document.getElementById(REPORT_PANEL_IDS[name]);
        if (panel) panel.classList.add('hidden');
    });
    /** @type {HTMLElement | null} */
    let opened = null;
    document.querySelectorAll('[data-report-nav]').forEach((item) => {
        if (item.classList.contains('is-active')) opened = /** @type {HTMLElement} */ (item);
        item.classList.remove('is-active');
        item.removeAttribute('aria-current');
    });
    document.getElementById('tab-reports')?.setAttribute('data-report-view', 'index');
    document.querySelectorAll('[data-report-step]').forEach(button => {
        const active = button.getAttribute('data-report-step') === 'filters';
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (focusCard && opened) opened.focus();
}

function showReportIndex() {
    if (getReportView() !== 'panel') return false;
    closeReportPanel();
    return true;
}

function resetReportView() {
    closeReportPanel({ focusCard: false });
}

function switchReportTab(tab) {
    if (!REPORT_PANEL_IDS[tab]) return false;
    REPORT_TABS.forEach(name => {
        const panel = document.getElementById(REPORT_PANEL_IDS[name]);
        if (panel) panel.classList.toggle('hidden', name !== tab);
    });
    document.querySelectorAll('[data-report-nav]').forEach((item) => {
        const active = /** @type {HTMLElement} */ (item).dataset.reportNav === tab;
        item.classList.toggle('is-active', active);
        if (active) item.setAttribute('aria-current', 'page');
        else item.removeAttribute('aria-current');
    });
    syncReportNavStatus();
    syncReportNavTabIndex();
    renderReportViewBar(tab);
    document.getElementById('tab-reports')?.setAttribute('data-report-view', 'panel');
    // طابور بلاغات المالك بيتحمّل مع تقرير المتأخرات: هو المكان اللي إشعار البلاغ بيوصل له.
    if (tab === 'arrears' && typeof refreshOwnerReportsQueue === 'function') refreshOwnerReportsQueue();
    const bar = document.getElementById('reportViewBar');
    if (bar) requestAnimationFrame(() => bar.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    // أزرار التصدير في البانل اللي اتفتح: اللي لسه disabled بياخد سطر السبب.
    if (typeof reportExportEmptyNoteWire === 'function') reportExportEmptyNoteWire();
    return true;
}

function jumpToReportPanel(panelId) {
    const tab = REPORT_TABS.find(name => REPORT_PANEL_IDS[name] === panelId);
    if (!tab) return;
    switchReportTab(tab);
}

function syncReportNavTabIndex() {
    const items = [...document.querySelectorAll('[data-report-nav]')]
        .filter(item => !item.classList.contains('hidden'));
    if (!items.length) return;
    const active = items.find(item => item.classList.contains('is-active'))
        || (document.activeElement?.closest?.('[data-report-nav]'));
    const target = items.includes(active) ? active : items[0];
    items.forEach(item => {
        if (typeof item.setAttribute === 'function') {
            item.setAttribute('tabindex', item === target ? '0' : '-1');
        }
    });
}

function handleReportViewKeydown(event) {
    if (event.key !== 'Escape' || getReportView() !== 'panel') return;
    if (typeof getTopmostOpenModal === 'function' && getTopmostOpenModal()) return;
    if (document.getElementById('tab-reports')?.classList.contains('hidden')) return;
    event.preventDefault();
    showReportIndex();
}

function markReportPreviewStale(previewId, stale) {
    const preview = document.getElementById(previewId);
    if (preview) preview.dataset.stale = stale ? 'true' : 'false';
}

function syncReportNavStatus() {
    Object.keys(REPORT_OUTPUT_BUTTON_IDS).forEach(tab => {
        const item = document.querySelector(`[data-report-nav="${tab}"]`);
        if (!item) return;
        const button = /** @type {HTMLButtonElement} */ (document.getElementById(REPORT_OUTPUT_BUTTON_IDS[tab]));
        const preview = document.querySelector(`#${REPORT_PANEL_IDS[tab]} [id$="Preview"]`);
        const ready = Boolean(button) && !button.disabled;
        item.classList.toggle('is-ready', ready);
        const stale = !ready && /** @type {HTMLElement} */ (preview)?.dataset.stale === 'true';
        item.classList.toggle('is-stale', stale);
        const fresh = item.querySelector('[data-report-freshness]');
        if (fresh) fresh.textContent = ready ? 'معاينة جاهزة' : stale ? 'يحتاج تحديث' : 'لم تُعرض';
    });
    renderReportFilterSummaries();
    renderReportViewStatus();
}

/**
 * الحالة الظاهرة في شريط التقرير المفتوح: نفس بوابة المعاينة التي تتحكم في
 * أزرار الطباعة والتصدير، حتى لا يظن المدير أن التصدير متاح قبل تحديث المعاينة.
 */
function renderReportViewStatus() {
    const status = document.getElementById('reportViewStatus');
    if (!status) return;
    const active = /** @type {HTMLElement | null} */ (document.querySelector('[data-report-nav].is-active'));
    const tab = active?.dataset?.reportNav || '';
    if (!tab || !REPORT_PANEL_IDS[tab]) {
        status.textContent = '';
        status.className = 'report-view-status no-print';
        return;
    }
    const buttonId = REPORT_OUTPUT_BUTTON_IDS[tab];
    const button = buttonId ? /** @type {HTMLButtonElement | null} */ (document.getElementById(buttonId)) : null;
    const preview = document.querySelector(`#${REPORT_PANEL_IDS[tab]} [id$="Preview"]`);
    // البطاقات الحيّة مالهاش خطوة معاينة، فالحالة لازم تقول الحقيقة: التقرير
    // بيتحدّث في مكانه والتصدير شغّال، مش «معاينة جاهزة».
    const isLive = REPORT_LIVE_TABS.includes(tab);
    let message = 'عرض مباشر';
    let state = 'live';
    if (button) {
        if (!button.disabled) {
            message = isLive ? 'التقرير محدّث — التصدير شغّال' : 'المعاينة جاهزة';
            state = 'ready';
        } else if (isLive) {
            message = 'بيحدّث التقرير…';
            state = 'stale';
        } else if (/** @type {HTMLElement | null} */ (preview)?.dataset.stale === 'true') {
            message = 'تغيّرت البيانات — أعد المعاينة';
            state = 'stale';
        } else {
            message = 'معاينة مطلوبة قبل التصدير';
            state = 'idle';
        }
    }
    status.textContent = message;
    status.className = 'report-view-status no-print is-' + state;
}

function hasReportMetricHelpers() {
    if (typeof globalThis === 'undefined') return false;
    return ['getCurrentMonth', 'monthLabelToKey', 'toCents', 'fmtMoney', 'fmtNum', 'calculateCumulativeDebt',
        'getMonthOutstanding', 'isResidentActiveInMonth', 'formatOverdueDuration']
        .every(name => typeof /** @type {any} */ (globalThis)[name] === 'function');
}

/**
 * Apartments whose billing start falls after a month that already carries a subscription payment. The payment
 * stays in the period report and the cashbox but disappears from the annual summary, the apartments report and
 * the resident statement, so the report quality check names the apartments before the manager prints.
 * One pass over the income, so a building with thousands of payments still renders instantly.
 * @returns {{resident: any, paidMonthKey: string, startMonthKey: string}[]}
 */
function getBillingStartAfterPaymentResidents() {
    const residents = Array.isArray(state?.residents) ? state.residents : [];
    const income = Array.isArray(state?.income) ? state.income : [];
    if (!residents.length || !income.length) return [];
    const earliestPaid = new Map();
    income.forEach(payment => {
        if (!payment || !payment.residentId) return;
        if (typeof isSubscriptionIncome === 'function' && !isSubscriptionIncome(payment)) return;
        if (!(Number(payment.amount) > 0)) return;
        const key = monthLabelToKey(payment.month);
        if (!key) return;
        const current = earliestPaid.get(payment.residentId);
        if (!current || key < current) earliestPaid.set(payment.residentId, key);
    });
    if (!earliestPaid.size) return [];
    const found = [];
    residents.forEach(resident => {
        const paidMonthKey = earliestPaid.get(resident.id);
        if (!paidMonthKey) return;
        const startMonthKey = typeof getResidentBillingStartKey === 'function' ? getResidentBillingStartKey(resident) : null;
        if (!startMonthKey || paidMonthKey >= startMonthKey) return;
        found.push({ resident, paidMonthKey, startMonthKey });
    });
    return found.sort((a, b) => a.startMonthKey.localeCompare(b.startMonthKey));
}

function runReportQualityCheck() {
    if (!hasReportMetricHelpers()) return false;
    const note = document.getElementById('reportQualityNote');
    const meter = document.getElementById('reportQualityMeter');
    const residents = Array.isArray(state?.residents) ? state.residents : [];
    const records = [
        ...(Array.isArray(state?.income) ? state.income : []),
        ...(Array.isArray(state?.expenses) ? state.expenses : []),
        ...(Array.isArray(state?.adjustments) ? state.adjustments : [])
    ];
    const issues = [];
    if (records.some(item => !item.month)) issues.push('سجل بلا شهر');
    if (records.some(item => toCents(item.amount) <= 0)) issues.push('مبلغ غير صالح');
    const ids = records.map(item => String(item.id || '')).filter(Boolean);
    if (new Set(ids).size !== ids.length) issues.push('معرّف مكرر');
    // Set بدل البحث في الملاك لكل سجل: البحث ده كان البند الوحيد اللي بيكبر مع (عدد الشقق × عدد الدفعات).
    const residentIds = new Set(residents.map(resident => resident.id));
    if (records.some(item => item.residentId && !residentIds.has(item.residentId))) {
        issues.push('سجل لمالك غير معروف');
    }
    // Payments recorded before the apartment's billing start stay in the period report and the cashbox but
    // vanish from the annual summary, the apartments report and the statement: name them before printing.
    const billingStartGaps = typeof getBillingStartAfterPaymentResidents === 'function'
        ? getBillingStartAfterPaymentResidents()
        : [];
    if (billingStartGaps.length) issues.push('بداية محاسبة بعد دفعة مسجلة');
    const score = Math.max(0, 100 - issues.length * 12);
    // Nothing reviewed yet (data still loading, or an empty building): never claim "all fine".
    const nothingReviewed = records.length === 0;
    const billingStartNote = billingStartGaps.length
        ? ' فيه بداية محاسبة بعد أول دفعة مسجلة في '
          + billingStartGaps.slice(0, 3).map(item => 'شقة ' + (typeof toArabicDigits === 'function' ? toArabicDigits(item.resident.apartmentNumber || '—') : (item.resident.apartmentNumber || '—'))).join('، ')
          + (billingStartGaps.length > 3 ? ' وغيرها' : '')
          + '، والدفعة دي مش بتظهر في ملخص السنة ولا تقرير الشقق ولا كشف الحساب. صحّح بداية المحاسبة من شاشة الشقة، أو عدّل شهر الدفعة.'
        : '';
    if (note) {
        note.textContent = nothingReviewed
            ? 'فحص الدقة: لسه مفيش حركات تتراجع. هيظهر هنا أول ما تتسجل بيانات.'
            : issues.length
            ? 'فحص الدقة: ' + issues.join('، ') + '.' + billingStartNote + ' راجع السجلات قبل الطباعة.'
            : 'فحص الدقة: راجعنا ' + fmtNum(records.length) + ' حركة و' + fmtNum(residents.length) + ' مالك، وكلها سليمة.';
    }
    if (meter) {
        meter.textContent = nothingReviewed ? '—' : fmtNum(score) + '٪';
        meter.classList.toggle('is-warn', issues.length > 0);
    }
    return issues.length === 0;
}

function getLandlordReportData(month, purposeFilter = '', cashAccountFilter = '', paymentMethodFilter = '', residentFilter = '') {
    return {
        income: filterReportIncome(state.income.filter(i => i.month === month), purposeFilter, cashAccountFilter, paymentMethodFilter, residentFilter),
        expenses: filterReportExpenses(state.expenses.filter(e => e.month === month), cashAccountFilter)
    };
}

function buildResidentIndex() {
    return new Map((state.residents || []).map(resident => [resident.id, resident]));
}

function isResidentActiveInMonth(resident, monthKey) {
    if (!resident || !monthKey) return false;
    if (!resident.createdAt && !resident.billingStartMonth) return true;
    const startKey = typeof getResidentBillingStartKey === 'function'
        ? getResidentBillingStartKey(resident)
        : null;
    if (!startKey) return true;
    if (typeof isResidentSuspendedInMonth === 'function' && isResidentSuspendedInMonth(resident, monthKey)) {
        // A suspended month owes nothing, but a payment already recorded on it keeps the month: the money
        // stays bound to the month it paid for instead of disappearing from one report and staying in
        // another. This is the rule getMonthlyBillingTotals already applies (see state.js).
        return typeof getPaidAmountForMonth === 'function' && getPaidAmountForMonth(resident.id, monthKeyToLabel(monthKey)) > 0;
    }
    return startKey <= monthKey;
}

// جداول التقارير كلها تخرج من هنا: رأس ملوّن، شبكة خطوط، صفوف متناوبة،
// وتذييل إجماليات بارز. النصوص تُهرَّب مرة واحدة عند بناء الخلية.
/**
 * Screen display only: Arabic-Indic digits for the text inside a cell's HTML. Tags, attributes and entities are left alone,
 * and raw-digit mode (PDF/print builders that must stay Latin) is honoured by toArabicDigits itself.
 * @param {string} html
 */
function reportCellArabicDigits(html) {
    if (typeof toArabicDigits !== 'function') return html;
    if (typeof rawDigitsDepth !== 'undefined' && rawDigitsDepth > 0) return String(html ?? '');
    return String(html ?? '').replace(/(^|>)([^<>]+)(?=<|$)/g, (_match, edge, text) =>
        edge + text.replace(/&#?[a-zA-Z0-9]+;|[0-9]|%/g, token => token.length > 1 ? token : (token === '%' ? '٪' : toArabicDigits(token))));
}

function renderSheetTable(headers, rows, options = {}) {
    const foot = options.foot || null;
    const caption = options.caption || '';
    const empty = options.empty || 'لا توجد بيانات مطابقة.';
    const numeric = options.numeric || [];
    const labels = Array.isArray(options.labels) ? options.labels : null;
    const attrs = (index, money) => (numeric.includes(index) ? ' class="sheet-num"' + (money ? ' data-cur="1"' : '') : '') +
        (labels && labels[index] ? ' data-label="' + esc(labels[index]) + '"' : '');
    // The unit «ج.م» is wrapped in its own element so a narrow paper size can drop it from the cells and
    // print it once in the column header instead. Only money columns are marked, so a count column never
    // inherits the unit.
    const isMoneyCell = (cell, index) => numeric.includes(index) && String(cell ?? '').indexOf('ج.م') !== -1;
    const moneyCellHtml = (cell, index) => {
        const html = reportCellArabicDigits(cell);
        return isMoneyCell(cell, index) ? html.replace(/([\s\u00a0]*ج\.م)/g, '<span class="cur">$1</span>') : html;
    };
    const moneyColumns = new Set();
    [...rows, ...(foot ? [foot] : [])].forEach(row => row.forEach((cell, index) => {
        if (isMoneyCell(cell, index)) moneyColumns.add(index);
    }));
    const head = headers.map((header, index) => '<th scope="col"' + attrs(index, moneyColumns.has(index)) + '>' + esc(header) + '</th>').join('');
    const body = rows.length
        ? rows.map(row => '<tr>' + row.map((cell, index) => '<td' + attrs(index) + '>' + moneyCellHtml(cell, index) + '</td>').join('') + '</tr>').join('')
        : '<tr><td class="sheet-empty" colspan="' + headers.length + '">' + esc(empty) + '</td></tr>';
    const footHtml = foot
        ? '<tfoot><tr>' + foot.map((cell, index) => '<td' + attrs(index) + '>' + moneyCellHtml(cell, index) + '</td>').join('') + '</tr></tfoot>'
        : '';
    const tableClass = options.tableClass ? ' sheet-table ' + options.tableClass : ' sheet-table';
    return (caption ? '<p class="sheet-caption">' + esc(caption) + '</p>' : '') +
        '<div class="sheet-wrap' + (headers.length >= 5 || options.cards ? ' sheet-cards' : '') + (options.wrapClass ? ' ' + options.wrapClass : '') + '"><table class="' + tableClass.trim() + '"><thead><tr>' + head +
        '</tr></thead><tbody>' + body + '</tbody>' + footHtml + '</table></div>';
}

// A document says when it was printed, not when the cached model behind it was built: the report model
// lives in a cache whose validator always says fresh, so its timestamp can be hours old on a printed sheet.
function reportPrintedAtLabel() {
    return formatDate(new Date().toISOString());
}

function renderSheetBlock(title, headers, rows, options = {}) {
    const label = esc(title);
    const collapsed = Boolean(options.collapsed);
    // سطر الأساس تحت عنوان البلوك: بيقول البلوك محسوب على إيه، على الوش مش في الملاحظات.
    const basis = options.basis ? '<p class="report-block-basis">' + esc(options.basis) + '</p>' : '';
    const heading = '<div class="report-block-head">' +
        '<h3 class="report-block-title">' + label + ' <span class="report-block-count">' +
        fmtNum(rows.length) + '</span></h3>' +
        '<button type="button" class="report-block-toggle no-print" data-report-block-toggle ' +
        'aria-expanded="' + (collapsed ? 'false' : 'true') + '" aria-label="' + (collapsed ? 'إظهار' : 'طي') + ' قسم ' + label + '" title="' + (collapsed ? 'إظهار القسم' : 'طي القسم') + '">' +
        '<i class="fa-solid fa-chevron-up" aria-hidden="true"></i></button></div>';
    return '<div class="report-block' + (collapsed ? ' is-collapsed' : '') + '">' + heading + basis +
        '<div class="report-block-body">' + renderSheetTable(headers, rows, options) + '</div></div>';
}

// كل معاينات التقارير تبدأ بنفس الترويسة: عنوان واحد وسطر وصف واحد فقط.
function renderReportHeader(title, metaLines = [], options = {}) {
    // The basis note (what the report measures) is shown on its own line under the period and filters.
    const basisNotes = new Set(Object.values(REPORT_BASIS).map(entry => entry.note).filter(Boolean));
    const lines = (Array.isArray(metaLines) ? metaLines : [metaLines]).filter(Boolean);
    // سطر الوصف بيفتح ساعات باسم التقرير نفسه، والعنوان فوقه بيقوله خلاص — بنشيل التكرار.
    const titleHead = String(title).split('·')[0].trim();
    const withoutTitle = lines.map(line => {
        const parts = String(line).split('•').map(part => part.trim()).filter(Boolean);
        if (parts.length && titleHead && parts[0].startsWith(titleHead)) {
            parts[0] = parts[0].slice(titleHead.length).trim();
            if (!parts[0]) parts.shift();
        }
        return parts.join(' • ');
    }).filter(Boolean);
    const meta = withoutTitle.filter(line => !basisNotes.has(line)).join(' • ');
    const basisLine = options && options.basisId && typeof reportBasisLine === 'function'
        ? reportBasisLine(options.basisId)
        : '';
    const basis = [basisLine, ...withoutTitle.filter(line => basisNotes.has(line))].filter(Boolean).join(' • ');
    // Clear layout: one plain sentence saying which question the report answers sits right under the title.
    const question = options && options.question ? String(options.question) : '';
    return '<header class="report-preview-header' + (question ? ' report-clear-header' : '') + '"><h3 class="report-preview-title">' + esc(title) + '</h3>' +
        (question ? '<p class="report-question">' + esc(question) + '</p>' : '') +
        (meta ? '<p class="report-preview-meta">' + meta + '</p>' : '') +
        (basis ? '<p class="report-preview-meta report-preview-basis">' + basis + '</p>' : '') + '</header>';
}

// الجواب: من رقم إلى ثلاثة أرقام كبيرة، وسطر واحد صغير للأرقام الباقية بدل جدار من البطاقات.
// items: [{ label, cents | text, tone }]، more: نفس الشكل، يُعرض كسطر نصي واحد.
function renderReportAnswer(items, more = []) {
    const list = (Array.isArray(items) ? items : []).filter(Boolean);
    const extra = (Array.isArray(more) ? more : []).filter(Boolean);
    const valueOf = item => item.text !== undefined ? esc(item.text) : fmtMoney(item.cents / 100);
    const tiles = list.map(item => '<div class="report-answer-item' + (item.tone ? ' tone-' + esc(item.tone) : '') + '">' +
        '<span class="report-answer-label">' + esc(item.label) + '</span>' +
        '<strong class="report-answer-value">' + valueOf(item) + '</strong>' +
        renderStatDetailLines(item) +
        '</div>').join('');
    const line = extra.length
        ? '<p class="report-answer-more">' + extra.map(item => '<span>' + esc(item.label) + ' <b>' + valueOf(item) + '</b></span>').join('') + '</p>'
        : '';
    return '<section class="report-answer-wrap" aria-label="الخلاصة"><div class="report-answer report-answer-' + list.length + '">' + tiles + '</div>' + line + '</section>';
}

// الملاحظات تطوى في آخر المعاينة حتى لا تزاحم الجداول، وتُعرض كاملة عند الطباعة.
function renderReportNotes(paragraphs) {
    const list = (Array.isArray(paragraphs) ? paragraphs : [paragraphs]).filter(Boolean);
    if (!list.length) return '';
    return '<details class="report-note-fold"><summary class="report-note-summary">' +
        'ملاحظات الحساب <span class="report-block-count">' + fmtNum(list.length) + '</span></summary>' +
        '<div class="report-note">' + list.join('') + '</div></details>';
}


// Compatibility helpers keep previews safe in unit harnesses that do not load charts.js.
// In the browser these simply delegate to the shared chart module.
function reportPreviewChartHasData(values) {
    return Array.isArray(values) && values.some(value => {
        const number = Number(value);
        return Number.isFinite(number) && number !== 0;
    });
}

function reportPreviewDestroyChart(canvasId) {
    if (typeof destroyChartById === 'function') destroyChartById(canvasId);
}

function reportPreviewChartColor(name) {
    const defaultColor = typeof REPORT_CHART_COLORS !== 'undefined' && REPORT_CHART_COLORS.emerald
        ? REPORT_CHART_COLORS.emerald
        : 'currentColor';
    if (typeof REPORT_CHART_COLORS !== 'undefined' && REPORT_CHART_COLORS) {
        return REPORT_CHART_COLORS[name] || defaultColor;
    }
    return typeof REPORT_PDF_PALETTE !== 'undefined' && REPORT_PDF_PALETTE && REPORT_PDF_PALETTE[name]
        ? REPORT_PDF_PALETTE[name]
        : defaultColor;
}

// الملخص الرقمي المرافق للرسم يستخدم نفس وحدة الجداول؛ لا أرقام تجريبية ولا مصادر أخرى.
/**
 * @param {Array<{label: string, cents?: number, text?: string, tone?: string, note?: string}>} items
 */
function renderChartMetricStrip(items) {
    const tones = ['emerald', 'rose', 'amber', 'sky'];
    return '<div class="report-chart-metrics">' + items.map(item => {
        const value = item.text !== undefined
            ? esc(String(item.text))
            : fmtMoney((Number(item.cents) || 0) / 100);
        const tone = tones.includes(String(item.tone || '')) ? ' sheet-' + item.tone : '';
        const note = item.note ? '<span class="report-chart-metric-note">' + esc(item.note) + '</span>' : '';
        return '<div class="report-chart-metric"><span class="report-chart-metric-label">' +
            esc(item.label) + '</span><strong class="report-chart-metric-value' + tone + '">' +
            value + '</strong>' + note + '</div>';
    }).join('') + '</div>';
}

/**
 * @param {string} canvasId
 * @param {string} label
 * @param {{summary?: Array<{label: string, cents?: number, text?: string, tone?: string, note?: string}>, hasData?: boolean, empty?: string, ariaLabel?: string}} [options]
 */
function renderChartFold(canvasId, label, options = {}) {
    const summary = Array.isArray(options.summary) ? options.summary.filter(Boolean) : [];
    const hasData = options.hasData !== false;
    const emptyMessage = options.empty || 'لا توجد بيانات كافية لعرض الرسم.';
    const ariaLabel = options.ariaLabel || 'رسم بياني؛ البيانات نفسها متاحة في الجداول التفصيلية.';
    const summaryHtml = summary.length ? renderChartMetricStrip(summary) : '';
    const visualHtml = hasData
        ? '<div class="report-chart-container"><canvas id="' + esc(canvasId) +
            '" role="img" aria-label="' + esc(ariaLabel) + '"></canvas></div>'
        : '<p class="report-chart-empty"><i class="fa-solid fa-chart-column" aria-hidden="true"></i>' +
            '<span>' + esc(emptyMessage) + '</span></p>';
    return '<details class="report-chart-fold report-chart-block no-print">' +
        '<summary class="report-chart-summary">' + esc(label) + '</summary>' +
        '<div class="report-chart-body">' + summaryHtml + visualHtml + '</div></details>';
}

/**
 * التقارير الموسّعة تُنشئ canvas داخل حاوية موجودة، فتُطوى الحاوية نفسها.
 * @param {string} containerId
 * @param {string} label
 * @param {{summary?: Array<{label: string, cents?: number, text?: string, tone?: string, note?: string}>, hasData?: boolean, empty?: string}} [options]
 */
function renderChartFoldContainer(containerId, label, options = {}) {
    const summary = Array.isArray(options.summary) ? options.summary.filter(Boolean) : [];
    const hasData = options.hasData !== false;
    const emptyMessage = options.empty || 'لا توجد بيانات كافية لعرض الرسم.';
    const summaryHtml = summary.length ? renderChartMetricStrip(summary) : '';
    const visualHtml = hasData
        ? '<div id="' + esc(containerId) + '" class="report-chart-container"></div>'
        : '<p class="report-chart-empty"><i class="fa-solid fa-chart-column" aria-hidden="true"></i>' +
            '<span>' + esc(emptyMessage) + '</span></p>';
    return '<details class="report-chart-fold report-chart-block no-print">' +
        '<summary class="report-chart-summary">' + esc(label) + '</summary>' +
        '<div class="report-chart-body">' + summaryHtml + visualHtml + '</div></details>';
}

// سطر صغير تحت الرقم يفكّ مكوّناته («منه نقدي» و«منه رصيد سابق») من غير ما يغيّر الرقم نفسه.
function getStatDetailValue(detail) {
    const value = detail.text !== undefined ? esc(detail.text) : fmtMoney(detail.cents / 100);
    // الرقم وعملته ما يتفصلوش على سطرين لو الخلية ضيقة.
    return value.replace(/ ج\.م/g, '\u00a0ج.م');
}

function renderStatDetailLines(item) {
    const details = Array.isArray(item.details) ? item.details : (item.detail ? [item.detail] : []);
    return details.filter(Boolean).map(detail => {
        const short = detail.shortLabel && detail.shortLabel !== detail.label
            ? '<span class="report-answer-detail-label-short">' + esc(detail.shortLabel) + '</span>'
            : '';
        return '<small class="report-answer-detail"><span class="report-answer-detail-label">' + esc(detail.label) + '</span>' + short +
            ' <b class="report-answer-detail-value">' + getStatDetailValue(detail) + '</b></small>';
    // سطر لكل تفصيلة: الجمع بدون فاصل كان بيلزقهم في سطر واحد على الشاشة العريضة.
    }).join('<br>');
}

/** On a phone the KPI cell is too narrow for a label and an amount; the same lines print full width under the card. */
function renderStatDetailList(items) {
    const groups = items.map(item => ({
        label: item.label,
        details: (Array.isArray(item.details) ? item.details : (item.detail ? [item.detail] : [])).filter(Boolean)
    })).filter(group => group.details.length);
    if (!groups.length) return '';
    // اسم الكارت بيتكتب في أول سطر بس؛ لو أكتر من كارت عنده تفاصيل، كل سطر بياخد اسمه.
    const rows = groups.flatMap((group, index) => group.details.map((detail, detailIndex) => {
        const prefix = groups.length > 1 || (index === 0 && detailIndex === 0) ? '<b>' + esc(group.label) + ':</b> ' : '';
        return '<li>' + prefix + esc(detail.shortLabel || detail.label) +
            ' <b>' + getStatDetailValue(detail) + '</b></li>';
    }));
    // نفس النص اللي جوه الكارت، فمخفي عن قارئ الشاشة عشان ما يتقراش مرتين.
    return '<ul class="report-stat-details" aria-hidden="true">' + rows.join('') + '</ul>';
}

function renderReportStatTiles(items, compact = false) {
    const head = items.map(item => '<th class="report-stat"><span class="report-stat-label">' +
        esc(item.label) + '</span></th>').join('');
    const body = items.map(item => {
        const value = item.text !== undefined ? esc(item.text) : fmtMoney(item.cents / 100);
        const tone = item.tone ? ' sheet-' + item.tone : '';
        return '<td class="report-stat" data-label="' + esc(item.label) + '"><span class="report-stat-value' + tone + '">' + value + '</span>' +
            renderStatDetailLines(item) + '</td>';
    }).join('');
    // عدد الأعمدة موحّد في كل المعاينات؛ الجدول نفسه يتوسّط داخل غلاف واحد.
    return '<div class="report-stats report-stats-4">' +
        '<div class="sheet-wrap"><table class="sheet-table sheet-kpi"><thead><tr>' + head +
        '</tr></thead><tbody><tr>' + body + '</tr></tbody></table></div>' + renderStatDetailList(items) + '</div>';
}

// الرسوم مطوية افتراضيًا كي يظهر الجدول أولًا؛ عند فتح الطيّ نعيد قياس المخطط.
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('toggle', event => {
        const fold = /** @type {HTMLDetailsElement|null} */ (event && event.target);
        if (!fold || typeof fold.matches !== 'function' || !fold.matches('.report-chart-fold') || !fold.open) return;
        const chartLib = /** @type {{getChart?: (canvas: HTMLCanvasElement) => {resize?: () => void} | null}|undefined} */ (
            /** @type {any} */ (globalThis).Chart
        );
        fold.querySelectorAll('canvas').forEach(canvas => {
            const chart = chartLib && chartLib.getChart ? chartLib.getChart(canvas) : null;
            if (chart && typeof chart.resize === 'function') chart.resize();
        });
    }, true);
}

function getResidentStatementSummaryItems(statement) {
    const showDues = statement.showDues !== false;
    const statementPriorCents = (statement.months || []).reduce((sum, row) => sum + (row.priorBalanceCents || 0), 0);
    const averageCents = statement.payments.length
        ? Math.round(statement.totals.filteredPaidCents / statement.payments.length)
        : 0;
    if (showDues) {
        return [
            { label: 'إجمالي المستحق', cents: statement.totals.dueCents },
            ...(statement.totals.waiverDiscountCents > 0
                ? [{ label: 'إعفاء/تخفيض', cents: statement.totals.waiverDiscountCents, tone: 'amber' }]
                : []),
            ...(statement.totals.settlementAdjustmentCents > 0
                ? [{ label: 'تسوية', cents: statement.totals.settlementAdjustmentCents, tone: 'amber' }]
                : []),
            ...(statement.totals.waiverDiscountCents === undefined && statement.totals.adjustmentCents > 0
                ? [{ label: 'إعفاء/تخفيض/تسوية', cents: statement.totals.adjustmentCents, tone: 'amber' }]
                : []),
            ...(statement.totals.unallocatedCents > 0
                ? [{ label: 'زيادة غير مخصصة', cents: statement.totals.unallocatedCents, tone: 'amber' }]
                : []),
            ...(statementPriorCents > 0 ? [{ label: 'رصيد سابق محتسب', cents: statementPriorCents, tone: 'amber' }] : []),
            { label: 'مدفوع الاشتراكات والتسويات', cents: statement.totals.paidCents - statementPriorCents, tone: 'emerald' },
            ...(statement.totals.settlementAgreedCents > 0
                ? [
                    { label: 'إجمالي اتفاقات التسوية', cents: statement.totals.settlementAgreedCents, tone: 'amber' },
                    { label: 'المسدد من التسويات', cents: statement.totals.settlementPaidCents, tone: 'emerald' },
                    { label: 'المتبقي من التسويات', cents: statement.totals.settlementRemainingCents, tone: statement.totals.settlementRemainingCents ? 'rose' : 'emerald' }
                ]
                : []),
            ...(!statement.purposeFilter ? [{ label: 'إجمالي حركات التحصيل', cents: statement.totals.filteredPaidCents, tone: 'emerald' }] : []),
            { label: 'إجمالي المتبقي', cents: statement.totals.remainingCents, tone: statement.totals.remainingCents ? 'rose' : 'emerald' },
            { label: 'أشهر متأخرة', text: fmtNum(statement.totals.arrearsMonths), tone: statement.totals.arrearsMonths ? 'amber' : 'emerald' }
        ];
    }
    return [
        { label: 'مدفوع الغرض', cents: statement.totals.filteredPaidCents, tone: 'emerald' },
        ...(statement.purposeFilter === 'settlement' && statement.totals.settlementAgreedCents > 0
            ? [
                { label: 'إجمالي اتفاقات التسوية', cents: statement.totals.settlementAgreedCents, tone: 'amber' },
                { label: 'المسدد من التسويات', cents: statement.totals.settlementPaidCents, tone: 'emerald' },
                { label: 'المتبقي من التسويات', cents: statement.totals.settlementRemainingCents, tone: statement.totals.settlementRemainingCents ? 'rose' : 'emerald' }
            ]
            : []),
        { label: 'عدد الحركات', text: fmtNum(statement.payments.length) },
        { label: 'متوسط الحركة', cents: averageCents },
        { label: 'آخر دفعة', text: formatDate(statement.payments[0]?.date) || '—', tone: 'sky' }
    ];
}

function getLandlordReportSignature(month, purposeFilter = '', cashAccountFilter = '', paymentMethodFilter = '', residentFilter = '') {
    const { income, expenses } = getLandlordReportData(month, purposeFilter, cashAccountFilter, paymentMethodFilter, residentFilter);
    const monthKey = monthLabelToKey(month);
    const adjustments = (state.adjustments || [])
        .filter(item => String(item.effectiveMonth || '') === monthKey);
    return JSON.stringify([
        state.buildingName || '',
        resolveManagerName(''),
        state.defaultSubscription ?? '',
        state.residents || [],
        income,
        expenses,
        adjustments,
        purposeFilter || '',
        cashAccountFilter || '',
        paymentMethodFilter || '',
        residentFilter || ''
    ]);
}

function setLandlordReportActionsEnabled(enabled) {
    ['reportPrintBtn', 'reportPdfBtn', 'reportExportBtn', 'reportExcelBtn'].forEach(id => {
        const button = /** @type {HTMLButtonElement} */ (document.getElementById(id));
        setReportExportButtonEnabled(button, enabled);
    });
    markReportPreviewStale('landlordReportPreview', !enabled);
    syncReportNavStatus();
}

function clearLandlordReportPreview(message) {
    reportPreviewDestroyChart('landlordReportChart');
    landlordReportMonth = '';
    landlordReportSignature = '';
    landlordReportPurposeFilter = '';
    landlordReportCashAccountFilter = '';
    landlordReportPaymentMethodFilter = '';
    landlordReportResidentFilter = '';
    setLandlordReportActionsEnabled(false);
    const preview = document.getElementById('landlordReportPreview');
    if (preview) preview.innerHTML = `<p class="report-preview-empty">${esc(message)}</p>`;
}

function invalidateLandlordReportPreview() {
    if (!landlordReportMonth) return;
    clearLandlordReportPreview('تغيّر الشهر أو الفلتر أو البيانات — جارٍ تحديث التقرير.');
}

function invalidateLandlordReportIfStale() {
    if (!landlordReportMonth) return;
    if (getLandlordReportSignature(landlordReportMonth, landlordReportPurposeFilter, landlordReportCashAccountFilter, landlordReportPaymentMethodFilter, landlordReportResidentFilter) !== landlordReportSignature) {
        clearLandlordReportPreview('تغيّرت البيانات — جارٍ تحديث التقرير.');
    }
}

// ===== Paper size (A4 / A5) for print and PDF =====
// The browser reads the @page size when printing, and "save as PDF" uses the same size.
const PRINT_PAPER_KEY = 'manzilPrintPaper';
const PRINT_PAPER_SIZES = { A4: 'A4 portrait', A5: 'A5 portrait' };
function getPrintPaper() {
    try {
        const saved = localStorage.getItem(PRINT_PAPER_KEY);
        return PRINT_PAPER_SIZES[saved] ? saved : 'A4';
    } catch (_) { return 'A4'; }
}

/**
 * The report the manager last generated, so a browser print (Ctrl+P, or share then print on a
 * phone) prints that report instead of a blank sheet. The app's own print buttons used to add the
 * body class themselves; a print started from the browser menu never did, and the page came out
 * empty under the building title.
 */
const PRINTABLE_REPORT_BLOCKS = ['landlordReportPrint', 'periodReportCard', 'collectionsPanel', 'expensesReportCard', 'adjustmentsReportCard', 'residentStatementCard', 'ownerStatementsPanel',
    'cashFlowPanel', 'arrearsPanel', 'apartmentsPanel', 'paymentBehaviorPanel', 'expenseVariancePanel', 'paymentMethodsPanel',
    'monthlyClosePanel'];

function markPrintableReport(blockId) {
    const block = document.getElementById(blockId);
    if (!block) return;
    PRINTABLE_REPORT_BLOCKS.forEach(id => document.getElementById(id)?.removeAttribute('data-print-target'));
    block.setAttribute('data-print-target', '');
    document.body.setAttribute('data-report-print', blockId);
    tidyPrintDocument();
}

function clearPrintableReport() {
    PRINTABLE_REPORT_BLOCKS.forEach(id => document.getElementById(id)?.removeAttribute('data-print-target'));
    document.body.removeAttribute('data-report-print');
}

/**
 * Paper shows what has content. Empty notes and blocks printed as rounded rectangles with nothing
 * inside them, which reads as a rendering fault on a sheet the owner keeps.
 */
function tidyPrintDocument() {
    if (typeof document === 'undefined' || !document.querySelectorAll) return;
    // A closed note fold still lays its note out: the print rules show the note, the closed
    // details never paints it, and the unpainted box is what crossed the sheet edge as a blank
    // sheet. Opening the fold makes the note a painted box, so the sheet gets the text.
    const paper = document.documentElement.getAttribute('data-print-paper');
    if (paper === 'A5') {
        document.querySelectorAll('#printableArea .report-note-fold').forEach(node => {
            const fold = /** @type {HTMLDetailsElement} */ (node);
            if (fold.tagName === 'DETAILS') fold.open = true;
        });
    }
    document.querySelectorAll('#printableArea .report-note, #printableArea .report-block, #printableArea .report-block-body').forEach(node => {
        const el = /** @type {HTMLElement} */ (node);
        if (String(el.innerText || '').trim()) el.removeAttribute('data-print-empty');
        else el.setAttribute('data-print-empty', '');
    });
}

/** The note a manager reads: crud owns the wording, this falls back to the stored text. */
function paymentNoteLabel(note) {
    return typeof paymentNoteForDisplay === 'function' ? paymentNoteForDisplay(note) : String(note || '');
}

function escapeCsvCell(value) {
    let text = String(value ?? '');
    // A plain negative number (-1000.00) is a number, not a formula: it is written as is so Excel reads it as a number.
    const isPlainNegativeNumber = /^-\d+(?:\.\d+)?$/.test(text);
    if (typeof value === 'string' && !isPlainNegativeNumber && /^[\u0000-\u0020]*[=+\-@]/.test(text)) text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
}

function buildCsv(rows) {
    // Same date a cell shows on screen: an ISO timestamp is never written raw into a file.
    const cells = typeof normalizeExportRows === 'function' ? normalizeExportRows(rows) : rows;
    return '\uFEFF' + cells.map(row => row.map(escapeCsvCell).join(',')).join('\r\n');
}

function downloadCsv(filename, rows) {
    // A file keeps Latin digits whatever the screen shows. The rows arrive with labels already built
    // for display, so the digits are converted here, at the last step before the file is written.
    const fileRows = typeof toLatinDigits === 'function'
        ? rows.map(row => (Array.isArray(row) ? row.map(cell => (typeof cell === 'string' ? toLatinDigits(cell) : cell)) : row))
        : rows;
    const blob = new Blob([buildCsv(fileRows)], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

let periodReportSnapshot = null;
// تفصيل المقارنة (صف لكل غرض/تصنيف) المحسوب مع آخر معاينة — التصدير بياخد نفس الأرقام من هنا.
let periodReportComparisonBreakdown = null;
let periodReportSignature = '';

function setPeriodReportMonthValue(id, monthKey) {
    const select = /** @type {HTMLSelectElement} */ (document.getElementById(id));
    const label = getStatementMonthLabel(monthKey);
    if (!select || !label) return;
    select.value = label;
}

function applyPeriodReportPreset() {
    const preset = String(/** @type {HTMLSelectElement} */ (document.getElementById('periodReportPreset'))?.value || '');
    if (!preset || preset === 'custom') return;
    const currentKey = monthLabelToKey(getCurrentMonth());
    if (!currentKey) return;
    const count = preset === 'ytd'
        ? Math.max(1, Number(currentKey.slice(5, 7)) || 1)
        : Math.max(1, Number(preset) || 6);
    setPeriodReportMonthValue('periodReportFrom', shiftStatementMonthKey(currentKey, -(count - 1)));
    setPeriodReportMonthValue('periodReportTo', currentKey);
    invalidatePeriodReportPreview();
}

function onPeriodReportRangeChange() {
    const preset = /** @type {HTMLSelectElement} */ (document.getElementById('periodReportPreset'));
    if (preset) preset.value = 'custom';
    invalidatePeriodReportPreview();
}

const PERIOD_REPORT_MAX_MONTHS = 60;

function getPeriodMonthSpan(fromKey, toKey) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fromKey) || !/^\d{4}-\d{2}-\d{2}$/.test(toKey)) return null;
    return (Number(toKey.slice(0, 4)) - Number(fromKey.slice(0, 4))) * 12 +
        (Number(toKey.slice(5, 7)) - Number(fromKey.slice(5, 7))) + 1;
}

function buildPeriodMonthKeys(fromMonth, toMonth) {
    const fromKey = monthLabelToKey(fromMonth);
    const toKey = monthLabelToKey(toMonth);
    if (!fromKey || !toKey || fromKey > toKey) return null;
    if (getPeriodMonthSpan(fromKey, toKey) > PERIOD_REPORT_MAX_MONTHS) return null;
    const keys = [];
    for (let key = fromKey; key <= toKey; key = shiftStatementMonthKey(key, 1)) keys.push(key);
    return keys.length ? keys : null;
}

function getPeriodReportSignature(fromMonth, toMonth, purposeFilter = '', cashAccountFilter = '', residentFilter = '') {
    const labels = new Set([fromMonth, toMonth]);
    const keys = new Set(buildPeriodMonthKeys(fromMonth, toMonth) || []);
    keys.forEach(key => labels.add(getStatementMonthLabel(key)));
    [fromMonth, toMonth].forEach(label => { const key = monthLabelToKey(label); if (key) keys.add(key); });
    return JSON.stringify([
        state.buildingName || '',
        resolveManagerName(''),
        state.defaultSubscription ?? '',
        state.residents || [],
        (state.income || []).filter(item => labels.has(item.month)),
        (state.expenses || []).filter(item => labels.has(item.month)),
        (state.adjustments || []).filter(item => keys.has(String(item.effectiveMonth || ''))),
        purposeFilter || '',
        cashAccountFilter || '',
        residentFilter || ''
    ]);
}

function setPeriodReportActionsEnabled(enabled) {
    ['periodReportPrintBtn', 'periodReportPdfBtn', 'periodReportExportBtn', 'periodReportExcelBtn'].forEach(id => {
        const button = /** @type {HTMLButtonElement} */ (document.getElementById(id));
        setReportExportButtonEnabled(button, enabled);
    });
    markReportPreviewStale('periodReportPreview', !enabled);
    syncReportNavStatus();
}

function clearPeriodReportPreview(message) {
    reportPreviewDestroyChart('periodReportChart');
    if (typeof window !== 'undefined') {
        window.__manzilPeriodReportRequestToken = (window.__manzilPeriodReportRequestToken || 0) + 1;
    }
    periodReportSnapshot = null;
    periodReportComparisonBreakdown = null;
    periodReportSignature = '';
    setPeriodReportActionsEnabled(false);
    const preview = document.getElementById('periodReportPreview');
    if (preview) preview.innerHTML = `<p class="report-preview-empty">${esc(message)}</p>`;
}

function invalidatePeriodReportPreview() {
    if (!periodReportSnapshot) return;
    clearPeriodReportPreview('تغيّرت الفترة أو الفلتر أو البيانات — جارٍ تحديث التقرير.');
}

function invalidatePeriodReportIfStale() {
    if (!periodReportSnapshot) return;
    const signature = getPeriodReportSignature(
        periodReportSnapshot.fromMonth,
        periodReportSnapshot.toMonth,
        periodReportSnapshot.purposeFilter,
        periodReportSnapshot.cashAccountFilter,
        periodReportSnapshot.residentFilter
    );
    if (signature !== periodReportSignature) {
        clearPeriodReportPreview('تغيّرت البيانات — جارٍ تحديث التقرير.');
    }
}

let expensesReportSnapshot = null;
let expensesReportComparisonBreakdown = null;
let expensesReportSignature = '';

function getExpenseCategoryValue(expense) {
    return String(expense?.category || '').trim() || 'غير مصنف';
}

function getExpenseCategoryOptions() {
    const categories = new Set();
    (state.expenses || []).forEach(expense => categories.add(getExpenseCategoryValue(expense)));
    return Array.from(categories).sort((a, b) => a.localeCompare(b, 'ar'));
}

function populateExpensesReportFilters(months, current = getCurrentMonth()) {
    const currentKey = monthLabelToKey(current) || '';
    const defaultFrom = currentKey ? (getStatementMonthLabel(shiftStatementMonthKey(currentKey, -5)) || current) : current;
    const defaults = { expensesReportFrom: defaultFrom, expensesReportTo: current };
    ['expensesReportFrom', 'expensesReportTo'].forEach(id => {
        const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
        if (!select) return;
        const previousValue = select.value;
        select.innerHTML = months.map(month => `<option value="${esc(month)}">${esc(displayMonth(month))}</option>`).join('');
        const currentValue = previousValue || defaults[id];
        select.value = months.includes(currentValue) ? currentValue : defaults[id];
    });
    const categorySelect = /** @type {HTMLSelectElement | null} */ (document.getElementById('expensesReportCategory'));
    if (categorySelect) {
        const selected = String(categorySelect.value || '').trim();
        const categories = getExpenseCategoryOptions();
        categorySelect.innerHTML = '<option value="">كل التصنيفات</option>' + categories
            .map(category => `<option value="${esc(category)}">${esc(category)}</option>`)
            .join('');
        categorySelect.value = categories.includes(selected) ? selected : '';
    }
}

function getExpensesReportSignature(fromMonth, toMonth, cashAccountFilter = '', categoryFilter = '', extra = {}) {
    const labels = new Set([fromMonth, toMonth]);
    const keys = new Set(buildPeriodMonthKeys(fromMonth, toMonth) || []);
    keys.forEach(key => labels.add(getStatementMonthLabel(key)));
    [fromMonth, toMonth].forEach(label => { const key = monthLabelToKey(label); if (key) keys.add(key); });
    return JSON.stringify([
        state.buildingName || '',
        resolveManagerName(''),
        (state.expenses || []).filter(item => labels.has(item.month)),
        String(cashAccountFilter || '').trim(),
        String(categoryFilter || '').trim(),
        String(extra.search || '').trim(),
        String(extra.min || '').trim(),
        String(extra.max || '').trim()
    ]);
}

function setExpensesReportActionsEnabled(enabled) {
    ['expensesReportPrintBtn', 'expensesReportPdfBtn', 'expensesReportExportBtn', 'expensesReportExcelBtn'].forEach(id => {
        const button = /** @type {HTMLButtonElement} */ (document.getElementById(id));
        setReportExportButtonEnabled(button, enabled);
    });
    markReportPreviewStale('expensesReportPreview', !enabled);
    syncReportNavStatus();
}

function clearExpensesReportPreview(message) {
    reportPreviewDestroyChart('expensesReportChart');
    expensesReportSnapshot = null;
    expensesReportComparisonBreakdown = null;
    expensesReportSignature = '';
    setExpensesReportActionsEnabled(false);
    const preview = document.getElementById('expensesReportPreview');
    if (preview) preview.innerHTML = `<p class="report-preview-empty">${esc(message)}</p>`;
}

function invalidateExpensesReportPreview() {
    if (!expensesReportSnapshot) return;
    clearExpensesReportPreview('تغيّرت الفترة أو الفلتر — جارٍ تحديث التقرير.');
}

function invalidateExpensesReportIfStale() {
    if (!expensesReportSnapshot) return;
    const signature = getExpensesReportSignature(
        expensesReportSnapshot.fromMonth,
        expensesReportSnapshot.toMonth,
        expensesReportSnapshot.cashAccountFilter,
        expensesReportSnapshot.categoryFilter
    );
    if (signature !== expensesReportSignature) {
        clearExpensesReportPreview('تغيّرت البيانات — جارٍ تحديث التقرير.');
    }
}

let collectionsReportSnapshot = null;
let collectionsReportSignature = '';

/** مفتاح أساس تقرير التحصيل: شهر الاستحقاق (زي الخزنة الرئيسي) أو يوم الدفع الفعلي. */
const COLLECTIONS_BASIS_LABELS = { 'due-month': 'شهر الاستحقاق', 'paid-date': 'يوم الدفع الفعلي' };

function normalizeCollectionsBasis(value) {
    return String(value || '').trim() === 'paid-date' ? 'paid-date' : 'due-month';
}

function collectionsBasisLabel(value) {
    return COLLECTIONS_BASIS_LABELS[normalizeCollectionsBasis(value)];
}

function getCollectionsSearchValue() {
    if (typeof document === 'undefined') return '';
    const input = /** @type {HTMLInputElement | null} */ (document.getElementById('collectionsSearch'));
    return String(input?.value || '').trim();
}

function populateCollectionsReportFilters(months, current = getCurrentMonth()) {
    const list = Array.isArray(months) ? months : [];
    if (!list.length) return;
    const currentKey = monthLabelToKey(current) || '';
    const defaultFrom = currentKey ? (getStatementMonthLabel(shiftStatementMonthKey(currentKey, -5)) || current) : current;
    const defaults = { collectionsFrom: defaultFrom, collectionsTo: current };
    ['collectionsFrom', 'collectionsTo'].forEach(id => {
        const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
        if (!select) return;
        const previousValue = select.value;
        select.innerHTML = list.map(month => `<option value="${esc(month)}">${esc(displayMonth(month))}</option>`).join('');
        const currentValue = previousValue || defaults[id];
        select.value = list.includes(currentValue) ? currentValue : defaults[id];
    });
}

function getCollectionsReportSignature(fromMonth, toMonth, filters = {}) {
    const labels = new Set([fromMonth, toMonth]);
    const keys = new Set(buildPeriodMonthKeys(fromMonth, toMonth) || []);
    keys.forEach(key => labels.add(getStatementMonthLabel(key)));
    [fromMonth, toMonth].forEach(label => { const key = monthLabelToKey(label); if (key) keys.add(key); });
    return JSON.stringify([
        state.buildingName || '',
        resolveManagerName(''),
        (state.income || []).filter(item => labels.has(item.month)),
        String(filters.resident || '').trim(),
        String(filters.purpose || '').trim(),
        String(filters.cashAccount || '').trim(),
        String(filters.paymentMethod || '').trim(),
        normalizeCollectionsBasis(filters.basis),
        String(filters.search || '').trim()
    ]);
}

function setCollectionsReportActionsEnabled(enabled) {
    ['collectionsPrintBtn', 'collectionsPdfBtn', 'collectionsCsvBtn', 'collectionsExcelBtn'].forEach(id => {
        const button = /** @type {HTMLButtonElement} */ (document.getElementById(id));
        setReportExportButtonEnabled(button, enabled);
    });
    markReportPreviewStale('collectionsPreview', !enabled);
    syncReportNavStatus();
}

function clearCollectionsReportPreview(message) {
    reportPreviewDestroyChart('collectionsReportChart');
    collectionsReportSnapshot = null;
    collectionsReportSignature = '';
    setCollectionsReportActionsEnabled(false);
    const preview = document.getElementById('collectionsPreview');
    if (preview) preview.innerHTML = `<p class="report-preview-empty">${esc(message)}</p>`;
}

function invalidateCollectionsReportPreview() {
    if (!collectionsReportSnapshot) return;
    clearCollectionsReportPreview('تغيّرت الفترة أو الفلتر — جارٍ تحديث التقرير.');
}

function invalidateCollectionsReportIfStale() {
    if (!collectionsReportSnapshot) return;
    const signature = getCollectionsReportSignature(
        collectionsReportSnapshot.fromMonth,
        collectionsReportSnapshot.toMonth,
        collectionsReportSnapshot.filters
    );
    if (signature !== collectionsReportSignature) {
        clearCollectionsReportPreview('تغيّرت البيانات — جارٍ تحديث التقرير.');
    }
}

let adjustmentsReportSnapshot = null;
let adjustmentsReportSignature = '';

const ADJUSTMENT_REPORT_KINDS = ['waiver', 'discount'];
function normalizeAdjustmentReportKindFilter(value) {
    const kind = String(value || '').trim();
    return ADJUSTMENT_REPORT_KINDS.includes(kind) ? kind : '';
}

function populateAdjustmentsReportFilters(months, current = getCurrentMonth()) {
    const adjustmentMonths = (state.adjustments || [])
        .map(adjustment => getStatementMonthLabel(String(adjustment.effectiveMonth || '').slice(0, 7) + '-01'))
        .filter(Boolean);
    const options = Array.from(new Set([...(months || []), ...adjustmentMonths]))
        .sort((a, b) => String(monthLabelToKey(a) || '').localeCompare(String(monthLabelToKey(b) || '')));
    const currentKey = monthLabelToKey(current) || '';
    const defaultFrom = currentKey ? (getStatementMonthLabel(shiftStatementMonthKey(currentKey, -5)) || current) : current;
    const defaults = { adjustmentsReportFrom: defaultFrom, adjustmentsReportTo: current };
    ['adjustmentsReportFrom', 'adjustmentsReportTo'].forEach(id => {
        const select = /** @type {HTMLSelectElement | null} */ (document.getElementById(id));
        if (!select) return;
        const previousValue = select.value;
        select.innerHTML = options.map(month => `<option value="${esc(month)}">${esc(displayMonth(month))}</option>`).join('');
        const currentValue = previousValue || defaults[id];
        select.value = options.includes(currentValue) ? currentValue : defaults[id];
    });
}

function getAdjustmentsReportSignature(fromMonth, toMonth, residentFilter = '', kindFilter = '') {
    const keys = new Set(buildPeriodMonthKeys(fromMonth, toMonth) || []);
    return JSON.stringify([
        state.buildingName || '',
        resolveManagerName(''),
        state.residents || [],
        (state.adjustments || []).filter(item => keys.has(String(item.effectiveMonth || ''))),
        String(residentFilter || '').trim(),
        normalizeAdjustmentReportKindFilter(kindFilter)
    ]);
}

function setAdjustmentsReportActionsEnabled(enabled) {
    ['adjustmentsReportPrintBtn', 'adjustmentsReportPdfBtn', 'adjustmentsReportExportBtn', 'adjustmentsReportExcelBtn'].forEach(id => {
        const button = /** @type {HTMLButtonElement} */ (document.getElementById(id));
        setReportExportButtonEnabled(button, enabled);
    });
    markReportPreviewStale('adjustmentsReportPreview', !enabled);
    syncReportNavStatus();
}

function clearAdjustmentsReportPreview(message) {
    reportPreviewDestroyChart('adjustmentsReportChart');
    adjustmentsReportSnapshot = null;
    adjustmentsReportSignature = '';
    setAdjustmentsReportActionsEnabled(false);
    const preview = document.getElementById('adjustmentsReportPreview');
    if (preview) preview.innerHTML = `<p class="report-preview-empty">${esc(message)}</p>`;
}

function invalidateAdjustmentsReportPreview() {
    if (adjustmentsReportSnapshot) {
        clearAdjustmentsReportPreview('تغيّر الشهر أو الفلتر أو البيانات — جارٍ تحديث التقرير.');
    }
    syncReportNavStatus();
}

function invalidateAdjustmentsReportIfStale() {
    if (!adjustmentsReportSnapshot) return;
    if (getAdjustmentsReportSignature(
        adjustmentsReportSnapshot.fromMonth,
        adjustmentsReportSnapshot.toMonth,
        adjustmentsReportSnapshot.residentFilter,
        adjustmentsReportSnapshot.kindFilter
    ) !== adjustmentsReportSignature) {
        clearAdjustmentsReportPreview('تغيّرت البيانات — جارٍ تحديث التقرير.');
    }
}

let residentStatementSnapshot = null;
let residentStatementResidentId = '';
let residentStatementSignature = '';

function getStatementMonthKeyFromDate(date) {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '';
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

function getStatementMonthLabel(monthKey) {
    const [year, month] = String(monthKey).split('-').map(Number);
    if (!year || !month || !monthsNames[month - 1]) return '';
    return `${monthsNames[month - 1]} ${year}`;
}

function shiftStatementMonthKey(monthKey, offset) {
    const [year, month] = String(monthKey).split('-').map(Number);
    const cursor = new Date(Date.UTC(year, month - 1 + offset, 1));
    return `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

function getResidentStatementStatus(dueCents, paidCents, monthKey, currentKey, adjustmentCents = 0) {
    if (dueCents === 0 && paidCents === 0 && adjustmentCents > 0) {
        return { label: 'مغطى بإعفاء/تخفيض', className: 'text-amber-400' };
    }
    if (dueCents === 0 && paidCents === 0) {
        return monthKey > currentKey
            ? { label: 'لم يحن بعد', className: 'text-slate-500' }
            : { label: 'لا استحقاق', className: 'text-slate-500' };
    }
    if (dueCents === 0) return { label: 'مدفوع مقدماً', className: 'text-sky-400' };
    if (paidCents >= dueCents) {
        return paidCents > dueCents
            ? { label: 'مسدد بزيادة', className: 'text-emerald-400' }
            : { label: 'مسدد', className: 'text-emerald-400' };
    }
    if (paidCents === 0) return { label: 'غير مسدد', className: 'text-rose-400' };
    return { label: 'سداد جزئي', className: 'text-amber-400' };
}

function buildResidentStatement(residentId, purposeFilter = '') {
    const cacheKey = `statement:${residentId}:${purposeFilter}`;
    return getCachedReportModel(cacheKey, () => _buildResidentStatement(residentId, purposeFilter), () => true);
}

function _buildResidentStatement(residentId, purposeFilter = '') {
    const resident = buildResidentIndex().get(String(residentId || ''));
    if (!resident) return null;

    const normalizedPurpose = normalizeReportPurposeFilter(purposeFilter);
    const showDues = reportShowsSubscriptionDues(normalizedPurpose);
    const currentKey = monthLabelToKey(getCurrentMonth()) || '';
    const allPayments = (state.income || [])
        .filter(payment => payment.residentId === resident.id)
        .slice()
        .sort((a, b) => new Date(b.date || 0).getTime() - new Date(a.date || 0).getTime());
    const payments = filterReportIncome(allPayments, normalizedPurpose);
    const paymentKeys = payments
        .map(payment => monthLabelToKey(payment.month))
        .filter(Boolean)
        .sort();
    const createdKey = typeof getResidentBillingStartKey === 'function'
        ? getResidentBillingStartKey(resident)
        : getStatementMonthKeyFromDate(new Date(resident.createdAt || ''));
    let startKey = createdKey || paymentKeys[0] || currentKey;
    let endKey = currentKey || startKey;
    paymentKeys.forEach(key => {
        if (key < startKey) startKey = key;
        if (key > endKey) endKey = key;
    });
    if (!startKey) return null;
    if (startKey > endKey) endKey = startKey;

    const months = [];
    let dueCents = 0;
    let adjustmentCents = 0;
    let waiverDiscountCents = 0;
    let settlementAdjustmentCents = 0;
    let unallocatedCents = 0;
    let paidCents = 0;
    let remainingCents = 0;
    for (let key = startKey; key <= endKey; key = shiftStatementMonthKey(key, 1)) {
        const month = getStatementMonthLabel(key);
        const isBilled = (!createdKey || key >= createdKey) && (!currentKey || key <= currentKey);
        const rowDueCents = isBilled ? toCents(getSubscriptionAmountForMonth(resident, month)) : 0;
        const includeSettlementBalance = showDues || normalizedPurpose === 'settlement';
        const settlement = isBilled && includeSettlementBalance && typeof getSettlementAdjustmentForMonth === 'function'
            ? getSettlementAdjustmentForMonth(resident.id, month) : null;
        const settlementAmountCents = settlement ? toCents(settlement.amount) : 0;
        const settlementPaidCents = settlement && typeof getSettlementPaidAmount === 'function'
            ? toCents(getSettlementPaidAmount(settlement.id)) : 0;
        const subscriptionPaidCents = toCents(getPaidAmountForMonth(resident.id, month));
        const rowAdjustmentCents = isBilled && showDues && settlement
            ? Math.max(0, rowDueCents - settlementAmountCents)
            : isBilled && showDues && typeof getAdjustmentAmountForMonth === 'function'
                ? toCents(getAdjustmentAmountForMonth(resident.id, month))
                : 0;
        const rowNetDueCents = settlement
            ? settlementAmountCents
            : Math.max(0, rowDueCents - rowAdjustmentCents);
        // Product rule: user approved 2026-11-26 02:22 EET ("ما نحسبلوش مرتين")
        // and 02:38 EET ("موافقك يابطل").
        // On a settled month both the earlier
        // subscription payments and the settlement payments count against the due.
        // A prior balance is paid without cash: it covers the due but is never part of a cash total.
        const priorBalanceCents = isBilled && showDues && typeof getPriorBalanceAmountForMonth === 'function'
            ? toCents(getPriorBalanceAmountForMonth(resident.id, month)) : 0;
        const rowPaidCents = (settlement ? subscriptionPaidCents + settlementPaidCents : subscriptionPaidCents) + priorBalanceCents;
        const rowRemainingCents = Math.max(0, rowNetDueCents - rowPaidCents);
        // A waiver or a discount and a settlement are two different things, and money paid above the due
        // is a third. They stay on separate lines instead of one folded «إعفاء/تخفيض/تسوية» figure.
        const rowWaiverCents = settlement ? 0 : rowAdjustmentCents;
        const rowSettlementAdjustmentCents = settlement ? rowAdjustmentCents : 0;
        const rowUnallocatedCents = Math.max(0, rowPaidCents - rowNetDueCents);
        dueCents += rowDueCents;
        adjustmentCents += rowAdjustmentCents;
        waiverDiscountCents += rowWaiverCents;
        settlementAdjustmentCents += rowSettlementAdjustmentCents;
        unallocatedCents += rowUnallocatedCents;
        paidCents += rowPaidCents;
        remainingCents += rowRemainingCents;
        months.push({
            key,
            month,
            dueCents: rowDueCents,
            adjustmentCents: rowAdjustmentCents,
            settlementAmountCents,
            settlementPaidCents,
            settlementRemainingCents: Math.max(0, settlementAmountCents - settlementPaidCents - priorBalanceCents),
            priorBalanceCents,
            netDueCents: rowNetDueCents,
            paidCents: rowPaidCents,
            remainingCents: rowRemainingCents,
            status: getResidentStatementStatus(rowNetDueCents, rowPaidCents, key, currentKey, rowAdjustmentCents)
        });
    }

    const toPaymentRow = payment => ({
        id: payment.id,
        month: String(payment.month || '—'),
        amountCents: toCents(payment.amount),
        purpose: reportPurposeLabel(payment.purposeCode),
        method: getIncomePaymentMethodLabel(payment.paymentMethod),
        cashAccount: getCashAccountLabel(payment.cashAccountCode || 'main'),
        date: payment.date || '',
        notes: String(payment.notes || '')
    });
    const paymentRows = payments.map(toPaymentRow);
    const unassignedPaidCents = paymentRows
        .filter(payment => !monthLabelToKey(payment.month))
        .reduce((sum, payment) => sum + payment.amountCents, 0);
    const filteredPaidCents = paymentRows.reduce((sum, payment) => sum + payment.amountCents, 0);
    const purposeTotals = new Map();
    payments.forEach(payment => {
        const label = reportPurposeLabel(payment.purposeCode);
        const bucket = purposeTotals.get(label) || { label, count: 0, cents: 0 };
        bucket.count += 1;
        bucket.cents += toCents(payment.amount);
        purposeTotals.set(label, bucket);
    });

    const allAdjustments = (showDues || normalizedPurpose === 'settlement')
        ? (Array.isArray(state.adjustments) ? state.adjustments : [])
            .filter(adjustment => adjustment.residentId === resident.id
                && (normalizedPurpose !== 'settlement' || adjustment.kind === 'settlement'))
            .map(adjustment => ({
                id: adjustment.id,
                key: String(adjustment.effectiveMonth || '').slice(0, 7) + '-01',
                kind: String(adjustment.kind || ''),
                amountCents: toCents(adjustment.amount),
                reason: String(adjustment.reason || '')
            }))
            .filter(adjustment => adjustment.amountCents > 0
                && adjustment.key >= startKey && adjustment.key <= endKey)
            .map(adjustment => ({
                ...adjustment,
                month: getStatementMonthLabel(adjustment.key.slice(0, 7) + '-01'),
                kindLabel: reportAdjustmentKindLabel(adjustment.kind)
            }))
            .sort((a, b) => b.key.localeCompare(a.key))
        : [];
    // A prior balance settlement is not a waiver or a discount: it gets its own list and total.
    const adjustments = allAdjustments.filter(adjustment => adjustment.kind !== 'prior_balance');
    const priorBalanceSettlements = allAdjustments.filter(adjustment => adjustment.kind === 'prior_balance');

    return {
        resident,
        months,
        adjustments,
        priorBalanceSettlements,
        payments: paymentRows,
        purposes: Array.from(purposeTotals.values()).sort((a, b) => b.cents - a.cents),
        showDues,
        purposeFilter: normalizedPurpose,
        purposeLabel: reportPurposeFilterLabel(normalizedPurpose),
        rangeLabel: `${months[0].month} – ${months[months.length - 1].month}`,
        totals: {
            dueCents,
            adjustmentCents,
            waiverDiscountCents,
            settlementAdjustmentCents,
            unallocatedCents,
            paidCents,
            settlementAgreedCents: months.reduce((sum, row) => sum + row.settlementAmountCents, 0),
            settlementPaidCents: months.reduce((sum, row) => sum + row.settlementPaidCents, 0),
            settlementRemainingCents: months.reduce((sum, row) => sum + row.settlementRemainingCents, 0),
            remainingCents,
            filteredPaidCents,
            arrearsMonths: months.filter(row => row.remainingCents > 0 && row.key < currentKey).length,
            unassignedPaidCents
        },
        generatedAt: new Date().toISOString()
    };
}

function reportAdjustmentKindLabel(kind) {
    return ({ waiver: 'إعفاء', discount: 'تخفيض', settlement: 'تسوية', prior_balance: 'تسوية رصيد سابق' }[kind] || 'تسوية');
}

function getResidentStatementSignature(residentId, purposeFilter = '') {
    const resident = buildResidentIndex().get(String(residentId || ''));
    if (!resident) return '';
    const payments = (state.income || []).filter(payment => payment.residentId === resident.id);
    const adjustments = (state.adjustments || []).filter(adjustment => adjustment.residentId === resident.id);
    return JSON.stringify([resident, payments, adjustments, state.defaultSubscription ?? '', getCurrentMonth(), purposeFilter || '']);
}

function setResidentStatementActionsEnabled(enabled) {
    ['statementPrintBtn', 'statementPdfBtn', 'unitReportPdfBtn', 'statementCsvBtn', 'statementExcelBtn'].forEach(id => {
        const button = /** @type {HTMLButtonElement} */ (document.getElementById(id));
        setReportExportButtonEnabled(button, enabled);
    });
    markReportPreviewStale('residentStatementPreview', !enabled);
    syncReportNavStatus();
}

function clearResidentStatement(message) {
    reportPreviewDestroyChart('residentStatementChart');
    residentStatementSnapshot = null;
    residentStatementResidentId = '';
    residentStatementSignature = '';
    setResidentStatementActionsEnabled(false);
    const preview = document.getElementById('residentStatementPreview');
    if (preview) preview.innerHTML = `<p class="report-preview-empty">${esc(message)}</p>`;
}

function invalidateResidentStatementPreview() {
    if (!residentStatementSnapshot) return;
    clearResidentStatement('تغيّر المالك أو الغرض — اختر مالكًا لعرض الكشف.');
}

function invalidateResidentStatementIfStale() {
    if (!residentStatementSnapshot) return;
    if (getResidentStatementSignature(residentStatementSnapshot.resident.id, residentStatementSnapshot.purposeFilter) !== residentStatementSignature) {
        clearResidentStatement('تغيّرت البيانات — جارٍ تحديث الكشف…');
    }
}

function getResidentStatementChart(statement) {
    const totals = statement.totals;
    if (statement.showDues !== false) {
        const rows = statement.months;
        const hasData = reportPreviewChartHasData(rows.flatMap(row => [row.dueCents, row.paidCents]));
        const peak = rows.reduce((best, row) => {
            return !best || row.dueCents > best.dueCents ? row : best;
        }, null);
        return {
            hasData,
            labels: rows.map(row => row.month),
            series: [
                {
                    label: 'المستحق',
                    values: rows.map(row => row.dueCents / 100),
                    color: reportPreviewChartColor('indigo'),
                    fill: 'rgba(99, 102, 241, 0.1)'
                },
                {
                    label: 'المدفوع',
                    values: rows.map(row => row.paidCents / 100),
                    color: reportPreviewChartColor('emerald')
                }
            ],
            summary: hasData ? [
                { label: 'إجمالي المستحق', cents: totals.dueCents, tone: 'sky' },
                { label: 'إجمالي المدفوع', cents: totals.paidCents, tone: 'emerald' },
                {
                    label: 'المتبقي',
                    cents: totals.remainingCents,
                    tone: totals.remainingCents > 0 ? 'rose' : 'emerald'
                },
                {
                    label: 'أعلى شهر استحقاقًا',
                    text: peak ? peak.month : '—',
                    note: peak ? fmtMoney(peak.dueCents / 100) : ''
                }
            ] : [],
            empty: 'لا توجد مستحقات أو دفعات كافية لعرض الرسم.',
            ariaLabel: 'مخطط خطي للمستحق والمدفوع شهرًا بشهر؛ البيانات نفسها متاحة في الجدول.'
        };
    }
    const byMonth = new Map();
    statement.payments.forEach(payment => {
        const key = monthLabelToKey(payment.month) || String(payment.month || '—');
        const bucket = byMonth.get(key) || { key, label: payment.month, cents: 0 };
        bucket.cents += payment.amountCents;
        byMonth.set(key, bucket);
    });
    const items = Array.from(byMonth.values())
        .sort((a, b) => String(a.key).localeCompare(String(b.key)))
        .filter(item => item.cents > 0);
    const hasData = reportPreviewChartHasData(items.map(item => item.cents));
    const peak = items.reduce((best, item) => {
        return !best || item.cents > best.cents ? item : best;
    }, null);
    return {
        hasData,
        labels: items.map(item => item.label),
        series: [{
            label: 'الحركات',
            values: items.map(item => item.cents / 100),
            color: reportPreviewChartColor('sky')
        }],
        summary: hasData ? [
            { label: 'إجمالي الحركات', cents: totals.filteredPaidCents, tone: 'emerald' },
            { label: 'عدد الأشهر', text: fmtNum(items.length) },
            {
                label: 'أعلى شهر',
                text: peak ? peak.label : '—',
                note: peak ? fmtMoney(peak.cents / 100) : ''
            },
            { label: 'عدد الحركات', text: fmtNum(statement.payments.length) }
        ] : [],
        empty: 'لا توجد حركات كافية لعرض الرسم.',
        ariaLabel: 'مخطط أعمدة لحركات المالك شهرًا بشهر؛ البيانات نفسها متاحة في الجدول.'
    };
}

function renderResidentStatementHtml(statement) {
    const resident = statement.resident;
    const showDues = statement.showDues !== false;
    const statementChart = getResidentStatementChart(statement);
    const money = cents => fmtMoney(cents / 100);
    const paid = cents => '<span class="sheet-positive">' + money(cents) + '</span>';
    const due = cents => '<span class="sheet-negative">' + money(cents) + '</span>';
    // الرصيد السابق بيقفل المستحق من غير كاش، فله عمود لوحده و«المدفوع» يفضل كاش صافي.
    const statementPriorCents = statement.months.reduce((sum, row) => sum + (row.priorBalanceCents || 0), 0);
    const withPriorColumn = statementPriorCents > 0;
    const monthRows = statement.months.map(row => [
        esc(displayMonth(row.month)), money(row.dueCents),
        row.adjustmentCents ? '<span class="sheet-amber">' + money(row.adjustmentCents) + '</span>' : '—',
        ...(withPriorColumn ? [row.priorBalanceCents ? '<span class="sheet-amber">' + money(row.priorBalanceCents) + '</span>' : '—'] : []),
        money(row.netDueCents), paid(row.paidCents - (row.priorBalanceCents || 0)),
        row.remainingCents ? due(row.remainingCents) : money(0),
        esc(row.status.label)
    ]);
    const paymentRows = statement.payments.map(payment => [
        esc(displayMonth(payment.month)), esc(payment.purpose), esc(payment.method),
        esc(payment.cashAccount), esc(formatDate(payment.date) || '—'),
        esc(paymentNoteLabel(payment.notes) || '—'), paid(payment.amountCents)
    ]);
    const unassignedNote = statement.totals.unassignedPaidCents > 0
        ? `<p>مدفوعات بدون شهر استحقاق قابل للقراءة: ${fmtMoney(statement.totals.unassignedPaidCents / 100)}</p>`
        : '';
    const statsHtml = renderReportStatTiles(getResidentStatementSummaryItems(statement), true);
    const totals = statement.totals;
    const monthsBlock = showDues
        ? renderSheetBlock('كشف المستحق شهرًا بشهر',
            ['الشهر', 'المستحق', 'إعفاء/تخفيض', ...(withPriorColumn ? ['رصيد سابق'] : []), 'الصافي', 'المدفوع', 'المتبقي', 'الحالة'], monthRows, {
            empty: 'لا توجد أشهر في الفترة المحددة.', numeric: [1, 2, 3, 4, 5], tableClass: 'statement-table',
            foot: ['الإجمالي', money(totals.dueCents),
                totals.adjustmentCents ? '<span class="sheet-amber">' + money(totals.adjustmentCents) + '</span>' : '—',
                ...(withPriorColumn ? ['<span class="sheet-amber">' + money(statementPriorCents) + '</span>'] : []),
                money(totals.netDueCents !== undefined ? totals.netDueCents : totals.dueCents - totals.adjustmentCents),
                // عمود «الحالة» في صف الإجمالي: «٠ شهر» مش حالة، وعدد الأشهر المتأخرة مكانه الكارت فوق.
                paid(totals.paidCents - statementPriorCents), due(totals.remainingCents), '—']
        })
        : '';
    const adjustmentsTitle = statement.adjustments.some(adjustment => adjustment.kind === 'settlement')
        ? 'التسويات والإعفاءات والتخفيضات'
        : 'الإعفاءات والتخفيضات';
    const adjustmentRows = statement.adjustments.map(adjustment => [
        esc(displayMonth(adjustment.month)), esc(adjustment.kindLabel), esc(adjustment.reason || '—'),
        '<span class="sheet-amber">' + money(adjustment.amountCents) + '</span>'
    ]);
    const priorBalanceRows = (statement.priorBalanceSettlements || []).map(adjustment => [
        esc(displayMonth(adjustment.month)), esc(adjustment.reason || '—'),
        '<span class="sheet-amber">' + money(adjustment.amountCents) + '</span>'
    ]);
    const priorBalanceTotalCents = (statement.priorBalanceSettlements || []).reduce((sum, adjustment) => sum + adjustment.amountCents, 0);
    const priorBalanceBlock = showDues && priorBalanceRows.length
        ? renderSheetBlock('تسويات رصيد سابق', ['الشهر', 'السبب', 'المبلغ'], priorBalanceRows, {
            empty: 'لا توجد تسويات رصيد سابق.', numeric: [2],
            foot: ['الإجمالي', fmtNum(priorBalanceRows.length) + ' تسجيل',
                '<span class="sheet-amber">' + money(priorBalanceTotalCents) + '</span>']
        })
        : '';
    const adjustmentsBlock = showDues && statement.adjustments.length
        ? renderSheetBlock(adjustmentsTitle, ['الشهر', 'النوع', 'السبب', 'المبلغ'], adjustmentRows, {
            empty: 'لا توجد إعفاءات مسجلة.', numeric: [3],
            foot: ['الإجمالي', '', fmtNum(statement.adjustments.length) + ' تسجيل',
                '<span class="sheet-amber">' + money(totals.adjustmentCents) + '</span>']
        })
        : '';
    return `
        <div class="report-preview-flow">
            ${renderReportHeader('كشف حساب مالك · ' + (state.buildingName || 'العمارة'), [
            // الأساس باسمه وشرحه، من نفس المصدر المشترك — زي باقي التقارير.
            esc(typeof reportBasisLine === 'function' ? reportBasisLine('statement') : (typeof reportBasisNote === 'function' ? reportBasisNote('statement') : '')),
                // سطر واحد بس: الاسم والشقة والدور والفترة وتاريخ الإنشاء. الترويسة المطبوعة فوق
                // كانت بتعيد الاسم والشقة والفترة تاني، فالمدير كان بيقرأ نفس المعلومات مرتين ورا بعض.
                esc(resident.name) + ' · شقة ' + esc(resident.apartmentNumber || '—') +
                    (resident.floor ? ' · ' + esc(floorBandLabel(resident.floor)) : '') +
                    ' • الفترة: ' + esc(displayMonth(statement.rangeLabel)) +
                    (statement.purposeFilter ? ' · الغرض: ' + esc(statement.purposeLabel) : '') +
                    ' • تم الإنشاء ' + esc(reportPrintedAtLabel())
            ])}
            ${statsHtml}
            ${monthsBlock}
            ${adjustmentsBlock}
            ${priorBalanceBlock}
            ${renderSheetBlock('حركات المالك', ['الشهر', 'الغرض', 'الطريقة', 'الصندوق', 'التاريخ', 'ملاحظات', 'المبلغ'], paymentRows, {
                empty: 'لا توجد حركات مسجلة.', numeric: [6],
                foot: ['الإجمالي', '', '', '', '', fmtNum(statement.payments.length) + ' حركة', paid(totals.filteredPaidCents)]
            })}
            ${renderChartFold('residentStatementChart', 'التصور البياني - حركة المستحق والمدفوع', {
                hasData: statementChart.hasData,
                empty: statementChart.empty,
                ariaLabel: statementChart.ariaLabel,
                summary: statementChart.summary
            })}
            ${renderReportNotes([
                showDues
                    ? '<p>كل شهر محسوب بقيمة الاشتراك السارية فيه. يُخصم الإعفاء أو التخفيض، وتُحتسب دفعات التسوية على اتفاق التسوية المرتبط بها، دون تكرارها ضمن مدفوع الاشتراك.</p>'
                    : '<p>المستحق الشهري يخص الاشتراكات فقط، لذلك تُعرض هنا حركات غرض «' + esc(statement.purposeLabel) + '» دون جدول المستحقات.</p>',
                showDues && statement.purposeFilter ? '<p>الحركات معروضة للاشتراكات فقط.</p>' : '',
                showDues ? unassignedNote : ''
            ])}
        </div>`;
}

async function generateResidentStatement() {
    if (!requireManager()) return;
    const residentId = String(/** @type {HTMLSelectElement} */ (document.getElementById('statementResidentSelect'))?.value || '');
    // No owner yet: say what to do in the panel itself. The live refresh runs this on tab open, so a
    // toast alone would leave "جارٍ تحديث التقرير…" on screen forever next to a dead button.
    if (!residentId) { clearResidentStatement('اختار المالك الأول — الكشف بيتولّد بعد الاختيار.'); return; }
    const purposeFilter = getReportPurposeFilter('statementPurpose');
    const statement = buildResidentStatement(residentId, purposeFilter);
    if (!statement) { toast('تعذر العثور على المالك. حدّث البيانات ثم حاول مرة أخرى.','error'); return; }
    const preview = document.getElementById('residentStatementPreview');
    if (!preview) return;
    preview.innerHTML = renderResidentStatementHtml(statement);
    residentStatementSnapshot = statement;
    residentStatementResidentId = residentId;
    residentStatementSignature = getResidentStatementSignature(residentId, purposeFilter);
    setResidentStatementActionsEnabled(true);
    const statementChart = getResidentStatementChart(statement);
    if (!statementChart.hasData) return;
    if (statement.showDues !== false && typeof renderLineSeries === 'function') {
        await renderLineSeries('residentStatementChart', statementChart.labels, statementChart.series, {
            maintainAspectRatio: false
        });
    } else if (typeof renderBarValues === 'function') {
        await renderBarValues(
            'residentStatementChart',
            statementChart.labels,
            statementChart.series[0].values,
            reportPreviewChartColor('sky'),
            statementChart.series[0].label,
            { maintainAspectRatio: false }
        );
    }
}

// every report PDF (statements, monthly close, summary) is written into a
// detached element before html2pdf renders it, so it cannot inherit the app :root
// tokens. This palette declares the shared print-document colours once and the
// shell, table head, and cell helpers reference it; each value matches the literal
// it replaced, so the generated PDFs are unchanged.
const REPORT_PDF_PALETTE = Object.freeze({
    ink: '#111827',
    surface: '#fff',
    rule: '#334155',
    line: '#cbd5e1',
    hairline: '#e2e8f0',
    muted: '#475569',
    faint: '#64748b'
});

// Shared PDF shell so every report renders an identical RTL header and footer.
// أنماط مضمّنة تجعل جداول التقرير المطبوعة مسطّرة وذات صفوف متناوبة واضحة.
const REPORT_PDF_DOCUMENT_STYLE = '<style>' +
    '.manzil-pdf table{border-collapse:collapse;width:100%}' +
    '.manzil-pdf tbody tr:nth-child(even){background:' + REPORT_PDF_PALETTE.hairline + '}' +
    '.manzil-pdf th,.manzil-pdf td{font-variant-numeric:tabular-nums;vertical-align:middle}' +
    '.manzil-pdf tr{break-inside:avoid}' +
    '.manzil-pdf thead{display:table-header-group}' +
    '.manzil-pdf thead th{background:' + REPORT_PDF_PALETTE.rule + ';color:' + REPORT_PDF_PALETTE.surface + ';border-color:' + REPORT_PDF_PALETTE.rule + '}' +
    '.manzil-pdf tfoot td{font-weight:700;border-top:2px solid ' + REPORT_PDF_PALETTE.rule + '}' +
    '.manzil-pdf table.pdf-summary th{width:45%;font-weight:600}' +
    '.manzil-pdf table.pdf-summary th,.manzil-pdf table.pdf-summary td{padding:4px 8px !important}' +
    '.manzil-pdf table.pdf-summary th{background:' + REPORT_PDF_PALETTE.hairline + '}' +
    '</style>';

function reportPdfDocumentOpen() {
    return '<div dir="rtl" lang="ar" class="manzil-pdf" style="font-family:Cairo,Arial,sans-serif;color:' + REPORT_PDF_PALETTE.ink + ';background:' + REPORT_PDF_PALETTE.surface + ';line-height:1.8">' +
        REPORT_PDF_DOCUMENT_STYLE;
}

function reportPdfHeader(titleLines, metaLines) {
    return [
        '<header style="' + REPORT_PDF_HEADER_STYLE + '">',
        '<h1 style="' + REPORT_PDF_TITLE_STYLE + '">', esc(state.buildingName || 'Manzil'), '</h1>',
        '<h2 style="' + REPORT_PDF_SUBTITLE_STYLE + '">', titleLines.join(''), '</h2>',
        '<p style="' + REPORT_PDF_META_STYLE + '">', metaLines.join(''), '</p></header>'
    ].join('');
}

/** PDF date label: Arabic month names with Latin digits, the same digit style as every amount in the report. */
function reportPdfDate(iso) {
    if (!iso) return '';
    try {
        const d = new Date(iso);
        return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('ar-EG-u-nu-latn', { year: 'numeric', month: 'short', day: 'numeric' });
    } catch (_) { return ''; }
}

function reportPdfFooter(generatedLabel) {
    return '<footer style="' + REPORT_PDF_FOOTER_STYLE + '">Manzil — ' + esc(generatedLabel) + '</footer>';
}

// ===== PDF and image export share the chosen paper size (A4 / A5) =====
const REPORT_PAPER_MM = { A4: { w: 210, h: 297 }, A5: { w: 148, h: 210 } };
const REPORT_EXPORT_MARGIN_MM = 8;
function reportExportPaper() {
    const key = typeof getPrintPaper === 'function' ? getPrintPaper() : 'A4';
    return { key, ...(REPORT_PAPER_MM[key] || REPORT_PAPER_MM.A4) };
}

/** The paper a detached sheet was prepared for (see applyReportExportSheet). */
function reportPaperForRoot(root) {
    const paper = reportExportPaper();
    if (root && root.dataset && root.dataset.reportLandscape === '1') return { key: paper.key, w: paper.h, h: paper.w, landscape: true };
    return paper;
}

// ===== PDF pagination, fonts and page footer (shared by every report PDF) =====
const REPORT_PDF_CANVAS_SCALE = 2;
const REPORT_PDF_FONT_WEIGHTS = ['400', '600', '700', '900'];

/** Make sure every bundled Cairo weight is decoded before html2canvas paints, or it falls back to Arial. */
async function loadReportPdfFonts() {
    if (typeof document === 'undefined' || !document.fonts) return;
    const sample = 'تقرير المالك 0123456789';
    try {
        await Promise.all(REPORT_PDF_FONT_WEIGHTS.map(function (weight) {
            return document.fonts.load(weight + ' 16px Cairo', sample);
        }));
    } catch (_) { /* the system fallback font still renders */ }
    if (document.fonts.ready) await document.fonts.ready;
}

/**
 * Height of one PDF page in CSS pixels, exactly as html2pdf slices it: the capture is
 * (inner page width in px + 1) wide at scale 2 and each page is floor(width * inner ratio) tall.
 */
/**
 * ارتفاع الصفحة بالبكسل. مقاس على html2pdf نفسه (ماركرات على إحداثيات معروفة في الشيت،
 * قراءة مكانها في PDF مرسوم على 96dpi): A4 = 1063.09 بكسل، مرتين بنفس الرقم (شيت 740 بكسل
 * عرضًا، ماركر عند y=300 في صفحة 1 وy=1400 في صفحة 2). القيمة المحسوبة من الورقة 1063 —
 * فرق أقل من بكسل، فالحساب مظبوط والقص كان جاي من شريط الترقيم مش من الرقم.
 * @param {HTMLElement} root
 * @param {{key: string, w: number, h: number}} paper
 * @returns {number}
 */
function reportPdfPagePx(root, paper) {
    const innerWidthMm = paper.w - 2 * REPORT_EXPORT_MARGIN_MM;
    const innerHeightMm = paper.h - 2 * REPORT_EXPORT_MARGIN_MM;
    const captureWidth = (Math.floor(innerWidthMm * 96 / 25.4) + 1) * REPORT_PDF_CANVAS_SCALE;
    return Math.floor(captureWidth * innerHeightMm / innerWidthMm) / REPORT_PDF_CANVAS_SCALE;
}

/**
 * Cut the sheet into pages on row boundaries. A table that crosses a page is split
 * into a new table that repeats the header row; headings never end a page alone.
 * Spacers pad each page so html2pdf slices exactly where the cuts are.
 * @param {HTMLElement} root
 * @param {number} pagePx
 * @returns {number} number of pages
 */
function paginateReportRoot(root, pagePx) {
    if (!(pagePx > 50)) return 1;
    const SAFETY = 3;
    const rootTop = function () { return root.getBoundingClientRect().top; };
    const atoms = Array.from(root.querySelectorAll('tbody tr, tfoot tr, header, h3, section > p, .manzil-pdf > p, footer, [data-pdf-page-start]'));
    let pageEnd = pagePx;
    const spacerBefore = function (element, gap) {
        const spacer = document.createElement('div');
        spacer.setAttribute('data-pdf-spacer', '1');
        spacer.style.cssText = 'height:' + Math.max(0, gap) + 'px;margin:0;padding:0;border:0';
        element.parentNode.insertBefore(spacer, element);
    };
    atoms.forEach(function (atom) {
        if (atom.hasAttribute('data-pdf-page-start')) {
            // A section that must open a fresh page (one owner statement per page).
            const startTop = atom.getBoundingClientRect().top - rootTop();
            if (startTop > pageEnd - pagePx + SAFETY) {
                spacerBefore(atom, pageEnd - startTop);
                pageEnd += pagePx;
            }
            return;
        }
        let guard = 0;
        while (guard < 4) {
            guard += 1;
            const base = rootTop();
            const rect = atom.getBoundingClientRect();
            let top = rect.top - base;
            let bottom = rect.bottom - base;
            if (atom.tagName === 'H3') {
                const next = atom.nextElementSibling;
                const probe = next && (next.tagName === 'TABLE' ? next.querySelector('tbody tr') : next);
                if (probe) bottom = Math.max(bottom, probe.getBoundingClientRect().bottom - base);
            }
            if (bottom <= pageEnd - SAFETY) return;
            if (rect.height > pagePx - SAFETY * 2) return;
            if (top >= pageEnd) { pageEnd += pagePx; continue; }
            if (atom.tagName === 'TR') {
                const table = atom.closest('table');
                const body = table && table.tBodies[0];
                let first = atom;
                if (atom.parentElement && atom.parentElement.tagName === 'TFOOT' && body && body.lastElementChild) first = body.lastElementChild;
                if (table && body && first.parentElement === body && first !== body.firstElementChild) {
                    const next = document.createElement('table');
                    Array.from(table.attributes).forEach(function (attr) { next.setAttribute(attr.name, attr.value); });
                    Array.from(table.children).forEach(function (child) {
                        if (child.tagName === 'COLGROUP' || child.tagName === 'THEAD') next.appendChild(child.cloneNode(true));
                    });
                    const nextBody = document.createElement('tbody');
                    for (let row = first; row;) { const after = row.nextElementSibling; nextBody.appendChild(row); row = after; }
                    next.appendChild(nextBody);
                    if (table.tFoot) next.appendChild(table.tFoot);
                    table.insertAdjacentElement('afterend', next);
                    const tableBottom = table.getBoundingClientRect().bottom - rootTop();
                    spacerBefore(next, pageEnd - tableBottom);
                    pageEnd += pagePx;
                    return;
                }
                // First row of a table: move the heading with it.
                const heading = table && table.previousElementSibling && table.previousElementSibling.tagName === 'H3' ? table.previousElementSibling : null;
                const anchor = heading || table || atom;
                const anchorTop = anchor.getBoundingClientRect().top - rootTop();
                if (anchorTop <= pageEnd - pagePx + SAFETY) return;
                spacerBefore(anchor, pageEnd - anchorTop);
                pageEnd += pagePx;
                continue;
            }
            spacerBefore(atom, pageEnd - top);
            pageEnd += pagePx;
            return;
        }
    });
    return trimTrailingBlankReportPage(root, pagePx);
}

/**
 * html2pdf بيقطّع الشيت على ceil(height / pagePx) صفحة. آخر محتوى حقيقي (صف جدول أو سطر
 * ملاحظة) هو اللي بيحدد الصفحات المطلوبة — مش الفوتر ولا هامش الصفحة. لو الفوتر لوحده
 * طلع على صفحة زيادة، بنقص الشيت عند آخر محتوى قبل التقطيع، وبنجرّد الفوتر لو ماكانش
 * بيسع جوه الشيت المقطوع عشان ما يتقطعش في نص السطر.
 * @param {HTMLElement} root
 * @param {number} pagePx
 * @returns {number} عدد الصفحات
 */
function trimTrailingBlankReportPage(root, pagePx) {
    const total = root.scrollHeight;
    const sliced = Math.max(1, Math.ceil(total / pagePx));
    if (sliced < 2) return sliced;
    const top = root.getBoundingClientRect().top;
    let contentBottom = 0;
    Array.from(root.querySelectorAll('*')).forEach(function (element) {
        if (element.hasAttribute('data-pdf-spacer')) return;
        if (element.closest('footer')) return;
        if (element.children.length) return;
        const rect = element.getBoundingClientRect();
        if (rect.height > 0 && rect.width > 0 && rect.bottom - top > contentBottom) contentBottom = rect.bottom - top;
    });
    if (!(contentBottom > 0)) return sliced;
    const needed = Math.max(1, Math.ceil(contentBottom / pagePx));
    if (needed >= sliced) return sliced;
    const limit = needed * pagePx;
    const FOOTER_GAP = 8;
    const BOTTOM_GUARD = 40;
    if (contentBottom > limit - BOTTOM_GUARD) {
        // آخر صفحة مليانة لآخر بكسل: آخر صف جدول + الملاحظة + الفوتر بينزلوا صفحة جديدة مع بعض،
        // فآخر صفحة فيها صف حقيقي وسطر ملاحظة وسطر فوتر، ومفيش سطر مقصوص تحت شريط الترقيم.
        const rows = Array.from(root.querySelectorAll('tbody tr')).filter(function (row) {
            return row.getBoundingClientRect().height > 0;
        });
        const anchor = rows.length > 1 ? rows[rows.length - 1] : null;
        const table = anchor && anchor.closest('table');
        const body = table && table.tBodies[0];
        if (anchor && table && body && anchor.parentElement === body && anchor !== body.firstElementChild) {
            // الجدول بيتقسم زي ما paginateReportRoot بيعمل، والفاصل بيتحط بين الجدولين —
            // مش جوه tbody، عشان المتصفح ما يعملش صف فاضي مكانه.
            const next = document.createElement('table');
            Array.from(table.attributes).forEach(function (attr) { next.setAttribute(attr.name, attr.value); });
            Array.from(table.children).forEach(function (child) {
                if (child.tagName === 'COLGROUP' || child.tagName === 'THEAD') next.appendChild(child.cloneNode(true));
            });
            const nextBody = document.createElement('tbody');
            for (let row = anchor; row;) { const after = row.nextElementSibling; nextBody.appendChild(row); row = after; }
            next.appendChild(nextBody);
            if (table.tFoot) next.appendChild(table.tFoot);
            table.insertAdjacentElement('afterend', next);
            const nextTop = next.getBoundingClientRect().top - top;
            const spacer = document.createElement('div');
            spacer.setAttribute('data-pdf-spacer', '1');
            spacer.style.cssText = 'height:' + Math.max(0, limit - nextTop) + 'px;margin:0;padding:0;border:0';
            next.parentNode.insertBefore(spacer, next);
            const pages = needed + 1;
            root.style.height = (pages * pagePx) + 'px';
            root.style.minHeight = '0';
            root.style.overflow = 'hidden';
            return pages;
        }
    }
    Array.from(root.querySelectorAll('footer')).forEach(function (footer) {
        const spacer = footer.previousElementSibling;
        if (spacer && spacer.hasAttribute('data-pdf-spacer')) spacer.remove();
        const before = footer.getBoundingClientRect().bottom - top;
        footer.style.marginTop = '0px';
        footer.style.marginBottom = '0px';
        if (before <= limit) return;
        const rect = footer.getBoundingClientRect();
        const room = limit - contentBottom - rect.height - FOOTER_GAP;
        if (room >= 0) {
            footer.style.marginTop = Math.floor(room) + 'px';
            return;
        }
        root.setAttribute('data-pdf-footer-text', (footer.textContent || '').replace(/\s+/g, ' ').trim());
        footer.style.display = 'none';
    });
    root.style.height = limit + 'px';
    root.style.minHeight = '0';
    root.style.overflow = 'hidden';
    return needed;
}

/** Draw "building · page n of m" into the bottom margin of every page. Canvas text shapes Arabic with the bundled Cairo font. */
function drawReportPdfPageNumbers(pdf, paper, buildingName, extraFooterLine) {
    const total = pdf.internal.getNumberOfPages();
    const widthMm = paper.w - 2 * REPORT_EXPORT_MARGIN_MM;
    const heightMm = 6;
    // الشريط لازم يبدأ من قاع مساحة المحتوى بالظبط. قبل كده كان بيبدأ 0.5مم جوه المحتوى،
    // فكان بيغطي آخر سطر في آخر صفحة (سطر الملاحظة) ويخفي سطر الفوتر اللي تحته.
    const pageHeightMm = pdf.internal && pdf.internal.pageSize && typeof pdf.internal.pageSize.getHeight === 'function'
        ? pdf.internal.pageSize.getHeight()
        : paper.h;
    const pxPerMm = 12;
    for (let page = 1; page <= total; page += 1) {
        const canvas = document.createElement('canvas');
        canvas.width = widthMm * pxPerMm;
        canvas.height = heightMm * pxPerMm;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = REPORT_PDF_PALETTE.surface;
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = REPORT_PDF_PALETTE.faint;
        ctx.font = '600 ' + Math.round(2.9 * pxPerMm) + 'px Cairo, Arial, sans-serif';
        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const name = String(buildingName || 'Manzil');
        const extra = extraFooterLine ? '  •  ' + extraFooterLine : '';
        ctx.fillText(name + '  •  صفحة ' + page + ' من ' + total + extra, canvas.width / 2, canvas.height / 2);
        pdf.setPage(page);
        pdf.addImage(canvas.toDataURL('image/png'), 'PNG', REPORT_EXPORT_MARGIN_MM, pageHeightMm - REPORT_EXPORT_MARGIN_MM, widthMm, heightMm);
    }
}

/**
 * Render a mounted report sheet to a PDF blob: fonts loaded first, rows never cut,
 * table headers repeated, page numbers and the building name in every footer.
 * @param {HTMLElement} root
 * @param {string} filename
 * @param {{key: string, w: number, h: number}} [paperOverride]
 * @returns {Promise<Blob>}
 */
/**
 * html2canvas cannot parse computed colors written as color(srgb ...) (what color-mix() resolves to).
 * Before rendering, rewrite every such computed color on the export tree to plain rgba() inline.
 * @param {HTMLElement} root
 */
function flattenReportPdfColors(root) {
    if (!root || typeof getComputedStyle !== 'function' || typeof document === 'undefined') return 0;
    const canvas = document.createElement('canvas');
    canvas.width = 1; canvas.height = 1;
    const ctx = canvas.getContext && canvas.getContext('2d', { willReadFrequently: true });
    const toRgba = value => {
        if (!ctx) return 'rgba(0,0,0,0)';
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = 'rgba(0, 0, 0, 1)';
        ctx.fillStyle = value;
        ctx.fillRect(0, 0, 1, 1);
        const px = ctx.getImageData(0, 0, 1, 1).data;
        return 'rgba(' + px[0] + ',' + px[1] + ',' + px[2] + ',' + (Math.round(px[3] / 255 * 1000) / 1000) + ')';
    };
    const colorProps = ['color', 'backgroundColor', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor', 'outlineColor', 'textDecorationColor', 'fill', 'stroke'];
    const cssName = prop => prop.replace(/[A-Z]/g, ch => '-' + ch.toLowerCase());
    let fixed = 0;
    /** @type {HTMLElement[]} */ ([root, ...Array.from(root.querySelectorAll('*'))]).forEach(el => {
        const style = getComputedStyle(el);
        colorProps.forEach(prop => {
            const value = style[prop];
            if (value && value.indexOf('color(') !== -1) { el.style.setProperty(cssName(prop), toRgba(value), 'important'); fixed += 1; }
        });
        ['boxShadow', 'textShadow', 'backgroundImage'].forEach(prop => {
            const value = style[prop];
            if (value && value.indexOf('color(') !== -1) { el.style.setProperty(cssName(prop), 'none', 'important'); fixed += 1; }
        });
    });
    // Pseudo-elements (::before / ::after) cannot take inline styles, so rewrite them through one scoped rule each.
    const rules = [];
    /** @type {HTMLElement[]} */ (Array.from(root.querySelectorAll('*'))).forEach((el, index) => {
        ['::before', '::after'].forEach(pseudo => {
            const style = getComputedStyle(el, pseudo);
            const declarations = [];
            ['backgroundColor', 'color', 'borderTopColor', 'borderRightColor', 'borderBottomColor', 'borderLeftColor'].forEach(prop => {
                const value = style[prop];
                if (value && value.indexOf('color(') !== -1) declarations.push(cssName(prop) + ':' + toRgba(value) + ' !important');
            });
            ['boxShadow', 'backgroundImage'].forEach(prop => {
                const value = style[prop];
                if (value && value.indexOf('color(') !== -1) declarations.push(cssName(prop) + ':none !important');
            });
            if (!declarations.length) return;
            el.setAttribute('data-pdf-flat', String(index));
            rules.push('[data-pdf-flat="' + index + '"]' + pseudo + '{' + declarations.join(';') + '}');
            fixed += declarations.length;
        });
    });
    if (rules.length) {
        const sheet = document.createElement('style');
        sheet.textContent = rules.join('\n');
        root.insertBefore(sheet, root.firstChild);
    }
    return fixed;
}

/** html2canvas works on its own copy of the sheet; flatten color() values on that copy too. */
function flattenReportCloneColors(cloned) {
    const holder = cloned && cloned.querySelector ? cloned.querySelector('.html2pdf__overlay') : null;
    if (holder) flattenReportPdfColors(/** @type {HTMLElement} */ (holder));
}

/**
 * الورق بيتطبع للمالك وللتصدير، فكل أرقامه لاتينية زي ملف Excel: الأرقام العربية-الهندية،
 * والفواصل «٬» و«٫»، وعلامة النسبة «٪» بتتحوّل عند حدود المستند — تصدير PDF وصفحة الطباعة.
 * التحويل هنا مش في كل فورمتر، عشان أي نص بيتحسب وقت بناء الموديل (زي سطر مطابقة أو وصف
 * مقارنة) يتغطّى كمان، ومفيش تقرير بيفلت. الشاشة برّه المستند ما بتتغيّرش خالص.
 */
const PAPER_SEPARATORS = { '٬': ',', '٫': '.', '٪': '%' };
const PAPER_DIGITS = '٠١٢٣٤٥٦٧٨٩';
function paperSeparatorText(value) {
    return String(value ?? '')
        .replace(/[\u0660-\u0669]/g, digit => String(digit.charCodeAt(0) - 0x0660))
        .replace(/[٬٫٪]/g, separator => PAPER_SEPARATORS[separator]);
}
/** @returns {{node: Text, value: string}[]} النصوص اللي اتغيّرت، عشان الطباعة ترجّعها زي ما كانت. */
function normalizeReportPaperSeparators(root) {
    if (!root || typeof document === 'undefined' || typeof document.createTreeWalker !== 'function') return [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const changed = [];
    nodes.forEach(function (node) {
        const value = node.nodeValue || '';
        const next = paperSeparatorText(value);
        if (next !== value) { changed.push({ node, value }); node.nodeValue = next; }
    });
    return changed;
}

async function renderReportRootToPdfBlob(root, filename, paperOverride) {
    // ورقة بارتفاع صفر (ورقة position:fixed مش متحوّلة لـstage عادي) بتطلع PDF صفحة فاضية فيها
    // التذييل بس، والفحص القديم كان بيمرّرها لأن حجم الملف أكبر من ١٠٠ بايت. نقيس الورقة نفسها.
    const sheetHasText = String(root.textContent || '').trim().length > 50;
    const sheetHeight = root.getBoundingClientRect().height;
    if (sheetHasText && sheetHeight < 100) throw new Error('report_pdf_sheet_empty');
    const paper = paperOverride || reportPaperForRoot(root);
    normalizeReportPaperSeparators(root);
    flattenReportPdfColors(root);
    await loadReportPdfFonts();
    paginateReportRoot(root, reportPdfPagePx(root, paper));
    const buildingName = typeof state !== 'undefined' && state ? state.buildingName : '';
    return window.html2pdf().set({
        margin: REPORT_EXPORT_MARGIN_MM,
        filename,
        image: { type: 'jpeg', quality: 0.98 },
        html2canvas: { scale: REPORT_PDF_CANVAS_SCALE, useCORS: true, backgroundColor: REPORT_PDF_PALETTE.surface, logging: false, onclone: flattenReportCloneColors },
        jsPDF: reportExportJsPdfOptions(paper),
        pagebreak: { mode: ['css'] }
    }).from(root).toPdf().get('pdf').then(function (pdf) {
        drawReportPdfPageNumbers(pdf, paper, buildingName, root.getAttribute('data-pdf-footer-text') || '');
    }).outputPdf('blob');
}

function reportExportJsPdfOptions(paperArg) {
    const paper = paperArg || reportExportPaper();
    return { unit: 'mm', format: paper.key.toLowerCase(), orientation: paper.landscape ? 'landscape' : 'portrait' };
}

const REPORT_TEMPLATE_TABS = {
    landlord: { preset: '', apply: () => invalidateLandlordReportPreview() },
    period: { preset: 'periodReportPreset', apply: () => applyPeriodReportPreset(), range: () => onPeriodReportRangeChange() },
    cashflow: { preset: 'cashFlowPreset', apply: () => applyCashFlowPreset(), range: () => onCashFlowRangeChange() },
    collections: { preset: 'collectionsPreset', apply: () => applyCollectionsPreset(), range: () => onCollectionsRangeChange() },
    expenses: { preset: '', apply: () => invalidateExpensesReportPreview() },
    adjustments: { preset: '', apply: () => invalidateAdjustmentsReportPreview() },
    statement: { preset: '', apply: () => invalidateResidentStatementPreview() },
    apartments: { preset: 'apartmentsReportPreset', apply: () => applyApartmentsPreset(), range: () => onApartmentsRangeChange() },
    monthlyClose: { preset: '', apply: () => invalidateMonthlyClosePreview() },
    arrears: { preset: '', apply: () => renderArrearsReport() }
};

function getReportTemplatePanelId(tab) { return 'reportTemplates-' + tab; }

function renderReportTemplateList(tab) {
    const panel = document.getElementById(getReportTemplatePanelId(tab));
    if (!panel) return;
    const templates = typeof getTemplatesForReport === 'function' ? getTemplatesForReport(tab) : [];
    const count = panel.querySelector('[data-report-template-count]');
    if (count) count.textContent = templates.length ? '(' + templates.length + ')' : '';
    const list = panel.querySelector('[data-report-template-list]');
    if (!list) return;
    if (!templates.length) {
        list.innerHTML = '<p class="report-note">لا توجد قوالب بعد. اضبط الفلاتر ثم احفظها باسم تعرفه، مثل «تحصيل الربع الأول».</p>';
        return;
    }
    list.innerHTML = '<div class="report-list">' + templates.map(tpl => `
        <div class="report-list-row report-template-row">
            <span class="report-list-title">${esc(tpl.name)}</span>
            <span class="report-template-actions">
                <button type="button" class="report-action report-action-sm" data-report-template-apply="${esc(tpl.id)}" aria-label="تطبيق القالب ${esc(tpl.name)}"><i class="fa-solid fa-play" aria-hidden="true"></i> تطبيق</button>
                <button type="button" class="report-action report-action-sm report-action-danger" data-report-template-delete="${esc(tpl.id)}" aria-label="حذف القالب ${esc(tpl.name)}"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
            </span>
        </div>`).join('') + '</div>';
}

/** يضيف لوحة القوالب بجوار فلاتر كل تقرير مرة واحدة، ثم يحدّث قوائمها. */
function initReportTemplatesUI() {
    if (typeof document === 'undefined') return;
    Object.keys(REPORT_TEMPLATE_TABS).forEach(tab => {
        const summary = document.querySelector(`[data-report-filter-summary="${tab}"]`);
        if (!summary) return;
        if (!document.getElementById(getReportTemplatePanelId(tab))) {
            const anchor = summary.closest('.report-toolbar') || summary;
            const details = document.createElement('details');
            details.id = getReportTemplatePanelId(tab);
            details.className = 'report-note-fold report-template-fold no-print';
            details.setAttribute('data-report-templates', tab);
            details.innerHTML = `
                <summary class="report-note-summary">قوالب جاهزة <span data-report-template-count></span></summary>
                <div class="report-note report-template-body">
                    <div class="report-template-save">
                        <input type="text" maxlength="${REPORT_TEMPLATE_NAME_MAX}" data-report-template-name aria-label="اسم القالب" placeholder="اسم القالب" autocomplete="off" class="report-control app-input border">
                        <button type="button" class="report-action report-action-sm" data-report-template-save><i class="fa-solid fa-bookmark" aria-hidden="true"></i> حفظ الفلاتر الحالية</button>
                    </div>
                    <div data-report-template-list></div>
                </div>`;
            anchor.insertAdjacentElement('afterend', details);
        }
        renderReportTemplateList(tab);
    });
}

const REPORT_LIVE_TABS = ['landlord', 'period', 'cashflow', 'collections', 'expenses', 'adjustments', 'statement', 'apartments'];
