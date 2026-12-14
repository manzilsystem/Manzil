-- السجل الأمني: اسم الفاعل بيوصل base64 (14 ديسمبر 2026)
--
-- المشكلة: هيدر HTTP بيرفض أي قيمة غير ASCII، فاسم عربي زي «إدارة برج الهدي» كان
-- بيكسر الطلب كله (500) من دالة الخدمة. الحل: الدوال بتبعت x-manzil-actor-name-b64،
-- والتريجر بيفكّها هنا. الهيدر الخام لسه مدعوم لو كان ASCII.
--
-- الصفوف القديمة متتلمسش، ومفيش أي تغيير في ترتيب مصادر الفاعل التانية.
--
-- ROLLBACK: إعادة تعريف private.log_security_audit من
-- 20261214150000_security_audit_actor_source.sql.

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
    -- الاسم ممكن يوصل base64 لأن الهيدر الخام بيرفض أي حرف غير ASCII (الأسماء العربية).
    v_actor_name := nullif(btrim(coalesce(
        v_claims ->> 'actor_name',
        current_setting('app.actor_name', true),
        case
            when coalesce(v_headers ->> 'x-manzil-actor-name-b64', '') ~ '^[A-Za-z0-9+/=]+$'
                then convert_from(decode(v_headers ->> 'x-manzil-actor-name-b64', 'base64'), 'UTF8')
        end,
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
