const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const assistantSource = fs.readFileSync(path.join(root, 'js', 'assistant.js'), 'utf8');

const NOW = new Date(2026, 11, 7, 17, 0, 0); // 7 ديسمبر 2026

const RESIDENTS = [
    { id: 'r18', name: 'م / أنور محسن', apartmentNumber: '18', floor: '9', monthlyAmount: 200, billingStartMonth: '2026-11-01', createdAt: '2026-11-03T00:00:00.000Z' }
];

// شقة 18 دفعت نوفمبر بس، فديسمبر عليه 200.
const INCOME = [
    { id: 'i1', residentId: 'r18', month: 'نوفمبر 2026', amount: 200, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'instapay', date: '2026-11-03T23:45:43.000Z' }
];

function createStorageStub() {
    const map = new Map();
    return {
        getItem: key => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => { map.set(key, String(value)); },
        removeItem: key => { map.delete(key); }
    };
}

function createHarness({ role = 'owner', residentId = 'r18', dueDay = 1, graceDays = 15 } = {}) {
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
        currentUserRole: role,
        activeBuildingId: 'building-1'
    };
    const context = vm.createContext(sandbox);
    vm.runInContext(stateSource, context, { filename: 'js/state.js' });
    vm.runInContext(assistantSource, context, { filename: 'js/assistant.js' });
    vm.runInContext(`
        currentUserRole = ${JSON.stringify(role)};
        currentResidentId = ${JSON.stringify(role === 'owner' ? residentId : null)};
        currentProfileName = 'محمد عادل';
        state.buildingName = 'برج الهدي';
        state.managerName = 'محمد عادل';
        state.defaultSubscription = 0;
        state.floorCount = 11;
        state.apartmentsPerFloor = 2;
        state.subscriptionDueDay = ${dueDay};
        state.subscriptionGraceDays = ${graceDays};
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
    return vm.runInContext(`({ answerAssistantQuery, getSubscriptionDueDeadline })`, context);
}

function plain(html) {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

test('the owner is told the real last day to pay, not the first late day', () => {
    const api = createHarness();
    const body = plain(api.answerAssistantQuery('حسابي', NOW).html);
    assert.match(body, /آخر موعد للدفع/, body);
    assert.match(body, /آخر موعد للدفع ١٦ ديسمبر ٢٠٢٦/, body);
    assert.doesNotMatch(body, /آخر موعد للدفع ١٧ ديسمبر ٢٠٢٦/, body);
});

test('the assistant row never contradicts the day the settings screen calls the overdue start', () => {
    const api = createHarness();
    const deadline = api.getSubscriptionDueDeadline('ديسمبر 2026');
    // settings.js: overdue starts at dueDay + graceDays + 1, which is exactly this date.
    assert.equal(deadline.getDate(), 17);
    const body = plain(api.answerAssistantQuery('حسابي', NOW).html);
    assert.match(body, /آخر موعد للدفع ١٦ ديسمبر ٢٠٢٦/, body);
    assert.equal(deadline.getDate() - 1, 16);
});

test('with no grace period the last payment day is the due day itself', () => {
    const api = createHarness({ graceDays: 0 });
    const body = plain(api.answerAssistantQuery('حسابي', NOW).html);
    assert.match(body, /آخر موعد للدفع ١ ديسمبر ٢٠٢٦/, body);
});

test('a grace period that crosses into the next month still names a real day', () => {
    const api = createHarness({ dueDay: 25, graceDays: 10 });
    const body = plain(api.answerAssistantQuery('حسابي', NOW).html);
    assert.match(body, /آخر موعد للدفع ٤ يناير ٢٠٢٧/, body);
});

test('asking about the payment date directly gives the same last day', () => {
    const api = createHarness();
    const answer = api.answerAssistantQuery('امتى آخر موعد للدفع؟', NOW);
    const body = plain(answer.html);
    assert.match(body, /آخر موعد للدفع ١٦ ديسمبر ٢٠٢٦/, body);
    assert.doesNotMatch(body, /١٧ ديسمبر ٢٠٢٦/, body);
});
