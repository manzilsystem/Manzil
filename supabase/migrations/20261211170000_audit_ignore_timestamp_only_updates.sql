-- تنقية السجل الأمني من ضوضاء updated_at (11 ديسمبر 2026)
--
-- المشكلة: كل حفظة بتعمل تحديث على صفوف residents فبتلمس updated_at، والtrigger
-- بيسجل صف «تعديل» لكل وحدة. على الإنتاج كان فيه ١٧٨ صف في برج الهدي كل اللي
-- اتغيّر فيهم updated_at بس — يعني السجل الأمني اللي محمد طلبه بيتغرق في ضوضاء،
-- والتغيير الحقيقي (مبلغ، اسم، رقم) بيضيع بينهم.
--
-- الحل: تحديث مفيش فيه أي عمود اتغيّر غير updated_at أو created_at أو state_version
-- ميتسجلش. (state_version بيتغيّر مع كل حفظة، والحفظة نفسها متسجلة SNAPSHOT_SAVE.)
--
-- ROLLBACK: إعادة تعريف private.log_security_audit من
-- 20261211160000_money_level_security_audit.sql (أو 20261209090000 قبله).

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

    -- إصلاح (11 ديسمبر 2026): جدول receipts مالوش عمود id، فكان row_id بيطلع NULL
    -- ومش بنقدر نربط صف الأوديت بالإيصال. بنستخدم group_key أو رقم الإيصال.
    if v_row_id is null and tg_table_name = 'receipts' then
        v_row_id := coalesce(v_after ->> 'group_key', v_before ->> 'group_key',
                             v_after ->> 'receipt_no', v_before ->> 'receipt_no');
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

        -- ضوضاء: كل حفظة بتلمس updated_at لكل الوحدات، فالسجل كان بيتملي ٢٢ صف
        -- «تعديل» مالهمش معنى أمني (١٧٨ صف على الإنتاج قبل الإصلاح ده). التحديث
        -- اللي كل اللي اتغيّر فيه updated_at (أو created_at) مش حدث أمني.
        if not exists (
            select 1 from unnest(v_changed) as changed(column_name)
            where changed.column_name not in ('updated_at', 'created_at', 'state_version')
        ) then
            return null;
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
$function$
;
