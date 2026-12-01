-- Threshold 30h, the same as the freshness guard and the settings screen: GitHub scheduling delays of 5-9h happen, and a false alarm teaches managers to ignore the real one.
-- backup_stale notifications. The kind existed in the notifications check
-- constraint but nothing wrote it. This function writes it when the newest
-- registered backup is older than p_max_hours (or there is none).
--
-- Two callers:
--   * the daily Supabase job (monitor-client-errors, service role): every building;
--   * the app, when a manager signs in: only buildings that manager runs.
-- It decides staleness from backup_catalog itself. A signed-in caller cannot change the
-- threshold (it is fixed at 30h for them), so nobody can invent an alert or use up the
-- day's dedupe slot with a made-up value.
-- One notification per building per Cairo day (the dedupe key keeps repeats out).
-- No change to backup retention.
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
    -- Only the service role (no signed-in user) may choose the threshold. A signed-in
    -- manager always gets 30h, so they cannot raise a false alarm with a small value.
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
           'danger', null
    from public.buildings b
    where auth.uid() is null or private.is_building_manager(b.id)
    on conflict do nothing;
    get diagnostics v_inserted = row_count;
    return v_inserted;
end;
$function$;

revoke all on function public.notify_backup_stale_if_needed(integer) from public, anon;
grant execute on function public.notify_backup_stale_if_needed(integer) to authenticated, service_role;
