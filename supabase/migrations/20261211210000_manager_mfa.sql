-- عامل تحقق ثانٍ (TOTP) لحساب المدير — 11 ديسمبر 2026
--
-- ليه في القاعدة مش في الشاشة: كلمة المرور بتتحقق في دالة manager-login، والتوكن
-- اللي بيرجع منها بيبقى جلسة عادية. لو الحماية كانت خطوة في الشاشة بس، أي حد معاه
-- كلمة المرور ينادي الـAPI مباشرة ويكتب فلوس. فالحارس هنا: أي كتابة على الفلوس أو
-- السكان أو الأعضاء من جلسة مفعّل عليها العامل ومش متحققة تترفض.
--
-- المكوّنات:
--   private.manager_mfa             سر TOTP لكل حساب (مقروء للدوال بس)
--   private.manager_mfa_backup_codes ١٠ رموز احتياطية، متخزنة هاش، بتتحرق بعد الاستخدام
--   private.manager_mfa_sessions    الجلسات اللي عدّت التحقق (مفتاحها session_id من الـJWT)
--   private.manager_mfa_attempts    عدّاد المحاولات الغلط (٥ ← قفل ١٥ دقيقة)
--
-- ROLLBACK: drop trigger ... على الجداول المحمية، ثم
--   drop function public.manager_mfa_status() ... إلخ، ثم الجداول في private.

create extension if not exists pgcrypto with schema extensions;

-- عمود profiles.is_super_admin موجود على الإنتاج وstaging، لكن مفيش migration في
-- الريبو بيعمله (اتضاف بره الهجرات). أي قاعدة جديدة بتتبني من الملفات كانت بتفشل
-- هنا: (column p.is_super_admin does not exist). السطر ده no-op على القواعد
-- الموجودة، وبينشئ نفس العمود بالظبط (boolean not null default false) على الجديدة.
alter table public.profiles add column if not exists is_super_admin boolean not null default false;

-- ١) الجداول
create table if not exists private.manager_mfa (
    user_id uuid primary key references public.profiles(id) on delete cascade,
    secret text not null,
    confirmed_at timestamptz,
    last_step bigint,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists private.manager_mfa_backup_codes (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles(id) on delete cascade,
    code_hash text not null,
    used_at timestamptz,
    created_at timestamptz not null default now()
);
create index if not exists manager_mfa_backup_codes_user_idx
    on private.manager_mfa_backup_codes(user_id);

create table if not exists private.manager_mfa_sessions (
    session_id text primary key,
    user_id uuid not null references public.profiles(id) on delete cascade,
    verified_at timestamptz not null default now(),
    expires_at timestamptz not null
);
create index if not exists manager_mfa_sessions_user_idx
    on private.manager_mfa_sessions(user_id);

create table if not exists private.manager_mfa_attempts (
    key text primary key,
    attempts integer not null default 0,
    locked_until timestamptz,
    updated_at timestamptz not null default now()
);

revoke all on table private.manager_mfa from public, anon, authenticated;
revoke all on table private.manager_mfa_backup_codes from public, anon, authenticated;
revoke all on table private.manager_mfa_sessions from public, anon, authenticated;
revoke all on table private.manager_mfa_attempts from public, anon, authenticated;

-- ٢) Base32 (RFC 4648، من غير padding) — السر بيتخزن ويتبعت للتطبيق بصيغة base32
create or replace function private.base32_encode(p_input bytea)
returns text
language plpgsql
immutable
set search_path = pg_catalog
as $function$
declare
    v_alpha text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    v_out text := '';
    v_buf bigint := 0;
    v_bits integer := 0;
    i integer;
begin
    for i in 0 .. length(p_input) - 1 loop
        v_buf := (v_buf << 8) | get_byte(p_input, i);
        v_bits := v_bits + 8;
        while v_bits >= 5 loop
            v_bits := v_bits - 5;
            v_out := v_out || substr(v_alpha, ((v_buf >> v_bits) & 31)::integer + 1, 1);
            v_buf := v_buf & ((1::bigint << v_bits) - 1);
        end loop;
    end loop;
    if v_bits > 0 then
        v_out := v_out || substr(v_alpha, ((v_buf << (5 - v_bits)) & 31)::integer + 1, 1);
    end if;
    return v_out;
end;
$function$;

create or replace function private.base32_decode(p_input text)
returns bytea
language plpgsql
immutable
set search_path = pg_catalog
as $function$
declare
    v_alpha text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    v_clean text := upper(regexp_replace(coalesce(p_input, ''), '[^A-Za-z2-7]', '', 'g'));
    v_out bytea := ''::bytea;
    v_buf bigint := 0;
    v_bits integer := 0;
    v_val integer;
    i integer;
begin
    for i in 1 .. length(v_clean) loop
        v_val := position(substr(v_clean, i, 1) in v_alpha) - 1;
        continue when v_val < 0;
        v_buf := (v_buf << 5) | v_val;
        v_bits := v_bits + 5;
        if v_bits >= 8 then
            v_bits := v_bits - 8;
            v_out := v_out || set_byte('\x00'::bytea, 0, ((v_buf >> v_bits) & 255)::integer);
            v_buf := v_buf & ((1::bigint << v_bits) - 1);
        end if;
    end loop;
    return v_out;
end;
$function$;

-- ٣) TOTP: HMAC-SHA1 على عدّاد الثواني/30، نفس خوارزمية تطبيقات المصادقة
create or replace function private.totp_code(p_secret text, p_step bigint)
returns text
language plpgsql
immutable
set search_path = pg_catalog, extensions
as $function$
declare
    v_key bytea := private.base32_decode(p_secret);
    v_hash bytea;
    v_offset integer;
    v_binary bigint;
begin
    v_hash := hmac(decode(lpad(to_hex(p_step), 16, '0'), 'hex'), v_key, 'sha1');
    v_offset := get_byte(v_hash, 19) & 15;
    v_binary := ((get_byte(v_hash, v_offset) & 127)::bigint << 24)
             | (get_byte(v_hash, v_offset + 1)::bigint << 16)
             | (get_byte(v_hash, v_offset + 2)::bigint << 8)
             |  get_byte(v_hash, v_offset + 3)::bigint;
    return lpad((v_binary % 1000000)::text, 6, '0');
end;
$function$;

-- بيرجع رقم الخطوة المطابقة (أو null). نافذة ±1 خطوة = ±30 ثانية لفرق ساعة الجهاز.
create or replace function private.totp_match_step(p_secret text, p_code text, p_now timestamptz default now())
returns bigint
language plpgsql
stable
set search_path = pg_catalog, extensions
as $function$
declare
    v_code text := regexp_replace(coalesce(p_code, ''), '[^0-9]', '', 'g');
    v_step bigint := floor(extract(epoch from p_now) / 30)::bigint;
    i integer;
begin
    if length(v_code) <> 6 then
        return null;
    end if;
    for i in -1 .. 1 loop
        if private.totp_code(p_secret, v_step + i) = v_code then
            return v_step + i;
        end if;
    end loop;
    return null;
end;
$function$;

revoke all on function private.base32_encode(bytea) from public, anon, authenticated;
revoke all on function private.base32_decode(text) from public, anon, authenticated;
revoke all on function private.totp_code(text, bigint) from public, anon, authenticated;
revoke all on function private.totp_match_step(text, text, timestamptz) from public, anon, authenticated;

-- ٤) مساعدات: مين مدير، تسجيل الحدث في السجل الأمني، والحارس
create or replace function private.is_manager_or_admin(p_uid uuid)
returns boolean
language sql
stable
security definer
set search_path = pg_catalog, public
as $function$
    select exists (
        select 1 from public.building_members m
         where m.user_id = p_uid and m.role = 'manager'
    ) or exists (
        select 1 from public.profiles p
         where p.id = p_uid and p.is_super_admin
    );
$function$;

create or replace function private.log_mfa_event(p_uid uuid, p_operation text, p_details jsonb default null)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_headers jsonb;
    v_claims jsonb;
    v_ip text;
    v_ua text;
begin
    begin
        v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
    exception when others then
        v_headers := null;
    end;
    begin
        v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    exception when others then
        v_claims := null;
    end;
    v_ip := coalesce(v_headers ->> 'x-forwarded-for', v_headers ->> 'cf-connecting-ip', v_headers ->> 'x-real-ip');
    if v_ip is not null and position(',' in v_ip) > 0 then
        v_ip := btrim(split_part(v_ip, ',', 1));
    end if;
    v_ua := left(coalesce(v_headers ->> 'user-agent', ''), 300);

    insert into public.security_audit (
        actor_id, actor_role, building_id, table_name, operation, row_id,
        before_row, after_row, client_ip, user_agent, session_id, request_id
    ) values (
        p_uid,
        coalesce(v_claims ->> 'role', current_user),
        null,
        'manager_mfa',
        p_operation,
        p_uid::text,
        null,
        p_details,
        v_ip,
        nullif(v_ua, ''),
        v_claims ->> 'session_id',
        null
    );
end;
$function$;

-- هل الجلسة الحالية عدّت التحقق؟ (service_role والاتصالات المباشرة مش داخلة في الحارس)
create or replace function private.mfa_satisfied()
returns boolean
language plpgsql
stable
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_claims jsonb;
    v_uid uuid;
    v_session text;
begin
    -- مفيش فحص على current_user هنا: الدالة SECURITY DEFINER فبيبقى اسم المالك
    -- (postgres) لكل الطلبات، وده كان بيخلّي الحارس يتخطى أي طلب من التطبيق.
    -- المرجع الوحيد هو الـJWT: مفيش claims = اتصال مباشر (ops/ترحيلات).
    begin
        v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    exception when others then
        v_claims := null;
    end;
    if v_claims is null then
        return true;  -- مش طلب من التطبيق (ops، ترحيلات)
    end if;
    if coalesce(v_claims ->> 'role', '') = 'service_role' then
        return true;
    end if;
    v_uid := nullif(v_claims ->> 'sub', '')::uuid;
    if v_uid is null then
        return true;
    end if;
    if not exists (
        select 1 from private.manager_mfa m
         where m.user_id = v_uid and m.confirmed_at is not null
    ) then
        return true;  -- الحساب مفعّلش العامل، فمفيش اللي يتحقق منه
    end if;
    v_session := nullif(v_claims ->> 'session_id', '');
    if v_session is null then
        return false;
    end if;
    return exists (
        select 1 from private.manager_mfa_sessions s
         where s.session_id = v_session
           and s.user_id = v_uid
           and s.expires_at > now()
    );
end;
$function$;

create or replace function private.require_mfa()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
begin
    if not private.mfa_satisfied() then
        raise exception 'mfa_required'
            using errcode = '28000',
                  hint = 'أكمل التحقق بخطوتين قبل تعديل البيانات.';
    end if;
    if tg_op = 'DELETE' then
        return old;
    end if;
    return new;
end;
$function$;

revoke all on function private.is_manager_or_admin(uuid) from public, anon, authenticated;
revoke all on function private.log_mfa_event(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function private.mfa_satisfied() from public, anon, authenticated;
revoke all on function private.require_mfa() from public, anon, authenticated;

-- ٥) دوال التطبيق
create or replace function public.manager_mfa_status()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_uid uuid := auth.uid();
    v_row private.manager_mfa;
    v_codes integer := 0;
    v_verified boolean := false;
    v_session text;
    v_claims jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '28000';
    end if;
    select * into v_row from private.manager_mfa where user_id = v_uid;
    select count(*) into v_codes
      from private.manager_mfa_backup_codes
     where user_id = v_uid and used_at is null;
    begin
        v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    exception when others then
        v_claims := null;
    end;
    v_session := nullif(v_claims ->> 'session_id', '');
    if v_session is not null then
        select exists (
            select 1 from private.manager_mfa_sessions s
             where s.session_id = v_session and s.user_id = v_uid and s.expires_at > now()
        ) into v_verified;
    end if;
    return jsonb_build_object(
        'enabled', coalesce(v_row.confirmed_at is not null, false),
        'pending', (v_row.user_id is not null and v_row.confirmed_at is null),
        'backup_codes_left', v_codes,
        'session_verified', v_verified,
        'required', coalesce((select p.is_super_admin from public.profiles p where p.id = v_uid), false)
    );
end;
$function$;

create or replace function public.manager_mfa_enroll()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_uid uuid := auth.uid();
    v_secret text;
    v_email text;
    v_label text;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '28000';
    end if;
    if not private.is_manager_or_admin(v_uid) then
        raise exception 'manager_only' using errcode = '42501';
    end if;
    if exists (select 1 from private.manager_mfa where user_id = v_uid and confirmed_at is not null) then
        raise exception 'mfa_already_enabled' using errcode = '22023';
    end if;

    v_secret := private.base32_encode(extensions.gen_random_bytes(20));
    insert into private.manager_mfa (user_id, secret, confirmed_at, last_step, created_at, updated_at)
    values (v_uid, v_secret, null, null, now(), now())
    on conflict (user_id) do update
        set secret = excluded.secret,
            confirmed_at = null,
            last_step = null,
            updated_at = now();

    select nullif(btrim(coalesce(p.email, '')), '') into v_email from public.profiles p where p.id = v_uid;
    v_label := coalesce(v_email, v_uid::text);

    perform private.log_mfa_event(v_uid, 'MFA_ENROLL_STARTED', jsonb_build_object('label', v_label));

    return jsonb_build_object(
        'secret', v_secret,
        'otpauth_url', 'otpauth://totp/' || replace(v_label, ' ', '%20')
            || '?secret=' || v_secret || '&issuer=Manzil&algorithm=SHA1&digits=6&period=30'
    );
end;
$function$;

create or replace function public.manager_mfa_confirm(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_uid uuid := auth.uid();
    v_row private.manager_mfa;
    v_step bigint;
    v_codes text[] := '{}';
    v_code text;
    v_claims jsonb;
    v_session text;
    i integer;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '28000';
    end if;
    select * into v_row from private.manager_mfa where user_id = v_uid;
    if v_row.user_id is null then
        raise exception 'mfa_not_started' using errcode = '22023';
    end if;
    if v_row.confirmed_at is not null then
        raise exception 'mfa_already_enabled' using errcode = '22023';
    end if;

    v_step := private.totp_match_step(v_row.secret, p_code);
    if v_step is null then
        return jsonb_build_object('ok', false, 'reason', 'invalid_code');
    end if;

    update private.manager_mfa
       set confirmed_at = now(), last_step = v_step, updated_at = now()
     where user_id = v_uid;

    delete from private.manager_mfa_backup_codes where user_id = v_uid;
    for i in 1 .. 10 loop
        v_code := private.base32_encode(extensions.gen_random_bytes(6));
        v_code := substr(v_code, 1, 5) || '-' || substr(v_code, 6, 5);
        v_codes := v_codes || v_code;
        insert into private.manager_mfa_backup_codes (user_id, code_hash)
        values (v_uid, encode(extensions.digest(upper(v_code) || ':' || v_uid::text, 'sha256'), 'hex'));
    end loop;

    -- اللي فعّل العامل لسه ماسك رمز صح دلوقتي: جلسته تتسجل متحققة، وإلا كان
    -- هيتقفل على نفسه في نفس الـ30 ثانية.
    begin
        v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    exception when others then
        v_claims := null;
    end;
    v_session := nullif(v_claims ->> 'session_id', '');
    if v_session is not null then
        insert into private.manager_mfa_sessions (session_id, user_id, verified_at, expires_at)
        values (v_session, v_uid, now(), now() + interval '12 hours')
        on conflict (session_id) do update
            set verified_at = now(), expires_at = now() + interval '12 hours', user_id = excluded.user_id;
    end if;

    perform private.log_mfa_event(v_uid, 'MFA_ENABLED', jsonb_build_object('backup_codes', 10));
    return jsonb_build_object('ok', true, 'backup_codes', to_jsonb(v_codes));
end;
$function$;

-- فحص رمز (TOTP أو رمز احتياطي) واستهلاكه. بيرجع 'totp' أو 'backup' أو null.
create or replace function private.mfa_check_code(p_uid uuid, p_code text)
returns text
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_row private.manager_mfa;
    v_step bigint;
    v_code text := upper(btrim(coalesce(p_code, '')));
    v_backup uuid;
begin
    select * into v_row from private.manager_mfa where user_id = p_uid;
    if v_row.user_id is null or v_row.confirmed_at is null then
        return null;
    end if;

    v_step := private.totp_match_step(v_row.secret, v_code);
    if v_step is not null and (v_row.last_step is null or v_step > v_row.last_step) then
        update private.manager_mfa set last_step = v_step, updated_at = now() where user_id = p_uid;
        return 'totp';
    end if;

    update private.manager_mfa_backup_codes
       set used_at = now()
     where user_id = p_uid
       and used_at is null
       and code_hash = encode(extensions.digest(v_code || ':' || p_uid::text, 'sha256'), 'hex')
    returning id into v_backup;
    if v_backup is not null then
        return 'backup';
    end if;

    return null;
end;
$function$;

create or replace function public.manager_mfa_verify(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_uid uuid := auth.uid();
    v_claims jsonb;
    v_session text;
    v_row private.manager_mfa;
    v_key text;
    v_attempts integer := 0;
    v_locked timestamptz;
    v_method text;
    v_step bigint;
    v_left integer;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '28000';
    end if;
    select * into v_row from private.manager_mfa where user_id = v_uid;
    if v_row.user_id is null or v_row.confirmed_at is null then
        return jsonb_build_object('ok', true, 'enabled', false);
    end if;

    begin
        v_claims := nullif(current_setting('request.jwt.claims', true), '')::jsonb;
    exception when others then
        v_claims := null;
    end;
    v_session := nullif(v_claims ->> 'session_id', '');
    if v_session is null then
        return jsonb_build_object('ok', false, 'reason', 'no_session');
    end if;

    v_key := 'mfa:' || v_uid::text;
    insert into private.manager_mfa_attempts (key) values (v_key) on conflict (key) do nothing;
    select attempts, locked_until into v_attempts, v_locked
      from private.manager_mfa_attempts where key = v_key;
    if v_locked is not null and v_locked > now() then
        return jsonb_build_object(
            'ok', false,
            'reason', 'rate_limited',
            'retry_after_seconds', ceil(extract(epoch from (v_locked - now())))::integer
        );
    end if;

    -- رمز TOTP مطابق لكن مستهلك قبل كده (نفس الـ30 ثانية على جهاز تاني)
    v_step := private.totp_match_step(v_row.secret, p_code);
    if v_step is not null and v_row.last_step is not null and v_step <= v_row.last_step then
        return jsonb_build_object('ok', false, 'reason', 'code_already_used');
    end if;

    v_method := private.mfa_check_code(v_uid, p_code);
    if v_method is not null then
        insert into private.manager_mfa_sessions (session_id, user_id, verified_at, expires_at)
        values (v_session, v_uid, now(), now() + interval '12 hours')
        on conflict (session_id) do update
            set verified_at = now(),
                expires_at = now() + interval '12 hours',
                user_id = excluded.user_id;

        update private.manager_mfa_attempts
           set attempts = 0, locked_until = null, updated_at = now()
         where key = v_key;

        select count(*) into v_left
          from private.manager_mfa_backup_codes
         where user_id = v_uid and used_at is null;

        perform private.log_mfa_event(
            v_uid,
            case when v_method = 'backup' then 'MFA_BACKUP_CODE_USED' else 'MFA_VERIFIED' end,
            jsonb_build_object('method', v_method, 'backup_codes_left', v_left)
        );

        return jsonb_build_object(
            'ok', true,
            'enabled', true,
            'method', v_method,
            'backup_codes_left', v_left
        );
    end if;

    v_attempts := v_attempts + 1;
    update private.manager_mfa_attempts
       set attempts = v_attempts,
           locked_until = case when v_attempts >= 5 then now() + interval '15 minutes' else locked_until end,
           updated_at = now()
     where key = v_key;

    perform private.log_mfa_event(
        v_uid, 'MFA_FAILED',
        jsonb_build_object('attempts', v_attempts, 'locked', v_attempts >= 5)
    );

    return jsonb_build_object(
        'ok', false,
        'reason', case when v_attempts >= 5 then 'rate_limited' else 'invalid_code' end,
        'attempts_left', greatest(0, 5 - v_attempts),
        'retry_after_seconds', case when v_attempts >= 5 then 900 else null end
    );
end;
$function$;

create or replace function public.manager_mfa_disable(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_uid uuid := auth.uid();
    v_method text;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '28000';
    end if;
    if not exists (select 1 from private.manager_mfa where user_id = v_uid and confirmed_at is not null) then
        return jsonb_build_object('ok', true, 'enabled', false);
    end if;
    v_method := private.mfa_check_code(v_uid, p_code);
    if v_method is null then
        return jsonb_build_object('ok', false, 'reason', 'invalid_code');
    end if;

    delete from private.manager_mfa_sessions where user_id = v_uid;
    delete from private.manager_mfa_backup_codes where user_id = v_uid;
    delete from private.manager_mfa where user_id = v_uid;

    perform private.log_mfa_event(v_uid, 'MFA_DISABLED', jsonb_build_object('method', v_method));
    return jsonb_build_object('ok', true, 'enabled', false);
end;
$function$;

create or replace function public.manager_mfa_regenerate_codes(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $function$
declare
    v_uid uuid := auth.uid();
    v_method text;
    v_codes text[] := '{}';
    v_code text;
    i integer;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '28000';
    end if;
    v_method := private.mfa_check_code(v_uid, p_code);
    if v_method is null then
        return jsonb_build_object('ok', false, 'reason', 'invalid_code');
    end if;

    delete from private.manager_mfa_backup_codes where user_id = v_uid;
    for i in 1 .. 10 loop
        v_code := private.base32_encode(extensions.gen_random_bytes(6));
        v_code := substr(v_code, 1, 5) || '-' || substr(v_code, 6, 5);
        v_codes := v_codes || v_code;
        insert into private.manager_mfa_backup_codes (user_id, code_hash)
        values (v_uid, encode(extensions.digest(upper(v_code) || ':' || v_uid::text, 'sha256'), 'hex'));
    end loop;

    perform private.log_mfa_event(v_uid, 'MFA_BACKUP_CODES_REGENERATED', jsonb_build_object('method', v_method));
    return jsonb_build_object('ok', true, 'backup_codes', to_jsonb(v_codes));
end;
$function$;

revoke all on function public.manager_mfa_status() from public, anon;
revoke all on function public.manager_mfa_enroll() from public, anon;
revoke all on function public.manager_mfa_confirm(text) from public, anon;
revoke all on function public.manager_mfa_verify(text) from public, anon;
revoke all on function public.manager_mfa_disable(text) from public, anon;
revoke all on function public.manager_mfa_regenerate_codes(text) from public, anon;
grant execute on function public.manager_mfa_status() to authenticated;
grant execute on function public.manager_mfa_enroll() to authenticated;
grant execute on function public.manager_mfa_confirm(text) to authenticated;
grant execute on function public.manager_mfa_verify(text) to authenticated;
grant execute on function public.manager_mfa_disable(text) to authenticated;
grant execute on function public.manager_mfa_regenerate_codes(text) to authenticated;

revoke all on function private.mfa_check_code(uuid, text) from public, anon, authenticated;

-- ٦) الحارس على الجداول: الفلوس والسكان والأعضاء
do $do$
declare
    v_table text;
begin
    foreach v_table in array array[
        'income', 'expenses', 'cash_transfers', 'receipts', 'owner_payment_reports',
        'residents', 'resident_adjustments', 'resident_subscription_rates', 'building_members'
    ] loop
        execute format('drop trigger if exists require_mfa_%1$s on public.%1$s', v_table);
        execute format(
            'create trigger require_mfa_%1$s before insert or update or delete on public.%1$s '
            'for each row execute function private.require_mfa()', v_table
        );
    end loop;
end;
$do$;
