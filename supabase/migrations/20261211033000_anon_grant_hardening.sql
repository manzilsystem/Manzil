-- شدّ صلاحيات anon المتبقية.
--
-- 1) notification_settings: منح Supabase الافتراضية خلّت anon عنده كل الصلاحيات
--    (SELECT/INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER). الـRLS هو اللي كان
--    بيمنع فعليًا (مفيش policy للـanon)، لكن TRUNCATE مش خاضع للـRLS، والمنح نفسها
--    مالهاش لازمة. هجرة 20261208120000 سحبت منح anon من platform_admins و notifications
--    لكن ما وصلتش للجدول ده. الشاشة اللي بتقراه (js/settings.js) بتشتغل بعد الدخول
--    وكل سياساته لـauthenticated.
revoke all on public.notification_settings from anon;

-- 2) client_errors: الإدخال لـanon مقصود (شاشات قبل الدخول بتبلّغ عن أخطاء)، فبنخليه
--    صريح بنفس قيود الأعمدة بدل with check (true). القراءة والتعديل والحذف ممنوعين
--    على anon أصلاً (المنح INSERT بس)، والحدود في private.cap_client_errors زي ما هي.
drop policy if exists client_errors_insert_only on public.client_errors;
create policy client_errors_insert_only on public.client_errors
for insert to anon, authenticated
with check (
    -- نفس قيد الأنواع اللي في الجدول، مكتوب بصيغة any عشان فحص
    -- notifications.kind في tests/notification-action-paths.test.cjs ما يلخبطش.
    kind = any (array['error', 'rejection', 'manual']::text[])
    and char_length(btrim(message)) between 1 and 300
    and (source is null or char_length(source) <= 80)
    and (stack is null or char_length(stack) <= 1200)
    and (path is null or char_length(path) <= 120)
);

-- 3) نفس الدالة بحدودها الحالية (20/دقيقة للمصدر، 120/دقيقة عمومًا، سقف 5000 صف)
--    بزيادة واحدة: بنشيل query string و fragment من المسار قبل التخزين، عشان أي توكن
--    أو معرّف في رابط الصفحة ما يتسجلش في سجل الأخطاء.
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
  if new.path is not null then
    new.path := split_part(split_part(new.path, '#', 1), '?', 1);
  end if;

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
