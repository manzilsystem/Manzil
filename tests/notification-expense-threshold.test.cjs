const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const migrationFile = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations'))
    .filter(file => file.endsWith('_notification_expense_threshold.sql'))
    .sort()
    .pop();
const migration = migrationFile ? read(path.join('supabase', 'migrations', migrationFile)) : '';
const settings = read('js/settings.js');
const index = read('index.html');

test('the expense threshold is stored per building with a 1000 default', () => {
    assert.ok(migrationFile, 'a threshold migration must exist');
    assert.match(migration, /create table if not exists public\.notification_settings/);
    assert.match(migration, /building_id uuid primary key references public\.buildings\(id\)/);
    assert.match(migration, /expense_alert_threshold numeric\(12,2\) not null default 1000/);
    assert.match(migration, /enable row level security/);
    assert.match(migration, /private\.is_building_manager\(building_id\)/);
    assert.match(migration, /grant select, insert, update on public\.notification_settings to authenticated;/);
});

test('a building without a row falls back to the default threshold', () => {
    assert.match(migration, /create or replace function private\.expense_alert_threshold\(p_building_id uuid\)/);
    assert.match(migration, /1000::numeric/);
});

test('an expense below the threshold leaves no notification behind', () => {
    assert.match(migration, /if v_amount is null or v_amount < private\.expense_alert_threshold\(p_building_id\) then/);
    assert.match(migration, /delete from public\.notifications/);
    assert.match(migration, /'#tab-expenses'/);
});

test('the settings screen offers the threshold next to the kinds', () => {
    assert.ok(index.includes('id="settingsExpenseThresholdInput"'), 'threshold input');
    assert.ok(index.includes('حد تنبيه المصروفات (ج.م)'), 'threshold label');
    assert.ok(index.includes('data-action="saveExpenseThreshold"'), 'threshold save wiring');
    assert.match(settings, /if \(tab === 'notifications'\) loadNotificationPreferences\(\);/);
    assert.match(settings, /renderNotificationPreferences\(enabledMap\);\s*\n\s*loadExpenseThreshold\(\);/);
    assert.match(settings, /\.from\('notification_settings'\)/);
    assert.match(settings, /onConflict: 'building_id'/);
});

test('a zero threshold keeps notifying about every expense', () => {
    assert.match(migration, /expense_alert_threshold >= 0/);
    assert.ok(index.includes('حط ٠ لو عايز إشعار على كل مصروف'), 'the zero hint is explained in the panel');
});
