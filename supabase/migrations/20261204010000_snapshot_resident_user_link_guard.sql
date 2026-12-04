-- Audit F1 (2026-12-04): close the manager account-takeover chain.
-- persist_building_snapshot used to accept any residents.user_id from the
-- client, and manage-owner-access would then reset that account's
-- credentials. Now the snapshot only references phone-login owner accounts
-- with no non-owner role anywhere, and it can never replace an existing
-- residents.user_id link.

CREATE OR REPLACE FUNCTION private.persist_building_snapshot(
    p_building_id uuid,
    p_expected_version bigint,
    p_request_id uuid,
    p_payload jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
    v_actor uuid := auth.uid();
    v_version bigint;
    v_next_version bigint;
    v_existing_version bigint;
    v_resident_ids uuid[];
    v_income_ids uuid[];
    v_expense_ids uuid[];
    v_notice_ids uuid[];
BEGIN
    IF v_actor IS NULL OR p_building_id IS NULL OR p_request_id IS NULL
       OR p_expected_version IS NULL OR p_expected_version < 1
       OR jsonb_typeof(p_payload) IS DISTINCT FROM 'object'
       OR jsonb_typeof(p_payload->'building') IS DISTINCT FROM 'object'
       OR jsonb_typeof(p_payload->'residents') IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_payload->'income') IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_payload->'expenses') IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_payload->'notices') IS DISTINCT FROM 'array'
       OR jsonb_typeof(p_payload->'audit_logs') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'invalid_snapshot_payload' USING ERRCODE = '22023';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM public.building_members bm
        WHERE bm.building_id = p_building_id
          AND bm.user_id = v_actor
          AND bm.role = 'manager'
    ) THEN
        RAISE EXCEPTION 'manager_only' USING ERRCODE = '42501';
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

    SELECT COALESCE(array_agg(x.id), ARRAY[]::uuid[]) INTO v_resident_ids
    FROM jsonb_to_recordset(p_payload->'residents') AS x(id uuid);
    SELECT COALESCE(array_agg(x.id), ARRAY[]::uuid[]) INTO v_income_ids
    FROM jsonb_to_recordset(p_payload->'income') AS x(id uuid);
    SELECT COALESCE(array_agg(x.id), ARRAY[]::uuid[]) INTO v_expense_ids
    FROM jsonb_to_recordset(p_payload->'expenses') AS x(id uuid);
    SELECT COALESCE(array_agg(x.id), ARRAY[]::uuid[]) INTO v_notice_ids
    FROM jsonb_to_recordset(p_payload->'notices') AS x(id uuid);

    IF EXISTS (SELECT 1 FROM public.residents r WHERE r.id = ANY(v_resident_ids) AND r.building_id <> p_building_id)
       OR EXISTS (SELECT 1 FROM public.income i WHERE i.id = ANY(v_income_ids) AND i.building_id <> p_building_id)
       OR EXISTS (SELECT 1 FROM public.expenses e WHERE e.id = ANY(v_expense_ids) AND e.building_id <> p_building_id)
       OR EXISTS (SELECT 1 FROM public.notices n WHERE n.id = ANY(v_notice_ids) AND n.building_id <> p_building_id) THEN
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

    -- Preserve financial history when a resident is removed from the snapshot.
    -- Explicit deletion of a payment remains a separate manager action.
    IF EXISTS (
        SELECT 1
        FROM public.residents r
        WHERE r.building_id = p_building_id
          AND NOT (r.id = ANY(v_resident_ids))
          AND EXISTS (
              SELECT 1 FROM public.income i
              WHERE i.building_id = p_building_id AND i.resident_id = r.id
          )
    ) THEN
        RAISE EXCEPTION 'cannot_delete_resident_with_income_history' USING ERRCODE = '23503';
    END IF;

    UPDATE public.buildings
    SET name = COALESCE(NULLIF(p_payload#>>'{building,name}', ''), 'Manzil'),
        manager_name = COALESCE(p_payload#>>'{building,manager_name}', ''),
        manager_phone = NULLIF(p_payload#>>'{building,manager_phone}', ''),
        default_subscription = COALESCE(NULLIF(p_payload#>>'{building,default_subscription}', '')::numeric, 0),
        starting_balance = COALESCE(NULLIF(p_payload#>>'{building,starting_balance}', '')::numeric, 0),
        current_theme = COALESCE(NULLIF(p_payload#>>'{building,current_theme}', ''), 'dark'),
        state_version = state_version + 1,
        updated_at = now()
    WHERE id = p_building_id
    RETURNING state_version INTO v_next_version;

    INSERT INTO public.residents AS current_resident
        (id, building_id, user_id, name, apartment_number, phone, monthly_amount, notes, created_at)
    SELECT x.id, p_building_id, x.user_id, x.name, x.apartment_number, x.phone,
           COALESCE(x.monthly_amount, 0), x.notes, COALESCE(x.created_at, now())
    FROM jsonb_to_recordset(p_payload->'residents') AS x(
        id uuid, user_id uuid, name text, apartment_number text, phone text,
        monthly_amount numeric, notes text, created_at timestamptz
    )
    ON CONFLICT (id) DO UPDATE SET
        -- Audit F1: never let a snapshot replace an existing account link.
        user_id = COALESCE(current_resident.user_id, EXCLUDED.user_id),
        name = EXCLUDED.name,
        apartment_number = EXCLUDED.apartment_number, phone = EXCLUDED.phone,
        monthly_amount = EXCLUDED.monthly_amount, notes = EXCLUDED.notes
    WHERE current_resident.building_id = p_building_id;

    INSERT INTO public.income AS current_income
        (id, building_id, resident_id, amount, month, notes, paid_at, created_by)
    SELECT x.id, p_building_id, x.resident_id, x.amount, x.month, x.notes,
           COALESCE(x.paid_at, now()), v_actor
    FROM jsonb_to_recordset(p_payload->'income') AS x(
        id uuid, resident_id uuid, amount numeric, month text, notes text, paid_at timestamptz
    )
    ON CONFLICT (id) DO UPDATE SET
        resident_id = EXCLUDED.resident_id, amount = EXCLUDED.amount,
        month = EXCLUDED.month, notes = EXCLUDED.notes, paid_at = EXCLUDED.paid_at
    WHERE current_income.building_id = p_building_id;

    INSERT INTO public.expenses AS current_expense
        (id, building_id, title, amount, category, month, notes, spent_at, created_by)
    SELECT x.id, p_building_id, x.title, x.amount, COALESCE(x.category, 'أخرى'),
           x.month, x.notes, COALESCE(x.spent_at, now()), v_actor
    FROM jsonb_to_recordset(p_payload->'expenses') AS x(
        id uuid, title text, amount numeric, category text, month text, notes text, spent_at timestamptz
    )
    ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title, amount = EXCLUDED.amount, category = EXCLUDED.category,
        month = EXCLUDED.month, notes = EXCLUDED.notes, spent_at = EXCLUDED.spent_at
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

    INSERT INTO public.building_mutations (building_id, request_id, resulting_version)
    VALUES (p_building_id, p_request_id, v_next_version);

    RETURN jsonb_build_object('ok', true, 'duplicate', false, 'version', v_next_version);
END;
$$;
