-- إشعار المصروف بقى يفتح المصروف نفسه.
--
-- قبل كده action_path كان '#tab-expenses' — تاب المصروفات كله. والإشعار واحد لكل
-- مصروف (dedupe_key = 'expense:<id>')، فالفعل لازم يودّي على نفس المصروف مش على
-- القايمة. المسار الجديد '#expense-<id>' بيتقرأ في js/access.js
-- (routeNotificationAction) ويفتح لوحة تفاصيل الحركة نفسها اللي الرئيسية بتفتحها.
--
-- إضافي بحت: نفس الدالة بجسمها، والتغيير في قيمة action_path بس. مفيش تغيير على
-- العنوان ولا النص ولا الـdedupe_key ولا أي عمود.

create or replace function private.sync_manager_expense_notification(
    p_building_id uuid,
    p_expense_id uuid
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_dedupe_key text;
    v_amount numeric(12,2);
    v_expense_title text;
    v_month text;
    v_threshold numeric;
begin
    v_dedupe_key := 'expense:' || p_expense_id::text;

    select expense.amount, expense.title, expense.month
    into v_amount, v_expense_title, v_month
    from public.expenses expense
    where expense.id = p_expense_id
      and expense.building_id = p_building_id;

    -- Gone, or smaller than the manager's threshold: the row should not exist.
    if v_amount is null or v_amount < private.expense_alert_threshold(p_building_id) then
        delete from public.notifications
        where building_id = p_building_id
          and target_user_id is null
          and target_resident_id is null
          and dedupe_key = v_dedupe_key;
        return;
    end if;

    insert into public.notifications (
        building_id, target_user_id, target_resident_id, kind, dedupe_key,
        title, body, severity, action_path, created_by
    )
    values (
        p_building_id, null, null, 'expense', v_dedupe_key,
        'تم تسجيل مصروف',
        format('تم تسجيل مصروف بقيمة %s ج.م — %s لشهر %s.', v_amount, v_expense_title, v_month),
        'info', '#expense-' || p_expense_id::text, auth.uid()
    )
    on conflict (building_id, target_scope, dedupe_key)
    do update set
        title = excluded.title,
        body = excluded.body,
        severity = excluded.severity,
        action_path = excluded.action_path,
        updated_at = now();
end;
$function$;

revoke all on function private.sync_manager_expense_notification(uuid, uuid) from public, anon;

-- ROLLBACK:
--   supabase/migrations/20261209180000_notification_expense_threshold.sql
--   (بيعيد action_path لـ'#tab-expenses')
