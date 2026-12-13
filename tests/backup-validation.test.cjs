const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'backup.js'), 'utf8');
// backup.js بيستخدم تطبيع الشهور المشترك من state.js (زي ما الصفحة بتحمّل الاتنين بالترتيب).
const stateSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'state.js'), 'utf8');
const isValidBackup = vm.runInNewContext(`${stateSource}\n${source}\nisValidBackup`, {}, {
    filename: 'js/backup.js',
});

function validBackup(overrides = {}) {
    return {
        residents: [],
        income: [],
        expenses: [],
        notices: [],
        ...overrides,
    };
}

test('backup validation rejects a nonnumeric opening balance without rejecting valid balances', () => {
    assert.equal(isValidBackup(validBackup({ startingBalance: 'not-a-number' })), false);
    assert.equal(isValidBackup(validBackup({ startingBalance: -125.5 })), true);
    assert.equal(isValidBackup(validBackup()), true);
});

test('backup validation accepts an optional floor and rejects invalid floor types', () => {
    const resident = { id: 'resident-1', name: 'ساكن', apartmentNumber: '1', floor: 'الثاني', monthlyAmount: 100 };
    assert.equal(isValidBackup(validBackup({ residents: [resident] })), true);
    assert.equal(isValidBackup(validBackup({ residents: [{ ...resident, floor: 2 }] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [{ ...resident, floor: null }] })), true);
});

test('backup validation rejects empty or null financial values instead of coercing them to zero', () => {
    const resident = { id: 'resident-1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100 };
    assert.equal(isValidBackup(validBackup({ residents: [resident], income: [{ id: 'income-1', residentId: 'resident-1', month: 'يناير 2024', amount: null }] })), false);
    assert.equal(isValidBackup(validBackup({ expenses: [{ id: 'expense-1', title: 'مصروف', month: 'يناير 2024', amount: '' }] })), false);
    assert.equal(isValidBackup(validBackup({ defaultSubscription: '' })), false);
});

test('backup validation accepts well-formed adjustments and rejects unsafe ledger rows', () => {
    const resident = { id: 'resident-1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100 };
    const adjustment = {
        id: 'adjustment-1',
        residentId: 'resident-1',
        effectiveMonth: '2026-10-01',
        kind: 'discount',
        amount: 25,
        reason: 'تخفيض تعاوني'
    };
    assert.equal(isValidBackup(validBackup({ residents: [resident], adjustments: [adjustment] })), true);
    assert.equal(isValidBackup(validBackup({ residents: [resident], adjustments: [{ ...adjustment, effectiveMonth: '2026-10' }] })), true);
    assert.equal(isValidBackup(validBackup({ residents: [resident], adjustments: [{ ...adjustment, residentId: 'missing' }] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [resident], adjustments: [{ ...adjustment, kind: 'bonus' }] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [resident], adjustments: [{ ...adjustment, effectiveMonth: '2026-10-05' }] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [resident], adjustments: [{ ...adjustment, amount: 0 }] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [resident], adjustments: [{ ...adjustment, reason: '   ' }] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [resident], adjustments: [adjustment, { ...adjustment }] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [resident], adjustments: 'none' })), false);
});

test('backup validation preserves settlement links and rejects overpaid or mixed agreements', () => {
    const resident = { id: 'resident-1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100 };
    const settlement = {
        id: 'settlement-1', residentId: 'resident-1', effectiveMonth: '2026-11-01',
        kind: 'settlement', amount: 80, reason: 'اتفاق تسوية'
    };
    const payment = {
        id: 'income-1', residentId: 'resident-1', month: 'نوفمبر 2026', amount: 25,
        purposeCode: 'settlement', settlementAdjustmentId: 'settlement-1'
    };
    const base = { residents: [resident], adjustments: [settlement], income: [payment] };
    assert.equal(isValidBackup(validBackup(base)), true);
    assert.equal(isValidBackup(validBackup({ ...base, income: [{ ...payment, amount: 81 }] })), false);
    assert.equal(isValidBackup(validBackup({ ...base, income: [{ ...payment, settlementAdjustmentId: null }] })), false);
    assert.equal(isValidBackup(validBackup({ ...base, income: [{ ...payment, month: 'أكتوبر 2026' }] })), false);
    assert.equal(isValidBackup(validBackup({ ...base, income: [payment, {
        ...payment, id: 'income-2', purposeCode: 'subscription', settlementAdjustmentId: null
    }] })), false);
    assert.equal(isValidBackup(validBackup({ ...base, adjustments: [settlement, {
        ...settlement, id: 'discount-1', kind: 'discount', amount: 5
    }] })), false);
    assert.equal(isValidBackup(validBackup({ ...base, adjustments: [{ ...settlement, amount: 101 }] })), false);
});

test('backup validation rejects duplicate apartment numbers written with different digit systems', () => {
    const first = { id: 'resident-1', name: 'أول', apartmentNumber: '1', monthlyAmount: 100 };
    const second = { id: 'resident-2', name: 'ثان', apartmentNumber: '١', monthlyAmount: 100 };
    assert.equal(isValidBackup(validBackup({ residents: [first, second] })), false);
});


test('backup validation accepts optional tenant details and preserves older backup compatibility', () => {
    const resident = { id: 'resident-1', name: 'مالك', apartmentNumber: '1', monthlyAmount: 100 };
    const leased = {
        ...resident,
        isRented: true,
        tenantName: 'مستأجر',
        tenantPhone: '01012345678',
        leaseStart: '2026-01-01',
        leaseEnd: '2027-01-01',
        rentAmount: 5000,
        depositAmount: 10000
    };

    assert.equal(isValidBackup(validBackup({ residents: [resident] })), true);
    assert.equal(isValidBackup(validBackup({ residents: [leased] })), true);
    assert.equal(isValidBackup(validBackup({ residents: [{ ...leased, isRented: false, tenantName: '' }] })), true);
    assert.equal(isValidBackup(validBackup({ residents: [{ ...leased, tenantName: '' }] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [{ ...leased, rentAmount: -1 }] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [{ ...leased, depositAmount: 'bad' }] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [{ ...leased, leaseStart: '2026-02-31' }] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [{ ...leased, leaseEnd: '2025-12-31' }] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [{ ...leased, tenantPhone: '1'.repeat(61) }] })), false);
});

test('backup validation rejects a settlement above the month rate and accepts one at the rate', () => {
    const resident = {
        id: 'resident-1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100,
        subscriptionRates: [{ effectiveMonth: '2026-01-01', monthlyAmount: 200 }, { effectiveMonth: '2026-12-01', monthlyAmount: 100 }]
    };
    const settlement = { id: 'settlement-1', residentId: 'resident-1', effectiveMonth: '2026-12-01', kind: 'settlement', amount: 200, reason: 'اتفاق تسوية' };
    assert.equal(isValidBackup(validBackup({ residents: [resident], adjustments: [settlement] })), false);
    assert.equal(isValidBackup(validBackup({ residents: [resident], adjustments: [{ ...settlement, amount: 100 }] })), true);
    const kept = { ...resident, subscriptionRates: [{ effectiveMonth: '2026-01-01', monthlyAmount: 200 }] };
    assert.equal(isValidBackup(validBackup({ residents: [kept], adjustments: [settlement] })), true);
});

test('backup validation accepts a real suspension and rejects a broken one', () => {
    const resident = { id: 'resident-1', name: 'ساكن', apartmentNumber: '1', monthlyAmount: 100 };
    const withStatus = billingStatus => validBackup({ residents: [{ ...resident, billingStatus }] });
    assert.equal(isValidBackup(withStatus(undefined)), true);
    assert.equal(isValidBackup(withStatus({ status: 'suspended', sinceMonth: '2026-02-01', reviewMonth: '2026-08-01', reason: 'vacant', note: '' })), true);
    assert.equal(isValidBackup(withStatus({ status: 'active' })), false);
    assert.equal(isValidBackup(withStatus({ status: 'suspended', sinceMonth: '2026-08-01', reviewMonth: '2026-02-01' })), false);
    assert.equal(isValidBackup(withStatus({ status: 'suspended', sinceMonth: 'فبراير', reviewMonth: '2026-08-01' })), false);
});
