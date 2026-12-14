-- السجل الأمني: الفاعل من الطبقة اللي عارفة الحقيقة + مصدر الفاعل (14 ديسمبر 2026)
--
-- المشكلة المقاسة على الإنتاج قبل الهجرة (459 صف):
--   • 165 صف بدون actor_id (36%)، ومنهم 114 من 147 اتكتبوا بعد هجرة 13 ديسمبر.
--   • السبب: التريجر بياخد الفاعل من JWT بس. الكتابة من دالة edge بمفتاح الخدمة
--     أو من سكربت SQL مالهاش claims، فالصف بيتسجل بلا فاعل.
--   • الشاشة كانت بتعرض «النظام» ومش بتفرّق بين نظام فعلي ودالة تصرفت باسم حد.
--
-- الحل:
--   • (أ) الفاعل بيتحل بالترتيب: JWT sub → auth.uid() → app.actor_id (نفس الترنزاكشن)
--     → هيدر x-manzil-actor-id. والاسم بنفس الترتيب من actor_name / app.actor_name /
--     x-manzil-actor-name. الصفوف اللي مالهاش فاعل بتتسجل system صريحة.
--   • (ب) عمودين جديدين: actor_name و actor_source بثلاث قيم (jwt / service / system).
--   • الـfeed بيرجّعهم، والاسم الصريح بيتقدّم على سلسلة البروفايل.
--   • (ج) مش في الهجرة دي: حفظ «قبل/بعد» متطبّق على الإنتاج من 20261213190000.
--   • الصفوف القديمة متتلمسش: مفيش أي UPDATE على صفوف موجودة.
--
-- ROLLBACK: إعادة تعريف private.log_security_audit و public.security_audit_feed من
-- 20261213190000_security_audit_actor_and_money.sql، ثم:
--   alter table public.security_audit drop column if exists actor_source;
--   alter table public.security_audit drop column if exists actor_name;

alter table public.security_audit add column if not exists actor_name text;
alter table public.security_audit add column if not exists actor_source text;

do $$
begin
    if not exists (
        select 1 from pg_constraint
         where conrelid = 'public.security_audit'::regclass
           and conname = 'security_audit_actor_source_check'
    ) then
        alter table public.security_audit
            add constraint security_audit_actor_source_check
            check (actor_source is null or actor_source in ('jwt', 'service', 'system'));
    end if;
end $$;

comment on column public.security_audit.actor_name is
    'اسم الفاعل وقت الكتابة لما الطبقة اللي كتبت تكون عارفاه (دالة خدمة مثلًا).';
comment on column public.security_audit.actor_source is
    'مصدر الفاعل: jwt (جلسة مستخدم) / service (دالة أو سكربت تصرف باسم حد) / system (مفيش فاعل).';

create index if not exists security_audit_actor_source_idx
    on public.security_audit (actor_source, created_at desc);

CREATE OR REPLACE FUNCTION private.log_security_audit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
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
    v_actor_id uuid;
    v_actor_name text;
    v_actor_source text;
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

    -- «مين»: الجلسة أولًا (JWT)، وبعدها الطبقة اللي عارفة الحقيقة: دالة خدمة أو سكربت
    -- بيحطّوا app.actor_id / app.actor_name في نفس الترنزاكشن، أو هيدر
    -- x-manzil-actor-id / x-manzil-actor-name على طلب PostgREST. لو مفيش أي حاجة،
    -- الصف بيتسجل system صريحة بدل ما يفضل فاضي.
    v_actor_id := coalesce(
        (v_claims ->> 'sub')::uuid,
        auth.uid(),
        nullif(current_setting('app.actor_id', true), '')::uuid,
        nullif(v_headers ->> 'x-manzil-actor-id', '')::uuid
    );
    v_actor_name := nullif(btrim(coalesce(
        v_claims ->> 'actor_name',
        current_setting('app.actor_name', true),
        v_headers ->> 'x-manzil-actor-name'
    )), '');
    v_actor_source := case
        when (v_claims ->> 'sub') is not null or auth.uid() is not null then 'jwt'
        when v_actor_id is not null or v_actor_name is not null then 'service'
        else 'system'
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
               ),
               actor_id = coalesce(s.actor_id, v_actor_id),
               actor_name = coalesce(s.actor_name, v_actor_name),
               actor_source = case
                   when s.actor_id is not null or s.actor_name is not null then s.actor_source
                   else v_actor_source
               end
         where s.id = v_existing;
        return null;
    end if;

    insert into public.security_audit (
        actor_id, actor_name, actor_source, actor_role, building_id, table_name, operation, row_id,
        changed_columns, before_row, after_row, client_ip, user_agent, session_id, request_id, xact_id
    ) values (
        v_actor_id,
        v_actor_name,
        v_actor_source,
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

CREATE OR REPLACE FUNCTION public.security_audit_feed(p_days integer DEFAULT 30, p_table text DEFAULT NULL::text, p_category text DEFAULT NULL::text, p_limit integer DEFAULT 200)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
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
                       when coalesce(btrim(s.actor_name), '') <> '' then btrim(s.actor_name)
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
                   'actor_name', k.actor_name,
                   'actor_source', k.actor_source,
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
