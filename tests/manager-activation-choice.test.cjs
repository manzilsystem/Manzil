const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');

const SQL = read('supabase/migrations/20261217190000_manager_activation_building_choice.sql');
const CLIENT = read('js/manager-signup.js');

test('الدالة بتقبل الطريقتين والافتراضي «ضم» زي القديم', () => {
    assert.match(SQL, /mode text default 'join'/);
    assert.match(SQL, /v_mode not in \('join', 'new_building'\)/);
    assert.match(SQL, /drop function if exists public\.respond_manager_activation\(uuid, boolean\)/,
        'النسخة القديمة لازم تتشال عشان ما يبقاش فيه لبس بين التوقيعين');
    assert.match(SQL, /grant execute on function public\.respond_manager_activation\(uuid, boolean, text, text\) to authenticated/);
});

test('إنشاء مبنى جديد من الموافقة محصور في صاحب المنصة', () => {
    assert.match(SQL, /elsif not public\.is_platform_admin\(\) then[\s\S]{0,120}platform_admin_only/);
    assert.match(SQL, /if v_mode = 'new_building' then[\s\S]{0,400}insert into public\.buildings/);
    // المبنى وعضوية المدير الأساسي في نفس الاستدعاء
    assert.match(SQL, /insert into public\.building_members \(building_id, user_id, role\)\s*\n\s*values \(v_building, target_user, 'manager'\)/);
    assert.match(SQL, /insert into public\.audit_logs/);
});

test('الاسم الافتراضي للمبنى الجديد «مبنى <اسم المدير>»', () => {
    assert.match(SQL, /v_name := 'مبنى ' \|\| coalesce\(nullif\(btrim\(v_target\.full_name\), ''\), 'مدير جديد'\)/);
});

test('الواجهة: زر «مبنى جديد له» بيظهر لصاحب المنصة بس وبيبعت الطريقة', () => {
    assert.match(CLIENT, /signupCanCreateBuilding/);
    assert.match(CLIENT, /PlatformData\.isPlatformAdmin\(\)/);
    assert.match(CLIENT, /'new_building'/);
    assert.match(CLIENT, /payload\.mode = 'new_building'/);
    assert.match(CLIENT, /payload\.building_name = chosenName/);
    assert.match(CLIENT, /ضم على مبناي/);
});

test('أخطاء الدالة ليها رسايل عربي مفهومة', () => {
    assert.match(CLIENT, /platform_admin_only: 'إنشاء مبنى جديد من الموافقة لصاحب المنصة بس\.'/);
    assert.match(CLIENT, /no_pending_request: 'الطلب ده اتحسم قبل كده/);
});
