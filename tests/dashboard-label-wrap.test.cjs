// سطور الشرح في «أسئلة المدير»: الرقم ما ينفصلش عن الوحدة/المعدود اللي بعده.
// على ٣٩٠ السطر بيتقسم سطرين، وكان «ج.م» بيقف لوحده و«مستحقة» تنفصل عن رقمها.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const digitHelpers = require('./helpers/digits.cjs');

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const html = read('index.html');
const renderSource = read('js/render.js');

const NBSP = '\u00A0';

function makeDashboard() {
    const elements = new Map();
    const getElement = id => {
        if (!elements.has(id)) elements.set(id, {
            id, value: '', textContent: '', className: '', attributes: {}, style: {},
            set innerHTML(markup) { this._html = markup; this.textContent = markup.replace(/<[^>]*>/g, ''); },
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
    const state = {
        income: [{ month: 'ديسمبر ٢٠٢٦', amount: 40 }],
        expenses: [{ month: 'ديسمبر ٢٠٢٦', amount: 10, category: 'كهرباء' }],
        residents: [{ id: 'r1' }, { id: 'r2' }, { id: 'r3' }],
        defaultSubscription: 200, startingBalance: 0, cashAccountBalances: { main: 0 },
    };
    const app = vm.runInNewContext(
        `${renderSource}\nrenderCashFlowChart = () => {}; renderUnpaidResidents = () => {}; renderRecent = () => {}; renderDashboardAlerts = () => {}; renderDashboardRecent = () => {};\n({ renderDashboard })`,
        {
            state,
            monthsNames: ['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'],
            document: { getElementById: getElement },
            getCurrentMonth: () => 'ديسمبر ٢٠٢٦',
            getActiveBuildingMonths: () => ['ديسمبر ٢٠٢٦'],
            getPaidAmountForMonth: () => 0,
            getMonthlyDuePaidAmount: () => 0,
            displayMonth: value => String(value),
            arabicCount: count => String(count),
            APARTMENT_FORMS: { zero: '', one: '', two: '', few: '', many: '' },
            getMonthCollectionStats: () => ({ dueCents: 60000, paidCents: 0, outstandingCents: 60000, priorBalanceCents: 0, rate: 0 }),
            calculateCumulativeDebt: () => ({ totalDebt: 0, oldestMonth: null }),
            getResidentCurrentBillingState: () => 'active',
            getMonthOutstanding: () => 200,
            isResidentNoDueThisMonth: () => false,
            isSubscriptionMonthOverdue: () => false,
            getCashAccountLabel: code => code,
            formatDate: () => '',
            cashMonthLabelFromIso: () => '',
            monthLabelToKey: () => '',
            ...digitHelpers,
            fmtNum: value => digitHelpers.toArabicDigits(String(value)),
            fmtMoney: value => `${digitHelpers.toArabicDigits(String(value))} ج.م`,
            fmtMoneyExact: value => digitHelpers.toArabicDigits(String(value)),
            esc: value => String(value),
            normalizeIncomePurpose: p => (['development', 'emergency', 'other'].includes(p) ? p : 'subscription'),
            isSubscriptionIncome: payment => !['development', 'emergency', 'other'].includes(payment?.purposeCode),
        },
        { filename: 'js/render.js' }
    );
    return { app, elements };
}

test('the expenses line keeps the number and «ج.م» on one line', () => {
    const { app, elements } = makeDashboard();
    app.renderDashboard();
    const label = elements.get('expensePeriodLabel').textContent;
    assert.match(label, /إجمالي كل المصروفات/);
    assert.ok(label.includes(`١٠${NBSP}ج.م`), `متوقع مسافة غير فاصلة قبل الوحدة: ${JSON.stringify(label)}`);
    assert.doesNotMatch(label, /١٠ ج\.م/);
});

test('the flats line keeps every count with its noun', () => {
    const { app, elements } = makeDashboard();
    app.renderDashboard();
    const sub = elements.get('dashApartmentsSub').textContent;
    assert.equal(sub, `٣${NBSP}شقة ·${NBSP}٠${NBSP}مسددة ·${NBSP}٣${NBSP}مستحقة`);
    // مفيش رقم متبوع بمسافة عادية في السطر: كل رقم ملزوق بالمعدود بتاعه.
    assert.doesNotMatch(sub, /[٠-٩] /);
});

test('the hero sub-lines keep the unit with the amount too', () => {
    const { app, elements } = makeDashboard();
    app.renderDashboard();
    const income = elements.get('incomePeriodLabel').textContent;
    assert.ok(income.includes(`${NBSP}ج.م`), `تحصيلات الشهر: ${JSON.stringify(income)}`);
    assert.doesNotMatch(income, /[٠-٩] ج\.م/);
    const funds = elements.get('otherFundsLabel').textContent;
    assert.doesNotMatch(funds, /[٠-٩] ج\.م/, `الرصيد: ${JSON.stringify(funds)}`);
    const arrears = elements.get('arrearsSummaryLabel').textContent;
    assert.doesNotMatch(arrears, /[٠-٩] /, `المتأخرات: ${JSON.stringify(arrears)}`);
});

test('every joined line binds the separator to the next part', () => {
    const { app, elements } = makeDashboard();
    app.renderDashboard();
    for (const id of ['dashApartmentsSub', 'arrearsSummaryLabel', 'otherFundsLabel']) {
        const text = elements.get(id).textContent;
        assert.ok(!text.includes(' · '), `${id}: الفاصل لازم يبقى ملزوق باللي بعده - ${JSON.stringify(text)}`);
        assert.ok(!/·\s*$/.test(text), `${id}: فاصل في آخر السطر - ${JSON.stringify(text)}`);
        for (let i = 0; i < text.length; i += 1) {
            if (text[i] !== '·') continue;
            assert.equal(text[i + 1], NBSP, `${id}: بعد الفاصل لازم مسافة غير قاصلة - ${JSON.stringify(text)}`);
        }
    }
});

test('the static dues line keeps the unit with the amount', () => {
    assert.match(html, /id="duesDueDisplay">٠<\/b>&nbsp;ج\.م/);
    assert.doesNotMatch(html, /id="duesDueDisplay">٠<\/b> ج\.م/);
});
