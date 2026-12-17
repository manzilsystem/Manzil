const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

const source = read('js/platform/platform-core.js');
const sandbox = { console, Date, Math, JSON, String, Number, Array, Object };
sandbox.window = sandbox;
vm.runInContext(source, vm.createContext(sandbox), { filename: 'js/platform/platform-core.js' });
const C = sandbox.PlatformCore;

const PROFILES = [
    { id: 'u1', name: 'محمد عادل', phone: '+201027767039', status: 'active' },
    { id: 'u2', name: 'مدير مجمد', phone: '+201000000002', status: 'frozen' },
    { id: 'u3', name: 'بدون رقم', phone: '', status: 'active' }
];

test('المدير بيتعرف من رقمه المحلي أو الدولي — نفس الحساب', () => {
    assert.equal(C.findAccountByPhone(PROFILES, '01027767039').status, 'found');
    assert.equal(C.findAccountByPhone(PROFILES, '01027767039').profile.id, 'u1');
    assert.equal(C.findAccountByPhone(PROFILES, '+20 102 776 7039').profile.id, 'u1');
    assert.equal(C.findAccountByPhone(PROFILES, '0102 776 7039').profile.id, 'u1');
});

test('حساب مش نشط بيتقال عليه كده، ومفيش حساب برسالة تانية، والرقم الناقص مش بحث', () => {
    assert.equal(C.findAccountByPhone(PROFILES, '01000000002').status, 'inactive');
    assert.equal(C.findAccountByPhone(PROFILES, '01099999999').status, 'none');
    assert.equal(C.findAccountByPhone(PROFILES, '010').status, 'invalid');
    assert.equal(C.findAccountByPhone([], '01027767039').status, 'none');
    // الحساب اللي مالوش رقم ما يتطابقش مع أي رقم فاضي
    assert.equal(C.findAccountByPhone(PROFILES, '').status, 'invalid');
});

test('عدد الشقق بيتحسب من التوزيع مرة واحدة', () => {
    assert.equal(C.apartmentsFromLayout(3, 4), 12);
    assert.equal(C.apartmentsFromLayout('3', '4'), 12);
    assert.equal(C.apartmentsFromLayout(0, 0), 0);
    assert.equal(C.apartmentsFromLayout('', ''), 0);
    assert.equal(C.apartmentsFromLayout(100, 100), 10000);
});

test('تحقق الحقول بيطابق شروط الدالة في قاعدة البيانات', () => {
    assert.equal(C.validateNewBuilding({ name: 'برج الهدى', city: 'طنطا', floors: 3, perFloor: 4 }), null);
    assert.equal(C.validateNewBuilding({ name: 'برج الهدى', city: '', floors: 0, perFloor: 0 }), null);
    assert.equal(C.validateNewBuilding({ name: 'ب', city: '', floors: 0, perFloor: 0 }).field, 'name');
    assert.equal(C.validateNewBuilding({ name: '  ', city: '', floors: 0, perFloor: 0 }).field, 'name');
    assert.equal(C.validateNewBuilding({ name: 'برج', city: 'ط'.repeat(81), floors: 0, perFloor: 0 }).field, 'city');
    assert.equal(C.validateNewBuilding({ name: 'برج', city: '', floors: 3, perFloor: 0 }).field, 'layout');
    assert.equal(C.validateNewBuilding({ name: 'برج', city: '', floors: 0, perFloor: 4 }).field, 'layout');
    assert.equal(C.validateNewBuilding({ name: 'برج', city: '', floors: 101, perFloor: 1 }).field, 'layout');
    assert.equal(C.validateNewBuilding({ name: 'برج', city: '', floors: 2.5, perFloor: 1 }).field, 'layout');
});

test('رسايل أخطاء قاعدة البيانات بتتحول عربي مفهوم', () => {
    assert.match(C.newBuildingErrorMessage('manager_account_not_found'), /مفيش حساب بالرقم ده/);
    assert.match(C.newBuildingErrorMessage('error: manager_account_inactive'), /مش نشط/);
    assert.match(C.newBuildingErrorMessage('platform_admin_only'), /صاحب المنصة بس/);
    assert.match(C.newBuildingErrorMessage('invalid_building_apartment_layout'), /الأدوار والشقق/);
    assert.match(C.newBuildingErrorMessage('something_else'), /تعذر إنشاء العقار/);
});

test('المودال موجود في ماركب اللوحة بميادينه وزراره، ومن غير onclick', () => {
    const partial = read('src/partials/platform.html');
    assert.match(partial, /id="pfNewBuilding" class="ds-modal hidden"/, 'المودال المقفول عليه .hidden زي باقي مودالات التطبيق');
    ['pfNewBuildingForm', 'pfNewBuildingName', 'pfNewBuildingCity', 'pfNewBuildingPhone',
        'pfNewBuildingManager', 'pfNewBuildingFloors', 'pfNewBuildingPerFloor',
        'pfNewBuildingCount', 'pfNewBuildingNote', 'pfNewBuildingSubmit'].forEach(id => {
        assert.match(partial, new RegExp(`id="${id}"`), `الميدان ${id} ناقص`);
    });
    assert.match(partial, /form="pfNewBuildingForm"/);
    assert.match(partial, /data-pf-new-building-close/);
    assert.ok(!/\son[a-z]+\s*=/i.test(partial), 'مفيش onclick جوه الماركب');
    assert.ok(!/<script/i.test(partial), 'مفيش سكربت جوه الماركب');
});

test('الزر بيرسم في صفحة العقارات والمودال بيتفتح من نفس المستمع', () => {
    const pages = read('js/platform/platform-pages.js');
    assert.match(pages, /data-pf-new-building>/, 'الزر لازم يظهر في صفحة العقارات');
    assert.match(pages, /target\.hasAttribute\('data-pf-new-building'\)/);
    assert.match(pages, /addEventListener\('submit', submitNewBuilding\)/);
});

test('الإنشاء بينده دالة قاعدة البيانات بمعرّف الحساب مش برقم مكتوب', () => {
    const data = read('js/platform/platform-data.js');
    assert.match(data, /rpc\('create_building_with_manager'/);
    ['p_name', 'p_city', 'p_manager_user_id', 'p_floor_count', 'p_apartments_per_floor'].forEach(param => {
        assert.match(data, new RegExp(`${param}:`), `${param} لازم يتبعت`);
    });
    assert.ok(!/p_manager_phone/.test(data), 'الرقم مش هو اللي بيتكتب في المبنى — معرّف الحساب');
    assert.match(data, /model = null;/, 'الكاش لازم يتمسح بعد الإنشاء');
});

test('مودال عقار جديد ما بيعرضش كلمة «تم» من غير رقم الشقق اللي اتولدت', () => {
    const pages = read('js/platform/platform-pages.js');
    assert.match(pages, /apartments_created/);
    assert.match(pages, /هيتولد \$\{C\.ar\(total\)\} شقة/);
});
