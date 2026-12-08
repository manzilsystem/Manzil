-- قفل حساب المدير بعد محاولات كلمة مرور فاشلة + تنظيف منح anon المتبقية.
--
-- الخلفية (مراجعة أمنية 8 ديسمبر 2026):
--   كلمة مرور المدير مكنش عليها قفل على مستوى الحساب. سوبابيز بتحمي بـ rate limit
--   على مستوى الـ IP بس (اتأكدنا حيًّا على الإنتاج: 36 محاولة غلط عدّت وبعدها 429)،
--   فأي حد بيعرف إيميل المدير يقدر يجرب كلمات مرور من IPs متغيرة بلا حد. PIN المالك
--   عليه قفل (owner_login_rate_limit) وكلمة مرور المدير لأ — والفرق ده مش مقصود.
--
--   الهوك الرسمي بتاع سوبابيز (password verification attempt hook) كان الحل الأنضف،
--   لكنه متاح على خطة Pro بس (اتأكدنا: 402). فالطريقة المجانية هي نفس طريقة المالك:
--   التحقق من كلمة المرور يتم في دالة edge (manager-login) قبل أي نداء لـ Auth،
--   وكلمة مرور Auth بتتحول لمشتقة سرية HMAC(pepper, user_id:version) — يعني اللي
--   بيضرب /auth/v1/token مباشرة مش هيلاقي حاجة يجربها بعد أول دخول ناجح.
--
--   الملف ده بيجهّز الأرضية للدالة: جدول المحاولات، دالة الحد، وعمود الإيميل اللي
--   الدالة بتلاقي بيه الحساب.
--
-- ROLLBACK:
--   drop function if exists public.manager_login_rate_limit(text, text);
--   drop table if exists private.manager_login_attempts;
--   drop table if exists private.client_error_sources;
--   drop index if exists public.profiles_email_lookup_idx;
--   alter table public.profiles drop column if exists email;
--   -- رجوع cap_client_errors للنسخة السابقة: migration 20261201010000
--   grant all on public.platform_admins to anon;   -- لو عايز ترجّع المنح زي ما كانت

-- 1) إيميل الحساب في profiles. الدالة محتاجة تلاقي المستخدم بالإيميل من غير ما تلف
--    على auth.users، وده أسرع وأرخص. الباك-فيل من auth.users مرة واحدة.
alter table public.profiles add column if not exists email text;

update public.profiles p
set email = u.email
from auth.users u
where u.id = p.id
  and u.email is not null
  and (p.email is null or p.email is distinct from u.email);

create index if not exists profiles_email_lookup_idx on public.profiles (lower(email));

-- المستخدمين الجدد: الإيميل يتنسخ مع البروفايل من أول لحظة.
-- مهم: النسخة دي مبنية على آخر تعريف موجود على الإنتاج فعلًا (migration
-- 20261130000000_manager_self_registration_activation): كل حساب جديد بيتولد
-- status = 'frozen' لحد ما يتفعّل، والتليفون بييجي من الميتاداتا الأول. لو
-- استبدلناها بنسخة مبسطة بدون 'frozen'، أي حساب جديد هيتولد بلا حالة مقفولة
-- وده هيكسر بوابة التفعيل كلها. الفرق الوحيد عن الأصل هو عمود email.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name, phone, email, status)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    coalesce(nullif(new.raw_user_meta_data->>'phone', ''), new.phone),
    new.email,
    'frozen'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

-- 2) جدول محاولات دخول المدير. المفتاح hash للإيميل (مش الإيميل نفسه)، وبيتحسب
--    بـ HMAC بمفتاح الخدمة جوه الدالة، فحتى الأرقام غير المسجلة بتتحسب زي عند المالك.
create table if not exists private.manager_login_attempts (
  key_hash text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null default now(),
  failed_attempts integer not null default 0,
  locked_until timestamptz,
  updated_at timestamptz not null default now()
);

alter table private.manager_login_attempts enable row level security;
revoke all on private.manager_login_attempts from public, anon, authenticated;

-- 3) نفس منطق owner_login_rate_limit بالحرف: 5 محاولات مسموحة في نافذة 15 دقيقة،
--    والسادسة بتقفل 15 دقيقة. الـ action بيتفصل عن الـ attempt عشان عطل شبكة
--    أو خطأ سيرفر مياكلش محاولة من محاولات المستخدم.
create or replace function public.manager_login_rate_limit(
    p_key text,
    p_action text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, private, public
as $function$
declare
    v_now timestamptz := clock_timestamp();
    v_window_started_at timestamptz;
    v_failed_attempts integer;
    v_locked_until timestamptz;
    v_retry_after integer;
begin
    if p_key is null or p_key !~ '^[0-9a-f]{64}$'
       or p_action is null or p_action not in ('attempt', 'release', 'success') then
        raise exception 'invalid_manager_login_rate_limit_request'
            using errcode = '22023';
    end if;

    if p_action = 'success' then
        delete from private.manager_login_attempts where key_hash = p_key;
        return jsonb_build_object('allowed', true, 'reset', true);
    end if;

    if p_action = 'release' then
        update private.manager_login_attempts
        set failed_attempts = greatest(0, failed_attempts - 1),
            locked_until = case when failed_attempts <= 6 then null else locked_until end,
            updated_at = v_now
        where key_hash = p_key;
        return jsonb_build_object('allowed', true, 'released', true);
    end if;

    insert into private.manager_login_attempts (key_hash, window_started_at, failed_attempts, updated_at)
    values (p_key, v_now, 0, v_now)
    on conflict (key_hash) do nothing;

    select window_started_at, failed_attempts, locked_until
    into v_window_started_at, v_failed_attempts, v_locked_until
    from private.manager_login_attempts
    where key_hash = p_key
    for update;

    if v_locked_until is not null and v_locked_until > v_now then
        v_retry_after := greatest(1, ceil(extract(epoch from (v_locked_until - v_now)))::integer);
        return jsonb_build_object('allowed', false, 'retry_after_seconds', v_retry_after);
    end if;

    if v_window_started_at <= v_now - interval '15 minutes' then
        v_window_started_at := v_now;
        v_failed_attempts := 0;
        v_locked_until := null;
    end if;

    if v_failed_attempts >= 5 then
        v_locked_until := v_now + interval '15 minutes';
        update private.manager_login_attempts
        set locked_until = v_locked_until,
            updated_at = v_now
        where key_hash = p_key;
        return jsonb_build_object('allowed', false, 'retry_after_seconds', 900);
    end if;

    v_failed_attempts := v_failed_attempts + 1;
    update private.manager_login_attempts
    set window_started_at = v_window_started_at,
        failed_attempts = v_failed_attempts,
        locked_until = null,
        updated_at = v_now
    where key_hash = p_key;

    return jsonb_build_object(
        'allowed', true,
        'attempts_remaining', greatest(0, 5 - v_failed_attempts)
    );
end;
$function$;

revoke all on function public.manager_login_rate_limit(text, text) from public, anon, authenticated;

-- 4) منح anon اللي ملهاش لازمة. RLS بيمنعها أصلاً (مفيش policy للـ anon)، لكن
--    المنح نفسها سطح زيادة: أي policy مستقبلية بالغلط تفتحها فورًا.
revoke all on public.platform_admins from anon;
revoke all on public.notifications from anon;

-- 5) حد إضافي لكل مصدر على client_errors من غير تخزين IP خام: بنخزّن hash قصير
--    العمر (ساعة) في جدول خاص وبنمسحه مع كل إدخال. الحد العام القديم زي ما هو.
create table if not exists private.client_error_sources (
  source_hash text primary key,
  window_started_at timestamptz not null default now(),
  hits integer not null default 0
);

alter table private.client_error_sources enable row level security;
revoke all on private.client_error_sources from public, anon, authenticated;

create or replace function private.cap_client_errors()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, private, public
as $$
declare
  v_source text;
  v_hash text;
  v_window timestamptz;
  v_hits integer;
begin
  -- PostgREST بيمرّر هيدرات الطلب في request.headers؛ أي حاجة تانية = مصدر مجهول.
  begin
    v_source := split_part(coalesce((current_setting('request.headers', true))::jsonb ->> 'x-forwarded-for', ''), ',', 1);
  exception when others then
    v_source := '';
  end;
  v_hash := md5(coalesce(nullif(btrim(v_source), ''), 'unknown'));

  insert into private.client_error_sources (source_hash, window_started_at, hits)
  values (v_hash, now(), 0)
  on conflict (source_hash) do nothing;

  select window_started_at, hits into v_window, v_hits
  from private.client_error_sources
  where source_hash = v_hash
  for update;

  if v_window <= now() - interval '1 minute' then
    v_window := now();
    v_hits := 0;
  end if;

  -- 20 بلاغ في الدقيقة من نفس المصدر كفاية جدًا لتطبيق فيه مدير واحد لكل مبنى.
  if v_hits >= 20 then
    return null;
  end if;

  update private.client_error_sources
  set window_started_at = v_window, hits = v_hits + 1
  where source_hash = v_hash;

  delete from private.client_error_sources where window_started_at < now() - interval '1 hour';

  -- الحدود القديمة زي ما هي: سقف عام 120 في الدقيقة و 5000 صف.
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
