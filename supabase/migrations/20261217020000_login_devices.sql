-- تنبيه «دخول من جهاز جديد».
--
-- الهدف: لو حد دخل بحساب المالك من جهاز ما دخلش منه قبل كده، صاحب الحساب يعرف. الإشعار
-- بيروح لصاحب الحساب نفسه بس (target_user_id)، مش لمدير المبنى.
--
-- كل الحمايات هنا في قاعدة البيانات، مش في الدالة: عشان أي مسار دخول جديد مستقبلًا ما
-- يقدرش يتخطاها. الدالة بتترجع نص بيوصف الحالة، ومابتـthrowش أبدًا على مدخلات غلط.
--
--   first_device → أول جهاز في الحساب، مفيش إشعار (مفيش حاجة نقارن بيها)
--   candidate    → بصمة جديدة أول مرة، مستنية دخول تاني قبل أي إشعار
--   known        → جهاز معروف، أو اتـنبّه عليه خلال ٢٤ ساعة، أو لسه ما استوفاش الشرط
--   notified     → اتسجل الإشعار
--   invalid      → مدخلات ناقصة
--
-- الرجوع: drop function public.login_device_touch(uuid,text,text,text,text);
--         drop table public.login_devices;
--         وإرجاع قيد notifications_kind_check للأنواع الستة القديمة (السطر في آخر الملف).

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
    check (kind in ('payment', 'expense', 'collection_due', 'backup_stale', 'announcement', 'review_needed', 'login_new_device'));

-- جهاز = بصمة (sha256 من user agent مطبَّع + المنصة + لغة المتصفح). مفيش IP كامل،
-- بادئة /24 بس كإشارة ضعيفة، ومفيش أي بيانات زيادة.
create table if not exists public.login_devices (
    user_id uuid not null references auth.users(id) on delete cascade,
    fingerprint text not null check (char_length(fingerprint) between 8 and 128),
    ua_family text,
    platform text,
    ip_prefix text,
    first_seen_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now(),
    login_count integer not null default 1 check (login_count > 0),
    notified_at timestamptz,
    primary key (user_id, fingerprint)
);

alter table public.login_devices enable row level security;
revoke all on public.login_devices from public, anon;
grant select on public.login_devices to authenticated;

drop policy if exists login_devices_select_own on public.login_devices;
create policy login_devices_select_own on public.login_devices
    for select to authenticated
    using (user_id = auth.uid());

-- تنبيه أمني مش قابل للكتم: مفتاح الإشعارات في الإعدادات بيتحكم في إشعارات المبنى
-- التشغيلية، مش في إن صاحب الحساب يعرف إن حد دخل من جهاز جديد. لو سيبنا التريجر
-- يقدر يبلع الصف، أي جلسة مسروقة تقدر تقفل التنبيه من الإعدادات وتسكت صاحب الحساب.
create or replace function private.notifications_respect_preferences()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $preferences$
begin
    if new.kind = 'login_new_device' then
        return new;
    end if;
    if not private.notification_enabled(new.building_id, new.kind) then
        return null;
    end if;
    return new;
end;
$preferences$;

revoke all on function private.notifications_respect_preferences() from public, anon;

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

    insert into public.notifications
        (building_id, target_user_id, target_resident_id, kind, dedupe_key, title, body, severity)
    values
        (v_building, p_user_id, null, v_kind,
         'login_new_device:' || p_user_id::text || ':' || to_char(now() at time zone 'Africa/Cairo', 'YYYY-MM-DD'),
         'دخول من جهاز جديد', v_body, 'warning')
    on conflict do nothing;

    update public.login_devices
       set notified_at = now()
     where user_id = p_user_id and fingerprint = p_fingerprint;

    return 'notified';
end;
$function$;

revoke all on function public.login_device_touch(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.login_device_touch(uuid, text, text, text, text) to service_role;

-- الرجوع (لو احتاجنا نلغي الميزة):
--   drop function if exists public.login_device_touch(uuid, text, text, text, text);
--   drop table if exists public.login_devices;
--   delete from public.notifications where kind = 'login_new_device';
--   alter table public.notifications drop constraint if exists notifications_kind_check;
--   alter table public.notifications add constraint notifications_kind_check
--       check (kind in ('payment', 'expense', 'collection_due', 'backup_stale', 'announcement', 'review_needed'));
