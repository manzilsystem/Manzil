const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const digitHelpers = require('./helpers/digits.cjs');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'render.js'), 'utf8');
const start = source.indexOf('const DASH_MOVE_FORMS');
const end = source.indexOf('\nfunction renderCashFlowChart(', start);
if (start < 0 || end < 0) throw new Error('renderDashboard function not found');
const dashboardSource = source.slice(start, end);

test('dashboard collection rate uses the effective subscription rate for the current month', () => {
    const elements = new Map();
    const document = {
        getElementById(id) {
            if (!elements.has(id)) elements.set(id, {
                // the dashboard writes figures as markup (number + unit spans); textContent is what a reader sees
                set innerHTML(html) { this._html = html; this.textContent = html.replace(/<[^>]*>/g, ''); },
                get innerHTML() { return this._html || ''; },
                textContent: '',
                className: '',
                style: {},
                parentElement: { setAttribute() {} },
                setAttribute() {},
                classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } }
            });
            return elements.get(id);
        }
    };
    const currentMonth = 'نوفمبر 2026';
    const sandbox = {
        state: {
            residents: [
                { id: 'r1', monthlyAmount: 100, subscriptionRates: [{ effectiveMonth: '2026-11-01', monthlyAmount: 150 }] }
            ],
            income: [{ residentId: 'r1', month: currentMonth, amount: 75 }],
            expenses: [],
            startingBalance: 0,
            defaultSubscription: 100
        },
        document,
        getDashboardPeriod: () => 'current',
        getDashboardPeriodLabel: () => currentMonth,
        getDashboardPeriodMonths: () => [currentMonth],
        matchesDashboardPeriod: record => record.month === currentMonth,
        getCurrentMonth: () => currentMonth,
        displayMonth: value => String(value),
        arabicCount: (count) => String(count),
        APARTMENT_FORMS: { zero: '', one: '', two: '', few: '', many: '' },
        getSubscriptionAmountForMonth: (_resident, month) => month === currentMonth ? 150 : 100,
        normalizeIncomePurpose: p => p || 'subscription',
        isSubscriptionIncome: () => true,
        getPaidAmountForMonth: () => 75,
        getMonthlyDuePaidAmount: () => 75,
        getMonthlyDueAmountForMonth: () => 150,
        getMonthCollectionStats: () => ({ dueCents: 15000, paidCents: 7500, outstandingCents: 7500, rate: 50 }),
        calculateCumulativeDebt: () => ({ totalDebt: 0, oldestMonth: null }),
        getResidentCurrentBillingState: () => 'active',
        getMonthOutstanding: () => 75,
        isResidentNoDueThisMonth: () => false,
        isSubscriptionMonthOverdue: () => false,
        getCashAccountLabel: code => code,
        monthLabelToKey: () => '',
        cashMonthLabelFromIso: () => currentMonth,
        formatDate: () => '',
        ...digitHelpers, fmtNum: value => String(value),
        esc: value => String(value),
        renderCashFlowChart() {},
        renderUnpaidResidents() {},
        renderExpenseBreakdown() {},
        renderRecent() {}
    };
    vm.runInNewContext(dashboardSource + '\nrenderDashboard();', sandbox, { filename: 'js/render.js' });

    assert.equal(elements.get('collectionRateDisplay').textContent, '50٪');
    assert.equal(elements.get('duesPaidDisplay').textContent, '75');
    assert.equal(elements.get('duesOutstandingDisplay').textContent, '75 ج.م');
    assert.equal(elements.get('collectionRateBar').style.width, '50%');
});
