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
const { floorHelpers } = require('./helpers/floors.cjs');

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
            if (payment.purposeCode && payment.purposeCode !== 'subscription') return sum;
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

function loadStatement(options = {}) {
    const preview = { innerHTML: '', dataset: {} };
    const state = {
        buildingName: 'عمارة النور',
        residents: [{
            id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100,
            createdAt: '2024-01-01T00:00:00.000Z'
        }],
        income: [],
        adjustments: [],
        ...options.state
    };
    const sandbox = {
        state,
        monthsNames: monthNames,
        getCurrentMonth: () => options.currentMonth || 'مارس 2024',
        setCurrentMonth: value => { options.currentMonth = value; },
        monthLabelToKey,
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
        getCashAccountLabel: code => ({ main: 'الخزنة الرئيسية', development: 'صندوق التطوير', emergency: 'صندوق الطوارئ' }[code || 'main']),
        getPaidAmountForMonth: makeGetPaidAmountForMonth(state),
        getAdjustmentAmountForMonth: (residentId, month) => {
            const monthKey = monthLabelToKey(month);
            const cents = (state.adjustments || []).reduce((sum, adjustment) => {
                if (adjustment.residentId !== residentId || adjustment.effectiveMonth !== monthKey
                    || !['waiver', 'discount'].includes(adjustment.kind)) return sum;
                const amount = Number(adjustment.amount);
                return sum + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0);
            }, 0);
            return cents / 100;
        },
        getSettlementAdjustmentForMonth: (residentId, month) => {
            const monthKey = monthLabelToKey(month);
            return (state.adjustments || []).find(adjustment => adjustment.residentId === residentId
                && adjustment.effectiveMonth === monthKey && adjustment.kind === 'settlement') || null;
        },
        getSettlementPaidAmount: adjustmentId => {
            const cents = (state.income || []).reduce((sum, payment) => {
                if (payment.purposeCode !== 'settlement' || payment.settlementAdjustmentId !== adjustmentId) return sum;
                const amount = Number(payment.amount);
                return sum + (Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) : 0);
            }, 0);
            return cents / 100;
        },
        getIncomePurposeLabel: purpose => purpose === 'settlement' ? 'سداد تسوية' : 'اشتراك شهري',
        getSubscriptionAmountForMonth: (resident, month) => getSubscriptionAmountForMonth(state, resident, month),
        requireManager: () => true,
        ...floorHelpers,
        toast() {},
        setTimeout: () => {},
        Blob: class { constructor(parts, options) { sandbox.__blob = { parts, type: options && options.type }; } },
        URL: { createObjectURL: () => 'blob:test', revokeObjectURL() {} }
    };
    const app = vm.runInNewContext(
        reports + '\n({\n            buildResidentStatement, generateResidentStatement, getResidentStatementSignature, getResidentStatementSummaryItems,\n            renderResidentStatementHtml, renderResidentStatementPdfHtml, renderUnitReportPdfHtml, exportResidentStatementCsv,\n            invalidateResidentStatementIfStale, getResidentStatementSnapshot\n        })',
        sandbox
    );
    const select = { value: options.residentId ?? 'r1' };
    const buttons = {};
    sandbox.document = {
        querySelector: () => null,
        querySelectorAll: () => [],
        getElementById: id => {
            if (id === 'statementResidentSelect') return select;
            if (id === 'residentStatementPreview') return preview;
            if (['statementPrintBtn', 'statementPdfBtn', 'statementCsvBtn'].includes(id)) {
                buttons[id] = buttons[id] || { disabled: true };
                return buttons[id];
            }
            return null;
        },
        createElement: () => ({
            href: '',
            download: '',
            click() {
                sandbox.__download = { filename: this.download, content: String(sandbox.__blob.parts[0]) };
            }
        })
    };
    return { app, sandbox, preview, select, buttons };
}

test('statement treats partial settlement payments as the agreed monthly amount', () => {
    const { app } = loadStatement({
        state: {
            adjustments: [{
                id: 's1', residentId: 'r1', effectiveMonth: '2024-01-01',
                kind: 'settlement', amount: 60, reason: 'اتفاق تسوية'
            }],
            income: [{
                id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 20,
                purposeCode: 'settlement', settlementAdjustmentId: 's1', paymentMethod: 'cash'
            }]
        }
    });
    const statement = app.buildResidentStatement('r1');
    const january = statement.months.find(row => row.month === 'يناير 2024');
    assert.equal(january.dueCents, 10000);
    assert.equal(january.adjustmentCents, 4000);
    assert.equal(january.settlementAmountCents, 6000);
    assert.equal(january.settlementPaidCents, 2000);
    assert.equal(january.remainingCents, 4000);
    assert.equal(statement.totals.settlementAgreedCents, 6000);
    assert.equal(statement.totals.settlementPaidCents, 2000);
    assert.equal(statement.totals.settlementRemainingCents, 4000);
    assert.equal(statement.totals.remainingCents, 24000);
    assert.ok(app.getResidentStatementSummaryItems(statement).some(item => item.label === 'المتبقي من التسويات' && item.cents === 4000));
});

test('settlement details are labeled consistently in preview, PDF, and CSV', () => {
    const { app, sandbox, preview } = loadStatement({
        state: {
            adjustments: [{
                id: 's1', residentId: 'r1', effectiveMonth: '2024-01-01',
                kind: 'settlement', amount: 60, reason: 'اتفاق تسوية'
            }],
            income: [{
                id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 20,
                purposeCode: 'settlement', settlementAdjustmentId: 's1',
                paymentMethod: 'cash', notes: 'دفعة التسوية الأولى'
            }]
        }
    });
    const statement = app.buildResidentStatement('r1');
    const previewHtml = app.renderResidentStatementHtml(statement);
    const pdfHtml = app.renderResidentStatementPdfHtml(statement);

    assert.match(previewHtml, /التسويات والإعفاءات والتخفيضات/);
    assert.match(previewHtml, /دفعات التسوية على اتفاق التسوية المرتبط بها/);
    assert.match(previewHtml, /دفعة التسوية الأولى/);
    assert.match(pdfHtml, /التسويات والإعفاءات والتخفيضات/);
    assert.match(pdfHtml, /دفعات التسوية على اتفاق التسوية المرتبط بها/);
    assert.equal(statement.totals.settlementPaidCents, 2000);
    assert.equal(statement.totals.remainingCents, 24000);

    app.generateResidentStatement();
    app.exportResidentStatementCsv();
    const csv = sandbox.__download.content;
    assert.match(csv, /التسويات والإعفاءات والتخفيضات/);
    assert.match(csv, /\"تسوية\",\"يناير 2024\",\"تسوية\",\"60\",\"اتفاق تسوية\"/);
    assert.match(preview.innerHTML, /التسويات والإعفاءات والتخفيضات/);
});

test('statement bills every month from residency start to the current month', () => {
    const { app } = loadStatement();
    const statement = app.buildResidentStatement('r1');
    assert.equal(statement.months.map(row => row.month).join('|'), 'يناير 2024|فبراير 2024|مارس 2024');
    assert.equal(statement.totals.dueCents, 30000);
    assert.equal(statement.totals.paidCents, 0);
    assert.equal(statement.totals.remainingCents, 30000);
    assert.equal(statement.totals.arrearsMonths, 2);
    assert.equal(statement.rangeLabel, 'يناير 2024 – مارس 2024');
});

test('statement excludes months before the resident joined', () => {
    const { app } = loadStatement({
        state: {
            residents: [{
                id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100,
                createdAt: '2024-02-01T00:00:00.000Z'
            }],
            income: [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash' }]
        }
    });
    const statement = app.buildResidentStatement('r1');
    const january = statement.months.find(row => row.month === 'يناير 2024');
    assert.equal(january.dueCents, 0);
    assert.equal(statement.totals.dueCents, 20000);
    assert.equal(statement.totals.paidCents, 10000);
});

test('statement applies the subscription rate active in each month', () => {
    const { app } = loadStatement({
        state: {
            residents: [{
                id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100,
                createdAt: '2024-01-01T00:00:00.000Z',
                subscriptionRates: [
                    { effectiveMonth: '2024-01-01', monthlyAmount: 100 },
                    { effectiveMonth: '2024-03-01', monthlyAmount: 150 }
                ]
            }],
            income: []
        }
    });
    const statement = app.buildResidentStatement('r1');
    assert.equal(statement.months.map(row => row.dueCents).join('|'), '10000|10000|15000');
    assert.equal(statement.totals.dueCents, 35000);
});

test('statement status distinguishes paid, partial, and unpaid months', () => {
    const { app } = loadStatement({
        state: {
            income: [
                { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash' },
                { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 40, paymentMethod: 'instapay' }
            ]
        }
    });
    const statement = app.buildResidentStatement('r1');
    assert.equal(statement.months.map(row => row.status.label).join('|'), 'مسدد|سداد جزئي|غير مسدد');
    assert.equal(statement.totals.paidCents, 14000);
    assert.equal(statement.totals.remainingCents, 16000);
});

test('statement totals use cents without floating point drift', () => {
    const { app } = loadStatement({
        state: {
            residents: [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 0.3, createdAt: '2024-01-01T00:00:00.000Z' }],
            income: [
                { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 0.1, paymentMethod: 'cash' },
                { id: 'i2', residentId: 'r1', month: 'يناير 2024', amount: 0.2, paymentMethod: 'cash' }
            ]
        }
    });
    const statement = app.buildResidentStatement('r1');
    assert.equal(statement.totals.dueCents, 90);
    assert.equal(statement.totals.paidCents, 30);
    assert.equal(statement.totals.remainingCents, 60);
    const html = app.renderResidentStatementHtml(statement);
    assert.match(html, /0\.3 ج\.م/);
    assert.doesNotMatch(html, /0\.30000000000000004/);
});

test('statement includes advance payments recorded for future months', () => {
    const { app } = loadStatement({
        state: {
            income: [{ id: 'i1', residentId: 'r1', month: 'مايو 2024', amount: 100, paymentMethod: 'cash' }]
        }
    });
    const statement = app.buildResidentStatement('r1');
    assert.equal(statement.months[statement.months.length - 1].month, 'مايو 2024');
    const may = statement.months.find(row => row.month === 'مايو 2024');
    assert.equal(may.dueCents, 0);
    assert.equal(may.paidCents, 10000);
    assert.equal(may.status.label, 'مدفوع مقدماً');
    assert.equal(statement.totals.paidCents, 10000);
});

test('statement preview renders the monthly ledger and the payment ledger', () => {
    const { app, preview, sandbox } = loadStatement({
        state: {
            income: [
                { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash', date: '2024-01-05T00:00:00.000Z', notes: 'دفعة أولى' },
                { id: 'i2', residentId: 'r2', month: 'يناير 2024', amount: 50, paymentMethod: 'cash' }
            ],
            residents: [
                { id: 'r1', name: 'أحمد', apartmentNumber: '3', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' },
                { id: 'r2', name: 'سارة', apartmentNumber: '7', monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z' }
            ]
        }
    });
    app.generateResidentStatement();
    assert.match(preview.innerHTML, /كشف حساب مالك/);
    assert.match(preview.innerHTML, /إجمالي المستحق/);
    assert.match(preview.innerHTML, /300 ج\.م/);
    assert.match(preview.innerHTML, /دفعة أولى/);
    assert.doesNotMatch(preview.innerHTML, /سارة/);
    assert.equal(sandbox.document.getElementById('statementCsvBtn').disabled, false);
});

test('statement signature changes when payments or the resident change', () => {
    const { app, sandbox } = loadStatement();
    const initial = app.getResidentStatementSignature('r1');
    sandbox.state.income.push({ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash' });
    const afterPayment = app.getResidentStatementSignature('r1');
    assert.notEqual(afterPayment, initial);
    sandbox.state.residents[0].monthlyAmount = 150;
    assert.notEqual(app.getResidentStatementSignature('r1'), afterPayment);
});

test('statement signature and invalidation follow the default subscription', () => {
    const { app, preview, sandbox } = loadStatement({
        state: {
            defaultSubscription: 100,
            residents: [{ id: 'r1', name: 'أحمد', apartmentNumber: '3', createdAt: '2024-01-01T00:00:00.000Z' }]
        }
    });
    app.generateResidentStatement();
    const initial = app.getResidentStatementSignature('r1');
    sandbox.state.defaultSubscription = 250;
    assert.notEqual(app.getResidentStatementSignature('r1'), initial);
    app.invalidateResidentStatementIfStale();
    assert.match(preview.innerHTML, /تغيّرت البيانات/);
});

test('statement invalidates when its data becomes stale', () => {
    const { app, preview, sandbox } = loadStatement();
    app.generateResidentStatement();
    assert.match(preview.innerHTML, /كشف حساب مالك/);
    sandbox.state.income.push({ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash' });
    app.invalidateResidentStatementIfStale();
    assert.match(preview.innerHTML, /تغيّرت البيانات/);
    assert.equal(sandbox.document.getElementById('statementPrintBtn').disabled, true);
    assert.equal(app.getResidentStatementSnapshot(), null);
});

test('statement CSV exports cents and a monthly-then-transactions layout', () => {
    const { app, sandbox } = loadStatement({
        state: {
            income: [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash', date: '2024-01-05T00:00:00.000Z' }]
        }
    });
    app.generateResidentStatement();
    app.exportResidentStatementCsv();
    assert.equal(sandbox.__download.filename, 'manzil_statement_3_2024-03.csv');
    const csv = sandbox.__download.content;
    assert.match(csv, /"الشهر","المستحق","إعفاء\/تخفيض","الصافي","المدفوع","المتبقي","الحالة"/);
    assert.match(csv, /"يناير 2024","100","0","100","100","0","مسدد"/);
    assert.match(csv, /\r\n\r\n/);
    assert.match(csv, /"الحركات","الشهر","المبلغ","الغرض","طريقة الدفع","الصندوق","التاريخ","ملاحظات"/);
    assert.match(csv, /"تحصيل","يناير 2024","100","اشتراك شهري","نقدًا"/);
    assert.doesNotMatch(csv, /100\.00000000000001/);
});

test('statement PDF keeps the same figures as the preview', () => {
    const { app } = loadStatement({
        state: {
            income: [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 40, paymentMethod: 'cash' }]
        }
    });
    const statement = app.buildResidentStatement('r1');
    const pdfHtml = app.renderResidentStatementPdfHtml(statement);
    assert.match(pdfHtml, /كشف حساب مالك/);
    assert.match(pdfHtml, /300 ج\.م/);
    assert.match(pdfHtml, /40 ج\.م/);
    assert.match(pdfHtml, /260 ج\.م/);
    assert.match(pdfHtml, /نقدًا/);
});

test('statement deducts waivers and discounts before calculating the remaining balance', () => {
    const { app } = loadStatement({
        state: {
            income: [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 40, paymentMethod: 'cash' }],
            adjustments: [
                { id: 'a1', residentId: 'r1', effectiveMonth: '2024-01-01', kind: 'discount', amount: 30, reason: 'تخفيض' },
                { id: 'a2', residentId: 'r1', effectiveMonth: '2024-02-01', kind: 'waiver', amount: 100, reason: 'إعفاء كامل' }
            ]
        }
    });
    const statement = app.buildResidentStatement('r1');
    const january = statement.months.find(row => row.month === 'يناير 2024');
    const february = statement.months.find(row => row.month === 'فبراير 2024');
    assert.equal(january.dueCents, 10000);
    assert.equal(january.adjustmentCents, 3000);
    assert.equal(january.netDueCents, 7000);
    assert.equal(january.remainingCents, 3000);
    assert.equal(february.netDueCents, 0);
    assert.equal(february.remainingCents, 0);
    assert.equal(february.status.label, 'مغطى بإعفاء/تخفيض');
    assert.equal(statement.totals.adjustmentCents, 13000);
    assert.equal(statement.totals.remainingCents, 13000);
    assert.equal(statement.adjustments.length, 2);
    assert.equal(statement.adjustments[0].month, 'فبراير 2024');
    assert.equal(statement.adjustments[0].kindLabel, 'إعفاء');
});

test('statement preview and PDF list the registered adjustments', () => {
    const { app } = loadStatement({
        state: {
            adjustments: [{ id: 'a1', residentId: 'r1', effectiveMonth: '2024-02-01', kind: 'waiver', amount: 100, reason: 'ظرف صحي' }]
        }
    });
    const statement = app.buildResidentStatement('r1');
    const html = app.renderResidentStatementHtml(statement);
    const pdf = app.renderResidentStatementPdfHtml(statement);
    assert.match(html, /الإعفاءات والتخفيضات/);
    assert.match(html, /ظرف صحي/);
    assert.match(html, /<td>فبراير ٢٠٢٤<\/td><td>إعفاء<\/td>/);
    assert.match(html, /إعفاء\/تخفيض/);
    assert.match(pdf, /الإعفاءات والتخفيضات/);
    assert.match(pdf, /ظرف صحي/);
    assert.match(pdf, /إعفاء\/تخفيض/);
});

test('statement CSV includes adjustment columns and rows', () => {
    const { app, sandbox } = loadStatement({
        state: {
            adjustments: [{ id: 'a1', residentId: 'r1', effectiveMonth: '2024-02-01', kind: 'waiver', amount: 100, reason: 'ظرف صحي' }]
        }
    });
    app.generateResidentStatement();
    app.exportResidentStatementCsv();
    const csv = sandbox.__download.content;
    assert.match(csv, /"فبراير 2024","100","100","0","0","0","مغطى بإعفاء\/تخفيض"/);
    assert.match(csv, /"الإعفاءات والتخفيضات","الشهر","النوع","المبلغ","السبب"/);
    assert.match(csv, /"تسوية","فبراير 2024","إعفاء","100","ظرف صحي"/);
});

test('statement signature changes when the adjustment ledger changes', () => {
    const { app, sandbox } = loadStatement();
    const initial = app.getResidentStatementSignature('r1');
    sandbox.state.adjustments.push({ id: 'a1', residentId: 'r1', effectiveMonth: '2024-01-01', kind: 'discount', amount: 10, reason: 'تخفيض' });
    assert.notEqual(app.getResidentStatementSignature('r1'), initial);
});

test('unit report PDF shows the adjustment total and month columns', () => {
    const { app } = loadStatement({
        state: {
            adjustments: [{ id: 'a1', residentId: 'r1', effectiveMonth: '2024-01-01', kind: 'discount', amount: 25, reason: 'تخفيض' }]
        }
    });
    const statement = app.buildResidentStatement('r1');
    const html = app.renderUnitReportPdfHtml(statement);
    assert.match(html, /إعفاء\/تخفيض/);
    assert.match(html, /الإعفاءات والتخفيضات/);
});

test('statement builder uses the shared residents index instead of repeated scans', () => {
    assert.match(reports, /buildResidentIndex\(\)\.get\(String\(residentId \|\| ''\)\)/);
    assert.doesNotMatch(reports, /state\.residents\.find\(/);
});

test('unit report PDF combines unit identity, current month, and arrears', () => {
    const { app } = loadStatement({
        state: {
            residents: [{
                id: 'r1', name: 'أحمد', apartmentNumber: '3', floor: '2', phone: '01000000001',
                monthlyAmount: 100, createdAt: '2024-01-01T00:00:00.000Z'
            }],
            income: [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 40, paymentMethod: 'cash' }]
        }
    });
    const statement = app.buildResidentStatement('r1');
    const html = app.renderUnitReportPdfHtml(statement);
    assert.match(html, /تقرير وحدة — شقة 3/);
    assert.match(html, /بيانات الوحدة/);
    assert.match(html, /01000000001/);
    assert.match(html, /قيمة الاشتراك الحالية/);
    assert.match(html, /مارس 2024: مستحق 100 ج\.م/);
    assert.match(html, /المتأخرات/);
    assert.match(html, /260 ج\.م/);
    assert.match(html, /سداد جزئي/);
});

test('unit report PDF states when the unit has no unpaid months', () => {
    const { app } = loadStatement({
        state: {
            income: [
                { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash' },
                { id: 'i2', residentId: 'r1', month: 'فبراير 2024', amount: 100, paymentMethod: 'cash' },
                { id: 'i3', residentId: 'r1', month: 'مارس 2024', amount: 100, paymentMethod: 'cash' }
            ]
        }
    });
    const statement = app.buildResidentStatement('r1');
    const html = app.renderUnitReportPdfHtml(statement);
    assert.match(html, /لا توجد أشهر غير مسددة/);
    assert.match(html, /مارس 2024: مستحق 100 ج\.م • مدفوع 100 ج\.م • متبقٍ 0 ج\.م/);
});


test('statement distinguishes subscription payments from all collected movements', () => {
    const { app } = loadStatement({
        state: {
            income: [
                { id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash', purposeCode: 'subscription' },
                { id: 'i2', residentId: 'r1', month: 'يناير 2024', amount: 50, paymentMethod: 'cash', purposeCode: 'development' }
            ]
        }
    });
    const statement = app.buildResidentStatement('r1');
    assert.equal(statement.totals.paidCents, 10000);
    assert.equal(statement.totals.filteredPaidCents, 15000);
    const summary = app.getResidentStatementSummaryItems(statement);
    assert.equal(summary.find(item => item.label === 'مدفوع الاشتراكات والتسويات').cents, 10000);
    assert.equal(summary.find(item => item.label === 'إجمالي حركات التحصيل').cents, 15000);
});

test('resident statement preview, PDF, unit PDF and CSV include each payment cashbox', () => {
    const { app, sandbox } = loadStatement({
        state: {
            income: [{ id: 'i1', residentId: 'r1', month: 'يناير 2024', amount: 100, paymentMethod: 'cash', cashAccountCode: 'development' }]
        }
    });
    const statement = app.buildResidentStatement('r1');
    assert.match(app.renderResidentStatementHtml(statement), /صندوق التطوير/);
    assert.match(app.renderResidentStatementPdfHtml(statement), /صندوق التطوير/);
    assert.match(app.renderUnitReportPdfHtml(statement), /صندوق التطوير/);
    sandbox.state.income[0].cashAccountCode = 'development';
    app.generateResidentStatement();
    app.exportResidentStatementCsv();
    assert.match(sandbox.__download.content, /"development"|"صندوق التطوير"/);
});

test('statement signature changes when the current month changes', () => {
    const { app, sandbox } = loadStatement();
    const initial = app.getResidentStatementSignature('r1');
    sandbox.setCurrentMonth('أبريل 2024');
    assert.notEqual(app.getResidentStatementSignature('r1'), initial);
});

test('the printed statement says when it was printed, not when the cached model was built', () => {
    const harness = loadStatement();
    const statement = harness.app.buildResidentStatement('r1');
    // The model can sit in the cache for hours; its own timestamp must not decide what a printed sheet says.
    statement.generatedAt = '2024-01-01T00:00:00.000Z';
    harness.sandbox.formatDate = iso => String(iso).slice(0, 10);
    const html = harness.app.renderResidentStatementHtml(statement);
    const today = new Date().toISOString().slice(0, 10);
    assert.ok(html.includes(today), 'printed date must be today: ' + today);
    assert.ok(!html.includes('2024-01-01'), 'the cached model timestamp must not reach the sheet');
});
