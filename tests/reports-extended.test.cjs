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
const extendedSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'reports', 'extended', 'reports-extended.js'), 'utf8');
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const renderSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'render.js'), 'utf8');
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

function loadExtended() {
    const elements = {
        cashFlowFrom: { value: 'يناير 2024' },
        cashFlowTo: { value: 'فبراير 2024' },
        cashFlowPreset: { value: 'custom' },
        cashFlowCashAccount: { value: '' },
        cashFlowPreview: { innerHTML: '', dataset: {} },
        extendedCashFlowChartContainer: {},
        cashFlowPrintBtn: { disabled: true },
        cashFlowPdfBtn: { disabled: true },
        cashFlowExportBtn: { disabled: true },
        cashFlowExcelBtn: { disabled: true },
        apartmentsReportFrom: { value: 'يناير 2024' },
        apartmentsReportTo: { value: 'فبراير 2024' },
        apartmentsReportPreset: { value: 'custom' },
        apartmentsReportResident: { value: '' },
        apartmentsReportPreview: { innerHTML: '', dataset: {} },
        extendedApartmentsChartContainer: {},
        apartmentsPrintBtn: { disabled: true },
        apartmentsPdfBtn: { disabled: true },
        apartmentsExportBtn: { disabled: true },
        apartmentsExcelBtn: { disabled: true },
        printBuildingTitle: { textContent: '' },
        printBuildingMeta: { textContent: '' }
    };
    const state = {
        buildingName: 'عمارة النور',
        managerName: 'المدير',
        residents: [
            { id: 'r1', apartmentNumber: '3', name: 'أحمد', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' },
            { id: 'r2', apartmentNumber: '5', name: 'سارة', monthlyAmount: 200, createdAt: '2024-02-01T00:00:00.000Z' }
        ],
        income: [
            { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-01-05' },
            { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 60, purposeCode: 'subscription', cashAccountCode: 'main', date: '2024-02-05' },
            { id: 'i3', residentId: 'r2', month: 'فبراير 2024', amount: 200, purposeCode: 'subscription', cashAccountCode: 'development', date: '2024-02-06' },
            { id: 'i4', residentId: 'r1', month: 'فبراير 2024', amount: 50, purposeCode: 'other', cashAccountCode: 'development', date: '2024-02-07' }
        ],
        expenses: [
            { id: 'e1', month: 'يناير 2024', amount: 30, category: 'مرافق', cashAccountCode: 'main' },
            { id: 'e2', month: 'فبراير 2024', amount: 20, category: 'صيانة', cashAccountCode: 'development' }
        ],
        adjustments: []
    };
    const calls = { downloads: [], excels: [], pdfs: [], charts: [], printed: false, events: [] };
    const sandbox = {
        state,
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
        ...digitHelpers, fmtNum: value => String(Number(value) || 0),
        fmtMoney: value => `${Number(value) || 0} ج.م`,
        esc: value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])),
        getCurrentMonth: () => 'مارس 2024',
        monthLabelToKey,
        getStatementMonthLabel: key => `${monthNames[Number(key.slice(5, 7)) - 1]} ${key.slice(0, 4)}`,
        shiftStatementMonthKey: shiftMonth,
        getBuildingMonthOptions: () => ['يناير 2024', 'فبراير 2024', 'مارس 2024'],
        getCashAccountLabel: code => sandbox.CASH_ACCOUNTS[code]?.label || 'الخزنة الرئيسية',
        getIncomePurposeLabel: code => ({ subscription: 'اشتراك شهري', other: 'أخرى' }[code] || 'أخرى'),
        getMonthlyDueAmountForMonth: (resident, month) => {
            const key = monthLabelToKey(month);
            const start = String(resident.createdAt || '').slice(0, 7);
            return key && key.slice(0, 7) >= start ? Number(resident.monthlyAmount) || 0 : 0;
        },
        getMonthOutstanding: resident => resident.id === 'r1' ? 40 : 0,
        getResidentBillingStartKey: resident => String(resident.createdAt || '').slice(0, 7) + '-01',
        formatApartmentLabel: value => {
            const raw = String(value ?? '').trim();
            if (!raw) return 'شقة —';
            return /^شقة(?:\s|$)/.test(raw) ? raw : `شقة ${raw}`;
        },
        formatDate: value => String(value || '').slice(0, 10),
        requireManager: () => true,
        toast: (message, kind) => calls.events.push(`${kind}:${message}`),
        Blob: class { constructor(parts, options) { sandbox.__blob = { parts, type: options && options.type }; } },
        URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} },
        localStorage: {
            store: new Map(),
            getItem(key) { return this.store.get(key) || null; },
            setItem(key, value) { this.store.set(key, String(value)); }
        },
        document: {
            body: { classList: makeClassList() },
            getElementById: id => elements[id] || null,
            querySelector: selector => {
                const match = /\[data-report-nav="([^"]+)"\]/.exec(selector);
                const labels = { cashflow: 'التدفق النقدي', apartments: 'أداء الشقق', landlord: 'تقرير الملاك' };
                return match ? {
                    dataset: { reportNav: match[1] },
                    classList: makeClassList(),
                    querySelector: () => ({ textContent: labels[match[1]] || match[1] })
                } : null;
            },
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
        `${reportsSource}\n${extendedSource}\n({
            REPORT_TABS, REPORT_PANEL_IDS, REPORT_OUTPUT_BUTTON_IDS,
            buildCashFlowReport, getCashFlowSignature, generateCashFlowReport,
            getSelectedCashFlowSnapshot, invalidateCashFlowPreview, invalidateCashFlowIfStale,
            cashFlowCsvRows, renderCashFlowHtml, renderCashFlowPdfHtml, printCashFlowReport, exportCashFlowCsv,
            exportCashFlowExcel, exportCashFlowPdf, invalidateExtendedReportsIfStale,
            buildApartmentPerformanceReport, generateApartmentsReport, getSelectedApartmentsSnapshot,
            invalidateApartmentsPreview, apartmentsCsvRows, renderApartmentsHtml, renderApartmentsPdfHtml,
            printApartmentsReport, exportApartmentsCsv, exportApartmentsExcel, exportApartmentsPdf,
            populateExtendedReportFilters, initExtendedReportsUI, formatDateIso, masterShortDate
        })`,
        sandbox,
        { filename: 'reports-extended.test.cjs' }
    );
    sandbox.downloadStatementPdf = async (pdfHtml, filename, buttonId) => {
        calls.pdfs.push({ filename, html: pdfHtml, buttonId });
        return true;
    };
    sandbox.exportReportExcel = (filename, sheets) => {
        calls.excels.push({ filename, sheets });
        return true;
    };
    sandbox.destroyChartsInContainer = () => { calls.charts.push('destroy'); };
    sandbox.createChartContainer = (containerId, canvasId) => ({
        id: canvasId,
        attributes: {},
        setAttribute(key, value) { this.attributes[key] = value; }
    });
    sandbox.renderLineSeries = (id, labels, series) => calls.charts.push({ id, labels, series });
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

test('extended reports are wired into the generated shell', () => {
    assert.match(html, /data-report-nav="cashflow"[^>]*aria-controls="cashFlowPanel"/);
    assert.match(html, /data-report-nav="apartments"[^>]*aria-controls="apartmentsPanel"/);
    assert.match(html, /id="cashFlowPreview"[^>]*aria-live="polite"/);
    assert.match(html, /id="apartmentsReportPreview"[^>]*aria-live="polite"/);
    assert.ok(manzilLoaderSource.includes('js/reports/extended/reports-extended.js'), 'js/reports/extended/reports-extended.js must be in the on-demand reports loader');
    assert.match(renderSource, /populateExtendedReportFilters\(months, current\)/);
    assert.match(renderSource, /invalidateExtendedReportsIfStale\(\)/);
    const { api } = loadExtended();
    assert.ok(api.REPORT_TABS.includes('cashflow'));
    assert.ok(api.REPORT_TABS.includes('apartments'));
    assert.equal(api.REPORT_PANEL_IDS.cashflow, 'cashFlowPanel');
    assert.equal(api.REPORT_PANEL_IDS.apartments, 'apartmentsPanel');
    assert.equal(api.REPORT_OUTPUT_BUTTON_IDS.cashflow, 'cashFlowPrintBtn');
    assert.equal(api.REPORT_OUTPUT_BUTTON_IDS.apartments, 'apartmentsPrintBtn');
});

test('cash flow report totals months, funds, purposes and categories in cents', () => {
    const { api } = loadExtended();
    const report = api.buildCashFlowReport('يناير 2024', 'فبراير 2024');
    assert.equal(report.months.map(row => row.month).join('|'), 'يناير 2024|فبراير 2024');
    assert.equal(report.months.map(row => row.incomeCents).join('|'), '10000|31000');
    assert.equal(report.months.map(row => row.expenseCents).join('|'), '3000|2000');
    assert.equal(report.months.map(row => row.netCents).join('|'), '7000|29000');
    assert.equal(report.totals.incomeCents, 41000);
    assert.equal(report.totals.expenseCents, 5000);
    assert.equal(report.totals.netCents, 36000);
    assert.equal(report.totals.averageIncomeCents, 20500);
    assert.equal(report.totals.bestMonth.month, 'فبراير 2024');
    assert.equal(report.totals.worstMonth.month, 'يناير 2024');
    assert.equal(report.funds.map(fund => fund.code).join('|'), 'development|main|emergency');
    assert.equal(report.funds.find(fund => fund.code === 'main').incomeCents, 16000);
    assert.equal(report.purposes.map(item => item.label).join('|'), 'اشتراك شهري|أخرى');
    assert.equal(report.purposes.map(item => item.cents).join('|'), '36000|5000');
    assert.equal(report.categories.map(item => item.label).join('|'), 'مرافق|صيانة');
});

test('master report lists every payment and expense and their totals match the headline numbers', () => {
    const { api } = loadExtended();
    const report = api.buildCashFlowReport('يناير 2024', 'فبراير 2024');
    assert.equal(report.incomeRows.reduce((sum, row) => sum + row.cents, 0), report.totals.incomeCents);
    assert.equal(report.expenseRows.reduce((sum, row) => sum + row.cents, 0), report.totals.expenseCents);
    assert.ok(report.incomeRows.every(row => row.payer && row.purpose && row.fund));
    assert.ok(report.expenseRows.every(row => row.category && row.fund));
    assert.equal(report.totals.netCents, report.incomeRows.reduce((sum, row) => sum + row.cents, 0) - report.expenseRows.reduce((sum, row) => sum + row.cents, 0));
    const csv = api.cashFlowCsvRows(report);
    assert.ok(csv.some(row => row[0] === 'المدفوعات'));
    assert.ok(csv.some(row => row[0] === 'المصروفات'));
});

test('master report CSV and Excel dates equal the Cairo day shown on screen at both midnight edges', () => {
    const { api, state } = loadExtended();
    const arabicToLatin = text => String(text).replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
    state.income.push(
        { id: 'edge1', residentId: 'r1', month: 'يناير 2024', amount: 10, purposeCode: 'other', cashAccountCode: 'main', date: '2026-11-03T23:00:00.000Z' },
        { id: 'edge2', residentId: 'r1', month: 'يناير 2024', amount: 10, purposeCode: 'other', cashAccountCode: 'main', date: '2026-11-04T21:59:00.000Z' }
    );
    const report = api.buildCashFlowReport('يناير 2024', 'فبراير 2024');
    const csv = api.cashFlowCsvRows(report);
    [['2026-11-03T23:00:00.000Z', '2026-11-04', '4/11'], ['2026-11-04T21:59:00.000Z', '2026-11-04', '4/11']].forEach(([iso, day, screen]) => {
        assert.equal(api.formatDateIso(iso), day, 'CSV day for ' + iso);
        assert.equal(arabicToLatin(api.masterShortDate(iso)).replace(/\u200f/g, ''), screen, 'screen day for ' + iso);
    });
    // The export day column is day-first (04/11/2026) rather than ISO by owner decision: an exported
    // file is a document people read, and the ISO form read as machine output. The contract this test
    // guards is unchanged - the exported day is still the Cairo day the screen shows, at both midnight
    // edges - so only the written shape moved, not the equality it protects.
    const csvDates = csv.filter(row => row.length === 7 && /^\d{2}\/\d{2}\/\d{4}$/.test(row[0])).map(row => row[0]);
    assert.ok(csvDates.filter(date => date === '04/11/2026').length >= 2, 'both edge payments land on 04/11/2026 in the CSV');
    assert.ok(!csvDates.some(date => /^\d{4}-\d{2}-\d{2}$/.test(date)), 'no ISO date is left in the export day column');
});

test('the cash tables carry a date column of their own instead of a date under the name', () => {
    const { api } = loadExtended();
    api.generateCashFlowReport();
    const report = api.getSelectedCashFlowSnapshot();
    const html = api.renderCashFlowHtml(report);
    const blocks = ['المدفوعات في الفترة', 'المصروفات في الفترة'].map(title => {
        const start = html.indexOf(title);
        assert.ok(start >= 0, title);
        const table = html.slice(start, html.indexOf('</table>', start));
        return { title, table, heads: [...table.matchAll(/<th(?:\s[^>]*)?>(.*?)<\/th>/g)].map(match => match[1]) };
    });
    blocks.forEach(({ table, heads }) => {
        assert.equal(heads[0], 'التاريخ', 'first column is the date');
        assert.equal(heads.length, 5);
        assert.match(table, /<td[^>]*><span class="cell-date">[^<]+<\/span><\/td>/, 'date sits alone in its own cell');
        assert.ok(!/cell-sub">[^<]*\d{4}/.test(table), 'no date folded under the name');
        assert.ok(!/<span class="cell-date">\s*[٠-٩\d]+\/[٠-٩\d]+/.test(table), 'date is a full day, not a d/m pair');
    });
});

test('master report cashbox filter changes the rows and the totals together', () => {
    const { api } = loadExtended();
    const all = api.buildCashFlowReport('يناير 2024', 'فبراير 2024');
    const dev = api.buildCashFlowReport('يناير 2024', 'فبراير 2024', 'development');
    assert.ok(dev.incomeRows.length > 0 && dev.incomeRows.length < all.incomeRows.length);
    assert.ok(dev.expenseRows.length > 0 && dev.expenseRows.length < all.expenseRows.length);
    assert.ok(dev.incomeRows.every(row => row.fund === 'صندوق التطوير'));
    assert.ok(dev.expenseRows.every(row => row.fund === 'صندوق التطوير'));
    assert.equal(dev.incomeRows.reduce((sum, row) => sum + row.cents, 0), dev.totals.incomeCents);
    assert.equal(dev.expenseRows.reduce((sum, row) => sum + row.cents, 0), dev.totals.expenseCents);
    assert.ok(dev.totals.incomeCents < all.totals.incomeCents);
});

test('cash flow report respects the fund filter and rejects invalid ranges', () => {
    const { api } = loadExtended();
    const report = api.buildCashFlowReport('يناير 2024', 'فبراير 2024', 'development');
    assert.equal(report.cashAccountFilter, 'development');
    assert.equal(report.totals.incomeCents, 25000);
    assert.equal(report.totals.expenseCents, 2000);
    assert.equal(report.funds.length, 1);
    assert.equal(report.funds[0].label, 'صندوق التطوير');
    assert.equal(api.buildCashFlowReport('فبراير 2024', 'يناير 2024'), null);
    assert.equal(api.buildCashFlowReport('', 'فبراير 2024'), null);
});

test('apartment performance respects residency start and per-resident filter', () => {
    const { api } = loadExtended();
    const report = api.buildApartmentPerformanceReport('يناير 2024', 'فبراير 2024');
    assert.equal(report.rows.length, 2);
    // الترتيب بنسبة التحصيل من الأعلى للأقل: الشقة اللي سددت ١٠٠٪ بتيجي قبل اللي على ٨٠٪.
    assert.equal(report.rows[0].rate, 100);
    assert.equal(report.rows[0].rank, 1);
    assert.equal(report.rows[1].rate, 80);
    assert.equal(report.rows[1].rank, 2);
    const first = report.rows[1];
    assert.equal(first.label, 'شقة 3 · أحمد');
    assert.equal(first.months.length, 2);
    assert.equal(first.dueCents, 20000);
    assert.equal(first.paidCents, 16000);
    assert.equal(first.remainingCents, 4000);
    assert.equal(first.rate, 80);
    assert.equal(first.otherIncomeCents, 5000);
    // «آخر سداد اشتراك» بيعدّي الاشتراك بس: فيه دفعة «other» يوم 2024-02-07 في نفس
    // الشقة، والعمود لازم يفضل على آخر سداد اشتراك (2024-02-05) مش عليها.
    assert.equal(first.lastPaymentDate, '2024-02-05');
    const second = report.rows[0];
    assert.equal(second.months.length, 1, 'the second apartment joined in February');
    assert.equal(second.dueCents, 20000);
    assert.equal(second.remainingCents, 0);
    assert.equal(report.totals.dueCents, 40000);
    assert.equal(report.totals.paidCents, 36000);
    assert.equal(report.totals.remainingCents, 4000);
    assert.equal(report.totals.rate, 90);
    const filtered = api.buildApartmentPerformanceReport('يناير 2024', 'فبراير 2024', 'r1');
    assert.equal(filtered.rows.length, 1);
    assert.equal(filtered.rows[0].resident.id, 'r1');
});

test('apartment performance: sorted by collection rate, building average, and late months that exclude the running month', () => {
    const { api } = loadExtended();
    const report = api.buildApartmentPerformanceReport('يناير 2024', 'فبراير 2024');
    // الترتيب بنسبة التحصيل: ١٠٠٪ الأول و٨٠٪ بعده، والأرقام ثابتة مش مرتبة برقم الشقة.
    assert.deepEqual(report.rows.map(row => row.rate), [100, 80]);
    assert.deepEqual(report.rows.map(row => row.rank), [1, 2]);
    // شهور متأخرة: فبراير على الشقة ٣ متبقٍ فيه ٤٠، والشقة ٥ مسددة بالكامل.
    assert.deepEqual(report.rows.map(row => row.lateMonths), [0, 1]);
    assert.equal(report.totals.lateMonthTotal, 1);
    assert.equal(report.totals.lateUnitCount, 1);
    // متوسط العمارة = نسبة التحصيل على إجمالي المستحق، مش متوسط نسب الشقق.
    assert.equal(report.totals.rate, 90);
    // نفس قاعدة التطبيق: الشهر بيتحسب متأخر لما يعدّي يوم الاستحقاق + أيام السماح.
    // يناير وفبراير ٢٠٢٤ عدّوا، فمارس ٢٠٢٤ كمان متأخر لو عليه متبقٍ.
    const withMarch = api.buildApartmentPerformanceReport('يناير 2024', 'مارس 2024');
    const march = withMarch.rows.find(row => row.resident.id === 'r1');
    assert.equal(march.lateMonths, 2, 'February and March are both past their due date');
    // وشهر لسه موعده مجاش (٢٠٩٩) مش بيتحسب متأخر حتى لو عليه متبقٍ.
    const future = api.buildApartmentPerformanceReport('يناير 2099', 'يناير 2099');
    assert.ok(future.rows.every(row => row.lateMonths === 0), 'a month whose due date has not come is not late');
    const html = api.renderApartmentsHtml(report);
    assert.ok(html.includes('شهور متأخرة'), 'the late-months column is on the report');
    assert.ok(html.includes('متوسط العمارة'), 'the building average is a reference line');
    assert.ok(html.includes('آخر سداد اشتراك'), 'the last subscription payment column is still there');
    assert.ok(html.includes('بيتحسب متأخر بعد يوم الاستحقاق + أيام السماح'), 'the report states the overdue rule in plain Arabic');
    // الصفر بيتكتب «٠ شهر» مش خلية فاضية ولا نقطة، واللي عليه تأخير بيتكتب «١ شهر».
    assert.ok(html.includes('٠ شهر'), 'a zero late-months cell still prints a readable zero');
    assert.ok(html.includes('١ شهر'), 'a late apartment prints its count');
    // التصدير (CSV/Excel) فيه نفس العمود، والترتيب عمود مستقل قبل اسم الشقة.
    const csv = api.apartmentsCsvRows(report);
    const lateIndex = csv[3].indexOf('شهور متأخرة');
    assert.ok(lateIndex >= 0, 'the export has the late-months column');
    assert.equal(csv[3][0], 'ترتيب', 'the export has its own rank column');
    assert.equal(String(csv[4][0]), '1', 'the export carries the rank');
    assert.ok(!String(csv[4][1]).startsWith('1. '), 'the apartment cell stays a clean label for Excel filters');
    assert.equal(csv[4][lateIndex], '0');
    assert.ok(csv.some(line => line[lateIndex] === '1'), 'the late apartment shows 1 in the export');
});

test('generate previews render shared blocks, draw charts and gate every output', () => {
    const { api, elements, calls, state } = loadExtended();
    api.generateCashFlowReport();
    assert.match(elements.cashFlowPreview.innerHTML, /report-preview-title/);
    assert.match(elements.cashFlowPreview.innerHTML, /class="report-question"/, 'one plain sentence says what the report answers');
    assert.match(elements.cashFlowPreview.innerHTML, /report-answer report-answer-3/, 'the answer is three big numbers, not a wall of tiles');
    assert.match(elements.cashFlowPreview.innerHTML, /تقرير الخزنة الرئيسي/);
    assert.equal(elements.cashFlowPrintBtn.disabled, false);
    assert.equal(elements.cashFlowPdfBtn.disabled, false);
    assert.equal(elements.cashFlowExportBtn.disabled, false);
    assert.equal(elements.cashFlowExcelBtn.disabled, false);
    assert.ok(calls.charts.some(entry => entry.id === 'cashFlowChart'));
    assert.ok(api.getSelectedCashFlowSnapshot());

    api.generateApartmentsReport();
    assert.match(elements.apartmentsReportPreview.innerHTML, /تفاصيل كل شقة/);
    assert.equal(elements.apartmentsPrintBtn.disabled, false);
    assert.equal(elements.apartmentsExcelBtn.disabled, false);
    assert.ok(calls.charts.some(entry => entry.id === 'apartmentsChart'));

    state.income.push({ id: 'i5', month: 'فبراير 2024', amount: 10, cashAccountCode: 'main', purposeCode: 'subscription', residentId: 'r1' });
    api.invalidateExtendedReportsIfStale();
    assert.equal(elements.cashFlowPrintBtn.disabled, true);
    assert.equal(elements.apartmentsPrintBtn.disabled, true);
    assert.equal(api.getSelectedCashFlowSnapshot(), null);
    assert.equal(api.getSelectedApartmentsSnapshot(), null);
});

test('a plain render keeps fresh previews and field-only edits invalidate them', () => {
    const { api, elements, state } = loadExtended();
    api.generateCashFlowReport();
    api.generateApartmentsReport();

    // إعادة الرسم دون تغيّر البيانات لا يجب أن تُبطل المعاينة الصالحة.
    api.invalidateExtendedReportsIfStale();
    assert.equal(elements.cashFlowPrintBtn.disabled, false);
    assert.equal(elements.apartmentsPrintBtn.disabled, false);
    assert.match(elements.cashFlowPreview.innerHTML, /تقرير الخزنة الرئيسي/);

    // تغيير الصندوق بمبلغ ثابت لا يغيّر المجاميع لكنه يغيّر نتيجة التقرير.
    state.income[0].cashAccountCode = 'development';
    api.invalidateExtendedReportsIfStale();
    assert.equal(elements.cashFlowPrintBtn.disabled, true);
    assert.equal(elements.apartmentsPrintBtn.disabled, true);
    assert.equal(elements.cashFlowPreview.dataset.stale, 'true');
});

test('changing a filter invalidates the previewed report and its outputs', () => {
    const { api, elements } = loadExtended();
    api.generateCashFlowReport();
    elements.cashFlowCashAccount.value = 'main';
    api.invalidateCashFlowPreview();
    assert.equal(elements.cashFlowPrintBtn.disabled, true);
    assert.match(elements.cashFlowPreview.innerHTML, /غيّرت الفلاتر/);
    api.generateCashFlowReport();
    assert.equal(api.getSelectedCashFlowSnapshot().cashAccountFilter, 'main');
    assert.match(api.getCashFlowSignature(), /main/);
});

test('CSV, Excel and PDF outputs use the previewed snapshot', async () => {
    const { api, calls } = loadExtended();
    api.generateCashFlowReport();
    api.generateApartmentsReport();
    api.exportCashFlowCsv();
    api.exportApartmentsCsv();
    api.exportCashFlowExcel();
    api.exportApartmentsExcel();
    await api.exportCashFlowPdf();
    await api.exportApartmentsPdf();
    assert.ok(calls.downloads.some(download => /manzil_cashflow_2024-01_2024-02\.csv/.test(download.name)));
    assert.ok(calls.downloads.some(download => /manzil_apartments_2024-01_2024-02\.csv/.test(download.name)));
    assert.equal(calls.excels.length, 2);
    assert.equal(calls.pdfs.length, 2);
    assert.ok(calls.pdfs.some(pdf => pdf.buttonId === 'cashFlowPdfBtn' && /dir="rtl" lang="ar"/.test(pdf.html)));
    assert.ok(calls.pdfs.some(pdf => pdf.buttonId === 'apartmentsPdfBtn' && /تقرير أداء الشقق/.test(pdf.html)));
    assert.match(api.cashFlowCsvRows(api.getSelectedCashFlowSnapshot()).join('|'), /الإجمالي/);
    api.printCashFlowReport();
    api.printApartmentsReport();
    assert.equal(calls.printed, true);
    assert.match(api.renderCashFlowPdfHtml(api.getSelectedCashFlowSnapshot()), /dir="rtl" lang="ar"/);
    assert.match(api.renderApartmentsPdfHtml(api.getSelectedApartmentsSnapshot()), /تقرير أداء الشقق/);
});


test('apartments CSV and Excel carry the same rows, headers and totals', () => {
    const { api, calls } = loadExtended();
    api.generateApartmentsReport();
    api.exportApartmentsCsv();
    api.exportApartmentsExcel();
    const snapshot = api.getSelectedApartmentsSnapshot();
    const expected = api.apartmentsCsvRows(snapshot);
    const excel = calls.excels.find(entry => /manzil_apartments_/.test(entry.filename));
    assert.ok(excel, 'excel export ran');
    // the first sheet is exactly the CSV table: same title, headers, apartment rows and totals row
    assert.deepEqual(excel.sheets[0].rows, expected);
    const csv = calls.downloads.find(download => /manzil_apartments_.*\.csv$/.test(download.name));
    assert.ok(csv, 'csv export ran');
    expected.filter(row => row.length).forEach(row => row.forEach(cell => {
        if (cell !== '') assert.ok(csv.content.includes(String(cell)), 'CSV is missing ' + cell);
    }));
    // no NaN or undefined leaks into either output
    assert.doesNotMatch(csv.content, /NaN|undefined|Infinity/);
    assert.doesNotMatch(JSON.stringify(excel.sheets), /NaN|undefined|Infinity|null/);
});

test('apartments CSV prints the last payment like the screen and a dash when none', () => {
    const { api } = loadExtended();
    api.generateApartmentsReport();
    const rows = api.apartmentsCsvRows(api.getSelectedApartmentsSnapshot());
    const report = api.getSelectedApartmentsSnapshot();
    const header = rows.find(row => row.includes('آخر سداد اشتراك'));
    assert.ok(header, 'the export names the column «آخر سداد اشتراك»');
    const col = header.findIndex(cell => /آخر سداد اشتراك/.test(String(cell)));
    assert.ok(col >= 0);
    rows.slice(1).filter(row => row.length === header.length).forEach(row => assert.ok(!/\d{4}-\d{2}-\d{2}T/.test(String(row[col])), 'no ISO timestamp'));
    assert.ok(rows.slice(1).some(row => row[col] && row[col] !== '—' || row[col] === '—'));
    assert.ok(!rows.slice(1).filter(row => row.length === header.length && row[1] !== 'الإجمالي').some(row => row[col] === ''), 'empty cell exported as dash');
    assert.ok(report);
});


// تقرير الخزنة: كل بلوك بيقول أساسه تحت عنوانه، والفرق بين الأساسين على الوش وعلى الـPDF،
// والمطابقة حركةً حركة هي اللي بتحدد السبب — مفيش سبب مخمّن.
test('the cash flow report prints each block basis and the difference on its face and in the PDF', () => {
    const { api } = loadExtended();
    const report = api.buildCashFlowReport('يناير 2024', 'فبراير 2024');
    const screen = api.renderCashFlowHtml(report);
    const pdf = api.renderCashFlowPdfHtml(report);
    assert.ok((screen.match(/class="report-block-basis"/g) || []).length >= 6, 'every block carries its basis');
    assert.ok(pdf.includes('نقدي بشهر الاستحقاق — عمود التاريخ للعرض بس'), 'the PDF prints the block basis too');
    assert.ok(screen.includes('class="report-diff"'), 'the difference sits on the face of the screen');
    assert.ok(pdf.includes('الفرق بين الأساسين'), 'and it has its own section in the PDF');
    assert.equal(report.actualFlowBridge.residualCents, 0, 'the movement-by-movement bridge closes exactly');
    assert.equal(report.actualFlowBridge.explainedCents, report.actualFlowDifferenceCents);
});

test('an unexplained difference prints no cause, on screen or in the PDF', () => {
    const { api, state } = loadExtended();
    state.income.push({
        id: 'unclassified', residentId: (state.residents[0] || {}).id, month: 'يناير 2024',
        amount: 90, purposeCode: 'subscription', cashAccountCode: 'legacy', date: '2024-01-11'
    });
    const report = api.buildCashFlowReport('يناير 2024', 'فبراير 2024');
    assert.notEqual(report.actualFlowBridge.residualCents, 0, 'a movement outside the three accounts breaks the bridge');
    const screen = api.renderCashFlowHtml(report);
    const pdf = api.renderCashFlowPdfHtml(report);
    assert.ok(screen.includes('report-diff-gap'), 'the gap is declared on the face');
    assert.ok(pdf.includes('مش متفسّر بالكامل'), 'and printed in the PDF');
    assert.ok(!screen.includes('تاريخها داخل الفترة وشهرها بعد نهاية الفترة'), 'no guessed cause on screen');
});

// الحالة اللي الرقمين فيها متساويين بالصدفة لكن المطابقة حركةً حركة ما قفلتش:
// حركة بكود صندوق مش معروف بتقع بره الحسابين، فالتقرير مايقولش «متطابقين».
test('equal closing balances do not claim a match when the bridge does not reconcile', () => {
    const { api, state } = loadExtended();
    const resident = (state.residents[0] || {}).id;
    state.income = [
        { id: 'i1', residentId: resident, month: 'يناير 2024', amount: 100, paymentMethod: 'cash', date: '2024-01-05', cashAccountCode: 'main' },
        { id: 'i2', residentId: resident, month: 'فبراير 2024', amount: 400, paymentMethod: 'cash', date: '2024-02-05', cashAccountCode: 'development', purposeCode: 'development' },
        { id: 'i3', residentId: resident, month: 'يناير 2024', amount: 90, paymentMethod: 'cash', date: '2024-03-11', cashAccountCode: 'main' },
        { id: 'legacy', residentId: resident, month: 'يناير 2024', amount: 90, paymentMethod: 'cash', purposeCode: 'subscription', cashAccountCode: 'legacy', date: '2024-01-11' }
    ];
    state.expenses = [{ id: 'e1', title: 'كهرباء', category: 'كهرباء', month: 'يناير 2024', amount: 50, date: '2024-01-10', cashAccountCode: 'main' }];
    state.cashTransfers = [{ id: 't1', fromAccountCode: 'main', toAccountCode: 'development', amount: 200, transferredAt: '2024-02-15' }];
    const report = api.buildCashFlowReport('يناير 2024', 'فبراير 2024');
    const screen = api.renderCashFlowHtml(report);
    const pdf = api.renderCashFlowPdfHtml(report);
    assert.equal(report.actualFlowBridge.differenceCents, 0, 'the two closing balances happen to be equal');
    assert.notEqual(report.actualFlowBridge.residualCents, 0, 'but the bridge is still open');
    assert.ok(!screen.includes('الأساسين متطابقين في الفترة دي'), 'no match claim while the bridge is open');
    assert.ok(screen.includes('report-diff-gap'), 'the open bridge is declared on screen');
    // الرقمين متساويين: الجملة الأولى بتقول كده، والتانية بتفصل المتبقي عن رصيد الخزنة.
    assert.ok(screen.includes('مفيش فرق بين الإجماليين'), 'the totals are stated as equal');
    assert.ok(screen.includes('ما قفلتش'), 'and it says the reconciliation did not close');
    // التقرير مابيطمّنش عن الرصيد الحقيقي: بيقصر الكلام على الإجماليين المعروضين.
    assert.ok(screen.includes('مش فرق بين الإجماليين المعروضين'), 'scoped to the shown totals');
    assert.ok(!/نقص في رصيد الخزنة/.test(screen), 'no reassurance about the real treasury balance');
    assert.ok(!/صندوق مش معروف/.test(screen), 'no guessed cause in the gap line');
    assert.ok(pdf.includes('ما قفلتش'), 'the PDF says the same thing');
    assert.ok(pdf.includes('مش فرق بين الإجماليين المعروضين'), 'the PDF keeps the same scope');
    assert.ok(!/نقص في رصيد الخزنة/.test(pdf), 'and does not reassure about the real balance');
    assert.ok(!/صندوق مش معروف/.test(pdf), 'no guessed cause in the PDF gap either');
});
