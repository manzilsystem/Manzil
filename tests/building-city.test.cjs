const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('المدينة جزء من حالة العمارة وبتتحفظ وبتتحمّل مع باقي بيانات البرج', () => {
    assert.match(read('js/state.js'), /buildingName:'', managerName:'', managerPhone:'', buildingCity:'',/);
    const supabase = read('js/supabase.js');
    assert.ok(supabase.includes('manager_phone,city,latitude,longitude,default_subscription'), 'الأعمدة الجديدة في قائمة التحميل');
    assert.ok(supabase.includes("buildingCity: building.city || ''"), 'بيتحمّل في الحالة');
    assert.ok(supabase.includes("city: String(state.buildingCity || '').trim(),"), 'بيتبعت مع الحفظ');
    assert.equal((supabase.match(/buildingCity: ''/g) || []).length, 2, 'أي تصفير للحالة بيمسح المدينة كمان');
});

test('خانة المدينة موجودة في إعدادات البرج وبتتقري وتتحفظ من الشاشة', () => {
    assert.ok(read('src/partials/modals.html').includes('id="settingsBuildingCity"'));
    assert.ok(read('index.html').includes('id="settingsBuildingCity"'), 'الأصول المولدة متجددة');
    const settings = read('js/settings.js');
    assert.ok(settings.includes("idVal('settingsBuildingCity').value = state.buildingCity||''"));
    assert.ok(settings.includes("fillIfEmpty('settingsBuildingCity', state.buildingCity)"));
    assert.ok(settings.includes('state.buildingCity = buildingCityInput.value.trim().slice(0, 120)'));
});

test('migration المدينة إضافية وآمنة ودالة الحفظ بقت تقبلها', () => {
    const dir = path.join(root, 'supabase', 'migrations');
    const file = fs.readdirSync(dir).filter(name => name.endsWith('_buildings_city.sql')).sort().pop();
    assert.ok(file, 'migration المدينة موجودة');
    const sql = read(path.join('supabase', 'migrations', file));
    assert.match(sql, /alter table public\.buildings add column if not exists city text not null default ''/);
    assert.match(sql, /'city'/, 'المفتاح الجديد في قائمة المفاتيح المسموحة');
    assert.match(sql, /city = COALESCE\(p_payload#>>'\{building,city\}', ''\)/, 'الحفظ بيكتب المدينة');
    assert.match(sql, /CREATE OR REPLACE FUNCTION private\.persist_building_snapshot/);
    assert.match(sql, /update public\.buildings set city = 'طنطا' where name = 'برج الهدي' and coalesce\(city, ''\) = ''/, 'برج الهدي قيمته محفوظة صراحة');
});

test('تصحيح مدينة برج الهدي لميت غمر، ومفيش إحداثيات طنطا فاضلة', () => {
    const dir = path.join(root, 'supabase', 'migrations');
    const file = fs.readdirSync(dir).filter(name => name.endsWith('_building_city_mit_ghamr.sql')).sort().pop();
    assert.ok(file, 'migration تصحيح المدينة موجودة');
    const sql = read(path.join('supabase', 'migrations', file));
    assert.match(sql, /set city = 'ميت غمر'/);
    assert.match(sql, /where name = 'برج الهدي' and city = 'طنطا'/, 'التصحيح محدود بالاسم والقيمة الغلط');
    const fn = read('supabase/functions/assistant-groq/index.ts');
    assert.doesNotMatch(fn, /30\.7885|31\.0019/, 'إحداثيات طنطا اتشالت من الدالة');
    assert.match(fn, /name: 'القاهرة'/);
});
