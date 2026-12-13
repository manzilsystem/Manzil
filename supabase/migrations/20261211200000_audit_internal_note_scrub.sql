-- صف واحد لتعديل بيانات المالك في السجل الأمني (11 ديسمبر 2026)
--
-- المشكلة: حفظة فيها تعديل على ساكن كانت بتسجل صفين. التسلسل:
--   1. الحفظة بتكتب notes في صف residents (تعديل حقيقي).
--   2. trigger residents_sync_internal_note بينسخ النص لجدول resident_internal_notes
--      (عشان المالك ميشوفش ملاحظات الإدارة) وبعدها بيعمل UPDATE تاني يفضّي notes.
--   3. التعديل التاني ده تعديل داخلي مش حدث أمني، لكنه كان بيولّد صف أوديت تاني.
-- فالتعديل الواحد كان بيطلع صفين: {notes} و {notes, updated_at}.
--
-- الحل: التعديل الداخلي (تفريغ notes) بيتنفذ وجوّه علامة على مستوى الترانزاكشن
-- (manzil.internal_write = on)، و private.log_security_audit بيتجاهله. العلامة
-- بتتظبط جوه الدالة وبترجع off فورًا، والترانزاكشن هو اللي بيمسحها، فمفيش عميل
-- يقدر يفعّلها من برّه.
--
-- اللي بيتسجل زي ما هو: كل تعديل حقيقي على صف الساكن (بما فيه نص الملاحظة في
-- before/after)، والإضافة والحذف، وأي تعديل بيحصل بره الحفظة. اللي بيتشال: الصف
-- التاني اللي بيكتبه التفريغ الداخلي لنفس التعديل.
--
-- كمان: سجل المبالغ (private.log_money_audit) بيسجل لـ residents الإضافة والحذف بس،
-- لأن التعديل مسجل بالtrigger (اللي بيغطي كمان التعديلات اللي بتحصل بره الحفظة).
-- من غير ده التعديل الواحد يفضل يتسجل مرتين.
--
-- ROLLBACK: إعادة تعريف الدالتين من 20261211170000_audit_ignore_timestamp_only_updates.sql
-- (log_security_audit) و 20261211160000_money_level_security_audit.sql (log_money_audit)
-- و 20261103062659_manager_only_resident_notes.sql (sync_resident_internal_note).

-- ١) التفريغ الداخلي لملاحظات الساكن ميتسجلش كحدث أمني
CREATE OR REPLACE FUNCTION private.sync_resident_internal_note()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $function$
BEGIN
    -- The nested update below reaches this trigger once more with NULL.
    IF NEW.notes IS NULL THEN
        RETURN NEW;
    END IF;

    IF NULLIF(btrim(NEW.notes), '') IS NULL THEN
        DELETE FROM public.resident_internal_notes
        WHERE resident_id = NEW.id;
    ELSE
        INSERT INTO public.resident_internal_notes (resident_id, building_id, notes)
        VALUES (NEW.id, NEW.building_id, NEW.notes)
        ON CONFLICT (resident_id) DO UPDATE
        SET building_id = EXCLUDED.building_id,
            notes = EXCLUDED.notes,
            updated_at = now();
    END IF;

    -- Leave no internal text on the owner-readable residents table.
    -- تفريغ داخلي مش حدث أمني: نفس التعديل اتسجل مرة واحدة من الحفظة، والصف ده
    -- كان بيتسجل تاني في السجل الأمني بلا أي معلومة جديدة.
    PERFORM set_config('manzil.internal_write', 'on', true);
    UPDATE public.residents
    SET notes = NULL
    WHERE id = NEW.id AND notes IS NOT NULL;
    PERFORM set_config('manzil.internal_write', 'off', true);

    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.sync_resident_internal_note() FROM PUBLIC, anon, authenticated;

-- ٢) السجل الأمني بيتجاهل الكتابات الداخلية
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
    -- كتابة داخلية (تفريغ ملاحظة الساكن مثلًا): مش حدث أمني، ومتسجلة أصلاً في
    -- التعديل الحقيقي اللي سبّبها.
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

        -- قبل/بعد للتعديل: نفس الأعمدة اللي اتغيرت، بقيمها القديمة والجديدة، عشان
        -- الصف يقول «من إيه لإيه» مش القيمة الجديدة بس.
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

-- ٣) سجل المبالغ: residents بيتسجل له الإضافة والحذف بس (التعديل مسجل بالtrigger)
CREATE OR REPLACE FUNCTION private.log_money_audit(p_building_id uuid, p_before jsonb, p_after jsonb, p_request_id uuid, p_actor uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
    v_row record;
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

    for v_row in
        with before_rows as (
            select section.key as table_name, row_data.value as row_json
            from jsonb_each(coalesce(p_before, '{}'::jsonb)) as section(key, value)
            cross join lateral jsonb_array_elements(section.value) as row_data(value)
        ),
        after_rows as (
            select section.key as table_name, row_data.value as row_json
            from jsonb_each(coalesce(p_after, '{}'::jsonb)) as section(key, value)
            cross join lateral jsonb_array_elements(section.value) as row_data(value)
        )
        select
            coalesce(a.table_name, b.table_name) as table_name,
            coalesce(a.row_json ->> 'id', b.row_json ->> 'id') as row_id,
            b.row_json as before_row,
            a.row_json as after_row
        from before_rows b
        full outer join after_rows a
          on a.table_name = b.table_name
         and a.row_json ->> 'id' = b.row_json ->> 'id'
        where (b.row_json is null
           or a.row_json is null
           or a.row_json <> b.row_json)
          -- تعديل الساكن مسجل أصلاً بالtrigger على residents (وده اللي بيغطي
          -- التعديلات اللي بتحصل بره الحفظة كمان)، فسجل المبالغ بيسجل له إضافة/حذف بس
          -- عشان مايبقاش كل تعديل متسجل مرتين.
          and not (coalesce(a.table_name, b.table_name) = 'residents'
                   and b.row_json is not null and a.row_json is not null)
    loop
        insert into public.security_audit (
            actor_id, actor_role, building_id, table_name, operation, row_id,
            before_row, after_row, client_ip, user_agent, session_id, request_id
        ) values (
            p_actor,
            coalesce(v_claims ->> 'role', 'authenticated'),
            p_building_id,
            v_row.table_name,
            case
                when v_row.before_row is null then 'INSERT'
                when v_row.after_row is null then 'DELETE'
                else 'UPDATE'
            end,
            v_row.row_id,
            v_row.before_row,
            v_row.after_row,
            v_ip,
            nullif(v_ua, ''),
            v_claims ->> 'session_id',
            p_request_id::text
        );
    end loop;
end;
$function$
;

REVOKE ALL ON FUNCTION private.log_money_audit(uuid, jsonb, jsonb, uuid, uuid) FROM PUBLIC, anon;
