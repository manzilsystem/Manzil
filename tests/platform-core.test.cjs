const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'js', 'platform', 'platform-core.js'), 'utf8');
const sandbox = { console, Date, Math, JSON, String, Number, Array, Object };
sandbox.window = sandbox;
const context = vm.createContext(sandbox);
vm.runInContext(source, context, { filename: 'js/platform/platform-core.js' });
const C = sandbox.PlatformCore;

test('الأرقام بتظهر عربي مع فاصل الآلاف العربي', () => {
    assert.equal(C.ar(1234), '١٢٣٤');
    assert.equal(C.arGrouped(1234), '١٬٢٣٤');
    assert.equal(C.arGrouped(0), '٠');
    assert.equal(C.arGrouped(1234567), '١٬٢٣٤٬٥٦٧');
    assert.equal(C.money(8400), '٨٬٤٠٠ ج');
});

test('نسبة التحصيل الفاضية معناها «مفيش مستحق» مش صفر', () => {
    assert.equal(C.pct(null), '—');
    assert.equal(C.pct(undefined), '—');
    assert.equal(C.pct(78.4), '٧٨٪');
    assert.equal(C.pct(0), '٠٪');
});

test('حالة العقار مشتقة من الشقق والمديرين', () => {
    assert.equal(C.deriveStatus({ apartments: 0, suspended: 0, managers: 1 }).key, 'wait');
    assert.equal(C.deriveStatus({ apartments: 22, suspended: 0, managers: 0 }).key, 'wait');
    assert.equal(C.deriveStatus({ apartments: 3, suspended: 3, managers: 1 }).key, 'off');
    assert.equal(C.deriveStatus({ apartments: 22, suspended: 3, managers: 1 }).key, 'on');
    assert.equal(C.deriveStatus({ apartments: 22, suspended: 0, managers: 1 }).label, 'نشط');
});

const buildings = [
    { id: 'a', name: 'برج الهدي', city: 'ميت غمر', rate: 78, suspended: 3, arrearsCount: 2, followups: [1, 2] },
    { id: 'b', name: 'عمارة النخيل', city: 'طنطا', rate: 62, suspended: 1, arrearsCount: 0, followups: [1] },
    { id: 'c', name: 'برج السلام', city: 'المنصورة', rate: 91, suspended: 0, arrearsCount: 0, followups: [] },
    { id: 'd', name: 'عمارة الفردوس', city: 'المنصورة', rate: null, suspended: 0, arrearsCount: 0, followups: [] }
];

test('ترتيب «أقل تحصيل» بيحط العقارات اللي ملهاش مستحق في الآخر', () => {
    const sorted = C.sortBuildings(buildings, 'col').map(item => item.id);
    assert.deepEqual(sorted, ['b', 'a', 'c', 'd']);
});

test('ترتيب «أكتر شقق معلّقة» بينزل بالمعلّقة', () => {
    const sorted = C.sortBuildings(buildings, 'sus').map(item => item.id);
    assert.equal(sorted[0], 'a');
    assert.equal(sorted[1], 'b');
});

test('ترتيب «يحتاج انتباه» بيعلي بنود المتابعة والتحصيل الأقل', () => {
    const sorted = C.sortBuildings(buildings, 'att').map(item => item.id);
    assert.equal(sorted[0], 'a');
    assert.equal(sorted[sorted.length - 1], 'd');
});

test('أهم ٣ بس اللي بيتعرضوا في الكروت', () => {
    assert.equal(C.topBuildings(buildings, 'att', 3).length, 3);
    assert.equal(C.topBuildings(buildings.slice(0, 2), 'att', 3).length, 2);
    assert.equal(C.topBuildings([], 'att', 3).length, 0);
});

test('البحث بيفلتر بالاسم والمنطقة', () => {
    assert.equal(C.filterBuildings(buildings, 'طنطا').length, 1);
    assert.equal(C.filterBuildings(buildings, 'برج').length, 2);
    assert.equal(C.filterBuildings(buildings, '').length, 4);
    assert.equal(C.filterBuildings(buildings, 'مفيش').length, 0);
});

test('الباجينيشن ١٠ في الصفحة مع حدود العرض', () => {
    const list = Array.from({ length: 12 }, (_, index) => index + 1);
    const first = C.paginate(list, 1, 10);
    assert.deepEqual([first.from, first.to, first.total, first.pages], [1, 10, 12, 2]);
    const second = C.paginate(list, 2, 10);
    assert.deepEqual([second.from, second.to, second.items.length], [11, 12, 2]);
    const beyond = C.paginate(list, 9, 10);
    assert.equal(beyond.page, 2, 'الصفحة اللي برة المدى بترجع لآخر صفحة');
    assert.deepEqual(C.paginate([], 1, 10).from, 0);
});

test('ترتيب بنود المتابعة بالأولوية وبعدين القيمة', () => {
    const items = [
        { priority: 'lo', weight: 100 },
        { priority: 'hi', weight: 5 },
        { priority: 'hi', weight: 50 },
        { priority: 'md', weight: 9 }
    ];
    assert.deepEqual(C.sortFollowups(items).map(item => item.weight), [50, 5, 9, 100]);
});

test('شريط التحصيل بيرسم بس لما فيه نقطتين على الأقل', () => {
    assert.equal(C.trendPath([78]).line, '');
    const two = C.trendPath([50, 100]);
    assert.ok(two.line.startsWith('M0,'));
    assert.ok(two.area.endsWith('Z'));
});

test('التاريخ والترحيب بالعربي', () => {
    // التحية ثابتة: «السلام عليكم» بس، مهما كانت الساعة.
    assert.equal(C.greeting(new Date('2026-12-08T03:00:00Z')), 'السلام عليكم');
    assert.equal(C.greeting(new Date('2026-12-08T23:30:00Z')), 'السلام عليكم');
    assert.equal(C.dateLine(new Date(2026, 11, 7, 23, 0)), 'الاثنين ٧ ديسمبر · نظرة على المنصة');
    assert.equal(C.clockLine(new Date(2026, 11, 7, 23, 38)), '١١:٣٨ م');
});
