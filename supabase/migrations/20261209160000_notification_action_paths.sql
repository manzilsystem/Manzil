-- Every notification must carry an action. Two producers still wrote a null
-- action_path, so tapping their row only marked it read:
--   * backup_stale  -> the settings backup panel, the same place the body tells
--                      the manager to open;
--   * announcement  -> the notifications settings, where a manager controls
--                      system alerts.
-- Additive and replaceable: the row shape and the dedupe keys are unchanged.

create or replace function public.notify_backup_stale_if_needed(p_max_hours integer default 30)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
    v_last timestamptz;
    v_hours integer;
    v_inserted integer;
    v_body text;
begin
    if auth.uid() is not null or p_max_hours is null or p_max_hours < 1 then
        p_max_hours := 30;
    end if;

    select max(created_at) into v_last from public.backup_catalog;
    if v_last is not null and v_last > now() - make_interval(hours => p_max_hours) then
        return 0;
    end if;

    if v_last is null then
        v_body := 'لا توجد أي نسخة احتياطية مسجلة على الخادم. افتح الإعدادات ثم النسخ الاحتياطي واضغط «إنشاء نسخة احتياطية الآن»، وبلّغ مسؤول النظام.';
    else
        v_hours := floor(extract(epoch from (now() - v_last)) / 3600);
        v_body := 'آخر نسخة ناجحة قبل ' || v_hours || ' ساعة. افتح الإعدادات ثم النسخ الاحتياطي واضغط «إنشاء نسخة احتياطية الآن»، وبلّغ مسؤول النظام لو تكرر التأخر.';
    end if;

    insert into public.notifications
        (building_id, target_user_id, kind, dedupe_key, title, body, severity, action_path)
    select b.id, b.primary_manager_id, 'backup_stale',
           'backup_stale:' || to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
           'النسخ الاحتياطي متأخر',
           v_body,
           'danger', '#settings-backup'
    from public.buildings b
    where auth.uid() is null or private.is_building_manager(b.id)
    on conflict do nothing;
    get diagnostics v_inserted = row_count;
    return v_inserted;
end;
$function$;

revoke all on function public.notify_backup_stale_if_needed(integer) from public, anon;
grant execute on function public.notify_backup_stale_if_needed(integer) to authenticated, service_role;

create or replace function public.notify_client_error_spike(p_count integer, p_threshold integer)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
    v_inserted integer;
begin
    if p_count is null or p_threshold is null or p_count <= p_threshold then
        return 0;
    end if;
    insert into public.notifications
        (building_id, target_user_id, kind, dedupe_key, title, body, severity, action_path)
    select b.id, b.primary_manager_id, 'announcement',
           'client_errors:' || to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
           'ارتفاع في أخطاء التطبيق',
           'سُجّل ' || p_count || ' خطأ في آخر 24 ساعة. لو لاحظت مشكلة في التطبيق بلّغ الدعم.',
           'warning', '#settings-notifications'
    from public.buildings b
    on conflict do nothing;
    get diagnostics v_inserted = row_count;
    return v_inserted;
end;
$function$;

revoke all on function public.notify_client_error_spike(integer, integer) from public, anon, authenticated;
grant execute on function public.notify_client_error_spike(integer, integer) to service_role;
