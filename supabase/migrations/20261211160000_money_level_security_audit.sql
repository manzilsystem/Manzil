-- ============================================================================
-- سجل أمني بمستوى الصف للفلوس (طلب محمد، 11 ديسمبر 2026)
--
-- المشكلة: الحفظة الواحدة بتتسجل في security_audit كصف واحد SNAPSHOT_SAVE فيه
-- request_id ورقم النسخة بس. يعني «مين غيّر إيه وامتى» للمبالغ والتحصيل والمصروفات
-- مش موجود: الدفعة اللي اتعدلت من ١٠٠٠ لـ٨٠٠ مش ليها أثر، والمصروف اللي اتمسح
-- كأنه ما كانش. البند ده كان مطلوب صريح في قايمة محمد.
--
-- الحل: بنقارن حالة الفلوس (income/expenses/residents) قبل الحفظة وبعدها جوه
-- private.persist_building_snapshot، وبنكتب صف أوديت لكل صف اتغيّر فعليًا — مش
-- لكل صف في العمارة — فالحجم محدود بالتغيير الحقيقي (مش ١٥٠ صف لكل حفظة).
--
-- ROLLBACK:
--   drop function if exists private.log_money_audit(uuid, jsonb, jsonb, uuid, uuid);
--   drop function if exists private.money_state(uuid);
--   ثم إعادة تعريف private.persist_building_snapshot و private.log_security_audit
--   من الهجرة 20261209090000_security_audit_and_member_guard.sql.
-- ============================================================================

create or replace function private.money_state(p_building_id uuid)
returns jsonb
language sql
stable
set search_path = pg_catalog, public
as $$
    select jsonb_build_object(
        'income', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', i.id, 'amount', i.amount, 'month', i.month,
                'resident_id', i.resident_id, 'purpose_code', i.purpose_code,
                'cash_account_code', i.cash_account_code, 'paid_at', i.paid_at
            ) order by i.id)
            from public.income i where i.building_id = p_building_id
        ), '[]'::jsonb),
        'expenses', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', e.id, 'amount', e.amount, 'month', e.month, 'title', e.title,
                'category', e.category, 'cash_account_code', e.cash_account_code,
                'spent_at', e.spent_at
            ) order by e.id)
            from public.expenses e where e.building_id = p_building_id
        ), '[]'::jsonb),
        'residents', coalesce((
            select jsonb_agg(jsonb_build_object(
                'id', r.id, 'name', r.name, 'apartment_number', r.apartment_number,
                'monthly_amount', r.monthly_amount, 'user_id', r.user_id
            ) order by r.id)
            from public.residents r where r.building_id = p_building_id
        ), '[]'::jsonb)
    );
$$;

comment on function private.money_state(uuid) is
    'حالة صفوف الفلوس في عمارة (دفعات/مصروفات/سكان) لحظة معينة، للمقارنة قبل/بعد الحفظة.';

create or replace function private.log_money_audit(
    p_building_id uuid,
    p_before jsonb,
    p_after jsonb,
    p_request_id uuid,
    p_actor uuid
) returns void
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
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
        where b.row_json is null
           or a.row_json is null
           or a.row_json <> b.row_json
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
$$;

comment on function private.log_money_audit(uuid, jsonb, jsonb, uuid, uuid) is
    'يكتب صف أوديت لكل دفعة/مصروف/ساكن اتغيّر فعليًا في حفظة، قبل/بعد، مع الفاعل والجهاز.';

revoke all on function private.money_state(uuid) from public;
revoke all on function private.log_money_audit(uuid, jsonb, jsonb, uuid, uuid) from public;
grant execute on function private.money_state(uuid) to authenticated;
grant execute on function private.log_money_audit(uuid, jsonb, jsonb, uuid, uuid) to authenticated;


-- 3) log_security_audit: إصلاح row_id للإيصالات.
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

-- 4) persist_building_snapshot: التقاط الحالة قبل الحفظ وتسجيل الفرق بعده.
CREATE OR REPLACE FUNCTION private.persist_building_snapshot(p_building_id uuid, p_expected_version bigint, p_request_id uuid, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
DECLARE
    v_actor uuid := auth.uid();
    v_version bigint;
    v_next_version bigint;
    v_existing_version bigint;
    v_resident_ids uuid[];
    v_income_ids uuid[];
    v_expense_ids uuid[];
    v_notice_ids uuid[];
    v_adjustment_ids uuid[];
    v_money_before jsonb;
BEGIN
    IF v_actor IS NULL OR p_building_id IS NULL OR p_request_id IS NULL
       OR p_expected_version IS NULL OR p_expected_version < 1
       OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
       OR jsonb_typeof(p_payload->'building') IS DISTINCT FROM 'object'
       OR jsonb_typeof(p_payload->'residents') IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_payload->'income') IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_payload->'expenses') IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_payload->'notices') IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_payload->'audit_logs') IS DISTINCT FROM 'array'
       OR (p_payload ? 'subscription_rates'
           AND jsonb_typeof(p_payload->'subscription_rates') IS DISTINCT FROM 'array')
       OR (p_payload ? 'resident_adjustments'
           AND jsonb_typeof(p_payload->'resident_adjustments') IS DISTINCT FROM 'array') THEN
        RAISE EXCEPTION 'invalid_snapshot_payload' USING ERRCODE = '22023';
    END IF;
    IF p_payload->'building' ? 'payment_settings' AND (
        jsonb_typeof(p_payload#>'{building,payment_settings}') IS DISTINCT FROM 'object'
        OR NOT ((p_payload#>'{building,payment_settings}') ?& ARRAY['cash','wallet','instapay','bank_transfer']::text[])
        OR jsonb_typeof(p_payload#>'{building,payment_settings,cash,enabled}') IS DISTINCT FROM 'boolean'
        OR jsonb_typeof(p_payload#>'{building,payment_settings,wallet,enabled}') IS DISTINCT FROM 'boolean'
        OR jsonb_typeof(p_payload#>'{building,payment_settings,instapay,enabled}') IS DISTINCT FROM 'boolean'
        OR jsonb_typeof(p_payload#>'{building,payment_settings,bank_transfer,enabled}') IS DISTINCT FROM 'boolean'
        OR (
            COALESCE(p_payload#>>'{building,payment_settings,cash,enabled}', 'false') <> 'true'
            AND COALESCE(p_payload#>>'{building,payment_settings,wallet,enabled}', 'false') <> 'true'
            AND COALESCE(p_payload#>>'{building,payment_settings,instapay,enabled}', 'false') <> 'true'
            AND COALESCE(p_payload#>>'{building,payment_settings,bank_transfer,enabled}', 'false') <> 'true'
        )
    ) THEN
        RAISE EXCEPTION 'invalid_building_payment_settings' USING ERRCODE = '22023';
    END IF;

    IF p_payload->'building' ? 'subscription_due_day'
       AND (CASE
           WHEN COALESCE(p_payload#>>'{building,subscription_due_day}', '') ~ '^[0-9]+$'
           THEN (p_payload#>>'{building,subscription_due_day}')::integer BETWEEN 1 AND 28
           ELSE false
       END) IS NOT TRUE THEN
        RAISE EXCEPTION 'invalid_subscription_due_day' USING ERRCODE = '22023';
    END IF;

    IF p_payload->'building' ? 'subscription_grace_days'
       AND (CASE
           WHEN COALESCE(p_payload#>>'{building,subscription_grace_days}', '') ~ '^[0-9]+$'
           THEN (p_payload#>>'{building,subscription_grace_days}')::integer BETWEEN 0 AND 31
           ELSE false
       END) IS NOT TRUE THEN
        RAISE EXCEPTION 'invalid_subscription_grace_days' USING ERRCODE = '22023';
    END IF;

    IF p_payload->'building' ? 'payment_allocation_policy'
       AND COALESCE(p_payload#>>'{building,payment_allocation_policy}', '')
           NOT IN ('oldest_first', 'selected_month_first') THEN
        RAISE EXCEPTION 'invalid_payment_allocation_policy' USING ERRCODE = '22023';
    END IF;


    IF NOT EXISTS (
        SELECT 1 FROM public.building_members bm
        WHERE bm.building_id = p_building_id
          AND bm.user_id = v_actor
          AND bm.role = 'manager'
    ) THEN
        RAISE EXCEPTION 'manager_only' USING ERRCODE = '42501';
    END IF;

    -- Audit F3: reject unknown keys at every level of the payload. Allowed
    -- keys are exactly what the current client sends (older clients send
    -- subsets, which remain valid).
    IF EXISTS (
        SELECT 1 FROM jsonb_object_keys(p_payload) AS k
        WHERE k NOT IN ('building', 'residents', 'income', 'expenses', 'notices',
                        'audit_logs', 'subscription_rates', 'resident_adjustments')
    ) OR EXISTS (
        SELECT 1 FROM jsonb_object_keys(p_payload->'building') AS k
        WHERE k NOT IN ('name', 'manager_name', 'manager_phone', 'city', 'latitude', 'longitude', 'default_subscription',
                        'starting_balance', 'current_theme', 'payment_settings',
                        'subscription_due_day', 'subscription_grace_days',
                        'payment_allocation_policy')
    ) OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_payload->'residents') AS r(value)
        CROSS JOIN LATERAL jsonb_object_keys(r.value) AS k
        WHERE k NOT IN ('id', 'user_id', 'name', 'apartment_number', 'floor', 'phone',
                        'monthly_amount', 'notes', 'created_at', 'billing_start_month',
                        'is_rented', 'tenant_name', 'tenant_phone', 'lease_start',
                        'lease_end', 'rent_amount', 'deposit_amount')
    ) OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_payload->'income') AS r(value)
        CROSS JOIN LATERAL jsonb_object_keys(r.value) AS k
        WHERE k NOT IN ('id', 'resident_id', 'amount', 'month', 'notes', 'paid_at',
                        'payment_method', 'cash_account_code', 'purpose_code',
                        'settlement_adjustment_id')
    ) OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_payload->'expenses') AS r(value)
        CROSS JOIN LATERAL jsonb_object_keys(r.value) AS k
        WHERE k NOT IN ('id', 'title', 'amount', 'category', 'month', 'notes',
                        'spent_at', 'cash_account_code')
    ) OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_payload->'notices') AS r(value)
        CROSS JOIN LATERAL jsonb_object_keys(r.value) AS k
        WHERE k NOT IN ('id', 'text', 'created_at')
    ) OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_payload->'audit_logs') AS r(value)
        CROSS JOIN LATERAL jsonb_object_keys(r.value) AS k
        WHERE k NOT IN ('id', 'action', 'details', 'created_at')
    ) OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'subscription_rates', '[]'::jsonb)) AS r(value)
        CROSS JOIN LATERAL jsonb_object_keys(r.value) AS k
        WHERE k NOT IN ('resident_id', 'effective_month', 'monthly_amount')
    ) OR EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(p_payload->'resident_adjustments', '[]'::jsonb)) AS r(value)
        CROSS JOIN LATERAL jsonb_object_keys(r.value) AS k
        WHERE k NOT IN ('id', 'resident_id', 'effective_month', 'kind', 'amount',
                        'reason', 'created_at')
    ) THEN
        RAISE EXCEPTION 'invalid_snapshot_payload' USING ERRCODE = '22023';
    END IF;

    -- Audit F1: a snapshot may only reference owner-login accounts, and never
    -- an account that holds a non-owner role in any building. Without this a
    -- manager could point residents.user_id at another person's account and
    -- then reset its credentials via manage-owner-access.
    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_payload->'residents') AS x(user_id uuid)
        JOIN auth.users au ON au.id = x.user_id
        WHERE x.user_id IS NOT NULL
          AND (
              au.email IS NULL
              OR au.email NOT LIKE '%@phone-login.manzil.invalid'
              OR EXISTS (
                  SELECT 1 FROM public.building_members bm2
                  WHERE bm2.user_id = x.user_id AND bm2.role <> 'owner'
              )
          )
    ) THEN
        RAISE EXCEPTION 'invalid_resident_user_link' USING ERRCODE = '42501';
    END IF;

    -- Any user_id not present in auth.users at all is rejected too.
    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_payload->'residents') AS x(user_id uuid)
        WHERE x.user_id IS NOT NULL
          AND NOT EXISTS (SELECT 1 FROM auth.users au WHERE au.id = x.user_id)
    ) THEN
        RAISE EXCEPTION 'invalid_resident_user_link' USING ERRCODE = '42501';
    END IF;

    SELECT b.state_version INTO v_version
    FROM public.buildings b
    WHERE b.id = p_building_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'building_not_found' USING ERRCODE = 'P0002';
    END IF;

    SELECT m.resulting_version INTO v_existing_version
    FROM public.building_mutations m
    WHERE m.building_id = p_building_id AND m.request_id = p_request_id;

    IF FOUND THEN
        IF v_version > v_existing_version THEN
            RETURN jsonb_build_object('ok', false, 'conflict', true, 'duplicate', true, 'current_version', v_version);
        END IF;
        RETURN jsonb_build_object('ok', true, 'duplicate', true, 'version', v_existing_version);
    END IF;

    IF v_version <> p_expected_version THEN
        RETURN jsonb_build_object('ok', false, 'conflict', true, 'current_version', v_version);
    END IF;

    -- Audit M1 (11 ديسمبر 2026): التقاط حالة الفلوس قبل الحفظ لمقارنتها بعده.
    v_money_before := private.money_state(p_building_id);

    SELECT COALESCE(array_agg(x.id), ARRAY[]::uuid[]) INTO v_resident_ids
    FROM jsonb_to_recordset(p_payload->'residents') AS x(id uuid);
    SELECT COALESCE(array_agg(x.id), ARRAY[]::uuid[]) INTO v_income_ids
    FROM jsonb_to_recordset(p_payload->'income') AS x(id uuid);
    SELECT COALESCE(array_agg(x.id), ARRAY[]::uuid[]) INTO v_expense_ids
    FROM jsonb_to_recordset(p_payload->'expenses') AS x(id uuid);
    SELECT COALESCE(array_agg(x.id), ARRAY[]::uuid[]) INTO v_notice_ids
    FROM jsonb_to_recordset(p_payload->'notices') AS x(id uuid);

    IF p_payload ? 'resident_adjustments' THEN
        SELECT COALESCE(array_agg(x.id), ARRAY[]::uuid[]) INTO v_adjustment_ids
        FROM jsonb_to_recordset(p_payload->'resident_adjustments') AS x(id uuid);
    END IF;

    IF p_payload ? 'subscription_rates' THEN
        IF EXISTS (
            SELECT 1 FROM jsonb_to_recordset(p_payload->'subscription_rates') AS rate(
                resident_id uuid, effective_month date, monthly_amount numeric
            ) WHERE rate.effective_month IS NULL
               OR EXTRACT(DAY FROM rate.effective_month) <> 1
        ) THEN
            RAISE EXCEPTION 'invalid_subscription_rate_month' USING ERRCODE = '22023';
        END IF;
        IF EXISTS (
            SELECT 1 FROM jsonb_to_recordset(p_payload->'subscription_rates') AS rate(
                resident_id uuid, effective_month date, monthly_amount numeric
            ) WHERE rate.monthly_amount IS NULL OR rate.monthly_amount < 0
        ) THEN
            RAISE EXCEPTION 'invalid_subscription_rate_amount' USING ERRCODE = '22023';
        END IF;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_payload->'income') AS payment(payment_method text)
        WHERE payment.payment_method IS NOT NULL
          AND payment.payment_method NOT IN ('cash', 'wallet', 'instapay', 'bank_transfer')
    ) THEN
        RAISE EXCEPTION 'invalid_income_payment_method' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_payload->'income') AS payment(purpose_code text)
        WHERE COALESCE(NULLIF(btrim(payment.purpose_code), ''), 'subscription')
            NOT IN ('subscription', 'services', 'development', 'emergency',
                    'penalty', 'donation', 'other', 'settlement')
    ) THEN
        RAISE EXCEPTION 'invalid_income_purpose_code' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_payload->'income') AS payment(cash_account_code text)
        WHERE COALESCE(NULLIF(payment.cash_account_code, ''), 'main')
            NOT IN ('main', 'development', 'emergency')
    ) THEN
        RAISE EXCEPTION 'invalid_income_cash_account_code' USING ERRCODE = '22023';
    END IF;

    -- Restricted purposes own exactly one fund; they may never be deposited elsewhere.
    -- Other purposes (subscription, services, penalty, donation, other) may choose any box.
    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_payload->'income') AS payment(
            purpose_code text, cash_account_code text
        )
        WHERE (
            COALESCE(NULLIF(btrim(payment.purpose_code), ''), 'subscription') = 'development'
            AND COALESCE(NULLIF(payment.cash_account_code, ''), 'main') <> 'development'
        ) OR (
            COALESCE(NULLIF(btrim(payment.purpose_code), ''), 'subscription') = 'emergency'
            AND COALESCE(NULLIF(payment.cash_account_code, ''), 'main') <> 'emergency'
        )
    ) THEN
        RAISE EXCEPTION 'income_purpose_cash_account_mismatch' USING ERRCODE = '22023';
    END IF;

    IF p_payload ? 'resident_adjustments' THEN
        IF EXISTS (
            SELECT 1
            FROM jsonb_to_recordset(p_payload->'resident_adjustments') AS adjustment(kind text)
            WHERE COALESCE(adjustment.kind, '') NOT IN ('waiver', 'discount', 'settlement', 'prior_balance')
        ) THEN
            RAISE EXCEPTION 'invalid_adjustment_kind' USING ERRCODE = '22023';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM jsonb_to_recordset(p_payload->'resident_adjustments') AS adjustment(
                effective_month date, amount numeric
            )
            WHERE adjustment.effective_month IS NULL
               OR EXTRACT(DAY FROM adjustment.effective_month) <> 1
               OR adjustment.amount IS NULL
               OR adjustment.amount <= 0
        ) THEN
            RAISE EXCEPTION 'invalid_adjustment_amount_or_month' USING ERRCODE = '22023';
        END IF;

        IF EXISTS (
            SELECT 1
            FROM jsonb_to_recordset(p_payload->'resident_adjustments') AS adjustment(reason text)
            WHERE adjustment.reason IS NULL OR btrim(adjustment.reason) = ''
        ) THEN
            RAISE EXCEPTION 'invalid_adjustment_reason' USING ERRCODE = '22023';
        END IF;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_payload->'residents') AS resident(billing_start_month date)
        WHERE resident.billing_start_month IS NOT NULL
          AND EXTRACT(DAY FROM resident.billing_start_month) <> 1
    ) THEN
        RAISE EXCEPTION 'invalid_billing_start_month' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_payload->'expenses') AS expense(
            id uuid, cash_account_code text
        )
        WHERE COALESCE(NULLIF(expense.cash_account_code, ''), 'main')
            NOT IN ('main', 'development', 'emergency')
    ) THEN
        RAISE EXCEPTION 'invalid_cash_account_code' USING ERRCODE = '22023';
    END IF;

    -- Fund accounts may only spend money explicitly transferred or collected into them.
    -- The main account keeps the legacy balance behavior for backwards compatibility.
    IF EXISTS (
        SELECT 1
        FROM (VALUES ('development'), ('emergency')) AS fund(account_code)
        WHERE
            COALESCE((
                SELECT SUM(transfer.amount)
                FROM public.cash_transfers transfer
                WHERE transfer.building_id = p_building_id
                  AND transfer.to_account_code = fund.account_code
            ), 0)
            - COALESCE((
                SELECT SUM(transfer.amount)
                FROM public.cash_transfers transfer
                WHERE transfer.building_id = p_building_id
                  AND transfer.from_account_code = fund.account_code
            ), 0)
            + COALESCE((
                SELECT SUM(payment.amount)
                FROM jsonb_to_recordset(p_payload->'income') AS payment(
                    amount numeric, cash_account_code text
                )
                WHERE COALESCE(NULLIF(payment.cash_account_code, ''), 'main') = fund.account_code
            ), 0)
            - COALESCE((
                SELECT SUM(expense.amount)
                FROM jsonb_to_recordset(p_payload->'expenses') AS expense(
                    amount numeric, cash_account_code text
                )
                WHERE COALESCE(NULLIF(expense.cash_account_code, ''), 'main') = fund.account_code
            ), 0) < 0
    ) THEN
        RAISE EXCEPTION 'insufficient_fund_balance' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (SELECT 1 FROM public.residents r WHERE r.id = ANY(v_resident_ids) AND r.building_id <> p_building_id)
       OR EXISTS (SELECT 1 FROM public.income i WHERE i.id = ANY(v_income_ids) AND i.building_id <> p_building_id)
       OR EXISTS (SELECT 1 FROM public.expenses e WHERE e.id = ANY(v_expense_ids) AND e.building_id <> p_building_id)
       OR EXISTS (SELECT 1 FROM public.notices n WHERE n.id = ANY(v_notice_ids) AND n.building_id <> p_building_id)
       OR (p_payload ? 'resident_adjustments' AND EXISTS (
           SELECT 1 FROM public.resident_adjustments a
           WHERE a.id = ANY(v_adjustment_ids) AND a.building_id <> p_building_id
       )) THEN
        RAISE EXCEPTION 'cross_building_record_reference' USING ERRCODE = '42501';
    END IF;

    -- SECURITY DEFINER bypasses RLS; every payment must reference a resident
    -- included in this building snapshot.
    IF EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_payload->'income') AS payment(resident_id uuid)
        LEFT JOIN jsonb_to_recordset(p_payload->'residents') AS resident(id uuid)
            ON resident.id = payment.resident_id
        WHERE payment.resident_id IS NULL OR resident.id IS NULL
    ) THEN
        RAISE EXCEPTION 'income_resident_not_in_snapshot' USING ERRCODE = '42501';
    END IF;

    IF p_payload ? 'resident_adjustments' AND EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_payload->'resident_adjustments') AS adjustment(resident_id uuid)
        LEFT JOIN jsonb_to_recordset(p_payload->'residents') AS resident(id uuid)
            ON resident.id = adjustment.resident_id
        WHERE adjustment.resident_id IS NULL OR resident.id IS NULL
    ) THEN
        RAISE EXCEPTION 'adjustment_resident_not_in_snapshot' USING ERRCODE = '42501';
    END IF;

    -- Preserve financial history when a resident is removed from the snapshot.
    -- Explicit deletion of a payment remains a separate manager action.
    IF EXISTS (
        SELECT 1
        FROM public.residents r
        WHERE r.building_id = p_building_id
          AND NOT (r.id = ANY(v_resident_ids))
          AND (
              EXISTS (
                  SELECT 1 FROM public.income i
                  WHERE i.building_id = p_building_id AND i.resident_id = r.id
              )
              OR EXISTS (
                  SELECT 1 FROM public.resident_adjustments a
                  WHERE a.building_id = p_building_id AND a.resident_id = r.id
              )
          )
    ) THEN
        RAISE EXCEPTION 'cannot_delete_resident_with_income_history' USING ERRCODE = '23503';
    END IF;

    UPDATE public.buildings
    SET name = COALESCE(NULLIF(p_payload#>>'{building,name}', ''), 'Manzil'),
        manager_name = COALESCE(p_payload#>>'{building,manager_name}', ''),
        manager_phone = NULLIF(p_payload#>>'{building,manager_phone}', ''),
        city = COALESCE(p_payload#>>'{building,city}', ''),
        latitude = NULLIF(p_payload#>>'{building,latitude}', '')::double precision,
        longitude = NULLIF(p_payload#>>'{building,longitude}', '')::double precision,
        default_subscription = COALESCE(NULLIF(p_payload#>>'{building,default_subscription}', '')::numeric, 0),
        starting_balance = COALESCE(NULLIF(p_payload#>>'{building,starting_balance}', '')::numeric, 0),
        current_theme = COALESCE(NULLIF(p_payload#>>'{building,current_theme}', ''), 'dark'),
        payment_settings = CASE
            WHEN p_payload->'building' ? 'payment_settings'
                THEN p_payload#>'{building,payment_settings}'
            ELSE payment_settings
        END,
        subscription_due_day = CASE
            WHEN p_payload->'building' ? 'subscription_due_day'
                THEN (p_payload#>>'{building,subscription_due_day}')::smallint
            ELSE subscription_due_day
        END,
        subscription_grace_days = CASE
            WHEN p_payload->'building' ? 'subscription_grace_days'
                THEN (p_payload#>>'{building,subscription_grace_days}')::smallint
            ELSE subscription_grace_days
        END,
        payment_allocation_policy = CASE
            WHEN p_payload->'building' ? 'payment_allocation_policy'
                THEN p_payload#>>'{building,payment_allocation_policy}'
            ELSE payment_allocation_policy
        END,
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = p_building_id
    RETURNING state_version INTO v_next_version;

    INSERT INTO public.residents AS current_resident
        (id, building_id, user_id, name, apartment_number, floor, phone, monthly_amount, notes, created_at, billing_start_month)
    SELECT x.id, p_building_id, x.user_id, x.name, x.apartment_number, x.floor, x.phone,
           COALESCE(x.monthly_amount, 0), x.notes, COALESCE(x.created_at, now()), x.billing_start_month
    FROM jsonb_to_recordset(p_payload->'residents') AS x(
        id uuid, user_id uuid, name text, apartment_number text, floor text, phone text,
        monthly_amount numeric, notes text, created_at timestamptz, billing_start_month date
    )
    ON CONFLICT (id) DO UPDATE SET
        -- Audit F1: never let a snapshot replace an existing account link.
        user_id = COALESCE(current_resident.user_id, EXCLUDED.user_id), name = EXCLUDED.name,
        apartment_number = EXCLUDED.apartment_number,
        floor = CASE
            WHEN EXISTS (
                SELECT 1
                FROM jsonb_array_elements(p_payload->'residents') AS payload_resident
                WHERE payload_resident->>'id' = current_resident.id::text
                  AND payload_resident ? 'floor'
            ) THEN EXCLUDED.floor
            ELSE current_resident.floor
        END,
        phone = EXCLUDED.phone,
        monthly_amount = EXCLUDED.monthly_amount, notes = EXCLUDED.notes,
        billing_start_month = CASE
            WHEN EXISTS (
                SELECT 1
                FROM jsonb_array_elements(p_payload->'residents') AS payload_resident
                WHERE payload_resident->>'id' = current_resident.id::text
                  AND payload_resident ? 'billing_start_month'
            ) THEN EXCLUDED.billing_start_month
            ELSE current_resident.billing_start_month
        END
    WHERE current_resident.building_id = p_building_id;

    IF p_payload ? 'subscription_rates' AND EXISTS (
        SELECT 1
        FROM jsonb_to_recordset(p_payload->'subscription_rates') AS rate(
            resident_id uuid, effective_month date, monthly_amount numeric
        )
        LEFT JOIN public.residents resident
            ON resident.id = rate.resident_id AND resident.building_id = p_building_id
        WHERE resident.id IS NULL
    ) THEN
        RAISE EXCEPTION 'subscription_rate_resident_not_in_building' USING ERRCODE = '22023';
    END IF;

    -- Subscription history is persisted in this same transaction as the snapshot.
    -- Omitted by older clients: preserve existing history during rolling deployments.
    IF p_payload ? 'subscription_rates' THEN
        INSERT INTO public.resident_subscription_rates AS current_rate
            (building_id, resident_id, effective_month, monthly_amount, created_by)
        SELECT p_building_id, x.resident_id, x.effective_month, x.monthly_amount, v_actor
        FROM jsonb_to_recordset(p_payload->'subscription_rates') AS x(
            resident_id uuid, effective_month date, monthly_amount numeric
        )
        ON CONFLICT (resident_id, effective_month) DO UPDATE SET
            monthly_amount = EXCLUDED.monthly_amount,
            created_by = EXCLUDED.created_by,
            created_at = now()
        WHERE current_rate.building_id = p_building_id;
    END IF;

    INSERT INTO public.income AS current_income
        (id, building_id, resident_id, amount, month, notes, payment_method, purpose_code, settlement_adjustment_id, paid_at, created_by)
    SELECT x.id, p_building_id, x.resident_id, x.amount, x.month, x.notes,
           x.payment_method,
           COALESCE(NULLIF(btrim(x.purpose_code), ''), 'subscription'),
           x.settlement_adjustment_id,
           COALESCE(x.paid_at, now()), v_actor
    FROM jsonb_to_recordset(p_payload->'income') AS x(
        id uuid, resident_id uuid, amount numeric, month text, notes text,
        payment_method text, purpose_code text, settlement_adjustment_id uuid, paid_at timestamptz
    )
    ON CONFLICT (id) DO UPDATE SET
        resident_id = EXCLUDED.resident_id, amount = EXCLUDED.amount,
        month = EXCLUDED.month, notes = EXCLUDED.notes,
        payment_method = EXCLUDED.payment_method,
        purpose_code = CASE
            WHEN current_income.settlement_adjustment_id IS NOT NULL
                 AND EXCLUDED.settlement_adjustment_id IS NULL
                THEN current_income.purpose_code
            ELSE EXCLUDED.purpose_code
        END,
        settlement_adjustment_id = COALESCE(EXCLUDED.settlement_adjustment_id, current_income.settlement_adjustment_id),
        paid_at = EXCLUDED.paid_at
    WHERE current_income.building_id = p_building_id;

    -- Snapshot writers that predate a column omit its key; they must not rewrite
    -- already stored allocations (box or purpose) for existing collections.
    UPDATE public.income allocated_income
    SET cash_account_code = btrim(allocated_source.cash_account_code)
    FROM jsonb_to_recordset(p_payload->'income') AS allocated_source(
        id uuid, cash_account_code text
    )
    WHERE allocated_income.building_id = p_building_id
      AND allocated_income.id = allocated_source.id
      AND NULLIF(btrim(COALESCE(allocated_source.cash_account_code, '')), '') IS NOT NULL;

    UPDATE public.income purposed_income
    SET purpose_code = btrim(purposed_source.purpose_code)
    FROM jsonb_to_recordset(p_payload->'income') AS purposed_source(
        id uuid, purpose_code text
    )
    WHERE purposed_income.building_id = p_building_id
      AND purposed_income.id = purposed_source.id
      AND purposed_income.settlement_adjustment_id IS NULL
      AND NULLIF(btrim(COALESCE(purposed_source.purpose_code, '')), '') IS NOT NULL;

    -- Settlements are written in the same transaction as their collections.
    -- Omitting the key preserves the stored ledger for older clients.
    IF p_payload ? 'resident_adjustments' THEN
        INSERT INTO public.resident_adjustments AS current_adjustment
            (id, building_id, resident_id, effective_month, kind, amount, reason, created_by, created_at)
        SELECT x.id, p_building_id, x.resident_id, x.effective_month, x.kind,
               ROUND(x.amount, 2), btrim(x.reason), v_actor, COALESCE(x.created_at, now())
        FROM jsonb_to_recordset(p_payload->'resident_adjustments') AS x(
            id uuid, resident_id uuid, effective_month date, kind text,
            amount numeric, reason text, created_at timestamptz
        )
        ON CONFLICT (id) DO UPDATE SET
            resident_id = EXCLUDED.resident_id,
            effective_month = EXCLUDED.effective_month,
            kind = EXCLUDED.kind,
            amount = EXCLUDED.amount,
            reason = EXCLUDED.reason
        WHERE current_adjustment.building_id = p_building_id;
    END IF;

    INSERT INTO public.expenses AS current_expense
        (id, building_id, title, amount, category, month, notes, spent_at, created_by, cash_account_code)
    SELECT x.id, p_building_id, x.title, x.amount, COALESCE(x.category, 'أخرى'),
           x.month, x.notes, COALESCE(x.spent_at, now()), v_actor,
           COALESCE(NULLIF(x.cash_account_code, ''), 'main')
    FROM jsonb_to_recordset(p_payload->'expenses') AS x(
        id uuid, title text, amount numeric, category text, month text, notes text,
        spent_at timestamptz, cash_account_code text
    )
    ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title, amount = EXCLUDED.amount, category = EXCLUDED.category,
        month = EXCLUDED.month, notes = EXCLUDED.notes, spent_at = EXCLUDED.spent_at,
        cash_account_code = EXCLUDED.cash_account_code
    WHERE current_expense.building_id = p_building_id;

    INSERT INTO public.notices AS current_notice (id, building_id, text, created_by, created_at)
    SELECT x.id, p_building_id, x.text, v_actor, COALESCE(x.created_at, now())
    FROM jsonb_to_recordset(p_payload->'notices') AS x(id uuid, text text, created_at timestamptz)
    ON CONFLICT (id) DO UPDATE SET text = EXCLUDED.text
    WHERE current_notice.building_id = p_building_id;

    INSERT INTO public.audit_logs (id, building_id, action, details, actor_id, created_at)
    SELECT x.id, p_building_id, x.action, x.details, v_actor, COALESCE(x.created_at, now())
    FROM jsonb_to_recordset(p_payload->'audit_logs') AS x(
        id uuid, action text, details text, created_at timestamptz
    )
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.building_members (building_id, user_id, role)
    SELECT p_building_id, r.user_id, 'owner'::public.app_role
    FROM public.residents r
    WHERE r.building_id = p_building_id AND r.user_id IS NOT NULL
    ON CONFLICT (building_id, user_id) DO NOTHING;

    DELETE FROM public.income i
    WHERE i.building_id = p_building_id
      AND NOT EXISTS (SELECT 1 FROM unnest(v_income_ids) AS keep(id) WHERE keep.id = i.id);

    IF p_payload ? 'resident_adjustments' THEN
        DELETE FROM public.resident_adjustments a
        WHERE a.building_id = p_building_id
          AND NOT EXISTS (
              SELECT 1 FROM unnest(v_adjustment_ids) AS keep(id) WHERE keep.id = a.id
          );

        -- Waivers and discounts may not exceed the month's subscription entitlement.
        IF EXISTS (
            SELECT 1
            FROM (
                SELECT adjustment.resident_id, adjustment.effective_month,
                       SUM(adjustment.amount) AS total
                FROM public.resident_adjustments adjustment
                WHERE adjustment.building_id = p_building_id
                  AND adjustment.kind IN ('waiver', 'discount')
                GROUP BY adjustment.resident_id, adjustment.effective_month
            ) totals
            JOIN public.residents resident ON resident.id = totals.resident_id
            WHERE totals.total > COALESCE(
                (
                    SELECT rate.monthly_amount
                    FROM public.resident_subscription_rates rate
                    WHERE rate.building_id = p_building_id
                      AND rate.resident_id = totals.resident_id
                      AND rate.effective_month <= totals.effective_month
                    ORDER BY rate.effective_month DESC
                    LIMIT 1
                ),
                CASE WHEN EXISTS (
                    SELECT 1
                    FROM public.resident_subscription_rates any_rate
                    WHERE any_rate.building_id = p_building_id
                      AND any_rate.resident_id = totals.resident_id
                ) THEN 0 ELSE resident.monthly_amount END
            )
        ) THEN
            RAISE EXCEPTION 'adjustment_exceeds_month_due' USING ERRCODE = '22023';
        END IF;
    END IF;

    -- A settlement replaces the month's remaining subscription due. It cannot
    -- coexist with a waiver/discount or ordinary subscription collection for that month.
    IF EXISTS (
        SELECT 1
        FROM public.resident_adjustments settlement
        JOIN public.resident_adjustments other_adjustment
          ON other_adjustment.building_id = settlement.building_id
         AND other_adjustment.resident_id = settlement.resident_id
         AND other_adjustment.effective_month = settlement.effective_month
         AND other_adjustment.id <> settlement.id
         AND other_adjustment.kind IN ('waiver', 'discount')
        WHERE settlement.building_id = p_building_id
          AND settlement.kind = 'settlement'
    ) THEN
        RAISE EXCEPTION 'settlement_conflicts_with_adjustment' USING ERRCODE = '22023';
    END IF;

    -- Product rule (owner-approved 2026-11-26): subscription payments recorded for a
    -- settled month count toward the agreement instead of conflicting with it. The
    -- combined cap below (settlement payments + earlier subscription payments
    -- <= settlement.amount) is what now prevents double charging.

    IF EXISTS (
        SELECT 1
        FROM public.resident_adjustments settlement
        JOIN public.residents resident
          ON resident.id = settlement.resident_id
         AND resident.building_id = settlement.building_id
        WHERE settlement.building_id = p_building_id
          AND settlement.kind = 'settlement'
          AND settlement.amount > COALESCE(
              (SELECT rate.monthly_amount
               FROM public.resident_subscription_rates rate
               WHERE rate.building_id = p_building_id
                 AND rate.resident_id = settlement.resident_id
                 AND rate.effective_month <= settlement.effective_month
               ORDER BY rate.effective_month DESC LIMIT 1),
              CASE WHEN EXISTS (
                  SELECT 1 FROM public.resident_subscription_rates any_rate
                  WHERE any_rate.building_id = p_building_id
                    AND any_rate.resident_id = settlement.resident_id
              ) THEN 0 ELSE resident.monthly_amount END
          )
    ) THEN
        RAISE EXCEPTION 'settlement_exceeds_month_due' USING ERRCODE = '22023';
    END IF;

    -- Every settlement payment must reference its resident's settlement agreement.
    IF EXISTS (
        SELECT 1
        FROM public.income payment
        LEFT JOIN public.resident_adjustments settlement
          ON settlement.id = payment.settlement_adjustment_id
         AND settlement.building_id = payment.building_id
        WHERE payment.building_id = p_building_id
          AND (
              (payment.purpose_code = 'settlement' AND (
                  payment.settlement_adjustment_id IS NULL
                  OR settlement.id IS NULL
                  OR settlement.kind <> 'settlement'
                  OR settlement.resident_id <> payment.resident_id
                  OR CASE split_part(btrim(payment.month), ' ', 1)
                      WHEN 'يناير' THEN 1 WHEN 'فبراير' THEN 2 WHEN 'مارس' THEN 3
                      WHEN 'أبريل' THEN 4 WHEN 'مايو' THEN 5 WHEN 'يونيو' THEN 6
                      WHEN 'يوليو' THEN 7 WHEN 'أغسطس' THEN 8 WHEN 'سبتمبر' THEN 9
                      WHEN 'أكتوبر' THEN 10 WHEN 'نوفمبر' THEN 11 WHEN 'ديسمبر' THEN 12
                      ELSE NULL END IS DISTINCT FROM EXTRACT(MONTH FROM settlement.effective_month)
                  OR split_part(btrim(payment.month), ' ', 2) IS DISTINCT FROM EXTRACT(YEAR FROM settlement.effective_month)::text
              ))
              OR (payment.purpose_code <> 'settlement' AND payment.settlement_adjustment_id IS NOT NULL)
          )
    ) THEN
        RAISE EXCEPTION 'invalid_settlement_payment_link' USING ERRCODE = '22023';
    END IF;

    IF EXISTS (
        SELECT settlement.id
        FROM public.resident_adjustments settlement
        JOIN public.income payment
          ON payment.building_id = settlement.building_id
         AND payment.settlement_adjustment_id = settlement.id
        WHERE settlement.building_id = p_building_id
          AND settlement.kind = 'settlement'
        GROUP BY settlement.id, settlement.amount, settlement.resident_id, settlement.effective_month
        HAVING SUM(payment.amount) + COALESCE((
            SELECT SUM(sub_payment.amount)
            FROM public.income sub_payment
            WHERE sub_payment.building_id = p_building_id
              AND sub_payment.resident_id = settlement.resident_id
              AND sub_payment.purpose_code = 'subscription'
              AND CASE split_part(btrim(sub_payment.month), ' ', 1)
                  WHEN 'يناير' THEN 1 WHEN 'فبراير' THEN 2 WHEN 'مارس' THEN 3
                  WHEN 'أبريل' THEN 4 WHEN 'مايو' THEN 5 WHEN 'يونيو' THEN 6
                  WHEN 'يوليو' THEN 7 WHEN 'أغسطس' THEN 8 WHEN 'سبتمبر' THEN 9
                  WHEN 'أكتوبر' THEN 10 WHEN 'نوفمبر' THEN 11 WHEN 'ديسمبر' THEN 12
                  ELSE NULL END = EXTRACT(MONTH FROM settlement.effective_month)
              AND split_part(btrim(sub_payment.month), ' ', 2) = EXTRACT(YEAR FROM settlement.effective_month)::text
        ), 0) > settlement.amount
    ) THEN
        RAISE EXCEPTION 'settlement_payment_exceeds_agreement' USING ERRCODE = '22023';
    END IF;

    -- A prior balance counts as paid: prior balance + subscription income + linked
    -- settlement income for the month may not exceed what the month costs.
    IF EXISTS (
        SELECT 1
        FROM public.resident_adjustments prior_balance
        JOIN public.residents resident
          ON resident.id = prior_balance.resident_id
         AND resident.building_id = prior_balance.building_id
        LEFT JOIN public.resident_adjustments settlement
          ON settlement.building_id = prior_balance.building_id
         AND settlement.resident_id = prior_balance.resident_id
         AND settlement.effective_month = prior_balance.effective_month
         AND settlement.kind = 'settlement'
        WHERE prior_balance.building_id = p_building_id
          AND prior_balance.kind = 'prior_balance'
          AND prior_balance.amount
              + COALESCE((
                  SELECT SUM(sub_payment.amount)
                  FROM public.income sub_payment
                  WHERE sub_payment.building_id = p_building_id
                    AND sub_payment.resident_id = prior_balance.resident_id
                    AND sub_payment.purpose_code = 'subscription'
                    AND CASE split_part(btrim(sub_payment.month), ' ', 1)
                        WHEN 'يناير' THEN 1 WHEN 'فبراير' THEN 2 WHEN 'مارس' THEN 3
                        WHEN 'أبريل' THEN 4 WHEN 'مايو' THEN 5 WHEN 'يونيو' THEN 6
                        WHEN 'يوليو' THEN 7 WHEN 'أغسطس' THEN 8 WHEN 'سبتمبر' THEN 9
                        WHEN 'أكتوبر' THEN 10 WHEN 'نوفمبر' THEN 11 WHEN 'ديسمبر' THEN 12
                        ELSE NULL END = EXTRACT(MONTH FROM prior_balance.effective_month)
                    AND split_part(btrim(sub_payment.month), ' ', 2) = EXTRACT(YEAR FROM prior_balance.effective_month)::text
              ), 0)
              + COALESCE((
                  SELECT SUM(linked_payment.amount)
                  FROM public.income linked_payment
                  WHERE linked_payment.building_id = p_building_id
                    AND linked_payment.settlement_adjustment_id = settlement.id
              ), 0)
              > COALESCE(
                  settlement.amount,
                  (SELECT rate.monthly_amount
                   FROM public.resident_subscription_rates rate
                   WHERE rate.building_id = p_building_id
                     AND rate.resident_id = prior_balance.resident_id
                     AND rate.effective_month <= prior_balance.effective_month
                   ORDER BY rate.effective_month DESC LIMIT 1),
                  CASE WHEN EXISTS (
                      SELECT 1 FROM public.resident_subscription_rates any_rate
                      WHERE any_rate.building_id = p_building_id
                        AND any_rate.resident_id = prior_balance.resident_id
                  ) THEN 0 ELSE resident.monthly_amount END
              )
    ) THEN
        RAISE EXCEPTION 'prior_balance_exceeds_due' USING ERRCODE = '22023';
    END IF;

    DELETE FROM public.expenses e
    WHERE e.building_id = p_building_id
      AND NOT EXISTS (SELECT 1 FROM unnest(v_expense_ids) AS keep(id) WHERE keep.id = e.id);

    DELETE FROM public.notices n
    WHERE n.building_id = p_building_id
      AND NOT EXISTS (SELECT 1 FROM unnest(v_notice_ids) AS keep(id) WHERE keep.id = n.id);

    DELETE FROM public.residents r
    WHERE r.building_id = p_building_id
      AND NOT EXISTS (SELECT 1 FROM unnest(v_resident_ids) AS keep(id) WHERE keep.id = r.id);

    DELETE FROM public.building_members bm
    WHERE bm.building_id = p_building_id AND bm.role = 'owner'
      AND NOT EXISTS (
          SELECT 1 FROM public.residents r
          WHERE r.building_id = p_building_id AND r.user_id = bm.user_id
      );

    -- Audit M1: تسجيل كل دفعة/مصروف/ساكن اتغيّر في الحفظة دي — قبل/بعد والمبلغ.
    PERFORM private.log_money_audit(
        p_building_id, v_money_before, private.money_state(p_building_id), p_request_id, v_actor
    );

    INSERT INTO public.building_mutations (building_id, request_id, resulting_version)
    VALUES (p_building_id, p_request_id, v_next_version);

    RETURN jsonb_build_object('ok', true, 'duplicate', false, 'version', v_next_version);
END;
$function$
;
