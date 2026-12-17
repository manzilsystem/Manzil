// إشعار «دخول من جهاز جديد» لازم يودّي على قسم «الأجهزة» — من الدالة اللي بتكتبه
// لحد الراوتر اللي بيفتحه. الإشعار من غير مسار = إشعار «للعلم بس».
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const migrationFile = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations'))
    .filter(file => file.endsWith('_login_device_notification_action_path.sql'))
    .sort()
    .pop();
const migration = migrationFile ? read(path.join('supabase', 'migrations', migrationFile)) : '';
const access = read('js/access.js');

test('the new-device notification is written with the devices path', () => {
    assert.ok(migrationFile, 'the action-path migration must exist');
    assert.match(migration, /create or replace function public\.login_device_touch/);
    const insert = migration.slice(migration.indexOf('insert into public.notifications'));
    assert.match(insert.slice(0, 400), /severity, action_path\)/, 'the insert lists action_path');
    assert.match(insert.slice(0, 900), /'دخول من جهاز جديد', v_body, 'warning', '#settings-devices'\)/);
});

test('the rows written before the fix are repaired with an update, never deleted', () => {
    assert.match(migration, /update public\.notifications\s+set action_path = '#settings-devices'\s+where kind = 'login_new_device'/);
    // التريجر بيمنع تعديل محتوى الإشعارات لغير المدير: الإصلاح بيوقفه في نفس الترانزاكشن
    // وبيرجّعه فورًا، مش بيشيله.
    const disable = migration.indexOf('disable trigger protect_notification_fields');
    const enable = migration.indexOf('enable trigger protect_notification_fields');
    const update = migration.indexOf("set action_path = '#settings-devices'");
    assert.ok(disable > 0 && enable > disable && update > disable && update < enable, 'the repair runs between disable and enable');
    assert.equal(/drop trigger/i.test(migration), false, 'the guard trigger is never dropped');
    const sql = migration.split('\n').filter(line => !line.trim().startsWith('--')).join('\n');
    assert.equal(/delete from public\.notifications/i.test(sql), false, 'the repair never deletes the notice');
});

test('the function keeps its guards and its grants', () => {
    assert.match(migration, /grant execute on function public\.login_device_touch\(uuid, text, text, text, text\) to service_role;/);
    assert.match(migration, /revoke all on function public\.login_device_touch\(uuid, text, text, text, text\) from public, anon, authenticated;/);
    assert.match(migration, /return 'notified';/);
    assert.match(migration, /return 'candidate';/);
});

test('the router opens the devices section for that path', () => {
    assert.match(access, /if \(raw === '#settings-devices'\) \{[\s\S]{0,200}switchSettingsTab\('devices'\)/);
});
