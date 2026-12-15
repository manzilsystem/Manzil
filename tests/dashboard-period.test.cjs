const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const digitHelpers = require('./helpers/digits.cjs');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const renderSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'render.js'), 'utf8');
const monthsNames = ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];

function monthLabel(date) {
    return `${monthsNames[date.getMonth()]} ${date.getFullYear()}`;
}

function makeDashboard(period, extraIncome = [], balances = { main: 400, development: 32000, emergency: 0 }) {
    const elements = new Map();
    const getElement = id => {
        if (!elements.has(id)) elements.set(id, {
            id, value: '', textContent: '', className: '', attributes: {}, style: {},
            // figures are written as markup (number + unit spans); textContent is what a reader sees
            set innerHTML(html) { this._html = html; this.textContent = html.replace(/<[^>]*>/g, ''); },
            get innerHTML() { return this._html || ''; },
            setAttribute(name, value) { this.attributes[name] = value; },
            classList: {
                hidden: false,
                add(c) { if (c === 'hidden') this.hidden = true; },
                remove(c) { if (c === 'hidden') this.hidden = false; },
                toggle(c, force) { if (c === 'hidden') this.hidden = force === undefined ? !this.hidden : Boolean(force); },
                contains(c) { return c === 'hidden' ? this.hidden : false; }
            },
        });
        return elements.get(id);
    };
    getElement('dashboardPeriodFilter').value = period;
    const now = new Date();
    const previousDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const olderDate = new Date(now.getFullYear(), now.getMonth() - 7, 1);
    const current = monthLabel(now);
    const previous = monthLabel(previousDate);
    const older = monthLabel(olderDate);
    const state = {
        income: [
            { month: current, amount: 40 },
            { month: previous, amount: 5 },
            { month: older, amount: 1000 },
            ...extraIncome,
        ],
        expenses: [
            { month: current, amount: 10, category: 'صيانة' },
            { month: previous, amount: 2, category: 'نظافة' },
            { month: older, amount: 500, category: 'ترميم' },
        ],
        residents: [], defaultSubscription: 0, startingBalance: 100,
        cashAccountBalances: balances,
    };
    const app = vm.runInNewContext(
        `${renderSource}\nrenderCashFlowChart = period => { document.getElementById('cashFlowPeriodLabel').textContent = period; }; renderUnpaidResidents = () => {}; renderRecent = () => {};\n({ renderDashboard, getDashboardPeriodLabel })`,
        {
            state, monthsNames,
            document: { getElementById: getElement },
            getCurrentMonth: () => current,
            getActiveBuildingMonths: () => [older, previous, current],
            getPaidAmountForMonth: () => 0,
            getMonthlyDuePaidAmount: () => 0,
            displayMonth: value => String(value),
            arabicCount: (count) => String(count),
            APARTMENT_FORMS: { zero: '', one: '', two: '', few: '', many: '' },
            getMonthCollectionStats: () => ({ dueCents: 0, paidCents: 0, outstandingCents: 0, rate: null }),
            calculateCumulativeDebt: () => ({ totalDebt: 0, oldestMonth: null }),
            getResidentCurrentBillingState: () => 'active',
            getMonthOutstanding: () => 0,
            isResidentNoDueThisMonth: () => false,
            isSubscriptionMonthOverdue: () => false,
            getCashAccountLabel: code => code,
            formatDate: () => '',
            cashMonthLabelFromIso: () => '',
            monthLabelToKey: () => '',
            ...digitHelpers, fmtNum: value => String(value),
        fmtMoney: value => `${String(value)} ج.م`,
        fmtMoneyExact: value => String(value),
            esc: value => String(value),
            normalizeIncomePurpose: p => (['development', 'emergency', 'other'].includes(p) ? p : 'subscription'),
            isSubscriptionIncome: payment => !['development', 'emergency', 'other'].includes(payment?.purposeCode),
        },
        { filename: 'js/render.js' }
    );
    return { app, elements, current };
}

test('dashboard exposes a unified period filter and states the range of affected visuals', () => {
    assert.match(html, /id="dashboardPeriodFilter" data-on="change" data-action="renderDashboard"/);
    assert.match(html, /<option value="all">كل السجل<\/option>/);
    assert.match(html, /<option value="current">الشهر الحالي<\/option>/);
    assert.match(html, /<option value="last6">آخر ٦ أشهر<\/option>/);
    assert.match(html, /for="dashboardPeriodFilter"[^>]*>نطاق المخطط وتفصيل المصروفات</);
    assert.match(html, /id="cashFlowPeriodLabel"/);
    assert.match(html, /id="expenseBreakdownPeriodLabel"/);
});

test('the period filter scopes the chart and the category breakdown only', () => {
    const { app, elements } = makeDashboard('current');
    app.renderDashboard();
    assert.equal(elements.get('cashFlowPeriodLabel').textContent, 'current');
    assert.match(elements.get('expenseCategoriesBreakdown').innerHTML, /صيانة/);
    assert.doesNotMatch(elements.get('expenseCategoriesBreakdown').innerHTML, /نظافة|ترميم/);
});

test('the three numbers answer the current month whatever the chart filter says', () => {
    for (const period of ['all', 'current', 'last6']) {
        const { app, elements } = makeDashboard(period);
        app.renderDashboard();
        // الشهر الحالي فقط: 40 دخل و10 مصروف، والرصيد من الخزنة الرئيسية.
        assert.equal(elements.get('totalIncomeDisplay').textContent, '40 ج.م', period);
        assert.equal(elements.get('totalExpenseDisplay').textContent, '10 ج.م', period);
        assert.equal(elements.get('netBalanceDisplay').textContent, '400 ج.م', period);
        assert.equal(elements.get('incomePeriodLabel').textContent, `${elements.get('incomePeriodLabel').textContent.split(' · ')[0]} · إجمالي كل التحصيلات 1045\u00A0ج.م`);
        assert.match(elements.get('expensePeriodLabel').textContent, /· إجمالي كل المصروفات 512\u00A0ج\.م$/);
    }
});

test('the cash balance card shows the main cashbox and lists the other funds on a secondary line', () => {
    const { app, elements } = makeDashboard('all');
    app.renderDashboard();
    // 400 من الخزنة الرئيسية، و٣٢٬٠٠٠ صندوق التطوير ما يظهرش كرصيد متاح للصرف.
    assert.equal(elements.get('netBalanceDisplay').textContent, '400 ج.م');
    const otherFunds = elements.get('otherFundsLabel');
    assert.match(otherFunds.textContent, /development 32000/);
    assert.match(otherFunds.textContent, /الإجمالي 32400\u00A0ج\.م/);
    assert.doesNotMatch(otherFunds.textContent, /emergency/);
});

test('the other-funds line says so when every pound is in the main cashbox', () => {
    const { app, elements } = makeDashboard('all', [], { main: 400, development: 0, emergency: 0 });
    app.renderDashboard();
    assert.equal(elements.get('netBalanceDisplay').textContent, '400 ج.م');
    assert.equal(elements.get('otherFundsLabel').textContent, 'كل الفلوس في الخزنة الرئيسية');
});

test('last-six-month filter still labels the breakdown range', () => {
    const { app, elements, current } = makeDashboard('last6');
    app.renderDashboard();
    assert.equal(elements.get('cashFlowPeriodLabel').textContent, 'last6');
    assert.equal(app.getDashboardPeriodLabel('last6').split(' – ').at(-1), current);
    assert.match(elements.get('expenseBreakdownPeriodLabel').textContent, / – /);
    assert.doesNotMatch(elements.get('expenseCategoriesBreakdown').innerHTML, /ترميم/);
});
