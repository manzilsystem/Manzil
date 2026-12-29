const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

process.env.TZ = 'UTC';

// تقرير التحصيل: سطر لكل حركة دخل، والأرقام لازم تطابق دخل تقرير الخزنة الرئيسي
// لنفس الفترة ونفس الفلاتر (أساس شهر الاستحقاق)، ومفتاح «يوم الدفع الفعلي» أساس تاني
// مايتجمعش مع الأول.
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const sources = [
    'js/state.js', 'js/reports/core/shared.js', 'js/reports.js', 'js/reports/extended/reports-extended.js',
    'js/reports/extended/reports-insights.js', 'js/reports/extended/reports-annual-summary.js',
    'js/reports/extended/reports-owner-statements.js', 'js/reports/extended/reports-cashbox-forecast.js'
].map(read);

function domStub() {
    return {
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        addEventListener: () => {},
        createElement: () => ({ style: {}, classList: { add: () => {} }, setAttribute: () => {}, appendChild: () => {} }),
        body: { classList: { add: () => {}, remove: () => {}, toggle: () => {} } },
        head: { appendChild: () => {} },
        documentElement: { style: { setProperty: () => {} }, setAttribute: () => {}, dir: 'rtl', lang: 'ar' }
    };
}

function load() {
    const sandbox = {
        Date,
        console,
        setTimeout: () => {},
        document: domStub(),
        window: {},
        localStorage: { getItem: () => null, setItem: () => {} },
        sessionStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
        HTMLSelectElement: class HTMLSelectElement {},
        requireManager: () => true,
        receiptNumberFor: id => (id === 'i1' ? 41 : null),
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
        getIncomePaymentMethodLabel: method => ({ cash: 'نقدًا', wallet: 'محفظة إلكترونية' }[method] || 'غير محدد'),
        formatApartmentLabel: value => `شقة ${String(value ?? '').trim()}`
    };
    return vm.runInNewContext(
        `${sources.join('\n')}\n({
            state, clearReportModelCache, buildCollectionsReport, buildCashFlowReport,
            renderCollectionsReportHtml, REPORT_BASIS
        })`,
        sandbox,
        { filename: 'collections-report.js' }
    );
}

function seed(state) {
    state.buildingName = 'عمارة النور';
    state.managerName = 'المدير';
    state.defaultSubscription = 0;
    state.subscriptionDueDay = 1;
    state.subscriptionGraceDays = 0;
    state.cashAccountBalances = { main: 1000, development: 500, emergency: 0 };
    state.residents = [
        { id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' },
        { id: 'r2', name: 'سارة', apartmentNumber: '5', monthlyAmount: 200, createdAt: '2024-01-01T00:00:00.000Z' }
    ];
    state.income = [
        { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', cashAccountCode: 'main', date: '2024-01-05T09:00:00.000Z', notes: 'إيصال يناير' },
        { id: 'i2', residentId: 'r2', month: 'يناير 2024', amount: 200, purposeCode: 'subscription', paymentMethod: 'wallet', cashAccountCode: 'main', date: '2024-01-06T09:00:00.000Z', notes: '' },
        { id: 'i3', residentId: 'r1', month: 'فبراير 2024', amount: 300, purposeCode: 'development', paymentMethod: 'cash', cashAccountCode: 'development', date: '2024-02-05T09:00:00.000Z', notes: '' },
        { id: 'i4', residentId: 'r1', month: 'فبراير 2024', amount: 40, purposeCode: 'other', paymentMethod: 'cash', cashAccountCode: 'main', date: '2024-02-05T09:00:00.000Z', notes: '' },
        // مدفوعة في مارس لكنها على شهر فبراير: بتفضل فبراير في أساس شهر الاستحقاق
        { id: 'i5', residentId: 'r2', month: 'فبراير 2024', amount: 200, purposeCode: 'subscription', paymentMethod: 'cash', cashAccountCode: 'main', date: '2024-03-02T09:00:00.000Z', notes: '' },
        { id: 'i6', residentId: 'r1', month: 'مارس 2024', amount: -20, purposeCode: 'subscription', paymentMethod: 'cash', cashAccountCode: 'main', date: '2024-03-03T09:00:00.000Z', notes: 'تصحيح' }
    ];
    state.expenses = [];
    state.adjustments = [];
}

test('تقرير التحصيل: الإجمالي = دخل تقرير الخزنة الرئيسي لنفس الفترة', () => {
    const api = load();
    seed(api.state);
    api.clearReportModelCache();
    const master = api.buildCashFlowReport('يناير 2024', 'مارس 2024');
    const report = api.buildCollectionsReport('يناير 2024', 'مارس 2024', { basis: 'due-month' });
    assert.equal(report.totals.totalCents, master.totals.incomeCents);
    assert.equal(report.totals.count, 6);
    assert.equal(report.totals.residentsCount, 2);
    assert.equal(report.totals.averageCents, Math.round(82000 / 6));
});

test('تقرير التحصيل: فلتر الشقة والغرض والصندوق وطريقة الدفع يغيّر الرقم بنفس منطق الخزنة', () => {
    const api = load();
    seed(api.state);
    api.clearReportModelCache();
    const r1 = api.buildCollectionsReport('يناير 2024', 'مارس 2024', { resident: 'r1' });
    assert.equal(r1.totals.totalCents, 10000 + 30000 + 4000 - 2000);
    const development = api.buildCollectionsReport('يناير 2024', 'مارس 2024', { cashAccount: 'development' });
    assert.equal(development.totals.totalCents, 30000);
    const wallet = api.buildCollectionsReport('يناير 2024', 'مارس 2024', { paymentMethod: 'wallet' });
    assert.equal(wallet.totals.totalCents, 20000);
    const other = api.buildCollectionsReport('يناير 2024', 'مارس 2024', { purpose: 'other' });
    assert.equal(other.totals.totalCents, 4000);
});

test('تقرير التحصيل: أساس يوم الدفع الفعلي بينقل الحركة لشهر دفعها وبيعلن نفسه', () => {
    const api = load();
    seed(api.state);
    api.clearReportModelCache();
    const february = api.buildCollectionsReport('فبراير 2024', 'فبراير 2024', { basis: 'due-month' });
    assert.equal(february.totals.totalCents, 30000 + 4000 + 20000);
    const paidInFebruary = api.buildCollectionsReport('فبراير 2024', 'فبراير 2024', { basis: 'paid-date' });
    assert.equal(paidInFebruary.totals.totalCents, 30000 + 4000);
    assert.equal(paidInFebruary.basisLabel, 'يوم الدفع الفعلي');
    const march = api.buildCollectionsReport('مارس 2024', 'مارس 2024', { basis: 'paid-date' });
    assert.equal(march.totals.totalCents, 20000 - 2000);
});

test('تقرير التحصيل: البحث بيطابق الملاحظات واسم الشقة ورقم الإيصال', () => {
    const api = load();
    seed(api.state);
    api.clearReportModelCache();
    assert.equal(api.buildCollectionsReport('يناير 2024', 'مارس 2024', { search: 'إيصال' }).totals.count, 1);
    assert.equal(api.buildCollectionsReport('يناير 2024', 'مارس 2024', { search: 'سارة' }).totals.count, 2);
    assert.equal(api.buildCollectionsReport('يناير 2024', 'مارس 2024', { search: '41' }).totals.count, 1);
    assert.equal(api.buildCollectionsReport('يناير 2024', 'مارس 2024', { search: 'مفيش' }).totals.count, 0);
});

test('تقرير التحصيل: المعاينة بتطبع سطر الأساس وجداول الملخص والتفاصيل', () => {
    const api = load();
    seed(api.state);
    api.clearReportModelCache();
    const report = api.buildCollectionsReport('يناير 2024', 'مارس 2024', {});
    const html = api.renderCollectionsReportHtml(report);
    assert.ok(html.includes('report-preview-basis'));
    assert.ok(html.includes(api.REPORT_BASIS.collections.note));
    assert.ok(html.includes('تفاصيل التحصيلات'));
    assert.ok(html.includes('ملخص لكل شقة'));
    assert.ok(html.includes('إجمالي التحصيل'));
    // رقم الإيصال مطبوع للحركة اللي ليها إيصال، و«—» لغيرها
    assert.ok(html.includes('٤١') || html.includes('41'));
});
