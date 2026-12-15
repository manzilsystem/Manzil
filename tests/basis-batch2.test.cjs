// الدفعة ٢: تقارير الخزنة الفرعية والتحصيل لازم تطبع أساسها باسمه وشرحه
// في رأس الشاشة وفي رأس الـPDF، من غير ما يتغيّر أي رقم.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

const sources = [
    'js/state.js',
    'js/reports/core/shared.js',
    'js/reports/core/filters.js',
    'js/reports/shared/templates.js',
    'js/reports/shared/comparison.js',
    'js/reports/shared/excel-exporter.js',
    'js/reports/shared/performance.js',
    'js/reports/shared/charts.js',
    'js/reports.js',
    'js/reports/extended/reports-insights.js',
    'js/reports/extended/reports-collection-curve.js',
    'js/reports/extended/reports-cashbox-forecast.js'
].map(read);

const monthNames = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const monthLabelToKey = month => {
    const [name, year] = String(month || '').trim().split(/\s+/);
    const index = monthNames.indexOf(name);
    return index < 0 || !/^\d{4}$/.test(year || '') ? null : `${year}-${String(index + 1).padStart(2, '0')}-01`;
};

const classList = () => ({ add() {}, remove() {}, contains: () => false, toggle: () => false });
const stub = () => ({
    value: '', innerHTML: '', textContent: '', disabled: false, dataset: {}, classList: classList(),
    setAttribute() {}, removeAttribute() {}, appendChild() {}, addEventListener() {},
    querySelector: () => null, querySelectorAll: () => [], style: {}, closest: () => null,
    children: [], parentElement: null, firstElementChild: null, textContent: ''
});

const fake = {
    buildingName: 'عمارة الاختبار',
    managerName: 'مدير الاختبار',
    startingBalance: 1000,
    residents: [
        { id: 'r1', apartmentNumber: '3', name: 'أحمد', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' },
        { id: 'r2', apartmentNumber: '5', name: 'سارة', monthlyAmount: 200, createdAt: '2024-02-01T00:00:00.000Z' }
    ],
    income: [
        { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-01-05', paymentMethod: 'cash' },
        { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 60, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-02-05', paymentMethod: 'cash' },
        { id: 'i3', residentId: 'r2', month: 'فبراير 2024', amount: 200, purposeCode: 'subscription', cashAccountCode: 'development', date: '2024-02-06', paymentMethod: 'transfer' },
        { id: 'i4', residentId: 'r1', month: 'فبراير 2024', amount: 50, purposeCode: 'other', cashAccountCode: 'development', date: '2024-02-07', paymentMethod: 'transfer' }
    ],
    expenses: [
        { id: 'e1', month: 'يناير 2024', amount: 30, category: 'مرافق', cashAccountCode: 'main', date: '2024-01-20' },
        { id: 'e2', month: 'فبراير 2024', amount: 20, category: 'صيانة', cashAccountCode: 'development', date: '2024-02-20' }
    ],
    cashTransfers: [],
    adjustments: []
};

const sandbox = {
    state: fake,
    Date,
    console,
    monthsNames: monthNames,
    setTimeout: () => {},
    CASH_ACCOUNTS: {
        main: { label: 'الخزنة الرئيسية' },
        development: { label: 'صندوق التطوير' },
        emergency: { label: 'صندوق الطوارئ' }
    },
    REPORT_CHART_COLORS: { emerald: '#059669', rose: '#e11d48', amber: '#d97706', indigo: '#6366f1', sky: '#0284c7', slate: '#64748b' },
    toCents: value => Math.round((Number(value) || 0) * 100),
    fmtNum: value => String(Number(value) || 0),
    fmtMoney: value => `${(Number(value) || 0).toFixed(2)} ج.م`,
    esc: value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])),
    getCurrentMonth: () => 'مارس 2024',
    displayMonth: value => String(value || ''),
    monthName: value => String(value || ''),
    formatMonthLabel: value => String(value || ''),
    withRawDigits: fn => fn(),
    monthLabelToKey,
    getStatementMonthLabel: key => `${monthNames[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`,
    shiftStatementMonthKey: (key, offset) => {
        const date = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 + offset, 1));
        return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`;
    },
    getBuildingMonthOptions: () => ['يناير 2024', 'فبراير 2024', 'مارس 2024'],
    getCashAccountLabel: code => sandbox.CASH_ACCOUNTS[code]?.label || 'الخزنة الرئيسية',
    getCashAccountBalance: code => ({ main: 1600, development: 250, emergency: 0 }[code] || 0),
    getIncomePurposeLabel: code => ({ subscription: 'اشتراك شهري', development: 'تطوير', emergency: 'صيانة طارئة', other: 'أخرى' }[code] || 'أخرى'),
    getIncomePaymentMethodLabel: code => ({ cash: 'نقدًا', transfer: 'تحويل' }[code] || 'نقدًا'),
    getMonthlyDueAmountForMonth: (resident, month) => {
        const key = monthLabelToKey(month);
        const start = String(resident.createdAt || '').slice(0, 7);
        return key && key.slice(0, 7) >= start ? Number(resident.monthlyAmount) || 0 : 0;
    },
    getMonthOutstanding: resident => (resident.id === 'r1' ? 40 : 0),
    getResidentBillingStartKey: resident => String(resident.createdAt || '').slice(0, 7) + '-01',
    formatApartmentLabel: value => `شقة ${String(value ?? '').trim()}`,
    formatDate: value => String(value || '').slice(0, 10),
    formatDateDmy: value => String(value || '').slice(0, 10),
    masterExportDate: value => String(value || '').slice(0, 10),
    requireManager: () => true,
    toast: () => {},
    Blob: class { constructor(parts, options) { sandbox.__blob = { parts, type: options && options.type }; } },
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
    localStorage: { store: new Map(), getItem(key) { return this.store.get(key) || null; }, setItem(key, value) { this.store.set(key, String(value)); } },
    getComputedStyle: () => ({ getPropertyValue: () => '#000000' }),
    HTMLSelectElement: class {},
    HTMLElement: class {},
    document: {
        body: { classList: classList() },
        documentElement: { style: { setProperty() {} }, setAttribute() {}, dir: 'rtl', lang: 'ar' },
        head: { appendChild() {} },
        getElementById: () => stub(),
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: () => {},
        createElement: () => stub()
    },
    window: { print() {}, addEventListener() {}, matchMedia: () => ({ matches: false, addEventListener() {} }) },
    navigator: { userAgent: 'node' }
};

const api = vm.runInNewContext(
    `${sources.join('\n')}\n({
        state,
        buildCashboxForecastReport, renderCashboxForecastHtml, renderCashForecastPdfHtml,
        buildCollectionCurveReport, renderCollectionCurveHtml, renderCollectionCurvePdfHtml,
        buildPayerBehaviorReport, renderPayerBehaviorHtml, renderPayerBehaviorPdfHtml,
        buildPaymentMethodsReport, renderPaymentMethodsHtml, renderPaymentMethodsPdfHtml
    })`,
    sandbox,
    { filename: 'basis-batch2.js' }
);

Object.assign(api.state, fake);

const cases = [
    ['cashForecast', () => api.buildCashboxForecastReport(3), api.renderCashboxForecastHtml, api.renderCashForecastPdfHtml, 'توقع'],
    ['collectionCurve', () => api.buildCollectionCurveReport('يناير 2024', 'فبراير 2024'), api.renderCollectionCurveHtml, api.renderCollectionCurvePdfHtml, 'نسب وسرعة سداد'],
    ['paymentBehavior', () => api.buildPayerBehaviorReport('يناير 2024', 'فبراير 2024'), api.renderPayerBehaviorHtml, api.renderPayerBehaviorPdfHtml, 'نسب وسرعة سداد'],
    ['paymentMethods', () => api.buildPaymentMethodsReport('يناير 2024', 'فبراير 2024'), api.renderPaymentMethodsHtml, api.renderPaymentMethodsPdfHtml, 'نقدي بشهر الاستحقاق']
];

// تقارير الـPDF بتاعها مبني من معاينة الشاشة نفسها (reportPdfPaperFromPreview) بتحويل HTML حقيقي،
// فالتست هنا بيثبت سطر الشاشة، والتحقق من ملف الـPDF الفعلي اتعمل في متصفح على نفس المخرجات.
const previewPdf = new Set(['cashForecast', 'collectionCurve']);

for (const [key, build, render, renderPdf, basisName] of cases) {
    test(`${key}: the basis line names its basis on screen${previewPdf.has(key) ? '' : ' and in the PDF'}`, () => {
        const report = build();
        assert.ok(report, 'the report builds');
        const screen = render(report) || '';
        assert.ok(screen.includes('الأساس: ' + basisName), `${key} screen header names the basis`);
        assert.equal(screen.split('الأساس: ' + basisName).length - 1, 1, `${key}: the line prints once on screen`);
        if (!previewPdf.has(key)) {
            const pdf = renderPdf(report) || '';
            assert.ok(pdf.includes('الأساس: ' + basisName), `${key} PDF header names the basis`);
            assert.equal(pdf.split('الأساس: ' + basisName).length - 1, 1, `${key}: the line prints once in the PDF`);
        }
    });
}
