// إشعار التحصيل بيتكتب من مسارين: الإدخال (notify_owner_on_income_insert) والتعديل
// (sync_owner_income_notification). مالك عنده أكتر من شقة لازم يقرا نفس الصيغة في
// الاتنين، وإلا يبقى في تناقض: مسار يقول «· شقة ٤» ومسار لأ.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const MIGRATIONS = path.join(ROOT, 'supabase', 'migrations');

/** آخر ملف هجرة بيعرّف الدالة (بترتيب الاسم، زي ما بيتطبق). */
function latestDefining(signature) {
    // لازم الملف يعرّف الدالة فعلاً (create or replace function)، مش بس يناديها.
    const escaped = signature.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const definition = new RegExp('create or replace function\\s+' + escaped, 'i');
    const file = fs.readdirSync(MIGRATIONS)
        .filter(name => name.endsWith('.sql'))
        .sort()
        .filter(name => definition.test(fs.readFileSync(path.join(MIGRATIONS, name), 'utf8')))
        .pop();
    assert.ok(file, `no migration defines ${signature}`);
    return { file, sql: fs.readFileSync(path.join(MIGRATIONS, file), 'utf8') };
}

/** كل صيغ format() اللي بتذكر الشقة، للترتيب اللي بتحسبه. */
function apartmentFormats(sql) {
    const found = (sql.match(/format\('[^']*شقة[^']*'/g) || []).map(item => item.replace(/^format\('/, ''));
    return [...new Set(found)].sort();
}

const insertPath = latestDefining('private.notify_owner_on_income_insert()');
const updatePath = latestDefining('private.sync_owner_income_notification(');

test('the insert path and the update path write the apartment the same way', () => {
    const insertFormats = apartmentFormats(insertPath.sql);
    const updateFormats = apartmentFormats(updatePath.sql);
    assert.equal(insertFormats.length, 2, `${insertPath.file} must label both the single payment and the split payment`);
    assert.deepEqual(insertFormats, updateFormats, 'the two paths must produce the exact same text');
});

test('both paths fall back to a dash when the apartment number is missing', () => {
    for (const source of [insertPath, updatePath]) {
        assert.match(source.sql, /coalesce\(v_apartment, '—'\)/, `${source.file} must not print «null»`);
    }
});

test('the apartment label sits before the final full stop, after the month', () => {
    for (const source of [insertPath, updatePath]) {
        assert.match(source.sql, /عن شهر %s · شقة %s\./, `${source.file} single payment format`);
        assert.match(source.sql, /على الفترات: %s · شقة %s\./, `${source.file} split payment format`);
    }
});

test('the insert path keeps its row shape, title and action path', () => {
    const sql = insertPath.sql;
    assert.match(sql, /'payment', v_dedupe_key, v_title, v_body, 'success',/);
    assert.match(sql, /'#ownerPaymentHistoryTitle'/);
    assert.match(sql, /v_dedupe_key := 'income:' \|\| NEW\.id::text;/);
    assert.match(sql, /v_dedupe_key := 'income-batch:' \|\| v_payment_reference;/);
    assert.match(sql, /ON CONFLICT \(building_id, target_scope, dedupe_key\)/);
    assert.match(sql, /REVOKE ALL ON FUNCTION private\.notify_owner_on_income_insert\(\)/);
});

test('the insert path still refuses to notify for anyone but the building manager', () => {
    assert.match(insertPath.sql, /IF auth\.uid\(\) IS NULL OR NOT private\.is_building_manager\(NEW\.building_id\) THEN\s+RETURN NEW;/);
});

test('the multi-unit integration check still asserts on the insert path text', () => {
    // الفحص ده هو اللي مسك النقص — لو اتضعّف أو اتشال، التناقض بيرجع من غير ما حد ياخد باله.
    const sql = fs.readFileSync(path.join(ROOT, 'tests', 'owner-multi-unit.integration.sql'), 'utf8');
    assert.match(sql, /IF v_body4 NOT LIKE '%· شقة 4%' OR v_body4 LIKE '%شقة 6%' THEN/);
    assert.match(sql, /مفيش نداء مباشر للدالة هنا/);
});
