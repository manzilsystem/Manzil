-- The manager's expense bell was one row per expense, which buries the real
-- money under coffee receipts. A building-level threshold keeps the alert for
-- the expenses that matter; 0 means "notify me about every expense", which is
-- the old behaviour.
--
-- Additive: a new one-row-per-building table, a helper, and a replacement of the
-- expense notification function. No existing row is touched or deleted except
-- the expense notifications that fall below the threshold from now on.

create table if not exists public.notification_settings (
    building_id uuid primary key references public.buildings(id) on delete cascade,
    expense_alert_threshold numeric(12,2) not null default 1000 check (expense_alert_threshold >= 0),
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users(id) on delete set null
);

alter table public.notification_settings enable row level security;

drop policy if exists notification_settings_manager_read on public.notification_settings;
create policy notification_settings_manager_read on public.notification_settings
    for select to authenticated
    using (private.is_building_manager(building_id));

drop policy if exists notification_settings_manager_write on public.notification_settings;
create policy notification_settings_manager_write on public.notification_settings
    for insert to authenticated
    with check (private.is_building_manager(building_id));

drop policy if exists notification_settings_manager_update on public.notification_settings;
create policy notification_settings_manager_update on public.notification_settings
    for update to authenticated
    using (private.is_building_manager(building_id))
    with check (private.is_building_manager(building_id));

grant select, insert, update on public.notification_settings to authenticated;

create or replace function private.expense_alert_threshold(p_building_id uuid)
returns numeric
language sql
stable
security definer
set search_path = pg_catalog, public
as $function$
    select coalesce(
        (select settings.expense_alert_threshold from public.notification_settings settings where settings.building_id = p_building_id),
        1000::numeric
    );
$function$;

revoke all on function private.expense_alert_threshold(uuid) from public, anon;
grant execute on function private.expense_alert_threshold(uuid) to authenticated, service_role;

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
        'info', '#tab-expenses', auth.uid()
    )
    on conflict (building_id, target_scope, dedupe_key)
    do update set
        title = excluded.title,
        body = excluded.body,
        severity = excluded.severity,
        updated_at = now();
end;
$function$;
