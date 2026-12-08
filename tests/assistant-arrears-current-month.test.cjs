const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const assistantSource = fs.readFileSync(path.join(root, 'js', 'assistant.js'), 'utf8');

const RESIDENTS = [
    { id: 'r18', name: 'م / أنور محسن', apartmentNumber: '18', floor: '9', monthlyAmount: 200, billingStartMonth: '2026-11-01', createdAt: '2026-11-03T00:00:00.000Z' },
    { id: 'r12', name: 'أ / مصطفي عادل', apartmentNumber: '12', floor: '6', monthlyAmount: 200, billingStartMonth: '2026-11-01', createdAt: '2026-11-03T00:00:00.000Z' }
];

const payment = (id, residentId, month, date) => ({ id, residentId, month, amount: 200, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date });

function createStorageStub() {
    const map = new Map();
    return {
        getItem: key => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => { map.set(key, String(value)); },
        removeItem: key => { map.delete(key); }
    };
}

function createHarness(income = []) {
    const sandbox = {
        toArabicDigits: value => String(value ?? '').replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[Number(digit)]),
        console,
        Date,
        setTimeout,
        clearTimeout,
        document: {
            getElementById: () => null,
            querySelector: () => null,
            querySelectorAll: () => [],
            addEventListener() {},
            createElement: () => ({ classList: { add() {}, remove() {} }, setAttribute() {}, append() {}, appendChild() {}, style: {} }),
            body: { classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, prepend() {} }
        },
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        sessionStorage: createStorageStub(),
        crypto: { randomUUID: () => 'test-id' },
        requestAnimationFrame: callback => callback(),
        currentUserRole: 'manager',
        activeBuildingId: 'building-1'
    };
    const context = vm.createContext(sandbox);
    vm.runInContext(stateSource, context, { filename: 'js/state.js' });
    vm.runInContext(assistantSource, context, { filename: 'js/assistant.js' });
    vm.runInContext(`
        currentUserRole = 'manager';
        currentResidentId = null;
        currentProfileName = 'محمد عادل';
        state.buildingName = 'برج الهدي';
        state.managerName = 'محمد عادل';
        state.defaultSubscription = 0;
        state.floorCount = 11;
        state.apartmentsPerFloor = 2;
        state.subscriptionDueDay = 1;
        state.subscriptionGraceDays = 15;
        state.buildingCity = 'ميت غمر';
        state.cashAccountBalances = { main: 2000, development: 32000, emergency: 0 };
        state.paymentSettings = { cash: { enabled: true }, wallet: { enabled: true }, instapay: { enabled: true }, bank_transfer: { enabled: false } };
        state.residents = ${JSON.stringify(RESIDENTS)};
        state.income = ${JSON.stringify(income)};
        state.expenses = [];
        state.adjustments = [];
        state.notices = [];
        state.ownerNotifications = [];
    `, context);
    return vm.runInContext(`({ buildAssistantArrearsAnswer, getAssistantCurrentMonthRemainder })`, context);
}

function plain(html) {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

const EARLY = new Date(2026, 11, 7, 17, 0, 0);   // 7 ديسمبر، جوه فترة السماح
const LATE = new Date(2026, 11, 20, 17, 0, 0);   // 20 ديسمبر، السماح خلص

// نوفمبر متسدد للشقتين، وديسمبر دفعته شقة 18 بس.
const NOVEMBER_PAID = [
    payment('n18', 'r18', 'نوفمبر 2026', '2026-11-03T23:45:43.000Z'),
    payment('n12', 'r12', 'نوفمبر 2026', '2026-11-08T20:47:55.000Z')
];
const DECEMBER_PARTLY_PAID = NOVEMBER_PAID.concat([payment('d18', 'r18', 'ديسمبر 2026', '2026-12-05T14:05:44.000Z')]);

test('before the grace period ends the answer says what is still owed this month', () => {
    const api = createHarness(DECEMBER_PARTLY_PAID);
    const body = plain(api.buildAssistantArrearsAnswer(EARLY).html);
    assert.match(body, /متبقي ديسمبر ٢٠٢٦ \(لسه في فترة السماح\)/, body);
    assert.match(body, /٢٠٠ ج\.م على شقة واحدة/, body);
    assert.match(body, /مفيش حاجة عدّت فترة السماح/, body);
    assert.match(body, /١٦ ديسمبر ٢٠٢٦/, body);
    assert.doesNotMatch(body, /مفيش أي متأخرات/, body);
});

test('once the grace period ends the same money is reported as arrears', () => {
    const api = createHarness(DECEMBER_PARTLY_PAID);
    const body = plain(api.buildAssistantArrearsAnswer(LATE).html);
    assert.match(body, /إجمالي المتأخرات/, body);
    assert.match(body, /شقق عليها متأخرات/, body);
    assert.doesNotMatch(body, /لسه في فترة السماح/, body);
});

test('a flat behind on an old month and on the current month shows in both figures', () => {
    const api = createHarness([]);
    const body = plain(api.buildAssistantArrearsAnswer(EARLY).html);
    assert.match(body, /إجمالي المتأخرات/, body);
    assert.match(body, /متبقي ديسمبر ٢٠٢٦ \(لسه في فترة السماح\)/, body);
    assert.match(body, /على شقتين/, body);
    assert.match(body, /«إجمالي المتأخرات» هو اللي عدّى فترة السماح بس/, body);
});

test('when every flat has paid, the answer still says there is nothing outstanding', () => {
    const api = createHarness(DECEMBER_PARTLY_PAID.concat([payment('d12', 'r12', 'ديسمبر 2026', '2026-12-06T10:00:00.000Z')]));
    const body = plain(api.buildAssistantArrearsAnswer(EARLY).html);
    assert.match(body, /تمام! مفيش أي متأخرات مسجلة حاليًا\./, body);
    assert.doesNotMatch(body, /لسه في فترة السماح/, body);
});

test('the remainder is empty once the current month is past its grace period', () => {
    const api = createHarness([]);
    assert.equal(api.getAssistantCurrentMonthRemainder(EARLY).total, 400);
    assert.equal(api.getAssistantCurrentMonthRemainder(LATE).total, 0);
    assert.equal(api.getAssistantCurrentMonthRemainder(LATE).insideGrace, false);
});
