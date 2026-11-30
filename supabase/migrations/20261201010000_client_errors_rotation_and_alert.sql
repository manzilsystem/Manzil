-- Audit M1/M2. Additive and replaceable: no data is dropped except old client_errors rows,
-- which are a rolling log by design.
-- M2: client_errors rotates instead of rejecting when full, and a flood from one
-- source cannot push real errors out (inserts past 120 per minute are skipped silently).
create index if not exists client_errors_created_at_idx on public.client_errors (created_at);

create or replace function private.cap_client_errors()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    if (select count(*) from public.client_errors where created_at > now() - interval '1 minute') >= 120 then
        return null;
    end if;
    if (select count(*) from public.client_errors) >= 5000 then
        delete from public.client_errors
        where id in (select id from public.client_errors order by created_at asc limit 500);
    end if;
    return new;
end;
$$;

revoke all on function private.cap_client_errors() from public, anon, authenticated;

-- M1: the daily check can now tell each building's primary manager. One
-- notification per building per day (the dedupe index keeps repeats out).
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
           'warning', null
    from public.buildings b
    on conflict do nothing;
    get diagnostics v_inserted = row_count;
    return v_inserted;
end;
$function$;

revoke all on function public.notify_client_error_spike(integer, integer) from public, anon, authenticated;
grant execute on function public.notify_client_error_spike(integer, integer) to service_role;
