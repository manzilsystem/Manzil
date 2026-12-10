-- backup_stale كان بيكتب صف جديد كل يوم النسخة واقفة (الـdedupe_key فيه التاريخ)، ويفضل
-- مفتوح بعد ما النسخة ترجع تشتغل. النتيجة: مركز إشعارات بيقول «متأخر» وهو خلص،
-- وضوضاء صف كل يوم.
--
-- القاعدة الجديدة: إشعار واحد لكل عمارة، بيفضل مفتوح وبيتحدّث نصه بالعمر الحقيقي،
-- وبيتقفل لوحده أول ما تنجح نسخة (trigger على backup_catalog)، ويرجع يتفتح تاني لو
-- اتأخرت من جديد — بنفس الصف، مش صف جديد.
--
-- ROLLBACK: drop trigger if exists backup_catalog_close_stale_notifications on public.backup_catalog;
--           drop function if exists private.on_backup_catalog_insert();
--           drop function if exists private.close_backup_stale_notifications();
--           وإعادة تعريف notify_backup_stale_if_needed بالنسخة السابقة (20261209160000).

-- نسخة نجحت: الإشعار المفتوح بيتقفل. الصف بيفضل موجود (تاريخ) لكن مش في الشارة.
create or replace function private.close_backup_stale_notifications()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
    v_closed integer;
begin
    update public.notifications
       set read_at = now()
     where kind = 'backup_stale'
       and read_at is null;
    get diagnostics v_closed = row_count;
    return v_closed;
end;
$function$;

revoke all on function private.close_backup_stale_notifications() from public, anon, authenticated;

create or replace function public.notify_backup_stale_if_needed(p_max_hours integer default 30)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
    v_last timestamptz;
    v_hours integer;
    v_affected integer;
    v_body text;
begin
    if auth.uid() is not null or p_max_hours is null or p_max_hours < 1 then
        p_max_hours := 30;
    end if;

    select max(created_at) into v_last from public.backup_catalog;
    if v_last is not null and v_last > now() - make_interval(hours => p_max_hours) then
        -- نسخة حديثة: مفيش تأخير، وأي إشعار مفتوح بيتقفل.
        perform private.close_backup_stale_notifications();
        return 0;
    end if;

    if v_last is null then
        v_body := 'لا توجد أي نسخة احتياطية مسجلة على الخادم. افتح الإعدادات ثم النسخ الاحتياطي واضغط «إنشاء نسخة احتياطية الآن».';
    else
        v_hours := floor(extract(epoch from (now() - v_last)) / 3600);
        v_body := 'آخر نسخة ناجحة قبل ' || v_hours || ' ساعة. افتح الإعدادات ثم النسخ الاحتياطي واضغط «إنشاء نسخة احتياطية الآن».';
    end if;

    insert into public.notifications
        (building_id, target_user_id, kind, dedupe_key, title, body, severity, action_path)
    select b.id, b.primary_manager_id, 'backup_stale',
           'backup_stale:open',
           'النسخ الاحتياطي متأخر',
           v_body,
           'danger', '#settings-backup'
    from public.buildings b
    where auth.uid() is null or private.is_building_manager(b.id)
    on conflict (building_id, target_scope, dedupe_key) do update
        set body = excluded.body,
            title = excluded.title,
            read_at = null,
            -- إشعار كان مقفول ورجع: عمره يبدأ من دلوقتي، والمفتوح بيفضل بعمره.
            created_at = case when public.notifications.read_at is not null then now() else public.notifications.created_at end;
    get diagnostics v_affected = row_count;
    return v_affected;
end;
$function$;

revoke all on function public.notify_backup_stale_if_needed(integer) from public, anon;
grant execute on function public.notify_backup_stale_if_needed(integer) to authenticated, service_role;

-- دالة الـtrigger لازم ترجع trigger (مش integer) — دي غلطة كانت بتفشل في الهجرة نفسها.
create or replace function private.on_backup_catalog_insert()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
begin
    perform private.close_backup_stale_notifications();
    return new;
end;
$function$;

revoke all on function private.on_backup_catalog_insert() from public, anon, authenticated;

drop trigger if exists backup_catalog_close_stale_notifications on public.backup_catalog;
create trigger backup_catalog_close_stale_notifications
after insert on public.backup_catalog
for each row execute function private.on_backup_catalog_insert();
