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
            classList: { hidden: false, add(c) { if (c === 'hidden') this.hidden = true; }, remove(c) { if (c === 'hidden') this.hidden = false; } },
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
            ...digitHelpers, fmtNum: value => String(value),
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

test('period filter scopes the chart and category breakdown while income, expenses and the main cash balance stay unscoped', () => {
    const { app, elements } = makeDashboard('current');
    app.renderDashboard();
    assert.equal(elements.get('totalIncomeDisplay').textContent, '1045 ج.م');
    assert.equal(elements.get('totalExpenseDisplay').textContent, '512 ج.م');
    assert.equal(elements.get('incomePeriodLabel').textContent, 'إجمالي التحصيلات المسجلة منذ بدء التسجيل');
    assert.equal(elements.get('expensePeriodLabel').textContent, 'إجمالي المصروفات المسجلة منذ بدء التسجيل');
    assert.equal(elements.get('netBalanceDisplay').textContent, '400 ج.م');
    assert.equal(elements.get('cashFlowPeriodLabel').textContent, 'current');
    assert.match(elements.get('expenseCategoriesBreakdown').innerHTML, /صيانة/);
    assert.doesNotMatch(elements.get('expenseCategoriesBreakdown').innerHTML, /نظافة|ترميم/);
});

test('the cash balance card shows the main cashbox only, with other funds on a secondary line', () => {
    const { app, elements } = makeDashboard('all');
    app.renderDashboard();
    // 400 من الخزنة الرئيسية، و٣٢٬٠٠٠ صندوق التطوير ما يظهرش كرصيد متاح للصرف.
    assert.equal(elements.get('netBalanceDisplay').textContent, '400 ج.م');
    const otherFunds = elements.get('otherFundsLabel');
    assert.match(otherFunds.textContent, /صناديق أخرى/);
    assert.match(otherFunds.textContent, /التطوير: 32000 ج\.م/);
    assert.doesNotMatch(otherFunds.textContent, /الطوارئ/);
    assert.equal(otherFunds.classList.hidden, false);
});

test('the cash balance card hides the other-funds line when no other fund holds money', () => {
    const { app, elements } = makeDashboard('all', [], { main: 400, development: 0, emergency: 0 });
    app.renderDashboard();
    assert.equal(elements.get('netBalanceDisplay').textContent, '400 ج.م');
    assert.equal(elements.get('otherFundsLabel').textContent, '');
    assert.equal(elements.get('otherFundsLabel').classList.hidden, true);
});

test('all-records filter preserves lifetime totals', () => {
    const { app, elements } = makeDashboard('all');
    app.renderDashboard();
    assert.equal(elements.get('totalIncomeDisplay').textContent, '1045 ج.م');
    assert.equal(elements.get('totalExpenseDisplay').textContent, '512 ج.م');
    assert.equal(elements.get('netBalanceDisplay').textContent, '400 ج.م');
});

test('last-six-month filter scopes the breakdown while income, expenses and the main cash balance stay unscoped', () => {
    const { app, elements, current } = makeDashboard('last6');
    app.renderDashboard();
    assert.equal(elements.get('totalIncomeDisplay').textContent, '1045 ج.م');
    assert.equal(elements.get('totalExpenseDisplay').textContent, '512 ج.م');
    assert.equal(elements.get('netBalanceDisplay').textContent, '400 ج.م');
    assert.equal(elements.get('cashFlowPeriodLabel').textContent, 'last6');
    assert.equal(app.getDashboardPeriodLabel('last6').split(' – ').at(-1), current);
    assert.match(elements.get('expenseBreakdownPeriodLabel').textContent, / – /);
    assert.doesNotMatch(elements.get('expenseCategoriesBreakdown').innerHTML, /ترميم/);
});

test('income card keeps the lifetime total and adds a subscriptions/development split line', () => {
    const { app, elements } = makeDashboard('all', [{ month: 'x', amount: 300, purposeCode: 'development' }]);
    app.renderDashboard();
    assert.equal(elements.get('totalIncomeDisplay').textContent, '1345 ج.م');
    assert.equal(elements.get('incomeBreakdownLabel').textContent, 'منها اشتراكات 1045 · تطوير 300');
    assert.equal(elements.get('incomeBreakdownLabel').classList.hidden, false);
});

test('split line disappears when there is no development income', () => {
    const { app, elements } = makeDashboard('all');
    app.renderDashboard();
    assert.equal(elements.get('totalIncomeDisplay').textContent, '1045 ج.م');
    assert.equal(elements.get('incomeBreakdownLabel').textContent, '');
    assert.equal(elements.get('incomeBreakdownLabel').classList.hidden, true);
    assert.match(html, /id="incomeBreakdownLabel" class="hidden text-xs/);
});
