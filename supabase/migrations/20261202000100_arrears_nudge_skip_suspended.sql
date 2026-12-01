-- Arrears nudge: skip suspended apartments («معلّقة»).
-- An apartment with a row in public.resident_billing_status that covers the current month
-- (since_month <= month < review_month) does not count as owing, so the manager is not nudged about it.
--
-- The nudge itself (supabase/manual/20261126 and 20261127) is applied by hand on purpose: the owner decides
-- when it goes live. So this migration changes the function ONLY where it already exists with the
-- per-building settings columns. Where the nudge is not installed it does nothing, and it never creates
-- the cron schedule or the columns. Safe to run twice (CREATE OR REPLACE).
-- Depends on 20261202000000_resident_billing_status.sql.
-- Rollback: re-run supabase/manual/20261127_arrears_reminder_settings.sql.

do $install$
begin
  if to_regprocedure('private.queue_arrears_reminder_nudges()') is null
     or not exists (
       select 1 from information_schema.columns
       where table_schema = 'public' and table_name = 'buildings' and column_name = 'arrears_reminders_enabled'
     ) then
    raise notice 'arrears nudge is not installed here: nothing to change.';
    return;
  end if;

  execute $nudge$
create or replace function private.queue_arrears_reminder_nudges()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
  v_today date := (now() at time zone 'Africa/Cairo')::date;
  v_month_start date := date_trunc('month', (now() at time zone 'Africa/Cairo'))::date;
  v_month_names text[] := array['يناير','فبراير','مارس','أبريل','مايو','يونيو','يوليو','أغسطس','سبتمبر','أكتوبر','نوفمبر','ديسمبر'];
  v_label text;
  v_dedupe_key text := 'arrears-nudge:' || to_char(date_trunc('month', (now() at time zone 'Africa/Cairo'))::date, 'YYYY-MM');
  v_inserted integer := 0;
  v_rows integer;
  v_building record;
begin
  v_label := v_month_names[extract(month from v_month_start)::int] || ' ' || extract(year from v_month_start)::int;

  for v_building in
    select b.id, b.subscription_due_day, b.subscription_grace_days,
           b.arrears_reminders_enabled, b.arrears_reminder_day
    from public.buildings b
  loop
    -- Per-building kill switch from Settings > التذكيرات.
    if not v_building.arrears_reminders_enabled then
      continue;
    end if;

    -- Fire on the manager's chosen day of the month (default 5), and never before the
    -- subscription due day plus grace days have actually passed.
    if v_today < greatest(
      v_month_start + (v_building.arrears_reminder_day - 1),
      v_month_start + v_building.subscription_due_day + v_building.subscription_grace_days
    ) then
      continue;
    end if;

    -- Nudge only when at least one apartment still owes money for the month:
    -- remaining outstanding = due - subscription income - settlement-linked income
    -- - waiver/discount/prior_balance adjustments, all for this month.
    if not exists (
      select 1
      from public.residents r
      where r.building_id = v_building.id
        and r.monthly_amount > 0
        and (r.billing_start_month is null or r.billing_start_month <= v_month_start)
        and not exists (
          select 1
          from public.resident_billing_status suspended
          where suspended.resident_id = r.id
            and suspended.building_id = v_building.id
            and suspended.since_month <= v_month_start
            and v_month_start < suspended.review_month
        )
        and (
          coalesce((
            select settlement.amount
            from public.resident_adjustments settlement
            where settlement.building_id = v_building.id
              and settlement.resident_id = r.id
              and settlement.effective_month = v_month_start
              and settlement.kind = 'settlement'
            limit 1
          ), r.monthly_amount)
          - coalesce((
            select sum(sub_payment.amount)
            from public.income sub_payment
            where sub_payment.building_id = v_building.id
              and sub_payment.resident_id = r.id
              and sub_payment.month = v_label
              and sub_payment.purpose_code = 'subscription'
          ), 0)
          - coalesce((
            select sum(linked_payment.amount)
            from public.income linked_payment
            join public.resident_adjustments settlement_link
              on settlement_link.id = linked_payment.settlement_adjustment_id
             and settlement_link.building_id = v_building.id
             and settlement_link.resident_id = r.id
             and settlement_link.effective_month = v_month_start
             and settlement_link.kind = 'settlement'
            where linked_payment.building_id = v_building.id
              and linked_payment.resident_id = r.id
          ), 0)
          - coalesce((
            select sum(adjustment.amount)
            from public.resident_adjustments adjustment
            where adjustment.building_id = v_building.id
              and adjustment.resident_id = r.id
              and adjustment.effective_month = v_month_start
              and adjustment.kind in ('waiver', 'discount', 'prior_balance')
          ), 0)
          > 0
        )
    ) then
      continue;
    end if;

    -- Gate on the dedupe key itself: target_scope can be NULL on some rows, so ON CONFLICT alone is not enough.
    insert into public.notifications (
      building_id, target_user_id, target_resident_id, kind, dedupe_key,
      title, body, severity, action_path, created_by
    )
    select
      v_building.id, null, null, 'collection_due', v_dedupe_key,
      'وقت تذكيرات المتأخرات',
      format('عدّى ميعاد اشتراك %s، وفيه شقق ممكن تكون لسه ما دفعتش. افتح التذكيرات وراجع القايمة قبل ما تبعت.', v_label),
      'warning', '#arrears-reminders', null
    where not exists (
      select 1 from public.notifications n
      where n.building_id = v_building.id
        and n.dedupe_key = v_dedupe_key
    )
    on conflict (building_id, target_scope, dedupe_key) do nothing;
    get diagnostics v_rows = row_count;
    v_inserted := v_inserted + v_rows;
  end loop;

  return v_inserted;
end;
$function$;
$nudge$;

  revoke all on function private.queue_arrears_reminder_nudges() from public, anon, authenticated, service_role;
end;
$install$;
