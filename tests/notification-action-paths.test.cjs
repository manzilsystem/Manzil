const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const migrationFile = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations'))
    .filter(file => file.endsWith('_notification_action_paths.sql'))
    .sort()
    .pop();
const migration = migrationFile ? read(path.join('supabase', 'migrations', migrationFile)) : '';
const access = read('js/access.js');

test('the backup-stale alert opens the backup panel', () => {
    assert.ok(migrationFile, 'an action-path migration must exist');
    assert.match(migration, /create or replace function public\.notify_backup_stale_if_needed/);
    assert.match(migration, /'danger', '#settings-backup'/);
});

test('the client-error alert opens the notifications settings', () => {
    assert.match(migration, /create or replace function public\.notify_client_error_spike/);
    assert.match(migration, /'warning', '#settings-notifications'/);
});

test('both producers still write the same row shape and keep their grants', () => {
    const inserts = migration.match(/\(building_id, target_user_id, kind, dedupe_key, title, body, severity, action_path\)/g) || [];
    assert.equal(inserts.length, 2);
    assert.match(migration, /grant execute on function public\.notify_backup_stale_if_needed\(integer\) to authenticated, service_role;/);
    assert.match(migration, /grant execute on function public\.notify_client_error_spike\(integer, integer\) to service_role;/);
});

test('the bell routes those two anchors to the settings panel', () => {
    // المسارين بقوا في الراوتر المشترك (routeNotificationAction) اللي الجرس والـpush بيستخدموه.
    assert.match(access, /function routeNotificationAction\(actionPath, options = \{\}\)/);
    assert.ok(access.includes("if (raw === '#settings-backup' || raw === '#settings-notifications')"));
    assert.match(access, /switchSettingsTab\(raw === '#settings-backup' \? 'backup' : 'notifications'\)/);
});
