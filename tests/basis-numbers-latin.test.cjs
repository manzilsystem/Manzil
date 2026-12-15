// دفعة الأرقام: الـPDF لاتيني بالكامل، والشاشة تفضل عربي-هندي. نفس القيم، شكل مختلف بس.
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
    'js/reports/extended/reports-extended.js',
    'js/reports/extended/reports-annual-summary.js',
    'js/reports/extended/reports-owner-statements.js'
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
        { id: 'i2', residentId: 'r2', month: 'يناير 2024', amount: 150, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-01-09' },
        { id: 'i3', residentId: 'r1', month: 'فبراير 2024', amount: 60, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-02-05' }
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
        state, withRawDigits, formatDate, formatDateTime, compareFormatNumber, compareFormatMoney, fmtMoney, paperSeparatorText, buildOperatingProfitReport, renderOperatingProfitPdfHtml,
        buildResidentStatement, renderResidentStatementHtml, renderResidentStatementPdfHtml
    })`,
    sandbox,
    { filename: 'numbers-latin.js' }
);
Object.assign(api.state, fake);

const AR_DIGITS = /[\u0660-\u0669]/;
const AR_MARKS = /[\u066A-\u066C]/;
const LAT_DIGITS = /[0-9]/;

test('التواريخ: عربي-هندي على الشاشة، لاتيني جوّه مستند', () => {
    const screen = api.formatDate('2024-01-05');
    const doc = api.withRawDigits(() => api.formatDate('2024-01-05'));
    assert.ok(AR_DIGITS.test(screen), 'الشاشة عربي-هندي: ' + screen);
    assert.ok(!AR_DIGITS.test(doc), 'المستند لاتيني: ' + doc);
    assert.ok(LAT_DIGITS.test(doc), 'المستند فيه أرقام لاتينية: ' + doc);
});

test('التاريخ والوقت: نفس القاعدة', () => {
    const screen = api.formatDateTime('2024-01-05T09:30:00.000Z');
    const doc = api.withRawDigits(() => api.formatDateTime('2024-01-05T09:30:00.000Z'));
    assert.ok(AR_DIGITS.test(screen), 'الشاشة عربي-هندي: ' + screen);
    assert.ok(!AR_DIGITS.test(doc), 'المستند لاتيني: ' + doc);
});

test('أرقام المقارنة: عربي على الشاشة، لاتيني في المستند', () => {
    const screenNum = api.compareFormatNumber(3190);
    const docNum = api.withRawDigits(() => api.compareFormatNumber(3190));
    const docMoney = api.withRawDigits(() => api.compareFormatMoney(1540.5));
    assert.ok(AR_DIGITS.test(screenNum) && AR_MARKS.test(screenNum), 'الشاشة ٣٬١٩٠: ' + screenNum);
    assert.equal(docNum, '3,190', 'المستند 3,190');
    assert.equal(docMoney, '1,540.50', 'المستند 1,540.50');
});

test('كشف حساب مالك: صفر أرقام عربي-هندية في الـPDF، والشاشة زي ما هي', () => {
    const statement = api.buildResidentStatement('r1');
    const pdf = api.renderResidentStatementPdfHtml(statement);
    const screen = api.renderResidentStatementHtml(statement);
    const pdfAr = (pdf.match(/[\u0660-\u0669\u066A-\u066C]/g) || []);
    assert.deepEqual(pdfAr, [], 'الـPDF مفيهوش أي عربي-هندي');
    assert.ok(AR_DIGITS.test(screen), 'الشاشة لسه عربي-هندي');
});

test('كشف حساب مالك: القيم زي ما هي بعد تغيير الشكل', () => {
    const statement = api.buildResidentStatement('r1');
    const pdf = api.renderResidentStatementPdfHtml(statement);
    const due = api.withRawDigits(() => api.fmtMoney(statement.totals.dueCents / 100));
    assert.ok(pdf.includes(due), 'إجمالي المستحق مطابق للموديل: ' + due);
});

test('حدود المستند: الأرقام والفواصل وعلامة النسبة كلها بتتحوّل لاتيني', () => {
    assert.equal(api.paperSeparatorText('٣٬١٩٠٫٥٠ ج.م · ٦١٪'), '3,190.50 ج.م · 61%');
    assert.equal(api.paperSeparatorText('لا شيء'), 'لا شيء', 'النص من غير أرقام ما بيتغيّرش');
});

test('الربح التشغيلي: نص المطابقة بيتحسب قبل الـPDF، والسطر النهائي لاتيني', () => {
    const model = api.buildOperatingProfitReport('يناير 2024', 'ديسمبر 2026');
    assert.ok(/[\u0660-\u0669\u066A-\u066C]/.test(model.reconciliationLine), 'الموديل نفسه عربي-هندي');
    const paper = api.paperSeparatorText(api.renderOperatingProfitPdfHtml(model).replace(/<[^>]*>/g, ' '));
    assert.deepEqual(paper.match(/[\u0660-\u0669\u066A-\u066C]/g) || [], [], 'الورق مفيهوش أي عربي-هندي');
});
