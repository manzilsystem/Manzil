const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

test('لوحة المنصة مبنية في index.html بالسكربتات الثلاثة', () => {
    const index = read('index.html');
    assert.match(index, /id="platformApp"/);
    ['platform-core', 'platform-data', 'platform-pages'].forEach(name => {
        assert.match(index, new RegExp(`js/platform/${name}\\.js\\?v=[0-9a-f]+`), `${name} لازم يكون في الـshell`);
    });
});

test('ماركب اللوحة مفيهوش سكربت ولا onclick (سياسة الـCSP)', () => {
    const partial = read('src/partials/platform.html');
    assert.ok(!/<script/i.test(partial), 'مفيش <script> جوه الماركب');
    assert.ok(!/\son[a-z]+\s*=/i.test(partial), 'مفيش onclick/onchange… جوه الماركب');
});

test('الصفحات بتستخدم مستمع واحد مش onclick في الكود المولَّد', () => {
    const pages = read('js/platform/platform-pages.js');
    assert.ok(!/\sonclick\s*=/i.test(pages));
    assert.match(pages, /addEventListener\('click'/);
});

test('أرقام العقار بتتحسب بدوال التطبيق نفسها مش بتعريف تاني للتحصيل', () => {
    const data = read('js/platform/platform-data.js');
    assert.match(data, /getMonthCollectionStats\(/);
    assert.match(data, /calculateCumulativeDebt\(/);
    assert.match(data, /rate: collection\.rate/, 'نسبة العقار جاية من الدالة المركزية');
});

test('الميجريشن بتفتح قراءة بس للعقارات اللي صاحب المنصة مش عضو فيها', () => {
    const sql = read('supabase/migrations/20261208090000_platform_admins.sql');
    ['buildings', 'building_members', 'profiles', 'residents', 'resident_billing_status', 'resident_adjustments', 'resident_subscription_rates', 'income', 'expenses'].forEach(table => {
        assert.match(sql, new RegExp(`on public\\.${table}\\s+for select`), `قراءة ${table} لازم تكون مفتوحة`);
        assert.ok(!new RegExp(`on public\\.${table}\\s+for (insert|update|delete)`, 'i').test(sql), `${table}: مفيش كتابة جديدة`);
    });
    assert.match(sql, /insert into public\.platform_admins/);
});

test('كل الاستعلامات في اللوحة محدودة بالعقار أو بتقرأ قايمة العقارات', () => {
    const data = read('js/platform/platform-data.js');
    assert.match(data, /\.eq\('building_id', buildingId\)/);
    assert.match(data, /from\('buildings'\)\.select/);
});
