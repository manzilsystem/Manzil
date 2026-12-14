const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const migrationFile = fs.readdirSync(path.join(ROOT, 'supabase', 'migrations'))
    .filter(file => file.endsWith('_notification_review_needed.sql'))
    .sort()
    .pop();
const migration = migrationFile ? read(path.join('supabase', 'migrations', migrationFile)) : '';
const supabase = read('js/supabase.js');
const settings = read('js/settings.js');

test('the review-needed kind exists in the database constraint', () => {
    assert.ok(migrationFile, 'a review-needed migration must exist');
    assert.match(migration, /drop constraint if exists notifications_kind_check/);
    assert.match(migration, /check \(kind in \([^)]*'review_needed'[^)]*\)\)/);
});

test('the review-needed producer counts pending owner reports on the server', () => {
    assert.match(migration, /create or replace function public\.notify_review_needed_if_needed/);
    assert.match(migration, /from public\.owner_payment_reports r/);
    assert.match(migration, /r\.status = 'pending'/);
    assert.match(migration, /make_interval\(hours => v_hours\)/);
    assert.match(migration, /security definer/);
    assert.match(migration, /set search_path = pg_catalog, public/);
    assert.match(migration, /private\.is_building_manager\(b\.id\)/,
        'a signed-in manager only produces rows for their own buildings');
});

test('the review-needed row lands in the manager bell once per Cairo day', () => {
    assert.match(migration, /\(v_building\.id, null, null, 'review_needed',/,
        'target_user_id stays null: the manager bell reads the shared rows');
    assert.match(migration, /'review_needed:' \|\| to_char\(now\(\) at time zone 'Africa\/Cairo', 'YYYY-MM-DD'\)/);
    assert.match(migration, /on conflict do nothing/);
    assert.match(migration, /'\/\?tab=reports&report=arrears'/,
        'the notification opens the reports queue where the decision is made');
});

test('a signed-in user cannot run the producer for a building they do not manage', () => {
    assert.match(migration, /revoke all on function public\.notify_review_needed_if_needed\(integer\) from public, anon/);
    assert.match(migration, /grant execute on function public\.notify_review_needed_if_needed\(integer\) to authenticated, service_role/);
});

test('the app asks the server for the review-needed row when a manager opens it', () => {
    // «محتاج مراجعة» بيتولّد من نفس النداء الجامع اللي بيغطي backup_stale وsubscription_due كمان.
    assert.match(supabase, /supabaseClient\.rpc\('generate_due_notifications'\)/);
    assert.match(supabase, /if \(currentUserRole === 'manager'\) checkDueNotifications\(\);/);
    assert.match(supabase, /let dueNotificationsCheckedAt = 0;/);
    assert.match(supabase, /Date\.now\(\) - dueNotificationsCheckedAt < 6 \* 60 \* 60 \* 1000/, 'the call is throttled, not fired on every render');
    assert.equal(supabase.includes('checkReviewNeededNotification'), false, 'الغلاف القديم اتشال');
});

test('the manager can switch the kind off from settings', () => {
    assert.ok(settings.includes("{ kind: 'review_needed', title: 'محتاج مراجعة', hint: 'لما يفضل بلاغ دفع معلق من غير قرار.' }"),
        'the kind is offered with its own switch and hint');
});
