const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const assistantSource = fs.readFileSync(path.join(root, 'js', 'assistant.js'), 'utf8');

const NOW = new Date(2026, 11, 7, 17, 0, 0); // 7 ديسمبر 2026, Cairo wall clock

const RESIDENTS = [
    { id: 'r18', name: 'م / أنور محسن', apartmentNumber: '18', floor: '9', monthlyAmount: 200, billingStartMonth: '2026-11-01', createdAt: '2026-11-03T00:00:00.000Z' },
    { id: 'r12', name: 'أ / مصطفي عادل', apartmentNumber: '12', floor: '6', monthlyAmount: 200, billingStartMonth: '2026-10-01', createdAt: '2026-11-03T00:00:00.000Z' }
];

// شقة 18 دفعت ديسمبر، وشقة 12 لسه ما دفعتش.
const INCOME = [
    { id: 'i1', residentId: 'r18', month: 'ديسمبر 2026', amount: 200, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'instapay', date: '2026-12-05T14:05:44.000Z' },
    { id: 'i2', residentId: 'r18', month: 'نوفمبر 2026', amount: 200, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'instapay', date: '2026-11-03T23:45:43.000Z' },
    { id: 'i3', residentId: 'r12', month: 'نوفمبر 2026', amount: 200, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'wallet', date: '2026-11-08T20:47:55.000Z' }
];

function createStorageStub() {
    const map = new Map();
    return {
        getItem: key => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => { map.set(key, String(value)); },
        removeItem: key => { map.delete(key); }
    };
}

function createHarness() {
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
        state.income = ${JSON.stringify(INCOME)};
        state.expenses = [];
        state.adjustments = [];
        state.notices = [];
        state.ownerNotifications = [];
    `, context);
    return vm.runInContext(`({
        answerAssistantQuery,
        buildAssistantResidentAnswer,
        assistantBillingMonthLabel,
        assistantMonthDisplay,
        getMonthlyDuePaidAmount
    })`, context);
}

function plain(html) {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

test('the month a calculation runs on is the canonical Latin-digit key', () => {
    const api = createHarness();
    assert.equal(api.assistantMonthDisplay('ديسمبر 2026'), 'ديسمبر ٢٠٢٦');
    assert.equal(api.assistantBillingMonthLabel('ديسمبر ٢٠٢٦'), 'ديسمبر 2026');
    assert.equal(api.assistantBillingMonthLabel('ديسمبر 2026'), 'ديسمبر 2026');
    assert.equal(api.assistantBillingMonthLabel(''), '');
    assert.equal(api.assistantBillingMonthLabel(null), '');
});

test('a resident who paid the month is not shown as paying zero', () => {
    const api = createHarness();
    const answer = api.answerAssistantQuery('شقة 18 عليها كام؟', NOW);
    const body = plain(answer.html);
    assert.equal(answer.id, 'resident');
    assert.match(body, /مدفوع ديسمبر ٢٠٠ ج\.م/, body);
    assert.match(body, /المتبقي ديسمبر ٠ ج\.م/, body);
});

test('the title still shows the month in Arabic-Indic digits', () => {
    const api = createHarness();
    const answer = api.answerAssistantQuery('شقة 18 عليها كام؟', NOW);
    assert.match(answer.title, /ديسمبر ٢٠٢٦/, answer.title);
});

test('a resident who did not pay the month keeps the outstanding amount', () => {
    const api = createHarness();
    const answer = api.answerAssistantQuery('شقة 12 عليها كام؟', NOW);
    const body = plain(answer.html);
    assert.match(body, /مدفوع ديسمبر ٠ ج\.م/, body);
    assert.match(body, /المتبقي ديسمبر ٢٠٠ ج\.م/, body);
});

test('the billing snapshot reads the paid amount for the same month the card names', () => {
    const api = createHarness();
    const resident = RESIDENTS[0];
    const answer = api.buildAssistantResidentAnswer(resident, NOW, { type: 'month', label: 'ديسمبر 2026', months: ['ديسمبر 2026'] });
    const body = plain(answer.html);
    assert.match(body, /مدفوع ديسمبر ٢٠٠ ج\.م/, body);
});

test('a past month keeps its name and its paid amount', () => {
    const api = createHarness();
    const answer = api.buildAssistantResidentAnswer(RESIDENTS[0], NOW, { type: 'month', label: 'نوفمبر 2026', months: ['نوفمبر 2026'] });
    const body = plain(answer.html);
    assert.match(body, /مدفوع نوفمبر ٢٠٠ ج\.م/, body);
    assert.match(body, /المتبقي نوفمبر ٠ ج\.م/, body);
});
