-- إشعار «دخول من جهاز جديد» بيودّي على قسم «الأجهزة».
--
-- المشكلة: الدالة كانت بتكتب الإشعار من غير action_path، والإشعار اللي مالوش مسار
-- إشعار «للعلم بس» — والمستخدم مش عارف يروح فين يشوف الجهاز أو يطرده، وده بالظبط
-- سبب وجود التنبيه. وكمان ده بيكسر invariant work_notifications_without_path
-- (كل إشعار شغل لازم يكون معاه مسار) فيبقى فحص ما بعد الدمج أحمر على main.
--
-- الإصلاح: الدالة بتكتب '#settings-devices'، والصف الموجود بيتصلّح بتحديث مش حذف
-- (الإشعار وصل لصاحبه فعلًا؛ بنضيف المسار بس).
--
-- الرجوع: إعادة تعريف الدالة من 20261217020000_login_devices.sql، و
--   update public.notifications set action_path = null where kind = 'login_new_device' and action_path = '#settings-devices';

create or replace function public.login_device_touch(
    p_user_id uuid,
    p_fingerprint text,
    p_ua_family text default null,
    p_platform text default null,
    p_ip_prefix text default null
)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
    v_row public.login_devices%rowtype;
    v_known integer;
    v_building uuid;
    v_body text;
    v_kind constant text := 'login_new_device';
begin
    if p_user_id is null
       or p_fingerprint is null
       or char_length(btrim(p_fingerprint)) < 8
       or char_length(p_fingerprint) > 128 then
        return 'invalid';
    end if;

    -- تنظيف كسول: بصمات المتصفحات اللي بتخفي نفسها بتتراكم، وبنشيل اللي بقاله ١٨٠ يوم.
    delete from public.login_devices
     where user_id = p_user_id
       and last_seen_at < now() - interval '180 days';

    select count(*) into v_known from public.login_devices where user_id = p_user_id;

    select * into v_row
      from public.login_devices
     where user_id = p_user_id and fingerprint = p_fingerprint
       for update;

    if v_row.user_id is null then
        insert into public.login_devices (user_id, fingerprint, ua_family, platform, ip_prefix)
        values (p_user_id, p_fingerprint, nullif(btrim(p_ua_family), ''), nullif(btrim(p_platform), ''), nullif(btrim(p_ip_prefix), ''));
        return case when v_known = 0 then 'first_device' else 'candidate' end;
    end if;

    update public.login_devices
       set last_seen_at = now(),
           login_count = login_count + 1,
           ua_family = coalesce(nullif(btrim(p_ua_family), ''), ua_family),
           platform = coalesce(nullif(btrim(p_platform), ''), platform),
           ip_prefix = coalesce(nullif(btrim(p_ip_prefix), ''), ip_prefix)
     where user_id = p_user_id and fingerprint = p_fingerprint
     returning * into v_row;

    -- أول جهاز في الحساب ما بيتبعتش عنه إشعار أبدًا: مفيش «جديد» من غير جهاز معروف قبله.
    if v_known <= 1 then return 'known'; end if;

    -- سقف: إشعار واحد كل ٢٤ ساعة، على مستوى الحساب مش الجهاز.
    if exists (
        select 1
          from public.notifications n
         where n.target_user_id = p_user_id
           and n.kind = v_kind
           and n.created_at > now() - interval '24 hours'
    ) then
        return 'known';
    end if;

    -- جهاز بيخفي بصمته بيطلع بصمة جديدة كل دخول؛ دخولين متتاليين بنفس البصمة قبل أي إشعار.
    if v_row.login_count < 2 then return 'candidate'; end if;

    -- مكان الإشعار: عضوية المبنى الأول، وبعدها شقة. لو مفيش، building_id يفضل null
    -- والإشعار بيتبعت بوش بس (شاشة الإشعارات عند المالك بتفلتر بالمبنى).
    select bm.building_id into v_building
      from public.building_members bm
     where bm.user_id = p_user_id
     order by bm.building_id
     limit 1;
    if v_building is null then
        select r.building_id into v_building
          from public.residents r
         where r.user_id = p_user_id
         order by r.id
         limit 1;
    end if;

    -- notifications.building_id مش nullable، فحساب مش مرتبط بأي مبنى بيوصله بوش بس
    -- (push_subscriptions مربوطة بالحساب مش بالمبنى).
    if v_building is null then
        update public.login_devices
           set notified_at = now()
         where user_id = p_user_id and fingerprint = p_fingerprint;
        return 'no_building';
    end if;

    v_body := 'حسابك دخل من جهاز جديد'
        || coalesce(' (' || nullif(v_row.platform, '') || ')', '')
        || '. لو ده مش انت، غيّر الـPIN واطلع من الأجهزة التانية.';

    -- action_path إلزامي: إشعار «دخل جهاز جديد» لازم يودّي على قسم «الأجهزة» عشان
    -- صاحب الحساب يشوف الجهاز ويطرده لو مش عارفه. إشعار من غير مسار = إشعار «للعلم بس»،
    -- وهو اللي بيكسر invariant work_notifications_without_path على الإنتاج.
    insert into public.notifications
        (building_id, target_user_id, target_resident_id, kind, dedupe_key, title, body, severity, action_path)
    values
        (v_building, p_user_id, null, v_kind,
         'login_new_device:' || p_user_id::text || ':' || to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
         'دخول من جهاز جديد', v_body, 'warning', '#settings-devices')
    on conflict do nothing;

    update public.login_devices
       set notified_at = now()
     where user_id = p_user_id and fingerprint = p_fingerprint;

    return 'notified';
end;
$function$;


revoke all on function public.login_device_touch(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.login_device_touch(uuid, text, text, text, text) to service_role;

-- إصلاح الصفوف اللي اتكتبت قبل كده (تحديث، مش حذف).
--
-- التريجر protect_notification_fields بيمنع تغيير محتوى أي إشعار لغير مدير المبنى،
-- وده صح: الإشعارات مش قابلة للتعديل من حد. الإصلاح ده عملية نظام (ترحيل) مش تعديل
-- مستخدم، فبنوقف التريجر في نفس الترانزاكشن ونرجّعه فورًا. التريجر مش بيتشالش من
-- الجدول: disable/enable في ترانزاكشن واحد، ولو أي خطوة فشلت الترانزاكشن بيرجع كله.
alter table public.notifications disable trigger protect_notification_fields;

update public.notifications
   set action_path = '#settings-devices'
 where kind = 'login_new_device'
   and (action_path is null or btrim(action_path) = '');

alter table public.notifications enable trigger protect_notification_fields;
