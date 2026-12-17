-- قسم «الأجهزة» في الإعدادات: كل جهاز داخل على الحساب، وآخر نشاط، وإخراج جهاز واحد.
--
-- المصدر الوحيد للحقيقة هو auth.sessions: كل تسجيل دخول بيعمل صف جلسة،
-- وrefreshed_at بيتحدث مع كل تجديد للرمز، فهو «آخر نشاط» الحقيقي من غير أي تتبع زيادة.
--
-- الجهاز = بصمة من الـuser-agent (نسخة SQL من نفس التطبيع اللي في
-- supabase/functions/_shared/login-devices.ts: حروف صغيرة، أرقام الإصدارات محذوفة،
-- مسافات مضغوطة). تحديث المتصفح ما يخليش نفس الجهاز يبقى جهاز جديد.
--
-- مفيش IP ومفيش موقع ومفيش أي حقل زيادة: اللي بيتبعت للواجهة هو بصمة الجهاز
-- والـuser-agent بتاع جلسات صاحب الحساب نفسه، وRLS/الدوال بتقصر كل ده على auth.uid().
--
-- الإخراج (revoke_login_device) بيمسح صفوف الجلسة، وauth.refresh_tokens بيمسح معاها
-- بـON DELETE CASCADE، فالجهاز ما يقدرش يجدّد الرمز تاني. رمز الوصول اللي معاه
-- بيفضل صالح لحد ما ينتهي (ساعة على الأكثر)، وده نفس سلوك signOut في GoTrue.
--
-- الرجوع: drop function if exists public.revoke_login_device(text);
--         drop function if exists public.my_login_devices();
--         drop function if exists private.current_session_id();
--         drop function if exists private.login_device_key(text);

-- ---------------------------------------------------------------------------
-- أدوات مساعدة
-- ---------------------------------------------------------------------------

-- معرّف الجلسة الحالية من الـJWT. بيتحقق من الشكل الأول عشان قيمة غريبة
-- ما تكسرش الاستعلام كله بخطأ cast.
create or replace function private.current_session_id()
returns uuid
language sql
stable
set search_path = pg_catalog, public
as $current_session$
    select case
        when (auth.jwt() ->> 'session_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then (auth.jwt() ->> 'session_id')::uuid
        else null
    end;
$current_session$;

revoke all on function private.current_session_id() from public, anon, authenticated;

-- بصمة الجهاز من الـuser-agent. نفس التطبيع في الطرفين، فالسجل هنا والتنبيه في
-- login_devices بيتكلموا عن نفس الجهاز.
create or replace function private.login_device_key(p_user_agent text)
returns text
language sql
immutable
set search_path = pg_catalog, public
as $device_key$
    select encode(
        extensions.digest(
            coalesce(
                nullif(
                    btrim(
                        regexp_replace(
                            regexp_replace(lower(coalesce(p_user_agent, '')), '[0-9]+([._][0-9]+)*', '', 'g'),
                            '[^a-z/;,.()\- ]+', ' ', 'g'
                        )
                    ),
                    ''
                ),
                'unknown'
            ),
            'sha256'
        ),
        'hex'
    );
$device_key$;

revoke all on function private.login_device_key(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- قراءة الأجهزة
-- ---------------------------------------------------------------------------

create or replace function public.my_login_devices()
returns table (
    device_key text,
    user_agent text,
    session_count integer,
    first_seen_at timestamptz,
    last_active_at timestamptz,
    is_current boolean
)
language plpgsql
stable
security definer
set search_path = pg_catalog, public
as $my_login_devices$
declare
    v_user uuid := auth.uid();
    v_current uuid := private.current_session_id();
begin
    if v_user is null then
        return;
    end if;

    return query
    with mine as (
        select s.id,
               s.user_agent,
               s.created_at,
               coalesce(s.refreshed_at, s.updated_at, s.created_at) as last_active,
               private.login_device_key(s.user_agent) as device_key
          from auth.sessions s
         where s.user_id = v_user
           -- جلسة خلصت مدتها مش «داخلة» على الحساب.
           and (s.not_after is null or s.not_after > now())
    )
    select m.device_key,
           (array_agg(m.user_agent order by m.last_active desc))[1] as user_agent,
           count(*)::integer as session_count,
           min(m.created_at) as first_seen_at,
           max(m.last_active) as last_active_at,
           bool_or(v_current is not null and m.id = v_current) as is_current
      from mine m
     group by m.device_key
     order by bool_or(v_current is not null and m.id = v_current) desc,
              max(m.last_active) desc;
end;
$my_login_devices$;

revoke all on function public.my_login_devices() from public, anon;
grant execute on function public.my_login_devices() to authenticated;

-- ---------------------------------------------------------------------------
-- إخراج جهاز
-- ---------------------------------------------------------------------------

create or replace function public.revoke_login_device(p_device_key text)
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public
as $revoke_login_device$
declare
    v_user uuid := auth.uid();
    v_current uuid := private.current_session_id();
    v_count integer := 0;
begin
    if v_user is null then
        raise exception 'not_authenticated' using errcode = '28000';
    end if;
    -- مفتاح غلط أو ناقص = صفر، مش استثناء: الواجهة تعرض «الجهاز مش موجود» بدل خطأ 500.
    if p_device_key is null or p_device_key !~ '^[0-9a-f]{64}$' then
        return 0;
    end if;

    with gone as (
        delete from auth.sessions s
         where s.user_id = v_user
           and private.login_device_key(s.user_agent) = p_device_key
           -- الجهاز اللي انت شغال منه ما بيتشالش من هنا: لو اتمسح، الجلسة الحالية
           -- بتفضل شغالة بالرمز اللي معاها وتفشل في التجديد بعد ساعة، وده إخراج
           -- صامت لصاحب الحساب من غير ما يقصد.
           and (v_current is null or s.id <> v_current)
        returning 1
    )
    select count(*)::integer into v_count from gone;

    return v_count;
end;
$revoke_login_device$;

revoke all on function public.revoke_login_device(text) from public, anon;
grant execute on function public.revoke_login_device(text) to authenticated;

-- الرجوع الكامل:
--   drop function if exists public.revoke_login_device(text);
--   drop function if exists public.my_login_devices();
--   drop function if exists private.current_session_id();
--   drop function if exists private.login_device_key(text);
