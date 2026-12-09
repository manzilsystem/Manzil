// توجيه فعل الإشعار: مسار واحد للجرس والـpush، وكل نوع إشعار وراه وجهة حقيقية.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const access = read('js/access.js');
const push = read('js/push.js');
const app = read('js/app.js');
const render = read('js/render.js');
const docs = read('docs/push-notifications.md');

const migrationFile = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations'))
    .filter(file => file.endsWith('_expense_notification_action_path.sql'))
    .sort()
    .pop();
const migration = migrationFile ? read(path.join('supabase', 'migrations', migrationFile)) : '';

test('the expense notification opens the expense itself, not the whole tab', () => {
    assert.ok(migrationFile, 'the expense action-path migration must exist');
    assert.match(migration, /create or replace function private\.sync_manager_expense_notification/);
    assert.match(migration, /'#expense-' \|\| p_expense_id::text/);
    const sql = migration.split('\n').filter(line => !line.trim().startsWith('--')).join('\n');
    assert.equal(sql.includes("'#tab-expenses'"), false, 'the tab-wide path is gone from the function body');
});

test('the expense migration keeps the title, body and dedupe key exactly as they were', () => {
    assert.match(migration, /'تم تسجيل مصروف'/);
    assert.match(migration, /v_dedupe_key := 'expense:' \|\| p_expense_id::text;/);
    assert.match(migration, /format\('تم تسجيل مصروف بقيمة %s ج\.م — %s لشهر %s\.'/);
    assert.match(migration, /on conflict \(building_id, target_scope, dedupe_key\)/);
    assert.match(migration, /revoke all on function private\.sync_manager_expense_notification\(uuid, uuid\) from public, anon;/);
});

test('one router serves the bell and the push handler', () => {
    assert.match(access, /function routeNotificationAction\(actionPath, options = \{\}\)/);
    assert.match(access, /async function openManagerNotification\(notificationId\) \{[\s\S]*routeNotificationAction\(notification\?\.actionPath, \{ role: 'manager' \}\)/);
    assert.match(push, /routeNotificationAction\(target, \{ role: currentUserRole \}\)/);
    assert.equal(push.includes("switchTab(target.slice(1)"), false, 'the push handler has no map of its own');
});

test('no path ends silently: an unknown target opens the notifications themselves', () => {
    assert.match(access, /!routeNotificationAction\(notification\?\.actionPath, \{ role: 'manager' \}\) && typeof toggleManagerNotifications === 'function'\) \{\s*toggleManagerNotifications\(true\);/);
    assert.match(push, /if \(opened\) return;/);
    assert.match(push, /focusOwnerNotifications\(\)/);
    assert.match(push, /toggleManagerNotifications\(true\)/);
    // راوتر مش عارف المسار بيرجع false بدل ما يعدّي.
    const router = access.slice(access.indexOf('function routeNotificationAction'));
    const body = router.slice(0, router.indexOf('\n/** مسار الإشعار → التاب'));
    assert.equal((body.match(/return false;/g) || []).length >= 6, true);
});

test('the router understands every path the producers write', () => {
    assert.ok(access.includes("raw === '#settings-backup' || raw === '#settings-notifications'"));
    assert.ok(access.includes("raw === '#arrears-reminders'"));
    assert.match(access, /raw\.match\(\/\^#\(expense\|income\)-\(\.\+\)\$\/\)/);
    assert.match(access, /openTransactionDetail\(movement\[1\], movement\[2\]\) === true/);
    assert.match(access, /ownerNotificationAction\(raw\)/);
    assert.match(access, /managerNotificationRoute\(raw\)/);
});

test('a re-rendered row is not treated as a click outside the bell', () => {
    // من غير الحاجز ده، «مسار مش معروف» بيفتح القائمة وبعدها الضغطة نفسها بتقفلها.
    assert.match(access, /if \(event\?\.target\?\.nodeType === 1 && !event\.target\.isConnected\) return;/);
});

test('a movement that is not in local state counts as not opened', () => {
    assert.match(render, /function openTransactionDetail\(kind, id\) \{[\s\S]*return false;[\s\S]*return true;/);
});

test('the router tab list matches the tabs switchTab accepts', () => {
    const routeTabs = access.match(/const NOTIFICATION_ROUTE_TABS = \[([^\]]+)\]/);
    assert.ok(routeTabs, 'the router declares its tabs');
    const routed = routeTabs[1].split(',').map(item => item.trim().replace(/'/g, '')).filter(Boolean);
    const switchTab = app.slice(app.indexOf('function switchTab'));
    const switchList = switchTab.match(/const tabs = \[([^\]]+)\]/);
    assert.ok(switchList, 'switchTab keeps a tab list');
    const accepted = switchList[1].split(',').map(item => item.trim().replace(/'/g, '')).filter(Boolean);
    assert.deepEqual(routed.sort(), accepted.sort());
});

test('the docs list the routing table and mark unpaid/partial as reserved', () => {
    assert.match(docs, /routeNotificationAction\(actionPath, \{ role \}\)/);
    assert.match(docs, /`#expense-<id>`/);
    assert.match(docs, /Two of its values are reserved and have no\s+producer: `unpaid` and `partial`/);
});
