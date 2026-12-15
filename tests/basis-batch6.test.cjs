// الدفعة ٥ و٦: تقرير المصروفات وتقرير الإعفاءات والتخفيضات — الأساس باسمه وشرحه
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
    'js/reports.js'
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
    children: [], parentElement: null, firstElementChild: null
});

const fake = {
    buildingName: 'عمارة الاختبار',
    managerName: 'مدير الاختبار',
    startingBalance: 1000,
    residents: [
        { id: 'r1', apartmentNumber: '3', name: 'أحمد', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' },
        { id: 'r2', apartmentNumber: '5', name: 'سارة', monthlyAmount: 200, createdAt: '2024-01-01T00:00:00.000Z' }
    ],
    income: [
        { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-01-05' },
        { id: 'i2', residentId: 'r2', month: 'فبراير 2024', amount: 200, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-02-05' }
    ],
    expenses: [
        { id: 'e1', month: 'يناير 2024', amount: 30, category: 'مرافق', cashAccountCode: 'main', date: '2024-01-20', title: 'كهرباء' },
        { id: 'e2', month: 'يناير 2024', amount: 20, category: 'صيانة', cashAccountCode: 'main', date: '2024-01-25', title: 'سباكة' },
        { id: 'e3', month: 'فبراير 2024', amount: 50, category: 'مرافق', cashAccountCode: 'main', date: '2024-02-20', title: 'غاز' }
    ],
    cashTransfers: [],
    adjustments: [
        { id: 'a1', residentId: 'r1', kind: 'waiver', amount: 40, effectiveMonth: '2024-01', createdAt: '2024-01-10T00:00:00.000Z', note: 'إعفاء' },
        { id: 'a2', residentId: 'r2', kind: 'discount', amount: 60, effectiveMonth: '2024-02', createdAt: '2024-02-10T00:00:00.000Z', note: 'تخفيض' }
    ]
};

const elements = new Map();
const el = id => {
    if (!elements.has(id)) elements.set(id, stub());
    return elements.get(id);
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
    getIncomePaymentMethodLabel: () => 'نقدًا',
    getMonthlyDueAmountForMonth: (resident, month) => {
        const key = monthLabelToKey(month);
        const start = String(resident.createdAt || '').slice(0, 7);
        return key && key.slice(0, 7) >= start ? Number(resident.monthlyAmount) || 0 : 0;
    },
    getMonthOutstanding: () => 0,
    getResidentBillingStartKey: resident => String(resident.createdAt || '').slice(0, 7) + '-01',
    formatApartmentLabel: value => `شقة ${String(value ?? '').trim()}`,
    formatDate: value => String(value || '').slice(0, 10),
    formatDateDmy: value => String(value || '').slice(0, 10),
    masterExportDate: value => String(value || '').slice(0, 10),
    resolveManagerName: () => 'مدير الاختبار',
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
        getElementById: id => el(id),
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
        state, buildExpensesReport, renderExpensesReportHtml, renderExpensesReportPdfHtml,
        buildAdjustmentsReport, renderAdjustmentsReportHtml, renderAdjustmentsReportPdfHtml
    })`,
    sandbox,
    { filename: 'basis-batch56.js' }
);

Object.assign(api.state, fake);

test('adjustments: the basis line names its basis and explains it on screen and in the PDF', () => {
    const report = api.buildAdjustmentsReport('يناير 2024', 'فبراير 2024');
    const screen = api.renderAdjustmentsReportHtml(report) || '';
    const pdf = api.renderAdjustmentsReportPdfHtml(report) || '';
    assert.ok(screen.includes('الأساس: استحقاق ومديونية'), 'screen header names the basis');
    assert.ok(screen.includes('يقيس الإعفاءات والتخفيضات'), 'screen header explains it');
    assert.ok(pdf.includes('الأساس: استحقاق ومديونية'), 'PDF header names the basis');
    assert.ok(pdf.includes('يقيس الإعفاءات والتخفيضات'), 'PDF header explains it');
    assert.equal(screen.split('الأساس: استحقاق ومديونية').length - 1, 1, 'once on screen');
    assert.equal(pdf.split('الأساس: استحقاق ومديونية').length - 1, 1, 'once in the PDF');
});

test('adjustments: the numbers do not move', () => {
    const report = api.buildAdjustmentsReport('يناير 2024', 'فبراير 2024');
    const normalize = html => String(html || '')
        .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
        .replace(/[\u066B\u066C,،\s]/g, '');
    assert.ok(report.totals.amountCents > 0, 'the fake adjustments are counted');
    const total = String(Math.round(Number(report.totals.amountCents) / 100));
    const screen = normalize(api.renderAdjustmentsReportHtml(report));
    const pdf = normalize(api.renderAdjustmentsReportPdfHtml(report));
    assert.ok(screen.includes(total), 'screen prints the same total');
    assert.ok(pdf.includes(total), 'PDF prints the same total');
});
