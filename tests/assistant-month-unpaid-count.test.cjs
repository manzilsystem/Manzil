const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const assistantSource = fs.readFileSync(path.join(root, 'js', 'assistant.js'), 'utf8');

const NOW = new Date(2026, 11, 7, 17, 0, 0); // 7 ديسمبر 2026

function residents(count) {
    return Array.from({ length: count }, (_, index) => ({
        id: `r${index + 1}`,
        name: `ساكن ${index + 1}`,
        apartmentNumber: String(index + 1),
        floor: '1',
        monthlyAmount: 200,
        billingStartMonth: '2026-11-01',
        createdAt: '2026-11-03T00:00:00.000Z'
    }));
}

function novemberPaid(list) {
    return list.map((resident, index) => ({
        id: `n${index + 1}`,
        residentId: resident.id,
        month: 'نوفمبر 2026',
        amount: 200,
        purposeCode: 'subscription',
        cashAccountCode: 'main',
        paymentMethod: 'cash',
        date: '2026-11-08T10:00:00.000Z'
    }));
}

function createStorageStub() {
    const map = new Map();
    return {
        getItem: key => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => { map.set(key, String(value)); },
        removeItem: key => { map.delete(key); }
    };
}

function createHarness(count) {
    const list = residents(count);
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
        state.floorCount = 8;
        state.apartmentsPerFloor = 1;
        state.subscriptionDueDay = 1;
        state.subscriptionGraceDays = 15;
        state.buildingCity = 'ميت غمر';
        state.cashAccountBalances = { main: 2000, development: 32000, emergency: 0 };
        state.paymentSettings = { cash: { enabled: true }, wallet: { enabled: true }, instapay: { enabled: true }, bank_transfer: { enabled: false } };
        state.residents = ${JSON.stringify(list)};
        state.income = ${JSON.stringify(novemberPaid(list))};
        state.expenses = [];
        state.adjustments = [];
        state.notices = [];
        state.ownerNotifications = [];
    `, context);
    return vm.runInContext(`({ answerAssistantQuery })`, context);
}

function plain(html) {
    return String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

test('a list that cannot hold every name says how many are left', () => {
    const api = createHarness(8);
    const answer = api.answerAssistantQuery('مين ما دفعش ديسمبر؟', NOW);
    const body = plain(answer.html);
    assert.equal(answer.id, 'month_unpaid', body);
    assert.match(body, /شقق لم تسدد هذا الشهر ٨ من ٨/, body);
    assert.match(body, /وفيه شقتين كمان ما دفعوش/, body);
});

test('a list that holds every name does not add a leftover count', () => {
    const api = createHarness(3);
    const answer = api.answerAssistantQuery('مين ما دفعش ديسمبر؟', NOW);
    const body = plain(answer.html);
    assert.equal(answer.id, 'month_unpaid', body);
    assert.match(body, /شقق لم تسدد هذا الشهر ٣ من ٣/, body);
    assert.doesNotMatch(body, /كمان ما دفعوش/, body);
});

test('seven unpaid flats leave one name out and say so', () => {
    const api = createHarness(7);
    const body = plain(api.answerAssistantQuery('مين ما دفعش ديسمبر؟', NOW).html);
    assert.match(body, /وفيه شقة واحدة كمان ما دفعوش/, body);
});
