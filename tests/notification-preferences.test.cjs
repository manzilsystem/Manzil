const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const migrationFile = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations'))
    .filter(file => file.endsWith('_notification_preferences.sql'))
    .sort()
    .pop();
const migration = migrationFile ? read(path.join('supabase', 'migrations', migrationFile)) : '';
const settings = read('js/settings.js');
const index = read('index.html');
const app = read('js/app.js');

test('notification preferences live in their own table keyed by building and kind', () => {
    assert.ok(migrationFile, 'a notification_preferences migration must exist');
    assert.match(migration, /create table if not exists public\.notification_preferences/);
    assert.match(migration, /primary key \(building_id, kind\)/);
    assert.match(migration, /enabled boolean not null default true/);
    assert.match(migration, /enable row level security/);
    assert.match(migration, /private\.is_building_manager\(building_id\)/);
});

test('a muted kind is blocked before the row is written, so no push goes out', () => {
    assert.match(migration, /create trigger notifications_respect_preferences\s+before insert on public\.notifications/);
    assert.match(migration, /return null;/);
    assert.match(migration, /private\.notification_enabled\(new\.building_id, new\.kind\)/);
});

test('a missing preference row means the kind is on, so owners keep today behaviour', () => {
    assert.match(migration, /select coalesce\(/);
    assert.match(migration, /\n\s*true\n\s*\);/);
});

test('the settings screen has a notifications section with a toggle per kind', () => {
    assert.ok(index.includes('id="settings-tab-notifications"'), 'overview card');
    assert.ok(index.includes('id="settings-panel-notifications"'), 'panel');
    assert.ok(index.includes('id="settingsNotificationPrefs"'), 'list container');
    assert.match(settings, /const SETTINGS_TABS = \[[^\]]*'notifications'/);
    assert.match(settings, /if \(tab === 'notifications'\) loadNotificationPreferences\(\);/);
    assert.match(app, /'toggleNotificationPreference'/);
});

test('every kind offered in settings is one the database accepts', () => {
    // The constraint may be created inline or replaced later; the newest definition wins.
    const migrationsDir = path.join(ROOT, 'supabase', 'migrations');
    const definitions = fs.readdirSync(migrationsDir).filter(file => file.endsWith('.sql')).sort()
        .flatMap(file => [...read(path.join('supabase', 'migrations', file)).matchAll(/kind in \(([^)]*)\)/g)])
        .map(match => match[1]);
    const check = definitions.length ? [null, definitions[definitions.length - 1]] : null;
    assert.ok(check, 'notifications.kind must keep a check constraint');
    const allowed = check[1].split(',').map(value => value.trim().replace(/'/g, '')).filter(Boolean);
    const listed = [...settings.matchAll(/\{ kind: '([a-z_]+)'/g)].map(match => match[1]);
    assert.ok(listed.length >= 4, 'settings must list the notification kinds');
    for (const kind of listed) {
        assert.ok(allowed.includes(kind), `${kind} must exist in notifications.kind check`);
    }
    assert.ok(!listed.includes('collection_due'), 'collection_due keeps its own switch in the reminders section');
});

test('notification preference writes stay inside the building', () => {
    assert.match(settings, /\.from\('notification_preferences'\)/);
    assert.match(settings, /\.eq\('building_id', activeBuildingId\)/);
    assert.match(settings, /onConflict: 'building_id,kind'/);
});

test('the notification kinds explain themselves in plain Arabic', () => {
    assert.ok(settings.includes("hint: 'لما تتسجل دفعة، أو يوصلك بلاغ دفع من مالك.'"), 'payment hint wording is approved by the owner');
    const hints = [...settings.matchAll(/hint: '([^']+)'/g)].map(match => match[1]);
    assert.ok(hints.length >= 4, 'every kind carries a hint');
    for (const hint of hints) {
        assert.ok(hint.trim().length > 10, `hint too short: ${hint}`);
        assert.ok(!/\s{2,}/.test(hint), `double space in hint: ${hint}`);
        assert.ok(/[.،]$/.test(hint) || hint.endsWith('…'), `hint must end like a sentence: ${hint}`);
    }
});
