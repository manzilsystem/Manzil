const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const stateSource = fs.readFileSync(path.join(root, 'js', 'state.js'), 'utf8');
const assistantSource = fs.readFileSync(path.join(root, 'js', 'assistant.js'), 'utf8');

const RESIDENTS = [
    { id: 'r18', name: 'م / أنور محسن', apartmentNumber: '18', floor: '9', monthlyAmount: 200, billingStartMonth: '2026-11-01', createdAt: '2026-11-03T00:00:00.000Z' }
];

function memoryStore() {
    const map = new Map();
    return {
        getItem: key => (map.has(key) ? map.get(key) : null),
        setItem: (key, value) => { map.set(key, String(value)); },
        removeItem: key => { map.delete(key); }
    };
}

// كل استدعاء = جلسة/تاب جديد: localStorage مشترك (بيفضل على الجهاز)، وsessionStorage جديد فاضي.
function newSession(deviceStorage) {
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
        localStorage: deviceStorage,
        sessionStorage: memoryStore(),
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
        state.income = [];
        state.expenses = [];
        state.adjustments = [];
        state.notices = [];
        state.ownerNotifications = [];
    `, context);
    return vm.runInContext(`({ maybeAppendAssistantMorningBrief, assistantMorningBriefIsDue, writeAssistantMorningBriefState, appDayKey })`, context);
}

test('a new session on the same day does not print a second brief', () => {
    const device = memoryStore();
    const first = newSession(device);
    const morning = new Date(2026, 11, 7, 18, 30, 0);
    first.writeAssistantMorningBriefState(first.appDayKey(morning), morning.getTime());
    // تاب تاني بعد ١٢ دقيقة: قبل الإصلاح كان sessionStorage فاضي فالموجز بيتكرر.
    const second = newSession(device);
    const later = new Date(2026, 11, 7, 18, 42, 0);
    assert.equal(second.assistantMorningBriefIsDue(later), false);
    assert.equal(second.maybeAppendAssistantMorningBrief(later), false);
});

test('a new day inside the minimum gap still does not repeat the brief', () => {
    const device = memoryStore();
    const first = newSession(device);
    const beforeMidnight = new Date(2026, 11, 7, 23, 50, 0);
    first.writeAssistantMorningBriefState(first.appDayKey(beforeMidnight), beforeMidnight.getTime());
    const afterMidnight = newSession(device);
    assert.equal(afterMidnight.assistantMorningBriefIsDue(new Date(2026, 11, 8, 0, 10, 0)), false);
});

test('a new day after the gap gets its own brief', () => {
    const device = memoryStore();
    const first = newSession(device);
    const morning = new Date(2026, 11, 7, 9, 0, 0);
    first.writeAssistantMorningBriefState(first.appDayKey(morning), morning.getTime());
    const nextMorning = newSession(device);
    assert.equal(nextMorning.assistantMorningBriefIsDue(new Date(2026, 11, 8, 9, 0, 0)), true);
});

test('with no stored state the brief is due', () => {
    const fresh = newSession(memoryStore());
    assert.equal(fresh.assistantMorningBriefIsDue(new Date(2026, 11, 7, 9, 0, 0)), true);
});

test('the stored guard is one fixed key holding a bare timestamp', () => {
    const device = memoryStore();
    const session = newSession(device);
    const at = new Date(2026, 11, 7, 9, 0, 0);
    session.writeAssistantMorningBriefState(session.appDayKey(at), at.getTime());
    const raw = device.getItem('manzil:assistant-brief-at');
    assert.ok(raw, 'the guard lives under one fixed key');
    const parsed = JSON.parse(raw);
    assert.deepEqual(Object.keys(parsed).sort(), ['at', 'day'], 'no chat text, no names, no ids in the payload');
    assert.equal(parsed.at, at.getTime());
});
