const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

function load(relative) {
    const sandbox = { console, Date, Math, JSON, String, Number, Array, Object, Map, Set, Boolean };
    sandbox.window = sandbox;
    vm.runInContext(read(relative), vm.createContext(sandbox), { filename: relative });
    return sandbox;
}

const core = load('js/platform/platform-core.js').PlatformCore;
const data = load('js/platform/platform-data.js').PlatformData;

const BUILDING = {
    id: 'b1', name: 'برج الفحص', starting_balance: 0,
    payment_settings: {
        cash: { enabled: true },
        wallet: { enabled: false, number: '', provider: '', accountName: '' },
        instapay: { enabled: false, address: '', accountName: '' },
        bank_transfer: { enabled: false, iban: '', bankName: '', accountName: '', accountNumber: '' }
    }
};

const apartment = (extra = {}) => Object.assign({ id: 'r1', userId: null, billingStartMonth: null }, extra);

test('ملخص التجهيز بيقول «٣ من ٥ خلصوا» وجاهز بس لما الكل يخلص', () => {
    const three = core.setupSummary([{ ok: true }, { ok: true }, { ok: true }, { ok: false }, { ok: false }]);
    assert.equal(three.done, 3);
    assert.equal(three.total, 5);
    assert.equal(three.text, '٣ من ٥ خلصوا');
    assert.equal(three.ready, false);
    const all = core.setupSummary([{ ok: true }, { ok: true }]);
    assert.equal(all.text, '٢ من ٢ خلصوا');
    assert.equal(all.ready, true);
    assert.equal(core.setupSummary([]).ready, false);
});

test('عقار جديد من غير شقق: البنود التلاتة اللي بتعتمد على الشقق ناقصة', () => {
    const items = data.setupForBuilding(BUILDING, { residents: [] });
    const byKey = Object.fromEntries(items.map(item => [item.key, item.ok]));
    assert.equal(byKey.apartments, false);
    assert.equal(byKey.billingStart, false);
    assert.equal(byKey.owners, false);
    assert.equal(items.length, 5, 'خمسة بنود بالظبط');
    items.filter(item => !item.ok).forEach(item => assert.match(item.hint, /المدير:/, `${item.key} لازم يقول المدير يكمّله من فين`));
});

test('بداية المحاسبة لازم تكون على كل الشقق، مش على واحدة', () => {
    const partial = data.setupForBuilding(BUILDING, {
        residents: [apartment({ id: 'r1', billingStartMonth: '2026-12-01' }), apartment({ id: 'r2' })]
    });
    assert.equal(partial.find(item => item.key === 'billingStart').ok, false);
    const full = data.setupForBuilding(BUILDING, {
        residents: [apartment({ id: 'r1', billingStartMonth: '2026-12-01' }), apartment({ id: 'r2', billingStartMonth: '2026-12-01' })]
    });
    assert.equal(full.find(item => item.key === 'billingStart').ok, true);
});

test('الرصيد الافتتاحي: صفر من غير علامة «تم المرور» ناقص، وصفر مع العلامة مكتمل', () => {
    const untouched = data.setupForBuilding(BUILDING, { residents: [] }).find(i => i.key === 'openingBalance');
    assert.equal(untouched.ok, false);

    const withBalance = Object.assign({}, BUILDING, { starting_balance: 1500 });
    assert.equal(data.setupForBuilding(withBalance, { residents: [] }).find(i => i.key === 'openingBalance').ok, true);

    // صفر متعمّد: المدير حفظ الإعدادات فاتسجل وقت المرور
    const confirmedZero = Object.assign({}, BUILDING, { starting_balance: 0, opening_balance_confirmed_at: '2026-12-17T12:00:00Z' });
    assert.equal(data.setupForBuilding(confirmedZero, { residents: [] }).find(i => i.key === 'openingBalance').ok, true);
});

test('حفظ الإعدادات بيسجّل علامة «تم المرور» على الرصيد الافتتاحي', () => {
    const settings = read('js/settings.js');
    assert.match(settings, /opening_balance_confirmed_at: new Date\(\)\.toISOString\(\)/);
    const data = read('js/platform/platform-data.js');
    assert.match(data, /opening_balance_confirmed_at/, 'اللوحة لازم تقرا العمود');
});

test('طرق الدفع: مفعّلة من غير بيانات ما تتعدش مكتملة، وأي طريقة غير الكاش ببياناتها تكفي', () => {
    const emptyEnabled = Object.assign({}, BUILDING, {
        payment_settings: Object.assign({}, BUILDING.payment_settings, { wallet: { enabled: true, number: '' } })
    });
    assert.equal(data.setupForBuilding(emptyEnabled, { residents: [] }).find(i => i.key === 'payments').ok, false);

    const wallet = Object.assign({}, BUILDING, {
        payment_settings: Object.assign({}, BUILDING.payment_settings, { wallet: { enabled: true, number: '01000000000' } })
    });
    assert.equal(data.setupForBuilding(wallet, { residents: [] }).find(i => i.key === 'payments').ok, true);

    const instapay = Object.assign({}, BUILDING, {
        payment_settings: Object.assign({}, BUILDING.payment_settings, { instapay: { enabled: true, address: 'name@instapay' } })
    });
    assert.equal(data.setupForBuilding(instapay, { residents: [] }).find(i => i.key === 'payments').ok, true);

    const bank = Object.assign({}, BUILDING, {
        payment_settings: Object.assign({}, BUILDING.payment_settings, { bank_transfer: { enabled: true, iban: 'EG380019000500000000263180002' } })
    });
    assert.equal(data.setupForBuilding(bank, { residents: [] }).find(i => i.key === 'payments').ok, true);
});

test('حسابات الملاك: شقة واحدة بحساب مربوطة تكفي', () => {
    const none = data.setupForBuilding(BUILDING, { residents: [apartment()] });
    assert.equal(none.find(i => i.key === 'owners').ok, false);
    const one = data.setupForBuilding(BUILDING, { residents: [apartment({ userId: 'u1' })] });
    assert.equal(one.find(i => i.key === 'owners').ok, true);
});

test('التبويب والكارت في الصفحة، والحالة جاية من البيانات مش مكتوبة', () => {
    const pages = read('js/platform/platform-pages.js');
    assert.match(pages, /tabButton\('setup', 'التجهيز'/);
    assert.match(pages, /setupCard/);
    assert.match(pages, /item\.hint/);
    assert.match(pages, /setupSummary\.ready/);
    const css = read('css/platform.css');
    assert.match(css, /#platformApp \.pf-setup__item\.is-missing/);
});

test('شاشة التجهيز قراءة بس: مفيش أي نداء كتابة غير إنشاء العقار', () => {
    const data = read('js/platform/platform-data.js');
    const writes = data.match(/\.(insert|update|delete|upsert)\(/g) || [];
    assert.deepEqual(writes, [], 'اللوحة ما بتكتبش في قاعدة البيانات من شاشة التجهيز');
    assert.equal((data.match(/\.rpc\(/g) || []).length, 2, 'نداءان بس: آخر دخول + إنشاء العقار');
});
