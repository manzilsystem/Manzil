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
const digitHelpers = require('./helpers/digits.cjs');

const reports = __readReportsBundle();
const monthNames = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function toCents(value) {
    const amount = Number(value);
    return Number.isFinite(amount) ? Math.round(amount * 100) : 0;
}

function monthLabelToKey(month) {
    const [name, year] = String(month || '').trim().split(/\s+/);
    const index = monthNames.indexOf(name);
    return index < 0 || !/^\d{4}$/.test(year || '') ? null : `${year}-${String(index + 1).padStart(2, '0')}-01`;
}

function makeGetPaidAmountForMonth(state) {
    return (residentId, month) => {
        const paidCents = (state.income || []).reduce((sum, payment) => {
            if (payment.residentId !== residentId || payment.month !== month) return sum;
            const amount = Number(payment.amount);
            return sum + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0);
        }, 0);
        return paidCents / 100;
    };
}

function getSubscriptionAmountForMonth(state, resident, month) {
    if (!resident) return 0;
    const monthKey = monthLabelToKey(month);
    const rates = Array.isArray(resident.subscriptionRates) ? resident.subscriptionRates : [];
    if (!monthKey || !rates.length) return Number(resident.monthlyAmount ?? state.defaultSubscription) || 0;
    const applicable = rates
        .filter(rate => /^\d{4}-\d{2}-01$/.test(rate.effectiveMonth) && rate.effectiveMonth <= monthKey)
        .sort((a, b) => a.effectiveMonth.localeCompare(b.effectiveMonth));
    return applicable.length
        ? Math.max(0, Number(applicable[applicable.length - 1].monthlyAmount) || 0)
        : 0;
}

const baseResident = {
    id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100,
    createdAt: '2024-01-01T00:00:00.000Z'
};

function loadReport(options = {}) {
    const elements = {
        periodReportPreset: { value: options.preset ?? '6' },
        periodReportFrom: { value: options.from ?? 'يناير 2024' },
        periodReportTo: { value: options.to ?? 'مارس 2024' },
        periodReportPreview: { innerHTML: '', dataset: {} },
        periodReportPrintBtn: { disabled: true },
        periodReportExportBtn: { disabled: true },
        printBuildingTitle: { textContent: '' },
        printBuildingMeta: { textContent: '' }
    };
    const state = {
        buildingName: 'عمارة النور',
        managerName: 'المدير',
        residents: [baseResident],
        income: [
            { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash' },
            { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 40, paymentMethod: 'cash' }
        ],
        expenses: [{ id: 'e1', month: 'فبراير 2024', title: 'كهرباء', amount: 25, category: 'صيانة' }],
        adjustments: [],
        ...options.state
    };
    const calls = { print: 0, toasts: [] };
    const getPaid = makeGetPaidAmountForMonth(state);
    const getSub = (resident, month) => getSubscriptionAmountForMonth(state, resident, month);
    const sandbox = {
        state,
        monthsNames: monthNames,
        getCurrentMonth: () => options.currentMonth || 'مارس 2024',
        monthLabelToKey,
        getResidentBillingStartKey: resident => {
            const stored = String(resident?.billingStartMonth || '').match(/^(\d{4})-(0[1-9]|1[0-2])(?:-01)?$/);
            if (stored) return `${stored[1]}-${stored[2]}-01`;
            const created = new Date(resident?.createdAt || Date.now());
            return Number.isNaN(created.getTime())
                ? null
                : `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-01`;
        },
        toCents,
        ...digitHelpers, fmtNum: value => String(Number(value) || 0),
        fmtMoney: value => `${String(Number(value) || 0)} ج.م`,
        esc: value => String(value ?? '').replace(/[&<>"']/g, character => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[character])),
        formatDate: () => '01/03/2024',
        getIncomePaymentMethodLabel: method => ({
            cash: 'نقدًا', wallet: 'محفظة إلكترونية', instapay: 'InstaPay', bank_transfer: 'تحويل بنكي'
        }[method] || 'غير محدد'),
        getPaidAmountForMonth: getPaid,
        getSubscriptionAmountForMonth: getSub,
        getAdjustmentAmountForMonth: (residentId, month) => {
            const monthKey = monthLabelToKey(month);
            return (state.adjustments || []).reduce((sum, adjustment) => {
                if (adjustment.residentId !== residentId || adjustment.effectiveMonth !== monthKey) return sum;
                return sum + toCents(adjustment.amount);
            }, 0) / 100;
        },
        getMonthOutstanding: (resident, month) => {
            const dueCents = toCents(getSub(resident, month));
            const paidCents = toCents(getPaid(resident.id, month));
            const monthKey = monthLabelToKey(month);
            const adjustmentCents = (state.adjustments || []).reduce((sum, adjustment) => {
                if (adjustment.residentId !== resident.id || adjustment.effectiveMonth !== monthKey) return sum;
                return sum + toCents(adjustment.amount);
            }, 0);
            return Math.max(0, dueCents - adjustmentCents - paidCents) / 100;
        },
        // عدّادات الشقق من نفس المرور اللي بيحسب المستحق — المصدر الرسمي هو العميل (getCollectionStatsForMonths).
        getMonthCollectionStats: (month, statsOptions = {}) => {
            const residentId = statsOptions && statsOptions.residentId;
            const monthKey = monthLabelToKey(month);
            let dueCents = 0;
            let paidCents = 0;
            let countedCents = 0;
            let dueUnits = 0;
            let paidUnits = 0;
            let partialUnits = 0;
            let unpaidUnits = 0;
            (state.residents || []).forEach(resident => {
                if (residentId && resident.id !== residentId) return;
                const adjustmentCents = (state.adjustments || []).reduce((sum, adjustment) => {
                    if (adjustment.residentId !== resident.id || adjustment.effectiveMonth !== monthKey) return sum;
                    return sum + toCents(adjustment.amount);
                }, 0);
                const due = Math.max(0, toCents(getSub(resident, month)) - adjustmentCents);
                const paid = toCents(getPaid(resident.id, month));
                dueCents += due;
                paidCents += paid;
                countedCents += Math.min(paid, due);
                if (due > 0) {
                    dueUnits += 1;
                    if (paid >= due) paidUnits += 1;
                    else if (paid > 0) partialUnits += 1;
                    else unpaidUnits += 1;
                }
            });
            return { dueCents, paidCents, countedCents, rate: dueCents > 0 ? Math.round((countedCents / dueCents) * 100) : null,
                dueUnits, paidUnits, partialUnits, unpaidUnits };
        },
        requireManager: () => true,
        toast: (message, kind) => calls.toasts.push(`${kind}:${message}`),
        setTimeout: () => {},
        Blob: class { constructor(parts, options) { sandbox.__blob = { parts, type: options && options.type }; } },
        URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }
    };
    if (options.noCollectionStats) delete sandbox.getMonthCollectionStats;
    if (options.globals) Object.assign(sandbox, options.globals);
    if (options.rpcResult) {
        sandbox.supabaseClient = {
            rpc: async (...args) => {
                sandbox.rpcCall = args;
                return options.rpcResult;
            }
        };
        sandbox.activeBuildingId = options.buildingId || 'building-1';
        sandbox.currentUserRole = options.role || 'manager';
    }
    const app = vm.runInNewContext(
        reports + '\n({\n            buildPeriodReport, buildOperatingProfitReport, OPERATING_PROFIT_TITLE, buildPeriodMonthKeys, generatePeriodReport, renderPeriodReportHtml, renderPeriodReportPdfHtml,\n            applyPeriodReportPreset, onPeriodReportRangeChange, exportPeriodReportCsv, printPeriodReport,\n            getPeriodReportSignature, invalidatePeriodReportPreview, invalidatePeriodReportIfStale, clearPeriodReportPreview,\n            getPeriodMonthSpan, getPeriodRangeError, PERIOD_REPORT_MAX_MONTHS,\n            normalizeServerPeriodReport, fetchPeriodReportFromDatabase\n        })',
        sandbox
    );
    sandbox.window = {
        print() { calls.print += 1; },
        addEventListener() {}
    };
    sandbox.document = {
        getElementById: id => elements[id] || null,
        querySelector: () => null,
        querySelectorAll: () => [],
        body: { classList: { add() {}, remove() {} } },
        createElement: () => ({
            href: '',
            download: '',
            click() {
                calls.download = { filename: this.download, content: String(sandbox.__blob.parts[0]) };
            }
        })
    };
    return { app, sandbox, state, elements, calls };
}

// Report tables show Arabic-Indic digits on screen; these structure checks compare the Latin form.
const latinDigits = html => String(html).replace(/[٠-٩]/g, digit => String(digit.charCodeAt(0) - 1632)).replace(/٪/g, '%').replace(/٫/g, '.').replace(/٬/g, ',');

// صفوف تقرير الفترة كما تصل من الـRPC: المفاتيح اللي الخادم بيبعتها بس.
function periodRpcMonths(extra) {
    return [
        { key: '2024-01-01', expectedCents: 10000, adjustmentCents: 0, totalIncomeCents: 14000, movementCount: 2, collectedCents: 10000, otherIncomeCents: 4000, outstandingCents: 0, expenseCents: 0, netCents: 14000, rate: 100 },
        { key: '2024-02-01', expectedCents: 10000, adjustmentCents: 0, totalIncomeCents: 4000, movementCount: 1, collectedCents: 4000, otherIncomeCents: 0, outstandingCents: 6000, expenseCents: 2500, netCents: 1500, rate: 40 },
        { key: '2024-03-01', expectedCents: 10000, adjustmentCents: 0, totalIncomeCents: 0, movementCount: 0, collectedCents: 0, otherIncomeCents: 0, outstandingCents: 10000, expenseCents: 0, netCents: 0, rate: 0 }
    ].map((row, index) => (typeof extra === 'function' ? { ...row, ...extra(row, index) } : row));
}

function serverReportPayload(months, extra = {}) {
    return { months, methods: extra.methods || [], purposes: [], generatedAt: '2024-04-01T00:00:00.000Z' };
}

async function loadPeriodReportFromRpc(months, options = {}) {
    const harness = loadReport({ ...options, rpcResult: { data: serverReportPayload(months), error: null } });
    harness.app.generatePeriodReport();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    return harness;
}

test('period preview adopts an authorized database report and preserves its guards', async () => {
    const { app, sandbox, elements } = loadReport({
        rpcResult: {
            data: {
                months: [
                    { key: '2024-01-01', expectedCents: 9000, adjustmentCents: 1000, totalIncomeCents: 6000, movementCount: 2, collectedCents: 5000, otherIncomeCents: 1000, outstandingCents: 4000, expenseCents: 2000, netCents: 4000, rate: 56 },
                    { key: '2024-02-01', expectedCents: 10000, adjustmentCents: 0, totalIncomeCents: 0, movementCount: 0, collectedCents: 0, otherIncomeCents: 0, outstandingCents: 10000, expenseCents: 0, netCents: 0, rate: 0 },
                    { key: '2024-03-01', expectedCents: 10000, adjustmentCents: 0, totalIncomeCents: 0, movementCount: 0, collectedCents: 0, otherIncomeCents: 0, outstandingCents: 10000, expenseCents: 0, netCents: 0, rate: 0 }
                ],
                methods: [{ code: 'cash', count: 2, cents: 6000, share: 100 }],
                purposes: [{ code: 'subscription', count: 2, cents: 6000 }],
                generatedAt: '2024-04-01T00:00:00.000Z'
            },
            error: null
        }
    });
    app.generatePeriodReport();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(sandbox.rpcCall[0], 'get_period_report');
    assert.equal(JSON.stringify(sandbox.rpcCall[1]), JSON.stringify({
        p_building_id: 'building-1',
        p_from_month: '2024-01-01',
        p_to_month: '2024-03-01',
        p_purpose_code: null,
        p_cash_account_code: null,
        p_resident_id: null
    }));
    assert.equal(elements.periodReportPreview.innerHTML.includes('مصدر الحساب: قاعدة البيانات'), true);
    assert.equal(sandbox.window.__manzilPeriodReportRequestToken > 0, true);
});

test('period preview re-enables local actions when the database returns an unusable report', async () => {
    const { app, elements } = loadReport({
        rpcResult: {
            data: {
                months: [{ key: '2024-02-01' }],
                methods: [],
                purposes: [],
                generatedAt: '2024-04-01T00:00:00.000Z'
            },
            error: null
        }
    });
    app.generatePeriodReport();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));

    assert.equal(elements.periodReportPreview.innerHTML.includes('مصدر الحساب: قاعدة البيانات'), false);
    // العنوان بيقول اسم التقرير مرة واحدة، والفترة بتبدأ سطر الوصف من غير تكرار للاسم.
    assert.match(elements.periodReportPreview.innerHTML, /report-preview-title">تقرير الفترة/);
    assert.match(elements.periodReportPreview.innerHTML, /report-preview-meta">يناير ٢٠٢٤ – مارس ٢٠٢٤/);
    assert.equal(elements.periodReportPreview.innerHTML.split('تقرير الفترة').length - 1, 1);
    assert.equal(elements.periodReportPrintBtn.disabled, false);
    assert.equal(elements.periodReportExportBtn.disabled, false);
});

test('period preview keeps the local report when the database RPC fails', async () => {
    const { app, elements } = loadReport({ rpcResult: { data: null, error: new Error('offline') } });
    app.generatePeriodReport();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(elements.periodReportPreview.innerHTML.includes('مصدر الحساب: قاعدة البيانات'), false, elements.periodReportPreview.innerHTML);
    assert.equal(elements.periodReportPrintBtn.disabled, false);
});

test('period report bills every month in the range and totals in cents', () => {
    const { app } = loadReport();
    const report = app.buildPeriodReport('يناير 2024', 'مارس 2024');
    assert.equal(report.months.map(row => row.month).join('|'), 'يناير 2024|فبراير 2024|مارس 2024');
    assert.equal(report.months.map(row => row.expectedCents).join('|'), '10000|10000|10000');
    assert.equal(report.months.map(row => row.collectedCents).join('|'), '10000|4000|0');
    assert.equal(report.months.map(row => row.outstandingCents).join('|'), '0|6000|10000');
    assert.equal(report.months.map(row => row.rate).join('|'), '100|40|0');
    assert.equal(report.totals.expectedCents, 30000);
    assert.equal(report.totals.collectedCents, 14000);
    assert.equal(report.totals.outstandingCents, 16000);
    assert.equal(report.totals.expenseCents, 2500);
    assert.equal(report.totals.netCents, 11500);
    assert.equal(report.totals.unpaidMonths, 2);
    assert.equal(report.totals.rate, 47);
    assert.equal(report.rangeLabel, 'يناير 2024 – مارس 2024');
});

test('period report shows other income so net matches collected, other and expenses', () => {
    const { app } = loadReport({
        state: {
            income: [
                { id: 'o1', residentId: 'r1', month: 'فبراير 2024', amount: 100, paymentMethod: 'cash', purposeCode: 'subscription' },
                { id: 'o2', residentId: 'r1', month: 'فبراير 2024', amount: 50, paymentMethod: 'cash', purposeCode: 'donation' }
            ],
            expenses: [{ id: 'e1', month: 'فبراير 2024', amount: 20, description: 'نظافة' }]
        }
    });
    const report = app.buildPeriodReport('فبراير 2024', 'فبراير 2024');
    const row = report.months[0];
    assert.equal(row.collectedCents, 10000);
    assert.equal(row.otherIncomeCents, 5000);
    assert.equal(row.expenseCents, 2000);
    assert.equal(row.netCents, 13000);
    const html = app.renderPeriodReportHtml(report);
    assert.match(html, /إيرادات أخرى/);
});

test('period report caps the displayed rate and flags negative payments and empty expenses', () => {
    const { app } = loadReport({
        state: {
            income: [
                { id: 'n1', residentId: 'r1', month: 'فبراير 2024', amount: 900, paymentMethod: 'cash', purposeCode: 'subscription' },
                { id: 'n2', residentId: 'r1', month: 'فبراير 2024', amount: -40, paymentMethod: 'cash', purposeCode: 'subscription' }
            ],
            expenses: [{ id: 'e2', month: 'فبراير 2024', amount: '', description: 'بدون مبلغ' }]
        }
    });
    const report = app.buildPeriodReport('فبراير 2024', 'فبراير 2024');
    assert.equal(report.months[0].collectedCents, 90000);
    assert.equal(report.totals.negativePaymentCount, 1);
    assert.equal(report.totals.emptyExpenseCount, 1);
    const html = app.renderPeriodReportHtml(report);
    assert.match(html, /100%/);
    assert.doesNotMatch(html, /900%/);
    assert.equal(report.totals.advanceCents, 80000);
    assert.match(html, /مدفوع مقدمًا/);
    assert.match(html, /سالبة/);
    assert.match(html, /بلا مبلغ/);
});

test('period report nets waivers and discounts out of expected dues', () => {
    const { app, sandbox } = loadReport({
        state: {
            adjustments: [
                { id: 'a1', residentId: 'r1', effectiveMonth: '2024-02-01', kind: 'waiver', amount: 30, reason: 'إعفاء' }
            ]
        }
    });
    const report = app.buildPeriodReport('يناير 2024', 'مارس 2024');
    assert.equal(report.months.map(row => row.expectedCents).join('|'), '10000|7000|10000');
    assert.equal(report.months.map(row => row.adjustmentCents).join('|'), '0|3000|0');
    assert.equal(report.months[1].outstandingCents, 3000);
    assert.equal(report.totals.expectedCents, 27000);
    assert.equal(report.totals.adjustmentCents, 3000);
    assert.equal(report.totals.outstandingCents, 13000);
    assert.match(app.renderPeriodReportHtml(report), /إعفاء\/تخفيض/);
    const signature = app.getPeriodReportSignature('يناير 2024', 'مارس 2024');
    sandbox.state.adjustments.push({
        id: 'a2', residentId: 'r1', effectiveMonth: '2024-01-01', kind: 'discount', amount: 10, reason: 'خصم'
    });
    assert.notEqual(app.getPeriodReportSignature('يناير 2024', 'مارس 2024'), signature);
});

test('period report crosses year boundaries without dropping months', () => {
    const { app } = loadReport();
    const keys = app.buildPeriodMonthKeys('نوفمبر 2024', 'فبراير 2025');
    assert.equal(keys.join('|'), '2024-11-01|2024-12-01|2025-01-01|2025-02-01');
    const report = app.buildPeriodReport('نوفمبر 2024', 'فبراير 2025');
    assert.equal(report.months.length, 4);
    assert.equal(report.months[2].month, 'يناير 2025');
});

test('period report only bills residents who had joined by each month', () => {
    const { app } = loadReport({
        state: {
            residents: [
                baseResident,
                { id: 'r2', name: 'سالم', apartmentNumber: '4', monthlyAmount: 200, createdAt: '2024-03-01T00:00:00.000Z' }
            ]
        }
    });
    const report = app.buildPeriodReport('يناير 2024', 'مارس 2024');
    assert.equal(report.months.map(row => row.expectedCents).join('|'), '10000|10000|30000');
});

test('period report applies the subscription rate effective in each month', () => {
    const { app } = loadReport({
        state: {
            residents: [{
                ...baseResident,
                subscriptionRates: [
                    { effectiveMonth: '2024-01-01', monthlyAmount: 100 },
                    { effectiveMonth: '2024-03-01', monthlyAmount: 150 }
                ]
            }]
        }
    });
    const report = app.buildPeriodReport('يناير 2024', 'مارس 2024');
    assert.equal(report.months.map(row => row.expectedCents).join('|'), '10000|10000|15000');
});

test('period report leaves the rate blank when a month carries no dues', () => {
    const { app } = loadReport({ state: { residents: [] } });
    const report = app.buildPeriodReport('يناير 2024', 'فبراير 2024');
    assert.equal(report.months.map(row => row.rate).join('|'), '|');
    assert.equal(report.totals.rate, null);
    assert.match(app.renderPeriodReportHtml(report), /—/);
});

test('a reversed period range produces no report and explains itself', () => {
    const { app, elements, calls } = loadReport({ from: 'مارس 2024', to: 'يناير 2024' });
    assert.equal(app.buildPeriodReport('مارس 2024', 'يناير 2024'), null);
    app.generatePeriodReport();
    assert.match(elements.periodReportPreview.innerHTML, /الفترة غير صحيحة/);
    assert.equal(elements.periodReportPrintBtn.disabled, true);
    assert.ok(calls.toasts.some(entry => entry.includes('شهر البداية بعد شهر النهاية')));
});

test('a period range of exactly 60 months builds the full month list', () => {
    const { app } = loadReport();
    const keys = app.buildPeriodMonthKeys('يناير 2019', 'ديسمبر 2023');
    assert.equal(app.PERIOD_REPORT_MAX_MONTHS, 60);
    assert.equal(keys.length, 60);
    assert.equal(keys[0], '2019-01-01');
    assert.equal(keys[59], '2023-12-01');
    assert.equal(app.buildPeriodReport('يناير 2019', 'ديسمبر 2023').months.length, 60);
});

test('a period longer than 60 months is rejected instead of silently truncated', () => {
    const { app, elements, calls } = loadReport({ from: 'ديسمبر 2018', to: 'ديسمبر 2023' });
    assert.equal(app.getPeriodMonthSpan('2018-12-01', '2023-12-01'), 61);
    assert.equal(app.buildPeriodMonthKeys('ديسمبر 2018', 'ديسمبر 2023'), null);
    assert.equal(app.buildPeriodReport('ديسمبر 2018', 'ديسمبر 2023'), null);
    assert.match(app.getPeriodRangeError('ديسمبر 2018', 'ديسمبر 2023'), /أقصى مدة لتقرير الفترة 60 شهرًا/);

    app.generatePeriodReport();
    assert.match(elements.periodReportPreview.innerHTML, /أقصى مدة لتقرير الفترة 60 شهرًا/);
    assert.equal(elements.periodReportPrintBtn.disabled, true);
    assert.equal(elements.periodReportExportBtn.disabled, true);
    assert.ok(calls.toasts.some(entry => entry.includes('أقصى مدة لتقرير الفترة 60 شهرًا')));
});

test('a rejected long range keeps its signature tied to the selected endpoints only', () => {
    const { app, state } = loadReport();
    const signature = app.getPeriodReportSignature('ديسمبر 2018', 'ديسمبر 2023');
    state.income.push({ id: 'mid', residentId: 'r1', month: 'مايو 2020', amount: 10, paymentMethod: 'cash' });
    assert.equal(app.getPeriodReportSignature('ديسمبر 2018', 'ديسمبر 2023'), signature);
    state.income.push({ id: 'edge', residentId: 'r1', month: 'ديسمبر 2023', amount: 10, paymentMethod: 'cash' });
    assert.notEqual(app.getPeriodReportSignature('ديسمبر 2018', 'ديسمبر 2023'), signature);
});

test('period preview gates print and csv until a fresh preview exists', () => {
    const { app, elements, calls, sandbox } = loadReport();
    app.generatePeriodReport();
    // العنوان بيقول اسم التقرير مرة واحدة، والفترة بتبدأ سطر الوصف من غير تكرار للاسم.
    assert.match(elements.periodReportPreview.innerHTML, /report-preview-title">تقرير الفترة/);
    assert.match(elements.periodReportPreview.innerHTML, /report-preview-meta">يناير ٢٠٢٤ – مارس ٢٠٢٤/);
    assert.equal(elements.periodReportPreview.innerHTML.split('تقرير الفترة').length - 1, 1);
    assert.match(elements.periodReportPreview.innerHTML, /<tfoot>/);
    assert.equal(elements.periodReportPrintBtn.disabled, false);
    assert.equal(elements.periodReportExportBtn.disabled, false);

    app.printPeriodReport();
    assert.equal(calls.print, 1);

    app.exportPeriodReportCsv();
    assert.equal(calls.download.filename, 'manzil_period_2024-01_2024-03.csv');
    const lines = calls.download.content.replace(/^\uFEFF/, '').split('\r\n');
    // عدّادات الشقق بتيجي من نفس مصدر الحساب، فبتظهر في الـCSV مع المبالغ.
    assert.equal(lines[0], '"الشهر","المستحق","المحصّل","غير المحصّل","شقق دفعت","شقق جزئي","شقق ما دفعتش","نسبة التحصيل %","إيرادات أخرى","المصروف","الصافي"');
    assert.equal(lines[1], '"يناير 2024","100","100","0","1","0","0","100","0","0","100"');
    assert.equal(lines[4], '"الإجمالي","300","140","160","1","1","1","47","0","25","115"');
    assert.equal(lines[5], '');
    assert.equal(lines[6], '"طريقة التحصيل","عدد الحركات","المبلغ","نسبته من المحصّل %"');
    assert.equal(lines[7], '"نقدًا","2","140","100"');
    assert.equal(lines.length, 8);

    sandbox.state.income.push({ id: 'i3', residentId: 'r1', month: 'مارس 2024', amount: 150, paymentMethod: 'cash' });
    app.invalidatePeriodReportIfStale();
    assert.match(elements.periodReportPreview.innerHTML, /تغيّرت البيانات/);
    assert.equal(elements.periodReportPrintBtn.disabled, true);
    assert.equal(elements.periodReportExportBtn.disabled, true);

    app.generatePeriodReport();
    elements.periodReportTo.value = 'أبريل 2024';
    app.onPeriodReportRangeChange();
    assert.match(elements.periodReportPreview.innerHTML, /تغيّرت الفترة أو الفلتر أو البيانات/);
    assert.equal(sandbox.document.getElementById('periodReportPreset').value, 'custom');

    app.printPeriodReport();
    assert.equal(calls.print, 1, 'print must refuse a range that no longer matches the preview');
});

test('period quick presets fill the range from the current month', () => {
    const three = loadReport({ preset: '3' });
    three.app.applyPeriodReportPreset();
    assert.equal(three.elements.periodReportFrom.value, 'يناير 2024');
    assert.equal(three.elements.periodReportTo.value, 'مارس 2024');

    const yearStart = loadReport({ preset: 'ytd', currentMonth: 'أبريل 2024', from: 'يناير 2024', to: 'أبريل 2024' });
    yearStart.app.applyPeriodReportPreset();
    assert.equal(yearStart.elements.periodReportFrom.value, 'يناير 2024');
    assert.equal(yearStart.elements.periodReportTo.value, 'أبريل 2024');

    const custom = loadReport({ preset: 'custom', from: 'فبراير 2024', to: 'مارس 2024' });
    custom.app.applyPeriodReportPreset();
    assert.equal(custom.elements.periodReportFrom.value, 'فبراير 2024');
});

test('period signature follows residents and subscription settings inside the range', () => {
    const { app, state } = loadReport({ state: { defaultSubscription: 100 } });
    const signature = app.getPeriodReportSignature('يناير 2024', 'مارس 2024');
    state.defaultSubscription = 250;
    assert.notEqual(app.getPeriodReportSignature('يناير 2024', 'مارس 2024'), signature);
    state.defaultSubscription = 100;
    state.expenses.push({ id: 'e2', month: 'أبريل 2024', title: 'خارج الفترة', amount: 999 });
    assert.equal(app.getPeriodReportSignature('يناير 2024', 'مارس 2024'), signature);
});

const mixedChannels = {
    income: [
        { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash' },
        { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 40, paymentMethod: 'cash' },
        { id: 'i3', residentId: 'r1', month: 'فبراير 2024', amount: 60, paymentMethod: 'instapay' },
        { id: 'i4', residentId: 'r1', month: 'مارس 2024', amount: 10, paymentMethod: 'wallet' },
        { id: 'i5', residentId: 'r1', month: 'أبريل 2024', amount: 500, paymentMethod: 'bank_transfer' }
    ]
};

test('period report splits collections by channel and the split equals collected', () => {
    const { app } = loadReport({ state: mixedChannels });
    const report = app.buildPeriodReport('يناير 2024', 'مارس 2024');
    assert.equal(report.methods.map(item => item.label).join('|'), 'نقدًا|InstaPay|محفظة إلكترونية');
    assert.equal(report.methods.map(item => item.cents).join('|'), '14000|6000|1000');
    assert.equal(report.methods.map(item => item.count).join('|'), '2|1|1');
    // أكبر باقي: ٦٧+٢٨+٥ = ١٠٠ بالظبط (التقريب العادي كان بيطلّع ١٠١).
    assert.equal(report.methods.map(item => item.share).join('|'), '67|28|5');
    assert.equal(report.methods.reduce((sum, item) => sum + item.cents, 0), report.totals.collectedCents);
});

test('the period preview lists each channel with its movement count and share', () => {
    const { app } = loadReport({ state: mixedChannels });
    const html = latinDigits(app.renderPeriodReportHtml(app.buildPeriodReport('يناير 2024', 'مارس 2024')));
    assert.match(html, /التحصيل حسب الطريقة <span class="report-block-count">3<\/span>/);
    assert.match(html, /<td>InstaPay<\/td><td class="sheet-num">1<\/td><td class="sheet-num">28%<\/td>/);
    assert.match(html, /<span class="sheet-positive">140<span class="cur"> ج\.م<\/span><\/span>/);
    assert.match(html, /توزيع الطرق يغطي كل تحصيلات أشهر الفترة، ومجموعه يساوي إجمالي التحصيل/);
});

test('a period without collections says so instead of inventing channels', () => {
    const { app } = loadReport({ state: { income: [] } });
    const report = app.buildPeriodReport('يناير 2024', 'فبراير 2024');
    assert.equal(report.methods.length, 0);
    assert.equal(report.totals.collectedCents, 0);
    const html = app.renderPeriodReportHtml(report);
    assert.match(html, /<span class="report-block-count">0<\/span>/);
    assert.match(html, /لا تحصيلات في هذه الفترة\./);
});

test('switching a payment to another channel invalidates the period signature', () => {
    const { app, state } = loadReport();
    const signature = app.getPeriodReportSignature('يناير 2024', 'مارس 2024');
    state.income[0].paymentMethod = 'instapay';
    assert.notEqual(app.getPeriodReportSignature('يناير 2024', 'مارس 2024'), signature);
});

test('flat counters: a client model without the counters hides the columns in screen, PDF and CSV', async () => {
    const months = periodRpcMonths();
    const { app, elements, calls } = await loadPeriodReportFromRpc(months, { noCollectionStats: true });
    // العميل مش بيعرّف عدّاد الشقق: الحقل غايب، مش صفر، فالعمودين يختفوا.
    assert.doesNotMatch(elements.periodReportPreview.innerHTML, /شقق دفعت/);
    assert.doesNotMatch(elements.periodReportPreview.innerHTML, /شقق ما دفعتش/);
    const local = app.buildPeriodReport('يناير 2024', 'مارس 2024');
    const report = app.normalizeServerPeriodReport(serverReportPayload(months), local);
    assert.equal(report.hasUnitCounts, false);
    assert.equal(report.months.some(row => 'paidUnits' in row), false);
    assert.doesNotMatch(app.renderPeriodReportPdfHtml(report), /شقق ما دفعتش/);
    app.exportPeriodReportCsv();
    assert.doesNotMatch(calls.download.content, /شقق دفعت/);
});

test('flat counters: a real zero still prints ٠ in screen, PDF and CSV', async () => {
    // عمارة من غير شقق: العدّادات صفر حقيقي من نفس مصدر الحساب، فالعمودين يظهروا بأصفار.
    const months = periodRpcMonths();
    const { app, elements, calls } = await loadPeriodReportFromRpc(months, { state: { residents: [], income: [] } });
    assert.match(elements.periodReportPreview.innerHTML, /شقق دفعت/);
    assert.match(elements.periodReportPreview.innerHTML, /شقق ما دفعتش/);
    const local = app.buildPeriodReport('يناير 2024', 'مارس 2024');
    const report = app.normalizeServerPeriodReport(serverReportPayload(months), local);
    assert.equal(report.hasUnitCounts, true);
    assert.equal(report.months.every(row => row.paidUnits === 0 && row.partialUnits === 0 && row.unpaidUnits === 0), true);
    assert.match(latinDigits(app.renderPeriodReportPdfHtml(report)), /شقق دفعت/);
    app.exportPeriodReportCsv();
    const lines = calls.download.content.replace(/^\uFEFF/, '').split('\r\n');
    assert.equal(lines[0].includes('"شقق دفعت","شقق جزئي","شقق ما دفعتش"'), true);
    assert.equal(lines[1].includes('"0","0","0"'), true);
});

test('flat counters: the client model owns the numbers and the server copy must match it', async () => {
    // الـRPC بيرجّع عدّادات مختلفة تمامًا — التقرير لازم يعرض عدّادات العميل، مش عدّادات السيرفر.
    const months = periodRpcMonths(() => ({ dueUnits: 9, paidUnits: 9, partialUnits: 0, unpaidUnits: 9 }));
    const { app, elements, calls } = await loadPeriodReportFromRpc(months);
    assert.match(elements.periodReportPreview.innerHTML, /شقق دفعت/);
    const local = app.buildPeriodReport('يناير 2024', 'مارس 2024');
    const report = app.normalizeServerPeriodReport(serverReportPayload(months), local);
    // يناير: شقة واحدة دفعت كامل. فبراير: دفعت ٤٠ من ١٠٠ → جزئي. مارس: مفيش دفع → ما دفعتش.
    assert.equal(report.months[0].paidUnits, 1);
    assert.equal(report.months[0].partialUnits, 0);
    assert.equal(report.months[0].unpaidUnits, 0);
    assert.equal(report.months[1].partialUnits, 1);
    assert.equal(report.months[2].unpaidUnits, 1);
    assert.equal(report.totals.paidUnits, 1);
    assert.equal(report.totals.partialUnits, 1);
    assert.equal(report.totals.unpaidUnits, 1);
    // وكل صف: المستحق = دفعت + جزئي + ما دفعتش.
    report.months.forEach(row => {
        assert.equal(row.dueUnits, row.paidUnits + row.partialUnits + row.unpaidUnits);
    });
    const csv = latinDigits((() => { app.exportPeriodReportCsv(); return calls.download.content; })());
    assert.equal(csv.split('\r\n')[1].includes('"1","0","0"'), true);
});

test('month-by-purpose block comes from the server split and hides when the payload has none', async () => {
    const withSplit = periodRpcMonths(row => ({
        purposeCents: row.key === '2024-01-01'
            ? { subscription: 10000, donation: 4000 }
            : { subscription: 4000 }
    }));
    const { app, elements, sandbox } = await loadPeriodReportFromRpc(withSplit);
    assert.match(elements.periodReportPreview.innerHTML, /التحصيل حسب الغرض شهرًا بشهر/);
    // طبقة الحالة هي اللي بتترجم كود الغرض لاسم عربي؛ من غيرها كل الأكواد بتقع على نفس الاسم.
    sandbox.getIncomePurposeLabel = code => ({ subscription: 'اشتراك شهري', donation: 'تبرعات' }[code] || 'أخرى');
    const local = app.buildPeriodReport('يناير 2024', 'مارس 2024');
    const normalized = app.normalizeServerPeriodReport(serverReportPayload(withSplit), local);
    assert.equal(normalized.months[0].purposeCents['اشتراك شهري'], 10000);
    assert.equal(normalized.months[0].purposeCents['تبرعات'], 4000);
    assert.equal(normalized.totals.purposeCents['اشتراك شهري'], 18000);
    const plain = periodRpcMonths();
    const bare = app.normalizeServerPeriodReport(serverReportPayload(plain), local);
    assert.equal(Object.keys(bare.totals.purposeCents).length, 0);
    assert.doesNotMatch(app.renderPeriodReportHtml(bare), /التحصيل حسب الغرض شهرًا بشهر/);
});

test('period purpose-by-month split adds up to each month income total', () => {
    const { app } = loadReport();
    const report = app.buildPeriodReport('يناير 2024', 'مارس 2024');
    report.months.forEach(row => {
        const split = Object.values(row.purposeCents || {}).reduce((sum, cents) => sum + cents, 0);
        assert.equal(split, row.totalIncomeCents, 'تفصيل الغرض يساوي إجمالي الشهر');
    });
    const totalsSplit = Object.values(report.totals.purposeCents || {}).reduce((sum, cents) => sum + cents, 0);
    assert.equal(totalsSplit, report.totals.totalIncomeCents);
});

// قاعدة القبول: في أي بلوك فيه صف إجمالي، كل عمود مجموعي لازم يحقق مجموع الصفوف = الإجمالي.
// الأعمدة اللي مش مجموعية بطبيعتها (النسبة) مستثناة بالاسم، مش بالتجاهل.
function __tableCells(rowHtml) {
    return (rowHtml.match(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/g) || [])
        .map(cell => cell.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim());
}
function __toNumber(text) {
    const latin = String(text || '').replace(/[٠-٩]/g, digit => '٠١٢٣٤٥٦٧٨٩'.indexOf(digit))
        .replace(/[٬,]/g, '').replace(/[^\d.-]/g, '');
    return latin === '' || latin === '-' ? null : Number(latin);
}

test('every additive column in a block with a total row equals the sum of its rows', () => {
    const { app } = loadReport();
    const html = app.renderPeriodReportHtml(app.buildPeriodReport('يناير 2024', 'مارس 2024'));
    const tables = html.split('<table').slice(1).map(chunk => '<table' + chunk.split('</table>')[0]);
    const withFoot = tables.filter(table => table.includes('<tfoot') && table.includes('<tbody'));
    assert.ok(withFoot.length >= 1, 'لازم يكون فيه بلوك فيه صف إجمالي');
    let checkedColumns = 0;
    withFoot.forEach(table => {
        const heads = __tableCells((table.match(/<thead[\s\S]*?<\/thead>/) || [''])[0]);
        const bodyRows = (table.match(/<tbody[\s\S]*?<\/tbody>/) || [''])[0]
            .split('<tr').slice(1).map(row => __tableCells(row));
        const footRows = (table.match(/<tfoot[\s\S]*?<\/tfoot>/) || [''])[0]
            .split('<tr').slice(1).map(row => __tableCells(row));
        if (!bodyRows.length || !footRows.length) return;
        const foot = footRows[footRows.length - 1];
        heads.forEach((head, index) => {
            if (index === 0) return;
            // العمود اللي عنوانه نسبة أو أي خلية فيه نسبة مش مجموعي بطبيعته.
            if (/نسبة|٪/.test(head)) return;
            const bodyValues = bodyRows.map(row => row[index]);
            if (bodyValues.some(value => value === undefined || value === '' || /[٪—]/.test(value || ''))) return;
            const numbers = bodyValues.map(__toNumber);
            if (numbers.some(value => value === null)) return;
            const footValue = __toNumber(foot[index]);
            if (footValue === null) return;
            const sum = numbers.reduce((total, value) => total + value, 0);
            checkedColumns += 1;
            assert.equal(footValue, sum, `عمود «${head}»: مجموع الصفوف لازم يساوي الإجمالي`);
        });
    });
    // لو الاختبار مالوش أعمدة بتتفحص فعليًا فهو بيمر من غير ما يتحقق من حاجة.
    assert.ok(checkedColumns >= 5, `اتفحص ${checkedColumns} عمود مجموعي بس`);
});

// قاعدة القبول: أي عمود نِسَب معروض لازم يجمع ١٠٠ بالظبط، ويساوي نسبة صف الإجمالي.
// عمود «نسبة التحصيل» مستثنى لأنه نسبة مسدد÷مستحق، مش حصة من كل.
function __assertShareColumnsSumTo100(html, label) {
    const tables = html.split('<table').slice(1).map(chunk => '<table' + chunk.split('</table>')[0]);
    let checked = 0;
    tables.forEach(table => {
        const headHtml = (table.match(/<thead[\s\S]*?<\/thead>/) || [''])[0];
        const bodyHtml = (table.match(/<tbody[\s\S]*?<\/tbody>/) || [''])[0];
        const footHtml = (table.match(/<tfoot[\s\S]*?<\/tfoot>/) || [''])[0];
        if (!bodyHtml || !footHtml) return;
        const heads = __tableCells(headHtml);
        const bodyRows = bodyHtml.split('<tr').slice(1).map(row => __tableCells(row));
        const footRows = footHtml.split('<tr').slice(1).map(row => __tableCells(row));
        if (!bodyRows.length || !footRows.length) return;
        const foot = footRows[footRows.length - 1];
        heads.forEach((head, index) => {
            if (!/نسبة|نسبته/.test(head) || /نسبة التحصيل/.test(head)) return;
            const cells = bodyRows.map(row => row[index]).filter(value => value && value !== '—');
            if (!cells.length || cells.some(value => !/٪/.test(value))) return;
            const sum = cells.map(__toNumber).reduce((total, value) => total + value, 0);
            checked += 1;
            assert.equal(sum, 100, `${label}: عمود «${head}» لازم يجمع ١٠٠٪، طلع ${sum}٪`);
            assert.equal(sum, __toNumber(foot[index]), `${label}: مجموع النسب لازم يساوي نسبة صف الإجمالي`);
        });
    });
    assert.ok(checked >= 1, `${label}: مفيش عمود نسبة اتفحص`);
}

test('percentages use largest remainder so every share column adds up to 100', () => {
    const { sandbox } = loadReport();
    // نفس أرقام ديسمبر الحقيقية: ٢٤٬٨٠٠ / ٨٬٥٠٠ / ٤٬٠٠٠ / ٢٠٠ من ٣٧٬٥٠٠.
    assert.deepEqual(
        Array.from(sandbox.getIntegerShares([2480000, 850000, 400000, 20000], 3750000)),
        [65, 23, 11, 1]
    );
    // صف فيه فلوس ما ينفعش يطلع ٠٪: النسبة بتتاخد من أكبر صف.
    assert.deepEqual(Array.from(sandbox.getIntegerShares([9950, 50], 10000)), [99, 1]);
    // مفيش إجمالي: مفيش نسب.
    assert.deepEqual(Array.from(sandbox.getIntegerShares([100, 200], 0)), [null, null]);
    // ثلاث قيم متساوية: مجموعها ١٠٠ برضه.
    const thirds = Array.from(sandbox.getIntegerShares([1, 1, 1], 3));
    assert.equal(thirds.reduce((total, value) => total + value, 0), 100);
});

test('payment-method shares in the period report add up to 100 on screen and in the CSV', async () => {
    const months = [
        {
            key: '2024-01-01', expectedCents: 3750000, adjustmentCents: 0, totalIncomeCents: 3750000,
            movementCount: 47, collectedCents: 3750000, otherIncomeCents: 0, outstandingCents: 0,
            expenseCents: 0, netCents: 3750000, rate: 100
        },
        { key: '2024-02-01', expectedCents: 0, adjustmentCents: 0, totalIncomeCents: 0, movementCount: 0, collectedCents: 0, otherIncomeCents: 0, outstandingCents: 0, expenseCents: 0, netCents: 0, rate: null },
        { key: '2024-03-01', expectedCents: 0, adjustmentCents: 0, totalIncomeCents: 0, movementCount: 0, collectedCents: 0, otherIncomeCents: 0, outstandingCents: 0, expenseCents: 0, netCents: 0, rate: null }
    ];
    const methods = [
        { code: 'instapay', count: 25, cents: 2480000 },
        { code: 'wallet', count: 16, cents: 850000 },
        { code: 'cash', count: 4, cents: 400000 },
        { code: 'unknown', count: 2, cents: 20000 }
    ];
    const harness = loadReport({
        rpcResult: { data: serverReportPayload(months, { methods }), error: null }
    });
    const { app, elements, calls } = harness;
    app.generatePeriodReport();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    const html = elements.periodReportPreview.innerHTML;
    assert.ok(html.includes('التحصيل حسب الطريقة'), 'لازم يكون فيه جدول طرق الدفع');
    const blockStart = html.indexOf('التحصيل حسب الطريقة');
    const tableStart = html.indexOf('<table', blockStart);
    const table = html.slice(tableStart, html.indexOf('</table>', tableStart));
    const rows = (table.match(/<tbody[\s\S]*?<\/tbody>/) || [''])[0].split('<tr').slice(1).map(row => __tableCells(row));
    const shares = rows.map(row => __toNumber(row[2]));
    assert.deepEqual(shares, [65, 23, 11, 1]);
    assert.equal(shares.reduce((total, value) => total + value, 0), 100);
    __assertShareColumnsSumTo100(html, 'تقرير الفترة');
    app.exportPeriodReportCsv();
    assert.match(calls.download.content, /"24800","65"/);
});

// الـfixture ده payload صناعي بنفس شكل رد private.get_period_report: نفس عدد الشقق
// (١٩ عليها مستحق: ١١ دفعت و٨ ما دفعتش) ونفس الحقول بالظبط، وأرقام المبالغ متولّفة
// عشان مايبقاش فيه أي رقم من بيانات الإنتاج في الريبو.
// الغرض: نتأكد إن عدّادات الـRPC وعدّادات العميل الاتنين متطابقين على نفس الشهر، والفرق صفر.
const syntheticDecemberPayload = require('./fixtures/period-report-synthetic-2026-12-rpc.json');

function syntheticDecemberState() {
    // ١١ شقة دفعت كامل المستحق (٦×٥٠٠ + ٥×٢٠٠ = ٤٠٠٠)، و٨ شقق مستحقها ٢٥٠ وما دفعتش (٢٠٠٠).
    const paidAmounts = [500, 500, 500, 500, 500, 500, 200, 200, 200, 200, 200];
    const residents = [];
    const income = [];
    paidAmounts.forEach((amount, index) => {
        residents.push({ id: 'paid' + index, name: 'دافع ' + index, apartmentNumber: String(index + 1), monthlyAmount: amount, createdAt: '2026-01-01T00:00:00.000Z' });
        income.push({ id: 'p' + index, residentId: 'paid' + index, month: 'ديسمبر 2026', amount, paymentMethod: 'instapay' });
    });
    for (let index = 0; index < 8; index += 1) {
        residents.push({ id: 'unpaid' + index, name: 'متأخر ' + index, apartmentNumber: String(12 + index), monthlyAmount: 250, createdAt: '2026-01-01T00:00:00.000Z' });
    }
    return {
        residents,
        income,
        expenses: [{ id: 'e1', month: 'ديسمبر 2026', title: 'كهرباء', amount: 600, category: 'مرافق' }],
        adjustments: []
    };
}

test('synthetic December counters: the RPC payload and the client model agree with zero difference', async () => {
    const dbMonth = syntheticDecemberPayload.months[0];
    const state = syntheticDecemberState();
    const harness = loadReport({ state, from: 'ديسمبر 2026', to: 'ديسمبر 2026', currentMonth: 'ديسمبر 2026' });
    const client = harness.sandbox.getMonthCollectionStats('ديسمبر 2026');
    assert.equal(dbMonth.expectedCents, client.dueCents, 'المستحق');
    assert.equal(dbMonth.collectedCents, client.countedCents, 'المحصّل');
    assert.equal(dbMonth.outstandingCents, client.dueCents - client.countedCents, 'غير المحصّل');
    assert.equal(dbMonth.rate, client.rate, 'نسبة التحصيل');
    assert.equal(dbMonth.dueUnits, client.dueUnits, 'شقق عليها مستحق');
    assert.equal(dbMonth.paidUnits, client.paidUnits, 'شقق دفعت');
    assert.equal(dbMonth.partialUnits, client.partialUnits, 'شقق جزئي');
    assert.equal(dbMonth.unpaidUnits, client.unpaidUnits, 'شقق ما دفعتش');
    // due = paid + partial + unpaid في المصدرين.
    assert.equal(dbMonth.dueUnits, dbMonth.paidUnits + dbMonth.partialUnits + dbMonth.unpaidUnits);
    assert.equal(client.dueUnits, client.paidUnits + client.partialUnits + client.unpaidUnits);
    // والسطور اللي بتتعرض على الشاشة هي أرقام العميل نفسها.
    const report = harness.app.buildPeriodReport('ديسمبر 2026', 'ديسمبر 2026');
    const month = report.months[0];
    assert.equal(month.paidUnits, 11);
    assert.equal(month.partialUnits, 0);
    assert.equal(month.unpaidUnits, 8);
    assert.equal(month.rate, 67);
    assert.equal(report.totals.paidUnits, 11);
    assert.equal(report.totals.unpaidUnits, 8);
    const html = harness.app.renderPeriodReportHtml(report);
    assert.match(html, /شقق جزئي/);
    assert.match(html, /شقق ما دفعتش/);
});

test('the synthetic December payload renders shares that add up to 100', async () => {
    const harness = loadReport({
        state: syntheticDecemberState(), from: 'ديسمبر 2026', to: 'ديسمبر 2026', currentMonth: 'ديسمبر 2026',
        rpcResult: { data: syntheticDecemberPayload, error: null }
    });
    harness.app.generatePeriodReport();
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
    const html = harness.elements.periodReportPreview.innerHTML;
    assert.equal(html.includes('مصدر الحساب: قاعدة البيانات'), true, 'التقرير لازم يتبنى من بيانات القاعدة');
    // الـRPC بيرجّع ٥٨/٣٢/١١ = ١٠١ من التقريب العادي (٥٧٫٥٪ و١٠٫٥٪)؛ الشاشة لازم تعرض ٥٧/٣٢/١١ = ١٠٠.
    const blockStart = html.indexOf('التحصيل حسب الطريقة');
    const tableStart = html.indexOf('<table', blockStart);
    const table = html.slice(tableStart, html.indexOf('</table>', tableStart));
    const rows = (table.match(/<tbody[\s\S]*?<\/tbody>/) || [''])[0].split('<tr').slice(1).map(cellRow => __tableCells(cellRow));
    const shares = rows.map(cellRow => __toNumber(cellRow[2]));
    assert.deepEqual(shares, [57, 32, 11]);
    assert.equal(shares.reduce((total, value) => total + value, 0), 100);
    __assertShareColumnsSumTo100(html, 'تقرير الفترة (بيانات ديسمبر التجريبية)');
});

// ===== البند ٨: الربح التشغيلي =====
test('operating profit reconciles to net cash with named components that add up to the difference', () => {
    const { app } = loadReport({ from: 'يناير 2024', to: 'مارس 2024' });
    const report = app.buildOperatingProfitReport('يناير 2024', 'مارس 2024');
    assert.ok(report, 'التقرير لازم يتبني');
    assert.equal(report.revenueCents, 30000);
    assert.equal(report.expenseCents, 2500);
    assert.equal(report.operatingProfitCents, 27500);
    assert.equal(report.netCashCents, 11500);
    assert.equal(report.differenceCents, -16000);
    assert.equal(report.components.length, 2);
    const otherIncome = report.components.find(item => item.key === 'otherIncome');
    const uncollected = report.components.find(item => item.key === 'uncollected');
    assert.equal(otherIncome.cents, 0);
    assert.equal(uncollected.cents, -16000);
    report.components.forEach(item => assert.ok(item.how && item.how.length > 10, 'كل مكوّن لازم يشرح حسابه: ' + item.key));
    assert.equal(report.explainedCents + report.unexplainedCents, report.differenceCents);
    assert.equal(report.unexplainedCents, 0);
    assert.equal(report.hasUnexplained, false);
    assert.match(report.reconciliationLine, /الصافي النقدي للفترة/);
    assert.match(report.reconciliationLine, /الفرق عن الربح التشغيلي/);
});

test('operating profit label says the expense is on its recorded month, and the number behaves that way', () => {
    const { app } = loadReport({
        from: 'يناير 2024',
        to: 'فبراير 2024',
        state: {
            income: [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash' }],
            expenses: [{ id: 'e1', month: 'يناير 2024', title: 'كهرباء', amount: 30, category: 'صيانة', spentAt: '2024-02-05' }]
        }
    });
    const january = app.buildOperatingProfitReport('يناير 2024', 'يناير 2024');
    const february = app.buildOperatingProfitReport('فبراير 2024', 'فبراير 2024');
    assert.equal(january.expenseCents, 3000);
    assert.equal(january.operatingProfitCents, 7000);
    assert.equal(february.expenseCents, 0);
    assert.equal(february.operatingProfitCents, 10000);
    assert.equal(app.OPERATING_PROFIT_TITLE, 'الربح التشغيلي (إيراد استحقاق − مصروف مسجّل على شهره)');
    assert.ok(!app.OPERATING_PROFIT_TITLE.includes('نقدي'), 'العنوان ما يوعدش بمصروف نقدي');
    assert.match(january.expenseNote, /شهره المسجّل/);
    assert.match(january.cashWarning, /≠/);
    assert.match(january.basisLine, /استحقاق إيراد مقابل مصروف مسجّل/);
});

// ---------------------------------------------------------------------------
// إجماليات الفترة: حساب واحد للمسارين
// ---------------------------------------------------------------------------

// صفوف زي اللي الـRPC بيرجّعها، مبنيّة من صفوف التقرير المحلي بنفس الأرقام.
function serverRowsFromLocal(local) {
    return local.months.map(row => ({
        key: row.key,
        expectedCents: row.expectedCents,
        adjustmentCents: row.adjustmentCents,
        totalIncomeCents: row.totalIncomeCents,
        movementCount: row.movementCount,
        collectedCents: row.collectedCents,
        otherIncomeCents: row.otherIncomeCents,
        outstandingCents: row.outstandingCents,
        expenseCents: row.expenseCents,
        netCents: row.netCents,
        purposeCents: row.purposeCents
    }));
}

test('إجماليات الفترة: المسار المحلي والمسار السيرفري بيطلعوا نفس النتيجة بالحرف', () => {
    const { app } = loadReport();
    const local = app.buildPeriodReport('يناير 2024', 'مارس 2024');
    assert.equal(local.showDues, true);
    const normalized = app.normalizeServerPeriodReport(serverReportPayload(serverRowsFromLocal(local)), local);
    assert.ok(normalized, 'التقرير السيرفري لازم يتحوّل');
    assert.deepEqual({ ...normalized.totals }, { ...local.totals });
});

test('إجماليات الفترة: إخفاء المستحقات مش بيفرّق بين المسارين', () => {
    // غرض غير الاشتراك = المستحقات مخفية، ونفس الأرقام لازم تطلع من الاتنين بنفس المعدل الغايب.
    const { app } = loadReport({
        globals: { INCOME_PURPOSE_FORM_CODES: ['subscription', 'development', 'emergency', 'settlement', 'other'] },
        state: {
            income: [{ id: 'i9', residentId: 'r1', month: 'يناير 2024', amount: 70, paymentMethod: 'cash', purposeCode: 'other' }],
            expenses: [{ id: 'e9', month: 'فبراير 2024', title: 'كهرباء', amount: 25, category: 'صيانة' }]
        }
    });
    const local = app.buildPeriodReport('يناير 2024', 'مارس 2024', 'other');
    assert.equal(local.showDues, false);
    assert.equal(local.totals.rate, null);
    assert.equal(local.totals.totalIncomeCents, 7000);
    const normalized = app.normalizeServerPeriodReport(serverReportPayload(serverRowsFromLocal(local)), local);
    assert.ok(normalized, 'التقرير السيرفري لازم يتحوّل');
    assert.equal(normalized.totals.rate, null);
    assert.deepEqual({ ...normalized.totals }, { ...local.totals });
});

test('إجماليات الفترة بتتحسب في مكان واحد بس', () => {
    const duplicated = reports.match(/const totals = months\.reduce\(/g) || [];
    assert.equal(duplicated.length, 0, 'مفيش جمع لصفوف الشهور بره sumPeriodReportTotals');
    const sharedCalls = reports.match(/const totals = sumPeriodReportTotals\(months, \{ showDues \}\);/g) || [];
    assert.equal(sharedCalls.length, 2, 'المسار المحلي والمسار السيرفري بينادوا نفس الدالة');
    assert.match(reports, /function sumPeriodReportTotals\(months, options\)/);
});
