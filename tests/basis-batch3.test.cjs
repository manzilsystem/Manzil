// الدفعة ٣: تقرير المتأخرات لازم يطبع أساسه باسمه وشرحه في رأس الشاشة وفي رأس الـPDF،
// من غير ما يتغيّر أي رقم. الشاهد على الرقم: موديل التقرير نفسه واللي بيظهر في المخرجات.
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
    'js/render.js'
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
        { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 60, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-02-05' }
    ],
    expenses: [],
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
    formatOverdueDuration: days => `${days} يوم`,
    displayPersonName: name => String(name || ''),
    toArabicDigits: value => String(value ?? ''),
    arabicCount: (count, forms) => `${count} ${(forms && forms[0]) || ''}`,
    monthsText: count => `${count} شهر`,
    APARTMENT_FORMS: ['شقة', 'شقتين', 'شقق'],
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
        state, buildArrearsReport, renderArrearsReportHtml, renderArrearsPdfHtml, reportBasisLine, REPORT_BASIS
    })`,
    sandbox,
    { filename: 'basis-batch3.js' }
);

Object.assign(api.state, fake);

test('arrears: the basis line names its basis and explains it on screen and in the PDF', () => {
    const report = api.buildArrearsReport({});
    assert.ok(report, 'the report builds');
    const filters = { fromMonth: '', toMonth: '', status: 'all', residentId: '' };
    const screen = api.renderArrearsReportHtml(report, filters) || '';
    const pdf = api.renderArrearsPdfHtml(report) || '';
    assert.ok(screen.includes('الأساس: استحقاق ومديونية'), 'screen header names the basis');
    assert.ok(screen.includes('يقيس المتأخرات من الاشتراكات المستحقة، مش النقدية'), 'screen header explains it');
    assert.ok(pdf.includes('الأساس: استحقاق ومديونية'), 'PDF header names the basis');
    assert.ok(pdf.includes('يقيس المتأخرات من الاشتراكات المستحقة، مش النقدية'), 'PDF header explains it');
    assert.equal(screen.split('الأساس: استحقاق ومديونية').length - 1, 1, 'the line prints once on screen');
    assert.equal(pdf.split('الأساس: استحقاق ومديونية').length - 1, 1, 'the line prints once in the PDF');
});

test('arrears: the numbers do not move', () => {
    const report = api.buildArrearsReport({});
    const filters = { fromMonth: '', toMonth: '', status: 'all', residentId: '' };
    const screen = api.renderArrearsReportHtml(report, filters) || '';
    const pdf = api.renderArrearsPdfHtml(report) || '';
    // الإجمالي اللي في الموديل = مجموع مبالغ الشهور غير المسددة لنفس الشقق.
    const modelTotal = report.residents.reduce((sum, item) =>
        sum + item.unpaidMonths.reduce((inner, month) => inner + (Number(month.amount) || 0), 0), 0);
    assert.equal(Number(report.totalDebt.toFixed(2)), Number(modelTotal.toFixed(2)), 'the model total is the sum of its rows');
    // الأرقام ممكن تطلع بأرقام عربية أو بفواصل؛ بنقارن القيمة نفسها بعد التطبيع.
    const normalize = html => String(html || '')
        .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
        .replace(/[\u066B\u066C,،\s]/g, '');
    const expected = String(Number(report.totalDebt.toFixed(2))).replace('.', '');
    assert.ok(normalize(screen).includes(expected), 'the screen prints the same total');
    assert.ok(normalize(pdf).includes(expected), 'the PDF prints the same total');
});
