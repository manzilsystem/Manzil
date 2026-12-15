const assert = require('node:assert/strict');
const manzilLoaderSource = require('node:fs').readFileSync(require('node:path').join(__dirname, '..', 'js', 'state.js'), 'utf8');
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
const digitHelpers = require('./helpers/digits.cjs');

const reportsSource = __readReportsBundle();
const insightsSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'reports', 'extended', 'reports-insights.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
const renderSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'render.js'), 'utf8');
const template = fs.readFileSync(path.join(__dirname, '..', 'src', 'index.template.html'), 'utf8');
const monthNames = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function monthLabelToKey(month) {
    const [name, year] = String(month || '').trim().split(/\s+/);
    const index = monthNames.indexOf(name);
    return index < 0 || !/^\d{4}$/.test(year || '') ? null : `${year}-${String(index + 1).padStart(2, '0')}-01`;
}

function shiftMonth(key, offset) {
    const date = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 + offset, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-01`;
}

const MS_PER_DAY = 86400000;

function loadInsights(overrides = {}) {
    const elements = {
        paymentMethodsFromMonth: { value: '' },
        paymentMethodsToMonth: { value: '' },
        paymentMethodsMethod: { value: '' },
        paymentMethodsPreview: { innerHTML: '', dataset: {} },
        insightsPaymentMethodsChartContainer: {},
        paymentMethodsPrintBtn: { disabled: true },
        paymentMethodsPdfBtn: { disabled: true },
        paymentMethodsCsvBtn: { disabled: true },
        paymentMethodsExcelBtn: { disabled: true },
        expenseVarianceFromMonth: { value: '' },
        expenseVarianceToMonth: { value: '' },
        expenseVarianceCategory: { value: '' },
        expenseVariancePreview: { innerHTML: '', dataset: {} },
        insightsExpenseVarianceChartContainer: {},
        expenseVariancePrintBtn: { disabled: true },
        expenseVariancePdfBtn: { disabled: true },
        expenseVarianceCsvBtn: { disabled: true },
        expenseVarianceExcelBtn: { disabled: true },
        paymentBehaviorResident: { value: '' },
        paymentBehaviorPreview: { innerHTML: '', dataset: {} },
        insightsPaymentBehaviorChartContainer: {},
        paymentBehaviorPrintBtn: { disabled: true },
        paymentBehaviorPdfBtn: { disabled: true },
        paymentBehaviorCsvBtn: { disabled: true },
        paymentBehaviorExcelBtn: { disabled: true },
        printBuildingTitle: { textContent: '' },
        printBuildingMeta: { textContent: '' }
    };
    const state = {
        buildingName: 'عمارة النور',
        managerName: 'المدير',
        subscriptionDueDay: 5,
        subscriptionGraceDays: 10,
        residents: [
            { id: 'r1', apartmentNumber: '3', name: 'أحمد', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' },
            { id: 'r2', apartmentNumber: '5', name: 'سارة', monthlyAmount: 200, createdAt: '2024-01-01T00:00:00.000Z' },
            { id: 'r3', apartmentNumber: '7', name: 'خالد', monthlyAmount: 150, createdAt: '2024-01-01T00:00:00.000Z' }
        ],
        income: [
            { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription', date: '2024-01-10T12:00:00' },
            { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 100, purposeCode: 'subscription', date: '2024-02-20T12:00:00' },
            { id: 'i3', residentId: 'r2', month: 'يناير 2024', amount: 200, purposeCode: 'subscription', date: '2024-01-30T12:00:00' },
            { id: 'i4', residentId: 'r2', month: 'فبراير 2024', amount: 200, purposeCode: 'subscription', date: '2024-02-28T12:00:00' },
            { id: 'i5', residentId: 'r2', month: 'مارس 2024', amount: 200, purposeCode: 'subscription', date: '2024-03-20T12:00:00' },
            { id: 'i6', residentId: 'r3', month: 'يناير 2024', amount: 150, purposeCode: 'subscription', date: '2024-01-05T12:00:00' },
            { id: 'i7', residentId: 'r3', month: 'فبراير 2024', amount: 150, purposeCode: 'subscription', date: '2024-02-05T12:00:00' },
            { id: 'i8', residentId: 'r3', month: 'مارس 2024', amount: 150, purposeCode: 'subscription', date: '2024-03-05T12:00:00' }
        ],
        expenses: [],
        adjustments: [],
        ...overrides
    };
    const calls = { downloads: [], excels: [], pdfs: [], charts: [], printed: false, events: [] };
    // نفس قاعدة state.js: التأخير يبدأ بعد يوم الاستحقاق + السماح، بالتوقيت المحلي.
    const dueDeadline = monthLabel => {
        const key = monthLabelToKey(monthLabel);
        if (!key) return null;
        const dueDay = Math.min(28, Math.max(1, Number(state.subscriptionDueDay) || 1));
        const graceDays = Math.min(31, Math.max(0, Number(state.subscriptionGraceDays) || 0));
        return new Date(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, dueDay + graceDays + 1);
    };
    const sandbox = {
        state,
        Date,
        console,
        monthsNames: monthNames,
        setTimeout: () => {},
        toCents: value => Math.round((Number(value) || 0) * 100),
        ...digitHelpers, fmtNum: value => String(Number(value) || 0),
        fmtMoney: value => `${Number(value) || 0} ج.م`,
        esc: value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])),
        getCurrentMonth: () => 'مارس 2024',
        monthLabelToKey,
        getStatementMonthLabel: key => `${monthNames[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`,
        shiftStatementMonthKey: shiftMonth,
        getBuildingMonthOptions: () => ['يناير 2024', 'فبراير 2024', 'مارس 2024'],
        getResidentBillingStartKey: resident => String(resident.createdAt || '').slice(0, 7) + '-01',
        getMonthlyDueAmountForMonth: (resident, month) => {
            const key = monthLabelToKey(month);
            const start = String(resident.createdAt || '').slice(0, 7);
            return key && key.slice(0, 7) >= start ? Number(resident.monthlyAmount) || 0 : 0;
        },
        isSubscriptionMonthOverdue: (monthLabel, now) => {
            const deadline = dueDeadline(monthLabel);
            const current = now instanceof Date ? now : new Date(now);
            return Boolean(deadline && Number.isFinite(current.getTime()) && current >= deadline);
        },
        getSubscriptionOverdueDays: (monthLabel, now) => {
            const deadline = dueDeadline(monthLabel);
            const current = now instanceof Date ? now : new Date(now);
            if (!deadline || !Number.isFinite(current.getTime()) || current < deadline) return 0;
            return Math.floor((current.getTime() - deadline.getTime()) / MS_PER_DAY) + 1;
        },
        getIncomePurposeFormCode: purpose => (purpose === 'subscription' ? 'subscription' : 'other'),
        normalizeIncomePurpose: purpose => (['subscription', 'development', 'services', 'other'].includes(String(purpose || '').trim()) ? String(purpose).trim() : 'subscription'),
        getIncomePaymentMethodLabel: method => ({ cash: 'نقدًا', wallet: 'محفظة إلكترونية', instapay: 'InstaPay', bank_transfer: 'تحويل بنكي' }[method] || 'غير محدد'),
        formatApartmentLabel: value => `شقة ${String(value ?? '').trim()}`,
        formatDate: value => String(value || '').slice(0, 10),
        requireManager: () => true,
        toast: (message, kind) => calls.events.push(`${kind}:${message}`),
        document: {
            body: { classList: makeClassList() },
            getElementById: id => elements[id] || null,
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener: () => {},
            createElement: () => ({ click() { calls.downloads.push({ name: this.download, content: String(sandbox.__blob?.parts?.[0] || '') }); } })
        },
        window: {
            print() { calls.printed = true; },
            addEventListener() {}
        }
    };
    const api = vm.runInNewContext(
        `${reportsSource}\n${insightsSource}\n({
            REPORT_TABS, REPORT_PANEL_IDS, REPORT_OUTPUT_BUTTON_IDS, REPORT_FILTER_DESCRIPTORS,
            buildPayerBehaviorReport, buildExpenseVarianceReport, buildExpenseVarianceReportForPeriod, buildPaymentMethodsReport, getPayerBehaviorSignature, generatePayerBehaviorReport,
            generateExpenseVarianceReport, getSelectedExpenseVarianceSnapshot, expenseVarianceCsvRows,
            invalidateExpenseVariancePreview, printExpenseVarianceReport,
            exportExpenseVarianceCsv, exportExpenseVarianceExcel, exportExpenseVariancePdf,
            generatePaymentMethodsReport, getSelectedPaymentMethodsSnapshot, paymentMethodsCsvRows, renderPaymentMethodsHtml, renderPaymentMethodsPdfHtml,
            invalidatePaymentMethodsPreview, printPaymentMethodsReport,
            exportPaymentMethodsCsv, exportPaymentMethodsExcel, exportPaymentMethodsPdf,
            getSelectedPayerBehaviorSnapshot, invalidatePayerBehaviorPreview, invalidatePayerBehaviorIfStale,
            payerBehaviorCsvRows, renderPayerBehaviorHtml, renderPayerBehaviorPdfHtml,
            printPayerBehaviorReport, exportPayerBehaviorCsv, exportPayerBehaviorExcel, exportPayerBehaviorPdf,
            invalidateInsightsReportsIfStale, populateInsightsReportFilters, clearInsightsFilters
        })`,
        sandbox,
        { filename: 'reports-insights.test.cjs' }
    );
    sandbox.downloadCsv = (filename, rows) => { calls.downloads.push({ filename, rows }); return true; };
    sandbox.exportReportExcel = (filename, sheets) => { calls.excels.push({ filename, sheets }); return true; };
    sandbox.downloadStatementPdf = async (pdfHtml, filename, buttonId) => {
        calls.pdfs.push({ filename, html: pdfHtml, buttonId });
        return true;
    };
    sandbox.destroyChartsInContainer = () => { calls.charts.push('destroy'); };
    sandbox.createChartContainer = (containerId, canvasId) => ({
        id: canvasId,
        attributes: {},
        setAttribute(key, value) { this.attributes[key] = value; }
    });
    sandbox.renderBarValues = (id, labels, values) => calls.charts.push({ id, labels, values });
    return { api, sandbox, elements, state, calls };
}

function makeClassList() {
    const classes = new Set();
    return {
        add: name => classes.add(name),
        remove: name => classes.delete(name),
        contains: name => classes.has(name),
        toggle(name, force) {
            const shouldAdd = force === undefined ? !classes.has(name) : Boolean(force);
            if (shouldAdd) classes.add(name); else classes.delete(name);
            return shouldAdd;
        }
    };
}

test('payer behavior report is wired into the generated shell', () => {
    assert.ok(manzilLoaderSource.includes('js/reports/extended/reports-insights.js'), 'js/reports/extended/reports-insights.js must be in the on-demand reports loader');
    assert.match(html, /data-report-nav="paymentBehavior"[^>]*aria-controls="paymentBehaviorPanel"[^>]*data-on="click" data-action="switchReportTab" data-args='\["paymentBehavior"\]'/);
    assert.match(html, /id="paymentBehaviorPreview"[^>]*aria-live="polite"/);
    assert.match(html, /id="paymentBehaviorPrintBtn"[^>]*data-on="click" data-action="printPayerBehaviorReport"[^>]*disabled/);
    assert.match(css, /\[data-report-nav="paymentBehavior"\] \{/);
    assert.match(css, /body\.print-payment-behavior #tab-reports > :not\(#paymentBehaviorPanel\)/);
    assert.match(renderSource, /invalidateInsightsReportsIfStale\(\)/);
    assert.match(renderSource, /populateInsightsReportFilters\(months, current\)/);
    const { api } = loadInsights();
    assert.ok(api.REPORT_TABS.includes('paymentBehavior'));
    assert.equal(api.REPORT_PANEL_IDS.paymentBehavior, 'paymentBehaviorPanel');
    assert.equal(api.REPORT_OUTPUT_BUTTON_IDS.paymentBehavior, 'paymentBehaviorPrintBtn');
    assert.ok(Array.isArray(api.REPORT_FILTER_DESCRIPTORS.paymentBehavior));
});

test('payer behavior scores on-time, late and chronic residents from paid_at vs due day plus grace', () => {
    const { api } = loadInsights();
    const report = api.buildPayerBehaviorReport('', new Date('2024-03-25T12:00:00'));
    assert.equal(report.dueDay, 5);
    assert.equal(report.graceDays, 10);
    assert.equal(report.rows.length, 3);
    const byResident = new Map(report.rows.map(row => [row.resident.id, row]));
    const committed = byResident.get('r3');
    assert.equal(committed.judgedCount, 3);
    assert.equal(committed.onTimeCount, 3);
    assert.equal(committed.onTimePct, 100);
    assert.equal(committed.chronic, false);
    const mixed = byResident.get('r1');
    assert.equal(mixed.judgedCount, 3);
    assert.equal(mixed.onTimeCount, 1);
    assert.equal(mixed.lateCount, 2);
    assert.equal(mixed.onTimePct, 33);
    // فبراير: 5 أيام تأخير، مارس غير مسدد: 10 أيام حتى 25 مارس
    assert.equal(mixed.avgDelayDays, 8);
    assert.equal(mixed.maxDelayDays, 10);
    assert.equal(mixed.outstandingCents, 10000);
    assert.equal(mixed.chronic, false);
    const chronic = byResident.get('r2');
    assert.equal(chronic.lateCount, 3);
    assert.equal(chronic.chronic, true);
    assert.equal(report.totals.chronicCount, 1);
    // الأدنى التزامًا أولًا
    assert.equal(report.rows[0].resident.id, 'r2');
    assert.equal(report.rows[2].resident.id, 'r3');
    assert.equal(report.totals.judgedCount, 9);
    assert.equal(report.totals.onTimeCount, 4);
    assert.equal(report.totals.onTimePct, 44);
});

test('payer behavior skips pending months and months before the resident billing start', () => {
    const { api } = loadInsights();
    // مارس لم يتجاوز السماح بعد: لا يدخل في الحكم لمن لم يسدد
    const report = api.buildPayerBehaviorReport('', new Date('2024-03-10T12:00:00'));
    const byResident = new Map(report.rows.map(row => [row.resident.id, row]));
    const mixed = byResident.get('r1');
    assert.equal(mixed.judgedCount, 2);
    assert.equal(mixed.pendingCount, 1);
    const committed = byResident.get('r3');
    // خالد سدد مارس مبكرًا في الموعد فيدخل في الحكم
    assert.equal(committed.judgedCount, 3);
    // ساكن جديد لم يبدأ بعد: لا شهور محسوبة
    const { api: api2 } = loadInsights({
        residents: [{ id: 'r9', apartmentNumber: '9', name: 'جديد', monthlyAmount: 100, createdAt: '2024-04-01T00:00:00.000Z' }],
        income: []
    });
    const fresh = api2.buildPayerBehaviorReport('', new Date('2024-03-25T12:00:00'));
    assert.equal(fresh.rows[0].judgedCount, 0);
    assert.equal(fresh.rows[0].onTimePct, null);
});

test('payer behavior excludes fully paid months with no recorded date from the judgment', () => {
    const { api } = loadInsights({
        income: [
            { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription' }
        ]
    });
    const report = api.buildPayerBehaviorReport('', new Date('2024-03-25T12:00:00'));
    const row = report.rows.find(item => item.resident.id === 'r1');
    // يناير مسدد بلا تاريخ: خارج الحكم؛ فبراير ومارس غير مسددين ومتأخرين
    assert.equal(row.unknownCount, 1);
    assert.equal(row.judgedCount, 2);
    assert.equal(row.lateCount, 2);
    assert.equal(report.totals.unknownCount, 1);
    const htmlOut = api.renderPayerBehaviorHtml(report);
    assert.match(htmlOut, /بلا تاريخ موثق/);
});

test('payer behavior preview generates, invalidates on data change and blocks stale export', () => {
    const { api, elements, state, calls } = loadInsights();
    api.generatePayerBehaviorReport();
    assert.match(elements.paymentBehaviorPreview.innerHTML, /سلوك كل مالك/);
    assert.match(elements.paymentBehaviorPreview.innerHTML, /متأخر مزمن/);
    assert.match(elements.paymentBehaviorPreview.innerHTML, /ملتزم/);
    assert.equal(elements.paymentBehaviorPrintBtn.disabled, false);
    assert.equal(elements.paymentBehaviorCsvBtn.disabled, false);
    assert.ok(calls.charts.some(call => call.id === 'paymentBehaviorChart'));
    // تغيير البيانات يبطل المعاينة ويعطل التصدير
    state.income.push({ id: 'i9', residentId: 'r1', month: 'مارس 2024', amount: 100, purposeCode: 'subscription', date: '2024-03-10T12:00:00' });
    api.invalidateInsightsReportsIfStale();
    assert.equal(elements.paymentBehaviorPrintBtn.disabled, true);
    assert.match(elements.paymentBehaviorPreview.innerHTML, /اضغط «معاينة» لتحديث التقرير/);
    assert.equal(api.getSelectedPayerBehaviorSnapshot(), null);
});

test('payer behavior csv, excel, pdf and print use the previewed snapshot', async () => {
    const { api, calls } = loadInsights();
    api.generatePayerBehaviorReport();
    api.exportPayerBehaviorCsv();
    assert.equal(calls.downloads.length, 1);
    assert.match(calls.downloads[0].filename, /^manzil_payment_behavior_\d+\.csv$/);
    const header = [...calls.downloads[0].rows.find(row => row[0] === 'الشقة')];
    assert.deepEqual(header, ['الشقة', 'أشهر محسوبة', 'في الموعد', 'متأخر', 'الالتزام %', 'متوسط التأخير (يوم)', 'أطول تأخير (يوم)', 'الحالة']);
    const total = [...calls.downloads[0].rows.find(row => row[0] === 'الإجمالي')];
    assert.deepEqual(total.slice(1, 5), [9, 4, 5, 44]);
    api.exportPayerBehaviorExcel();
    assert.equal(calls.excels.length, 1);
    assert.equal(calls.excels[0].sheets.length, 2);
    await api.exportPayerBehaviorPdf();
    assert.equal(calls.pdfs.length, 1);
    assert.match(calls.pdfs[0].html, /تقرير سلوك السداد/);
    assert.match(calls.pdfs[0].filename, /\.pdf$/);
    api.printPayerBehaviorReport();
    assert.equal(calls.printed, true);
});

test('payer behavior resident filter narrows the report and the clear restores it', () => {
    const { api, elements } = loadInsights();
    elements.paymentBehaviorResident.value = 'r2';
    api.generatePayerBehaviorReport();
    const snapshot = api.getSelectedPayerBehaviorSnapshot();
    assert.equal(snapshot.rows.length, 1);
    assert.equal(snapshot.rows[0].resident.id, 'r2');
    api.clearInsightsFilters('paymentBehavior');
    assert.equal(elements.paymentBehaviorResident.value, '');
    assert.equal(api.getSelectedPayerBehaviorSnapshot(), null);
});

test('expense variance compares each category with the previous 6-month average', () => {
    const { api } = loadInsights({
        expenses: [
                // 6 baseline months: صيانة 100/شهر، نظافة 50/شهر
                ...[0, 1, 2, 3, 4, 5].flatMap(offset => {
                    const key = shiftMonth('2024-07-01', offset);
                    const label = monthNames[Number(key.slice(5, 7)) - 1] + ' ' + key.slice(0, 4);
                    return [
                        { id: `m${offset}`, month: label, category: 'صيانة', amount: 100 },
                        { id: `c${offset}`, month: label, category: 'نظافة', amount: 50 }
                    ];
                }),
                // الشهر المستهدف يناير 2025: صيانة 300 (+200%)، نظافة 50 (بلا تغيير)، كهرباء 80 (جديد)
                { id: 't1', month: 'يناير 2025', category: 'صيانة', amount: 300 },
                { id: 't2', month: 'يناير 2025', category: 'نظافة', amount: 50 },
                { id: 't3', month: 'يناير 2025', category: 'كهرباء', amount: 80 }
            ]
    });
    const report = api.buildExpenseVarianceReport('يناير 2025');
    assert.equal(report.monthKey, '2025-01-01');
    assert.equal(report.rows.length, 3);
    const maintenance = report.rows.find(row => row.category === 'صيانة');
    assert.equal(maintenance.currentCents, 30000);
    assert.equal(maintenance.baselineAvgCents, 10000);
    assert.equal(maintenance.variancePct, 200);
    assert.equal(maintenance.flag, 'up');
    const cleaning = report.rows.find(row => row.category === 'نظافة');
    assert.equal(cleaning.variancePct, 0);
    assert.equal(cleaning.flag, 'ok');
    const electricity = report.rows.find(row => row.category === 'كهرباء');
    assert.equal(electricity.baselineAvgCents, 0);
    assert.equal(electricity.variancePct, null);
    assert.equal(electricity.flag, 'new');
    assert.equal(report.flaggedCount, 2);
});

test('expense variance ignores months outside the 6-month baseline and honors the category filter', () => {
    const { api } = loadInsights({
        expenses: [
                { id: 'old', month: 'يناير 2024', category: 'صيانة', amount: 900 },
                { id: 'in1', month: 'ديسمبر 2024', category: 'صيانة', amount: 60 },
                { id: 'cur', month: 'يناير 2025', category: 'صيانة', amount: 120 }
            ]
    });
    const report = api.buildExpenseVarianceReport('يناير 2025', 'صيانة');
    assert.equal(report.rows.length, 1);
    const row = report.rows[0];
    // المتوسط من ديسمبر فقط (يناير 2024 خارج النافذة): 60/6 = 10
    assert.equal(row.baselineAvgCents, 1000);
    assert.equal(row.varianceCents, 11000);
    assert.equal(api.buildExpenseVarianceReport('يناير 2025', 'غير موجود').rows.length, 0);
});


const EXPENSE_FIXTURE = [
    ...[0, 1, 2, 3, 4, 5].flatMap(offset => {
        const key = shiftMonth('2024-07-01', offset);
        const label = monthNames[Number(key.slice(5, 7)) - 1] + ' ' + key.slice(0, 4);
        return [
            { id: `m${offset}`, month: label, category: 'صيانة', amount: 100 },
            { id: `c${offset}`, month: label, category: 'نظافة', amount: 50 }
        ];
    }),
    { id: 't1', month: 'يناير 2025', category: 'صيانة', amount: 300 },
    { id: 't2', month: 'يناير 2025', category: 'نظافة', amount: 50 },
    { id: 't3', month: 'يناير 2025', category: 'كهرباء', amount: 80 }
];

test('expense variance preview renders stats and table, then exports csv, excel, pdf and print', async () => {
    const { api, elements, calls } = loadInsights({ expenses: EXPENSE_FIXTURE });
    elements.expenseVarianceFromMonth.value = 'يناير 2025';
    elements.expenseVarianceToMonth.value = 'يناير 2025';
    api.generateExpenseVarianceReport();
    const snapshot = api.getSelectedExpenseVarianceSnapshot();
    assert.equal(snapshot.monthKey, '2025-01-01');
    assert.equal(snapshot.endMonthKey, '2025-01-01');
    assert.equal(snapshot.monthsInPeriod, 1);
    assert.match(elements.expenseVariancePreview.innerHTML, /تقرير انحراف المصروفات/);
    assert.match(elements.expenseVariancePreview.innerHTML, /صيانة/);
    // الحالة كلمة واحدة، والنسبة في عمودها (٢٠٠٪) — مش مكررة في الاتنين.
    assert.match(elements.expenseVariancePreview.innerHTML, /ارتفاع/);
    assert.match(elements.expenseVariancePreview.innerHTML, /(200|٢٠٠)[%٪]/);
    assert.match(elements.expenseVariancePreview.innerHTML, /تصنيف جديد/);
    assert.equal(elements.expenseVariancePrintBtn.disabled, false);
    api.exportExpenseVarianceCsv();
    assert.equal(calls.downloads.length, 1);
    assert.equal(calls.downloads[0].filename, 'manzil_expense_variance_2025-01.csv');
    const header = [...calls.downloads[0].rows.find(row => row[0] === 'التصنيف')];
    assert.deepEqual(header, ['التصنيف', 'قيود الفترة', 'مصروف الفترة', 'متوسط الشهر في الفترة', 'متوسط المقارنة', 'الانحراف', 'النسبة %', 'الحالة']);
    const maintenance = [...calls.downloads[0].rows.find(row => row[0] === 'صيانة')];
    assert.deepEqual(maintenance.slice(1, 7), [1, 300, 300, 100, 200, 200]);
    api.exportExpenseVarianceExcel();
    assert.equal(calls.excels.length, 1);
    assert.equal(calls.excels[0].sheets.length, 2);
    await api.exportExpenseVariancePdf();
    assert.equal(calls.pdfs.length, 1);
    assert.match(calls.pdfs[0].html, /انحراف المصروفات/);
    assert.equal(calls.pdfs[0].filename, 'manzil_expense_variance_2025-01.pdf');
    api.printExpenseVarianceReport();
    assert.equal(calls.printed, true);
});

test('expense variance filter change invalidates the preview and the clear restores it', () => {
    const { api, elements } = loadInsights({ expenses: EXPENSE_FIXTURE });
    elements.expenseVarianceFromMonth.value = 'يناير 2025';
    elements.expenseVarianceToMonth.value = 'يناير 2025';
    api.generateExpenseVarianceReport();
    assert.ok(api.getSelectedExpenseVarianceSnapshot());
    elements.expenseVarianceCategory.value = 'صيانة';
    api.invalidateExpenseVariancePreview();
    assert.equal(api.getSelectedExpenseVarianceSnapshot(), null);
    assert.match(elements.expenseVariancePreview.innerHTML, /معاينة/);
    api.generateExpenseVarianceReport();
    const snapshot = api.getSelectedExpenseVarianceSnapshot();
    assert.equal(snapshot.rows.length, 1);
    assert.equal(snapshot.rows[0].category, 'صيانة');
    api.clearInsightsFilters('expenseVariance');
    assert.equal(elements.expenseVarianceCategory.value, '');
    assert.equal(api.getSelectedExpenseVarianceSnapshot(), null);
});

test('payment methods split totals each method share within the period', () => {
    const { api } = loadInsights({
        income: [
            { id: 'p1', residentId: 'r1', month: 'يناير 2025', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', date: '2025-01-05T12:00:00' },
            { id: 'p2', residentId: 'r2', month: 'يناير 2025', amount: 200, purposeCode: 'subscription', paymentMethod: 'instapay', date: '2025-01-06T12:00:00' },
            { id: 'p3', residentId: 'r3', month: 'فبراير 2025', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', date: '2025-02-05T12:00:00' },
            { id: 'p4', residentId: 'r3', month: 'فبراير 2025', amount: 600, purposeCode: 'services', paymentMethod: 'wallet', date: '2025-02-07T12:00:00' },
            { id: 'out', residentId: 'r1', month: 'ديسمبر 2023', amount: 999, purposeCode: 'subscription', paymentMethod: 'cash', date: '2023-12-05T12:00:00' }
        ]
    });
    const report = api.buildPaymentMethodsReport('يناير 2025', 'فبراير 2025');
    assert.equal(report.totals.cents, 100000);
    assert.equal(report.totals.count, 4);
    assert.equal(report.rows.length, 3);
    assert.equal(report.rows[0].code, 'wallet');
    assert.equal(report.rows[0].pct, 60);
    const cash = report.rows.find(row => row.code === 'cash');
    assert.equal(cash.cents, 20000);
    assert.equal(cash.pct, 20);
    assert.equal(report.months.length, 2);
    assert.equal(report.months[0].label, 'يناير 2025');
    assert.equal(report.months[0].byMethod.cash, 10000);
    assert.equal(report.months[1].byMethod.wallet, 60000);
    assert.equal(report.totals.topMethod, 'محفظة إلكترونية');
    assert.equal(report.totals.topPct, 60);
});

test('insights reports follow the now reference for the current month', () => {
    const { api } = loadInsights();
    // ساعة الحاضنة ثابتة على مارس 2024؛ مرجع now في يناير يجعل يناير آخر شهر محسوب.
    const jan = api.buildPaymentMethodsReport('يناير 2024', '', '', new Date('2024-01-20T12:00:00'));
    assert.equal(jan.toKey, '2024-01-01', 'الشهر الافتراضي من المرجع لا من الساعة');
    // بلا مرجع: الساعة (مارس 2024 في الحاضنة).
    const appClock = api.buildPaymentMethodsReport('مارس 2024', '');
    assert.equal(appClock.toKey, '2024-03-01');
});

test('payment methods method filter narrows the split and defaults to 6 months back', () => {
    const { api } = loadInsights({
        income: [
            { id: 'p1', residentId: 'r1', month: 'فبراير 2024', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', date: '2024-02-05T12:00:00' },
            { id: 'p2', residentId: 'r2', month: 'مارس 2024', amount: 50, purposeCode: 'subscription', paymentMethod: 'instapay', date: '2024-03-05T12:00:00' },
            { id: 'old', residentId: 'r1', month: 'أغسطس 2023', amount: 700, purposeCode: 'subscription', paymentMethod: 'cash', date: '2023-08-05T12:00:00' }
        ]
    });
    // الشهر الحالي في بيئة الاختبار مارس 2024: الافتراضي من أكتوبر 2023 إلى مارس 2024
    const report = api.buildPaymentMethodsReport();
    assert.equal(report.fromKey, '2023-10-01');
    assert.equal(report.toKey, '2024-03-01');
    assert.equal(report.totals.cents, 15000);
    const cashOnly = api.buildPaymentMethodsReport('', '', 'cash');
    assert.equal(cashOnly.rows.length, 1);
    assert.equal(cashOnly.totals.cents, 10000);
    assert.equal(api.buildPaymentMethodsReport('مارس 2024', 'يناير 2024'), null);
});

const PAYMENT_FIXTURE = [
    { id: 'p1', residentId: 'r1', month: 'يناير 2025', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', date: '2025-01-05T12:00:00' },
    { id: 'p2', residentId: 'r2', month: 'يناير 2025', amount: 200, purposeCode: 'subscription', paymentMethod: 'instapay', date: '2025-01-06T12:00:00' },
    { id: 'p3', residentId: 'r3', month: 'فبراير 2025', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', date: '2025-02-05T12:00:00' },
    { id: 'p4', residentId: 'r3', month: 'فبراير 2025', amount: 600, purposeCode: 'services', paymentMethod: 'wallet', date: '2025-02-07T12:00:00' }
];

test('payment methods preview renders shares and monthly split, then exports csv, excel, pdf and print', async () => {
    const { api, elements, calls } = loadInsights({ income: PAYMENT_FIXTURE });
    elements.paymentMethodsFromMonth.value = 'يناير 2025';
    elements.paymentMethodsToMonth.value = 'فبراير 2025';
    api.generatePaymentMethodsReport();
    const snapshot = api.getSelectedPaymentMethodsSnapshot();
    assert.equal(snapshot.totals.cents, 100000);
    assert.match(elements.paymentMethodsPreview.innerHTML, /تقرير توزيع طرق الدفع/);
    assert.match(elements.paymentMethodsPreview.innerHTML, /محفظة إلكترونية/);
    assert.match(elements.paymentMethodsPreview.innerHTML, /التوزيع الشهري/);
    assert.match(elements.paymentMethodsPreview.innerHTML, /60٪/);
    assert.equal(elements.paymentMethodsPrintBtn.disabled, false);
    api.exportPaymentMethodsCsv();
    assert.equal(calls.downloads.length, 1);
    assert.equal(calls.downloads[0].filename, 'manzil_payment_methods_2025-01_2025-02.csv');
    const header = [...calls.downloads[0].rows.find(row => row[0] === 'طريقة الدفع')];
    assert.deepEqual(header, ['طريقة الدفع', 'عدد التحصيلات', 'المبلغ', 'الحصة %']);
    const wallet = [...calls.downloads[0].rows.find(row => row[0] === 'محفظة إلكترونية')];
    assert.deepEqual(wallet.slice(1), [1, 600, 60]);
    api.exportPaymentMethodsExcel();
    assert.equal(calls.excels.length, 1);
    assert.equal(calls.excels[0].sheets.length, 2);
    await api.exportPaymentMethodsPdf();
    assert.equal(calls.pdfs.length, 1);
    assert.match(calls.pdfs[0].html, /توزيع طرق الدفع/);
    assert.equal(calls.pdfs[0].filename, 'manzil_payment_methods_2025-01_2025-02.pdf');
    api.printPaymentMethodsReport();
    assert.equal(calls.printed, true);
});

test('payment methods filter change invalidates the preview and the clear restores it', () => {
    const { api, elements } = loadInsights({ income: PAYMENT_FIXTURE });
    elements.paymentMethodsFromMonth.value = 'يناير 2025';
    elements.paymentMethodsToMonth.value = 'فبراير 2025';
    api.generatePaymentMethodsReport();
    assert.ok(api.getSelectedPaymentMethodsSnapshot());
    elements.paymentMethodsMethod.value = 'cash';
    api.invalidatePaymentMethodsPreview();
    assert.equal(api.getSelectedPaymentMethodsSnapshot(), null);
    assert.match(elements.paymentMethodsPreview.innerHTML, /معاينة/);
    api.generatePaymentMethodsReport();
    const snapshot = api.getSelectedPaymentMethodsSnapshot();
    assert.equal(snapshot.rows.length, 1);
    assert.equal(snapshot.rows[0].code, 'cash');
    api.clearInsightsFilters('paymentMethods');
    assert.equal(elements.paymentMethodsMethod.value, '');
    assert.equal(api.getSelectedPaymentMethodsSnapshot(), null);
});

test('payment methods reversed period shows an error instead of a snapshot', () => {
    const { api, elements } = loadInsights({ income: PAYMENT_FIXTURE });
    elements.paymentMethodsFromMonth.value = 'فبراير 2025';
    elements.paymentMethodsToMonth.value = 'يناير 2025';
    api.generatePaymentMethodsReport();
    assert.equal(api.getSelectedPaymentMethodsSnapshot(), null);
    assert.match(elements.paymentMethodsPreview.innerHTML, /تعذر بناء التقرير/);
});

test('payment methods per-method table stacks into cards on phones', () => {
    const { api } = loadInsights({ income: PAYMENT_FIXTURE });
    const report = api.buildPaymentMethodsReport('يناير 2025', 'فبراير 2025');
    const html = api.renderPaymentMethodsHtml(report);
    const firstWrap = html.indexOf('حصة كل طريقة');
    assert.ok(firstWrap > 0);
    assert.match(html.slice(firstWrap), /sheet-wrap sheet-cards/);
    assert.match(html, /الطريقة الأعلى · محفظة إلكترونية/);
});

test('payment methods keep the total and split subscriptions from development, with a subscriptions-only share', () => {
    const { api } = loadInsights({
        income: [
            { id: 'a', residentId: 'r1', month: 'يناير 2025', amount: 100, purposeCode: 'subscription', paymentMethod: 'cash', date: '2025-01-05T12:00:00' },
            { id: 'b', residentId: 'r2', month: 'يناير 2025', amount: 300, purposeCode: 'subscription', paymentMethod: 'instapay', date: '2025-01-06T12:00:00' },
            { id: 'c', residentId: 'r3', month: 'يناير 2025', amount: 1600, purposeCode: 'development', paymentMethod: 'cash', date: '2025-01-07T12:00:00' }
        ]
    });
    const report = api.buildPaymentMethodsReport('يناير 2025', 'يناير 2025');
    assert.equal(report.totals.cents, 200000, 'total unchanged');
    assert.equal(report.breakdown.subscriptionCents, 40000);
    assert.equal(report.breakdown.developmentCents, 160000);
    const cash = report.rows.find(row => row.code === 'cash');
    assert.equal(cash.pct, 85, 'all-purposes share unchanged');
    const cashSub = report.subscriptionRows.find(row => row.code === 'cash');
    assert.equal(cashSub.pct, 25, 'subscriptions-only share');
    const html = api.renderPaymentMethodsHtml(report);
    assert.match(html, /منها اشتراكات/);
    assert.match(html, /منها تطوير/);
    assert.match(html, /الاشتراكات فقط/);
    assert.match(api.renderPaymentMethodsPdfHtml(report), /الاشتراكات فقط/);
    assert.ok(api.paymentMethodsCsvRows(report).some(row => row[0] === 'إجمالي الاشتراكات' && row[1] === 400));
    const plain = api.buildPaymentMethodsReport('يناير 2025', 'يناير 2025', 'instapay');
    assert.ok(!/الاشتراكات فقط/.test(api.renderPaymentMethodsHtml(plain).replace(/تقرير[^<]*/g, '')) || plain.breakdown.developmentCents === 0);
});

test('payment methods total row shows a dash, not 100%, when the total is zero', () => {
    const { api } = loadInsights({ income: PAYMENT_FIXTURE });
    const report = api.buildPaymentMethodsReport('يناير 2025', 'فبراير 2025');
    assert.match(api.renderPaymentMethodsHtml(report), /١٠٠٪<\/td><\/tr><\/tfoot>/);
    const zero = { ...report, totals: { ...report.totals, cents: 0, count: 0 } };
    const html = api.renderPaymentMethodsHtml(zero);
    const foot = html.slice(html.indexOf('<tfoot'), html.indexOf('</tfoot>'));
    assert.ok(foot.length > 0, 'foot rendered');
    assert.ok(!/١٠٠٪|100%/.test(foot), 'no 100% beside a zero total');
    assert.match(foot, /—<\/td><\/tr>/);
});

test('expense variance period compares the monthly average of the period, not its total', () => {
    const { api } = loadInsights({
        expenses: [
                ...[0, 1, 2, 3, 4, 5].flatMap(offset => {
                    const key = shiftMonth('2024-08-01', offset);
                    const label = monthNames[Number(key.slice(5, 7)) - 1] + ' ' + key.slice(0, 4);
                    return [{ id: `b${offset}`, month: label, category: 'صيانة', amount: 100 }];
                }),
                { id: 'p1', month: 'فبراير 2025', category: 'صيانة', amount: 200 },
                { id: 'p2', month: 'مارس 2025', category: 'صيانة', amount: 200 },
                { id: 'p3', month: 'أبريل 2025', category: 'صيانة', amount: 200 }
            ]
    });
    const report = api.buildExpenseVarianceReportForPeriod('فبراير 2025', 'أبريل 2025');
    assert.equal(report.monthsInPeriod, 3);
    assert.equal(report.fromMonth, 'فبراير 2025');
    assert.equal(report.toMonth, 'أبريل 2025');
    const row = report.rows.find(item => item.category === 'صيانة');
    assert.equal(row.currentCents, 60000, 'the period total is still reported');
    assert.equal(row.currentMonthlyAvgCents, 20000, 'the comparison uses the monthly average');
    assert.equal(row.baselineAvgCents, 10000);
    assert.equal(row.varianceCents, 10000);
    assert.equal(row.variancePct, 100);
    assert.equal(report.totals.currentCents, 60000);
    assert.equal(report.totals.currentMonthlyAvgCents, 20000);
});

test('a single-month period gives exactly the old single-month numbers', () => {
    const expenses = [
        ...[0, 1, 2, 3, 4, 5].flatMap(offset => {
            const key = shiftMonth('2024-07-01', offset);
            const label = monthNames[Number(key.slice(5, 7)) - 1] + ' ' + key.slice(0, 4);
            return [
                { id: `b${offset}`, month: label, category: 'صيانة', amount: 100 },
                { id: `c${offset}`, month: label, category: 'نظافة', amount: 50 }
            ];
        }),
        { id: 't1', month: 'يناير 2025', category: 'صيانة', amount: 300 },
        { id: 't2', month: 'يناير 2025', category: 'كهرباء', amount: 80 }
    ];
    const { api } = loadInsights({ expenses });
    const single = api.buildExpenseVarianceReport('يناير 2025');
    const period = api.buildExpenseVarianceReportForPeriod('يناير 2025', 'يناير 2025');
    assert.equal(period.monthsInPeriod, 1);
    assert.equal(period.periodLabel, 'يناير 2025');
    assert.deepEqual(
        single.rows.map(row => [row.category, row.currentCents, row.currentMonthlyAvgCents, row.baselineAvgCents, row.varianceCents, row.variancePct, row.flag]),
        period.rows.map(row => [row.category, row.currentCents, row.currentMonthlyAvgCents, row.baselineAvgCents, row.varianceCents, row.variancePct, row.flag])
    );
    assert.deepEqual(single.totals, period.totals);
    assert.equal(api.buildExpenseVarianceReportForPeriod('أبريل 2025', 'فبراير 2025'), null, 'an inverted period is rejected');
});

test('expense variance screen accepts a multi-month period and prints its basis and monthly comparison', async () => {
    const { api, elements, calls } = loadInsights({
        expenses: [
            ...[0, 1, 2, 3, 4, 5].flatMap(offset => {
                const key = shiftMonth('2024-08-01', offset);
                const label = monthNames[Number(key.slice(5, 7)) - 1] + ' ' + key.slice(0, 4);
                return [{ id: `b${offset}`, month: label, category: 'صيانة', amount: 100 }];
            }),
            { id: 'p1', month: 'فبراير 2025', category: 'صيانة', amount: 200 },
            { id: 'p2', month: 'مارس 2025', category: 'صيانة', amount: 200 },
            { id: 'p3', month: 'أبريل 2025', category: 'صيانة', amount: 200 }
        ]
    });
    elements.expenseVarianceFromMonth.value = 'فبراير 2025';
    elements.expenseVarianceToMonth.value = 'أبريل 2025';
    api.generateExpenseVarianceReport();
    const snapshot = api.getSelectedExpenseVarianceSnapshot();
    assert.equal(snapshot.monthsInPeriod, 3);
    assert.equal(snapshot.periodLabel, 'فبراير 2025 – أبريل 2025');
    const html = elements.expenseVariancePreview.innerHTML;
    assert.match(html, /الفترة: فبراير 2025 – أبريل 2025/);
    assert.match(html, /\(3 شهور\)/);
    assert.match(html, /المقارنة شهرية/);
    assert.match(html, /متوسط الشهر في الفترة/);
    assert.match(html, /\+١٠٠٪/);
    assert.ok(!/٥٠٠٪/.test(html), 'the whole-period total must not be compared with a monthly average');
    api.exportExpenseVarianceCsv();
    assert.equal(calls.downloads[0].filename, 'manzil_expense_variance_2025-02_2025-04.csv');
    const totalsRow = [...calls.downloads[0].rows[calls.downloads[0].rows.length - 1]];
    assert.deepEqual(totalsRow, ['الإجمالي', '', 600, 200, 100, 100, '', '']);
    await api.exportExpenseVariancePdf();
    assert.equal(calls.pdfs[0].filename, 'manzil_expense_variance_2025-02_2025-04.pdf');
    assert.match(calls.pdfs[0].html, /متوسط الشهر/);
});

test('expense variance screen treats a reversed period as the start month instead of going blank', () => {
    const { api, elements } = loadInsights({ expenses: EXPENSE_FIXTURE });
    elements.expenseVarianceFromMonth.value = 'يناير 2025';
    elements.expenseVarianceToMonth.value = 'نوفمبر 2024';
    api.generateExpenseVarianceReport();
    const snapshot = api.getSelectedExpenseVarianceSnapshot();
    assert.ok(snapshot, 'a reversed period still renders');
    assert.equal(snapshot.monthsInPeriod, 1);
    assert.equal(snapshot.periodLabel, 'يناير 2025');
});
