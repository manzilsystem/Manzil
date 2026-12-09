-- سجل أوديت على مستوى قاعدة البيانات + إغلاق ترقية الدور في building_members.
--
-- الخلفية (طلب محمد، 9 ديسمبر 2026): «تسجيل العمليات الحساسة: مين عمل إيه، امتى،
-- من أنهي جهاز/جلسة». الجدول الموجود public.audit_logs بيكتبه العميل من الجافاسكريبت
-- (نص حر، من غير IP ولا جهاز ولا جلسة، وأي حد يقدر يكتب فيه أو ميتكتبش)، فهو سجل
-- واجهة مش سجل أمني. الملف ده بيضيف سجل تاني، السيرفر هو اللي بيكتبه من غير أي تدخل
-- من العميل: trigger على الجداول الحساسة، وبياخد الفاعل من JWT، والجهاز والـIP من هيدرز
-- الطلب اللي PostgREST بيحطها في request.headers، ومعرّف الجلسة من claims.
--
-- الجداول اللي بتتحفظ في كل مرة بـ persist_building_snapshot (residents/income/
-- expenses/notices) بتتمسح وتتكتب من جديد مع كل حفظ، فمش منطقي نحط عليها trigger
-- سطري (هيبقى ١٥٠ صف أوديت لكل حفظة). بدالها بنسجّل حفظة واحدة على building_mutations
-- اللي بتتكتب مرة واحدة لكل حفظة ناجحة، وفيها request_id.
--
-- كمان: سياسة members_manager_insert كانت بتسمح لأي مدير عمارة يضيف أي حساب نشط
-- بدور 'manager' مباشرة، يعني يرقّي حد لعضوية إدارة من غير موافقة مدير رئيسي.
-- الدور ده بقى محصور في 'owner'؛ إضافة مدير بتمر من respond_manager_activation
-- (طلب تسجيل + موافقة مدير موجود) وهي دالة SECURITY DEFINER بتتجاوز RLS.
--
-- ROLLBACK:
--   drop trigger if exists security_audit_building_mutations on public.building_mutations;
--   drop trigger if exists security_audit_buildings on public.buildings;
--   drop trigger if exists security_audit_building_members on public.building_members;
--   drop trigger if exists security_audit_profiles on public.profiles;
--   drop trigger if exists security_audit_residents on public.residents;
--   drop trigger if exists security_audit_owner_payment_reports on public.owner_payment_reports;
--   drop trigger if exists security_audit_receipts on public.receipts;
--   drop trigger if exists security_audit_cash_transfers on public.cash_transfers;
--   drop trigger if exists security_audit_platform_admins on public.platform_admins;
--   drop function if exists private.log_security_audit();
--   drop table if exists public.security_audit;
--   drop policy if exists members_manager_insert on public.building_members;
--   create policy members_manager_insert on public.building_members for insert to authenticated
--     with check (private.is_building_manager(building_id) and private.is_target_account_active(user_id));

-- 1) جدول السجل. مفيش سياسة إدخال/تعديل/حذف لأي دور عبر الـAPI: اللي بيكتبه
--    trigger function بصلاحية المالك بس، فالسجل مش قابل للتزوير من المتصفح.
create table if not exists public.security_audit (
    id bigint generated always as identity primary key,
    created_at timestamptz not null default now(),
    actor_id uuid,
    actor_role text,
    building_id uuid,
    table_name text not null,
    operation text not null,
    row_id text,
    changed_columns text[],
    before_row jsonb,
    after_row jsonb,
    client_ip text,
    user_agent text,
    session_id text,
    request_id text
);

comment on table public.security_audit is
    'سجل أمني غير قابل للتعديل من العميل: من عمل العملية (actor_id من JWT)، إيه الجدول والصف، قبل/بعد، والجهاز والـIP والجلسة.';

create index if not exists security_audit_building_created_idx on public.security_audit (building_id, created_at desc);
create index if not exists security_audit_created_idx on public.security_audit (created_at desc);
create index if not exists security_audit_actor_idx on public.security_audit (actor_id, created_at desc);
create index if not exists security_audit_table_idx on public.security_audit (table_name, created_at desc);

-- 2) تنقية الصفوف قبل التخزين: أي عمود فيه كلمة تدل على سر بيتشال.
create or replace function private.security_audit_scrub(p_row jsonb)
returns jsonb
language sql
immutable
set search_path = pg_catalog
as $$
    select coalesce(jsonb_object_agg(key,
        case when key ~* '(pin|password|passwd|hash|salt|token|secret|otp|cvv|api_key)' then to_jsonb('[redacted]'::text)
             else value end), '{}'::jsonb)
    from jsonb_each(coalesce(p_row, '{}'::jsonb));
$$;

-- 3) دالة التسجيل. بتتنفذ بصلاحية المالك (security definer) عشان تقدر تكتب في
--    security_audit حتى لو المستخدم اللي عمل العملية ملوش صلاحية عليها.
create or replace function private.log_security_audit()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public, private
as $$
declare
    v_headers jsonb;
    v_claims jsonb;
    v_before jsonb;
    v_after jsonb;
    v_changed text[];
    v_building uuid;
    v_row_id text;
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

    if tg_op in ('UPDATE', 'DELETE') then
        v_before := to_jsonb(old);
    end if;
    if tg_op in ('INSERT', 'UPDATE') then
        v_after := to_jsonb(new);
    end if;

    v_row_id := coalesce(v_after ->> 'id', v_before ->> 'id');
    if tg_table_name = 'building_mutations' then
        v_row_id := coalesce(v_after ->> 'request_id', v_before ->> 'request_id', v_row_id);
    end if;

    v_building := coalesce(v_after ->> 'building_id', v_before ->> 'building_id')::uuid;
    if v_building is null and tg_table_name = 'buildings' then
        v_building := coalesce(v_after ->> 'id', v_before ->> 'id')::uuid;
    end if;

    -- الصفوف بتتحفظ مختصرة: في التعديل بنسجّل الأعمدة اللي اتغيرت بس.
    if tg_op = 'UPDATE' then
        select coalesce(array_agg(n.key order by n.key), '{}')
          into v_changed
          from jsonb_each(v_after) n
         where v_before -> n.key is distinct from n.value;

        if coalesce(cardinality(v_changed), 0) = 0 then
            return null;  -- تحديث من غير أي تغيير حقيقي: مش حدث أمني
        end if;

        select private.security_audit_scrub(jsonb_object_agg(n.key, n.value))
          into v_after
          from jsonb_each(v_after) n
         where n.key = any (v_changed);
        v_before := null;
    else
        v_after := private.security_audit_scrub(v_after);
        v_before := private.security_audit_scrub(v_before);
    end if;

    v_ip := coalesce(v_headers ->> 'x-forwarded-for', v_headers ->> 'cf-connecting-ip', v_headers ->> 'x-real-ip');
    if v_ip is not null and position(',' in v_ip) > 0 then
        v_ip := btrim(split_part(v_ip, ',', 1));
    end if;
    v_ua := left(coalesce(v_headers ->> 'user-agent', ''), 300);

    insert into public.security_audit (
        actor_id, actor_role, building_id, table_name, operation, row_id,
        changed_columns, before_row, after_row, client_ip, user_agent, session_id, request_id
    ) values (
        coalesce((v_claims ->> 'sub')::uuid, auth.uid()),
        coalesce(v_claims ->> 'role', current_user),
        v_building,
        tg_table_name,
        case when tg_table_name = 'building_mutations' and tg_op = 'INSERT' then 'SNAPSHOT_SAVE' else tg_op end,
        v_row_id,
        v_changed,
        v_before,
        v_after,
        v_ip,
        nullif(v_ua, ''),
        v_claims ->> 'session_id',
        v_after ->> 'request_id'
    );

    return null;
end;
$$;

-- 4) ربط الجداول الحساسة.
drop trigger if exists security_audit_building_mutations on public.building_mutations;
create trigger security_audit_building_mutations after insert on public.building_mutations
    for each row execute function private.log_security_audit();

drop trigger if exists security_audit_buildings on public.buildings;
create trigger security_audit_buildings after update on public.buildings
    for each row execute function private.log_security_audit();

drop trigger if exists security_audit_building_members on public.building_members;
create trigger security_audit_building_members after insert or update or delete on public.building_members
    for each row execute function private.log_security_audit();

drop trigger if exists security_audit_profiles on public.profiles;
create trigger security_audit_profiles after insert or update or delete on public.profiles
    for each row execute function private.log_security_audit();

-- المالك بيتوصل بالوحدة بتعديل على residents (من دالة edge بصلاحية الخدمة)؛
-- الإدخال والحذف بيحصلوا جوّه حفظة اللقطة، فمش بنسجلهم هنا عشان السجل ميتغرقش.
drop trigger if exists security_audit_residents on public.residents;
create trigger security_audit_residents after update on public.residents
    for each row execute function private.log_security_audit();

-- جداول مش موجودة في كل بيئة (اختبارات التكامل بتبني سكيما أساسية مختصرة)،
-- فبنربط الـtrigger بس لو الجدول موجود. الإنتاج فيه كل الجداول دي.
do $$
begin
    if to_regclass('public.owner_payment_reports') is not null then
        execute 'drop trigger if exists security_audit_owner_payment_reports on public.owner_payment_reports';
        execute 'create trigger security_audit_owner_payment_reports after insert or update on public.owner_payment_reports for each row execute function private.log_security_audit()';
    end if;
    if to_regclass('public.receipts') is not null then
        execute 'drop trigger if exists security_audit_receipts on public.receipts';
        execute 'create trigger security_audit_receipts after insert on public.receipts for each row execute function private.log_security_audit()';
    end if;
    if to_regclass('public.cash_transfers') is not null then
        execute 'drop trigger if exists security_audit_cash_transfers on public.cash_transfers';
        execute 'create trigger security_audit_cash_transfers after insert on public.cash_transfers for each row execute function private.log_security_audit()';
    end if;
    if to_regclass('public.platform_admins') is not null then
        execute 'drop trigger if exists security_audit_platform_admins on public.platform_admins';
        execute 'create trigger security_audit_platform_admins after insert or update or delete on public.platform_admins for each row execute function private.log_security_audit()';
    end if;
end $$;

-- 5) الصلاحيات: قراءة بس، وللمدير على عمارته، ولصاحب المنصة على الكل.
alter table public.security_audit enable row level security;
revoke all on public.security_audit from anon, authenticated;
grant select on public.security_audit to authenticated;

drop policy if exists security_audit_select on public.security_audit;
do $$
begin
    -- صاحب المنصة بيشوف الكل. الدالة والجدول بيتعملوا في migration تانية، فبنفحص
    -- وجودها عشان الملف ده يشتغل في بيئات الاختبار المختصرة كمان.
    if to_regprocedure('public.is_platform_admin()') is not null then
        execute 'create policy security_audit_select on public.security_audit for select to authenticated using (public.is_platform_admin() or private.is_building_manager(building_id))';
    else
        execute 'create policy security_audit_select on public.security_audit for select to authenticated using (private.is_building_manager(building_id))';
    end if;
end $$;

-- 6) إغلاق ترقية الدور: المدير يضيف مالكين بس من المسار المباشر.
drop policy if exists members_manager_insert on public.building_members;
do $$
begin
    if to_regprocedure('private.is_target_account_active(uuid)') is not null then
        execute $p$create policy members_manager_insert on public.building_members
            for insert to authenticated
            with check (
                private.is_building_manager(building_id)
                and role = 'owner'::public.app_role
                and private.is_target_account_active(user_id)
            )$p$;
    else
        -- بيئات الاختبار المختصرة مش فيها الدالة دي؛ الشرط الأساسي (الدور) بيفضل.
        execute $p$create policy members_manager_insert on public.building_members
            for insert to authenticated
            with check (
                private.is_building_manager(building_id)
                and role = 'owner'::public.app_role
            )$p$;
    end if;
end $$;

-- دالة trigger مش محتاجة تنفيذ من المتصفح.
do $$
begin
    if to_regprocedure('public.touch_updated_at()') is not null then
        execute 'revoke execute on function public.touch_updated_at() from anon, authenticated';
    end if;
end $$;
