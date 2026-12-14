// كشف ميزة التحقق بخطوتين: الهجرة مؤجلة، فكل نداء لـmanager_mfa_status بيرجّع 404.
// الكشف لازم يحصل مرة واحدة في الجلسة ويتخزن، مش مع كل فتحة إعدادات ولا مع كل إعادة تحميل.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'js', 'mfa.js'), 'utf8');

function makeStorage(seed) {
    const store = new Map(seed ? Object.entries(seed) : []);
    return {
        getItem: key => (store.has(key) ? store.get(key) : null),
        setItem: (key, value) => store.set(key, String(value)),
        removeItem: key => store.delete(key),
        dump: () => Object.fromEntries(store)
    };
}

// كل تحميل للصفحة = sandbox جديد، زي ما المتصفح بيعمل. التخزين بس هو اللي بيفضل.
function loadPage({ storage, rpc } = {}) {
    const calls = { rpc: [] };
    const sandbox = {
        sessionStorage: storage,
        supabaseClient: {
            rpc: async (name, args) => {
                calls.rpc.push(name);
                if (rpc) return rpc(name, calls.rpc.length, args);
                return { data: null, error: { message: 'not_found' } };
            }
        },
        document: {
            getElementById: () => null,
            querySelector: () => null,
            createElement: () => ({ classList: { add() {}, remove() {} }, append() {}, addEventListener() {}, querySelector: () => null, setAttribute() {} }),
            addEventListener() {}
        },
        window: {},
        setTimeout: () => 0,
        console
    };
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.runInNewContext(source, sandbox, { filename: 'mfa.js' });
    return { api: sandbox.window.manzilMfa || sandbox.manzilMfa, calls };
}

test('الكشف بيتسأل مرة واحدة بس في نفس الصفحة', async () => {
    const storage = makeStorage();
    const { api, calls } = loadPage({ storage });
    assert.equal(await api.detect(), false);
    assert.equal(await api.detect(), false);
    assert.equal(await api.detect(), false);
    assert.equal(calls.rpc.filter(name => name === 'manager_mfa_status').length, 1);
});

test('النتيجة بتتخزن للجلسة، فإعادة تحميل الصفحة مش بتسأل تاني', async () => {
    const storage = makeStorage();
    const first = loadPage({ storage });
    assert.equal(await first.api.detect(), false);
    assert.equal(storage.dump()['manzil:mfa:feature-available'], '0');
    // صفحة جديدة بنفس الجلسة: الكاش بيوفر النداء.
    const second = loadPage({ storage });
    assert.equal(await second.api.detect(), false);
    assert.equal(second.calls.rpc.length, 0, 'مفيش نداء جديد بعد إعادة التحميل');
});

test('لو الميزة موجودة النتيجة true وبتتخزن كمان', async () => {
    const storage = makeStorage();
    const { api, calls } = loadPage({ storage, rpc: () => ({ data: { enabled: false }, error: null }) });
    assert.equal(await api.detect(), true);
    assert.equal(storage.dump()['manzil:mfa:feature-available'], '1');
    assert.equal(calls.rpc.length, 1);
});

test('require() مابيسألش السيرفر لما الكاش بيقول الميزة مش موجودة', async () => {
    const storage = makeStorage({ 'manzil:mfa:feature-available': '0' });
    const { api, calls } = loadPage({ storage });
    assert.equal(await api.require(), true, 'الدخول بيكمل عادي من غير قفل');
    assert.equal(calls.rpc.length, 0);
});

test('لو التخزين مقفول، الكشف لسه بيشتغل من الذاكرة', async () => {
    const broken = {
        getItem() { throw new Error('blocked'); },
        setItem() { throw new Error('blocked'); }
    };
    const { api, calls } = loadPage({ storage: broken });
    assert.equal(await api.detect(), false);
    assert.equal(await api.detect(), false);
    assert.equal(calls.rpc.filter(name => name === 'manager_mfa_status').length, 1);
});
