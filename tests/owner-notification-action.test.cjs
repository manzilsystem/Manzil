const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const migrationFile = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations'))
    .filter(file => file.endsWith('_owner_report_decision_action_path.sql'))
    .sort()
    .pop();
const migration = migrationFile ? read(path.join('supabase', 'migrations', migrationFile)) : '';
const access = read('js/access.js');
const app = read('js/app.js');

test('the owner decision notification carries an action path for both outcomes', () => {
    assert.ok(migrationFile, 'a migration must set action_path on the owner decision notification');
    assert.match(migration, /create or replace function private\.notify_owner_report_decision/);
    assert.match(migration, /v_action := '#owner-receipts';/);
    assert.match(migration, /v_action := '#owner-reports';/);
    assert.match(migration, /\(building_id, target_user_id, target_resident_id, kind, dedupe_key, title, body, severity, action_path, created_by\)/);
    assert.match(migration, /v_action,\n\s+new\.decided_by/);
    // The action must not cost the owner a new screen: no table, no new kind, no new function.
    assert.ok(!/create table/i.test(migration), 'the migration must not add a table');
    assert.ok(!/notifications_kind_check/.test(migration), 'the migration must not touch the kind constraint');
});

test('the portal opens the section the notification is about, not a new screen', () => {
    assert.match(access, /const OWNER_NOTIFICATION_TARGETS = \{/);
    assert.match(access, /'#owner-receipts': \{ section: 'rcpt', anchor: 'ownerReceiptsTitle', label: 'اعرض إيصالك' \}/);
    assert.match(access, /'#owner-reports': \{ section: 'reports', anchor: 'ownerPaymentReportsTitle', label: 'اعرض بلاغك' \}/);
    assert.match(access, /function openOwnerNotificationTarget\(actionPath\)/);
    assert.match(access, /setOwnerSectionOpen\(target\.section, true\)/);
    assert.match(access, /anchor\.scrollIntoView\(\{ behavior: 'smooth', block: 'start' \}\)/);
});

test('an owner notification row shows its action button only when it has one', () => {
    assert.match(access, /const action = ownerNotificationAction\(notification\.actionPath\);/);
    assert.match(access, /data-action="openOwnerNotificationTarget"/);
    assert.match(access, /\$\{action \? `<button[^`]*\$\{esc\(action\.label\)\}<\/button>` : ''\}/);
});

test('the new delegated action is registered', () => {
    assert.match(app, /'openOwnerNotificationTarget',/);
    const delegated = app.slice(app.indexOf('DELEGATED_ACTIONS'), app.indexOf('DELEGATED_ACTIONS') + 12000);
    assert.ok(delegated.includes("'openOwnerNotificationTarget',"), 'the action must be in DELEGATED_ACTIONS to fire');
});

// إشعار التحصيل بيتكتب من الداتابيز بـaction_path = '#ownerPaymentHistoryTitle'،
// وكان بره خريطة أقسام المالك — يعني إشعار «للعلم بس»: الضغط عليه ما بيعملش حاجة.
test('the owner income notification path is in the owner map and routes to the receipts', () => {
    assert.match(access, /'#ownerPaymentHistoryTitle': \{ section: 'rcpt', anchor: 'ownerReceiptsTitle', label: 'اعرض إيصالك' \}/);
    // الراوتر بيقرأ من الخريطة نفسها، مش من قايمة مسارات مكتوبة بالإيد.
    assert.match(access, /const target = ownerNotificationAction\(raw\);/);
    assert.ok(!/if \(raw === '#owner-receipts' \|\| raw === '#owner-reports'\)/.test(access),
        'the router must not hard-code the owner paths next to the map');
});

// أي مسار مالك بتكتبه الهجرات لازم يكون في الخريطة، وإلا الإشعار بيبقى بلا فعل.
test('every owner action path written by the migrations is in the owner map', () => {
    const migrations = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations'))
        .filter(file => file.endsWith('.sql'))
        .map(file => read(path.join('supabase', 'migrations', file)));
    const ownerPaths = new Set();
    for (const sql of migrations) {
        for (const match of sql.matchAll(/'(#owner[A-Za-z-]+)'/g)) ownerPaths.add(match[1]);
    }
    assert.ok(ownerPaths.size >= 3, `expected the owner paths in the migrations, found ${[...ownerPaths].join(', ')}`);
    const mapBlock = access.slice(access.indexOf('const OWNER_NOTIFICATION_TARGETS = {'), access.indexOf('function ownerNotificationAction'));
    for (const ownerPath of ownerPaths) {
        assert.ok(mapBlock.includes(`'${ownerPath}'`), `${ownerPath} is written by a migration but has no target in OWNER_NOTIFICATION_TARGETS`);
    }
});
