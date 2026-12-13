-- السجل الأمني: مين عملها بالاسم، والمبالغ في «قبل/بعد»، وضوضاء أقل (13 ديسمبر 2026)
--
-- ثلاث مشاكل مقاسة على الإنتاج (311 صف وقت الكتابة):
--   ١) «مين»: 259 صف لصاحب الحساب اللي `full_name` بتاعه فاضي، و50 صف من غير حساب
--      (ترحيلات/تشغيل). الشاشة كانت بتقرا الاسم من `profiles` بجلسة المستخدم،
--      فـRLS بتمنع صفوف بره مبانيه وترجع «مستخدم» للكل.
--   ٢) «المبالغ»: في التعديل كان `before_row` بيتحط null بالتصميم، فعمود «قبل»
--      فاضي في كل صفوف التعديل (٢٦٨ من ٣١١).
--   ٣) «الضوضاء»: 178 صف «تعديل» مالهمش أي محتوى غير `updated_at` (من قبل إصلاح
--      11 ديسمبر)، و44 صف بيتكتبوا مرتين لنفس الحفظة في نفس الترنزاكشن (تريجر
--      داخلي بيكتب الصف تاني).
--
-- الحل:
--   • عمود `xact_id`: كل حفظة = صف واحد. لو نفس الصف اتكتب أكتر من مرة في نفس
--     الترنزاكشن، الصفوف بتتدمج في صف واحد (أول «قبل» + آخر «بعد»).
--   • `before_row` في التعديل = القيم القديمة للأعمدة اللي اتغيرت بس (مخفية الأسرار).
--   • دالة `public.security_audit_feed(...)` بترجّع الصفوف ومعاها `actor_label`
--     محسوب في القاعدة: الاسم ← الجوال ← البريد ← «حساب محذوف»، و«النظام» لو مفيش فاعل.
--   • `category` لكل صف (فلوس / بيانات سكان / صلاحيات / إعدادات / نظام) عشان الشاشة
--     تفتح على المهم بدل الضجيج.
--
-- ROLLBACK: إعادة تعريف private.log_security_audit من
-- 20261211170000_audit_ignore_timestamp_only_updates.sql، وحذف
-- public.security_audit_feed، ثم:
--   drop index if exists security_audit_xact_idx;
--   alter table public.security_audit drop column if exists xact_id;

-- ١) عمود الترنزاكشن + فهرس للدمج السريع
alter table public.security_audit add column if not exists xact_id bigint;

create index if not exists security_audit_xact_idx
    on public.security_audit (xact_id, table_name, row_id)
    where xact_id is not null;

comment on column public.security_audit.xact_id is
    'رقم الترنزاكشن: بيستخدم لدمج أكتر من كتابة لنفس الصف في حدث واحد.';

-- ٢) التريجر: «قبل» حقيقي + دمج نفس الترنزاكشن
create or replace function private.log_security_audit()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'public', 'private'
as $function$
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
    v_xact bigint;
    v_existing bigint;
begin
    -- الكتابة الداخلية (تفريغ الملاحظة الداخلية بعد نسخها لجدولها) مش حدث أمني.
    -- العلامة دي جاية من 20261211200000_audit_internal_note_scrub، وبنحافظ عليها
    -- هنا لأن الدالة بتتعاد تعريفها.
    if coalesce(current_setting('manzil.internal_write', true), '') = 'on' then
        return null;
    end if;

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

    -- receipts مالوش عمود id (إصلاح 11 ديسمبر).
    if v_row_id is null and tg_table_name = 'receipts' then
        v_row_id := coalesce(v_after ->> 'group_key', v_before ->> 'group_key',
                             v_after ->> 'receipt_no', v_before ->> 'receipt_no');
    end if;

    v_building := coalesce(v_after ->> 'building_id', v_before ->> 'building_id')::uuid;
    if v_building is null and tg_table_name = 'buildings' then
        v_building := coalesce(v_after ->> 'id', v_before ->> 'id')::uuid;
    end if;

    if tg_op = 'UPDATE' then
        select coalesce(array_agg(n.key order by n.key), '{}')
          into v_changed
          from jsonb_each(v_after) n
         where v_before -> n.key is distinct from n.value;

        if coalesce(cardinality(v_changed), 0) = 0 then
            return null;  -- تحديث من غير أي تغيير حقيقي: مش حدث أمني
        end if;

        -- تحديث لمس updated_at بس مش حدث أمني (إصلاح 11 ديسمبر).
        if not exists (
            select 1 from unnest(v_changed) as changed(column_name)
            where changed.column_name not in ('updated_at', 'created_at', 'state_version')
        ) then
            return null;
        end if;

        -- «قبل» و«بعد» بنفس الشكل: الأعمدة اللي اتغيرت بس، بعد إخفاء الأسرار.
        -- كده «قبل» بيقول الرقم القديم و«بعد» الجديد، بدل ما يكون فاضي.
        select private.security_audit_scrub(jsonb_object_agg(n.key, n.value))
          into v_after
          from jsonb_each(v_after) n
         where n.key = any (v_changed);

        select private.security_audit_scrub(jsonb_object_agg(n.key, n.value))
          into v_before
          from jsonb_each(v_before) n
         where n.key = any (v_changed);
    else
        v_after := private.security_audit_scrub(v_after);
        v_before := private.security_audit_scrub(v_before);
    end if;

    v_ip := coalesce(v_headers ->> 'x-forwarded-for', v_headers ->> 'cf-connecting-ip', v_headers ->> 'x-real-ip');
    if v_ip is not null and position(',' in v_ip) > 0 then
        v_ip := btrim(split_part(v_ip, ',', 1));
    end if;
    v_ua := left(coalesce(v_headers ->> 'user-agent', ''), 300);

    v_xact := pg_current_xact_id()::text::bigint;

    -- نفس الصف اتكتب تاني في نفس الترنزاكشن (تريجر داخلي بيكتب الصف بعد التعديل
    -- الأصلي): بندمج بدل ما نكتب صف تاني. «قبل» بيفضل من أول كتابة، و«بعد»
    -- بياخد آخر قيمة، والأعمدة بتتحد.
    if v_row_id is not null then
        select s.id into v_existing
          from public.security_audit s
         where s.xact_id = v_xact
           and s.table_name = tg_table_name
           and s.row_id = v_row_id
         order by s.id
         limit 1;
    end if;

    if v_existing is not null then
        update public.security_audit s
           set after_row = coalesce(s.after_row, '{}'::jsonb) || coalesce(v_after, '{}'::jsonb),
               before_row = coalesce(v_before, '{}'::jsonb) || coalesce(s.before_row, '{}'::jsonb),
               changed_columns = (
                   select coalesce(array_agg(distinct col order by col), '{}')
                     from unnest(coalesce(s.changed_columns, '{}') || coalesce(v_changed, '{}')) as col
               )
         where s.id = v_existing;
        return null;
    end if;

    insert into public.security_audit (
        actor_id, actor_role, building_id, table_name, operation, row_id,
        changed_columns, before_row, after_row, client_ip, user_agent, session_id, request_id, xact_id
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
        v_after ->> 'request_id',
        v_xact
    );

    return null;
end;
$function$;

revoke all on function private.log_security_audit() from public, anon, authenticated;

-- ٣) تغذية الشاشة: الاسم محسوب في القاعدة، والتصنيف جاهز
-- ملاحظة: مفيش اعتماد على private.is_manager_or_admin (دي جاية مع MFA المؤجل)،
-- فالحارس هنا مستقل: platform admin أو عضو بدور manager.
create or replace function public.security_audit_feed(
    p_days integer default 30,
    p_table text default null,
    p_category text default null,
    p_limit integer default 200
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'pg_catalog', 'public', 'private'
as $function$
declare
    v_uid uuid := auth.uid();
    v_admin boolean;
    v_manager boolean;
    v_since timestamptz;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '28000';
    end if;

    v_admin := public.is_platform_admin();
    v_manager := exists (
        select 1 from public.building_members m
         where m.user_id = v_uid and m.role = 'manager'
    );
    if not (v_admin or v_manager) then
        raise exception 'manager_only' using errcode = '42501';
    end if;

    v_since := case
        when coalesce(p_days, 0) > 0 then now() - make_interval(days => greatest(1, least(p_days, 3650)))
        else '-infinity'::timestamptz
    end;

    return (
        with base as (
            select s.*,
                   case
                       when s.actor_id is null then 'النظام'
                       when coalesce(btrim(p.full_name), '') <> '' then btrim(p.full_name)
                       when coalesce(btrim(p.phone), '') <> '' then btrim(p.phone)
                       when coalesce(p.email, '') like '%@phone-login.manzil.invalid'
                           then split_part(p.email, '@', 1)
                       when coalesce(btrim(p.email), '') <> '' then btrim(p.email)
                       else 'حساب محذوف'
                   end as actor_label,
                   case
                       when s.table_name in ('income', 'expenses', 'receipts', 'cash_transfers', 'owner_payment_reports')
                           then 'money'
                       when s.table_name in ('residents', 'resident_adjustments', 'resident_subscription_rates')
                           then 'residents'
                       when s.table_name in ('building_members', 'profiles', 'platform_admins')
                           then 'access'
                       when s.table_name = 'buildings'
                           then 'settings'
                       else 'system'
                   end as category
              from public.security_audit s
              left join public.profiles p on p.id = s.actor_id
             where s.created_at >= v_since
               and (p_table is null or s.table_name = p_table)
               -- الضوضاء التاريخية: صفوف «تعديل» كل اللي فيها updated_at
               and not (
                   s.operation = 'UPDATE'
                   and coalesce(array_length(s.changed_columns, 1), 0) > 0
                   and not exists (
                       select 1 from unnest(s.changed_columns) as col(name)
                        where name not in ('updated_at', 'created_at', 'state_version')
                   )
               )
               and (v_admin or private.is_building_manager(s.building_id))
        ), picked as (
            select b.*,
                   row_number() over (order by b.created_at desc, b.id desc) as ord
              from base b
             where p_category is null
                or btrim(p_category) = ''
                or (p_category = 'important' and b.category in ('money', 'access', 'settings'))
                or b.category = p_category
             order by b.created_at desc, b.id desc
             limit greatest(1, least(coalesce(p_limit, 200), 500))
        )
        select coalesce(jsonb_agg(jsonb_build_object(
                   'id', k.id,
                   'created_at', k.created_at,
                   'actor_id', k.actor_id,
                   'actor_label', k.actor_label,
                   'actor_role', k.actor_role,
                   'table_name', k.table_name,
                   'operation', k.operation,
                   'row_id', k.row_id,
                   'changed_columns', to_jsonb(k.changed_columns),
                   'before_row', k.before_row,
                   'after_row', k.after_row,
                   'user_agent', k.user_agent,
                   'category', k.category
               ) order by k.ord), '[]'::jsonb)
          from picked k
    );
end;
$function$;

revoke all on function public.security_audit_feed(integer, text, text, integer) from public, anon;
grant execute on function public.security_audit_feed(integer, text, text, integer) to authenticated;
