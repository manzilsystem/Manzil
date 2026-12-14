// تذكير قبل ميعاد الاشتراك: نافذة ٣ أيام قبل يوم الاشتراك، إشعار واحد في الشهر لكل عمارة،
// وبس لو فيه شقق لسه ما سددتش. الملف بيتأكد من الهجرة نفسها (النص اللي بيتطبق على الداتابيز)
// ومن إن التطبيق بيناديها، لأن مفيش Postgres في الاختبارات دي.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const ROOT = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(ROOT, relative), 'utf8');

const MIGRATION = 'supabase/migrations/20261210110000_subscription_due_reminder.sql';
const migration = read(MIGRATION);
const sql = migration.split('\n').filter(line => !line.trim().startsWith('--')).join('\n');
const supabase = read('js/supabase.js');
const access = read('js/access.js');
const docs = read('docs/push-notifications.md');

test('the reminder fires in the window before the due day, never after it', () => {
    assert.match(sql, /v_due_date := v_month_start \+ \(v_building\.due_day - 1\);/);
    assert.match(sql, /v_left := v_due_date - v_today;/);
    assert.match(sql, /continue when v_left < 1 or v_left > v_days;/);
    // الافتراضي ٣ أيام، ومفيش قيمة أقل من يوم.
    assert.match(migration, /p_days_before integer default 3/);
    assert.match(sql, /v_days integer := greatest\(coalesce\(p_days_before, 3\), 1\);/);
});

test('one reminder per building per month, and never for a paid month', () => {
    assert.match(sql, /v_dedupe_key text := 'subscription-due:' \|\| to_char\(date_trunc\('month', \(now\(\) at time zone 'Africa\/Cairo'\)\)::date, 'YYYY-MM'\);/);
    // NOT EXISTS صريح لأن target_scope ممكن يكون NULL، وON CONFLICT مش كفاية لوحده.
    assert.match(sql, /where not exists \(\s*select 1 from public\.notifications n\s*where n\.building_id = v_building\.id\s*and n\.dedupe_key = v_dedupe_key\s*\)/);
    assert.match(sql, /on conflict \(building_id, target_scope, dedupe_key\) do nothing;/);
    // الشهر المسدد: صفر شقق مستحقة = مفيش إشعار.
    assert.match(sql, /continue when v_unpaid = 0;/);
});

test('suspended and not-yet-billed apartments are not counted as owing', () => {
    assert.match(sql, /r\.monthly_amount > 0/);
    assert.match(sql, /r\.billing_start_month is null or r\.billing_start_month <= v_month_start/);
    assert.match(sql, /from public\.resident_billing_status suspended/);
    assert.match(sql, /suspended\.since_month <= v_month_start/);
    assert.match(sql, /v_month_start < suspended\.review_month/);
});

test('the outstanding amount uses the same money rules as the arrears reminder', () => {
    assert.match(sql, /and settlement\.kind = 'settlement'/);
    assert.match(sql, /and sub_payment\.purpose_code = 'subscription'/);
    assert.match(sql, /and settlement_link\.kind = 'settlement'/);
    assert.match(sql, /and adjustment\.kind = any \(array\['waiver', 'discount', 'prior_balance'\]\)/);
    assert.match(sql, /> 0\s*\);/);
});

test('the text names the days left, the month and the number of unpaid units', () => {
    assert.match(migration, /when 1 then 'يوم واحد'/);
    assert.match(migration, /when 2 then 'يومين'/);
    assert.match(migration, /else v_left \|\| ' أيام'/);
    assert.match(migration, /when v_unpaid = 1 then 'شقة واحدة'/);
    assert.match(migration, /when v_unpaid = 2 then 'شقتين'/);
    assert.match(migration, /when v_unpaid <= 10 then v_unpaid \|\| ' شقق'/);
    assert.match(migration, /format\('فاضل %s على اشتراك %s — %s لسه ما سددتش\.', v_days_label, v_label, v_units_label\)/);
});

test('the reminder opens the unpaid apartments list, not a report screen', () => {
    assert.match(sql, /'warning', '#arrears-reminders', null/);
    // الراوتر بيعرف المسار ده أصلاً، والاختبار بيثبت إنه لسه مربوط.
    assert.match(access, /raw === '#arrears-reminders'/);
    assert.match(access, /openArrearsRemindersList\(''\)/);
});

test('it is a collection_due notification so the kind list does not change', () => {
    assert.match(sql, /null, null, 'collection_due', v_dedupe_key/);
    assert.equal(sql.includes("'subscription_due'"), false, 'no new notification kind is introduced');
});

test('the function is locked down and the manager app is the trigger', () => {
    assert.match(sql, /revoke all on function public\.notify_subscription_due_if_needed\(integer\) from public, anon;/);
    assert.match(sql, /grant execute on function public\.notify_subscription_due_if_needed\(integer\) to authenticated, service_role;/);
    assert.match(supabase, /supabaseClient\.rpc\('generate_due_notifications'\)/);
    assert.match(supabase, /if \(currentUserRole === 'manager'\) checkDueNotifications\(\);/);
    // كتم الـ٦ ساعات على النداء الجامع عشان مايبقاش فيه طلب مع كل تنقل.
    assert.match(supabase, /async function checkDueNotifications\(force\) \{\s*if \(!force && Date\.now\(\) - dueNotificationsCheckedAt < 6 \* 60 \* 60 \* 1000\) return;/);
    assert.equal(supabase.includes('checkSubscriptionDueNotification'), false, 'الغلاف القديم اتشال');
});

test('the docs name the new producer for collection_due', () => {
    assert.match(docs, /notify_subscription_due_if_needed/);
});
