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

const reportsSource = __readReportsBundle();
const monthNames = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

function monthLabelToKey(month) {
    const [name, year] = String(month || '').trim().split(/\s+/);
    const index = monthNames.indexOf(name);
    return index < 0 || !/^\d{4}$/.test(year || '') ? null : `${year}-${String(index + 1).padStart(2, '0')}-01`;
}

// One month, three apartments: a normal due, a suspended apartment that already paid on its
// suspended month (the #1061 rule keeps its due), and a suspended apartment with no payment.
function loadTotals() {
    const state = {
        buildingName: 'عمارة النور',
        managerName: 'المدير',
        residents: [
            { id: 'r1', apartmentNumber: '1', name: 'عادي', monthlyAmount: 700, createdAt: '2026-01-01T00:00:00.000Z' },
            { id: 'r2', apartmentNumber: '2', name: 'معلّقة بدفعة', monthlyAmount: 700, createdAt: '2026-01-01T00:00:00.000Z' },
            { id: 'r3', apartmentNumber: '3', name: 'معلّقة بدون دفعة', monthlyAmount: 700, createdAt: '2026-01-01T00:00:00.000Z' }
        ],
        income: [
            { id: 'i1', residentId: 'r1', month: 'نوفمبر 2026', amount: 700, purposeCode: 'subscription', date: '2026-11-05T12:00:00' },
            { id: 'i2', residentId: 'r2', month: 'نوفمبر 2026', amount: 700, purposeCode: 'subscription', date: '2026-11-06T12:00:00' }
        ],
        expenses: [],
        adjustments: []
    };
    const sandbox = {
        state,
        Date,
        console,
        monthsNames: monthNames,
        setTimeout: () => {},
        toCents: value => Math.round((Number(value) || 0) * 100),
        fmtNum: value => String(Number(value) || 0),
        fmtMoney: value => `${Number(value) || 0} ج.م`,
        esc: value => String(value ?? ''),
        getCurrentMonth: () => 'نوفمبر 2026',
        monthLabelToKey,
        isResidentSuspendedInMonth: (resident, key) => ['r2', 'r3'].includes(resident.id) && key === '2026-11-01',
        isResidentActiveInMonth: (resident, key) => !(key === '2026-11-01' && ['r2', 'r3'].includes(resident.id)),
        getSubscriptionAmountForMonth: resident => Number(resident.monthlyAmount) || 0,
        getPaidAmountForMonth: (residentId, month) => state.income
            .filter(income => income.residentId === residentId && income.month === month)
            .reduce((sum, income) => sum + Number(income.amount || 0), 0),
        getAdjustmentAmountForMonth: () => 0,
        getSettlementAdjustmentForMonth: () => null,
        getPriorBalanceAmountForMonth: () => 0,
        getMonthlyDuePaidAmount: (residentId, month) => sandbox.getPaidAmountForMonth(residentId, month),
        // The one definition every screen must agree on: a suspended month keeps its due when a payment
        // is already recorded on it, and owes nothing otherwise.
        getMonthlyDueAmountForMonth: (resident, month) => {
            const key = monthLabelToKey(month);
            const suspended = key === '2026-11-01' && ['r2', 'r3'].includes(resident.id);
            const paid = sandbox.getPaidAmountForMonth(resident.id, month);
            if (suspended && paid <= 0) return 0;
            const adjusted = Number(sandbox.getAdjustmentAmountForMonth(resident.id, month)) || 0;
            return Math.max(0, (Number(resident.monthlyAmount) || 0) - adjusted);
        },
        getMonthOutstanding: (resident, month) => Math.max(0,
            sandbox.getMonthlyDueAmountForMonth(resident, month) - sandbox.getMonthlyDuePaidAmount(resident.id, month))
    };
    vm.createContext(sandbox);
    vm.runInContext(reportsSource, sandbox);
    return sandbox;
}

test('a suspended month that already took a payment is billed the same everywhere', () => {
    const sandbox = loadTotals();
    const totals = sandbox.getMonthlyBillingTotals('نوفمبر 2026');
    const residents = sandbox.state.residents;
    const dueCents = residents.reduce((sum, resident) => sum + Math.round(sandbox.getMonthlyDueAmountForMonth(resident, 'نوفمبر 2026') * 100), 0);
    const outstandingCents = residents.reduce((sum, resident) => sum + Math.round(sandbox.getMonthOutstanding(resident, 'نوفمبر 2026') * 100), 0);
    assert.equal(totals.expectedCents, dueCents, 'المستحق في الكشف = نفس المستحق في الفترة والشقق');
    assert.equal(totals.outstandingCents, outstandingCents, 'المتبقي في الكشف = نفس المتبقي في الفترة والشقق');
    assert.equal(totals.expectedCents, 140000, 'الشقة المعلّقة اللي عليها دفعة تفضل محسوبة (٧٠٠)، واللي ملهاش دفعة لأ');
    assert.equal(totals.outstandingCents, 0);
});

test('waiver, settlement and money paid above the due stay separate lines', () => {
    const sandbox = loadTotals();
    sandbox.state.adjustments = [{ id: 'a1', residentId: 'r1', effectiveMonth: '2026-11-01', kind: 'waiver', amount: 200, reason: 'إعفاء' }];
    sandbox.getAdjustmentAmountForMonth = residentId => (residentId === 'r1' ? 200 : 0);
    const totals = sandbox.getMonthlyBillingTotals('نوفمبر 2026');
    assert.equal(totals.waiverDiscountCents, 20000);
    assert.equal(totals.settlementCents, 0);
    assert.equal(totals.adjustmentCents, 20000);
    assert.equal(totals.expectedCents, 120000, '٥٠٠ للشقة المعفاة + ٧٠٠ للشقة المعلّقة اللي دفعت');
    assert.equal(totals.unallocatedCents, 20000, '٢٠٠ زيادة غير مخصصة: دفعت ٧٠٠ على مستحق ٥٠٠');
});
