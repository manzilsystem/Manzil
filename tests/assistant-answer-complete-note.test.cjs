const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const assistantSource = fs.readFileSync(path.join(root, 'js', 'assistant.js'), 'utf8');

const NOW = new Date(2026, 11, 7, 17, 0, 0);

const RESIDENTS = [
    { id: 'r18', name: 'م / أنور محسن', apartmentNumber: '18', floor: '9', monthlyAmount: 200, billingStartMonth: '2026-11-01', createdAt: '2026-11-03T00:00:00.000Z' },
    { id: 'r12', name: 'أ / مصطفي عادل', apartmentNumber: '12', floor: '6', monthlyAmount: 200, billingStartMonth: '2026-11-01', createdAt: '2026-11-03T00:00:00.000Z' }
];

const INCOME = [
    { id: 'i1', residentId: 'r18', month: 'نوفمبر 2026', amount: 200, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-11-05T10:00:00.000Z' },
    { id: 'i2', residentId: 'r18', month: 'ديسمبر 2026', amount: 200, purposeCode: 'subscription', cashAccountCode: 'main', paymentMethod: 'cash', date: '2026-12-05T10:00:00.000Z' }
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
    return vm.runInContext(`({ answerAssistantQuery, assistantUncoveredPartsNote })`, context);
}

function plain(html) {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

test('a question that the card answers completely does not get the «جزء واحد بس» note', () => {
    const api = createHarness();
    const answer = api.answerAssistantQuery('مين أكتر واحد متأخر؟', NOW);
    const body = plain(answer.html);
    assert.equal(answer.id, 'top_arrears', body);
    assert.doesNotMatch(body, /جاوبت على جزء واحد بس/, body);
    assert.doesNotMatch(body, /لسه من غير إجابة/, body);
});

test('the note itself still fires when a part really is unanswered', () => {
    const api = createHarness();
    const note = plain(api.assistantUncoveredPartsNote(['كام مصروف الكهرباء'], 2));
    assert.match(note, /جاوبت على جزء واحد بس/, note);
    assert.match(note, /لسه من غير إجابة/, note);
});
