const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const migration = read('supabase/migrations/20261201070000_backup_stale_notification.sql');

test('backup_stale is written by a function that decides staleness from the backup catalog', () => {
    assert.match(migration, /create or replace function public\.notify_backup_stale_if_needed\(p_max_hours integer default 30\)/);
    assert.match(migration, /select max\(created_at\) into v_last from public\.backup_catalog/);
    assert.match(migration, /v_last > now\(\) - make_interval\(hours => p_max_hours\)\s*then\s*return 0/);
    assert.match(migration, /kind[\s\S]*'backup_stale'/);
    assert.match(migration, /'backup_stale:' \|\| to_char\(now\(\) at time zone 'Africa\/Cairo', 'YYYY-MM-DD'\)/);
    assert.match(migration, /on conflict do nothing/);
});

test('a missing backup (empty catalog) alerts too, not only an old one', () => {
    assert.match(migration, /v_last is not null and v_last > now\(\)/);
    assert.match(migration, /if v_last is null then/);
});

test('the notification tells the manager what to do', () => {
    assert.match(migration, /إنشاء نسخة احتياطية الآن/);
});

test('callers are scoped: managers only for their buildings, service role for all, never anon', () => {
    assert.match(migration, /where auth\.uid\(\) is null or private\.is_building_manager\(b\.id\)/);
    assert.match(migration, /revoke all on function public\.notify_backup_stale_if_needed\(integer\) from public, anon/);
    assert.match(migration, /grant execute on function public\.notify_backup_stale_if_needed\(integer\) to authenticated, service_role/);
    assert.match(migration, /security definer/);
    assert.match(migration, /set search_path = pg_catalog, public/);
});

test('the migration does not touch backup retention or the backup tables', () => {
    assert.doesNotMatch(migration, /delete from|drop table|alter table|truncate|interval '30 days'/i);
    assert.doesNotMatch(migration, /insert into public\.backup_catalog/i);
});

test('the daily Supabase job calls the staleness check, independent of GitHub Actions', () => {
    const fn = read('supabase/functions/monitor-client-errors/index.ts');
    assert.match(fn, /rpc\/notify_backup_stale_if_needed/);
    assert.match(fn, /notify_backup_stale_if_needed failed/);
});

test('a manager session triggers the staleness check once per load without blocking the load', () => {
    const app = read('js/supabase.js');
    assert.match(app, /if \(currentUserRole === 'manager'\) checkDueNotifications\(\)/);
    // كل أنواع الإشعارات اللي وقتها بيحدده الساعة بقت على نداء واحد؛ الأغلفة القديمة اتشالت.
    const fn = app.split('async function checkDueNotifications(force)')[1].split('function stopOwnerNotificationsRealtime')[0];
    assert.match(fn, /rpc\('generate_due_notifications'\)/);
    assert.match(fn, /catch \(error\)/);
    assert.equal(app.includes('checkBackupStaleNotification'), false, 'الغلاف القديم لـbackup_stale اتشال');
});

test('backup_stale stays an allowed notification kind', () => {
    assert.match(read('supabase/migrations/20261102190703_create_notifications.sql'), /'backup_stale'/);
});

test('the manager helper it calls exists in the private schema (not public)', () => {
    assert.doesNotMatch(migration, /public\.is_building_manager/);
    const all = fs.readdirSync(path.join(root, 'supabase/migrations')).map(f => read('supabase/migrations/' + f)).join('\n');
    assert.match(all, /create or replace function private\.is_building_manager\(target_building uuid\)/);
});

test('a signed-in caller cannot choose the threshold; only the service role can', () => {
    assert.match(migration, /if auth\.uid\(\) is not null or p_max_hours is null or p_max_hours < 1 then\s*p_max_hours := 30;/);
    assert.doesNotMatch(migration, /cannot invent an alert\.\s*$/m);
});

test('a failing staleness RPC is logged but never turns the daily check into a 500', () => {
    const fn = read('supabase/functions/monitor-client-errors/index.ts');
    const block = fn.split('rpc/notify_backup_stale_if_needed')[0].split('let backupStaleNotified')[1];
    assert.ok(block !== undefined, 'RPC must sit inside its own try block');
    assert.match(fn, /try \{\s*const staleResponse = await fetch/);
    assert.match(fn, /catch \(staleError\) \{\s*console\.error\('Backup staleness check failed:', staleError\)/);
    assert.match(fn, /return json\(200, \{ checked: true, errorCount, threshold, backupStaleNotified \}\)/);
});
