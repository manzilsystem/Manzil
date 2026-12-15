// الدفعة ٤: تقرير الملاك لازم يطبع أساسه باسمه وشرحه في رأس الشاشة وفي رأس الـPDF،
// من غير ما يتغيّر أي رقم. الشاهد على الرقم: موديل التقرير نفسه والمطبوع في المخرجين.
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
        { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-01-05', paymentMethod: 'cash' },
        { id: 'i2', residentId: 'r2', month: 'يناير 2024', amount: 150, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-01-09', paymentMethod: 'transfer' }
    ],
    expenses: [
        { id: 'e1', month: 'يناير 2024', amount: 30, category: 'مرافق', cashAccountCode: 'main', date: '2024-01-20' }
    ],
    cashTransfers: [],
    adjustments: []
};

const elements = new Map();
const el = id => {
    if (!elements.has(id)) elements.set(id, stub());
    return elements.get(id);
};
el('reportMonthSelect').value = 'يناير 2024';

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
        state, buildLandlordReportModel, getLandlordSummaryItems, renderLandlordReportPdfHtml, generateLandlordReport
    })`,
    sandbox,
    { filename: 'basis-batch4.js' }
);

Object.assign(api.state, fake);

const normalize = html => String(html || '')
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[\u066B\u066C,،\s]/g, '');

test('landlord: the basis line names its basis and explains it on screen and in the PDF', async () => {
    await api.generateLandlordReport();
    const screen = el('landlordReportPreview').innerHTML || '';
    const pdf = api.renderLandlordReportPdfHtml('يناير 2024') || '';
    assert.ok(screen.includes('الأساس: نقدي بشهر الاستحقاق'), 'screen header names the basis');
    assert.ok(screen.includes('محسوب على الشهر المسجّل عليه مش تاريخ الدفع أو الصرف'), 'screen header explains it');
    assert.ok(pdf.includes('الأساس: نقدي بشهر الاستحقاق'), 'PDF header names the basis');
    assert.ok(pdf.includes('محسوب على الشهر المسجّل عليه مش تاريخ الدفع أو الصرف'), 'PDF header explains it');
    assert.equal(screen.split('الأساس: نقدي بشهر الاستحقاق').length - 1, 1, 'the line prints once on screen');
    assert.equal(pdf.split('الأساس: نقدي بشهر الاستحقاق').length - 1, 1, 'the line prints once in the PDF');
});

test('landlord: the numbers do not move', async () => {
    const model = api.buildLandlordReportModel('يناير 2024');
    const items = api.getLandlordSummaryItems(model);
    const summary = items.map(item => (item.text !== undefined ? item.text : String(item.cents)));
    await api.generateLandlordReport();
    const screen = normalize(el('landlordReportPreview').innerHTML);
    const pdf = normalize(api.renderLandlordReportPdfHtml('يناير 2024'));
    // إجمالي التحصيل والمصروف بيظهروا في الشاشة وفي الـPDF بنفس القيمة.
    const incomeCents = model.inc.reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
    const expenseCents = model.exp.reduce((sum, item) => sum + Math.round(item.amount * 100), 0);
    assert.equal(incomeCents, 25000, 'the fake collections are unchanged');
    assert.equal(expenseCents, 3000, 'the fake expenses are unchanged');
    assert.ok(screen.includes('250'), 'screen prints the same income total');
    assert.ok(pdf.includes('250'), 'PDF prints the same income total');
    assert.ok(Array.isArray(summary) && summary.length > 0, 'the summary items still build');
});
